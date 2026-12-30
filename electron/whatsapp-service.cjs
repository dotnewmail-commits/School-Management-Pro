function nowIso() {
  return new Date().toISOString();
}

const DEFAULT_TEMPLATES = [
  {
    code: 'FEE_VOUCHER',
    language: 'en',
    title: 'Fee Voucher (English)',
    body: 'Dear Parent,\n\nPlease find attached the fee voucher for {StudentName} of {ClassName} for {Month}.\n\nBill Number: {BillNumber}\nTotal Payable: Rs. {TotalPayable}\nDue Date: {DueDate}\n\nThank you.\n{SchoolName}',
  },
  {
    code: 'FEE_VOUCHER',
    language: 'ur',
    title: 'Fee Voucher (Urdu)',
    body: 'محترم والدین،\n\n{StudentName} ({ClassName}) کا ماہ {Month} کا فیس واؤچر منسلک ہے۔\n\nبل نمبر: {BillNumber}\nکل واجب الادا: Rs. {TotalPayable}\nآخری تاریخ: {DueDate}\n\nشکریہ۔\n{SchoolName}',
  },
  {
    code: 'FEE_RECEIPT',
    language: 'en',
    title: 'Fee Collection Receipt (English)',
    body: 'Dear Parent,\n\nYour payment of Rs. {ReceivedAmount} has been recorded successfully.\n\nStudent: {StudentName}\nBill Number: {BillNumber}\nRemaining Balance: Rs. {Balance}\n\nPlease find your payment receipt attached.\n\nThank you.\n{SchoolName}',
  },
  {
    code: 'FEE_RECEIPT',
    language: 'ur',
    title: 'Fee Collection Receipt (Urdu)',
    body: 'محترم والدین،\n\n{StudentName} کی فیس Rs. {ReceivedAmount} موصول ہو گئی ہے۔\n\nبل نمبر: {BillNumber}\nبقایا رقم: Rs. {Balance}\n\nادائیگی کی رسید منسلک ہے۔\n\nشکریہ۔\n{SchoolName}',
  },
  {
    code: 'FAMILY_VOUCHER',
    language: 'en',
    title: 'Family Fee Voucher (English)',
    body: 'Dear Parent,\n\nPlease find attached the combined Family Fee Voucher for {StudentName} ({ClassName}) for {Month}.\n\nTotal Payable: Rs. {TotalPayable}\nDue Date: {DueDate}\n\nThank you.\n{SchoolName}',
  },
  {
    code: 'SALARY_SLIP',
    language: 'en',
    title: 'Staff Salary Slip (English)',
    body: 'Dear {StudentName},\n\nPlease find attached your Salary Slip for {Month}.\nNet Payable: Rs. {TotalPayable}\n\nRegards,\n{SchoolName}',
  },
  {
    code: 'GENERAL_DOCUMENT',
    language: 'en',
    title: 'School Document (English)',
    body: 'Assalam-o-Alaikum,\n\nPlease find attached the document for {StudentName} ({ClassName}) — {Month}.\n\nRegards,\n{SchoolName}',
  },
];

function ensureWhatsAppTables(db) {
  db.getDb().run(`
    CREATE TABLE IF NOT EXISTS whatsapp_templates (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      code TEXT NOT NULL,
      language TEXT NOT NULL DEFAULT 'en',
      title TEXT NOT NULL,
      body TEXT NOT NULL,
      updated_at TEXT DEFAULT CURRENT_TIMESTAMP,
      UNIQUE(code, language)
    );

    CREATE TABLE IF NOT EXISTS whatsapp_send_queue (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      idempotency_key TEXT UNIQUE NOT NULL,
      admission_no INTEGER DEFAULT 0,
      student_name TEXT DEFAULT '',
      class_name TEXT DEFAULT '',
      section TEXT DEFAULT '',
      roll_no INTEGER DEFAULT 0,
      doc_type TEXT NOT NULL,
      bill_no TEXT DEFAULT '',
      doc_version INTEGER DEFAULT 1,
      recipient_phone TEXT DEFAULT '',
      message_text TEXT DEFAULT '',
      pdf_path TEXT DEFAULT '',
      status TEXT NOT NULL DEFAULT 'Pending',
      attempts INTEGER DEFAULT 0,
      error_message TEXT DEFAULT '',
      actor_id TEXT DEFAULT 'Admin',
      created_at TEXT DEFAULT CURRENT_TIMESTAMP,
      updated_at TEXT DEFAULT CURRENT_TIMESTAMP
    );
    CREATE INDEX IF NOT EXISTS idx_wa_queue_status ON whatsapp_send_queue(status, id);

    CREATE TABLE IF NOT EXISTS whatsapp_send_history (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      queue_id INTEGER,
      admission_no INTEGER DEFAULT 0,
      student_name TEXT DEFAULT '',
      class_name TEXT DEFAULT '',
      section TEXT DEFAULT '',
      doc_type TEXT NOT NULL,
      bill_no TEXT DEFAULT '',
      doc_version INTEGER DEFAULT 1,
      recipient_phone TEXT DEFAULT '',
      message_ref TEXT DEFAULT '',
      status TEXT NOT NULL,
      failure_reason TEXT DEFAULT '',
      sent_by TEXT DEFAULT 'Admin',
      sent_at TEXT DEFAULT CURRENT_TIMESTAMP
    );
    CREATE INDEX IF NOT EXISTS idx_wa_hist_period ON whatsapp_send_history(sent_at DESC, doc_type, status);
  `);

  for (const tpl of DEFAULT_TEMPLATES) {
    db.getDb().run(
      `INSERT OR IGNORE INTO whatsapp_templates (code, language, title, body, updated_at) VALUES (?, ?, ?, ?, ?)`,
      [tpl.code, tpl.language, tpl.title, tpl.body, nowIso()]
    );
  }
}

function validateWhatsAppPhone(raw) {
  const digits = String(raw || '').replace(/\D/g, '');
  if (!digits) {
    return { valid: false, status: 'missing', normalized: '', error: 'WhatsApp number is missing.' };
  }
  let normalized = digits;
  if (normalized.startsWith('00')) normalized = normalized.slice(2);
  if (normalized.startsWith('0') && normalized.length === 11) {
    normalized = `92${normalized.slice(1)}`;
  } else if (normalized.startsWith('3') && normalized.length === 10) {
    normalized = `92${normalized}`;
  }
  if (normalized.length < 10 || normalized.length > 15) {
    return { valid: false, status: 'invalid', normalized, error: `Invalid WhatsApp number (${raw}).` };
  }
  return { valid: true, status: 'valid', normalized, error: '' };
}

function renderTemplateText(body, vars = {}) {
  return String(body || '')
    .replace(/\{StudentName\}/g, String(vars.StudentName ?? ''))
    .replace(/\{ClassName\}/g, String(vars.ClassName ?? ''))
    .replace(/\{Month\}/g, String(vars.Month ?? ''))
    .replace(/\{BillNumber\}/g, String(vars.BillNumber ?? ''))
    .replace(/\{TotalPayable\}/g, String(vars.TotalPayable ?? '0'))
    .replace(/\{DueDate\}/g, String(vars.DueDate ?? ''))
    .replace(/\{ReceivedAmount\}/g, String(vars.ReceivedAmount ?? '0'))
    .replace(/\{Balance\}/g, String(vars.Balance ?? '0'))
    .replace(/\{SchoolName\}/g, String(vars.SchoolName ?? 'School Management Pro'));
}

function listTemplates(db) {
  ensureWhatsAppTables(db);
  return db.queryAll('SELECT * FROM whatsapp_templates ORDER BY code ASC, language ASC');
}

function saveTemplate(db, { code, language, title, body }) {
  ensureWhatsAppTables(db);
  db.runSql(
    `INSERT INTO whatsapp_templates (code, language, title, body, updated_at)
     VALUES (?, ?, ?, ?, ?)
     ON CONFLICT(code, language) DO UPDATE SET title = excluded.title, body = excluded.body, updated_at = excluded.updated_at`,
    [String(code), String(language || 'en'), String(title || code), String(body || ''), nowIso()]
  );
  return { ok: true };
}

function enqueueWhatsAppBatch(db, { items = [], actorId = 'Admin' }) {
  ensureWhatsAppTables(db);
  let queued = 0;
  let skippedDuplicates = 0;
  let invalidNumbers = 0;
  const queuedIds = [];

  db.runBatch(() => {
    for (const item of items) {
      const phoneCheck = validateWhatsAppPhone(item.recipient_phone);
      const docType = String(item.doc_type || 'FEE_VOUCHER');
      const adm = Number(item.admission_no) || 0;
      const billNo = String(item.bill_no || '').trim();
      const docVer = Number(item.doc_version) || 1;
      const idemKey = item.idempotency_key || `${docType}:${adm}:${billNo}:${docVer}:${phoneCheck.normalized || 'NONE'}`;

      const existing = db.queryOne('SELECT id, status FROM whatsapp_send_queue WHERE idempotency_key = ?', [idemKey]);
      if (existing && ['Sent', 'Delivered', 'Uploading', 'Pending', 'Ready'].includes(existing.status)) {
        skippedDuplicates++;
        continue;
      }

      const initialStatus = phoneCheck.valid ? (item.pdf_path ? 'Ready' : 'Pending') : 'Failed';
      const errMsg = phoneCheck.valid ? '' : phoneCheck.error;
      if (!phoneCheck.valid) invalidNumbers++;

      if (existing) {
        db.getDb().run(
          `UPDATE whatsapp_send_queue
           SET recipient_phone=?, message_text=?, pdf_path=?, status=?, error_message=?, updated_at=?
           WHERE id=?`,
          [phoneCheck.normalized, String(item.message_text || ''), String(item.pdf_path || ''), initialStatus, errMsg, nowIso(), existing.id]
        );
        queuedIds.push(existing.id);
      } else {
        db.getDb().run(
          `INSERT INTO whatsapp_send_queue (
            idempotency_key, admission_no, student_name, class_name, section, roll_no,
            doc_type, bill_no, doc_version, recipient_phone, message_text, pdf_path,
            status, attempts, error_message, actor_id, created_at, updated_at
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0, ?, ?, ?, ?)`,
          [
            idemKey,
            adm,
            String(item.student_name || ''),
            String(item.class_name || ''),
            String(item.section || ''),
            Number(item.roll_no) || 0,
            docType,
            billNo,
            docVer,
            phoneCheck.normalized,
            String(item.message_text || ''),
            String(item.pdf_path || ''),
            initialStatus,
            errMsg,
            String(actorId || 'Admin'),
            nowIso(),
            nowIso(),
          ]
        );
        const inserted = db.queryOne('SELECT id FROM whatsapp_send_queue WHERE idempotency_key = ?', [idemKey]);
        if (inserted) queuedIds.push(inserted.id);
      }
      if (phoneCheck.valid) queued++;
    }
  });

  return { ok: true, queued, skippedDuplicates, invalidNumbers, queuedIds };
}

function updateQueueItemStatus(db, { id, status, error_message = '', message_ref = '', pdf_path, actor_id = 'Admin' }) {
  ensureWhatsAppTables(db);
  const row = db.queryOne('SELECT * FROM whatsapp_send_queue WHERE id = ?', [Number(id)]);
  if (!row) return { ok: false, error: 'Queue item not found.' };

  const bumpAttempts = ['Sent', 'Delivered', 'Failed'].includes(status) ? 1 : 0;
  db.runSql(
    `UPDATE whatsapp_send_queue
     SET status = ?,
         error_message = ?,
         pdf_path = COALESCE(?, pdf_path),
         attempts = attempts + ?,
         updated_at = ?
     WHERE id = ?`,
    [status, String(error_message || ''), pdf_path !== undefined ? String(pdf_path) : null, bumpAttempts, nowIso(), row.id]
  );

  if (['Sent', 'Delivered', 'Failed', 'Cancelled'].includes(status)) {
    db.runSql(
      `INSERT INTO whatsapp_send_history (
        queue_id, admission_no, student_name, class_name, section,
        doc_type, bill_no, doc_version, recipient_phone, message_ref,
        status, failure_reason, sent_by, sent_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        row.id, row.admission_no, row.student_name, row.class_name, row.section,
        row.doc_type, row.bill_no, row.doc_version, row.recipient_phone, String(message_ref || `WA-${row.id}`),
        status, String(error_message || ''), String(actor_id || row.actor_id || 'Admin'), nowIso(),
      ]
    );
  }
  return { ok: true };
}

function controlQueue(db, { action, ids = [] }) {
  ensureWhatsAppTables(db);
  const act = String(action || '').toLowerCase();
  if (act === 'cancel_pending') {
    db.runSql(`UPDATE whatsapp_send_queue SET status = 'Cancelled', updated_at = ? WHERE status IN ('Pending', 'Ready', 'Preparing PDF')`, [nowIso()]);
  } else if (act === 'retry_failed') {
    db.runSql(
      `UPDATE whatsapp_send_queue
       SET status = CASE WHEN pdf_path <> '' THEN 'Ready' ELSE 'Pending' END, error_message = '', updated_at = ?
       WHERE status = 'Failed' AND LENGTH(recipient_phone) >= 10`,
      [nowIso()]
    );
  } else if (act === 'cancel_ids' && ids.length > 0) {
    const ph = ids.map(() => '?').join(',');
    db.runSql(`UPDATE whatsapp_send_queue SET status = 'Cancelled', updated_at = ? WHERE id IN (${ph})`, [nowIso(), ...ids]);
  }
  return { ok: true };
}

function listQueue(db, filters = {}) {
  ensureWhatsAppTables(db);
  const where = ['1=1'];
  const params = [];
  if (filters.status && filters.status !== 'All') {
    where.push('status = ?');
    params.push(String(filters.status));
  }
  return db.queryAll(`SELECT * FROM whatsapp_send_queue WHERE ${where.join(' AND ')} ORDER BY id DESC LIMIT 500`, params);
}

function listHistory(db, filters = {}) {
  ensureWhatsAppTables(db);
  const where = ['1=1'];
  const params = [];
  if (filters.class_name && filters.class_name !== 'All') {
    where.push('class_name = ?');
    params.push(String(filters.class_name));
  }
  if (filters.section && filters.section !== 'All') {
    where.push('section = ?');
    params.push(String(filters.section));
  }
  if (filters.doc_type && filters.doc_type !== 'All') {
    where.push('doc_type = ?');
    params.push(String(filters.doc_type));
  }
  if (filters.status && filters.status !== 'All') {
    where.push('status = ?');
    params.push(String(filters.status));
  }
  if (filters.student) {
    where.push('(LOWER(student_name) LIKE ? OR CAST(admission_no AS TEXT) = ?)');
    params.push(`%${String(filters.student).toLowerCase()}%`, String(filters.student).trim());
  }
  return db.queryAll(`SELECT * FROM whatsapp_send_history WHERE ${where.join(' AND ')} ORDER BY id DESC LIMIT 500`, params);
}

module.exports = {
  ensureWhatsAppTables,
  validateWhatsAppPhone,
  renderTemplateText,
  listTemplates,
  saveTemplate,
  enqueueWhatsAppBatch,
  updateQueueItemStatus,
  controlQueue,
  listQueue,
  listHistory,
};

const assert = require('assert');
const initSqlJs = require('sql.js');
const wa = require('../electron/whatsapp-service.cjs');

function makeDbWrapper(sqlDb) {
  return {
    getDb: () => sqlDb,
    queryAll: (sql, params = []) => {
      const stmt = sqlDb.prepare(sql);
      stmt.bind(params);
      const rows = [];
      while (stmt.step()) rows.push(stmt.getAsObject());
      stmt.free();
      return rows;
    },
    queryOne: (sql, params = []) => {
      const stmt = sqlDb.prepare(sql);
      stmt.bind(params);
      const row = stmt.step() ? stmt.getAsObject() : null;
      stmt.free();
      return row;
    },
    runSql: (sql, params = []) => {
      sqlDb.run(sql, params);
      return { changes: sqlDb.getRowsModified() };
    },
    runBatch: (fn) => {
      sqlDb.run('BEGIN');
      try {
        const res = fn();
        sqlDb.run('COMMIT');
        return res;
      } catch (e) {
        try { sqlDb.run('ROLLBACK'); } catch {}
        throw e;
      }
    },
  };
}

async function main() {
  const SQL = await initSqlJs();
  const sqlDb = new SQL.Database();
  const db = makeDbWrapper(sqlDb);
  wa.ensureWhatsAppTables(db);

  // 1. Templates EN/UR
  const tpls = wa.listTemplates(db);
  assert(tpls.some((t) => t.code === 'FEE_VOUCHER' && t.language === 'en'));
  assert(tpls.some((t) => t.code === 'FEE_VOUCHER' && t.language === 'ur'));
  const rendered = wa.renderTemplateText(tpls.find((t) => t.code === 'FEE_VOUCHER' && t.language === 'en').body, {
    StudentName: 'Ayesha',
    ClassName: 'Play Group A',
    Month: 'December',
    BillNumber: '9110',
    TotalPayable: '3,000',
    DueDate: '10/12/2026',
    SchoolName: 'Native Public High School',
  });
  assert(rendered.includes('Ayesha') && rendered.includes('9110'));

  // 2. Phone validation
  assert.strictEqual(wa.validateWhatsAppPhone('0300-1234567').normalized, '923001234567');
  assert.strictEqual(wa.validateWhatsAppPhone('').status, 'missing');
  assert.strictEqual(wa.validateWhatsAppPhone('123').status, 'invalid');

  // 3. Bulk 430 + invalid numbers + duplicate prevention
  const items = [];
  for (let i = 1; i <= 430; i++) {
    items.push({
      admission_no: i,
      student_name: `Student ${i}`,
      class_name: 'Class 1',
      section: 'A',
      roll_no: i,
      doc_type: 'FEE_VOUCHER',
      bill_no: String(9000 + i),
      doc_version: 1,
      recipient_phone: i <= 425 ? `0300${String(1000000 + i)}` : '123',
      message_text: `Voucher #${9000 + i}`,
      pdf_path: `C:\\temp\\v_${i}.pdf`,
    });
  }
  const enq1 = wa.enqueueWhatsAppBatch(db, { items, actorId: 'Admin' });
  assert.strictEqual(enq1.queued, 425);
  assert.strictEqual(enq1.invalidNumbers, 5);

  // Duplicate enqueue must skip all 425 valid pending/ready items
  const enqDup = wa.enqueueWhatsAppBatch(db, { items: items.slice(0, 425), actorId: 'Admin' });
  assert.strictEqual(enqDup.queued, 0);
  assert.strictEqual(enqDup.skippedDuplicates, 425);

  // 4. Mark sent, retry failed, cancel pending, verify history persistence
  wa.updateQueueItemStatus(db, { id: enq1.queuedIds[0], status: 'Sent', message_ref: 'MSG-1' });
  const hist = wa.listHistory(db, { status: 'Sent' });
  assert.strictEqual(hist.length, 1);
  assert.strictEqual(hist[0].bill_no, '9001');

  wa.controlQueue(db, { action: 'cancel_pending' });
  const cancelled = wa.listQueue(db, { status: 'Cancelled' });
  assert(cancelled.length >= 424);

  console.log('ALL_WHATSAPP_SERVICE_AND_QUEUE_TESTS_PASSED');
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});

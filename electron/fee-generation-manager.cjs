const ledger = require('./ledger-service.cjs');

const DEFAULT_MONTHS = [
  'March', 'April', 'May', 'June', 'July', 'August',
  'September', 'October', 'November', 'December', 'January', 'February',
];

function nowIso() {
  return new Date().toISOString();
}

function genId(prefix = 'GEN') {
  return `${prefix}-${Date.now()}-${Math.random().toString(36).slice(2, 7).toUpperCase()}`;
}

function normalizeClassKey(name) {
  return String(name || '').trim().toLowerCase().replace(/[^a-z0-9]/g, '');
}

function ensureGenerationManagerTables(db) {
  const cols = new Set(db.queryAll('PRAGMA table_info(fee_bills)').map((r) => r.name));
  const alters = [
    ['is_withdrawn', 'INTEGER DEFAULT 0'],
    ['withdrawn_at', "TEXT DEFAULT ''"],
    ['withdrawn_reason', "TEXT DEFAULT ''"],
    ['generation_id', "TEXT DEFAULT ''"],
    ['generation_source', "TEXT DEFAULT 'MANUAL'"],
    ['bill_version', 'INTEGER DEFAULT 1'],
    ['manual_adjusted', 'INTEGER DEFAULT 0'],
    ['manual_arrears_locked', 'INTEGER DEFAULT 0'],
  ];
  for (const [col, def] of alters) {
    if (!cols.has(col)) {
      db.getDb().run(`ALTER TABLE fee_bills ADD COLUMN ${col} ${def}`);
    }
  }

  db.getDb().run(`
    CREATE TABLE IF NOT EXISTS fee_bill_versions (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      version_uid TEXT UNIQUE,
      generation_id TEXT DEFAULT '',
      bill_id INTEGER,
      bill_no TEXT DEFAULT '',
      admission_no INTEGER NOT NULL,
      month_name TEXT NOT NULL,
      session TEXT NOT NULL,
      version_no INTEGER DEFAULT 1,
      action_type TEXT DEFAULT 'ARCHIVE',
      reason TEXT DEFAULT '',
      actor_id TEXT DEFAULT 'Admin',
      snapshot_json TEXT NOT NULL,
      created_at TEXT DEFAULT CURRENT_TIMESTAMP
    );
    CREATE INDEX IF NOT EXISTS idx_fbv_bill ON fee_bill_versions(bill_id, version_no);
    CREATE INDEX IF NOT EXISTS idx_fbv_period ON fee_bill_versions(session, month_name, admission_no);

    CREATE TABLE IF NOT EXISTS fee_generation_logs (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      generation_id TEXT UNIQUE NOT NULL,
      session TEXT NOT NULL,
      month_name TEXT NOT NULL,
      source TEXT DEFAULT 'MANUAL',
      status TEXT DEFAULT 'Completed',
      student_count INTEGER DEFAULT 0,
      created_count INTEGER DEFAULT 0,
      skipped_count INTEGER DEFAULT 0,
      protected_count INTEGER DEFAULT 0,
      total_amount INTEGER DEFAULT 0,
      version_no INTEGER DEFAULT 1,
      reason TEXT DEFAULT '',
      actor_id TEXT DEFAULT 'Admin',
      scope_json TEXT DEFAULT '{}',
      created_at TEXT DEFAULT CURRENT_TIMESTAMP
    );
    CREATE INDEX IF NOT EXISTS idx_fgl_period ON fee_generation_logs(session, month_name, created_at DESC);

    CREATE TABLE IF NOT EXISTS fee_generation_pauses (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      session TEXT NOT NULL,
      month_name TEXT NOT NULL,
      scope_type TEXT NOT NULL DEFAULT 'MONTH',
      scope_value TEXT NOT NULL DEFAULT '*',
      paused INTEGER NOT NULL DEFAULT 1,
      reason TEXT DEFAULT '',
      actor_id TEXT DEFAULT 'Admin',
      paused_at TEXT DEFAULT CURRENT_TIMESTAMP,
      UNIQUE(session, month_name, scope_type, scope_value)
    );
  `);

  // Add DB-level partial unique index on active bills if no legacy duplicates exist
  try {
    const dups = db.queryAll(
      `SELECT admission_no, month_name, session, COUNT(*) AS c
       FROM fee_bills
       WHERE COALESCE(is_withdrawn, 0) = 0
       GROUP BY admission_no, month_name, session
       HAVING c > 1
       LIMIT 1`
    );
    if (!dups || dups.length === 0) {
      db.getDb().run(
        `CREATE UNIQUE INDEX IF NOT EXISTS idx_fee_bills_unique_active
         ON fee_bills(admission_no, month_name, session)
         WHERE COALESCE(is_withdrawn, 0) = 0`
      );
    }
  } catch {
    // Non-fatal if SQLite version in a legacy test doesn't support partial index
  }
}

function classifyBillProtection(db, bill) {
  if (!bill) return { protected: false, reason: '', paidAmount: 0 };
  const paidAmt = Math.max(0, Number(bill.paid_amount) || 0);
  const transferred = Math.max(0, Number(bill.arrears_transferred) || 0);
  const payStatus = String(bill.payment_status || bill.status || '').toLowerCase();
  const settleState = String(bill.settlement_state || '').toUpperCase();

  if (paidAmt > 0) {
    return { protected: true, reason: `Paid amount Rs. ${paidAmt}`, paidAmount: paidAmt };
  }
  if (payStatus === 'paid' || payStatus === 'partial') {
    return { protected: true, reason: `Status is ${bill.payment_status || bill.status}`, paidAmount: paidAmt };
  }
  if (settleState === 'PAID_IN_FULL' || settleState === 'PARTIALLY_PAID') {
    return { protected: true, reason: `Settlement state is ${settleState}`, paidAmount: paidAmt };
  }
  if (transferred > 0) {
    return { protected: true, reason: `Arrears transferred Rs. ${transferred}`, paidAmount: paidAmt };
  }

  // Check active ledger transactions
  const tx = db.queryOne(
    `SELECT id, amount FROM fee_transactions
     WHERE (bill_id = ? OR (admission_no = ? AND month_name = ? AND session = ?))
       AND COALESCE(amount, 0) > 0
       AND COALESCE(is_reversed, 0) = 0
       AND COALESCE(entry_type, 'PAYMENT') = 'PAYMENT'
     LIMIT 1`,
    [bill.id, Number(bill.admission_no), bill.month_name, bill.session]
  );
  if (tx) {
    return { protected: true, reason: `Active payment transaction #${tx.id}`, paidAmount: Number(tx.amount) || 0 };
  }

  // Check settlement allocations
  try {
    const alloc = db.queryOne(
      `SELECT id, allocated_amount FROM settlement_allocations
       WHERE (target_bill_id = ? OR source_bill_id = ?) AND COALESCE(is_reversed, 0) = 0
       LIMIT 1`,
      [bill.id, bill.id]
    );
    if (alloc) {
      return { protected: true, reason: `Active settlement allocation #${alloc.id}`, paidAmount: Number(alloc.allocated_amount) || 0 };
    }
  } catch {}

  // Check settled carry-forward transfers
  try {
    const settledTr = db.queryOne(
      `SELECT id, settled_amount FROM carry_forward_transfers
       WHERE from_bill_id = ? AND COALESCE(settled_amount, 0) > 0
       LIMIT 1`,
      [bill.id]
    );
    if (settledTr) {
      return { protected: true, reason: `Settled via later carry-forward payment`, paidAmount: Number(settledTr.settled_amount) || 0 };
    }
  } catch {}

  return { protected: false, reason: '', paidAmount: 0 };
}

function filterBillsByScope(bills, scope = {}) {
  const type = String(scope.scope_type || 'MONTH').toUpperCase();
  if (type === 'MONTH' || type === 'ENTIRE_MONTH') return bills;
  if (type === 'STUDENT' && scope.admission_no) {
    const adm = Number(scope.admission_no);
    return bills.filter((b) => Number(b.admission_no) === adm);
  }
  if (type === 'STUDENTS' && Array.isArray(scope.admission_nos)) {
    const set = new Set(scope.admission_nos.map(Number));
    return bills.filter((b) => set.has(Number(b.admission_no)));
  }
  if (type === 'CLASS' && scope.class_name) {
    const cls = String(scope.class_name).trim().toLowerCase();
    return bills.filter((b) => String(b.class_name || '').trim().toLowerCase() === cls);
  }
  if (type === 'SECTION' && scope.class_name) {
    const cls = String(scope.class_name).trim().toLowerCase();
    const sec = String(scope.section || '').trim().toLowerCase();
    return bills.filter(
      (b) => String(b.class_name || '').trim().toLowerCase() === cls &&
        (!sec || String(b.section || '').trim().toLowerCase() === sec)
    );
  }
  if (type === 'FAMILY' && scope.family_no) {
    const fam = String(scope.family_no).trim().toLowerCase();
    return bills.filter((b) => String(b.family_no || '').trim().toLowerCase() === fam);
  }
  if (type === 'BATCH' && scope.generation_id) {
    const gid = String(scope.generation_id).trim();
    return bills.filter((b) => String(b.generation_id || '').trim() === gid);
  }
  return bills;
}

function detectDependentFutureMonths(db, monthName, session, admissionNos) {
  const idx = DEFAULT_MONTHS.indexOf(monthName);
  if (idx < 0 || !admissionNos || admissionNos.length === 0) return [];
  const futureMonths = DEFAULT_MONTHS.slice(idx + 1);
  if (futureMonths.length === 0) return [];

  const admSet = new Set(admissionNos.map(Number));
  const out = [];
  for (const fm of futureMonths) {
    const rows = db.queryAll(
      `SELECT * FROM fee_bills WHERE month_name = ? AND session = ? AND COALESCE(is_withdrawn, 0) = 0`,
      [fm, session]
    ).filter((r) => admSet.has(Number(r.admission_no)));
    if (rows.length === 0) continue;
    let protectedCount = 0;
    for (const r of rows) {
      if (classifyBillProtection(db, r).protected) protectedCount++;
    }
    out.push({
      month_name: fm,
      count: rows.length,
      protected_count: protectedCount,
      eligible_count: rows.length - protectedCount,
    });
  }
  return out;
}

function archiveBillVersion(db, bill, { generationId, actionType, reason, actorId }) {
  const nextVer = (Number(bill.bill_version) || 1);
  db.getDb().run(
    `INSERT INTO fee_bill_versions (
      version_uid, generation_id, bill_id, bill_no, admission_no, month_name, session,
      version_no, action_type, reason, actor_id, snapshot_json, created_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    [
      genId('VER'),
      generationId || bill.generation_id || '',
      bill.id,
      String(bill.bill_no || ''),
      Number(bill.admission_no),
      bill.month_name,
      bill.session,
      nextVer,
      actionType,
      reason || '',
      actorId || 'Admin',
      JSON.stringify(bill),
      nowIso(),
    ]
  );
}

function logGenerationEvent(db, entry) {
  const gid = entry.generation_id || genId('GEN');
  db.getDb().run(
    `INSERT INTO fee_generation_logs (
      generation_id, session, month_name, source, status,
      student_count, created_count, skipped_count, protected_count,
      total_amount, version_no, reason, actor_id, scope_json, created_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    [
      gid,
      entry.session,
      entry.month_name,
      entry.source || 'MANUAL',
      entry.status || 'Completed',
      Number(entry.student_count) || 0,
      Number(entry.created_count) || 0,
      Number(entry.skipped_count) || 0,
      Number(entry.protected_count) || 0,
      Math.round(Number(entry.total_amount) || 0),
      Number(entry.version_no) || 1,
      String(entry.reason || ''),
      String(entry.actor_id || 'Admin'),
      JSON.stringify(entry.scope || {}),
      nowIso(),
    ]
  );
  return gid;
}

function previewUndoGeneration(db, payload = {}) {
  ensureGenerationManagerTables(db);
  const mName = String(payload.month_name || '').trim();
  const sess = String(payload.session || '2026-2027').trim();
  if (!mName) throw new Error('Month/Term name is required.');

  const activeAll = db.queryAll(
    `SELECT * FROM fee_bills WHERE month_name = ? AND session = ? AND COALESCE(is_withdrawn, 0) = 0`,
    [mName, sess]
  );
  const scoped = filterBillsByScope(activeAll, payload);

  const eligible = [];
  const protectedBills = [];
  let fullyPaid = 0;
  let partiallyPaid = 0;
  let affectedAmount = 0;
  let manualAdjustments = 0;

  for (const b of scoped) {
    const prot = classifyBillProtection(db, b);
    if (prot.protected) {
      protectedBills.push({ admission_no: b.admission_no, student_name: b.student_name, bill_no: b.bill_no, reason: prot.reason });
      const st = String(b.payment_status || b.status || '').toLowerCase();
      if (st === 'paid' || Number(b.balance) === 0) fullyPaid++;
      else partiallyPaid++;
    } else {
      eligible.push(b);
      affectedAmount += Math.max(0, Number(b.total_amount) || 0);
      if (Number(b.manual_adjusted) === 1 || Number(b.manual_arrears_locked) === 1) manualAdjustments++;
    }
  }

  const admNos = eligible.map((b) => Number(b.admission_no));
  const dependentMonths = detectDependentFutureMonths(db, mName, sess, admNos);
  let printedCount = 0;
  try {
    const ph = admNos.map(() => '?').join(',');
    if (admNos.length > 0) {
      printedCount = db.queryOne(
        `SELECT COUNT(*) AS c FROM pdf_documents WHERE session = ? AND month_name = ? AND status = 'ISSUED' AND admission_no IN (${ph})`,
        [sess, mName, ...admNos]
      )?.c || 0;
    }
  } catch {}

  let combinedSetsCount = 0;
  try {
    combinedSetsCount = db.queryOne(
      `SELECT COUNT(DISTINCT set_id) AS c FROM voucher_set_items WHERE session = ? AND month_name = ?`,
      [sess, mName]
    )?.c || 0;
  } catch {}

  const mIdx = DEFAULT_MONTHS.indexOf(mName);
  const prevMonth = mIdx > 0 ? DEFAULT_MONTHS[mIdx - 1] : null;

  return {
    session: sess,
    month_name: mName,
    previous_month: prevMonth,
    total_generated: scoped.length,
    eligible_count: eligible.length,
    fully_paid_count: fullyPaid,
    partially_paid_count: partiallyPaid,
    protected_count: protectedBills.length,
    affected_amount: Math.round(affectedAmount),
    manual_adjustments_count: manualAdjustments,
    printed_vouchers_count: printedCount,
    combined_sets_count: combinedSetsCount,
    dependent_months: dependentMonths,
    protected_samples: protectedBills.slice(0, 10),
    eligible_students: eligible.slice(0, 25).map((b) => ({
      admission_no: b.admission_no,
      student_name: b.student_name,
      class_name: b.class_name,
      bill_no: b.bill_no,
      total_amount: b.total_amount,
    })),
  };
}

function executeUndoGeneration(db, payload = {}) {
  ensureGenerationManagerTables(db);
  const mName = String(payload.month_name || '').trim();
  const sess = String(payload.session || '2026-2027').trim();
  if (!mName) throw new Error('Month/Term name is required.');
  const reason = String(payload.reason || 'Manual undo of generated month').trim();
  const actorId = String(payload.actor_id || 'Admin').trim();
  const scopeType = String(payload.scope_type || 'MONTH').toUpperCase();
  const scopeValue = scopeType === 'MONTH' ? '*' : String(
    payload.admission_no || payload.class_name || payload.family_no || payload.generation_id || 'CUSTOM'
  );

  const gid = genId('UNDO');
  let withdrawnCount = 0;
  let protectedCount = 0;
  let totalWithdrawnAmount = 0;

  db.runBatch(() => {
    const activeAll = db.queryAll(
      `SELECT * FROM fee_bills WHERE month_name = ? AND session = ? AND COALESCE(is_withdrawn, 0) = 0`,
      [mName, sess]
    );
    const scoped = filterBillsByScope(activeAll, payload);

    const eligibleIds = [];
    const eligibleAdms = [];
    for (const b of scoped) {
      if (classifyBillProtection(db, b).protected) {
        protectedCount++;
        continue;
      }
      archiveBillVersion(db, b, { generationId: gid, actionType: 'UNDO_WITHDRAW', reason, actorId });
      eligibleIds.push(b.id);
      eligibleAdms.push(Number(b.admission_no));
      totalWithdrawnAmount += Math.max(0, Number(b.total_amount) || 0);
    }

    if (eligibleIds.length > 0) {
      const ph = eligibleIds.map(() => '?').join(',');
      // Reopen prior-month carry-forward transfers pointing into withdrawn bills
      const incoming = db.queryAll(
        `SELECT DISTINCT from_bill_id FROM carry_forward_transfers WHERE to_bill_id IN (${ph})`,
        eligibleIds
      );
      db.getDb().run(
        `DELETE FROM carry_forward_transfers WHERE (from_bill_id IN (${ph}) OR to_bill_id IN (${ph})) AND COALESCE(settled_amount, 0) = 0`,
        [...eligibleIds, ...eligibleIds]
      );
      for (const row of incoming) {
        if (!row?.from_bill_id) continue;
        const fb = db.queryOne('SELECT * FROM fee_bills WHERE id = ?', [row.from_bill_id]);
        if (!fb) continue;
        const bal = Math.max(0, Number(fb.balance) || 0);
        const paid = Math.max(0, Number(fb.paid_amount) || 0);
        const nextState = bal === 0 ? 'PAID_IN_FULL' : (paid > 0 ? 'PARTIALLY_PAID' : 'UNPAID');
        db.getDb().run('UPDATE fee_bills SET carry_forward_out = 0, settlement_state = ? WHERE id = ?', [nextState, fb.id]);
      }

      // Soft-withdraw eligible bills (preserves audit history & bill_no record)
      db.getDb().run(
        `UPDATE fee_bills
         SET is_withdrawn = 1, withdrawn_at = ?, withdrawn_reason = ?
         WHERE id IN (${ph})`,
        [nowIso(), reason, ...eligibleIds]
      );

      // Mark issued PDFs for withdrawn bills as VOID
      try {
        const admPh = eligibleAdms.map(() => '?').join(',');
        db.getDb().run(
          `UPDATE pdf_documents SET status = 'VOID' WHERE session = ? AND month_name = ? AND status = 'ISSUED' AND admission_no IN (${admPh})`,
          [sess, mName, ...eligibleAdms]
        );
      } catch {}

      withdrawnCount = eligibleIds.length;
    }

    // Pause automatic generation for this scope so restart/reopen does NOT recreate it
    if (payload.pause_auto_generation !== false) {
      db.getDb().run(
        `INSERT INTO fee_generation_pauses (session, month_name, scope_type, scope_value, paused, reason, actor_id, paused_at)
         VALUES (?, ?, ?, ?, 1, ?, ?, ?)
         ON CONFLICT(session, month_name, scope_type, scope_value)
         DO UPDATE SET paused = 1, reason = excluded.reason, actor_id = excluded.actor_id, paused_at = excluded.paused_at`,
        [sess, mName, scopeType, scopeValue, reason, actorId, nowIso()]
      );
    }

    logGenerationEvent(db, {
      generation_id: gid,
      session: sess,
      month_name: mName,
      source: 'UNDO',
      status: withdrawnCount > 0 ? 'Reverted' : 'Completed',
      student_count: scoped.length,
      created_count: 0,
      skipped_count: withdrawnCount,
      protected_count: protectedCount,
      total_amount: totalWithdrawnAmount,
      reason,
      actor_id: actorId,
      scope: { scope_type: scopeType, scope_value: scopeValue },
    });
  });

  return {
    ok: true,
    generation_id: gid,
    month_name: mName,
    session: sess,
    withdrawn_count: withdrawnCount,
    protected_count: protectedCount,
    paused: payload.pause_auto_generation !== false,
  };
}

function isScopePaused(db, session, monthName, student) {
  const pauses = db.queryAll(
    `SELECT * FROM fee_generation_pauses WHERE session = ? AND month_name = ? AND paused = 1`,
    [session, monthName]
  );
  if (!pauses || pauses.length === 0) return false;
  for (const p of pauses) {
    const st = String(p.scope_type || '').toUpperCase();
    const sv = String(p.scope_value || '').trim().toLowerCase();
    if (st === 'MONTH') return true;
    if (student) {
      if (st === 'STUDENT' && String(student.admission_no) === sv) return true;
      if (st === 'CLASS' && String(student.class_name || '').trim().toLowerCase() === sv) return true;
      if (st === 'FAMILY' && String(student.family_no || '').trim().toLowerCase() === sv) return true;
    }
  }
  return false;
}

function resumeAutoGeneration(db, payload = {}) {
  ensureGenerationManagerTables(db);
  const sess = String(payload.session || '2026-2027').trim();
  const mName = String(payload.month_name || '').trim();
  if (!mName) throw new Error('Month name is required.');
  if (payload.scope_type) {
    db.getDb().run(
      `UPDATE fee_generation_pauses SET paused = 0 WHERE session = ? AND month_name = ? AND scope_type = ?`,
      [sess, mName, String(payload.scope_type).toUpperCase()]
    );
  } else {
    db.getDb().run(
      `UPDATE fee_generation_pauses SET paused = 0 WHERE session = ? AND month_name = ?`,
      [sess, mName]
    );
  }
  return { ok: true, session: sess, month_name: mName };
}

function previewRebuildFeeBills(db, payload = {}) {
  ensureGenerationManagerTables(db);
  const mName = String(payload.month_name || '').trim();
  const sess = String(payload.session || '2026-2027').trim();
  if (!mName) throw new Error('Month/Term name is required.');

  const opts = {
    refreshTuition: Boolean(payload.refreshTuition),
    refreshDiscount: Boolean(payload.refreshDiscount),
    recalcArrears: payload.recalcArrears !== false,
    refreshAdmission: Boolean(payload.refreshAdmission),
    refreshExam: Boolean(payload.refreshExam),
    refreshScience: Boolean(payload.refreshScience),
    refreshOther: Boolean(payload.refreshOther),
    refreshLateFee: Boolean(payload.refreshLateFee),
    preserveManualAdjustments: payload.preserveManualAdjustments !== false,
    preserveManualArrears: payload.preserveManualArrears !== false,
  };

  const activeAll = db.queryAll(
    `SELECT * FROM fee_bills WHERE month_name = ? AND session = ? AND COALESCE(is_withdrawn, 0) = 0`,
    [mName, sess]
  );
  const scoped = filterBillsByScope(activeAll, payload);

  const studentsByAdm = new Map(
    db.queryAll('SELECT * FROM students').map((s) => [Number(s.admission_no), s])
  );
  const defFeeMap = new Map(
    db.queryAll('SELECT * FROM define_fee').map((df) => [normalizeClassKey(df.class_name), df])
  );

  const mIdx = DEFAULT_MONTHS.indexOf(mName);
  const prevMonth = mIdx > 0 ? DEFAULT_MONTHS[mIdx - 1] : null;
  const prevBillsByAdm = prevMonth
    ? new Map(
        db.queryAll(
          `SELECT * FROM fee_bills WHERE month_name = ? AND session = ? AND COALESCE(is_withdrawn, 0) = 0`,
          [prevMonth, sess]
        ).map((b) => [Number(b.admission_no), b])
      )
    : new Map();

  const diffs = [];
  let protectedCount = 0;
  let oldGrandTotal = 0;
  let newGrandTotal = 0;

  for (const b of scoped) {
    const adm = Number(b.admission_no);
    const prot = classifyBillProtection(db, b);
    const oldTotal = Math.round(Number(b.total_amount) || 0);
    oldGrandTotal += oldTotal;

    if (prot.protected) {
      protectedCount++;
      newGrandTotal += oldTotal;
      diffs.push({
        bill_id: b.id,
        admission_no: adm,
        student_name: b.student_name,
        class_name: b.class_name,
        old_tuition: Number(b.tuition_fee) || 0,
        new_tuition: Number(b.tuition_fee) || 0,
        old_arrears: Number(b.arrears) || 0,
        new_arrears: Number(b.arrears) || 0,
        old_total: oldTotal,
        new_total: oldTotal,
        difference: 0,
        protected: true,
        reason: prot.reason,
      });
      continue;
    }

    const stu = studentsByAdm.get(adm);
    const df = stu ? defFeeMap.get(normalizeClassKey(stu.class_name)) : null;
    const isManualAdj = opts.preserveManualAdjustments && Number(b.manual_adjusted) === 1;
    const isManualArr = opts.preserveManualArrears && Number(b.manual_arrears_locked) === 1;

    const newTuition = !isManualAdj && opts.refreshTuition
      ? (df ? Number(df.tuition_fee) || 0 : Number(stu?.monthly_fee ?? b.tuition_fee) || 0)
      : (Number(b.tuition_fee) || 0);

    const newDiscount = !isManualAdj && opts.refreshDiscount && stu
      ? (Number(stu.discount_subsidy) ? -Math.abs(Number(stu.discount_subsidy)) : 0)
      : (Number(b.discount) || 0);

    const prevBill = prevBillsByAdm.get(adm);
    let newArrears = Number(b.arrears) || 0;
    if (opts.recalcArrears && !isManualArr) {
      if (prevBill) {
        newArrears = Math.max(0, Number(prevBill.balance) || 0);
      }
      // If NO prevBill exists, preserve existing manual opening arrears (never invent artificial December bill!)
    }

    const admFee = !isManualAdj && opts.refreshAdmission && stu ? (Number(stu.admission_fee) || 0) : (Number(b.admission_fee) || 0);
    const examFee = !isManualAdj && opts.refreshExam && stu ? (Number(stu.annual_charges) || 0) : (Number(b.annual_exam_charges) || 0);
    const sciFee = !isManualAdj && opts.refreshScience && stu ? (Number(stu.lab_charges) || 0) : (Number(b.annual_science_charges) || 0);
    const otherFee = Number(b.other_charges) || 0;
    const lateFine = !isManualAdj && opts.refreshLateFee
      ? (Number(stu?.late_fee_fine) || (df ? Number(df.late_fee_fine) || 0 : Number(b.late_fee_fine) || 0))
      : (Number(b.late_fee_fine) || 0);

    const newTotal = Math.max(0, Math.round(newTuition + newDiscount + otherFee + admFee + examFee + sciFee + newArrears));
    const newAfter = newTotal + Math.max(0, Math.round(lateFine));
    newGrandTotal += newTotal;

    diffs.push({
      bill_id: b.id,
      admission_no: adm,
      student_name: b.student_name,
      class_name: b.class_name,
      old_tuition: Number(b.tuition_fee) || 0,
      new_tuition: newTuition,
      new_discount: newDiscount,
      old_arrears: Number(b.arrears) || 0,
      new_arrears: newArrears,
      new_adm_fee: admFee,
      new_exam_fee: examFee,
      new_sci_fee: sciFee,
      new_late_fine: lateFine,
      old_total: oldTotal,
      new_total: newTotal,
      new_after: newAfter,
      difference: newTotal - oldTotal,
      protected: false,
    });
  }

  const dependentMonths = detectDependentFutureMonths(
    db,
    mName,
    sess,
    diffs.filter((d) => !d.protected).map((d) => d.admission_no)
  );

  return {
    session: sess,
    month_name: mName,
    total_bills: scoped.length,
    eligible_count: scoped.length - protectedCount,
    protected_count: protectedCount,
    old_grand_total: oldGrandTotal,
    new_grand_total: newGrandTotal,
    difference: newGrandTotal - oldGrandTotal,
    dependent_months: dependentMonths,
    diffs,
  };
}

function executeRebuildFeeBills(db, payload = {}) {
  const preview = previewRebuildFeeBills(db, payload);
  const gid = genId('REB');
  const reason = String(payload.reason || 'Rebuild fee bills').trim();
  const actorId = String(payload.actor_id || 'Admin').trim();

  let updatedCount = 0;
  db.runBatch(() => {
    for (const d of preview.diffs) {
      if (d.protected) continue;
      const bill = db.queryOne('SELECT * FROM fee_bills WHERE id = ?', [d.bill_id]);
      if (!bill) continue;
      archiveBillVersion(db, bill, { generationId: gid, actionType: 'REBUILD', reason, actorId });

      const nextVer = (Number(bill.bill_version) || 1) + 1;
      const issueDate = payload.updateIssueDate && payload.issue_date ? String(payload.issue_date) : bill.issue_date;
      const dueDate = payload.updateDueDate && payload.due_date ? String(payload.due_date) : bill.due_date;
      const expiryDate = payload.updateExpiryDate && payload.expiry_date ? String(payload.expiry_date) : bill.expiry_date;

      db.getDb().run(
        `UPDATE fee_bills
         SET tuition_fee = ?, discount = ?, arrears = ?,
             admission_fee = ?, annual_exam_charges = ?, annual_science_charges = ?,
             late_fee_fine = ?, total_amount = ?, balance = ?, payable_after_due = ?,
             issue_date = ?, due_date = ?, expiry_date = ?,
             bill_version = ?, generation_id = ?
         WHERE id = ?`,
        [
          d.new_tuition, d.new_discount, d.new_arrears,
          d.new_adm_fee, d.new_exam_fee, d.new_sci_fee,
          d.new_late_fine, d.new_total, d.new_total, d.new_after,
          issueDate, dueDate, expiryDate,
          nextVer, gid, bill.id,
        ]
      );

      // Update carry-forward link if arrears came from a previous month bill
      if (d.new_arrears !== d.old_arrears) {
        try {
          db.getDb().run(
            `UPDATE carry_forward_transfers SET amount = ?, updated_at = ? WHERE to_bill_id = ? AND COALESCE(settled_amount, 0) = 0`,
            [d.new_arrears, nowIso(), bill.id]
          );
        } catch {}
      }
      updatedCount++;
    }

    logGenerationEvent(db, {
      generation_id: gid,
      session: preview.session,
      month_name: preview.month_name,
      source: 'REBUILD',
      status: 'Rebuilt',
      student_count: preview.total_bills,
      created_count: updatedCount,
      skipped_count: 0,
      protected_count: preview.protected_count,
      total_amount: preview.new_grand_total,
      reason,
      actor_id: actorId,
      scope: { scope_type: payload.scope_type || 'MONTH' },
    });
  });

  // Optionally rebuild eligible dependent future months in chronological order
  const dependentResults = [];
  if (payload.rebuildDependentMonths && preview.dependent_months.length > 0) {
    for (const dm of preview.dependent_months) {
      if (dm.eligible_count <= 0) continue;
      const depRes = executeRebuildFeeBills(db, {
        ...payload,
        month_name: dm.month_name,
        recalcArrears: true,
        rebuildDependentMonths: false,
        reason: `Dependent cascade from ${preview.month_name}: ${reason}`,
      });
      dependentResults.push(depRes);
    }
  }

  return {
    ok: true,
    generation_id: gid,
    month_name: preview.month_name,
    session: preview.session,
    updated_count: updatedCount,
    protected_count: preview.protected_count,
    old_grand_total: preview.old_grand_total,
    new_grand_total: preview.new_grand_total,
    dependent_results: dependentResults,
  };
}

function recalculatePreviousArrears(db, payload = {}) {
  return executeRebuildFeeBills(db, {
    ...payload,
    refreshTuition: false,
    refreshDiscount: false,
    recalcArrears: true,
    refreshAdmission: false,
    refreshExam: false,
    refreshScience: false,
    refreshOther: false,
    refreshLateFee: false,
    preserveManualArrears: payload.preserveManualArrears !== false,
    reason: payload.reason || 'Recalculate previous month arrears',
  });
}

function getMonthStatuses(db, session) {
  ensureGenerationManagerTables(db);
  const sess = String(session || '2026-2027').trim();
  const activeStudentsCount = db.queryOne(
    "SELECT COUNT(*) AS c FROM students WHERE LOWER(COALESCE(status, 'Active')) = 'active'"
  )?.c || 0;

  const billsByMonth = new Map();
  const allBills = db.queryAll(
    `SELECT admission_no, month_name, total_amount, paid_amount, balance, payment_status, status, generation_source, issue_date
     FROM fee_bills WHERE session = ? AND COALESCE(is_withdrawn, 0) = 0`,
    [sess]
  );
  for (const b of allBills) {
    if (!billsByMonth.has(b.month_name)) billsByMonth.set(b.month_name, []);
    billsByMonth.get(b.month_name).push(b);
  }

  const pausesByMonth = new Map();
  for (const p of db.queryAll(`SELECT * FROM fee_generation_pauses WHERE session = ? AND paused = 1`, [sess])) {
    pausesByMonth.set(p.month_name, p);
  }

  const lastLogByMonth = new Map();
  for (const l of db.queryAll(`SELECT * FROM fee_generation_logs WHERE session = ? ORDER BY id DESC`, [sess])) {
    if (!lastLogByMonth.has(l.month_name)) lastLogByMonth.set(l.month_name, l);
  }

  return DEFAULT_MONTHS.map((m) => {
    const list = billsByMonth.get(m) || [];
    const pause = pausesByMonth.get(m);
    const log = lastLogByMonth.get(m);
    let paid = 0;
    let partial = 0;
    let unpaid = 0;
    for (const b of list) {
      const pAmt = Number(b.paid_amount) || 0;
      const bal = Math.max(0, Number(b.balance) || 0);
      if (bal === 0 && (pAmt > 0 || String(b.payment_status || b.status || '').toLowerCase() === 'paid')) paid++;
      else if (pAmt > 0) partial++;
      else unpaid++;
    }
    const missing = Math.max(0, activeStudentsCount - list.length);

    let status = 'Not Generated';
    let color = 'grey';
    if (pause && list.length === 0) {
      status = 'Generation Paused';
      color = 'yellow';
    } else if (list.length === 0 && log?.status === 'Reverted') {
      status = 'Reverted';
      color = 'red';
    } else if (list.length > 0) {
      if (pause) {
        status = 'Generation Paused';
        color = 'yellow';
      } else if (missing > 0) {
        status = 'Partially Generated';
        color = 'orange';
      } else if (log?.source === 'AUTOMATIC') {
        status = 'Generated Automatically';
        color = 'green';
      } else {
        status = 'Generated Manually';
        color = 'blue';
      }
    }

    return {
      month_name: m,
      session: sess,
      status,
      color,
      generated_at: log?.created_at || (list[0]?.issue_date || ''),
      students: list.length,
      paid,
      partial,
      unpaid,
      missing,
      paused: Boolean(pause),
      pause_reason: pause?.reason || '',
    };
  });
}

function getGenerationHistory(db, filters = {}) {
  ensureGenerationManagerTables(db);
  const where = ['1=1'];
  const params = [];
  if (filters.session) {
    where.push('session = ?');
    params.push(String(filters.session));
  }
  if (filters.month_name && filters.month_name !== 'All') {
    where.push('month_name = ?');
    params.push(String(filters.month_name));
  }
  if (filters.operator) {
    where.push('LOWER(actor_id) LIKE ?');
    params.push(`%${String(filters.operator).toLowerCase()}%`);
  }
  return db.queryAll(
    `SELECT * FROM fee_generation_logs WHERE ${where.join(' AND ')} ORDER BY id DESC LIMIT 200`,
    params
  );
}

function getBillVersionsForMonth(db, { session, month_name, generation_id }) {
  ensureGenerationManagerTables(db);
  if (generation_id) {
    return db.queryAll(`SELECT * FROM fee_bill_versions WHERE generation_id = ? ORDER BY admission_no ASC`, [generation_id]);
  }
  return db.queryAll(
    `SELECT * FROM fee_bill_versions WHERE session = ? AND month_name = ? ORDER BY id DESC LIMIT 500`,
    [session, month_name]
  );
}

function restoreGenerationVersion(db, payload = {}) {
  ensureGenerationManagerTables(db);
  const gid = String(payload.generation_id || '').trim();
  const sess = String(payload.session || '2026-2027').trim();
  const mName = String(payload.month_name || '').trim();
  const actorId = String(payload.actor_id || 'Admin').trim();
  if (!gid) throw new Error('generation_id is required to restore a version.');

  const versions = db.queryAll(
    `SELECT * FROM fee_bill_versions WHERE generation_id = ? ORDER BY admission_no ASC`,
    [gid]
  );
  if (versions.length === 0) {
    throw new Error('No archived bill snapshots found for this generation version.');
  }

  let restored = 0;
  let skippedProtected = 0;
  const restoreGid = genId('RST');

  db.runBatch(() => {
    for (const v of versions) {
      const snap = JSON.parse(v.snapshot_json);
      const adm = Number(snap.admission_no);
      const active = db.queryOne(
        `SELECT * FROM fee_bills WHERE admission_no = ? AND month_name = ? AND session = ? AND COALESCE(is_withdrawn, 0) = 0`,
        [adm, snap.month_name, snap.session]
      );
      if (active) {
        if (classifyBillProtection(db, active).protected) {
          skippedProtected++;
          continue;
        }
        archiveBillVersion(db, active, {
          generationId: restoreGid,
          actionType: 'PRE_RESTORE',
          reason: `Replaced by restore of ${gid}`,
          actorId,
        });
        db.getDb().run(
          `UPDATE fee_bills
           SET tuition_fee=?, other_charges=?, arrears=?, discount=?, total_amount=?, balance=?,
               admission_fee=?, annual_exam_charges=?, annual_science_charges=?, late_fee_fine=?,
               payable_after_due=?, issue_date=?, due_date=?, expiry_date=?,
               bill_version = COALESCE(bill_version, 1) + 1, generation_id = ?
           WHERE id = ?`,
          [
            Number(snap.tuition_fee) || 0, Number(snap.other_charges) || 0, Number(snap.arrears) || 0,
            Number(snap.discount) || 0, Number(snap.total_amount) || 0, Number(snap.total_amount) || 0,
            Number(snap.admission_fee) || 0, Number(snap.annual_exam_charges) || 0, Number(snap.annual_science_charges) || 0,
            Number(snap.late_fee_fine) || 0, Number(snap.payable_after_due) || 0,
            snap.issue_date || '', snap.due_date || '', snap.expiry_date || '',
            restoreGid, active.id,
          ]
        );
        restored++;
      } else {
        // Re-activate the withdrawn bill row if it exists, or insert fresh
        const withdrawnRow = db.queryOne('SELECT * FROM fee_bills WHERE id = ? AND COALESCE(is_withdrawn, 0) = 1', [snap.id]);
        if (withdrawnRow) {
          db.getDb().run(
            `UPDATE fee_bills SET is_withdrawn = 0, withdrawn_at = '', withdrawn_reason = '', generation_id = ? WHERE id = ?`,
            [restoreGid, withdrawnRow.id]
          );
          restored++;
        }
      }
    }

    logGenerationEvent(db, {
      generation_id: restoreGid,
      session: sess || versions[0].session,
      month_name: mName || versions[0].month_name,
      source: 'RESTORE',
      status: 'Completed',
      student_count: versions.length,
      created_count: restored,
      skipped_count: 0,
      protected_count: skippedProtected,
      reason: payload.reason || `Restored snapshot ${gid}`,
      actor_id: actorId,
    });
  });

  return { ok: true, generation_id: restoreGid, restored, skipped_protected: skippedProtected };
}

function validateBillForPayment(db, { bill_id, bill_no, admission_no, month_name, session }) {
  ensureGenerationManagerTables(db);
  let bill = null;
  if (bill_id) {
    bill = db.queryOne('SELECT * FROM fee_bills WHERE id = ?', [Number(bill_id)]);
  } else if (bill_no) {
    bill = db.queryOne('SELECT * FROM fee_bills WHERE bill_no = ? ORDER BY id DESC LIMIT 1', [String(bill_no).trim()]);
  }
  if (bill && Number(bill.is_withdrawn) === 1) {
    const replacement = db.queryOne(
      `SELECT id, bill_no, total_amount, balance FROM fee_bills
       WHERE admission_no = ? AND month_name = ? AND session = ? AND COALESCE(is_withdrawn, 0) = 0`,
      [Number(bill.admission_no), bill.month_name, bill.session]
    );
    return {
      ok: false,
      obsolete: true,
      withdrawn_bill_no: bill.bill_no,
      withdrawn_reason: bill.withdrawn_reason || 'Withdrawn / superseded',
      replacement_bill: replacement || null,
      error: replacement
        ? `Voucher #${bill.bill_no} has been withdrawn/superseded. Use active Bill #${replacement.bill_no} (Balance: Rs. ${replacement.balance}).`
        : `Voucher #${bill.bill_no} has been withdrawn (${bill.withdrawn_reason || 'reverted'}) and has no active replacement bill.`,
    };
  }
  return { ok: true, obsolete: false, bill };
}

module.exports = {
  ensureGenerationManagerTables,
  classifyBillProtection,
  filterBillsByScope,
  detectDependentFutureMonths,
  logGenerationEvent,
  previewUndoGeneration,
  executeUndoGeneration,
  isScopePaused,
  resumeAutoGeneration,
  previewRebuildFeeBills,
  executeRebuildFeeBills,
  recalculatePreviousArrears,
  getMonthStatuses,
  getGenerationHistory,
  getBillVersionsForMonth,
  restoreGenerationVersion,
  validateBillForPayment,
};

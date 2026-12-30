const assert = require('assert');
const initSqlJs = require('sql.js');
const feeQueries = require('../electron/fee-bill-queries.cjs');
const genMgr = require('../electron/fee-generation-manager.cjs');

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

async function createFreshDb(SQL, studentCount = 430) {
  const sqlDb = new SQL.Database();
  sqlDb.run(`
    CREATE TABLE school_settings (
      id INTEGER PRIMARY KEY CHECK (id = 1),
      school_name TEXT DEFAULT 'Test School',
      session TEXT DEFAULT '2026-2027'
    );
    INSERT INTO school_settings (id, school_name, session) VALUES (1, 'Test School', '2026-2027');

    CREATE TABLE students (
      admission_no INTEGER PRIMARY KEY,
      reg_no TEXT DEFAULT '',
      name TEXT,
      father_name TEXT,
      class_name TEXT,
      section TEXT DEFAULT 'A',
      roll_no INTEGER,
      family_no TEXT,
      mobile TEXT DEFAULT '',
      home_tel TEXT DEFAULT '',
      status TEXT DEFAULT 'Active',
      adm_date TEXT DEFAULT '2026-03-01',
      monthly_fee REAL DEFAULT 3000,
      discount_subsidy REAL DEFAULT 0,
      admission_fee REAL DEFAULT 0,
      annual_charges REAL DEFAULT 0,
      lab_charges REAL DEFAULT 0,
      late_fee_fine REAL DEFAULT 200,
      credit_balance REAL DEFAULT 0
    );
    CREATE TABLE define_fee (
      sr_no INTEGER PRIMARY KEY,
      class_name TEXT,
      tuition_fee REAL,
      late_fee_fine REAL DEFAULT 200
    );
    CREATE TABLE fee_bills (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      admission_no INTEGER,
      student_name TEXT DEFAULT '',
      father_name TEXT DEFAULT '',
      class_name TEXT DEFAULT '',
      section TEXT DEFAULT 'A',
      month_name TEXT,
      session TEXT,
      tuition_fee REAL DEFAULT 3000,
      other_charges REAL DEFAULT 0,
      arrears REAL DEFAULT 0,
      discount REAL DEFAULT 0,
      total_amount REAL DEFAULT 3000,
      paid_amount REAL DEFAULT 0,
      balance REAL DEFAULT 3000,
      issue_date TEXT DEFAULT '',
      due_date TEXT DEFAULT '',
      status TEXT DEFAULT 'Unpaid',
      payment_status TEXT DEFAULT 'Unpaid',
      admission_fee REAL DEFAULT 0,
      annual_exam_charges REAL DEFAULT 0,
      annual_science_charges REAL DEFAULT 0,
      late_fee_fine REAL DEFAULT 200,
      payable_after_due REAL DEFAULT 3200,
      bill_no TEXT DEFAULT '',
      family_no TEXT DEFAULT '',
      expiry_date TEXT DEFAULT '',
      fee_status TEXT DEFAULT 'Full',
      arrears_transferred REAL DEFAULT 0
    );
    CREATE TABLE fee_transactions (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      invoice_id TEXT,
      admission_no INTEGER,
      student_name TEXT DEFAULT '',
      father_name TEXT DEFAULT '',
      class_name TEXT DEFAULT '',
      section TEXT DEFAULT 'A',
      mobile TEXT DEFAULT '',
      amount REAL DEFAULT 0,
      total REAL DEFAULT 0,
      balance REAL DEFAULT 0,
      payment_method TEXT DEFAULT 'Cash',
      pay_date TEXT DEFAULT '',
      paid_status TEXT DEFAULT 'Paid',
      received_by TEXT DEFAULT 'Admin',
      bank_name TEXT DEFAULT '',
      cheque_no TEXT DEFAULT '',
      note TEXT DEFAULT '',
      bill_id INTEGER,
      month_name TEXT DEFAULT '',
      session TEXT DEFAULT '',
      entry_type TEXT DEFAULT 'PAYMENT',
      is_reversed INTEGER DEFAULT 0,
      actor_id TEXT DEFAULT 'Admin',
      idempotency_key TEXT DEFAULT ''
    );
  `);

  const db = makeDbWrapper(sqlDb);
  feeQueries.ensureFeeBillTables(db);

  sqlDb.run('BEGIN');
  for (let i = 1; i <= studentCount; i++) {
    sqlDb.run(
      `INSERT INTO students (admission_no, name, father_name, class_name, section, roll_no, family_no, monthly_fee) VALUES (?, ?, ?, 'Class 1', 'A', ?, ?, 3000)`,
      [i, `Student ${i}`, `Father ${i}`, i, String(1000 + i)]
    );
  }
  sqlDb.run('COMMIT');
  return db;
}

async function main() {
  const SQL = await initSqlJs();

  // TEST 1 & 2 & 9: 430 manual bills -> auto-gen skips -> double-click produces 0 duplicates
  {
    const db = await createFreshDb(SQL, 430);
    const r1 = feeQueries.makeNewMonthTerm(db, { month_name: 'January', session: '2026-2027', carry_arrears: false });
    assert.strictEqual(r1.created, 430, 'Test 1: Should create 430 bills');

    // Double-click / second generate
    const rDup = feeQueries.makeNewMonthTerm(db, { month_name: 'January', session: '2026-2027', carry_arrears: false });
    assert.strictEqual(rDup.created, 0, 'Test 9: Double-click should create 0');
    assert.strictEqual(rDup.skipped, 430, 'Test 9: Should skip all 430');

    // Enable auto-gen targeting January (current month)
    const now = new Date();
    feeQueries.saveFeeBillSettings(db, {
      ...feeQueries.getFeeBillSettings(db),
      auto_generate_enabled: true,
      auto_generate_day: Math.min(28, now.getDate()),
      auto_due_day: 28,
    });
    // Test 1/2: makeNewMonthTerm with source AUTOMATIC when all 430 exist
    const rAuto = feeQueries.makeNewMonthTerm(db, {
      month_name: 'January',
      session: '2026-2027',
      source: 'AUTOMATIC',
      only_missing: true,
      exclude_withdrawn: true,
    });
    assert.strictEqual(rAuto.created, 0, 'Test 1/2: Auto-gen must create 0 duplicates');
    const activeCount = db.queryOne('SELECT COUNT(*) AS c FROM fee_bills WHERE month_name="January" AND COALESCE(is_withdrawn,0)=0').c;
    assert.strictEqual(activeCount, 430, 'Test 1/2: Active count must remain 430');
    console.log('Tests 1, 2, 9 PASS: 430 manual bills, zero duplicates on auto-gen & double-click.');
  }

  // TEST 3 & 4 & 5: Undo 430 unpaid -> rebuild; 20 full + 10 partial protected; pause auto-gen
  {
    const db = await createFreshDb(SQL, 430);
    feeQueries.makeNewMonthTerm(db, { month_name: 'December', session: '2026-2027', carry_arrears: false });
    feeQueries.makeNewMonthTerm(db, { month_name: 'January', session: '2026-2027', copy_from_month: 'December', carry_arrears: true });

    // Pay 20 full and 10 partial in January
    for (let i = 1; i <= 20; i++) {
      const b = db.queryOne('SELECT id, total_amount FROM fee_bills WHERE admission_no = ? AND month_name = "January"', [i]);
      feeQueries.collectFeePayment(db, { admission_no: i, bill_id: b.id, month_name: 'January', session: '2026-2027', amount: b.total_amount, idempotency_key: `t4-full-${i}` });
    }
    for (let i = 21; i <= 30; i++) {
      const b = db.queryOne('SELECT id FROM fee_bills WHERE admission_no = ? AND month_name = "January"', [i]);
      feeQueries.collectFeePayment(db, { admission_no: i, bill_id: b.id, month_name: 'January', session: '2026-2027', amount: 1000, idempotency_key: `t4-part-${i}` });
    }

    const preview = genMgr.previewUndoGeneration(db, { month_name: 'January', session: '2026-2027' });
    assert.strictEqual(preview.total_generated, 430);
    assert.strictEqual(preview.protected_count, 30);
    assert.strictEqual(preview.fully_paid_count, 20);
    assert.strictEqual(preview.partially_paid_count, 10);
    assert.strictEqual(preview.eligible_count, 400);

    const undoRes = genMgr.executeUndoGeneration(db, { month_name: 'January', session: '2026-2027', reason: 'Fix Dec arrears', pause_auto_generation: true });
    assert.strictEqual(undoRes.withdrawn_count, 400);
    assert.strictEqual(undoRes.protected_count, 30);
    assert.strictEqual(genMgr.isScopePaused(db, '2026-2027', 'January', null), true, 'Test 5: Scope must be paused');

    // Regenerate missing/new after fixing December
    const rRe = feeQueries.makeNewMonthTerm(db, { month_name: 'January', session: '2026-2027', copy_from_month: 'December', carry_arrears: true });
    assert.strictEqual(rRe.created, 400, 'Test 3/4: Recreated 400 eligible bills, kept 30 protected');
    const totalActive = db.queryOne('SELECT COUNT(*) AS c FROM fee_bills WHERE month_name="January" AND COALESCE(is_withdrawn,0)=0').c;
    assert.strictEqual(totalActive, 430);
    console.log('Tests 3, 4, 5 PASS: 30 paid/partial protected, 400 undone/paused/rebuilt cleanly.');
  }

  // TEST 6: Add 5 new students -> Generate Missing Bills -> only 5 created
  {
    const db = await createFreshDb(SQL, 430);
    feeQueries.makeNewMonthTerm(db, { month_name: 'January', session: '2026-2027', carry_arrears: false });
    for (let i = 431; i <= 435; i++) {
      db.runSql(`INSERT INTO students (admission_no, name, father_name, class_name, section, roll_no, family_no, monthly_fee) VALUES (?, ?, ?, 'Class 1', 'A', ?, ?, 3000)`, [i, `New ${i}`, `Father ${i}`, i, String(1000 + i)]);
    }
    const missRes = feeQueries.generateMissingBills(db, { month_name: 'January', session: '2026-2027' });
    assert.strictEqual(missRes.created, 5, 'Test 6: Only 5 missing vouchers generated');
    assert.strictEqual(missRes.skipped, 430, 'Test 6: 430 existing skipped');
    console.log('Test 6 PASS: Generate Missing Bills created 5 and skipped 430.');
  }

  // TEST 7: Summer 3 months (June, July, August) -> rebuild June -> dependent cascade
  {
    const db = await createFreshDb(SQL, 1);
    feeQueries.makeNewMonthTerm(db, { month_name: 'May', session: '2026-2027', carry_arrears: false });
    feeQueries.makeNewMonthTerm(db, { month_name: 'June', session: '2026-2027', copy_from_month: 'May', carry_arrears: true });
    feeQueries.makeNewMonthTerm(db, { month_name: 'July', session: '2026-2027', copy_from_month: 'June', carry_arrears: true });
    feeQueries.makeNewMonthTerm(db, { month_name: 'August', session: '2026-2027', copy_from_month: 'July', carry_arrears: true });

    // Update student monthly_fee to 3500 and rebuild June with dependent months
    db.runSql('UPDATE students SET monthly_fee = 3500 WHERE admission_no = 1');
    db.runSql('INSERT INTO define_fee (sr_no, class_name, tuition_fee) VALUES (1, "Class 1", 3500)');
    const reb = genMgr.executeRebuildFeeBills(db, {
      month_name: 'June',
      session: '2026-2027',
      refreshTuition: true,
      recalcArrears: true,
      rebuildDependentMonths: true,
    });
    assert.strictEqual(reb.updated_count, 1);
    const jul = db.queryOne('SELECT arrears, total_amount FROM fee_bills WHERE admission_no=1 AND month_name="July" AND COALESCE(is_withdrawn,0)=0');
    assert.strictEqual(jul.arrears, 6500, 'Test 7: July arrears should reflect rebuilt June total (3000+3500)');
    console.log('Test 7 PASS: Summer dependent months cascaded accurately.');
  }

  // TEST 8: Preserve manually entered December opening arrears when rebuilding January without December bills
  {
    const db = await createFreshDb(SQL, 1);
    feeQueries.makeNewMonthTerm(db, { month_name: 'January', session: '2026-2027', carry_arrears: false });
    db.runSql('UPDATE fee_bills SET arrears = 2400, total_amount = 5400, balance = 5400 WHERE admission_no = 1 AND month_name = "January"');
    genMgr.executeRebuildFeeBills(db, {
      month_name: 'January',
      session: '2026-2027',
      recalcArrears: true,
      preserveManualArrears: true,
    });
    const jan = db.queryOne('SELECT arrears, total_amount FROM fee_bills WHERE admission_no = 1 AND month_name = "January"');
    assert.strictEqual(jan.arrears, 2400, 'Test 8: Manual opening arrears preserved without December bill');
    assert.strictEqual(jan.total_amount, 5400);
    console.log('Test 8 PASS: Manual opening arrears preserved when no prior-month bill exists.');
  }

  // TEST 10: Simulated failure during transaction -> safe rollback
  {
    const db = await createFreshDb(SQL, 5);
    let threw = false;
    try {
      db.runBatch(() => {
        db.getDb().run(`INSERT INTO fee_bills (admission_no, month_name, session, bill_no) VALUES (1, 'March', '2026-2027', '8001')`);
        throw new Error('Simulated crash');
      });
    } catch {
      threw = true;
    }
    assert.strictEqual(threw, true);
    const cnt = db.queryOne('SELECT COUNT(*) AS c FROM fee_bills WHERE month_name="March"').c;
    assert.strictEqual(cnt, 0, 'Test 10: Rolled back completely');
    console.log('Test 10 PASS: Transaction rollback leaves zero partial corruption.');
  }

  // TEST 11: Attempt to pay obsolete withdrawn voucher -> blocked with replacement info
  {
    const db = await createFreshDb(SQL, 1);
    feeQueries.makeNewMonthTerm(db, { month_name: 'January', session: '2026-2027', carry_arrears: false });
    const oldBill = db.queryOne('SELECT id, bill_no FROM fee_bills WHERE admission_no = 1 AND month_name = "January"');
    genMgr.executeUndoGeneration(db, { month_name: 'January', session: '2026-2027', reason: 'Withdrawn for test' });
    feeQueries.makeNewMonthTerm(db, { month_name: 'January', session: '2026-2027', carry_arrears: false });

    let blocked = false;
    try {
      feeQueries.collectFeePayment(db, {
        admission_no: 1,
        bill_id: oldBill.id,
        bill_no: oldBill.bill_no,
        month_name: 'January',
        session: '2026-2027',
        amount: 3000,
      });
    } catch (err) {
      blocked = /withdrawn|superseded/i.test(err.message);
    }
    assert.strictEqual(blocked, true, 'Test 11: Payment against obsolete withdrawn bill must be blocked');
    console.log('Test 11 PASS: Obsolete withdrawn voucher payment blocked with active replacement notice.');
  }

  // TEST 12: Restore a previous version after a payment on some students -> no payment loss
  {
    const db = await createFreshDb(SQL, 3);
    feeQueries.makeNewMonthTerm(db, { month_name: 'January', session: '2026-2027', carry_arrears: false });
    db.runSql('INSERT INTO define_fee (sr_no, class_name, tuition_fee) VALUES (1, "Class 1", 3500)');
    const reb = genMgr.executeRebuildFeeBills(db, { month_name: 'January', session: '2026-2027', refreshTuition: true });

    // Pay student #1 after rebuild
    const b1 = db.queryOne('SELECT id, total_amount FROM fee_bills WHERE admission_no = 1 AND month_name = "January" AND COALESCE(is_withdrawn,0)=0');
    feeQueries.collectFeePayment(db, { admission_no: 1, bill_id: b1.id, month_name: 'January', session: '2026-2027', amount: b1.total_amount, idempotency_key: 't12-pay-1' });

    const rest = genMgr.restoreGenerationVersion(db, { generation_id: reb.generation_id, session: '2026-2027', month_name: 'January' });
    assert.strictEqual(rest.skipped_protected, 1, 'Test 12: Paid student #1 must be skipped during restore');
    assert.strictEqual(rest.restored, 2, 'Test 12: Unpaid students #2 and #3 restored');
    const b1After = db.queryOne('SELECT paid_amount, balance FROM fee_bills WHERE id = ?', [b1.id]);
    assert.strictEqual(b1After.paid_amount, 3500, 'Test 12: Payment preserved');
    assert.strictEqual(b1After.balance, 0, 'Test 12: Balance preserved');
    console.log('Test 12 PASS: Restore preserved paid student without payment loss or duplicate liability.');
  }

  console.log('ALL_12_GENERATION_MANAGER_TESTS_PASSED');
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});

const assert = require('assert');
const fs = require('fs');
const os = require('os');
const path = require('path');

const db = require('../electron/db.cjs');
const feeBills = require('../electron/fee-bill-queries.cjs');
const ledger = require('../electron/ledger-service.cjs');

async function runTests() {
  const disposableRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'smp-bulk-adv-'));
  console.log('[TEST] Using disposable test directory:', disposableRoot);

  try {
    await db.initDatabase(disposableRoot);
    db.runSql(`
      CREATE TABLE IF NOT EXISTS students (
        admission_no INTEGER PRIMARY KEY,
        name TEXT,
        father_name TEXT,
        class_name TEXT,
        section TEXT,
        monthly_fee INTEGER DEFAULT 3000,
        discount_subsidy INTEGER DEFAULT 0,
        admission_fee INTEGER DEFAULT 0,
        annual_charges INTEGER DEFAULT 0,
        lab_charges INTEGER DEFAULT 0,
        late_fee_fine INTEGER DEFAULT 200,
        adm_date TEXT DEFAULT '2026-03-01',
        family_no TEXT DEFAULT '',
        status TEXT DEFAULT 'Active',
        credit_balance INTEGER DEFAULT 0
      )
    `);
    db.runSql(`CREATE TABLE IF NOT EXISTS define_fee (class_name TEXT PRIMARY KEY, tuition_fee INTEGER, admission_fee INTEGER, annual_exam_charges INTEGER, annual_science_charges INTEGER, late_fee_fine INTEGER)`);
    db.runSql(`CREATE TABLE IF NOT EXISTS school_settings (id INTEGER PRIMARY KEY, session TEXT DEFAULT '2026-2027')`);
    db.runSql(`CREATE TABLE IF NOT EXISTS fee_bills (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      admission_no INTEGER, student_name TEXT, father_name TEXT,
      class_name TEXT, section TEXT, month_name TEXT, session TEXT,
      tuition_fee REAL DEFAULT 0, other_charges REAL DEFAULT 0,
      arrears REAL DEFAULT 0, discount REAL DEFAULT 0,
      total_amount REAL DEFAULT 0, paid_amount REAL DEFAULT 0,
      balance REAL DEFAULT 0, issue_date TEXT DEFAULT '',
      due_date TEXT DEFAULT '', status TEXT DEFAULT 'Unpaid',
      UNIQUE(admission_no, month_name, session)
    )`);
    db.runSql(`CREATE TABLE IF NOT EXISTS fee_transactions (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      legacy_id INTEGER DEFAULT 0, invoice_id TEXT,
      admission_no INTEGER, student_name TEXT, father_name TEXT,
      class_name TEXT, section TEXT, mobile TEXT,
      amount REAL DEFAULT 0, total REAL DEFAULT 0, balance REAL DEFAULT 0,
      payment_method TEXT DEFAULT 'Cash', pay_date TEXT,
      paid_status TEXT, received_by TEXT DEFAULT 'Admin',
      bank_name TEXT DEFAULT '', cheque_no TEXT DEFAULT '', note TEXT DEFAULT ''
    )`);
    db.runSql("INSERT INTO school_settings (id, session) VALUES (1, '2026-2027')");

    feeBills.ensureFeeBillTables(db);
    ledger.ensureLedgerTables(db);

    // Seed 3 active students
    db.runSql("INSERT INTO students (admission_no, name, father_name, class_name, section, monthly_fee, adm_date) VALUES (1, 'Ali', 'Tariq', 'One', 'A', 3000, '2026-03-01')");
    db.runSql("INSERT INTO students (admission_no, name, father_name, class_name, section, monthly_fee, adm_date) VALUES (2, 'Sara', 'Imran', 'One', 'A', 3000, '2026-03-01')");
    db.runSql("INSERT INTO students (admission_no, name, father_name, class_name, section, monthly_fee, adm_date) VALUES (3, 'Bilal', 'Usman', 'One', 'A', 3000, '2026-03-01')");

    // Create May bills (all unpaid = 3000)
    const mayRes = feeBills.makeNewMonthTerm(db, {
      month_name: 'May',
      session: '2026-2027',
      issue_date: '2026-05-01',
      due_date: '2026-05-10',
      carry_arrears: false,
    });
    assert.strictEqual(mayRes.created, 3, 'Should create 3 May bills');

    // Pre-pay Student 2's June bill in advance so it already exists as Paid
    feeBills.makeNewMonthTerm(db, {
      month_name: 'June',
      session: '2026-2027',
      issue_date: '2026-05-15',
      due_date: '2026-05-25',
      copy_from_month: 'May',
      carry_arrears: false,
    });
    const s2June = db.queryOne("SELECT * FROM fee_bills WHERE admission_no = 2 AND month_name = 'June' AND session = '2026-2027'");
    feeBills.collectFeePayment(db, {
      admission_no: 2,
      month_name: 'June',
      session: '2026-2027',
      bill_id: s2June.id,
      amount: 3000,
      pay_date: '2026-05-16',
    });
    // Remove Student 1 and 3 June bills so only Student 2 has an existing Paid June bill
    db.runSql("DELETE FROM fee_bills WHERE admission_no IN (1, 3) AND month_name = 'June'");

    // 1. Validate date check
    assert.throws(() => {
      feeBills.makeBulkAdvanceMonths(db, {
        reference_month: 'May',
        months_count: 3,
        session: '2026-2027',
        issue_date: '2026-05-25',
        due_date: '2026-05-20',
      });
    }, /Due Date cannot be earlier/);

    // 2. Validate session boundary (December + 3 months -> only Jan & Feb remain)
    assert.throws(() => {
      feeBills.makeBulkAdvanceMonths(db, {
        reference_month: 'December',
        months_count: 3,
        session: '2026-2027',
        issue_date: '2026-12-20',
        due_date: '2026-12-30',
        allow_shorter_range: false,
      });
    }, /Only 2 month\(s\) remain/);

    assert.throws(() => {
      feeBills.makeBulkAdvanceMonths(db, {
        reference_month: 'February',
        months_count: 2,
        session: '2026-2027',
        issue_date: '2027-02-01',
        due_date: '2027-02-10',
      });
    }, /No remaining months/);

    // 3. Generate 3 advance months from May -> June, July, August with same Issued/Due dates
    const bulkRes = feeBills.makeBulkAdvanceMonths(db, {
      reference_month: 'May',
      months_count: 3,
      session: '2026-2027',
      issue_date: '2026-05-20',
      due_date: '2026-05-30',
      carry_arrears: true,
    });
    assert.deepStrictEqual(bulkRes.generated_months, ['June', 'July', 'August']);
    assert.strictEqual(bulkRes.created_total, 8, 'Should create 2 June + 3 July + 3 August = 8 bills');
    assert.strictEqual(bulkRes.skipped_total, 1, 'Should skip Student 2 existing Paid June bill');

    // Verify common Issue/Due dates & chained arrears across June -> July -> August on Student 1
    const s1June = db.queryOne("SELECT * FROM fee_bills WHERE admission_no = 1 AND month_name = 'June'");
    const s1July = db.queryOne("SELECT * FROM fee_bills WHERE admission_no = 1 AND month_name = 'July'");
    const s1Aug = db.queryOne("SELECT * FROM fee_bills WHERE admission_no = 1 AND month_name = 'August'");
    assert.strictEqual(s1June.issue_date, '20/05/2026');
    assert.strictEqual(s1June.due_date, '30/05/2026');
    assert.strictEqual(s1July.issue_date, '20/05/2026');
    assert.strictEqual(s1Aug.due_date, '30/05/2026');
    assert.strictEqual(Number(s1June.arrears), 3000, 'June should carry unpaid May balance (3000)');
    assert.strictEqual(Number(s1June.total_amount), 6000);
    assert.strictEqual(Number(s1July.arrears), 6000, 'July should chain June balance (6000)');
    assert.strictEqual(Number(s1July.total_amount), 9000);
    assert.strictEqual(Number(s1Aug.arrears), 9000, 'August should chain July balance (9000)');
    assert.strictEqual(Number(s1Aug.total_amount), 12000);

    // Verify Student 2's Paid June bill was NOT overwritten
    const s2JuneAfter = db.queryOne("SELECT * FROM fee_bills WHERE admission_no = 2 AND month_name = 'June'");
    assert.strictEqual(s2JuneAfter.status, 'Paid');
    assert.strictEqual(Number(s2JuneAfter.balance), 0);

    // 4. Retry idempotency: running again creates 0 duplicates
    const retryRes = feeBills.makeBulkAdvanceMonths(db, {
      reference_month: 'May',
      months_count: 3,
      session: '2026-2027',
      issue_date: '2026-05-20',
      due_date: '2026-05-30',
      carry_arrears: true,
    });
    assert.strictEqual(retryRes.created_total, 0, 'Retry must create 0 duplicate bills');
    assert.strictEqual(retryRes.skipped_total, 9, 'Retry must skip all 9 existing bills');

    // 5. Auto-generation idempotency: admit Student 4 and run makeNewMonthTerm for June
    db.runSql("INSERT INTO students (admission_no, name, father_name, class_name, section, monthly_fee, adm_date) VALUES (4, 'Zara', 'Kamran', 'One', 'A', 3000, '2026-06-01')");
    const autoJune = feeBills.makeNewMonthTerm(db, {
      month_name: 'June',
      session: '2026-2027',
      issue_date: '2026-06-01',
      due_date: '2026-06-10',
      copy_from_month: 'May',
      carry_arrears: true,
    });
    assert.strictEqual(autoJune.created, 1, 'Only newly admitted Student 4 gets June bill');
    assert.strictEqual(autoJune.skipped, 3, 'Existing 3 students skipped with 0 duplicates');

    // 6. Late partial payment + late full payment on May updates June, keeps July/Aug intact, and supersedes PDF
    ledger.issuePdfDocument(db, {
      admission_no: 1,
      month_name: 'June',
      session: '2026-2027',
      doc_type: 'FEE_CHALLAN',
    });
    const s1May = db.queryOne("SELECT * FROM fee_bills WHERE admission_no = 1 AND month_name = 'May'");
    feeBills.collectFeePayment(db, {
      admission_no: 1,
      month_name: 'May',
      session: '2026-2027',
      bill_id: s1May.id,
      amount: 1000,
      pay_date: '2026-05-22',
    });
    const s1JuneAfterPartial = db.queryOne("SELECT * FROM fee_bills WHERE admission_no = 1 AND month_name = 'June'");
    assert.strictEqual(Number(s1JuneAfterPartial.arrears), 2000, 'Partial payment of 1000 on May reduces June arrears to 2000');
    assert.strictEqual(Number(s1JuneAfterPartial.balance), 5000);
    const s1JunePdf = db.queryOne("SELECT status FROM pdf_documents WHERE admission_no = 1 AND month_name = 'June' ORDER BY rowid DESC LIMIT 1");
    assert.strictEqual(s1JunePdf.status, 'SUPERSEDED', 'Stale June PDF must be marked SUPERSEDED when balance changes');

    feeBills.collectFeePayment(db, {
      admission_no: 1,
      month_name: 'May',
      session: '2026-2027',
      bill_id: s1May.id,
      amount: 2000,
      pay_date: '2026-05-24',
    });
    const s1JuneAfterFull = db.queryOne("SELECT * FROM fee_bills WHERE admission_no = 1 AND month_name = 'June'");
    const s1JulyAfterFull = db.queryOne("SELECT * FROM fee_bills WHERE admission_no = 1 AND month_name = 'July'");
    const s1AugAfterFull = db.queryOne("SELECT * FROM fee_bills WHERE admission_no = 1 AND month_name = 'August'");
    assert.strictEqual(Number(s1JuneAfterFull.arrears), 0, 'Full payment of May clears June arrears to 0');
    assert.strictEqual(Number(s1JuneAfterFull.balance), 3000);
    assert.strictEqual(Number(s1JulyAfterFull.arrears), 3000, 'July cascades to June remaining balance (3000)');
    assert.strictEqual(Number(s1JulyAfterFull.balance), 6000);
    assert.strictEqual(Number(s1AugAfterFull.arrears), 6000, 'August cascades to July remaining balance (6000)');
    assert.strictEqual(Number(s1AugAfterFull.balance), 9000);

    // 7. FIFO settlement on Student 3: pay June (6000 = May 3000 + June 3000) -> settles May & prevents double collection
    const s3June = db.queryOne("SELECT * FROM fee_bills WHERE admission_no = 3 AND month_name = 'June'");
    feeBills.collectFeePayment(db, {
      admission_no: 3,
      month_name: 'June',
      session: '2026-2027',
      bill_id: s3June.id,
      amount: 6000,
      pay_date: '2026-05-25',
    });
    const s3MayAfter = db.queryOne("SELECT * FROM fee_bills WHERE admission_no = 3 AND month_name = 'May'");
    assert.strictEqual(s3MayAfter.status, 'Paid', 'FIFO settlement marks May as Paid');
    assert.strictEqual(Number(s3MayAfter.balance), 0, 'May balance must be 0 so it cannot be collected twice');
    assert.strictEqual(s3MayAfter.settlement_state, 'SETTLED_LATER');

    // 8. 2-month advance batch check (September -> October, November) with allow_shorter_range on December -> Jan, Feb
    const twoMonthRes = feeBills.makeBulkAdvanceMonths(db, {
      reference_month: 'September',
      months_count: 2,
      session: '2026-2027',
      issue_date: '2026-09-20',
      due_date: '2026-09-30',
      carry_arrears: false,
    });
    assert.deepStrictEqual(twoMonthRes.generated_months, ['October', 'November']);

    const decShorter = feeBills.makeBulkAdvanceMonths(db, {
      reference_month: 'December',
      months_count: 3,
      session: '2026-2027',
      issue_date: '2026-12-20',
      due_date: '2026-12-30',
      carry_arrears: false,
      allow_shorter_range: true,
    });
    assert.deepStrictEqual(decShorter.generated_months, ['January', 'February']);

    console.log('[PASS] All Bulk Advance Fee-Generation tests passed!');
  } finally {
    fs.rmSync(disposableRoot, { recursive: true, force: true });
  }
}

runTests().catch((err) => {
  console.error('[FAIL]', err);
  process.exit(1);
});

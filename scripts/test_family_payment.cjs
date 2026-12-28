const assert = require('assert');
const fs = require('fs');
const os = require('os');
const path = require('path');

const db = require('../electron/db.cjs');
const feeBills = require('../electron/fee-bill-queries.cjs');
const ledger = require('../electron/ledger-service.cjs');

async function runTests() {
  const disposableRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'smp-fam-pay-'));
  console.log('[TEST] Using disposable test directory:', disposableRoot);

  try {
    await db.initDatabase(disposableRoot);
    db.runSql(`
      CREATE TABLE IF NOT EXISTS students (
        admission_no INTEGER PRIMARY KEY,
        name TEXT, father_name TEXT, father_nic TEXT DEFAULT '',
        class_name TEXT, section TEXT,
        monthly_fee INTEGER DEFAULT 9000, discount_subsidy INTEGER DEFAULT 0,
        admission_fee INTEGER DEFAULT 0, annual_charges INTEGER DEFAULT 0,
        lab_charges INTEGER DEFAULT 0, late_fee_fine INTEGER DEFAULT 0,
        adm_date TEXT DEFAULT '2026-03-01', family_no TEXT DEFAULT '',
        status TEXT DEFAULT 'Active', credit_balance INTEGER DEFAULT 0,
        mobile TEXT DEFAULT '', home_tel TEXT DEFAULT '',
        sr_no INTEGER DEFAULT 0, level TEXT DEFAULT '', b_form_nic TEXT DEFAULT ''
      )
    `);
    db.runSql(`CREATE TABLE IF NOT EXISTS define_fee (class_name TEXT PRIMARY KEY, sr_no INTEGER DEFAULT 0, tuition_fee INTEGER, admission_fee INTEGER, annual_exam_charges INTEGER, annual_science_charges INTEGER, late_fee_fine INTEGER)`);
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

    // Seed two linked siblings with Rs. 9,000 fee each + one unrelated student for single-student flow check
    db.runSql("INSERT INTO students (admission_no, name, father_name, father_nic, class_name, section, monthly_fee, family_no) VALUES (10, 'Ayesha', 'Rashid', '35202-1234567-1', 'Five', 'A', 9000, 'FAM-50')");
    db.runSql("INSERT INTO students (admission_no, name, father_name, father_nic, class_name, section, monthly_fee, family_no) VALUES (11, 'Hamza', 'Rashid', '35202-1234567-1', 'Three', 'A', 9000, 'FAM-50')");
    db.runSql("INSERT INTO students (admission_no, name, father_name, father_nic, class_name, section, monthly_fee, family_no) VALUES (12, 'Zain', 'Tariq', '35202-9999999-9', 'Two', 'A', 5000, '12')");

    feeBills.makeNewMonthTerm(db, {
      month_name: 'December',
      session: '2026-2027',
      issue_date: '2026-12-01',
      due_date: '2026-12-10',
      carry_arrears: false,
    });

    // 1. Lookup by family_no and by CNIC
    const byFam = feeBills.lookupFamilyDues(db, { family_no: 'FAM-50', month_name: 'December', session: '2026-2027' });
    assert.strictEqual(byFam.found, true);
    assert.strictEqual(byFam.children.length, 2);
    assert.strictEqual(byFam.family_total_due, 18000);

    const byNic = feeBills.lookupFamilyDues(db, { father_nic: '3520212345671', month_name: 'December', session: '2026-2027' });
    assert.strictEqual(byNic.found, true);
    assert.strictEqual(byNic.children.length, 2);
    assert.strictEqual(byNic.family_total_due, 18000);

    // 2. Test Rs. 15,000 single payment across two Rs. 9,000 dues -> Rs. 7,500 each, Rs. 1,500 remaining each, Rs. 3,000 family remaining
    const payRes = feeBills.collectFamilyFeePayment(db, {
      family_no: 'FAM-50',
      month_name: 'December',
      session: '2026-2027',
      amount: 15000,
      pay_date: '2026-12-05',
      payment_method: 'Bank',
      idempotency_key: 'test-fam-15000',
    });
    assert.strictEqual(payRes.ok, true);
    assert.strictEqual(payRes.idempotent, false);
    assert.strictEqual(Number(payRes.receipt.amount_received), 15000);
    assert.strictEqual(Number(payRes.receipt.remaining_balance), 3000);
    assert.strictEqual(payRes.receipt.breakdown[0].paid_now, 7500);
    assert.strictEqual(payRes.receipt.breakdown[0].remaining_after, 1500);
    assert.strictEqual(payRes.receipt.breakdown[1].paid_now, 7500);
    assert.strictEqual(payRes.receipt.breakdown[1].remaining_after, 1500);

    // Verify DB consistency
    const afterPay = feeBills.lookupFamilyDues(db, { family_no: 'FAM-50', month_name: 'December', session: '2026-2027' });
    assert.strictEqual(afterPay.family_total_due, 3000);
    assert.strictEqual(afterPay.children[0].status, 'Partial');
    assert.strictEqual(afterPay.children[1].status, 'Partial');

    // 3. Repeated payment with same idempotency_key must NOT create duplicate ledger entries
    const txCountBefore = db.queryOne('SELECT COUNT(*) as c FROM fee_transactions WHERE admission_no IN (10, 11)').c;
    const dupRes = feeBills.collectFamilyFeePayment(db, {
      family_no: 'FAM-50',
      month_name: 'December',
      session: '2026-2027',
      amount: 15000,
      pay_date: '2026-12-05',
      payment_method: 'Bank',
      idempotency_key: 'test-fam-15000',
    });
    assert.strictEqual(dupRes.idempotent, true, 'Duplicate submission must return idempotent=true');
    const txCountAfter = db.queryOne('SELECT COUNT(*) as c FROM fee_transactions WHERE admission_no IN (10, 11)').c;
    assert.strictEqual(txCountAfter, txCountBefore, 'Duplicate submission must not insert extra fee_transactions');

    // 4. Generate January and verify remaining Rs. 1,500 per child carries forward only once
    feeBills.makeNewMonthTerm(db, {
      month_name: 'January',
      session: '2026-2027',
      issue_date: '2027-01-01',
      due_date: '2027-01-10',
      copy_from_month: 'December',
      carry_arrears: true,
    });
    const jan10 = db.queryOne("SELECT * FROM fee_bills WHERE admission_no = 10 AND month_name = 'January'");
    const jan11 = db.queryOne("SELECT * FROM fee_bills WHERE admission_no = 11 AND month_name = 'January'");
    assert.strictEqual(Number(jan10.arrears), 1500);
    assert.strictEqual(Number(jan10.total_amount), 10500);
    assert.strictEqual(Number(jan11.arrears), 1500);

    // 5. Partial payment with manual override on December remaining Rs. 3,000 (Rs. 1,500 to #10, Rs. 500 to #11)
    const manualRes = feeBills.collectFamilyFeePayment(db, {
      family_no: 'FAM-50',
      month_name: 'December',
      session: '2026-2027',
      amount: 2000,
      pay_date: '2026-12-08',
      payment_method: 'Cash',
      idempotency_key: 'test-fam-manual-2000',
      allocations: [
        { admission_no: 10, amount: 1500 },
        { admission_no: 11, amount: 500 },
      ],
    });
    assert.strictEqual(Number(manualRes.receipt.remaining_balance), 1000);
    // Verify January arrears cascaded accurately (#10 -> 0 arrears, #11 -> 1000 arrears)
    const jan10After = db.queryOne("SELECT * FROM fee_bills WHERE admission_no = 10 AND month_name = 'January'");
    const jan11After = db.queryOne("SELECT * FROM fee_bills WHERE admission_no = 11 AND month_name = 'January'");
    assert.strictEqual(Number(jan10After.arrears), 0);
    assert.strictEqual(Number(jan11After.arrears), 1000);

    // 6. Existing per-student payment flow still works cleanly on student #12
    const s12Dec = db.queryOne("SELECT * FROM fee_bills WHERE admission_no = 12 AND month_name = 'December'");
    feeBills.collectFeePayment(db, {
      admission_no: 12,
      month_name: 'December',
      session: '2026-2027',
      bill_id: s12Dec.id,
      amount: 5000,
      pay_date: '2026-12-06',
    });
    const s12After = db.queryOne("SELECT * FROM fee_bills WHERE admission_no = 12 AND month_name = 'December'");
    assert.strictEqual(s12After.status, 'Paid');
    assert.strictEqual(Number(s12After.balance), 0);

    console.log('[PASS] All Family-Wise Fee Voucher & Single Payment tests passed!');
  } finally {
    fs.rmSync(disposableRoot, { recursive: true, force: true });
  }
}

runTests().catch((err) => {
  console.error('[FAIL]', err);
  process.exit(1);
});

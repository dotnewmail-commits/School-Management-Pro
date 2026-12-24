const assert = require('assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const db = require('../electron/db.cjs');
const feeBillQueries = require('../electron/fee-bill-queries.cjs');
const ledger = require('../electron/ledger-service.cjs');

async function run() {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'sms-ledger-test-'));
  try {
    await db.initDatabase(tmpDir);
    // Create minimal base tables matching production schema
    db.getDb().run(`
      CREATE TABLE students (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        admission_no INTEGER UNIQUE,
        name TEXT, father_name TEXT, class_name TEXT, section TEXT,
        monthly_fee REAL DEFAULT 0, discount_subsidy REAL DEFAULT 0,
        admission_fee REAL DEFAULT 0, annual_charges REAL DEFAULT 0,
        lab_charges REAL DEFAULT 0, late_fee_fine REAL DEFAULT 0,
        adm_date TEXT DEFAULT '', status TEXT DEFAULT 'Active',
        family_no TEXT DEFAULT '', mobile TEXT DEFAULT '',
        whatsapp_no TEXT DEFAULT '', b_form_nic TEXT DEFAULT '',
        level TEXT DEFAULT '', home_tel TEXT DEFAULT ''
      );
      CREATE TABLE define_fee (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        sr_no INTEGER, class_name TEXT, tuition_fee REAL DEFAULT 0,
        admission_fee REAL DEFAULT 0, annual_exam_charges REAL DEFAULT 0,
        annual_science_charges REAL DEFAULT 0, late_fee_fine REAL DEFAULT 0
      );
      CREATE TABLE fee_bills (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        admission_no INTEGER, student_name TEXT, father_name TEXT,
        class_name TEXT, section TEXT, month_name TEXT, session TEXT,
        tuition_fee REAL DEFAULT 0, other_charges REAL DEFAULT 0,
        arrears REAL DEFAULT 0, discount REAL DEFAULT 0,
        total_amount REAL DEFAULT 0, paid_amount REAL DEFAULT 0,
        balance REAL DEFAULT 0, issue_date TEXT DEFAULT '',
        due_date TEXT DEFAULT '', status TEXT DEFAULT 'Unpaid',
        UNIQUE(admission_no, month_name, session)
      );
      CREATE TABLE fee_transactions (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        legacy_id INTEGER DEFAULT 0, invoice_id TEXT,
        admission_no INTEGER, student_name TEXT, father_name TEXT,
        class_name TEXT, section TEXT, mobile TEXT,
        amount REAL DEFAULT 0, total REAL DEFAULT 0, balance REAL DEFAULT 0,
        payment_method TEXT DEFAULT 'Cash', pay_date TEXT,
        paid_status TEXT, received_by TEXT DEFAULT 'Admin',
        bank_name TEXT DEFAULT '', cheque_no TEXT DEFAULT '', note TEXT DEFAULT ''
      );
    `);

    feeBillQueries.ensureFeeBillTables(db);

    // Seed student Adm #1 admitted in December (18,400 first month: 5,000 tuition + 5,000 adm + 8,400 exam)
    db.runSql(
      `INSERT INTO students (admission_no, name, father_name, class_name, section, monthly_fee, admission_fee, annual_charges, adm_date, status)
       VALUES (1, 'Test Student', 'Test Father', '10th-Boys', 'A', 5000, 5000, 8400, '2026-12-01', 'Active')`
    );

    // 1. December invoice = 18,400; pay 15,000 -> 3,400 remaining
    const decRes = feeBillQueries.collectFeePayment(db, {
      idempotency_key: 'idem-dec-15000',
      admission_no: 1,
      month_name: 'December',
      session: '2026-2027',
      amount: 15000,
      pay_date: '2026-12-10',
      bill_snapshot: { tuition_fee: 5000, admission_fee: 5000, annual_exam_charges: 8400 },
    });
    assert.strictEqual(decRes.total, 18400);
    assert.strictEqual(decRes.balance, 3400);
    assert.strictEqual(decRes.paid_status, 'Partial');

    // 2. Duplicate submission idempotency check
    const dupRes = feeBillQueries.collectFeePayment(db, {
      idempotency_key: 'idem-dec-15000',
      admission_no: 1,
      month_name: 'December',
      session: '2026-2027',
      amount: 15000,
    });
    assert.strictEqual(dupRes.idempotent_replay, true, 'Duplicate idempotency_key must replay without double charge');

    // 3. Generate January with Carry Arrears (5,000 + 3,400 = 8,400)
    feeBillQueries.makeNewMonthTerm(db, {
      month_name: 'January',
      session: '2026-2027',
      copy_from_month: 'December',
      carry_arrears: true,
      use_define_fee: false,
    });
    let janRow = feeBillQueries.listFeeBillsDetailed(db, { month_name: 'January', session: '2026-2027' })[0];
    assert.strictEqual(janRow.arrears, 3400);
    assert.strictEqual(janRow.payable_before, 8400);
    assert.strictEqual(janRow.settlement_state, 'CARRIED_FORWARD_IN');

    // 4. Issue PDF v1 for December, then pay full January (8,400) -> FIFO settles Dec 3,400 first!
    const pdfV1 = ledger.issuePdfDocument(db, { doc_type: 'FEE_VOUCHER', admission_no: 1, month_name: 'December', session: '2026-2027' });
    assert.strictEqual(pdfV1.version, 1);

    const janPay = feeBillQueries.collectFeePayment(db, {
      idempotency_key: 'idem-jan-8400',
      bill_id: janRow.bill_id,
      admission_no: 1,
      month_name: 'January',
      session: '2026-2027',
      amount: 8400,
      pay_date: '2027-01-05',
    });
    assert.strictEqual(janPay.balance, 0);

    const decAfterJan = feeBillQueries.listFeeBillsDetailed(db, { month_name: 'December', session: '2026-2027' })[0];
    assert.strictEqual(decAfterJan.payable_before, 18400, 'December original total must be preserved');
    assert.strictEqual(decAfterJan.paid_amount, 15000, 'December cash paid must stay 15000 (no double count)');
    assert.strictEqual(decAfterJan.balance, 0, 'December current due must settle to 0');
    assert.strictEqual(decAfterJan.settlement_state, 'SETTLED_LATER');

    // 5. Reconciliation invariant & zero double-counting check
    const recon = ledger.getReconciliationSummary(db, { session: '2026-2027' });
    assert.strictEqual(recon.invariant_ok, true, JSON.stringify(recon.invariant_mismatches));
    assert.strictEqual(recon.cash_bank_collections, 23400, 'Total cash = 15000 + 8400 = 23400');
    assert.strictEqual(recon.remaining_open_due, 0);

    // 6. PDF v2 supersedes v1
    const pdfV2 = ledger.issuePdfDocument(db, { doc_type: 'FEE_VOUCHER', admission_no: 1, month_name: 'December', session: '2026-2027' });
    assert.strictEqual(pdfV2.version, 2);
    const pdfV1Row = db.queryOne('SELECT status, superseded_by_id FROM pdf_documents WHERE doc_id = ?', [pdfV1.doc_id]);
    assert.strictEqual(pdfV1Row.status, 'SUPERSEDED');
    assert.strictEqual(pdfV1Row.superseded_by_id, pdfV2.doc_id);

    // 7. Reverse January receipt -> reopens Dec 3,400 carry-forward & marks Jan PDF superseded!
    const rev = ledger.reverseReceiptTransaction(db, janPay.id, 'Cheque bounced', 'Admin');
    assert.strictEqual(rev.reversed, 1);
    assert.strictEqual(rev.reopened_transfers, 1);

    const decAfterRev = feeBillQueries.listFeeBillsDetailed(db, { month_name: 'December', session: '2026-2027' })[0];
    assert.strictEqual(decAfterRev.balance, 3400, 'Reversing Jan receipt must reopen Dec 3,400 balance');
    const janAfterRev = feeBillQueries.listFeeBillsDetailed(db, { month_name: 'January', session: '2026-2027' })[0];
    assert.strictEqual(janAfterRev.balance, 8400);

    const reconAfterRev = ledger.getReconciliationSummary(db, { session: '2026-2027' });
    assert.strictEqual(reconAfterRev.invariant_ok, true);
    assert.strictEqual(reconAfterRev.cash_bank_collections, 15000);

    console.log('ALL LEDGER, FIFO, IDEMPOTENCY, REVERSAL, RECONCILIATION & PDF VERSIONING TESTS PASSED!');
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
}

run().catch((err) => {
  console.error(err);
  process.exit(1);
});

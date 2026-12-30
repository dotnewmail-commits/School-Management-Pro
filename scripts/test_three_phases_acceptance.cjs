/**
 * Comprehensive Acceptance & Regression Suite for Phases 1, 2 & 3
 * Uses strictly synthetic data and disposable temp SQLite databases.
 * Never touches live school.db.
 */
const assert = require('assert');
const fs = require('fs');
const os = require('os');
const path = require('path');

const db = require('../electron/db.cjs');
const feeBillQueries = require('../electron/fee-bill-queries.cjs');
const ledger = require('../electron/ledger-service.cjs');
const voucherSets = require('../electron/voucher-sets-service.cjs');
const { compareAcademicClassNames, compareAcademicRows, getAcademicClassRank } = require('../electron/academic-sort.cjs');

const SESSION = '2026-2027';

async function createFreshDisposableDb(prefix) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), prefix));
  await db.initDatabase(dir);
  db.runSql(`
    CREATE TABLE IF NOT EXISTS students (
      admission_no INTEGER PRIMARY KEY,
      name TEXT, father_name TEXT, class_name TEXT, section TEXT,
      gender TEXT DEFAULT 'Male', monthly_fee INTEGER DEFAULT 3000,
      discount_subsidy INTEGER DEFAULT 0, admission_fee INTEGER DEFAULT 0,
      annual_charges INTEGER DEFAULT 0, lab_charges INTEGER DEFAULT 0,
      late_fee_fine INTEGER DEFAULT 200, adm_date TEXT DEFAULT '2026-03-01',
      family_no TEXT DEFAULT '', father_nic TEXT DEFAULT '',
      mobile TEXT DEFAULT '', home_tel TEXT DEFAULT '',
      session TEXT DEFAULT '2026-2027', status TEXT DEFAULT 'Active',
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
  db.runSql("INSERT OR IGNORE INTO school_settings (id, session) VALUES (1, '2026-2027')");
  feeBillQueries.ensureFeeBillTables(db);
  voucherSets.ensureVoucherSetTables(db);
  return dir;
}

function addStudent(adm, name, className, section, monthlyFee, opts = {}) {
  db.runSql(
    `INSERT INTO students (
      admission_no, name, father_name, class_name, section, gender, status,
      monthly_fee, adm_date, family_no, father_nic, mobile, session
    ) VALUES (?, ?, ?, ?, ?, 'Male', 'Active', ?, ?, ?, ?, ?, ?)`,
    [
      adm,
      name,
      opts.father_name || `Father ${adm}`,
      className,
      section,
      monthlyFee,
      opts.adm_date || '2026-03-01',
      opts.family_no || String(adm),
      opts.father_nic || '',
      opts.mobile || `0300-${1000000 + adm}`,
      SESSION,
    ]
  );
}

function addBill(adm, monthName, tuition, arrears, billNo, opts = {}) {
  const total = Math.max(0, tuition + arrears);
  db.runSql(
    `INSERT INTO fee_bills (
      admission_no, student_name, father_name, class_name, section,
      month_name, session, tuition_fee, discount, other_charges,
      admission_fee, annual_exam_charges, annual_science_charges,
      arrears, late_fee_fine, total_amount, payable_after_due,
      paid_amount, arrears_transferred, balance, issue_date, due_date, expiry_date,
      bill_no, status, fee_status
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, 0, 0, 0, 0, 0, ?, ?, ?, ?, 0, 0, ?, '2026-05-01', '2026-05-10', '2026-05-25', ?, 'Unpaid', 'Full')`,
    [
      adm,
      opts.name || `Student ${adm}`,
      opts.father_name || `Father ${adm}`,
      opts.class_name || 'Five',
      opts.section || 'A',
      monthName,
      SESSION,
      tuition,
      arrears,
      opts.late_fee_fine ?? 200,
      total,
      total + (opts.late_fee_fine ?? 200),
      total,
      String(billNo),
    ]
  );
}

async function runAll() {
  const results = [];
  const tempDirs = [];

  try {
    // =========================================================================
    // TEST 0: Academic Class Rank Sorting (lowest -> highest + aliases + fallback)
    // =========================================================================
    {
      const unsorted = [
        { class_name: '10', section: 'A', admission_no: 20, month_name: 'August' },
        { class_name: 'Zeta Custom', section: 'A', admission_no: 1, month_name: 'June' },
        { class_name: 'Prep', section: 'B', admission_no: 12, month_name: 'June' },
        { class_name: 'Prep', section: 'A', admission_no: 9, month_name: 'July' },
        { class_name: 'Prep', section: 'A', admission_no: 9, month_name: 'June' },
        { class_name: 'Prep', section: 'A', admission_no: 100, month_name: 'June' },
        { class_name: 'Nursery', section: 'A', admission_no: 5, month_name: 'June' },
        { class_name: 'Kindergarten', section: 'A', admission_no: 3, month_name: 'June' },
        { class_name: 'One', section: 'A', admission_no: 7, month_name: 'June' },
        { class_name: 'Class 2', section: 'A', admission_no: 8, month_name: 'June' },
        { class_name: 'Playgroup', section: 'A', admission_no: 2, month_name: 'June' },
      ];
      const sorted = [...unsorted].sort(compareAcademicRows);
      assert.deepStrictEqual(
        sorted.map((x) => `${x.class_name}:${x.section}:${x.admission_no}:${x.month_name}`),
        [
          'Playgroup:A:2:June',
          'Kindergarten:A:3:June',
          'Nursery:A:5:June',
          'Prep:A:9:June',
          'Prep:A:9:July',
          'Prep:A:100:June',
          'Prep:B:12:June',
          'One:A:7:June',
          'Class 2:A:8:June',
          '10:A:20:August',
          'Zeta Custom:A:1:June',
        ]
      );
      assert.strictEqual(getAcademicClassRank('KG'), getAcademicClassRank('Kindergarten'));
      assert.strictEqual(getAcademicClassRank('Grade 5'), getAcademicClassRank('Five'));
      assert.strictEqual(compareAcademicClassNames('Nursery', 'Prep') < 0, true);
      results.push('0. Academic class rank sorting (Playgroup -> KG -> Nursery -> Prep -> 1..10 -> unknown, natural roll, chronological months): PASS');
    }

    // =========================================================================
    // TEST A1: May unpaid 3,000 + Jun-Aug 3,000 net each -> 3k/6k/9k, 2-mo 9k, 3-mo 12k
    // =========================================================================
    {
      const dir = await createFreshDisposableDb('smp-acc-a1-');
      tempDirs.push(dir);
      addStudent(6001, 'Amina Tariq', 'Five', 'A', 3000);
      addBill(6001, 'May', 3000, 0, '5001', { name: 'Amina Tariq' });

      // Read-only preview must NOT write any bills
      const prev = voucherSets.previewSetFeeBill(db, {
        start_month: 'June',
        end_month: 'August',
        session: SESSION,
        carry_arrears: true,
      });
      assert.strictEqual(prev.read_only, true);
      assert.strictEqual(prev.to_create_total, 3);
      assert.strictEqual(prev.grand_final_balance, 12000);
      const countAfterPreview = db.queryOne('SELECT COUNT(*) as c FROM fee_bills').c;
      assert.strictEqual(countAfterPreview, 1, 'Preview must NOT create any bill rows');

      // Confirmed generation (2-month set Jun-Jul -> 9,000, then 3-month set Jun-Aug -> 12,000)
      const gen2 = voucherSets.generateSetFeeBill(db, {
        start_month: 'June',
        end_month: 'July',
        session: SESSION,
        issue_date: '2026-06-01',
        due_date: '2026-06-10',
        carry_arrears: true,
      });
      assert.strictEqual(gen2.final_month, 'July');
      const set2 = voucherSets.getVoucherSetDetail(db, { set_ref: gen2.sets[0].set_ref });
      assert.strictEqual(set2.live_total_before, 9000, '2-month total before fine must be 9,000');

      const gen3 = voucherSets.generateSetFeeBill(db, {
        start_month: 'June',
        end_month: 'August',
        session: SESSION,
        issue_date: '2026-06-01',
        due_date: '2026-06-10',
        carry_arrears: true,
      });
      assert.strictEqual(gen3.final_month, 'August');
      assert.strictEqual(gen3.created_total, 1, 'Only August created; Jun & Jul preserved idempotently');
      const set3 = voucherSets.getVoucherSetDetail(db, { set_ref: gen3.sets[0].set_ref });
      assert.deepStrictEqual(
        set3.breakdown.map((m) => [m.month_name, m.opening_arrears, m.own_net, m.closing_balance]),
        [
          ['June', 3000, 3000, 6000],
          ['July', 6000, 3000, 9000],
          ['August', 9000, 3000, 12000],
        ]
      );
      assert.strictEqual(set3.live_total_before, 12000, '3-month total before fine must be 12,000');

      // Retry generation must be 100% idempotent
      const gen3Retry = voucherSets.generateSetFeeBill(db, {
        start_month: 'June',
        end_month: 'August',
        session: SESSION,
        issue_date: '2026-06-01',
        due_date: '2026-06-10',
        carry_arrears: true,
      });
      assert.strictEqual(gen3Retry.created_total, 0);
      assert.strictEqual(gen3Retry.sets_reused, 1);
      results.push('A1. May 3k + Jun-Aug 3k: read-only preview, openings 3k/6k/9k, 2-mo 9k, 3-mo 12k, idempotent retry: PASS');
    }

    // =========================================================================
    // TEST A2: June payment of 2,000 BEFORE July generation -> July opening 4,000, Aug final 10,000
    // =========================================================================
    {
      const dir = await createFreshDisposableDb('smp-acc-a2-');
      tempDirs.push(dir);
      addStudent(6002, 'Bilal Ahmed', 'Five', 'A', 3000);
      addBill(6002, 'May', 3000, 0, '5101', { name: 'Bilal Ahmed' });

      // Generate June only
      feeBillQueries.makeNewMonthTerm(db, {
        month_name: 'June',
        session: SESSION,
        issue_date: '2026-06-01',
        due_date: '2026-06-10',
        copy_from_month: 'May',
        carry_arrears: true,
      });
      // Pay 2,000 on June BEFORE July generation
      feeBillQueries.collectFeePayment(db, {
        admission_no: 6002,
        month_name: 'June',
        session: SESSION,
        amount: 2000,
        pay_date: '2026-06-05',
        payment_method: 'Cash',
      });
      // Generate July & August
      const gen = voucherSets.generateSetFeeBill(db, {
        start_month: 'June',
        end_month: 'August',
        session: SESSION,
        issue_date: '2026-07-01',
        due_date: '2026-07-10',
        carry_arrears: true,
      });
      const detail = voucherSets.getVoucherSetDetail(db, { set_ref: gen.sets[0].set_ref });
      const jul = detail.breakdown.find((x) => x.month_name === 'July');
      const aug = detail.breakdown.find((x) => x.month_name === 'August');
      assert.strictEqual(jul.opening_arrears, 4000, 'July opening must be 4,000 after June 2,000 payment');
      assert.strictEqual(aug.closing_balance, 10000, 'August final due must be 10,000');
      assert.strictEqual(detail.live_balance, 10000);
      results.push('A2. June payment 2,000 before July generation -> July opening 4,000, August final 10,000: PASS');
    }

    // =========================================================================
    // TEST A3, A4, A5, A6: Unpaid 12,000 fixture -> collect 7,000 -> collect 5,000 -> reverse 5,000 -> restart & reprint
    // =========================================================================
    {
      const dir = await createFreshDisposableDb('smp-acc-a3456-');
      tempDirs.push(dir);
      addStudent(6003, 'Hina Siddiqui', 'Five', 'A', 3000);
      addBill(6003, 'May', 3000, 0, '5201', { name: 'Hina Siddiqui' });

      const gen = voucherSets.generateSetFeeBill(db, {
        start_month: 'June',
        end_month: 'August',
        session: SESSION,
        issue_date: '2026-06-01',
        due_date: '2026-06-10',
        carry_arrears: true,
      });
      const setRef = gen.sets[0].set_ref;

      // Also generate unrelated later month September (3,000 own fee) -> must NOT be collected by Jun-Aug set!
      feeBillQueries.makeNewMonthTerm(db, {
        month_name: 'September',
        session: SESSION,
        issue_date: '2026-09-01',
        due_date: '2026-09-10',
        copy_from_month: 'August',
        carry_arrears: true,
      });

      // A3: Collect 7,000 after generation -> May 3,000, June 3,000, July 1,000 -> leaving July 2,000 and August 3,000 (live bal 5,000)
      const prev7k = voucherSets.previewSetAllocation(db, { set_ref: setRef, amount: 7000, session: SESSION });
      assert.strictEqual(prev7k.ok, true);
      assert.deepStrictEqual(
        prev7k.allocations.map((a) => [a.month_name, a.cash_to_apply, a.remaining_after]),
        [
          ['May', 3000, 0],
          ['June', 3000, 0],
          ['July', 1000, 2000],
          ['August', 0, 3000],
        ]
      );

      const pay1 = voucherSets.collectSetPayment(db, {
        set_ref: setRef,
        amount: 7000,
        pay_date: '2026-06-08',
        payment_method: 'Cash',
        idempotency_key: 'idem-pay-7k',
        session: SESSION,
      });
      assert.strictEqual(pay1.ok, true);
      assert.strictEqual(pay1.idempotent_replay, false);
      assert.strictEqual(pay1.updated_set.live_balance, 5000);
      assert.strictEqual(db.queryOne("SELECT balance FROM fee_bills WHERE admission_no=6003 AND month_name='May'").balance, 0);
      assert.strictEqual(db.queryOne("SELECT balance FROM fee_bills WHERE admission_no=6003 AND month_name='June'").balance, 0);
      assert.strictEqual(db.queryOne("SELECT balance FROM fee_bills WHERE admission_no=6003 AND month_name='July'").balance, 2000);
      assert.strictEqual(db.queryOne("SELECT balance FROM fee_bills WHERE admission_no=6003 AND month_name='August'").balance, 5000);

      // Duplicate scan / double-click idempotency check
      const pay1Replay = voucherSets.collectSetPayment(db, {
        set_ref: setRef,
        amount: 7000,
        pay_date: '2026-06-08',
        payment_method: 'Cash',
        idempotency_key: 'idem-pay-7k',
        session: SESSION,
      });
      assert.strictEqual(pay1Replay.idempotent_replay, true);
      assert.strictEqual(ledger.getReconciliationSummary(db, { session: SESSION }).cash_bank_collections, 7000);

      // Overpayment blocked without explicit credit flow
      assert.throws(() => {
        voucherSets.collectSetPayment(db, {
          set_ref: setRef,
          amount: 6000, // exceeds live balance 5,000!
          pay_date: '2026-06-09',
          payment_method: 'Cash',
          session: SESSION,
        });
      }, /exceeds live set balance/i);

      // A4: Second payment of 5,000 clears all -> total cash = 12,000; September stays untouched (3,000 due)
      const pay2 = voucherSets.collectSetPayment(db, {
        set_ref: setRef,
        amount: 5000,
        pay_date: '2026-06-12',
        payment_method: 'Bank',
        idempotency_key: 'idem-pay-5k',
        session: SESSION,
      });
      assert.strictEqual(pay2.updated_set.live_balance, 0);
      assert.strictEqual(pay2.updated_set.status, 'Paid');
      assert.deepStrictEqual(
        pay2.allocations.map((a) => [a.month_name, a.cash_to_apply]),
        [
          ['July', 2000],
          ['August', 3000],
        ]
      );
      assert.strictEqual(db.queryOne("SELECT balance FROM fee_bills WHERE admission_no=6003 AND month_name='July'").balance, 0);
      assert.strictEqual(db.queryOne("SELECT balance FROM fee_bills WHERE admission_no=6003 AND month_name='August'").balance, 0);
      assert.strictEqual(db.queryOne("SELECT balance FROM fee_bills WHERE admission_no=6003 AND month_name='September'").balance, 3000, 'Unrelated September must stay 3,000');
      const recAfter12k = ledger.getReconciliationSummary(db, { session: SESSION });
      assert.strictEqual(recAfter12k.cash_bank_collections, 12000);
      assert.strictEqual(recAfter12k.invariant_ok, true);

      // A5: Reverse second payment (5,000) -> 5,000 reopens (July 2,000 + August 3,000 -> Aug live bal 5,000), cash = 7,000
      ledger.reverseReceiptTransaction(db, pay2.receipt.id, 'Bank cheque bounced', 'Admin');
      assert.strictEqual(db.queryOne("SELECT balance FROM fee_bills WHERE admission_no=6003 AND month_name='July'").balance, 2000);
      assert.strictEqual(db.queryOne("SELECT balance FROM fee_bills WHERE admission_no=6003 AND month_name='August'").balance, 5000);
      const detailAfterRev = voucherSets.getVoucherSetDetail(db, { set_ref: setRef });
      assert.strictEqual(detailAfterRev.live_balance, 5000);
      assert.strictEqual(detailAfterRev.status, 'Partial');
      const recAfterRev = ledger.getReconciliationSummary(db, { session: SESSION });
      assert.strictEqual(recAfterRev.cash_bank_collections, 7000);
      assert.strictEqual(recAfterRev.invariant_ok, true);

      // A6: Simulate restart (re-open DB from disk) + Find Set + Reprint snapshot & statement -> ZERO ledger changes!
      db.saveDatabase();
      await db.initDatabase(dir);
      const foundAfterRestart = voucherSets.findVoucherSets(db, { query: '0000006003', session: SESSION });
      assert.strictEqual(foundAfterRestart.length, 1);
      assert.strictEqual(foundAfterRestart[0].set_ref, setRef);
      assert.strictEqual(foundAfterRestart[0].snapshot.data.payable_before, 12000, 'Original snapshot preserves 12,000');
      assert.strictEqual(foundAfterRestart[0].live_balance, 5000, 'Live statement shows 5,000');
      const recAfterRestart = ledger.getReconciliationSummary(db, { session: SESSION });
      assert.strictEqual(recAfterRestart.cash_bank_collections, 7000);
      assert.strictEqual(recAfterRestart.invariant_ok, true);

      results.push('A3–A6. Collect 7k (May 3k/Jun 3k/Jul 1k), idempotent replay, block overpay, collect 5k (total 12k, Sep untouched), reverse 5k (reopens 5k), restart & reprint zero ledger change: PASS');
    }

    // =========================================================================
    // TEST A7: Cross-year Dec-Jan, manual openings, earlier single-month payment,
    //          discrepant/incomplete set blocking, and explicit-only family split
    // =========================================================================
    {
      const dir = await createFreshDisposableDb('smp-acc-a7-');
      tempDirs.push(dir);

      // Family FAM-900: 3 explicitly linked siblings (1 unpaid, 1 unpaid, 1 already paid) + 1 UNLINKED student with SAME name/phone!
      addStudent(7001, 'Zain Ali', 'Nursery', 'A', 3000, { family_no: 'FAM-900', father_name: 'Tariq Ali', mobile: '0300-9999999' });
      addStudent(7002, 'Sara Ali', 'Prep', 'A', 4000, { family_no: 'FAM-900', father_name: 'Tariq Ali', mobile: '0300-9999999' });
      addStudent(7003, 'Omar Ali', 'One', 'A', 3000, { family_no: 'FAM-900', father_name: 'Tariq Ali', mobile: '0300-9999999' });
      addStudent(7004, 'Zain Ali Similar', 'One', 'A', 3000, { family_no: 'FAM-OTHER', father_name: 'Tariq Ali', mobile: '0300-9999999' });

      // Manual opening arrears on December for 7001 (+1,000 manual arrears with no Nov bill)
      addBill(7001, 'December', 3000, 1000, '8001', { name: 'Zain Ali', class_name: 'Nursery', arrears_from_month: 'Manual' });
      addBill(7002, 'December', 4000, 0, '8002', { name: 'Sara Ali', class_name: 'Prep' });
      addBill(7003, 'December', 3000, 0, '8003', { name: 'Omar Ali', class_name: 'One' });
      addBill(7004, 'December', 3000, 0, '8004', { name: 'Zain Ali Similar', class_name: 'One' });

      // Cross-year Dec -> Jan Set Fee Bill generation!
      const genDecJan = voucherSets.generateSetFeeBill(db, {
        start_month: 'December',
        end_month: 'January',
        session: SESSION,
        issue_date: '2026-12-01',
        due_date: '2026-12-10',
        carry_arrears: true,
      });
      assert.deepStrictEqual(genDecJan.months, ['December', 'January']);
      assert.strictEqual(genDecJan.final_month, 'January');

      // Verify manual opening preserved on 7001: Dec=4k, Jan open=4k + net 3k = 7k!
      const s7001 = voucherSets.getVoucherSetDetail(db, { set_ref: voucherSets.makeStableSetRef(SESSION, 7001, ['December', 'January']) });
      assert.strictEqual(s7001.opening_arrears, 1000);
      assert.strictEqual(s7001.live_balance, 7000);

      // Pay 7003 in full first (cleared account sibling)
      voucherSets.collectSetPayment(db, {
        set_ref: voucherSets.makeStableSetRef(SESSION, 7003, ['December', 'January']),
        amount: 6000,
        pay_date: '2026-12-05',
        payment_method: 'Cash',
        session: SESSION,
      });

      // Earlier single-month payment on 7002 (December 1,000) -> cascades so Jan live balance drops from 8,000 to 7,000!
      feeBillQueries.collectFeePayment(db, {
        admission_no: 7002,
        month_name: 'December',
        session: SESSION,
        amount: 1000,
        pay_date: '2026-12-06',
        payment_method: 'Cash',
      });
      const s7002After = voucherSets.getVoucherSetDetail(db, { set_ref: voucherSets.makeStableSetRef(SESSION, 7002, ['December', 'January']) });
      assert.strictEqual(s7002After.live_balance, 7000, 'Earlier Dec single-month payment reduces Jan live balance to 7,000');

      // Family Set Payment: explicit FAM-900 ONLY (7004 with same father/phone MUST NOT be merged!)
      // Pay 5,000 split ONLY to selected 7001 (3,000) and 7002 (2,000); skip paid 7003
      const famPay = voucherSets.collectFamilySetPayment(db, {
        family_no: 'FAM-900',
        months: ['December', 'January'],
        session: SESSION,
        amount: 5000,
        pay_date: '2026-12-08',
        payment_method: 'Cash',
        idempotency_key: 'fam-set-900-1',
        allocations: [
          { admission_no: 7001, amount: 3000 },
          { admission_no: 7002, amount: 2000 },
        ],
      });
      assert.strictEqual(famPay.ok, true);
      assert.strictEqual(famPay.receipt.breakdown.length, 3, 'Only 3 explicitly linked FAM-900 siblings (7004 excluded)');
      assert.strictEqual(famPay.receipt.breakdown.some((b) => b.admission_no === 7004), false, 'Unlinked student with same name/phone must NEVER merge');
      assert.strictEqual(voucherSets.getVoucherSetDetail(db, { set_ref: voucherSets.makeStableSetRef(SESSION, 7001, ['December', 'January']) }).live_balance, 4000);
      assert.strictEqual(voucherSets.getVoucherSetDetail(db, { set_ref: voucherSets.makeStableSetRef(SESSION, 7002, ['December', 'January']) }).live_balance, 5000);
      assert.strictEqual(voucherSets.getVoucherSetDetail(db, { set_ref: voucherSets.makeStableSetRef(SESSION, 7004, ['December', 'January']) }).live_balance, 6000, 'Unlinked 7004 untouched');

      // Discrepancy / broken chain blocking check: manually corrupt 7004 January arrears to 0 while December unpaid is 3,000
      db.runSql("UPDATE fee_bills SET arrears=0, total_amount=3000, balance=3000 WHERE admission_no=7004 AND month_name='January'");
      const bad7004 = voucherSets.getVoucherSetDetail(db, { set_ref: voucherSets.makeStableSetRef(SESSION, 7004, ['December', 'January']) });
      assert.strictEqual(bad7004.reconciliation.reliable, false);
      assert.strictEqual(bad7004.reconciliation.blockUnsafeCollection, true);
      assert.throws(() => {
        voucherSets.collectSetPayment(db, {
          set_ref: bad7004.set_ref,
          amount: 3000,
          pay_date: '2026-12-09',
          payment_method: 'Cash',
          session: SESSION,
        });
      }, /Unsafe collection blocked/i);

      results.push('A7. Cross-year Dec–Jan, manual openings, earlier single-month payment cascade, explicit-only sibling split (no phone/name merge), broken-chain block: PASS');
    }

    // =========================================================================
    // TEST A8: Backward-compatible Schema Upgrade, Backup & Rollback on Disposable Fixture
    // =========================================================================
    {
      const dir = await createFreshDisposableDb('smp-acc-a8-');
      tempDirs.push(dir);
      const dbPath = path.join(dir, 'data', 'school.db');

      // Drop voucher_sets tables to simulate a pre-upgrade legacy database
      db.runSql('DROP TABLE IF EXISTS voucher_set_snapshots');
      db.runSql('DROP TABLE IF EXISTS voucher_set_items');
      db.runSql('DROP TABLE IF EXISTS voucher_sets');
      db.saveDatabase();

      // 1. Create verified pre-migration backup
      const backupPath = path.join(dir, 'pre_upgrade_backup.db');
      const bk = voucherSets.createSchemaBackup(dbPath, backupPath);
      assert.strictEqual(bk.ok, true);
      assert.strictEqual(fs.existsSync(backupPath), true);

      // 2. Run idempotent schema upgrade twice
      voucherSets.ensureVoucherSetTables(db);
      voucherSets.ensureVoucherSetTables(db); // idempotency check
      db.saveDatabase();
      const tablesAfter = db.queryAll("SELECT name FROM sqlite_master WHERE type='table' AND name LIKE 'voucher_set%'").map((r) => r.name).sort();
      assert.deepStrictEqual(tablesAfter, ['voucher_set_items', 'voucher_set_snapshots', 'voucher_sets']);

      // 3. Rollback from backup & verify pre-upgrade state restored identically
      const rb = voucherSets.rollbackSchemaFromBackup(backupPath, dbPath);
      assert.strictEqual(rb.sha256, bk.sha256, 'Rolled-back DB hash must exactly match pre-migration backup');
      await db.initDatabase(dir);
      const tablesAfterRollback = db.queryAll("SELECT name FROM sqlite_master WHERE type='table' AND name LIKE 'voucher_set%'");
      assert.strictEqual(tablesAfterRollback.length, 0, 'Pre-migration schema cleanly restored on rollback');

      results.push('A8. Backward-compatible idempotent schema upgrade, SHA-256 backup & exact rollback: PASS');
    }

    console.log(results.join('\n'));
    console.log('\nALL ACCEPTANCE & BACKUP/ROLLBACK TESTS PASSED!');
  } finally {
    for (const d of tempDirs) {
      try { fs.rmSync(d, { recursive: true, force: true }); } catch {}
    }
  }
}

runAll().catch((err) => {
  console.error('ACCEPTANCE TEST FAILED:', err);
  process.exit(1);
});

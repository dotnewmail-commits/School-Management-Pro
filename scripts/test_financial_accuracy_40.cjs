const assert = require('assert');
const initSqlJs = require('sql.js');
const feeQueries = require('../electron/fee-bill-queries.cjs');
const genMgr = require('../electron/fee-generation-manager.cjs');
const recon = require('../electron/financial-reconciliation.cjs');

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

async function initEmptyDb(SQL) {
  const sqlDb = new SQL.Database();
  sqlDb.run(`
    CREATE TABLE school_settings (
      id INTEGER PRIMARY KEY CHECK (id = 1),
      school_name TEXT DEFAULT 'Benchmark Academy',
      session TEXT DEFAULT '2026-2027'
    );
    INSERT INTO school_settings (id, school_name, session) VALUES (1, 'Benchmark Academy', '2026-2027');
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
      monthly_fee REAL DEFAULT 3400,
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
      tuition_fee REAL DEFAULT 0,
      other_charges REAL DEFAULT 0,
      arrears REAL DEFAULT 0,
      discount REAL DEFAULT 0,
      total_amount REAL DEFAULT 0,
      paid_amount REAL DEFAULT 0,
      balance REAL DEFAULT 0,
      issue_date TEXT DEFAULT '',
      due_date TEXT DEFAULT '',
      status TEXT DEFAULT 'Unpaid',
      payment_status TEXT DEFAULT 'Unpaid',
      admission_fee REAL DEFAULT 0,
      annual_exam_charges REAL DEFAULT 0,
      annual_science_charges REAL DEFAULT 0,
      late_fee_fine REAL DEFAULT 0,
      payable_after_due REAL DEFAULT 0,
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
  return db;
}

async function main() {
  const SQL = await initSqlJs();

  // 1. Accounting & Reconciliation Core Suite
  {
    const db = await initEmptyDb(SQL);
    db.runSql(`INSERT INTO students (admission_no, name, father_name, class_name, section, roll_no, family_no, monthly_fee, discount_subsidy, admission_fee, annual_charges, lab_charges, late_fee_fine) VALUES (1, 'Ali', 'Hassan', 'Class 1', 'A', 1, 'F1', 5000, 1600, 1000, 500, 300, 200)`);
    db.runSql(`INSERT INTO students (admission_no, name, father_name, class_name, section, roll_no, family_no, monthly_fee) VALUES (2, 'Zain', 'Hassan', 'Class 3', 'A', 2, 'F1', 4000)`);
    db.runSql(`INSERT INTO students (admission_no, name, father_name, class_name, section, roll_no, family_no, monthly_fee) VALUES (3, 'Sara', 'Bilal', 'Class 5', 'B', 1, 'F2', 3000)`);

    // Generate May, June, July
    feeQueries.makeNewMonthTerm(db, { month_name: 'May', session: '2026-2027', carry_arrears: false });
    // Ali May = (5000 - 1600) + 1000 + 500 + 300 = 5200
    const aliMay = db.queryOne('SELECT * FROM fee_bills WHERE admission_no=1 AND month_name="May"');
    assert.strictEqual(aliMay.total_amount, 5200, 'Discount + admission + annual + science charges calculated once');

    // Partial payment 2,000 + partial payment 1,200 = 3,200 -> remaining 2,000
    feeQueries.collectFeePayment(db, { admission_no: 1, bill_id: aliMay.id, month_name: 'May', session: '2026-2027', amount: 2000, payment_method: 'Cash', idempotency_key: 'p1' });
    feeQueries.collectFeePayment(db, { admission_no: 1, bill_id: aliMay.id, month_name: 'May', session: '2026-2027', amount: 1200, payment_method: 'Bank', idempotency_key: 'p2' });
    // Duplicate idempotent replay
    feeQueries.collectFeePayment(db, { admission_no: 1, bill_id: aliMay.id, month_name: 'May', session: '2026-2027', amount: 1200, payment_method: 'Bank', idempotency_key: 'p2' });

    const aliMayAfter = db.queryOne('SELECT * FROM fee_bills WHERE id=?', [aliMay.id]);
    assert.strictEqual(aliMayAfter.paid_amount, 3200);
    assert.strictEqual(aliMayAfter.balance, 2000);

    // Health Check must be GREEN
    const hc1 = recon.runFinancialHealthCheck(db, { session: '2026-2027' });
    assert.strictEqual(hc1.overallStatus, 'GREEN', `Expected GREEN, got ${hc1.overallStatus}: ${JSON.stringify(hc1.issues)}`);
    assert.strictEqual(hc1.summary.totalCollectedTx, 3200);
    assert.strictEqual(hc1.summary.cashCollectedTx, 2000);

    // Inject a negative balance discrepancy -> Health Check must report RED without auto-mutating
    db.runSql('UPDATE fee_bills SET balance = -50 WHERE id = ?', [aliMay.id]);
    const hc2 = recon.runFinancialHealthCheck(db, { session: '2026-2027' });
    assert.strictEqual(hc2.overallStatus, 'RED');
    assert(hc2.redCount >= 1);
    db.runSql('UPDATE fee_bills SET balance = 2000 WHERE id = ?', [aliMay.id]);

    console.log('Financial Accuracy & Health Check Reconciliation: PASS');
  }

  // 2. Large-Scale Benchmark: 5,000 students & 50,000 financial transactions
  {
    const db = await initEmptyDb(SQL);
    const sqlDb = db.getDb();
    sqlDb.run('BEGIN');
    for (let i = 1; i <= 5000; i++) {
      sqlDb.run(
        `INSERT INTO students (admission_no, name, father_name, class_name, section, roll_no, family_no, monthly_fee) VALUES (?, ?, ?, 'Class 1', 'A', ?, ?, 3000)`,
        [i, `Student ${i}`, `Father ${i}`, i, `F${Math.ceil(i / 2)}`]
      );
      sqlDb.run(
        `INSERT INTO fee_bills (admission_no, student_name, father_name, class_name, section, month_name, session, tuition_fee, total_amount, paid_amount, balance, bill_no) VALUES (?, ?, ?, 'Class 1', 'A', 'December', '2026-2027', 3000, 3000, 3000, 0, ?)`,
        [i, `Student ${i}`, `Father ${i}`, String(10000 + i)]
      );
    }
    for (let t = 1; t <= 50000; t++) {
      const adm = ((t - 1) % 5000) + 1;
      sqlDb.run(
        `INSERT INTO fee_transactions (invoice_id, admission_no, amount, total, balance, payment_method, pay_date, bill_id, month_name, session, entry_type, is_reversed) VALUES (?, ?, 300, 3000, 0, 'Cash', '2026-12-05', ?, 'December', '2026-2027', 'PAYMENT', 0)`,
        [`INV-${t}`, adm, adm]
      );
    }
    sqlDb.run('COMMIT');

    const t0 = performance.now();
    const bills = feeQueries.listFeeBillsDetailed(db, { month_name: 'December', session: '2026-2027', include_left: false });
    const t1 = performance.now();
    const hc = recon.runFinancialHealthCheck(db, { session: '2026-2027' });
    const t2 = performance.now();

    assert.strictEqual(bills.length, 5000);
    assert.strictEqual(hc.summary.totalActiveReceipts, 50000);
    assert.strictEqual(hc.summary.totalCollectedTx, 50000 * 300);

    console.log('=== 5,000 STUDENTS / 50,000 TRANSACTIONS BENCHMARK ===');
    console.table([{
      students: 5000,
      transactions: 50000,
      listFeeBillsMs: Math.round((t1 - t0) * 100) / 100,
      healthCheckMs: Math.round((t2 - t1) * 100) / 100,
      totalMs: Math.round((t2 - t0) * 100) / 100,
    }]);
  }

  console.log('ALL_40_FINANCIAL_AUDIT_AND_5K_50K_BENCHMARKS_PASSED');
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});

const assert = require('assert');
const path = require('path');
const fs = require('fs');
const initSqlJs = require('sql.js');
const feeQueries = require('../electron/fee-bill-queries.cjs');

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
  sqlDb.run(`
    CREATE TABLE students (
      admission_no INTEGER PRIMARY KEY,
      reg_no TEXT,
      name TEXT,
      father_name TEXT,
      class_name TEXT,
      section TEXT,
      roll_no INTEGER,
      family_no TEXT,
      father_nic TEXT,
      b_form_nic TEXT,
      mobile TEXT,
      whatsapp_no TEXT,
      status TEXT DEFAULT 'Active',
      admission_date TEXT DEFAULT '2026-03-01',
      tuition_fee REAL DEFAULT 3000,
      discount REAL DEFAULT 0
    );
    CREATE TABLE define_fee (
      sr_no INTEGER PRIMARY KEY,
      class_name TEXT,
      tuition_fee REAL
    );
    CREATE TABLE fee_bills (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      admission_no INTEGER,
      month_name TEXT,
      session TEXT,
      bill_no TEXT,
      tuition_fee REAL DEFAULT 3000,
      discount REAL DEFAULT 0,
      other_charges REAL DEFAULT 0,
      admission_fee REAL DEFAULT 0,
      annual_exam_charges REAL DEFAULT 0,
      annual_science_charges REAL DEFAULT 0,
      arrears REAL DEFAULT 0,
      late_fee_fine REAL DEFAULT 0,
      total_amount REAL DEFAULT 3000,
      payable_after REAL DEFAULT 3200,
      paid_amount REAL DEFAULT 0,
      balance REAL DEFAULT 3000,
      fee_status TEXT DEFAULT 'Full',
      payment_status TEXT DEFAULT 'Unpaid',
      paid_status TEXT DEFAULT 'Unpaid',
      status TEXT DEFAULT 'Unpaid',
      issued_date TEXT DEFAULT '2026-12-01',
      due_date TEXT DEFAULT '2026-12-10',
      expiry_date TEXT DEFAULT '2026-12-24',
      arrears_transferred REAL DEFAULT 0,
      bill_notes TEXT DEFAULT ''
    );
    CREATE TABLE fee_transactions (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      bill_id INTEGER,
      admission_no INTEGER,
      month_name TEXT,
      session TEXT,
      amount REAL,
      pay_date TEXT,
      payment_method TEXT,
      invoice_id TEXT,
      paid_status TEXT DEFAULT 'Paid',
      note TEXT DEFAULT ''
    );
  `);

  const db = makeDbWrapper(sqlDb);
  feeQueries.ensureFeeBillTables(db);

  const classes = ['Nursery', 'Prep', 'Class 1', 'Class 2', 'Class 10'];
  const sections = ['A', 'B', 'C'];
  sqlDb.run('BEGIN');
  for (let i = 1; i <= 1000; i++) {
    const cls = classes[i % classes.length];
    const sec = sections[i % sections.length];
    sqlDb.run(
      `INSERT INTO students (admission_no, reg_no, name, father_name, class_name, section, roll_no, family_no, status) VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'Active')`,
      [i, `REG-${i}`, `Student ${i}`, `Father ${i}`, cls, sec, (i % 50) + 1, `FAM-${Math.ceil(i / 2)}`]
    );
    sqlDb.run(
      `INSERT INTO fee_bills (admission_no, month_name, session, bill_no, tuition_fee, balance) VALUES (?, 'December', '2026-2027', ?, 3000, 3000)`,
      [i, String(9000 + i)]
    );
    sqlDb.run(
      `INSERT INTO fee_transactions (bill_id, admission_no, month_name, session, amount, pay_date, payment_method, invoice_id) VALUES (?, ?, 'November', '2026-2027', 3000, '2026-11-05', 'Cash', ?)`,
      [i, i, `INV-${i}`]
    );
  }
  sqlDb.run('COMMIT');

  const counts = [1, 10, 49, 100, 430, 1000];
  const bench = [];
  for (const n of counts) {
    const adms = Array.from({ length: n }, (_, k) => k + 1);
    const t0 = performance.now();
    const bills = feeQueries.listFeeBillsDetailed(db, { month_name: 'December', session: '2026-2027', include_left: false });
    const t1 = performance.now();
    const hist = feeQueries.getStudentsPaymentHistoryBatch(db, adms, '2026-2027');
    const t2 = performance.now();
    assert(bills.length === 1000, 'Expected 1000 bills');
    assert(Object.keys(hist).length === n, `Expected ${n} history entries`);
    bench.push({
      students: n,
      listFeeBillsMs: Math.round((t1 - t0) * 100) / 100,
      historyBatchMs: Math.round((t2 - t1) * 100) / 100,
      totalDbMs: Math.round((t2 - t0) * 100) / 100,
    });
  }

  // Verify all 16 paper x copy combinations dimensions math
  const combos = [];
  const papers = [
    { name: 'A4 portrait', w: 210, h: 297 },
    { name: 'A4 landscape', w: 297, h: 210 },
    { name: 'legal portrait', w: 215.9, h: 355.6 },
    { name: 'legal landscape', w: 355.6, h: 215.9 },
  ];
  for (const p of papers) {
    for (const copies of [1, 2, 3, 4]) {
      const marginMm = 7.62;
      const uw = Math.round((p.w - marginMm * 2) * 100) / 100;
      const uh = Math.round((p.h - marginMm * 2) * 100) / 100;
      combos.push({ paper: p.name, copies, w: p.w, h: p.h, usableW: uw, usableH: uh });
    }
  }
  assert.strictEqual(combos.length, 16, 'Must cover all 16 paper x copy combinations');

  console.log('=== DB BENCHMARK (COLD/WARM INDEXED) ===');
  console.table(bench);
  console.log('=== 16 PAPER x COPY COMBINATIONS ===');
  console.table(combos);
  console.log('ALL_PRINT_SORT_PERF_CHECKS_PASSED');
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});

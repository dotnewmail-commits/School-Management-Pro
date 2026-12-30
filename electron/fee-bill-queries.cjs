const fs = require('fs');
const path = require('path');
const ledger = require('./ledger-service.cjs');
const genMgr = require('./fee-generation-manager.cjs');

function ensureFeeBillTables(db) {
  db.getDb().run(`
    CREATE TABLE IF NOT EXISTS fee_bill_settings (
      id INTEGER PRIMARY KEY CHECK (id = 1),
      bill_heading TEXT DEFAULT 'Fee Bill',
      secondary_bank_text TEXT DEFAULT '',
      bottom_note TEXT DEFAULT '',
      print_new_voucher INTEGER DEFAULT 0,
      print_picture INTEGER DEFAULT 1,
      print_family_no INTEGER DEFAULT 0,
      auto_save INTEGER DEFAULT 1,
      upload_copies INTEGER DEFAULT 3,
      expiry_date TEXT DEFAULT '2026-12-24',
      custom_months_json TEXT DEFAULT '[]',
      default_issue_date TEXT DEFAULT '',
      default_due_date TEXT DEFAULT '',
      right_note_heading TEXT DEFAULT '',
      right_note_online TEXT DEFAULT '',
      right_note_branch TEXT DEFAULT '',
      right_note_bank TEXT DEFAULT '',
      right_note_campus TEXT DEFAULT ''
    )
  `);
  db.getDb().run('INSERT OR IGNORE INTO fee_bill_settings (id) VALUES (1)');

  const settingsCols = new Set(db.queryAll('PRAGMA table_info(fee_bill_settings)').map((r) => r.name));
  for (const col of ['right_note_heading', 'right_note_online', 'right_note_branch', 'right_note_bank', 'right_note_campus', 'voucher_template']) {
    if (!settingsCols.has(col)) {
      const def = col === 'voucher_template' ? "'classic'" : "''";
      db.getDb().run(`ALTER TABLE fee_bill_settings ADD COLUMN ${col} TEXT DEFAULT ${def}`);
    }
  }

  const info = db.queryAll('PRAGMA table_info(fee_bills)');
  const existing = new Set(info.map((r) => r.name));
  const extraCols = [
    ['admission_fee', 'REAL DEFAULT 0'],
    ['annual_exam_charges', 'REAL DEFAULT 0'],
    ['annual_science_charges', 'REAL DEFAULT 0'],
    ['late_fee_fine', 'REAL DEFAULT 0'],
    ['payable_after_due', 'REAL DEFAULT 0'],
    ['bill_no', "TEXT DEFAULT ''"],
    ['family_no', "TEXT DEFAULT ''"],
    ['expiry_date', "TEXT DEFAULT ''"],
    ['fee_status', "TEXT DEFAULT 'Full'"],
    ['arrears_transferred', 'REAL DEFAULT 0'],
  ];
  for (const [col, def] of extraCols) {
    if (!existing.has(col)) {
      db.getDb().run(`ALTER TABLE fee_bills ADD COLUMN ${col} ${def}`);
    }
  }

  // Ensure fee_transactions has bill linkage columns for exact sync & reversal
  const txCols = new Set(db.queryAll('PRAGMA table_info(fee_transactions)').map((r) => r.name));
  const txExtras = [
    ['bill_id', 'INTEGER'],
    ['month_name', "TEXT DEFAULT ''"],
    ['session', "TEXT DEFAULT ''"],
  ];
  for (const [col, def] of txExtras) {
    if (!txCols.has(col)) {
      db.getDb().run(`ALTER TABLE fee_transactions ADD COLUMN ${col} ${def}`);
    }
  }

  // Ensure students has credit_balance and father_nic columns
  const stuCols = new Set(db.queryAll('PRAGMA table_info(students)').map((r) => r.name));
  if (!stuCols.has('credit_balance')) {
    db.getDb().run('ALTER TABLE students ADD COLUMN credit_balance REAL DEFAULT 0');
  }
  if (!stuCols.has('father_nic')) {
    db.getDb().run("ALTER TABLE students ADD COLUMN father_nic TEXT DEFAULT ''");
  }
  const fbsCols = new Set(db.queryAll('PRAGMA table_info(fee_bill_settings)').map((r) => r.name));
  if (!fbsCols.has('auto_generate_enabled')) {
    db.getDb().run('ALTER TABLE fee_bill_settings ADD COLUMN auto_generate_enabled INTEGER DEFAULT 0');
  }
  if (!fbsCols.has('auto_generate_day')) {
    db.getDb().run('ALTER TABLE fee_bill_settings ADD COLUMN auto_generate_day INTEGER DEFAULT 1');
  }
  if (!fbsCols.has('auto_due_day')) {
    db.getDb().run('ALTER TABLE fee_bill_settings ADD COLUMN auto_due_day INTEGER DEFAULT 10');
  }
  if (!fbsCols.has('last_auto_generated_period')) {
    db.getDb().run("ALTER TABLE fee_bill_settings ADD COLUMN last_auto_generated_period TEXT DEFAULT ''");
  }
  db.getDb().run(`
    CREATE INDEX IF NOT EXISTS idx_fee_bills_month_session ON fee_bills(month_name, session, admission_no);
    CREATE INDEX IF NOT EXISTS idx_fee_bills_adm_session ON fee_bills(admission_no, session);
    CREATE INDEX IF NOT EXISTS idx_fee_tx_adm_session ON fee_transactions(admission_no, session);
    CREATE INDEX IF NOT EXISTS idx_fee_tx_month_session ON fee_transactions(month_name, session);
    CREATE INDEX IF NOT EXISTS idx_students_status_class ON students(status, class_name, section);
  `);
  ledger.ensureLedgerTables(db);
  genMgr.ensureGenerationManagerTables(db);
}

function todayLocalIso() {
  const d = new Date();
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

const DEFAULT_MONTHS = [
  'March', 'April', 'May', 'June', 'July', 'August',
  'September', 'October', 'November', 'December', 'January', 'February',
];

function normalizeClassKey(name) {
  const s = String(name || '').toLowerCase().trim();
  if (!s) return '';
  if (s.includes('play')) return 'playgroup';
  if (s.includes('nur')) return 'nursery';
  if (s.includes('prep')) return 'prep';
  if (s === 'one' || s === 'i' || s === '1' || s.startsWith('1st')) return 'i';
  if (s === 'two' || s === 'ii' || s === '2' || s.startsWith('2nd')) return 'ii';
  if (s === 'three' || s === 'iii' || s === '3' || s.startsWith('3rd')) return 'iii';
  if (s === 'four' || s === 'iv' || s === '4' || s.startsWith('4th')) return 'iv';
  if (s === 'five' || s === 'v' || s === '5' || s.startsWith('5th')) return 'v';
  if (s === 'six' || s === 'vi' || s === '6' || s.startsWith('6th')) return 'vi';
  if (s === 'seven' || s === 'vii' || s === '7' || s.startsWith('7th')) return 'vii';
  if (s === 'eight' || s === 'viii' || s === '8' || s.startsWith('8th')) return 'viii';
  if (s === 'nine' || s === 'ix' || s === '9' || s.startsWith('9th')) return 'ix';
  if (s === 'ten' || s === 'x' || s === '10' || s.startsWith('10th')) return 'x';
  return s;
}

function isBeforeAdmissionMonth(admDateStr, monthName, session) {
  const raw = String(admDateStr || '').trim();
  if (!raw) return false;
  let admYr = 0;
  let admMo = 0;
  let m = raw.match(/^(\d{4})-(\d{1,2})(?:-\d{1,2})?/);
  if (m) {
    admYr = Number(m[1]);
    admMo = Number(m[2]);
  } else {
    m = raw.match(/^(\d{1,2})[\/\-](\d{1,2})[\/\-](\d{4})/);
    if (m) {
      admMo = Number(m[2]);
      admYr = Number(m[3]);
    }
  }
  if (!admYr || !admMo || admMo < 1 || admMo > 12) return false;

  const monthsMap = {
    january: 1, february: 2, march: 3, april: 4, may: 5, june: 6,
    july: 7, august: 8, september: 9, october: 10, november: 11, december: 12,
  };
  const targetMo = monthsMap[String(monthName || '').toLowerCase().trim()];
  if (!targetMo) return false;
  const yrMatch = String(session || '2026-2027').match(/(\d{4})/);
  const baseYr = yrMatch ? Number(yrMatch[1]) : 2026;
  const targetYr = targetMo <= 2 ? baseYr + 1 : baseYr;
  return (targetYr * 12 + targetMo) < (admYr * 12 + admMo);
}

function defaultMonthDates(monthName, session) {
  const monthsMap = {
    january: 1, february: 2, march: 3, april: 4, may: 5, june: 6,
    july: 7, august: 8, september: 9, october: 10, november: 11, december: 12,
  };
  const m = monthsMap[String(monthName || '').toLowerCase()] || 12;
  const yrMatch = String(session || '2026-2027').match(/(\d{4})/);
  const baseYr = yrMatch ? Number(yrMatch[1]) : 2026;
  const billYr = m <= 2 ? baseYr + 1 : baseYr;
  const prevM = m === 1 ? 12 : m - 1;
  const prevYr = m === 1 ? billYr - 1 : billYr;
  const lastDayPrev = new Date(prevYr, prevM, 0).getDate();
  const pad = (n) => String(n).padStart(2, '0');
  return {
    issue_date: `${pad(lastDayPrev)}/${pad(prevM)}/${prevYr}`,
    due_date: `10/${pad(m)}/${billYr}`,
    expiry_date: `24-${pad(m)}-${billYr}`,
  };
}

function computeTotals(row) {
  const tuition = Number(row.tuition_fee) || 0;
  const discount = Number(row.discount) || 0;
  const other = Number(row.other_charges) || 0;
  const admFee = Number(row.admission_fee) || 0;
  const examCharges = Number(row.annual_exam_charges) || 0;
  const scienceCharges = Number(row.annual_science_charges) || 0;
  const arrears = Number(row.arrears) || 0;
  const lateFine = Number(row.late_fee_fine) || 0;
  const paid = Number(row.paid_amount) || 0;
  const transferred = Number(row.arrears_transferred) || 0;

  const payableBefore = Math.max(0, tuition + discount + other + admFee + examCharges + scienceCharges + arrears);
  const payableAfter = Math.max(0, payableBefore + lateFine);
  const balance = Math.max(0, payableBefore - paid - transferred);
  return { payableBefore, payableAfter, balance };
}

function getFeeBillSettings(db) {
  ensureFeeBillTables(db);
  const row = db.queryOne('SELECT * FROM fee_bill_settings WHERE id = 1') || {};
  let customMonths = [];
  try {
    customMonths = JSON.parse(row.custom_months_json || '[]');
    if (!Array.isArray(customMonths)) customMonths = [];
  } catch {
    customMonths = [];
  }
  return {
    bill_heading: row.bill_heading || 'Fee Bill',
    secondary_bank_text: row.secondary_bank_text || '',
    bottom_note: row.bottom_note || '',
    print_new_voucher: !!row.print_new_voucher,
    print_picture: row.print_picture === undefined ? true : !!row.print_picture,
    print_family_no: !!row.print_family_no,
    auto_save: row.auto_save === undefined ? true : !!row.auto_save,
    upload_copies: Number(row.upload_copies) || 3,
    expiry_date: row.expiry_date || '2026-12-24',
    custom_months: customMonths,
    right_note_heading: row.right_note_heading || '',
    right_note_online: row.right_note_online || '',
    right_note_branch: row.right_note_branch || '',
    right_note_bank: row.right_note_bank || '',
    right_note_campus: row.right_note_campus || '',
    voucher_template: row.voucher_template || 'classic',
    auto_generate_enabled: !!row.auto_generate_enabled,
    auto_generate_day: Number(row.auto_generate_day) || 1,
    auto_due_day: Number(row.auto_due_day) || 10,
  };
}

function saveFeeBillSettings(db, cfg = {}) {
  ensureFeeBillTables(db);
  const customMonthsJson = JSON.stringify(Array.isArray(cfg.custom_months) ? cfg.custom_months : []);
  return db.runSql(
    `UPDATE fee_bill_settings SET
      bill_heading=?, secondary_bank_text=?, bottom_note=?,
      print_new_voucher=?, print_picture=?, print_family_no=?,
      auto_save=?, upload_copies=?, expiry_date=?, custom_months_json=?,
      right_note_heading=?, right_note_online=?, right_note_branch=?,
      right_note_bank=?, right_note_campus=?, voucher_template=?,
      auto_generate_enabled=?, auto_generate_day=?, auto_due_day=?
     WHERE id=1`,
    [
      cfg.bill_heading || 'Fee Bill',
      cfg.secondary_bank_text || '',
      cfg.bottom_note || '',
      cfg.print_new_voucher ? 1 : 0,
      cfg.print_picture ? 1 : 0,
      cfg.print_family_no ? 1 : 0,
      cfg.auto_save ? 1 : 0,
      Number(cfg.upload_copies) || 3,
      cfg.expiry_date || '2026-12-24',
      customMonthsJson,
      cfg.right_note_heading || '',
      cfg.right_note_online || '',
      cfg.right_note_branch || '',
      cfg.right_note_bank || '',
      cfg.right_note_campus || '',
      cfg.voucher_template || 'classic',
      cfg.auto_generate_enabled ? 1 : 0,
      Math.min(31, Math.max(1, Number(cfg.auto_generate_day) || 1)),
      Math.min(31, Math.max(1, Number(cfg.auto_due_day) || 10)),
    ]
  );
}

function isFutureCalendarMonth(monthName, session) {
  const mMap = {
    january: 1, february: 2, march: 3, april: 4, may: 5, june: 6,
    july: 7, august: 8, september: 9, october: 10, november: 11, december: 12,
  };
  const targetM = mMap[String(monthName || '').trim().toLowerCase()];
  if (!targetM) return false;
  const parts = String(session || '2026-2027').match(/(\d{4})\D+(\d{4})/);
  const startYr = parts ? Number(parts[1]) : 2026;
  const endYr = parts ? Number(parts[2]) : startYr + 1;
  const targetYr = targetM <= 2 ? endYr : startYr;
  const now = new Date();
  const curYM = now.getFullYear() * 12 + (now.getMonth() + 1);
  const targetYM = targetYr * 12 + targetM;
  return targetYM > curYM;
}

function getMaxNumericBillNo(db) {
  const row = db.queryOne(
    "SELECT COALESCE(MAX(CAST(bill_no AS INTEGER)), 0) as m FROM fee_bills WHERE bill_no IS NOT NULL AND TRIM(bill_no) != '' AND bill_no NOT GLOB '*[^0-9]*'"
  );
  const maxBill = row ? Number(row.m) : 0;
  return maxBill > 0 ? maxBill : 8800;
}

function listFeeBillsDetailed(db, payload = {}) {
  ensureFeeBillTables(db);
  runAutoMonthlyGenerationIfDue(db);
  const monthName = payload.month_name || 'December';
  const session = payload.session || '2026-2027';
  const includeLeft = !!payload.include_left;

  const studentSql = includeLeft
    ? 'SELECT * FROM students ORDER BY CAST(admission_no AS INTEGER) ASC'
    : "SELECT * FROM students WHERE LOWER(COALESCE(status, 'Active')) = 'active' ORDER BY CAST(admission_no AS INTEGER) ASC";
  const students = db.queryAll(studentSql);
  const bills = db.queryAll('SELECT * FROM fee_bills WHERE month_name = ? AND session = ? AND COALESCE(is_withdrawn, 0) = 0', [monthName, session]);
  if (bills.length === 0) {
    return [];
  }
  const defineFeeRows = db.queryAll('SELECT * FROM define_fee ORDER BY sr_no ASC');
  const defFeeMap = new Map();
  for (const df of defineFeeRows) {
    defFeeMap.set(normalizeClassKey(df.class_name), df);
  }

  const billMap = new Map(bills.map((b) => [Number(b.admission_no), b]));
  const eligibleStudents = students.filter((s) => billMap.has(Number(s.admission_no)));

  // Flow safety for students who have no generated bill for this month yet:
  //  - carry the previous month's unpaid balance as arrears
  //  - charge one-time fees (admission / annual exam / annual science) only on the first bill of the session
  const monthIdx = DEFAULT_MONTHS.indexOf(monthName);
  const prevMonthName = monthIdx > 0 ? DEFAULT_MONTHS[monthIdx - 1] : null;
  const prevBalMap = new Map();
  if (prevMonthName) {
    for (const pb of db.queryAll('SELECT admission_no, balance FROM fee_bills WHERE month_name = ? AND session = ? AND COALESCE(is_withdrawn, 0) = 0', [prevMonthName, session])) {
      prevBalMap.set(Number(pb.admission_no), Math.max(0, Number(pb.balance) || 0));
    }
  }
  const hasEarlierBill = new Set(
    db.queryAll('SELECT DISTINCT admission_no FROM fee_bills WHERE session = ? AND month_name <> ? AND COALESCE(is_withdrawn, 0) = 0', [session, monthName])
      .map((r) => Number(r.admission_no))
  );
  const dates = defaultMonthDates(monthName, session);
  let nextPreviewBillNo = getMaxNumericBillNo(db);

  const openOutByBill = new Map();
  const settledOutByBill = new Map();
  const openInByBill = new Map();
  const allTransfers = db.queryAll('SELECT * FROM carry_forward_transfers WHERE session = ?', [session]);
  for (const tr of allTransfers) {
    if (tr.status === 'OPEN' || tr.status === 'PARTIALLY_SETTLED') {
      openOutByBill.set(Number(tr.from_bill_id), tr);
      if (tr.to_bill_id) openInByBill.set(Number(tr.to_bill_id), tr);
    } else if (tr.status === 'SETTLED') {
      settledOutByBill.set(Number(tr.from_bill_id), tr);
      if (tr.to_bill_id) openInByBill.set(Number(tr.to_bill_id), tr);
    }
  }

  return eligibleStudents.map((s) => {
    const b = billMap.get(Number(s.admission_no));
    const df = defFeeMap.get(normalizeClassKey(s.class_name));

    const tuition_fee = b
      ? Number(b.tuition_fee) || 0
      : (Number(s.monthly_fee) > 0 ? Number(s.monthly_fee) : (df ? Number(df.tuition_fee) || 0 : 0));

    const rawDisc = b
      ? Number(b.discount) || 0
      : (Number(s.discount_subsidy) ? -Math.abs(Number(s.discount_subsidy)) : 0);

    const other_charges = b ? Number(b.other_charges) || 0 : 0;
    const firstBill = !hasEarlierBill.has(Number(s.admission_no));
    const admission_fee = b ? Number(b.admission_fee) || 0 : (firstBill ? (Number(s.admission_fee) || (df ? Number(df.admission_fee) || 0 : 0)) : 0);
    const annual_exam_charges = b ? Number(b.annual_exam_charges) || 0 : (firstBill ? (Number(s.annual_charges) || (df ? Number(df.annual_exam_charges) || 0 : 0)) : 0);
    const annual_science_charges = b ? Number(b.annual_science_charges) || 0 : (firstBill ? (Number(s.lab_charges) || (df ? Number(df.annual_science_charges) || 0 : 0)) : 0);
    const arrears = b ? Number(b.arrears) || 0 : (prevBalMap.get(Number(s.admission_no)) || 0);
    const late_fee_fine = b ? Number(b.late_fee_fine) || 0 : (Number(s.late_fee_fine) || (df ? Number(df.late_fee_fine) || 0 : 0));
    const paid_amount = b ? Number(b.paid_amount) || 0 : 0;
    const arrears_transferred = b ? Number(b.arrears_transferred) || 0 : 0;

    const { payableBefore, payableAfter, balance } = computeTotals({
      tuition_fee, discount: rawDisc, other_charges, admission_fee,
      annual_exam_charges, annual_science_charges, arrears, late_fee_fine, paid_amount, arrears_transferred,
    });

    const billNo = b && b.bill_no
      ? String(b.bill_no)
      : (() => {
          nextPreviewBillNo += 1;
          return String(nextPreviewBillNo);
        })();
    const feeStatus = balance === 0 && payableBefore > 0 ? 'Paid' : (b && b.fee_status ? b.fee_status : (b && b.status && b.status !== 'Unpaid' ? b.status : 'Full'));
    const openOut = b ? openOutByBill.get(Number(b.id)) || null : null;
    const settledOut = b ? settledOutByBill.get(Number(b.id)) || null : null;
    const openIn = (b ? openInByBill.get(Number(b.id)) || null : null) ||
      (arrears > 0 && prevMonthName ? { from_month: prevMonthName, amount: arrears } : null);
    const syntheticBill = {
      total_amount: payableBefore,
      paid_amount,
      arrears_transferred,
      arrears,
      balance,
      settled_by_receipt_id: (b && b.settled_by_receipt_id) || (settledOut ? settledOut.settled_by_receipt_id : ''),
    };
    const settlement_state = ledger.deriveSettlementState(syntheticBill, openOut, openIn);
    const transfer_note = ledger.buildTransferNote(syntheticBill, settlement_state, openOut, openIn, settledOut);

    return {
      bill_id: b ? b.id : null,
      admission_no: Number(s.admission_no),
      name: s.name || '',
      father_name: s.father_name || '',
      class_name: s.class_name || '',
      section: s.section || 'A',
      level: s.level || inferLevel(s.class_name),
      mobile: s.mobile || s.home_tel || '',
      whatsapp_no: s.whatsapp_no || s.mobile || s.home_tel || '',
      b_form_nic: s.b_form_nic || '',
      father_nic: s.father_nic || '',
      family_no: (b && b.family_no) || s.family_no || String(s.admission_no),
      student_status: s.status || 'Active',
      adm_date: s.adm_date || '',
      session,
      month_name: monthName,
      tuition_fee,
      discount: rawDisc,
      other_charges,
      admission_fee,
      annual_exam_charges,
      annual_science_charges,
      arrears,
      late_fee_fine,
      payable_before: payableBefore,
      payable_after: payableAfter,
      paid_amount,
      balance,
      issued_date: (b && b.issue_date) || dates.issue_date,
      due_date: (b && b.due_date) || dates.due_date,
      expiry_date: (b && b.expiry_date) || dates.expiry_date,
      bill_no: billNo,
      fee_status: feeStatus,
      payment_status: b ? b.status : 'Unpaid',
      credit_balance: Math.max(0, Number(s.credit_balance) || 0),
      settlement_state,
      transfer_note,
      settled_by_receipt_id: syntheticBill.settled_by_receipt_id || '',
      settled_in_period: (b && b.settled_in_period) || (settledOut ? settledOut.settled_in_period : ''),
      arrears_from_month: openIn ? openIn.from_month : '',
      arrears_transferred,
    };
  });
}

function inferLevel(className) {
  const k = normalizeClassKey(className);
  if (['playgroup', 'nursery', 'prep'].includes(k)) return 'Montessori';
  if (['i', 'ii', 'iii', 'iv', 'v'].includes(k)) return 'Primary';
  if (['vi', 'vii', 'viii'].includes(k)) return 'Elementary';
  if (['ix', 'x'].includes(k)) return 'Secondary';
  return 'Primary';
}

function saveFeeBillsBatch(db, { month_name, session, rows }) {
  ensureFeeBillTables(db);
  const sess = session || '2026-2027';
  const list = Array.isArray(rows) ? rows : [];
  let savedCount = 0;

  return db.runBatch(() => {
    for (const r of list) {
      const admNo = Number(r.admission_no);
      if (!admNo) continue;

      const tuition_fee = Number(r.tuition_fee) || 0;
      const discount = Number(r.discount) || 0;
      const other_charges = Number(r.other_charges) || 0;
      const admission_fee = Number(r.admission_fee) || 0;
      const annual_exam_charges = Number(r.annual_exam_charges) || 0;
      const annual_science_charges = Number(r.annual_science_charges) || 0;
      const arrears = Number(r.arrears) || 0;
      const late_fee_fine = Number(r.late_fee_fine) || 0;
      const prevBill = db.queryOne(
        'SELECT id, total_amount, paid_amount, balance, arrears_transferred, status FROM fee_bills WHERE admission_no = ? AND month_name = ? AND session = ?',
        [admNo, month_name, sess]
      );
      // Preserve authoritative payment & carry-forward settlement values on existing bills
      // so stale UI snapshots can never wipe collected payments or settled transfers.
      const paid_amount = prevBill ? (Number(prevBill.paid_amount) || 0) : (Number(r.paid_amount) || 0);
      const arrears_transferred = prevBill ? (Number(prevBill.arrears_transferred) || 0) : (Number(r.arrears_transferred) || 0);

      const { payableBefore, payableAfter, balance } = computeTotals({
        tuition_fee, discount, other_charges, admission_fee,
        annual_exam_charges, annual_science_charges, arrears, late_fee_fine, paid_amount, arrears_transferred,
      });

      const paymentStatus = balance === 0 && payableBefore > 0
        ? 'Paid'
        : (paid_amount > 0 || arrears_transferred > 0 ? 'Partial' : 'Unpaid');
      const feeStatus = paymentStatus === 'Paid'
        ? 'Paid'
        : (r.fee_status === 'Paid' ? (paid_amount > 0 ? 'Partial' : 'Full') : (r.fee_status || 'Full'));

      if (prevBill && Number(prevBill.paid_amount) > 0 && Number(prevBill.total_amount) !== payableBefore) {
        ledger.writeAuditLog(db, {
          entity_type: 'fee_bill',
          entity_id: String(prevBill.id),
          action: 'EDIT_PAID_BILL',
          actor_id: 'Admin',
          reason: `Prev Total Rs.${Number(prevBill.total_amount).toLocaleString()} → New Rs.${payableBefore.toLocaleString()}`,
          before_snapshot: { admission_no: admNo, month_name, total_amount: prevBill.total_amount, paid_amount: prevBill.paid_amount, balance: prevBill.balance },
          after_snapshot: { admission_no: admNo, month_name, total_amount: payableBefore, paid_amount, balance },
        });
      }

      db.getDb().run(
        `INSERT INTO fee_bills (
          admission_no, student_name, father_name, class_name, section, month_name, session,
          tuition_fee, other_charges, arrears, discount, total_amount, paid_amount, balance,
          issue_date, due_date, status,
          admission_fee, annual_exam_charges, annual_science_charges, late_fee_fine,
          payable_after_due, bill_no, family_no, expiry_date, fee_status
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
        ON CONFLICT(admission_no, month_name, session) DO UPDATE SET
          student_name=excluded.student_name,
          father_name=excluded.father_name,
          class_name=excluded.class_name,
          section=excluded.section,
          tuition_fee=excluded.tuition_fee,
          other_charges=excluded.other_charges,
          arrears=excluded.arrears,
          discount=excluded.discount,
          total_amount=excluded.total_amount,
          paid_amount=excluded.paid_amount,
          balance=excluded.balance,
          issue_date=excluded.issue_date,
          due_date=excluded.due_date,
          status=excluded.status,
          admission_fee=excluded.admission_fee,
          annual_exam_charges=excluded.annual_exam_charges,
          annual_science_charges=excluded.annual_science_charges,
          late_fee_fine=excluded.late_fee_fine,
          payable_after_due=excluded.payable_after_due,
          bill_no=excluded.bill_no,
          family_no=excluded.family_no,
          expiry_date=excluded.expiry_date,
          fee_status=excluded.fee_status`,
        [
          admNo, r.name || '', r.father_name || '', r.class_name || '', r.section || 'A',
          month_name, sess, tuition_fee, other_charges, arrears, discount,
          payableBefore, paid_amount, balance,
          r.issued_date || '', r.due_date || '', paymentStatus,
          admission_fee, annual_exam_charges, annual_science_charges, late_fee_fine,
          payableAfter, String(r.bill_no || ''), String(r.family_no || ''),
          r.expiry_date || '', feeStatus,
        ]
      );
      if (prevBill && Number(prevBill.balance) !== balance) {
        ledger.cascadeArrearsForward(db, admNo, month_name, sess, balance, 'Admin');
        ledger.supersedePdfsForScope(db, {
          admission_no: admNo,
          month_name,
          session: sess,
          reason: 'Fee bill edited in Make Fee Bill',
        });
      }
      if (r.family_no && String(r.family_no).trim() !== '' && String(r.family_no).trim() !== String(admNo)) {
        db.getDb().run('UPDATE students SET family_no = ? WHERE admission_no = ?', [String(r.family_no).trim(), admNo]);
      }
      savedCount++;
    }
    return { saved: savedCount };
  });
}

function getStudentPaymentHistory(db, admissionNo, session) {
  const bills = db.queryAll(
    'SELECT month_name, total_amount, arrears, paid_amount, balance, status FROM fee_bills WHERE admission_no = ? AND session = ?',
    [Number(admissionNo), session || '2026-2027']
  );
  const txRows = db.queryAll(
    "SELECT month_name, amount, pay_date FROM fee_transactions WHERE admission_no = ? AND session = ? AND COALESCE(amount, 0) > 0 AND COALESCE(is_reversed, 0) = 0 AND COALESCE(entry_type, 'PAYMENT') = 'PAYMENT' AND COALESCE(paid_status, '') != 'Credit' ORDER BY pay_date ASC, id ASC",
    [Number(admissionNo), session || '2026-2027']
  );
  const dateMap = {};
  const paymentsByMonth = {};
  for (const t of txRows) {
    if (!t.month_name) continue;
    let shortDate = '';
    if (t.pay_date) {
      const m = String(t.pay_date).match(/^(\d{4})-(\d{2})-(\d{2})/);
      shortDate = m ? `${m[3]}/${m[2]}` : String(t.pay_date);
      dateMap[t.month_name] = shortDate;
    }
    if (!paymentsByMonth[t.month_name]) paymentsByMonth[t.month_name] = [];
    paymentsByMonth[t.month_name].push({
      amount: Math.round(Number(t.amount) || 0),
      date: shortDate,
    });
  }
  const map = {};
  for (const b of bills) {
    map[b.month_name] = b;
  }
  return DEFAULT_MONTHS.map((m) => ({
    month: m,
    short: m.slice(0, 3),
    total: map[m] ? Number(map[m].total_amount) || 0 : 0,
    arrears: map[m] ? Number(map[m].arrears) || 0 : 0,
    paid: map[m] ? Number(map[m].paid_amount) || 0 : 0,
    balance: map[m] ? Number(map[m].balance) || 0 : 0,
    status: map[m] ? map[m].status : '-',
    pay_date: dateMap[m] || '',
    payments: paymentsByMonth[m] || [],
  }));
}

function getStudentsPaymentHistoryBatch(db, admissionNos, session) {
  const adms = Array.from(new Set((admissionNos || []).map(Number).filter((n) => Number.isFinite(n) && n > 0)));
  const out = {};
  if (adms.length === 0) return out;
  const sess = session || '2026-2027';
  const ph = adms.map(() => '?').join(',');
  const bills = db.queryAll(
    `SELECT admission_no, month_name, total_amount, arrears, paid_amount, balance, status FROM fee_bills WHERE session = ? AND admission_no IN (${ph})`,
    [sess, ...adms]
  );
  const txRows = db.queryAll(
    `SELECT admission_no, month_name, amount, pay_date FROM fee_transactions WHERE session = ? AND COALESCE(amount, 0) > 0 AND COALESCE(is_reversed, 0) = 0 AND COALESCE(entry_type, 'PAYMENT') = 'PAYMENT' AND COALESCE(paid_status, '') != 'Credit' AND admission_no IN (${ph}) ORDER BY pay_date ASC, id ASC`,
    [sess, ...adms]
  );
  const billsByAdm = {};
  for (const b of bills) {
    const a = Number(b.admission_no);
    if (!billsByAdm[a]) billsByAdm[a] = {};
    billsByAdm[a][b.month_name] = b;
  }
  const dateByAdm = {};
  const paymentsByAdm = {};
  for (const t of txRows) {
    if (!t.month_name) continue;
    const a = Number(t.admission_no);
    if (!dateByAdm[a]) dateByAdm[a] = {};
    if (!paymentsByAdm[a]) paymentsByAdm[a] = {};
    let shortDate = '';
    if (t.pay_date) {
      const m = String(t.pay_date).match(/^(\d{4})-(\d{2})-(\d{2})/);
      shortDate = m ? `${m[3]}/${m[2]}` : String(t.pay_date);
      dateByAdm[a][t.month_name] = shortDate;
    }
    if (!paymentsByAdm[a][t.month_name]) paymentsByAdm[a][t.month_name] = [];
    paymentsByAdm[a][t.month_name].push({
      amount: Math.round(Number(t.amount) || 0),
      date: shortDate,
    });
  }
  for (const a of adms) {
    const map = billsByAdm[a] || {};
    const dMap = dateByAdm[a] || {};
    const pMap = paymentsByAdm[a] || {};
    out[a] = DEFAULT_MONTHS.map((m) => ({
      month: m,
      short: m.slice(0, 3),
      total: map[m] ? Number(map[m].total_amount) || 0 : 0,
      arrears: map[m] ? Number(map[m].arrears) || 0 : 0,
      paid: map[m] ? Number(map[m].paid_amount) || 0 : 0,
      balance: map[m] ? Number(map[m].balance) || 0 : 0,
      status: map[m] ? map[m].status : '-',
      pay_date: dMap[m] || '',
      payments: pMap[m] || [],
    }));
  }
  return out;
}

function normalizeDisplayDate(val, fallback) {
  const s = String(val || '').trim();
  if (!s) return fallback;
  const iso = s.match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (iso) return `${iso[3]}/${iso[2]}/${iso[1]}`;
  return s;
}

function runAutoMonthlyGenerationIfDue(db) {
  try {
    const cfg = getFeeBillSettings(db);
    if (!cfg.auto_generate_enabled) return { ran: false };
    const now = new Date();
    const yr = now.getFullYear();
    const mIdx = now.getMonth(); // 0..11
    const lastDayNow = new Date(yr, mIdx + 1, 0).getDate();
    const genDayCfg = Math.min(31, Math.max(1, Number(cfg.auto_generate_day) || 1));
    const dueDayCfg = Math.min(31, Math.max(1, Number(cfg.auto_due_day) || 10));
    const effectiveGenDay = Math.min(lastDayNow, genDayCfg);
    if (now.getDate() < effectiveGenDay) return { ran: false };

    const CAL_MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
    const isAdvanceCycle = genDayCfg > dueDayCfg;
    const targetIdx = isAdvanceCycle ? (mIdx + 1) % 12 : mIdx;
    const prevIdx = (targetIdx + 11) % 12;
    const targetMonth = CAL_MONTHS[targetIdx];
    const prevMonth = CAL_MONTHS[prevIdx];
    const targetYr = isAdvanceCycle && mIdx === 11 ? yr + 1 : yr;
    const targetLastDay = new Date(targetYr, targetIdx + 1, 0).getDate();
    const effectiveDueDay = Math.min(targetLastDay, dueDayCfg);

    const settingsRow = db.queryOne('SELECT session FROM school_settings LIMIT 1') || {};
    const sess = settingsRow.session || '2026-2027';
    const periodKey = `${sess}:${targetMonth}`;
    if (genMgr.isScopePaused(db, sess, targetMonth, null)) {
      return { ran: false, paused: true, skipped_period: periodKey, message: `Automatic generation for ${targetMonth} is paused (manually reverted).` };
    }
    const fbsRow = db.queryOne('SELECT last_auto_generated_period FROM fee_bill_settings WHERE id = 1') || {};
    if (String(fbsRow.last_auto_generated_period || '') === periodKey) {
      return { ran: false, skipped_period: periodKey };
    }

    const existingCount = db.queryOne(
      'SELECT COUNT(*) AS c FROM fee_bills WHERE month_name = ? AND session = ? AND COALESCE(is_withdrawn, 0) = 0',
      [targetMonth, sess]
    )?.c || 0;

    const pad = (n) => String(n).padStart(2, '0');
    const issueMM = pad(mIdx + 1);
    const dueMM = pad(targetIdx + 1);
    const res = makeNewMonthTerm(db, {
      month_name: targetMonth,
      session: sess,
      issue_date: `${pad(effectiveGenDay)}/${issueMM}/${yr}`,
      due_date: `${pad(effectiveDueDay)}/${dueMM}/${targetYr}`,
      expiry_date: `24-${dueMM}-${targetYr}`,
      copy_from_month: prevMonth,
      carry_arrears: true,
      use_define_fee: false,
      source: 'AUTOMATIC',
      only_missing: true,
      exclude_withdrawn: true,
    });
    db.runSql('UPDATE fee_bill_settings SET last_auto_generated_period = ? WHERE id = 1', [periodKey]);
    if (res.created === 0 && existingCount > 0) {
      return {
        ran: false,
        already_generated_manually: true,
        existing: existingCount,
        created: 0,
        message: `${targetMonth} fee bills were already generated manually. Automatic generation skipped.`,
      };
    }
    return { ran: res.created > 0, ...res };
  } catch {
    return { ran: false };
  }
}

function makeNewMonthTerm(db, {
  month_name,
  session,
  issue_date,
  due_date,
  expiry_date,
  copy_from_month,
  carry_arrears,
  use_define_fee,
  source = 'MANUAL',
  only_missing = false,
  exclude_withdrawn = false,
  generation_id = '',
  actor_id = 'Admin',
}) {
  ensureFeeBillTables(db);
  const mName = String(month_name || '').trim();
  if (!mName) throw new Error('Month/Term name is required');
  const sess = session || '2026-2027';
  const genSource = String(source || 'MANUAL').toUpperCase();
  const gid = generation_id || `${genSource}-${Date.now()}-${Math.random().toString(36).slice(2, 6).toUpperCase()}`;

  // Persist custom month name if not in default 12
  const settings = getFeeBillSettings(db);
  if (!DEFAULT_MONTHS.includes(mName) && !settings.custom_months.includes(mName)) {
    saveFeeBillSettings(db, {
      ...settings,
      custom_months: [...settings.custom_months, mName],
    });
  }

  const students = db.queryAll("SELECT * FROM students WHERE LOWER(COALESCE(status, 'Active')) = 'active' ORDER BY admission_no ASC");
  const defineFeeRows = db.queryAll('SELECT * FROM define_fee');
  const defFeeMap = new Map(defineFeeRows.map((df) => [normalizeClassKey(df.class_name), df]));

  const prevBills = copy_from_month
    ? new Map(db.queryAll('SELECT * FROM fee_bills WHERE month_name = ? AND session = ? AND COALESCE(is_withdrawn, 0) = 0', [copy_from_month, sess]).map((b) => [Number(b.admission_no), b]))
    : new Map();

  const hasEarlierBillSet = new Set(
    db.queryAll('SELECT DISTINCT admission_no FROM fee_bills WHERE session = ? AND month_name <> ? AND COALESCE(is_withdrawn, 0) = 0', [sess, mName])
      .map((r) => Number(r.admission_no))
  );
  const withdrawnAdmSet = exclude_withdrawn
    ? new Set(
        db.queryAll('SELECT DISTINCT admission_no FROM fee_bills WHERE month_name = ? AND session = ? AND COALESCE(is_withdrawn, 0) = 1', [mName, sess])
          .map((r) => Number(r.admission_no))
      )
    : new Set();

  const dates = defaultMonthDates(mName, sess);
  let nextBillNo = getMaxNumericBillNo(db);
  let created = 0;
  let skipped = 0;
  let totalGeneratedAmount = 0;

  db.runBatch(() => {
    for (const s of students) {
      const admNo = Number(s.admission_no);
      const exists = db.queryOne('SELECT id FROM fee_bills WHERE admission_no = ? AND month_name = ? AND session = ? AND COALESCE(is_withdrawn, 0) = 0', [admNo, mName, sess]);
      if (exists) {
        skipped++;
        continue;
      }
      if (exclude_withdrawn && withdrawnAdmSet.has(admNo)) {
        skipped++;
        continue;
      }
      if (genSource === 'AUTOMATIC' && genMgr.isScopePaused(db, sess, mName, s)) {
        skipped++;
        continue;
      }
      if (isBeforeAdmissionMonth(s.adm_date, mName, sess)) continue;

      const prev = prevBills.get(admNo);
      const df = defFeeMap.get(normalizeClassKey(s.class_name));
      const tuition_fee = use_define_fee && df
        ? Number(df.tuition_fee) || 0
        : (prev ? Number(prev.tuition_fee) || 0 : (Number(s.monthly_fee) || (df ? Number(df.tuition_fee) || 0 : 0)));
      const discount = prev ? Number(prev.discount) || 0 : (Number(s.discount_subsidy) ? -Math.abs(Number(s.discount_subsidy)) : 0);
      // Only carry arrears from an actual persisted previous-month bill; never invent arrears from an empty month.
      const arrears = carry_arrears && prev ? Math.max(0, Number(prev.balance) || 0) : 0;
      const isFirstBillInSession = !hasEarlierBillSet.has(admNo);
      const admission_fee = isFirstBillInSession ? (Number(s.admission_fee) || 0) : 0;
      const annual_exam_charges = isFirstBillInSession ? (Number(s.annual_charges) || 0) : 0;
      const annual_science_charges = isFirstBillInSession ? (Number(s.lab_charges) || 0) : 0;
      const late_fee_fine = Number(s.late_fee_fine) || (df ? Number(df.late_fee_fine) || 0 : 0);
      const { payableBefore, payableAfter } = computeTotals({
        tuition_fee, discount, other_charges: 0, admission_fee,
        annual_exam_charges, annual_science_charges, arrears, late_fee_fine, paid_amount: 0,
      });

      const stuCredit = Math.max(0, Number(s.credit_balance) || 0);
      const creditApplied = stuCredit > 0 && payableBefore > 0 ? Math.min(stuCredit, payableBefore) : 0;
      const initialBal = Math.max(0, payableBefore - creditApplied);
      const initialStatus = initialBal === 0 && payableBefore > 0 ? 'Paid' : (creditApplied > 0 ? 'Partial' : 'Unpaid');

      nextBillNo++;
      db.getDb().run(
        `INSERT INTO fee_bills (
          admission_no, student_name, father_name, class_name, section, month_name, session,
          tuition_fee, other_charges, arrears, discount, total_amount, paid_amount, balance,
          issue_date, due_date, status,
          admission_fee, annual_exam_charges, annual_science_charges, late_fee_fine,
          payable_after_due, bill_no, family_no, expiry_date, fee_status,
          generation_id, generation_source, bill_version
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, 0, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1)`,
        [
          admNo, s.name || '', s.father_name || '', s.class_name || '', s.section || 'A',
          mName, sess, tuition_fee, arrears, discount, payableBefore, creditApplied, initialBal,
          issue_date ? normalizeDisplayDate(issue_date, dates.issue_date) : dates.issue_date,
          due_date ? normalizeDisplayDate(due_date, dates.due_date) : dates.due_date,
          initialStatus,
          admission_fee, annual_exam_charges, annual_science_charges,
          late_fee_fine, payableAfter, String(nextBillNo),
          s.family_no || String(admNo),
          expiry_date ? normalizeDisplayDate(expiry_date, dates.expiry_date) : dates.expiry_date,
          initialStatus === 'Paid' ? 'Paid' : (creditApplied > 0 ? 'Partial' : 'Full'),
          gid, genSource,
        ]
      );
      totalGeneratedAmount += payableBefore;
      const createdBill = db.queryOne('SELECT * FROM fee_bills WHERE admission_no = ? AND month_name = ? AND session = ? AND COALESCE(is_withdrawn, 0) = 0', [admNo, mName, sess]);
      if (creditApplied > 0) {
        db.getDb().run('UPDATE students SET credit_balance = MAX(0, COALESCE(credit_balance, 0) - ?) WHERE admission_no = ?', [creditApplied, admNo]);
        db.getDb().run(
          `INSERT INTO fee_transactions (
            invoice_id, admission_no, student_name, father_name, class_name, section,
            mobile, amount, total, balance, payment_method, pay_date, paid_status,
            received_by, bank_name, cheque_no, note, bill_id, month_name, session,
            entry_type, is_reversed, actor_id
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'Credit', ?, ?, 'Admin', '', '', ?, ?, ?, ?, 'PAYMENT', 0, 'Admin')`,
          [
            `CRD-${nextBillNo}`,
            admNo, s.name || '', s.father_name || '', s.class_name || '', s.section || 'A',
            s.mobile || s.home_tel || '',
            ledger.toInt(creditApplied), ledger.toInt(payableBefore), ledger.toInt(initialBal),
            todayLocalIso(), initialStatus,
            `Auto-applied advance credit balance to ${mName} ${sess}`,
            createdBill ? createdBill.id : null, mName, sess,
          ]
        );
      }
      if (carry_arrears && prev && arrears > 0 && createdBill) {
        ledger.recordCarryForwardLink(db, {
          admission_no: admNo,
          session: sess,
          from_bill: prev,
          to_bill_id: createdBill.id,
          to_month: mName,
          amount: arrears,
          actor_id: 'Admin',
        });
      }
      created++;
    }

    if (created > 0) {
      genMgr.logGenerationEvent(db, {
        generation_id: gid,
        session: sess,
        month_name: mName,
        source: genSource,
        status: genSource === 'AUTOMATIC'
          ? 'Generated Automatically'
          : (only_missing && skipped > 0 ? 'Partially Generated' : 'Generated Manually'),
        student_count: students.length,
        created_count: created,
        skipped_count: skipped,
        protected_count: 0,
        total_amount: totalGeneratedAmount,
        actor_id: actor_id || 'Admin',
      });
    }
  });

  return { created, skipped, month_name: mName, generation_id: gid };
}

function generateMissingBills(db, payload = {}) {
  const mName = String(payload.month_name || '').trim();
  if (!mName) throw new Error('Month/Term name is required');
  const sess = payload.session || '2026-2027';
  const mIdx = DEFAULT_MONTHS.indexOf(mName);
  const prevMonth = payload.copy_from_month || (mIdx > 0 ? DEFAULT_MONTHS[mIdx - 1] : undefined);
  return makeNewMonthTerm(db, {
    ...payload,
    month_name: mName,
    session: sess,
    copy_from_month: prevMonth,
    carry_arrears: payload.carry_arrears !== false,
    source: 'MISSING',
    only_missing: true,
    exclude_withdrawn: payload.include_withdrawn ? false : true,
  });
}

function cleanupUnpaidBillsAndTransfers(db, deletableIds) {
  if (!deletableIds || deletableIds.length === 0) return;
  db.runBatch(() => {
    const ph = deletableIds.map(() => '?').join(',');
    // Reopen any previous-month bills whose outgoing carry-forward pointed to the deleted bills
    const incomingTransfers = db.queryAll(
      `SELECT DISTINCT from_bill_id FROM carry_forward_transfers WHERE to_bill_id IN (${ph})`,
      deletableIds
    );
    db.getDb().run(
      `DELETE FROM carry_forward_transfers WHERE from_bill_id IN (${ph}) OR to_bill_id IN (${ph})`,
      [...deletableIds, ...deletableIds]
    );
    for (const row of incomingTransfers) {
      if (!row || !row.from_bill_id) continue;
      const fromBill = db.queryOne('SELECT * FROM fee_bills WHERE id = ?', [row.from_bill_id]);
      if (!fromBill) continue;
      const bal = Math.max(0, Number(fromBill.balance) || 0);
      const paid = Math.max(0, Number(fromBill.paid_amount) || 0);
      const nextState = bal === 0 ? 'PAID_IN_FULL' : (paid > 0 ? 'PARTIALLY_PAID' : 'UNPAID');
      db.getDb().run(
        'UPDATE fee_bills SET carry_forward_out = 0, settlement_state = ? WHERE id = ?',
        [nextState, fromBill.id]
      );
    }
    db.getDb().run(`DELETE FROM fee_bills WHERE id IN (${ph})`, deletableIds);
  });
}

function redoMonthTerm(db, payload) {
  ensureFeeBillTables(db);
  const mName = String(payload?.month_name || '').trim();
  if (!mName) throw new Error('Month/Term name is required');
  const sess = payload?.session || '2026-2027';

  const existing = db.queryAll(
    'SELECT id, admission_no, paid_amount, arrears_transferred FROM fee_bills WHERE month_name = ? AND session = ?',
    [mName, sess]
  );
  const paidTxAdms = new Set(
    db.queryAll(
      "SELECT DISTINCT admission_no FROM fee_transactions WHERE month_name = ? AND session = ? AND COALESCE(amount, 0) > 0 AND COALESCE(is_reversed, 0) = 0 AND COALESCE(entry_type, 'PAYMENT') = 'PAYMENT'",
      [mName, sess]
    ).map((r) => Number(r.admission_no))
  );

  const deletableIds = [];
  let preservedPaid = 0;
  for (const b of existing) {
    if (Number(b.paid_amount) > 0 || Number(b.arrears_transferred) > 0 || paidTxAdms.has(Number(b.admission_no))) {
      preservedPaid++;
    } else {
      deletableIds.push(b.id);
    }
  }

  if (preservedPaid > 0 || paidTxAdms.size > 0) {
    return {
      ok: false,
      blocked: true,
      month_name: mName,
      deletedUnpaid: 0,
      preservedPaid,
      error: `Cannot clear "${mName}" because ${preservedPaid || paidTxAdms.size} student(s) already have paid/settled fees in this month.`,
    };
  }

  cleanupUnpaidBillsAndTransfers(db, deletableIds);

  const res = makeNewMonthTerm(db, payload);
  return { ok: true, ...res, deletedUnpaid: deletableIds.length, preservedPaid };
}

function revertMonthTerm(db, { month_name, session }) {
  ensureFeeBillTables(db);
  const mName = String(month_name || '').trim();
  if (!mName) throw new Error('Month/Term name is required');
  const sess = session || '2026-2027';

  const existing = db.queryAll(
    'SELECT id, admission_no, paid_amount, arrears_transferred FROM fee_bills WHERE month_name = ? AND session = ?',
    [mName, sess]
  );
  const paidTxAdms = new Set(
    db.queryAll(
      "SELECT DISTINCT admission_no FROM fee_transactions WHERE month_name = ? AND session = ? AND COALESCE(amount, 0) > 0 AND COALESCE(is_reversed, 0) = 0 AND COALESCE(entry_type, 'PAYMENT') = 'PAYMENT'",
      [mName, sess]
    ).map((r) => Number(r.admission_no))
  );

  const deletableIds = [];
  let preservedPaid = 0;
  for (const b of existing) {
    if (Number(b.paid_amount) > 0 || Number(b.arrears_transferred) > 0 || paidTxAdms.has(Number(b.admission_no))) {
      preservedPaid++;
    } else {
      deletableIds.push(b.id);
    }
  }

  if (preservedPaid > 0 || paidTxAdms.size > 0) {
    return {
      ok: false,
      blocked: true,
      month_name: mName,
      deletedUnpaid: 0,
      preservedPaid,
      error: `Cannot clear "${mName}" because ${preservedPaid || paidTxAdms.size} student(s) already have paid/settled fees in this month.`,
    };
  }

  cleanupUnpaidBillsAndTransfers(db, deletableIds);
  // Prevent auto-generation from silently re-creating a month the user explicitly reverted
  db.runSql('UPDATE fee_bill_settings SET last_auto_generated_period = ? WHERE id = 1', [`${sess}:${mName}`]);

  return { ok: true, month_name: mName, deletedUnpaid: deletableIds.length, preservedPaid };
}

function makeBulkAdvanceMonths(db, {
  reference_month,
  months_count = 3,
  session,
  issue_date,
  due_date,
  expiry_date,
  carry_arrears = true,
  use_define_fee = false,
  allow_shorter_range = false,
}) {
  ensureFeeBillTables(db);
  const refMonth = String(reference_month || '').trim();
  const refIdx = DEFAULT_MONTHS.indexOf(refMonth);
  if (refIdx < 0) {
    throw new Error(`Reference month "${refMonth}" must be a standard academic month (March-February).`);
  }
  const count = Number(months_count) === 2 ? 2 : 3;
  const availableMonths = DEFAULT_MONTHS.slice(refIdx + 1);
  if (availableMonths.length === 0) {
    throw new Error(`No remaining months in the current March-February academic session after ${refMonth}.`);
  }
  if (availableMonths.length < count && !allow_shorter_range) {
    throw new Error(
      `Only ${availableMonths.length} month(s) remain in the current March-February session (${availableMonths.join(', ')}). Please adjust or confirm the shorter range.`
    );
  }

  const issueStr = String(issue_date || '').trim();
  const dueStr = String(due_date || '').trim();
  if (!issueStr || !dueStr) {
    throw new Error('Issued Date and Due Date are required.');
  }
  const isoIssue = issueStr.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  const isoDue = dueStr.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (isoIssue && isoDue && dueStr < issueStr) {
    throw new Error('Due Date cannot be earlier than Issued Date.');
  }

  const sess = session || '2026-2027';
  const targetMonths = availableMonths.slice(0, count);
  const per_month = [];
  let created_total = 0;
  let skipped_total = 0;
  let prevMonth = refMonth;

  for (let i = 0; i < targetMonths.length; i++) {
    const mName = targetMonths[i];
    const res = makeNewMonthTerm(db, {
      month_name: mName,
      session: sess,
      issue_date: issueStr,
      due_date: dueStr,
      expiry_date: expiry_date || '',
      copy_from_month: prevMonth,
      carry_arrears: Boolean(carry_arrears),
      use_define_fee: Boolean(use_define_fee),
    });
    per_month.push(res);
    created_total += Number(res.created) || 0;
    skipped_total += Number(res.skipped) || 0;
    prevMonth = mName;
  }

  return {
    ok: true,
    reference_month: refMonth,
    session: sess,
    generated_months: targetMonths,
    created_total,
    skipped_total,
    per_month,
  };
}

function getPreviousMonthBillsMap(db, prevMonth, session) {
  ensureFeeBillTables(db);
  const rows = db.queryAll('SELECT admission_no, balance FROM fee_bills WHERE month_name = ? AND session = ?', [prevMonth, session || '2026-2027']);
  const out = {};
  for (const r of rows) {
    out[Number(r.admission_no)] = Math.max(0, Number(r.balance) || 0);
  }
  return out;
}

function ensureBillRowForPayment(db, { admission_no, month_name, session, bill_id, bill_snapshot }) {
  ensureFeeBillTables(db);
  if (bill_id) {
    const existingById = db.queryOne('SELECT * FROM fee_bills WHERE id = ?', [Number(bill_id)]);
    if (existingById) return existingById;
  }

  const admNo = Number(admission_no);
  const sess = session || '2026-2027';
  const mName = month_name || '';
  if (!admNo || !mName) return null;

  const existing = db.queryOne(
    'SELECT * FROM fee_bills WHERE admission_no = ? AND month_name = ? AND session = ?',
    [admNo, mName, sess]
  );
  if (existing) return existing;

  // Create the bill row from snapshot or student + define_fee defaults so payment is ALWAYS tracked
  const s = db.queryOne('SELECT * FROM students WHERE admission_no = ?', [admNo]);
  const snap = bill_snapshot || {};
  const dfRows = db.queryAll('SELECT * FROM define_fee');
  const className = snap.class_name || (s ? s.class_name : '');
  const df = dfRows.find((d) => normalizeClassKey(d.class_name) === normalizeClassKey(className));

  const tuition_fee = snap.tuition_fee !== undefined
    ? Number(snap.tuition_fee) || 0
    : (s && Number(s.monthly_fee) > 0 ? Number(s.monthly_fee) : (df ? Number(df.tuition_fee) || 0 : 0));
  const discount = snap.discount !== undefined
    ? Number(snap.discount) || 0
    : (s && Number(s.discount_subsidy) ? -Math.abs(Number(s.discount_subsidy)) : 0);
  const other_charges = Number(snap.other_charges) || 0;
  const admission_fee = snap.admission_fee !== undefined
    ? Number(snap.admission_fee) || 0
    : (s ? Number(s.admission_fee) || 0 : 0);
  const annual_exam_charges = snap.annual_exam_charges !== undefined
    ? Number(snap.annual_exam_charges) || 0
    : (s ? Number(s.annual_charges) || 0 : 0);
  const annual_science_charges = snap.annual_science_charges !== undefined
    ? Number(snap.annual_science_charges) || 0
    : (s ? Number(s.lab_charges) || 0 : 0);
  const arrears = Number(snap.arrears) || 0;
  const late_fee_fine = snap.late_fee_fine !== undefined
    ? Number(snap.late_fee_fine) || 0
    : (s ? Number(s.late_fee_fine) || 0 : 0);

  const { payableBefore, payableAfter } = computeTotals({
    tuition_fee, discount, other_charges, admission_fee,
    annual_exam_charges, annual_science_charges, arrears, late_fee_fine, paid_amount: 0,
  });

  const dates = defaultMonthDates(mName, sess);
  const billNo = snap.bill_no ? String(snap.bill_no) : String(getMaxNumericBillNo(db) + 1);
  const familyNo = snap.family_no || (s ? s.family_no : '') || String(admNo);

  db.getDb().run(
    `INSERT INTO fee_bills (
      admission_no, student_name, father_name, class_name, section, month_name, session,
      tuition_fee, other_charges, arrears, discount, total_amount, paid_amount, balance,
      issue_date, due_date, status,
      admission_fee, annual_exam_charges, annual_science_charges, late_fee_fine,
      payable_after_due, bill_no, family_no, expiry_date, fee_status
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0, ?, ?, ?, 'Unpaid', ?, ?, ?, ?, ?, ?, ?, ?, 'Full')`,
    [
      admNo,
      snap.student_name || (s ? s.name : '') || '',
      snap.father_name || (s ? s.father_name : '') || '',
      className,
      snap.section || (s ? s.section : 'A') || 'A',
      mName,
      sess,
      tuition_fee,
      other_charges,
      arrears,
      discount,
      payableBefore,
      payableBefore,
      snap.issued_date || dates.issue_date,
      snap.due_date || dates.due_date,
      admission_fee,
      annual_exam_charges,
      annual_science_charges,
      late_fee_fine,
      payableAfter,
      billNo,
      familyNo,
      snap.expiry_date || dates.expiry_date,
    ]
  );

  return db.queryOne(
    'SELECT * FROM fee_bills WHERE admission_no = ? AND month_name = ? AND session = ?',
    [admNo, mName, sess]
  );
}

function syncNextMonthArrears(db, admissionNo, monthName, session, carriedArrears) {
  const idx = DEFAULT_MONTHS.indexOf(monthName);
  if (idx < 0 || idx >= DEFAULT_MONTHS.length - 1) return;
  const nextMonth = DEFAULT_MONTHS[idx + 1];
  const nextBill = db.queryOne(
    'SELECT * FROM fee_bills WHERE admission_no = ? AND month_name = ? AND session = ?',
    [Number(admissionNo), nextMonth, session || '2026-2027']
  );
  if (!nextBill) return;

  const arrearsVal = Math.max(0, Number(carriedArrears) || 0);
  const { payableBefore, payableAfter, paid, balance } = computeTotals({
    tuition_fee: nextBill.tuition_fee,
    discount: nextBill.discount,
    other_charges: nextBill.other_charges,
    admission_fee: nextBill.admission_fee,
    annual_exam_charges: nextBill.annual_exam_charges,
    annual_science_charges: nextBill.annual_science_charges,
    arrears: arrearsVal,
    late_fee_fine: nextBill.late_fee_fine,
    paid_amount: nextBill.paid_amount,
  });
  const nextStatus = balance === 0 && payableBefore > 0 ? 'Paid' : (paid > 0 ? 'Partial' : 'Unpaid');
  db.getDb().run(
    'UPDATE fee_bills SET arrears=?, total_amount=?, balance=?, payable_after_due=?, status=? WHERE id=?',
    [arrearsVal, payableBefore, balance, payableAfter, nextStatus, nextBill.id]
  );
  if (arrearsVal > 0) {
    const prevBill = db.queryOne(
      'SELECT * FROM fee_bills WHERE admission_no = ? AND month_name = ? AND session = ?',
      [Number(admissionNo), monthName, session || '2026-2027']
    );
    if (prevBill) {
      ledger.recordCarryForwardLink(db, {
        admission_no: admissionNo,
        session: session || '2026-2027',
        from_bill: prevBill,
        to_bill_id: nextBill.id,
        to_month: nextMonth,
        amount: arrearsVal,
        actor_id: 'Admin',
      });
    }
  }
}

function collectFeePayment(db, tx = {}) {
  ensureFeeBillTables(db);
  return db.runBatch(() => collectFeePaymentCore(db, tx));
}

function collectFeePaymentCore(db, tx = {}) {
    const admNo = Number(tx.admission_no);
    if (!admNo) throw new Error('Valid admission number is required');

    const amt = ledger.clampNonNegInt(tx.amount);
    if (amt <= 0) throw new Error('Payment amount must be greater than 0');

    const billCheck = genMgr.validateBillForPayment(db, {
      bill_id: tx.bill_id,
      bill_no: tx.bill_no,
      admission_no: admNo,
      month_name: tx.month_name,
      session: tx.session,
    });
    if (!billCheck.ok) {
      throw new Error(billCheck.error);
    }

    const idemKey = tx.idempotency_key ? String(tx.idempotency_key).trim() : '';
    if (idemKey) {
      const existingTx = db.queryOne('SELECT * FROM fee_transactions WHERE idempotency_key = ?', [idemKey]);
      if (existingTx) {
        return {
          id: existingTx.id,
          invoice_id: existingTx.invoice_id,
          bill_id: existingTx.bill_id,
          amount: ledger.toInt(existingTx.amount),
          total: ledger.toInt(existingTx.total),
          balance: ledger.toInt(existingTx.balance),
          paid_status: existingTx.paid_status,
          pay_date: existingTx.pay_date,
          month_name: existingTx.month_name,
          session: existingTx.session,
          idempotent_replay: true,
        };
      }
    }

    const monthName = String(tx.month_name || '').trim();
    const session = String(tx.session || '2026-2027').trim();
    const payDate = tx.pay_date || todayLocalIso();
    const actorId = tx.received_by || tx.actor_id || 'Admin';
    const baseInv = tx.invoice_id || ('INV-' + Date.now().toString().slice(-6) + '-' + Math.floor(10 + Math.random() * 89));

    const bill = (tx.bill_id || monthName)
      ? ensureBillRowForPayment(db, {
          admission_no: admNo,
          month_name: monthName,
          session,
          bill_id: tx.bill_id,
          bill_snapshot: tx.bill_snapshot || {
            student_name: tx.student_name,
            father_name: tx.father_name,
            class_name: tx.class_name,
            section: tx.section,
          },
        })
      : null;

    let billTotal = Number(tx.total) || amt;
    let appliedHere = amt;
    let newPaid = amt;
    let newBal = Math.max(0, billTotal - amt);
    let billStatus = newBal === 0 ? 'Paid' : 'Partial';
    let billId = bill ? Number(bill.id) : null;
    let remainingCredit = 0;

    if (bill) {
      billTotal = Number(bill.total_amount) || 0;
      const currentPaid = Number(bill.paid_amount) || 0;
      const currentTransferred = Number(bill.arrears_transferred) || 0;
      const currentBal = Math.max(0, billTotal - currentPaid - currentTransferred);

      if (tx.strict_no_overpay === true && billTotal > 0 && amt > currentBal) {
        if (currentBal <= 0) {
          throw new Error(`Bill for ${bill.month_name} is already fully paid.`);
        }
        throw new Error(`Amount Rs. ${amt.toLocaleString()} exceeds remaining balance Rs. ${currentBal.toLocaleString()}.`);
      }

      if (billTotal > 0 && amt > currentBal) {
        appliedHere = currentBal;
        remainingCredit = amt - currentBal;
      } else {
        appliedHere = amt;
      }

      newPaid = currentPaid + appliedHere;
      newBal = Math.max(0, billTotal - newPaid - currentTransferred);
      billStatus = newBal === 0 && billTotal > 0 ? 'Paid' : (newPaid > 0 || currentTransferred > 0 ? 'Partial' : 'Unpaid');
      const feeStatus = newBal === 0 && billTotal > 0 ? 'Paid' : (newPaid > 0 ? 'Partial' : (bill.fee_status || 'Full'));

      const nextState = newBal === 0 && billTotal > 0
        ? (currentTransferred > 0 && newPaid === 0 ? 'SETTLED_LATER' : 'PAID_IN_FULL')
        : (newPaid > 0 ? 'PARTIALLY_PAID' : 'UNPAID');
      db.getDb().run(
        'UPDATE fee_bills SET paid_amount=?, balance=?, status=?, fee_status=?, settlement_state=? WHERE id=?',
        [newPaid, newBal, billStatus, feeStatus, nextState, bill.id]
      );
      ledger.recalculateSubsequentMonths(db, admNo, monthName || bill.month_name, session, newBal, actorId);
      ledger.settleCarryForwardsFifo(db, {
        admission_no: admNo,
        session,
        target_bill: bill,
        payment_amount: appliedHere,
        receipt_tx_id: null,
        invoice_id: baseInv,
        actor_id: actorId,
      });
      ledger.supersedePdfsForScope(db, {
        admission_no: admNo,
        month_name: monthName || bill.month_name,
        session,
        reason: `Payment ${baseInv} collected`,
      });
    }

    const insertTx = (invCode, amountVal, totalVal, balVal, statusVal, noteVal, targetBillId, targetMonth, txIdemKey = null) => {
      db.getDb().run(
        `INSERT INTO fee_transactions (
          invoice_id, admission_no, student_name, father_name, class_name, section,
          mobile, amount, total, balance, payment_method, pay_date, paid_status,
          received_by, bank_name, cheque_no, note, bill_id, month_name, session,
          idempotency_key, entry_type, is_reversed, actor_id
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'PAYMENT', 0, ?)`,
        [
          invCode,
          admNo,
          tx.student_name || (bill ? bill.student_name : '') || '',
          tx.father_name || (bill ? bill.father_name : '') || '',
          tx.class_name || (bill ? bill.class_name : '') || '',
          tx.section || (bill ? bill.section : 'A') || 'A',
          tx.mobile || '',
          ledger.toInt(amountVal),
          ledger.toInt(totalVal),
          ledger.toInt(balVal),
          tx.payment_method || 'Cash',
          payDate,
          statusVal,
          actorId,
          tx.bank_name || '',
          tx.cheque_no || '',
          noteVal,
          targetBillId,
          targetMonth,
          session || (bill ? bill.session : '2026-2027'),
          txIdemKey || null,
          actorId,
        ]
      );
    };

    const txNote = tx.note || (monthName ? `${monthName} ${session} fee collection` : '');
    if (appliedHere > 0) {
      insertTx(baseInv, appliedHere, billTotal, newBal, billStatus, txNote, billId, monthName || (bill ? bill.month_name : ''), idemKey || null);
    }

    // Auto-settle credit forward into subsequent generated months, then student credit_balance
    let creditStep = 1;
    const settledMonths = [];
    if (remainingCredit > 0) {
      const startIdx = DEFAULT_MONTHS.indexOf(monthName || (bill ? bill.month_name : ''));
      const following = startIdx >= 0 ? DEFAULT_MONTHS.slice(startIdx + 1) : DEFAULT_MONTHS;
      for (const nextM of following) {
        if (remainingCredit <= 0) break;
        const nextBill = db.queryOne(
          'SELECT * FROM fee_bills WHERE admission_no = ? AND month_name = ? AND session = ?',
          [admNo, nextM, session]
        );
        if (!nextBill) continue;
        const nextTotal = Number(nextBill.total_amount) || 0;
        const nextPaid = Number(nextBill.paid_amount) || 0;
        const nextTransferred = Number(nextBill.arrears_transferred) || 0;
        const nextBal = Math.max(0, nextTotal - nextPaid - nextTransferred);
        if (nextBal <= 0) continue;

        const applyNext = Math.min(remainingCredit, nextBal);
        const updPaid = nextPaid + applyNext;
        const updBal = Math.max(0, nextTotal - updPaid - nextTransferred);
        const updStatus = updBal === 0 ? 'Paid' : 'Partial';
        const updState = updBal === 0 ? 'PAID_IN_FULL' : 'PARTIALLY_PAID';
        db.getDb().run(
          'UPDATE fee_bills SET paid_amount=?, balance=?, status=?, fee_status=?, settlement_state=? WHERE id=?',
          [updPaid, updBal, updStatus, updStatus === 'Paid' ? 'Paid' : 'Partial', updState, nextBill.id]
        );
        ledger.recalculateSubsequentMonths(db, admNo, nextM, session, updBal, actorId);
        ledger.supersedePdfsForScope(db, {
          admission_no: admNo,
          month_name: nextM,
          session,
          reason: `Auto-settled via ${baseInv}`,
        });
        insertTx(
          `${baseInv}-C${creditStep++}`,
          applyNext,
          nextTotal,
          updBal,
          updStatus,
          `Auto-settled credit from ${monthName || 'previous month'}`,
          Number(nextBill.id),
          nextM
        );
        settledMonths.push({ month: nextM, amount: applyNext });
        remainingCredit -= applyNext;
      }

      if (remainingCredit > 0) {
        db.getDb().run(
          'UPDATE students SET credit_balance = COALESCE(credit_balance, 0) + ? WHERE admission_no = ?',
          [remainingCredit, admNo]
        );
        insertTx(
          `${baseInv}-ADV`,
          remainingCredit,
          remainingCredit,
          0,
          'Credit',
          `Advance credit balance (from ${monthName || 'collection'})`,
          null,
          monthName || ''
        );
      }
    }

    const inserted = db.queryOne('SELECT id FROM fee_transactions WHERE admission_no = ? ORDER BY id DESC LIMIT 1', [admNo]);
    return {
      id: inserted ? inserted.id : null,
      invoice_id: baseInv,
      bill_id: billId,
      amount: amt,
      applied_here: appliedHere,
      settled_months: settledMonths,
      credit_remaining: remainingCredit,
      total: billTotal,
      paid_amount: newPaid,
      balance: newBal,
      paid_status: billStatus,
      pay_date: payDate,
      month_name: monthName || (bill ? bill.month_name : ''),
      session,
    };
}

function deleteFeeTransaction(db, id) {
  return ledger.reverseReceiptTransaction(db, id, 'Reversed from Fee Collection', 'Admin');
}

function listFeeTransactions(db, filters = {}) {
  ensureFeeBillTables(db);
  const txCols = new Set(db.queryAll('PRAGMA table_info(fee_transactions)').map((r) => r.name));
  const billNoExpr = txCols.has('bill_no_snapshot')
    ? "COALESCE(NULLIF(fb.bill_no, ''), ft.bill_no_snapshot, '') AS bill_no"
    : "COALESCE(fb.bill_no, '') AS bill_no";
  const setRefExpr = txCols.has('set_ref')
    ? "COALESCE(ft.set_ref, '') AS set_ref"
    : "'' AS set_ref";
  let sql = filters.include_reversals
    ? `SELECT ft.*, COALESCE(fb.total_amount, ft.total) AS total, COALESCE(fb.balance, ft.balance) AS balance, ${billNoExpr}, ${setRefExpr}
       FROM fee_transactions ft
       LEFT JOIN fee_bills fb ON fb.id = ft.bill_id
       WHERE 1=1`
    : `SELECT ft.*, COALESCE(fb.total_amount, ft.total) AS total, COALESCE(fb.balance, ft.balance) AS balance, ${billNoExpr}, ${setRefExpr}
       FROM fee_transactions ft
       LEFT JOIN fee_bills fb ON fb.id = ft.bill_id
       WHERE COALESCE(ft.is_reversed, 0) = 0 AND COALESCE(ft.entry_type, 'PAYMENT') = 'PAYMENT'`;
  const params = [];
  if (filters.search) {
    sql += txCols.has('set_ref')
      ? ' AND (ft.student_name LIKE ? OR ft.father_name LIKE ? OR ft.invoice_id LIKE ? OR CAST(ft.admission_no AS TEXT) LIKE ? OR COALESCE(fb.bill_no, \'\') LIKE ? OR COALESCE(ft.set_ref, \'\') LIKE ?)'
      : ' AND (ft.student_name LIKE ? OR ft.father_name LIKE ? OR ft.invoice_id LIKE ? OR CAST(ft.admission_no AS TEXT) LIKE ? OR COALESCE(fb.bill_no, \'\') LIKE ?)';
    const q = `%${filters.search}%`;
    params.push(q, q, q, q, q);
    if (txCols.has('set_ref')) params.push(q);
  }
  if (filters.class_name && filters.class_name !== 'All') {
    sql += ' AND ft.class_name = ?';
    params.push(filters.class_name);
  }
  if (filters.month_name && filters.month_name !== 'All') {
    sql += ' AND (ft.month_name = ? OR ft.note LIKE ?)';
    params.push(filters.month_name, `${filters.month_name} %`);
  }
  if (filters.received_by && filters.received_by !== 'All') {
    sql += ' AND COALESCE(ft.received_by, \'Admin\') = ?';
    params.push(filters.received_by);
  }
  if (filters.date_from) {
    sql += ' AND ft.pay_date >= ?';
    params.push(filters.date_from);
  }
  if (filters.date_to) {
    sql += ' AND ft.pay_date <= ?';
    params.push(filters.date_to);
  }
  sql += ' ORDER BY ft.pay_date DESC, ft.id DESC LIMIT 1000';
  return db.queryAll(sql, params);
}

function reconcileUnlinkedTransactions(db) {
  ensureFeeBillTables(db);
  const unlinked = db.queryAll(
    "SELECT * FROM fee_transactions WHERE bill_id IS NULL AND note LIKE '%fee collection%' ORDER BY id ASC"
  );
  if (unlinked.length === 0) return { reconciled: 0 };

  let reconciled = 0;
  db.runBatch(() => {
    for (const tx of unlinked) {
      const m = String(tx.note || '').match(/^([A-Za-z]+)\s+(\d{4}-\d{4})\s+fee collection/i);
      if (!m) continue;
      const mName = m[1];
      const sess = m[2];
      const bill = ensureBillRowForPayment(db, {
        admission_no: tx.admission_no,
        month_name: mName,
        session: sess,
        bill_snapshot: {
          student_name: tx.student_name,
          father_name: tx.father_name,
          class_name: tx.class_name,
          section: tx.section,
        },
      });
      if (!bill) continue;
      const amt = Number(tx.amount) || 0;
      const newPaid = (Number(bill.paid_amount) || 0) + amt;
      const billTotal = Number(bill.total_amount) || 0;
      const newBal = Math.max(0, billTotal - newPaid);
      const st = newBal === 0 && billTotal > 0 ? 'Paid' : (newPaid > 0 ? 'Partial' : 'Unpaid');
      const feeStatus = st === 'Paid' ? 'Paid' : (bill.fee_status || 'Full');
      db.getDb().run(
        'UPDATE fee_bills SET paid_amount=?, balance=?, status=?, fee_status=? WHERE id=?',
        [newPaid, newBal, st, feeStatus, bill.id]
      );
      db.getDb().run(
        'UPDATE fee_transactions SET bill_id=?, month_name=?, session=?, total=?, balance=?, paid_status=? WHERE id=?',
        [bill.id, mName, sess, billTotal, newBal, st, tx.id]
      );
      reconciled++;
    }
  });
  return { reconciled };
}

function ensureSchoolBrandingSchema(db) {
  const cols = new Set(db.queryAll('PRAGMA table_info(school_settings)').map((r) => r.name));
  const extras = [
    ['admin_name', "TEXT DEFAULT 'Admin'"],
    ['logo_data', "TEXT DEFAULT ''"],
    ['principal_sig_data', "TEXT DEFAULT ''"],
    ['accountant_sig_data', "TEXT DEFAULT ''"],
    ['stamp_data', "TEXT DEFAULT ''"],
    ['voucher_element_styles', "TEXT DEFAULT ''"],
    ['security_pin', "TEXT DEFAULT '1234'"],
  ];
  for (const [col, def] of extras) {
    if (!cols.has(col)) {
      db.getDb().run(`ALTER TABLE school_settings ADD COLUMN ${col} ${def}`);
    }
  }
}

function getSchoolSettingsFull(db) {
  ensureSchoolBrandingSchema(db);
  const row = db.queryOne('SELECT * FROM school_settings WHERE id = 1') || {};
  return {
    ...row,
    admin_name: row.admin_name || 'Admin',
    logo_data: row.logo_data || '',
    principal_sig_data: row.principal_sig_data || '',
    accountant_sig_data: row.accountant_sig_data || '',
    stamp_data: row.stamp_data || '',
    voucher_element_styles: row.voucher_element_styles || '',
    security_pin: row.security_pin || '1234',
  };
}

function writeDataUrlAsset(appRoot, filename, dataUrl) {
  if (!appRoot) return;
  const fs = require('fs');
  const path = require('path');
  const assetsDir = path.join(appRoot, 'data', 'assets');
  const outPath = path.join(assetsDir, filename);
  if (!dataUrl) {
    if (filename !== 'mono.jpg' && fs.existsSync(outPath)) {
      try { fs.unlinkSync(outPath); } catch {}
    }
    return;
  }
  const match = String(dataUrl).match(/^data:image\/[a-zA-Z0-9+.-]+;base64,(.+)$/);
  if (!match) return;
  fs.mkdirSync(assetsDir, { recursive: true });
  fs.writeFileSync(outPath, Buffer.from(match[1], 'base64'));
}

function saveSchoolSettingsFull(db, data = {}, appRoot = null) {
  ensureSchoolBrandingSchema(db);
  const res = db.runSql(
    `UPDATE school_settings SET
      school_name=?, session=?, address=?, phone=?, email=?, principal_name=?, currency=?,
      admin_name=?, logo_data=?, principal_sig_data=?, accountant_sig_data=?, stamp_data=?, voucher_element_styles=?, security_pin=?
     WHERE id=1`,
    [
      data.school_name || '',
      data.session || '2026-2027',
      data.address || '',
      data.phone || '',
      data.email || '',
      data.principal_name || '',
      data.currency || 'PKR',
      data.admin_name || 'Admin',
      data.logo_data || '',
      data.principal_sig_data || '',
      data.accountant_sig_data || '',
      data.stamp_data || '',
      data.voucher_element_styles || '',
      data.security_pin || '1234',
    ]
  );
  writeDataUrlAsset(appRoot, 'mono.jpg', data.logo_data || '');
  writeDataUrlAsset(appRoot, 'principal-sig.png', data.principal_sig_data || '');
  writeDataUrlAsset(appRoot, 'accountant-sig.png', data.accountant_sig_data || '');
  writeDataUrlAsset(appRoot, 'stamp.png', data.stamp_data || '');
  return res;
}

function ensureSscTable(db) {
  db.getDb().run(`
    CREATE TABLE IF NOT EXISTS ssc_registrations (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      admission_no INTEGER UNIQUE NOT NULL,
      exam_type TEXT DEFAULT 'SSC',
      session TEXT DEFAULT '2026-2027',
      board_name TEXT DEFAULT 'BISE Lahore',
      reg_no TEXT DEFAULT '',
      board_roll_no TEXT DEFAULT '',
      group_name TEXT DEFAULT 'Science',
      medium TEXT DEFAULT 'English',
      subjects_json TEXT DEFAULT '[]',
      prev_board TEXT DEFAULT '',
      prev_roll_no TEXT DEFAULT '',
      prev_year TEXT DEFAULT '',
      prev_marks TEXT DEFAULT '',
      remarks TEXT DEFAULT '',
      updated_at TEXT DEFAULT ''
    )
  `);
}

function getSscRegistration(db, admissionNo) {
  ensureSscTable(db);
  return db.queryOne('SELECT * FROM ssc_registrations WHERE admission_no = ?', [Number(admissionNo)]) || null;
}

function saveSscRegistration(db, data = {}) {
  ensureSscTable(db);
  const adm = Number(data.admission_no);
  if (!adm) throw new Error('Admission No. is required');
  const subjectsJson = typeof data.subjects_json === 'string' ? data.subjects_json : JSON.stringify(data.subjects || []);
  return db.runSql(
    `INSERT INTO ssc_registrations (
      admission_no, exam_type, session, board_name, reg_no, board_roll_no,
      group_name, medium, subjects_json, prev_board, prev_roll_no, prev_year, prev_marks, remarks, updated_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    ON CONFLICT(admission_no) DO UPDATE SET
      exam_type=excluded.exam_type,
      session=excluded.session,
      board_name=excluded.board_name,
      reg_no=excluded.reg_no,
      board_roll_no=excluded.board_roll_no,
      group_name=excluded.group_name,
      medium=excluded.medium,
      subjects_json=excluded.subjects_json,
      prev_board=excluded.prev_board,
      prev_roll_no=excluded.prev_roll_no,
      prev_year=excluded.prev_year,
      prev_marks=excluded.prev_marks,
      remarks=excluded.remarks,
      updated_at=excluded.updated_at`,
    [
      adm,
      data.exam_type || 'SSC',
      data.session || '2026-2027',
      data.board_name || 'BISE Lahore',
      data.reg_no || '',
      data.board_roll_no || '',
      data.group_name || 'Science',
      data.medium || 'English',
      subjectsJson,
      data.prev_board || '',
      data.prev_roll_no || '',
      data.prev_year || '',
      data.prev_marks || '',
      data.remarks || '',
      new Date().toISOString(),
    ]
  );
}

function wipeAllOperationalData(db, pin, appRoot = null) {
  ensureSchoolBrandingSchema(db);
  const settings = getSchoolSettingsFull(db);
  const expectedPin = String(settings.security_pin || '1234').trim();
  if (String(pin || '').trim() !== expectedPin) {
    throw new Error('Incorrect Security PIN. Data wipe cancelled.');
  }

  const tables = [
    'students', 'fee_bills', 'fee_transactions',
    'carry_forward_transfers', 'settlement_allocations', 'ledger_audit_logs',
    'pdf_documents', 'pdf_circulation_logs',
    'student_attendance', 'student_medical_history',
    'exam_results', 'certificates', 'book_issues', 'library_books',
    'class_books_list', 'academic_calendar', 'expenses',
    'staff', 'staff_attendance', 'timetable', 'visitors',
    'pos_sales', 'pos_udhar_payments', 'ssc_registrations',
  ];

  db.runBatch(() => {
    const existing = new Set(
      db.queryAll("SELECT name FROM sqlite_master WHERE type='table'").map((r) => r.name)
    );
    for (const t of tables) {
      if (existing.has(t)) {
        db.getDb().run(`DELETE FROM "${t}"`);
      }
    }
    if (existing.has('sqlite_sequence')) {
      for (const t of tables) {
        db.getDb().run('DELETE FROM sqlite_sequence WHERE name = ?', [t]);
      }
    }
  });

  if (appRoot) {
    const photosDir = path.join(appRoot, 'data', 'photos');
    if (fs.existsSync(photosDir)) {
      for (const f of fs.readdirSync(photosDir)) {
        try { fs.unlinkSync(path.join(photosDir, f)); } catch {}
      }
    }
  }
  return { wiped: true };
}

function normalizeMatchText(val) {
  return String(val || '').trim().toLowerCase().replace(/\s+/g, ' ');
}

function normalizePhone(val) {
  const digits = String(val || '').replace(/\D/g, '');
  return digits.length >= 7 ? digits.slice(-10) : digits;
}

function linkFamilySiblings(db, { family_no, admission_nos, unlink_admission_nos } = {}) {
  ensureFeeBillTables(db);
  const admList = Array.isArray(admission_nos)
    ? admission_nos.map((n) => Number(n)).filter((n) => n > 0)
    : [];
  const unlinkList = Array.isArray(unlink_admission_nos)
    ? unlink_admission_nos.map((n) => Number(n)).filter((n) => n > 0)
    : [];

  let famNo = String(family_no || '').trim();
  if (!famNo && admList.length > 0) {
    famNo = `FAM-${Math.min(...admList)}`;
  }

  return db.runBatch(() => {
    let linked = 0;
    let unlinked = 0;
    if (famNo && admList.length > 0) {
      for (const admNo of admList) {
        db.getDb().run('UPDATE students SET family_no = ? WHERE admission_no = ?', [famNo, admNo]);
        db.getDb().run('UPDATE fee_bills SET family_no = ? WHERE admission_no = ?', [famNo, admNo]);
        linked++;
      }
    }
    for (const admNo of unlinkList) {
      db.getDb().run("UPDATE students SET family_no = '' WHERE admission_no = ?", [admNo]);
      db.getDb().run('UPDATE fee_bills SET family_no = ? WHERE admission_no = ?', [String(admNo), admNo]);
      unlinked++;
    }
    return { family_no: famNo, linked, unlinked };
  });
}

function autoLinkSiblingsByParent(db) {
  ensureFeeBillTables(db);
  const students = db.queryAll(
    "SELECT admission_no, father_name, b_form_nic, father_nic, mobile, home_tel, family_no FROM students WHERE status = 'Active' ORDER BY admission_no ASC"
  );

  const groups = new Map();
  for (const s of students) {
    const nic = String(s.father_nic || s.b_form_nic || '').replace(/[\s-]/g, '').trim().toLowerCase();
    const father = normalizeMatchText(s.father_name);
    const phone = normalizePhone(s.mobile || s.home_tel);

    let key = '';
    if (nic.length >= 9) {
      key = `nic:${nic}`;
    } else if (father && phone.length >= 7) {
      key = `fp:${father}|${phone}`;
    }
    if (!key) continue;
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key).push(s);
  }

  let groupsLinked = 0;
  let studentsUpdated = 0;

  return db.runBatch(() => {
    for (const members of groups.values()) {
      if (members.length < 2) continue;
      const existingFam = members.find(
        (m) => m.family_no && String(m.family_no).trim() !== '' && String(m.family_no).trim() !== String(m.admission_no)
      );
      const famNo = existingFam
        ? String(existingFam.family_no).trim()
        : `FAM-${Math.min(...members.map((m) => Number(m.admission_no)))}`;

      groupsLinked++;
      for (const m of members) {
        const admNo = Number(m.admission_no);
        db.getDb().run('UPDATE students SET family_no = ? WHERE admission_no = ?', [famNo, admNo]);
        db.getDb().run('UPDATE fee_bills SET family_no = ? WHERE admission_no = ?', [famNo, admNo]);
        studentsUpdated++;
      }
    }
    return { groupsLinked, studentsUpdated };
  });
}

function getDashboardStats(db) {
  ensureFeeBillTables(db);
  const totalStudents = db.queryOne("SELECT COUNT(*) as c FROM students WHERE status = 'Active'")?.c || 0;
  const totalAllStudents = db.queryOne("SELECT COUNT(*) as c FROM students")?.c || 0;
  const boysCount = db.queryOne("SELECT COUNT(*) as c FROM students WHERE status = 'Active' AND LOWER(gender) = 'male'")?.c || 0;
  const girlsCount = db.queryOne("SELECT COUNT(*) as c FROM students WHERE status = 'Active' AND LOWER(gender) = 'female'")?.c || 0;
  const totalStaff = db.queryOne("SELECT COUNT(*) as c FROM staff WHERE status = 'Active'")?.c || 0;
  const totalClasses = db.queryOne("SELECT COUNT(DISTINCT class_name) as c FROM classes")?.c || 0;
  const totalCollected = ledger.toInt(db.queryOne("SELECT COALESCE(SUM(amount), 0) as s FROM fee_transactions")?.s || 0);
  // Exclude CARRIED_FORWARD_OUT, SETTLED_LATER, Paid bills, and Left students so only Active pending dues are counted
  const pendingDues = ledger.toInt(
    db.queryOne(
      `SELECT COALESCE(SUM(fb.balance), 0) as s
       FROM fee_bills fb
       JOIN students s ON s.admission_no = fb.admission_no
       WHERE s.status = 'Active'
         AND fb.balance > 0
         AND COALESCE(fb.settlement_state, '') NOT IN ('CARRIED_FORWARD_OUT', 'SETTLED_LATER')
         AND COALESCE(fb.status, '') != 'Paid'`
    )?.s || 0
  );
  const pendingDueRows = db.queryAll(
    `SELECT fb.admission_no,
            COALESCE(NULLIF(TRIM(s.name), ''), fb.student_name) as student_name,
            COALESCE(NULLIF(TRIM(s.father_name), ''), fb.father_name) as father_name,
            COALESCE(NULLIF(TRIM(s.class_name), ''), fb.class_name) as class_name,
            COALESCE(NULLIF(TRIM(s.section), ''), fb.section) as section,
            fb.month_name, fb.session, fb.total_amount, fb.paid_amount, fb.balance, fb.status
     FROM fee_bills fb
     JOIN students s ON s.admission_no = fb.admission_no
     WHERE s.status = 'Active'
       AND fb.balance > 0
       AND COALESCE(fb.settlement_state, '') NOT IN ('CARRIED_FORWARD_OUT', 'SETTLED_LATER')
       AND COALESCE(fb.status, '') != 'Paid'
     ORDER BY class_name, section, fb.admission_no`
  );
  const totalExpenses = ledger.toInt(db.queryOne("SELECT COALESCE(SUM(amount), 0) as s FROM expenses")?.s || 0);

  const today = todayLocalIso();
  const thisMonth = today.slice(0, 7);
  const todayFee = ledger.toInt(db.queryOne("SELECT COALESCE(SUM(amount), 0) as s FROM fee_transactions WHERE pay_date = ?", [today])?.s || 0);
  const monthFee = ledger.toInt(db.queryOne("SELECT COALESCE(SUM(amount), 0) as s FROM fee_transactions WHERE pay_date LIKE ?", [`${thisMonth}%`])?.s || 0);
  const attToday = db.queryAll("SELECT status, COUNT(*) as c FROM student_attendance WHERE att_date = ? GROUP BY status", [today]);
  const classDistribution = db.queryAll(
    "SELECT class_name, COUNT(*) as count FROM students WHERE status = 'Active' GROUP BY class_name ORDER BY count DESC LIMIT 12"
  );
  const recentTransactions = db.queryAll(
    `SELECT ft.id, ft.invoice_id, ft.admission_no,
            COALESCE(NULLIF(TRIM(s.name), ''), ft.student_name) as student_name,
            COALESCE(NULLIF(TRIM(s.class_name), ''), ft.class_name) as class_name,
            ft.amount, ft.payment_method, ft.pay_date
     FROM fee_transactions ft
     LEFT JOIN students s ON s.admission_no = ft.admission_no
     ORDER BY ft.id DESC LIMIT 8`
  );
  const settings = db.queryOne("SELECT * FROM school_settings WHERE id = 1");

  return {
    totalStudents,
    totalAllStudents,
    boysCount,
    girlsCount,
    totalStaff,
    totalClasses,
    totalCollected,
    pendingDues,
    pendingDueRows,
    totalExpenses,
    todayFee,
    monthFee,
    attToday,
    classDistribution,
    recentTransactions,
    settings,
  };
}

function getFamilyFeeReport(db, { family_no, father_nic, admission_no, session } = {}) {
  ensureFeeBillTables(db);
  const sess = String(session || '2026-2027').trim();
  const famQuery = String(family_no || '').trim();
  const nicQuery = String(father_nic || '').replace(/[\s-]/g, '').trim().toLowerCase();
  const admQuery = Number(admission_no || 0);

  let resolvedFamilyNo = famQuery;
  let siblings = [];

  if (!resolvedFamilyNo && admQuery > 0) {
    const stu = db.queryOne('SELECT * FROM students WHERE admission_no = ?', [admQuery]);
    if (stu) {
      const f = String(stu.family_no || '').trim();
      if (f && f !== String(admQuery)) resolvedFamilyNo = f;
      else if (stu.father_nic) {
        const nic = String(stu.father_nic).replace(/[\s-]/g, '').trim().toLowerCase();
        if (nic.length >= 9) {
          siblings = db.queryAll(
            "SELECT * FROM students WHERE REPLACE(REPLACE(LOWER(COALESCE(father_nic,'')),'-',''),' ','') = ? ORDER BY admission_no ASC",
            [nic]
          );
        }
      }
      if (siblings.length === 0) siblings = [stu];
    }
  }

  if (resolvedFamilyNo) {
    siblings = db.queryAll(
      "SELECT * FROM students WHERE LOWER(COALESCE(family_no,'')) = LOWER(?) ORDER BY admission_no ASC",
      [resolvedFamilyNo]
    );
    if (siblings.length === 0 && /^\d+$/.test(resolvedFamilyNo)) {
      siblings = db.queryAll('SELECT * FROM students WHERE admission_no = ?', [Number(resolvedFamilyNo)]);
    }
  } else if (nicQuery.length >= 7 && siblings.length === 0) {
    siblings = db.queryAll(
      "SELECT * FROM students WHERE REPLACE(REPLACE(LOWER(COALESCE(father_nic,'')),'-',''),' ','') = ? ORDER BY admission_no ASC",
      [nicQuery]
    );
    if (siblings.length > 0) {
      const withFam = siblings.find((s) => s.family_no && String(s.family_no).trim() !== String(s.admission_no));
      resolvedFamilyNo = withFam ? String(withFam.family_no).trim() : (siblings[0].father_nic || `NIC-${nicQuery}`);
    }
  }

  if (!resolvedFamilyNo && siblings.length > 0) {
    resolvedFamilyNo = String(siblings[0].family_no || siblings[0].admission_no);
  }
  siblings = siblings.filter((st) => String(st.status || 'Active') === 'Active');

  const siblingReports = siblings.map((s) => {
    const adm = Number(s.admission_no);
    const bills = db.queryAll(
      'SELECT * FROM fee_bills WHERE admission_no = ? AND session = ? ORDER BY id ASC',
      [adm, sess]
    );
    const txRows = db.queryAll(
      'SELECT * FROM fee_transactions WHERE admission_no = ? AND session = ? ORDER BY pay_date ASC, id ASC',
      [adm, sess]
    );

    let totalTuition = 0;
    let totalDiscount = 0;
    let totalOtherCharges = 0;
    let totalLateFine = 0;
    let netChargesBilled = 0;
    let currentDue = 0;

    for (const b of bills) {
      const t = ledger.toInt(b.tuition_fee);
      const d = Math.abs(ledger.toInt(b.discount));
      const o = ledger.toInt(b.other_charges) + ledger.toInt(b.admission_fee) + ledger.toInt(b.annual_exam_charges) + ledger.toInt(b.annual_science_charges);
      const f = ledger.toInt(b.late_fee_fine);
      totalTuition += t;
      totalDiscount += d;
      totalOtherCharges += o;
      totalLateFine += f;
      // Net new charges billed in this month (excluding rolled-in arrears so multi-month totals never double-count)
      netChargesBilled += Math.max(0, t - d + o + f);
      if (String(b.settlement_state || '') !== 'CARRIED_FORWARD_OUT') {
        currentDue += Math.max(0, ledger.toInt(b.balance));
      }
    }

    const totalPaid = txRows.reduce((sum, tx) => sum + ledger.toInt(tx.amount), 0);

    return {
      admission_no: adm,
      name: s.name || '',
      father_name: s.father_name || '',
      father_nic: s.father_nic || '',
      b_form_nic: s.b_form_nic || '',
      mobile: s.mobile || s.home_tel || '',
      class_name: s.class_name || '',
      section: s.section || 'A',
      status: s.status || 'Active',
      adm_date: s.adm_date || '',
      monthly_fee: Number(s.monthly_fee) || 0,
      family_no: s.family_no || resolvedFamilyNo || String(adm),
      bills,
      transactions: txRows,
      totals: {
        total_tuition: totalTuition,
        total_discount: totalDiscount,
        total_other_charges: totalOtherCharges,
        total_late_fine: totalLateFine,
        total_billed: netChargesBilled,
        total_paid: totalPaid,
        current_due: currentDue,
      },
    };
  });

  const grandTotals = siblingReports.reduce(
    (acc, r) => ({
      sibling_count: acc.sibling_count + 1,
      total_tuition: acc.total_tuition + r.totals.total_tuition,
      total_discount: acc.total_discount + r.totals.total_discount,
      total_other_charges: acc.total_other_charges + r.totals.total_other_charges,
      total_late_fine: acc.total_late_fine + r.totals.total_late_fine,
      total_billed: acc.total_billed + r.totals.total_billed,
      total_paid: acc.total_paid + r.totals.total_paid,
      current_due: acc.current_due + r.totals.current_due,
    }),
    {
      sibling_count: 0,
      total_tuition: 0,
      total_discount: 0,
      total_other_charges: 0,
      total_late_fine: 0,
      total_billed: 0,
      total_paid: 0,
      current_due: 0,
    }
  );

  return {
    family_no: resolvedFamilyNo,
    father_name: siblings[0]?.father_name || '',
    father_nic: siblings[0]?.father_nic || '',
    mobile: siblings[0]?.mobile || siblings[0]?.home_tel || '',
    session: sess,
    siblings: siblingReports,
    totals: grandTotals,
  };
}

function ensureFamilyReceiptTable(db) {
  db.getDb().run(`
    CREATE TABLE IF NOT EXISTS family_receipts (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      receipt_no TEXT UNIQUE,
      family_no TEXT DEFAULT '',
      father_name TEXT DEFAULT '',
      father_nic TEXT DEFAULT '',
      month_name TEXT DEFAULT '',
      session TEXT DEFAULT '2026-2027',
      total_due_before REAL DEFAULT 0,
      amount_received REAL DEFAULT 0,
      remaining_balance REAL DEFAULT 0,
      pay_date TEXT DEFAULT '',
      payment_method TEXT DEFAULT 'Cash',
      received_by TEXT DEFAULT 'Admin',
      note TEXT DEFAULT '',
      breakdown_json TEXT DEFAULT '[]',
      idempotency_key TEXT DEFAULT '',
      created_at TEXT DEFAULT CURRENT_TIMESTAMP
    )
  `);
}

function resolveFamilySiblings(db, { family_no, father_nic, admission_no } = {}) {
  const famQuery = String(family_no || '').trim();
  const nicQuery = String(father_nic || '').replace(/[\s-]/g, '').trim().toLowerCase();
  const admQuery = Number(admission_no || 0);

  let resolvedFamilyNo = famQuery;
  let siblings = [];

  if (!resolvedFamilyNo && admQuery > 0) {
    const stu = db.queryOne('SELECT * FROM students WHERE admission_no = ?', [admQuery]);
    if (stu) {
      const f = String(stu.family_no || '').trim();
      if (f && f !== String(admQuery)) resolvedFamilyNo = f;
      else if (stu.father_nic) {
        const nic = String(stu.father_nic).replace(/[\s-]/g, '').trim().toLowerCase();
        if (nic.length >= 9) {
          siblings = db.queryAll(
            "SELECT * FROM students WHERE REPLACE(REPLACE(LOWER(COALESCE(father_nic,'')),'-',''),' ','') = ? ORDER BY admission_no ASC",
            [nic]
          );
        }
      }
      if (siblings.length === 0) siblings = [stu];
    }
  }

  if (resolvedFamilyNo) {
    siblings = db.queryAll(
      "SELECT * FROM students WHERE LOWER(COALESCE(family_no,'')) = LOWER(?) ORDER BY admission_no ASC",
      [resolvedFamilyNo]
    );
    if (siblings.length === 0 && /^\d+$/.test(resolvedFamilyNo)) {
      siblings = db.queryAll('SELECT * FROM students WHERE admission_no = ?', [Number(resolvedFamilyNo)]);
    }
  } else if (nicQuery.length >= 7 && siblings.length === 0) {
    siblings = db.queryAll(
      "SELECT * FROM students WHERE REPLACE(REPLACE(LOWER(COALESCE(father_nic,'')),'-',''),' ','') = ? ORDER BY admission_no ASC",
      [nicQuery]
    );
    if (siblings.length > 0) {
      const withFam = siblings.find((s) => s.family_no && String(s.family_no).trim() !== String(s.admission_no));
      resolvedFamilyNo = withFam ? String(withFam.family_no).trim() : (siblings[0].father_nic || `NIC-${nicQuery}`);
    }
  }

  if (!resolvedFamilyNo && siblings.length > 0) {
    resolvedFamilyNo = String(siblings[0].family_no || siblings[0].admission_no);
  }
  siblings = siblings.filter((st) => String(st.status || 'Active') === 'Active');
  return { resolvedFamilyNo, siblings };
}

function computeProportionalAllocation(children, totalPayment) {
  const pay = ledger.clampNonNegInt(totalPayment);
  const eligible = (children || []).map((c) => ({
    admission_no: Number(c.admission_no),
    due: Math.max(0, ledger.clampNonNegInt(c.due_amount ?? c.balance ?? 0)),
  }));
  const totalDue = eligible.reduce((s, c) => s + c.due, 0);
  const allocMap = new Map(eligible.map((c) => [c.admission_no, 0]));
  if (pay <= 0 || totalDue <= 0) {
    return eligible.map((c) => ({ admission_no: c.admission_no, amount: 0, remaining: c.due }));
  }

  const targetTotal = Math.min(pay, totalDue);
  const rawShares = eligible.map((c) => {
    if (c.due <= 0) return { admission_no: c.admission_no, due: 0, floorVal: 0, rem: 0 };
    const exact = (targetTotal * c.due) / totalDue;
    const floorVal = Math.min(c.due, Math.floor(exact));
    return { admission_no: c.admission_no, due: c.due, floorVal, rem: exact - floorVal };
  });

  let allocated = rawShares.reduce((s, x) => s + x.floorVal, 0);
  for (const x of rawShares) allocMap.set(x.admission_no, x.floorVal);

  // Largest-remainder distribution so integer sum matches targetTotal exactly without exceeding any child's due
  let leftover = targetTotal - allocated;
  const byRem = [...rawShares].sort((a, b) => b.rem - a.rem || a.admission_no - b.admission_no);
  for (const x of byRem) {
    if (leftover <= 0) break;
    const cur = allocMap.get(x.admission_no) || 0;
    if (cur < x.due) {
      allocMap.set(x.admission_no, cur + 1);
      leftover--;
    }
  }

  return eligible.map((c) => {
    const amount = allocMap.get(c.admission_no) || 0;
    return {
      admission_no: c.admission_no,
      amount,
      remaining: Math.max(0, c.due - amount),
    };
  });
}

function lookupFamilyDues(db, { family_no, father_nic, admission_no, month_name, session } = {}) {
  ensureFeeBillTables(db);
  ensureFamilyReceiptTable(db);
  const sess = String(session || '2026-2027').trim();
  const mName = String(month_name || 'December').trim();
  const { resolvedFamilyNo, siblings } = resolveFamilySiblings(db, { family_no, father_nic, admission_no });
  if (siblings.length === 0) {
    return {
      found: false,
      family_no: resolvedFamilyNo || '',
      father_name: '',
      father_nic: '',
      mobile: '',
      month_name: mName,
      session: sess,
      children: [],
      family_total_due: 0,
      family_total_billed: 0,
      family_total_paid: 0,
    };
  }

  const admSet = new Set(siblings.map((s) => Number(s.admission_no)));
  const detailed = listFeeBillsDetailed(db, { month_name: mName, session: sess })
    .filter((r) => admSet.has(Number(r.admission_no)))
    .sort((a, b) => Number(a.admission_no) - Number(b.admission_no));

  const children = detailed.map((r) => ({
    admission_no: Number(r.admission_no),
    name: r.name || '',
    father_name: r.father_name || '',
    class_name: r.class_name || '',
    section: r.section || 'A',
    bill_id: r.bill_id || null,
    bill_no: r.bill_no || '',
    tuition_fee: Number(r.tuition_fee) || 0,
    discount: Number(r.discount) || 0,
    arrears: Number(r.arrears) || 0,
    late_fee_fine: Number(r.late_fee_fine) || 0,
    total_amount: Math.max(0, Math.round(Number(r.payable_before) || 0)),
    paid_amount: Math.max(0, Math.round(Number(r.paid_amount) || 0)),
    due_amount: Math.max(0, Math.round(Number(r.balance) || 0)),
    status: r.payment_status || (Number(r.balance) <= 0 && Number(r.payable_before) > 0 ? 'Paid' : 'Unpaid'),
    issued_date: r.issued_date || '',
    due_date: r.due_date || '',
  }));

  return {
    found: true,
    family_no: resolvedFamilyNo,
    father_name: siblings[0]?.father_name || '',
    father_nic: siblings[0]?.father_nic || '',
    mobile: siblings[0]?.mobile || siblings[0]?.home_tel || '',
    month_name: mName,
    session: sess,
    children,
    family_total_due: children.reduce((s, c) => s + c.due_amount, 0),
    family_total_billed: children.reduce((s, c) => s + c.total_amount, 0),
    family_total_paid: children.reduce((s, c) => s + c.paid_amount, 0),
  };
}

function collectFamilyFeePayment(db, payload = {}) {
  ensureFeeBillTables(db);
  ensureFamilyReceiptTable(db);
  return db.runBatch(() => {
    const sess = String(payload.session || '2026-2027').trim();
    const mName = String(payload.month_name || 'December').trim();
    const payAmt = ledger.clampNonNegInt(payload.amount);
    if (payAmt <= 0) throw new Error('Payment amount must be greater than 0.');

    const idemKey = payload.idempotency_key ? String(payload.idempotency_key).trim() : '';
    if (idemKey) {
      const existingReceipt = db.queryOne('SELECT * FROM family_receipts WHERE idempotency_key = ?', [idemKey]);
      if (existingReceipt) {
        return {
          ok: true,
          idempotent: true,
          receipt: {
            ...existingReceipt,
            breakdown: JSON.parse(existingReceipt.breakdown_json || '[]'),
          },
        };
      }
    }

    const familyData = lookupFamilyDues(db, {
      family_no: payload.family_no,
      father_nic: payload.father_nic,
      admission_no: payload.admission_no,
      month_name: mName,
      session: sess,
    });
    if (!familyData.found || familyData.children.length === 0) {
      throw new Error('No active linked siblings found for this Family No. or CNIC.');
    }
    if (familyData.family_total_due <= 0) {
      throw new Error('All children in this family already have 0 due for this month.');
    }
    if (payAmt > familyData.family_total_due) {
      throw new Error(`Payment Rs. ${payAmt.toLocaleString()} exceeds total family due Rs. ${familyData.family_total_due.toLocaleString()}.`);
    }

    let allocs = Array.isArray(payload.allocations) && payload.allocations.length > 0
      ? payload.allocations.map((a) => ({
          admission_no: Number(a.admission_no),
          amount: ledger.clampNonNegInt(a.amount),
        }))
      : computeProportionalAllocation(familyData.children, payAmt);

    const childByAdm = new Map(familyData.children.map((c) => [c.admission_no, c]));
    let allocSum = 0;
    for (const a of allocs) {
      const c = childByAdm.get(a.admission_no);
      if (!c) throw new Error(`Student #${a.admission_no} does not belong to this family.`);
      if (a.amount > c.due_amount) {
        throw new Error(`Allocation for ${c.name} (Rs. ${a.amount}) exceeds their due (Rs. ${c.due_amount}).`);
      }
      allocSum += a.amount;
    }
    if (allocSum !== payAmt) {
      throw new Error(`Allocated sum (Rs. ${allocSum}) must equal payment amount (Rs. ${payAmt}).`);
    }

    const maxIdRow = db.queryOne('SELECT COALESCE(MAX(id), 0) as m FROM family_receipts');
    const receiptNo = `FAM-${1001 + (maxIdRow ? Number(maxIdRow.m) : 0)}`;
    const payDate = payload.pay_date || todayLocalIso();
    const method = payload.payment_method || 'Cash';
    const actor = payload.received_by || 'Admin';
    const baseNote = payload.note ? `${payload.note} (${receiptNo})` : `Family Payment ${receiptNo}`;

    const allocByAdm = new Map(allocs.map((a) => [a.admission_no, a.amount]));
    const breakdown = [];
    for (const c of familyData.children) {
      const paidNow = allocByAdm.get(c.admission_no) || 0;
      if (paidNow > 0) {
        collectFeePaymentCore(db, {
          admission_no: c.admission_no,
          month_name: mName,
          session: sess,
          bill_id: c.bill_id || undefined,
          amount: paidNow,
          payment_method: method,
          pay_date: payDate,
          bank_name: payload.bank_name || '',
          cheque_no: payload.cheque_no || '',
          note: baseNote,
          received_by: actor,
          idempotency_key: idemKey ? `${idemKey}:adm:${c.admission_no}` : undefined,
        });
      }
      const remainingAfter = Math.max(0, c.due_amount - paidNow);
      breakdown.push({
        admission_no: c.admission_no,
        name: c.name,
        class_name: c.class_name,
        section: c.section,
        bill_no: c.bill_no,
        due_before: c.due_amount,
        paid_now: paidNow,
        remaining_after: remainingAfter,
        status_after: remainingAfter === 0 && c.total_amount > 0 ? 'Paid' : (c.paid_amount + paidNow > 0 ? 'Partial' : 'Unpaid'),
      });
    }

    const remainingBalance = Math.max(0, familyData.family_total_due - payAmt);
    db.getDb().run(
      `INSERT INTO family_receipts (
        receipt_no, family_no, father_name, father_nic, month_name, session,
        total_due_before, amount_received, remaining_balance,
        pay_date, payment_method, received_by, note, breakdown_json, idempotency_key
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        receiptNo,
        familyData.family_no,
        familyData.father_name,
        familyData.father_nic,
        mName,
        sess,
        familyData.family_total_due,
        payAmt,
        remainingBalance,
        payDate,
        method,
        actor,
        baseNote,
        JSON.stringify(breakdown),
        idemKey || '',
      ]
    );

    const saved = db.queryOne('SELECT * FROM family_receipts WHERE receipt_no = ?', [receiptNo]);
    return {
      ok: true,
      idempotent: false,
      receipt: {
        ...saved,
        breakdown,
      },
    };
  });
}

module.exports = {
  ensureFeeBillTables,
  getMaxNumericBillNo,
  getFeeBillSettings,
  saveFeeBillSettings,
  listFeeBillsDetailed,
  saveFeeBillsBatch,
  getStudentPaymentHistory,
  getStudentsPaymentHistoryBatch,
  makeNewMonthTerm,
  generateMissingBills,
  redoMonthTerm,
  revertMonthTerm,
  makeBulkAdvanceMonths,
  previewUndoGeneration: genMgr.previewUndoGeneration,
  executeUndoGeneration: genMgr.executeUndoGeneration,
  resumeAutoGeneration: genMgr.resumeAutoGeneration,
  previewRebuildFeeBills: genMgr.previewRebuildFeeBills,
  executeRebuildFeeBills: genMgr.executeRebuildFeeBills,
  recalculatePreviousArrears: genMgr.recalculatePreviousArrears,
  getMonthStatuses: genMgr.getMonthStatuses,
  getGenerationHistory: genMgr.getGenerationHistory,
  getBillVersionsForMonth: genMgr.getBillVersionsForMonth,
  restoreGenerationVersion: genMgr.restoreGenerationVersion,
  validateBillForPayment: genMgr.validateBillForPayment,
  runAutoMonthlyGenerationIfDue,
  getPreviousMonthBillsMap,
  collectFeePayment,
  collectFeePaymentCore,
  deleteFeeTransaction,
  listFeeTransactions,
  reconcileUnlinkedTransactions,
  ensureFamilyReceiptTable,
  resolveFamilySiblings,
  computeProportionalAllocation,
  ensureSchoolBrandingSchema,
  getSchoolSettingsFull,
  saveSchoolSettingsFull,
  getSscRegistration,
  saveSscRegistration,
  wipeAllOperationalData,
  normalizeClassKey,
  linkFamilySiblings,
  autoLinkSiblingsByParent,
  getDashboardStats,
  getFamilyFeeReport,
  lookupFamilyDues,
  computeProportionalAllocation,
  collectFamilyFeePayment,
};

const crypto = require('crypto');
const fs = require('fs');
const path = require('path');
const ledger = require('./ledger-service.cjs');
const feeBillQueries = require('./fee-bill-queries.cjs');
const { ACADEMIC_MONTHS, compareAcademicRows } = require('./academic-sort.cjs');

function nowIso() {
  return new Date().toISOString();
}

function toInt(val) {
  return ledger.toInt(val);
}

function clampNonNegInt(val) {
  return ledger.clampNonNegInt(val);
}

/**
 * Backward-compatible idempotent schema migration for saved multi-month voucher sets,
 * item links, and immutable versioned issue snapshots.
 */
function ensureVoucherSetTables(db) {
  feeBillQueries.ensureFeeBillTables(db);
  ledger.ensureLedgerTables(db);

  db.getDb().run(`
    CREATE TABLE IF NOT EXISTS voucher_sets (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      set_ref TEXT NOT NULL UNIQUE,
      batch_ref TEXT NOT NULL DEFAULT '',
      campus_id TEXT NOT NULL DEFAULT 'main',
      session TEXT NOT NULL DEFAULT '2026-2027',
      admission_no INTEGER NOT NULL,
      months_json TEXT NOT NULL,
      first_month TEXT NOT NULL,
      last_month TEXT NOT NULL,
      status TEXT NOT NULL DEFAULT 'COMPLETE',
      discrepancy_notes TEXT DEFAULT '',
      opening_arrears INTEGER DEFAULT 0,
      opening_source TEXT DEFAULT '',
      combined_net INTEGER DEFAULT 0,
      late_fee_fine INTEGER DEFAULT 0,
      final_due_before INTEGER DEFAULT 0,
      final_due_after INTEGER DEFAULT 0,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL,
      actor_id TEXT DEFAULT 'Admin'
    )
  `);

  db.getDb().run(`
    CREATE TABLE IF NOT EXISTS voucher_set_items (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      set_id INTEGER NOT NULL,
      set_ref TEXT NOT NULL,
      month_name TEXT NOT NULL,
      month_order INTEGER NOT NULL,
      bill_id INTEGER,
      bill_no TEXT DEFAULT '',
      opening_arrears INTEGER DEFAULT 0,
      opening_source TEXT DEFAULT '',
      own_net INTEGER DEFAULT 0,
      paid_at_issue INTEGER DEFAULT 0,
      closing_at_issue INTEGER DEFAULT 0,
      UNIQUE(set_ref, month_name)
    )
  `);

  db.getDb().run(`
    CREATE TABLE IF NOT EXISTS voucher_set_snapshots (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      set_ref TEXT NOT NULL,
      version INTEGER NOT NULL DEFAULT 1,
      issue_date TEXT DEFAULT '',
      due_date TEXT DEFAULT '',
      expiry_date TEXT DEFAULT '',
      layout_meta_json TEXT DEFAULT '{}',
      snapshot_json TEXT NOT NULL,
      verification_hash TEXT NOT NULL,
      created_at TEXT NOT NULL,
      actor_id TEXT DEFAULT 'Admin',
      UNIQUE(set_ref, version)
    )
  `);

  db.getDb().run('CREATE INDEX IF NOT EXISTS idx_vsets_adm_sess ON voucher_sets(admission_no, session)');
  db.getDb().run('CREATE INDEX IF NOT EXISTS idx_vsets_batch ON voucher_sets(batch_ref)');
  db.getDb().run('CREATE INDEX IF NOT EXISTS idx_vset_items_bill ON voucher_set_items(bill_id)');
  db.getDb().run('CREATE INDEX IF NOT EXISTS idx_vset_items_billno ON voucher_set_items(bill_no)');
  db.getDb().run('CREATE INDEX IF NOT EXISTS idx_vset_snaps_ref ON voucher_set_snapshots(set_ref, version)');
}

/**
 * Backup + Rollback procedure for safe schema upgrades on disposable or local fixtures.
 */
function createSchemaBackup(dbPath, backupPath) {
  if (!dbPath || !fs.existsSync(dbPath)) {
    throw new Error(`Database file not found for backup: ${dbPath}`);
  }
  const dest = backupPath || `${dbPath}.pre-migration-${Date.now()}.bak`;
  fs.mkdirSync(path.dirname(dest), { recursive: true });
  fs.copyFileSync(dbPath, dest);
  const hash = crypto.createHash('sha256').update(fs.readFileSync(dest)).digest('hex');
  return { ok: true, backupPath: dest, sizeBytes: fs.statSync(dest).size, sha256: hash };
}

function rollbackSchemaFromBackup(backupPath, dbPath) {
  if (!backupPath || !fs.existsSync(backupPath)) {
    throw new Error(`Backup file not found for rollback: ${backupPath}`);
  }
  fs.copyFileSync(backupPath, dbPath);
  const hash = crypto.createHash('sha256').update(fs.readFileSync(dbPath)).digest('hex');
  return { ok: true, restoredPath: dbPath, sha256: hash };
}

/**
 * Resolves any consecutive academic month range (2..12 months), including Dec -> Jan / Dec -> Feb.
 */
function resolveAcademicRange(start_month, end_month) {
  const sM = String(start_month || '').trim();
  const eM = String(end_month || '').trim();
  const sIdx = ACADEMIC_MONTHS.indexOf(sM);
  const eIdx = ACADEMIC_MONTHS.indexOf(eM);
  if (sIdx < 0) throw new Error(`Invalid start month "${sM}". Must be within March–February.`);
  if (eIdx < 0) throw new Error(`Invalid end month "${eM}". Must be within March–February.`);
  if (eIdx <= sIdx) {
    throw new Error(`End month "${eM}" must come after start month "${sM}" in the March–February academic session.`);
  }
  const months = ACADEMIC_MONTHS.slice(sIdx, eIdx + 1);
  const prevMonth = sIdx > 0 ? ACADEMIC_MONTHS[sIdx - 1] : null;
  return { months, prevMonth, startIdx: sIdx, endIdx: eIdx };
}

function getCampusId(db, overrideCampus) {
  if (overrideCampus && String(overrideCampus).trim()) return String(overrideCampus).trim().toLowerCase();
  try {
    const s = db.queryOne('SELECT campus_name, school_name FROM settings WHERE id = 1');
    const raw = (s && (s.campus_name || s.school_name)) || 'main';
    return String(raw).trim().toLowerCase().replace(/[^a-z0-9]+/g, '-').slice(0, 32) || 'main';
  } catch {
    return 'main';
  }
}

function makeStableSetRef(session, admissionNo, months) {
  const sessCode = String(session || '2026-2027').replace(/[^0-9]/g, '').slice(2, 6) || '2627';
  const firstShort = String(months[0] || '').slice(0, 3).toUpperCase();
  const lastShort = String(months[months.length - 1] || '').slice(0, 3).toUpperCase();
  return `SET-${sessCode}-${Number(admissionNo)}-${firstShort}-${lastShort}`;
}

function computeOwnNet(bill) {
  const tuition = toInt(bill.tuition_fee);
  const discount = toInt(bill.discount);
  const other = toInt(bill.other_charges);
  const adm = toInt(bill.admission_fee);
  const exam = toInt(bill.annual_exam_charges);
  const sci = toInt(bill.annual_science_charges);
  return Math.max(0, tuition + discount + other + adm + exam + sci);
}

/**
 * Read-only Set Fee Bill preview (NEVER writes to DB).
 * Simulates generating missing monthly bills across start_month..end_month while preserving
 * existing/paid bills, manual opening arrears, and carry-forward links.
 */
function previewSetFeeBill(db, {
  start_month,
  end_month,
  session = '2026-2027',
  carry_arrears = true,
  use_define_fee = false,
  campus_id,
} = {}) {
  ensureVoucherSetTables(db);
  const { months, prevMonth } = resolveAcademicRange(start_month, end_month);
  const sess = String(session || '2026-2027').trim();
  const activeStudents = db.queryAll("SELECT * FROM students WHERE status = 'Active'").sort(compareAcademicRows);
  const df = feeBillQueries.getDefineFeeConfig ? feeBillQueries.getDefineFeeConfig(db) : { rows: [] };
  const dfByClass = new Map();
  for (const r of (df.rows || [])) {
    dfByClass.set(String(r.class_name || '').trim().toLowerCase(), r);
  }

  // Load existing bills for prevMonth + all target months in one batched query
  const queryMonths = prevMonth ? [prevMonth, ...months] : [...months];
  const ph = queryMonths.map(() => '?').join(',');
  const existingRows = db.queryAll(
    `SELECT * FROM fee_bills WHERE session = ? AND month_name IN (${ph})`,
    [sess, ...queryMonths]
  );
  const billByMonthAdm = new Map();
  for (const r of existingRows) {
    billByMonthAdm.set(`${r.month_name}::${Number(r.admission_no)}`, r);
  }

  const perMonthStats = months.map((m) => ({
    month_name: m,
    to_create: 0,
    existing_unpaid: 0,
    existing_paid: 0,
    skipped_pre_admission: 0,
  }));

  const classFinalMap = new Map();
  const sampleStudents = [];
  let grandFinalBalance = 0;

  for (const stu of activeStudents) {
    const adm = Number(stu.admission_no);
    let runningPrevBill = prevMonth ? billByMonthAdm.get(`${prevMonth}::${adm}`) : null;
    let runningCarry = runningPrevBill ? clampNonNegInt(runningPrevBill.balance) : 0;
    let runningPrevMonthLabel = prevMonth || '';
    const stuBreakdown = [];
    let finalBalance = 0;

    for (let mi = 0; mi < months.length; mi++) {
      const m = months[mi];
      const existing = billByMonthAdm.get(`${m}::${adm}`);
      if (existing) {
        const paid = clampNonNegInt(existing.paid_amount);
        const transferred = clampNonNegInt(existing.arrears_transferred);
        const bal = clampNonNegInt(existing.balance);
        if (paid > 0 || String(existing.status || '').toLowerCase() === 'paid') {
          perMonthStats[mi].existing_paid++;
        } else {
          perMonthStats[mi].existing_unpaid++;
        }
        const ownNet = computeOwnNet(existing);
        stuBreakdown.push({
          month_name: m,
          bill_no: existing.bill_no || '',
          action: 'EXISTING',
          opening_arrears: clampNonNegInt(existing.arrears),
          opening_source: existing.arrears_from_month || (mi === 0 ? (prevMonth || 'Manual') : months[mi - 1]),
          own_net: ownNet,
          paid_amount: paid,
          arrears_transferred: transferred,
          closing_balance: bal,
        });
        runningPrevBill = existing;
        runningCarry = bal;
        runningPrevMonthLabel = m;
        finalBalance = bal;
      } else {
        perMonthStats[mi].to_create++;
        const dfRow = use_define_fee ? dfByClass.get(String(stu.class_name || '').trim().toLowerCase()) : null;
        const tuition = dfRow
          ? toInt(dfRow.tuition_fee)
          : (runningPrevBill ? toInt(runningPrevBill.tuition_fee) : toInt(stu.monthly_fee));
        const discount = runningPrevBill ? toInt(runningPrevBill.discount) : 0;
        const ownNet = Math.max(0, tuition + discount);
        const openArr = carry_arrears ? runningCarry : 0;
        const closing = openArr + ownNet;
        stuBreakdown.push({
          month_name: m,
          bill_no: '(auto)',
          action: 'CREATE',
          opening_arrears: openArr,
          opening_source: openArr > 0 ? (runningPrevMonthLabel || 'Prior') : '—',
          own_net: ownNet,
          paid_amount: 0,
          arrears_transferred: 0,
          closing_balance: closing,
        });
        runningPrevBill = { tuition_fee: tuition, discount, balance: closing };
        runningCarry = closing;
        runningPrevMonthLabel = m;
        finalBalance = closing;
      }
    }

    grandFinalBalance += finalBalance;
    const clsKey = `${stu.class_name || 'Unassigned'}__${stu.section || ''}`;
    const clsLabel = `${stu.class_name || 'Unassigned'}${stu.section ? ` ${stu.section}` : ''}`;
    const cPrev = classFinalMap.get(clsKey) || { key: clsKey, class_name: stu.class_name || '', section: stu.section || '', label: clsLabel, students: 0, final_balance: 0 };
    cPrev.students += 1;
    cPrev.final_balance += finalBalance;
    classFinalMap.set(clsKey, cPrev);

    if (sampleStudents.length < 25) {
      sampleStudents.push({
        admission_no: adm,
        name: stu.name,
        class_name: stu.class_name,
        section: stu.section,
        final_balance: finalBalance,
        months: stuBreakdown,
      });
    }
  }

  return {
    ok: true,
    read_only: true,
    campus_id: getCampusId(db, campus_id),
    session: sess,
    months,
    first_month: months[0],
    last_month: months[months.length - 1],
    previous_month: prevMonth,
    total_students: activeStudents.length,
    to_create_total: perMonthStats.reduce((s, x) => s + x.to_create, 0),
    existing_total: perMonthStats.reduce((s, x) => s + x.existing_unpaid + x.existing_paid, 0),
    paid_preserved_total: perMonthStats.reduce((s, x) => s + x.existing_paid, 0),
    per_month: perMonthStats,
    class_final_totals: Array.from(classFinalMap.values()),
    grand_final_balance: grandFinalBalance,
    sample_students: sampleStudents,
  };
}

/**
 * Reconciles a saved set against live DB bills, payments, transfers, and overlapping sets.
 * Strictly read-only.
 */
function buildBatchLookupCtx(db, session) {
  const sess = String(session || '').trim();
  const stuMap = new Map();
  for (const s of db.queryAll('SELECT * FROM students')) stuMap.set(Number(s.admission_no), s);
  const billsByStu = new Map();
  const billRows = sess
    ? db.queryAll('SELECT * FROM fee_bills WHERE session = ?', [sess])
    : db.queryAll('SELECT * FROM fee_bills');
  for (const b of billRows) {
    const k = `${b.session}::${Number(b.admission_no)}`;
    if (!billsByStu.has(k)) billsByStu.set(k, new Map());
    billsByStu.get(k).set(b.month_name, b);
  }
  const setsByStu = new Map();
  const vsRows = sess
    ? db.queryAll("SELECT set_ref, admission_no, session, months_json, status FROM voucher_sets WHERE session = ? AND status != 'VOID'", [sess])
    : db.queryAll("SELECT set_ref, admission_no, session, months_json, status FROM voucher_sets WHERE status != 'VOID'");
  for (const vs of vsRows) {
    const k = `${vs.session}::${Number(vs.admission_no)}`;
    if (!setsByStu.has(k)) setsByStu.set(k, []);
    setsByStu.get(k).push(vs);
  }
  const creditByKey = new Map();
  const txByStu = new Map();
  const txRows = sess
    ? db.queryAll(
        `SELECT ft.*, COALESCE(fb.bill_no, ft.bill_no_snapshot, '') AS bill_no
         FROM fee_transactions ft
         LEFT JOIN fee_bills fb ON fb.id = ft.bill_id
         WHERE ft.session = ? AND COALESCE(ft.is_reversed, 0) = 0
         ORDER BY ft.id DESC`,
        [sess]
      )
    : db.queryAll(
        `SELECT ft.*, COALESCE(fb.bill_no, ft.bill_no_snapshot, '') AS bill_no
         FROM fee_transactions ft
         LEFT JOIN fee_bills fb ON fb.id = ft.bill_id
         WHERE COALESCE(ft.is_reversed, 0) = 0
         ORDER BY ft.id DESC`
      );
  for (const ft of txRows) {
    const k = `${ft.session}::${Number(ft.admission_no)}`;
    if (String(ft.payment_method || '').toLowerCase() === 'credit') {
      const ck = `${k}::${ft.month_name}`;
      creditByKey.set(ck, (creditByKey.get(ck) || 0) + clampNonNegInt(ft.amount));
    }
    if (String(ft.entry_type || 'PAYMENT') === 'PAYMENT') {
      if (!txByStu.has(k)) txByStu.set(k, []);
      txByStu.get(k).push(ft);
    }
  }
  return { stuMap, billsByStu, setsByStu, creditByKey, txByStu };
}

function computeLiveSetState(db, setRow, items = null, ctx = null) {
  ensureVoucherSetTables(db);
  const months = JSON.parse(setRow.months_json || '[]');
  const setItems = items || (setRow.is_derived_chain
    ? []
    : db.queryAll(
        'SELECT * FROM voucher_set_items WHERE set_ref = ? ORDER BY month_order ASC',
        [setRow.set_ref]
      ));
  const adm = Number(setRow.admission_no);
  const sess = String(setRow.session || '2026-2027');
  const stuKey = `${sess}::${adm}`;

  const student = ctx ? ctx.stuMap.get(adm) : db.queryOne('SELECT * FROM students WHERE admission_no = ?', [adm]);
  const billsByMonth = ctx
    ? (ctx.billsByStu.get(stuKey) || new Map())
    : (() => {
        const m = new Map();
        for (const b of db.queryAll('SELECT * FROM fee_bills WHERE admission_no = ? AND session = ?', [adm, sess])) {
          m.set(b.month_name, b);
        }
        return m;
      })();

  const issues = [];
  const missingMonths = [];

  // Check consecutive order
  for (let i = 1; i < months.length; i++) {
    const pIdx = ACADEMIC_MONTHS.indexOf(months[i - 1]);
    const cIdx = ACADEMIC_MONTHS.indexOf(months[i]);
    if (pIdx < 0 || cIdx < 0 || cIdx !== pIdx + 1) {
      issues.push(`Non-consecutive months (${months[i - 1]} → ${months[i]})`);
    }
  }

  // Check overlapping active sets for the same student/session
  const otherSets = ctx
    ? (ctx.setsByStu.get(stuKey) || []).filter((x) => x.set_ref !== setRow.set_ref)
    : db.queryAll(
        "SELECT set_ref, months_json, status FROM voucher_sets WHERE admission_no = ? AND session = ? AND set_ref != ? AND status != 'VOID'",
        [adm, sess, setRow.set_ref]
      );
  const myMonthSet = new Set(months);
  for (const os of otherSets) {
    const oMonths = JSON.parse(os.months_json || '[]');
    const overlap = oMonths.filter((m) => myMonthSet.has(m));
    if (overlap.length > 0) {
      // Only flag overlap as unsafe if any overlapped month still has unpaid balance
      const hasUnpaidOverlap = overlap.some((m) => {
        const b = billsByMonth.get(m);
        return b && clampNonNegInt(b.balance) > 0;
      });
      if (hasUnpaidOverlap) {
        issues.push(`Overlaps active set ${os.set_ref} on ${overlap.join(', ')}`);
      }
    }
  }

  // Identify earlier linked prior unpaid months before first_month
  const firstIdx = ACADEMIC_MONTHS.indexOf(months[0]);
  const prevMonthName = firstIdx > 0 ? ACADEMIC_MONTHS[firstIdx - 1] : null;
  const firstBill = billsByMonth.get(months[0]);

  const breakdown = [];
  const billRows = [];
  let prevClosing = 0;
  let prevRawCarry = 0;
  let totalOwnNet = 0;
  let totalPaidOnSetBills = 0;

  for (let i = 0; i < months.length; i++) {
    const m = months[i];
    const b = billsByMonth.get(m);
    const savedItem = setItems.find((x) => x.month_name === m);
    if (!b) {
      missingMonths.push(m);
      issues.push(`Missing fee bill for ${m}`);
      breakdown.push({
        bill_id: null,
        month_name: m,
        bill_no: savedItem?.bill_no || '',
        own_net: 0,
        opening_arrears: prevClosing,
        opening_source: i === 0 ? (prevMonthName || '—') : months[i - 1].slice(0, 3),
        paid_amount: 0,
        credit_applied: 0,
        arrears_transferred: 0,
        closing_balance: prevClosing,
        status: 'Missing',
      });
      continue;
    }

    billRows.push(b);
    const ownNet = computeOwnNet(b);
    const dbArrears = clampNonNegInt(b.arrears);
    const paid = clampNonNegInt(b.paid_amount);
    const rawTransferred = clampNonNegInt(b.arrears_transferred);
    const carryOut = clampNonNegInt(b.carry_forward_out);
    const totalAmt = clampNonNegInt(b.total_amount);
    const rawBal = clampNonNegInt(b.balance);
    const isCarriedOut =
      rawTransferred > 0 ||
      String(b.settlement_state || '').toUpperCase() === 'CARRIED_FORWARD_OUT' ||
      (i < months.length - 1 && carryOut > 0);
    const transferred = isCarriedOut ? Math.max(rawTransferred, carryOut) : rawTransferred;
    const bal = rawBal;

    // Check bill-level invariant (accepts both modern arrears_transferred and legacy carry_forward_out rows)
    const effectiveUnpaidAfterTransfer = Math.max(0, totalAmt - paid - transferred);
    if (totalAmt !== paid + rawTransferred + rawBal && totalAmt !== paid + transferred + effectiveUnpaidAfterTransfer) {
      issues.push(`Ledger invariant mismatch on ${m} bill #${b.bill_no || b.id}`);
    }

    let openingSource = i === 0
      ? (dbArrears > 0 ? (b.arrears_from_month || (prevMonthName && billsByMonth.get(prevMonthName) ? prevMonthName : 'Manual')) : '—')
      : months[i - 1].slice(0, 3);

    if (i > 0) {
      // Check chain link from previous month in set
      if (dbArrears === 0 && prevClosing > 0) {
        issues.push(`Carry-forward broken into ${m} (DB opening = 0, prior ${months[i - 1]} unpaid = ${prevClosing})`);
      } else if (dbArrears > 0 && prevClosing > 0 && dbArrears < prevClosing) {
        issues.push(`${m} opening (${dbArrears}) is less than ${months[i - 1]} unpaid balance (${prevClosing})`);
      }
      if (dbArrears > prevRawCarry) {
        openingSource = `${months[i - 1].slice(0, 3)}+Adj`;
      }
    }

    // Credit applied via payment_method='Credit'
    const creditApplied = ctx
      ? (ctx.creditByKey.get(`${stuKey}::${m}`) || 0)
      : (() => {
          const creditRow = db.queryOne(
            "SELECT COALESCE(SUM(amount), 0) as c FROM fee_transactions WHERE admission_no = ? AND month_name = ? AND session = ? AND COALESCE(is_reversed, 0) = 0 AND LOWER(COALESCE(payment_method, '')) = 'credit'",
            [adm, m, sess]
          );
          return clampNonNegInt(creditRow ? creditRow.c : 0);
        })();

    breakdown.push({
      bill_id: Number(b.id),
      month_name: m,
      bill_no: String(b.bill_no || ''),
      tuition_fee: toInt(b.tuition_fee),
      discount: toInt(b.discount),
      other_charges: toInt(b.other_charges),
      admission_fee: toInt(b.admission_fee),
      annual_exam_charges: toInt(b.annual_exam_charges),
      annual_science_charges: toInt(b.annual_science_charges),
      extra_charges: toInt(b.other_charges) + toInt(b.admission_fee) + toInt(b.annual_exam_charges) + toInt(b.annual_science_charges),
      own_net: ownNet,
      opening_arrears: dbArrears,
      opening_source: openingSource,
      paid_amount: paid,
      credit_applied: creditApplied,
      arrears_transferred: transferred,
      closing_balance: bal,
      issued_date: b.issue_date || '',
      due_date: b.due_date || '',
      status: isCarriedOut && bal === 0 ? 'Transferred' : (b.status || 'Unpaid'),
    });

    totalOwnNet += ownNet;
    totalPaidOnSetBills += paid;
    prevRawCarry = Math.max(0, dbArrears + ownNet - paid);
    prevClosing = bal;
  }

  const lastBill = billsByMonth.get(months[months.length - 1]);
  const priorOpening = firstBill ? clampNonNegInt(firstBill.arrears) : 0;
  const liveBalance = lastBill ? clampNonNegInt(lastBill.balance) : 0;
  const liveTotalBefore = lastBill ? clampNonNegInt(lastBill.total_amount) : (priorOpening + totalOwnNet);
  const singleLateFine =
    (firstBill && clampNonNegInt(firstBill.late_fee_fine)) ||
    (lastBill && clampNonNegInt(lastBill.late_fee_fine)) ||
    0;
  const liveTotalAfter = liveTotalBefore + singleLateFine;

  const isIncomplete = missingMonths.length > 0 || setRow.status === 'INCOMPLETE';
  const reliable = !isIncomplete && issues.length === 0;

  let liveStatus = 'Unpaid';
  if (isIncomplete) liveStatus = 'Incomplete';
  else if (!reliable) liveStatus = 'Discrepant';
  else if (liveBalance === 0 && liveTotalBefore > 0) liveStatus = 'Paid';
  else if (liveBalance < liveTotalBefore || totalPaidOnSetBills > 0) liveStatus = 'Partial';

  // Fetch linked receipts for this set or its bills
  const billIds = billRows.map((b) => Number(b.id));
  const billIdSet = new Set(billIds);
  let receipts = [];
  if (billIds.length > 0) {
    if (ctx) {
      receipts = (ctx.txByStu.get(stuKey) || []).filter(
        (ft) => ft.set_ref === setRow.set_ref || billIdSet.has(Number(ft.bill_id))
      );
    } else {
      const bph = billIds.map(() => '?').join(',');
      receipts = db.queryAll(
        `SELECT ft.*, COALESCE(fb.bill_no, ft.bill_no_snapshot, '') AS bill_no
         FROM fee_transactions ft
         LEFT JOIN fee_bills fb ON fb.id = ft.bill_id
         WHERE ft.admission_no = ? AND ft.session = ?
           AND COALESCE(ft.is_reversed, 0) = 0 AND COALESCE(ft.entry_type, 'PAYMENT') = 'PAYMENT'
           AND (ft.set_ref = ? OR ft.bill_id IN (${bph}))
         ORDER BY ft.id DESC`,
        [adm, sess, setRow.set_ref, ...billIds]
      );
    }
  }

  const latestSnapshot = setRow.is_derived_chain
    ? null
    : db.queryOne(
        'SELECT * FROM voucher_set_snapshots WHERE set_ref = ? ORDER BY version DESC LIMIT 1',
        [setRow.set_ref]
      );

  const syntheticSnapData = {
    set_ref: setRow.set_ref,
    batch_ref: setRow.batch_ref,
    campus_id: setRow.campus_id,
    session: sess,
    admission_no: adm,
    name: student?.name || (firstBill?.student_name || ''),
    father_name: student?.father_name || (firstBill?.father_name || ''),
    class_name: student?.class_name || (firstBill?.class_name || ''),
    section: student?.section || (firstBill?.section || 'A'),
    family_no: student?.family_no || '',
    mobile: student?.mobile || student?.home_tel || '',
    months,
    month_name: months.join(' + '),
    bill_no: breakdown.map((x) => x.bill_no).filter(Boolean).join(', '),
    issued_date: firstBill?.issue_date || '',
    due_date: firstBill?.due_date || '',
    expiry_date: lastBill?.expiry_date || '',
    arrears: priorOpening,
    arrears_from_month: breakdown[0]?.opening_source || setRow.opening_source || '',
    tuition_fee: breakdown.reduce((s, x) => s + (Number(x.tuition_fee) || 0), 0),
    discount: breakdown.reduce((s, x) => s + (Number(x.discount) || 0), 0),
    other_charges: breakdown.reduce((s, x) => s + (Number(x.other_charges) || 0), 0),
    admission_fee: breakdown.reduce((s, x) => s + (Number(x.admission_fee) || 0), 0),
    annual_exam_charges: breakdown.reduce((s, x) => s + (Number(x.annual_exam_charges) || 0), 0),
    annual_science_charges: breakdown.reduce((s, x) => s + (Number(x.annual_science_charges) || 0), 0),
    late_fee_fine: singleLateFine,
    payable_before: liveTotalBefore,
    payable_after: liveTotalAfter,
    paid_amount: Math.max(0, liveTotalBefore - liveBalance),
    balance: liveBalance,
    combined_months: breakdown,
  };

  return {
    set_ref: setRow.set_ref,
    batch_ref: setRow.batch_ref,
    is_derived_chain: Boolean(setRow.is_derived_chain),
    campus_id: setRow.campus_id,
    session: sess,
    admission_no: adm,
    student_name: student?.name || (firstBill?.student_name || ''),
    father_name: student?.father_name || (firstBill?.father_name || ''),
    class_name: student?.class_name || (firstBill?.class_name || ''),
    section: student?.section || (firstBill?.section || 'A'),
    family_no: student?.family_no || '',
    father_nic: student?.father_nic || '',
    mobile: student?.mobile || student?.home_tel || '',
    months,
    first_month: months[0],
    last_month: months[months.length - 1],
    bill_nos: breakdown.map((x) => x.bill_no).filter(Boolean),
    status: liveStatus,
    stored_status: setRow.status,
    opening_arrears: priorOpening,
    opening_source: breakdown[0]?.opening_source || setRow.opening_source || '',
    combined_net: totalOwnNet,
    late_fee_fine: singleLateFine,
    live_total_before: liveTotalBefore,
    live_total_after: liveTotalAfter,
    live_paid: Math.max(0, liveTotalBefore - liveBalance),
    live_balance: liveBalance,
    breakdown,
    reconciliation: {
      reliable,
      issues,
      blockUnsafeCollection: !reliable,
      expected_months: months,
      missing_months: missingMonths,
    },
    receipts,
    snapshot: latestSnapshot
      ? {
          version: latestSnapshot.version,
          issue_date: latestSnapshot.issue_date,
          due_date: latestSnapshot.due_date,
          expiry_date: latestSnapshot.expiry_date,
          verification_hash: latestSnapshot.verification_hash,
          created_at: latestSnapshot.created_at,
          data: JSON.parse(latestSnapshot.snapshot_json || '{}'),
        }
      : {
          version: 1,
          issue_date: firstBill?.issue_date || '',
          due_date: firstBill?.due_date || '',
          expiry_date: lastBill?.expiry_date || '',
          verification_hash: 'DERIVED',
          created_at: '',
          data: syntheticSnapData,
        },
  };
}

/**
 * Derives read-only virtual multi-month chained sets from existing fee_bills + carry_forward_transfers
 * when bills were generated via regular New Month / Bulk Advance (no explicit voucher_sets row yet).
 * STRICTLY READ-ONLY — never creates or alters DB rows.
 */
function deriveChainedSetRows(db, {
  session = '',
  campus_id = '',
  admission_no = 0,
  admission_nos = null,
  class_name = '',
  section = '',
  query = '',
} = {}) {
  const sess = String(session || '').trim();
  const where = [];
  const params = [];
  if (sess) {
    where.push('fb.session = ?');
    params.push(sess);
  }
  if (Number(admission_no) > 0) {
    where.push('fb.admission_no = ?');
    params.push(Number(admission_no));
  }
  if (Array.isArray(admission_nos) && admission_nos.length > 0) {
    where.push(`fb.admission_no IN (${admission_nos.map(() => '?').join(',')})`);
    params.push(...admission_nos.map(Number));
  }
  if (class_name && class_name !== 'All') {
    where.push("LOWER(COALESCE(s.class_name, fb.class_name, '')) = LOWER(?)");
    params.push(String(class_name).trim());
  }
  if (section && section !== 'All') {
    where.push("LOWER(COALESCE(s.section, fb.section, '')) = LOWER(?)");
    params.push(String(section).trim());
  }

  const q = String(query || '').trim();
  const qLower = q.toLowerCase();
  const strippedAdm = /^\d+$/.test(q) ? String(Number(q)) : '';
  const chainMatch = q.match(/^CHAIN-(\d+)-(\d+)-([A-Za-z]{3})-([A-Za-z]{3})$/i);
  if (chainMatch) {
    where.push('fb.admission_no = ?');
    params.push(Number(chainMatch[2]));
  } else if (q) {
    // Filter to matching students (by admission_no, name, family_no, or any bill_no in session)
    where.push(`(
      CAST(fb.admission_no AS TEXT) = ?
      OR LOWER(COALESCE(s.name, fb.student_name, '')) LIKE LOWER(?)
      OR LOWER(COALESCE(s.family_no, fb.family_no, '')) = LOWER(?)
      OR fb.admission_no IN (
        SELECT DISTINCT fb2.admission_no FROM fee_bills fb2
        WHERE (${sess ? 'fb2.session = ? AND ' : ''}LOWER(COALESCE(fb2.bill_no, '')) = LOWER(?))
      )
    )`);
    params.push(strippedAdm || q, `%${q}%`, q);
    if (sess) params.push(sess);
    params.push(q);
  }

  const sqlWhere = where.length ? `WHERE ${where.join(' AND ')}` : '';
  const rows = db.queryAll(
    `SELECT fb.*, COALESCE(s.name, fb.student_name, '') AS s_name,
            COALESCE(s.class_name, fb.class_name, '') AS s_class,
            COALESCE(s.section, fb.section, 'A') AS s_sec,
            COALESCE(s.family_no, fb.family_no, '') AS s_family
     FROM fee_bills fb
     LEFT JOIN students s ON s.admission_no = fb.admission_no
     ${sqlWhere}
     ORDER BY fb.admission_no ASC, fb.id ASC`,
    params
  );

  // Group bills by (session, admission_no)
  const byKey = new Map();
  for (const r of rows) {
    const k = `${r.session}::${r.admission_no}`;
    if (!byKey.has(k)) byKey.set(k, []);
    byKey.get(k).push(r);
  }

  const resolvedCampus = getCampusId(db, campus_id);
  const derived = [];

  for (const [, stuBills] of byKey.entries()) {
    // Sort chronologically in academic year
    const sorted = stuBills
      .filter((b) => ACADEMIC_MONTHS.includes(b.month_name))
      .sort((a, b) => ACADEMIC_MONTHS.indexOf(a.month_name) - ACADEMIC_MONTHS.indexOf(b.month_name));
    if (sorted.length < 2) continue;

    // Extract contiguous chained runs of 2+ consecutive academic months
    let run = [sorted[0]];
    const runs = [];
    for (let i = 1; i < sorted.length; i++) {
      const prev = sorted[i - 1];
      const curr = sorted[i];
      const prevIdx = ACADEMIC_MONTHS.indexOf(prev.month_name);
      const currIdx = ACADEMIC_MONTHS.indexOf(curr.month_name);
      const isConsecutive = currIdx === prevIdx + 1;
      const isLinked =
        isConsecutive &&
        (clampNonNegInt(curr.arrears) > 0 ||
          clampNonNegInt(prev.carry_forward_out) > 0 ||
          clampNonNegInt(prev.arrears_transferred) > 0 ||
          String(prev.settlement_state || '').toUpperCase() === 'CARRIED_FORWARD_OUT' ||
          clampNonNegInt(prev.balance) === 0);
      if (isLinked) {
        run.push(curr);
      } else {
        if (run.length >= 2) runs.push(run);
        run = [curr];
      }
    }
    if (run.length >= 2) runs.push(run);

    for (const rBills of runs) {
      const first = rBills[0];
      const last = rBills[rBills.length - 1];
      const months = rBills.map((x) => x.month_name);
      const sessDigits = String(first.session || '2026-2027').replace(/[^0-9]/g, '').slice(2, 6) || '2627';
      const setRef = `CHAIN-${sessDigits}-${first.admission_no}-${months[0].slice(0, 3).toUpperCase()}-${months[months.length - 1].slice(0, 3).toUpperCase()}`;

      // If caller searched by an exact CHAIN-... ref, keep only that exact match
      if (chainMatch && setRef.toLowerCase() !== qLower) continue;

      derived.push({
        set_ref: setRef,
        batch_ref: 'CHAINED-BILLS',
        is_derived_chain: true,
        campus_id: resolvedCampus,
        session: first.session,
        admission_no: Number(first.admission_no),
        months_json: JSON.stringify(months),
        first_month: months[0],
        last_month: months[months.length - 1],
        status: 'COMPLETE',
        opening_source: '',
        student_name: first.s_name,
        class_name: first.s_class,
        section: first.s_sec,
        family_no: first.s_family,
      });
    }
  }

  return derived;
}

/**
 * Resolves either a persisted voucher_sets row or a read-only derived CHAIN-... set row.
 */
function resolveSetRow(db, set_ref, session = '') {
  const ref = String(set_ref || '').trim();
  if (!ref) return null;
  const saved = db.queryOne('SELECT * FROM voucher_sets WHERE set_ref = ?', [ref]);
  if (saved) return saved;
  if (/^CHAIN-/i.test(ref)) {
    const derived = deriveChainedSetRows(db, { session, query: ref });
    return derived.find((d) => d.set_ref.toLowerCase() === ref.toLowerCase()) || null;
  }
  return null;
}

/**
 * Computes exact FIFO cash allocation preview for a set payment WITHOUT writing to DB.
 * Oldest eligible unpaid debt first (including earlier linked opening dues like May),
 * NEVER allocating to unrelated later months or unlinked earlier months.
 */
function previewSetAllocation(db, { set_ref, amount, session, campus_id } = {}) {
  ensureVoucherSetTables(db);
  const setRow = resolveSetRow(db, set_ref, session);
  if (!setRow) throw new Error(`Voucher set "${set_ref}" not found.`);
  if (session && String(setRow.session) !== String(session)) {
    throw new Error(`Session mismatch: set belongs to ${setRow.session}, not ${session}.`);
  }
  if (campus_id && String(setRow.campus_id) !== getCampusId(db, campus_id)) {
    throw new Error(`Campus mismatch: set belongs to campus "${setRow.campus_id}".`);
  }

  const state = computeLiveSetState(db, setRow);
  const payAmt = clampNonNegInt(amount);
  const adm = Number(setRow.admission_no);
  const sess = String(setRow.session);
  const lastIdx = ACADEMIC_MONTHS.indexOf(state.last_month);
  const firstIdx = ACADEMIC_MONTHS.indexOf(state.first_month);

  const lines = [];
  if (!state.reconciliation.reliable) {
    return {
      ok: false,
      blocked: true,
      reason: `Unsafe collection blocked: ${state.reconciliation.issues.join('; ')}`,
      state,
      requested_amount: payAmt,
      max_collectable: state.live_balance,
      allocations: [],
    };
  }

  let remainingCash = Math.min(payAmt, state.live_balance);
  let cumulativeSettledChain = 0;

  // Determine earliest linked opening month (ONLY walk before firstIdx if first_month actually carried opening arrears!)
  let walkStartIdx = firstIdx;
  if (state.opening_arrears > 0 && firstIdx > 0) {
    // Walk backwards only through contiguous unpaid/transferred opening months feeding into first_month
    for (let pi = firstIdx - 1; pi >= 0; pi--) {
      const pb = db.queryOne(
        'SELECT * FROM fee_bills WHERE admission_no = ? AND month_name = ? AND session = ?',
        [adm, ACADEMIC_MONTHS[pi], sess]
      );
      if (!pb) break;
      const pbRem = Math.max(0, clampNonNegInt(pb.total_amount) - clampNonNegInt(pb.paid_amount) - clampNonNegInt(pb.arrears_transferred));
      const pbCarried = clampNonNegInt(pb.carry_forward_out) > 0 || clampNonNegInt(pb.arrears_transferred) > 0;
      if (pbRem > 0 || pbCarried) {
        walkStartIdx = pi;
        if (clampNonNegInt(pb.arrears) === 0) break;
      } else {
        break;
      }
    }
  }

  // Walk oldest eligible unpaid month up through last_month (NEVER unrelated earlier or later months!)
  for (let mi = walkStartIdx; mi <= lastIdx; mi++) {
    const mName = ACADEMIC_MONTHS[mi];
    const b = db.queryOne(
      'SELECT * FROM fee_bills WHERE admission_no = ? AND month_name = ? AND session = ?',
      [adm, mName, sess]
    );
    if (!b) continue;
    const total = clampNonNegInt(b.total_amount);
    const paid = clampNonNegInt(b.paid_amount);
    const transferred = clampNonNegInt(b.arrears_transferred);
    const rem = Math.max(0, total - paid - transferred);
    const isPriorOpening = mi < firstIdx;

    if (isPriorOpening && rem <= 0) continue;

    // Determine this month's OWN remaining unpaid charge (excluding carried chain already covered)
    const ownNet = computeOwnNet(b);
    let ownUnpaid = 0;
    if (mi === lastIdx) {
      // For the final month, whatever cash wasn't absorbed by prior months applies to its own fee
      ownUnpaid = Math.min(ownNet, rem);
    } else {
      const bArrears = clampNonNegInt(b.arrears);
      const chainCovered = Math.min(bArrears, cumulativeSettledChain, rem);
      ownUnpaid = Math.max(0, rem - chainCovered);
      // Also cap at ownNet if this month's prior arrears haven't been settled yet
      const priorUnpaidBeforeThis = lines.reduce((s, l) => s + l.remaining_after, 0);
      if (bArrears > 0 && priorUnpaidBeforeThis > 0) {
        ownUnpaid = Math.max(0, rem - priorUnpaidBeforeThis - chainCovered);
      }
      cumulativeSettledChain = chainCovered;
    }

    const cashApplied = Math.min(remainingCash, ownUnpaid);
    remainingCash -= cashApplied;
    if (mi < lastIdx) cumulativeSettledChain += cashApplied;

    const remAfter = Math.max(0, ownUnpaid - cashApplied);
    if (ownUnpaid > 0 || cashApplied > 0 || !isPriorOpening) {
      lines.push({
        month_name: mName,
        bill_id: Number(b.id),
        bill_no: String(b.bill_no || ''),
        is_prior_opening: isPriorOpening,
        unpaid_before: ownUnpaid,
        cash_to_apply: cashApplied,
        remaining_after: remAfter,
        status_after: remAfter === 0 ? 'Paid' : (cashApplied > 0 ? 'Partial' : (b.status || 'Unpaid')),
      });
    }
  }

  // If there was manual opening arrears (no prior DB bill before first_month), allocate any remaining cash to manual opening
  if (remainingCash > 0) {
    const manualAlloc = remainingCash;
    remainingCash = 0;
    lines.unshift({
      month_name: state.opening_source || 'Opening Arrears',
      bill_id: null,
      bill_no: 'OPENING',
      is_prior_opening: true,
      unpaid_before: manualAlloc,
      cash_to_apply: manualAlloc,
      remaining_after: 0,
      status_after: 'Paid',
    });
  }

  const totalApplied = lines.reduce((s, l) => s + l.cash_to_apply, 0);
  return {
    ok: true,
    blocked: false,
    state,
    requested_amount: payAmt,
    max_collectable: state.live_balance,
    total_applied: totalApplied,
    overpayment: Math.max(0, payAmt - state.live_balance),
    remaining_after_payment: Math.max(0, state.live_balance - totalApplied),
    allocations: lines,
  };
}

/**
 * Explicitly confirmed, atomic, idempotent Set Fee Bill generation.
 * Creates missing monthly bills in order, persists stable per-student set_ref + items + snapshot,
 * and rolls back cleanly if any error occurs.
 */
function generateSetFeeBill(db, {
  start_month,
  end_month,
  session = '2026-2027',
  issue_date,
  due_date,
  expiry_date = '',
  carry_arrears = true,
  use_define_fee = false,
  campus_id,
  actor_id = 'Admin',
} = {}) {
  ensureVoucherSetTables(db);
  const { months, prevMonth } = resolveAcademicRange(start_month, end_month);
  const sess = String(session || '2026-2027').trim();
  const issueStr = String(issue_date || '').trim();
  const dueStr = String(due_date || '').trim();
  if (!issueStr || !dueStr) throw new Error('Issued Date and Due Date are required.');
  if (/^\d{4}-\d{2}-\d{2}$/.test(issueStr) && /^\d{4}-\d{2}-\d{2}$/.test(dueStr) && dueStr < issueStr) {
    throw new Error('Due Date cannot be earlier than Issued Date.');
  }

  const resolvedCampus = getCampusId(db, campus_id);
  const batchRef = `BATCH-${sess.replace(/[^0-9]/g, '').slice(2, 6)}-${months[0].slice(0, 3).toUpperCase()}${months[months.length - 1].slice(0, 3).toUpperCase()}-${Date.now().toString(36).toUpperCase()}`;

  return db.runBatch(() => {
    const per_month = [];
    let created_total = 0;
    let skipped_total = 0;
    let copyFrom = prevMonth || months[0];

    // 1. Generate missing monthly bills chronologically (strictly preserving existing/paid bills & manual openings)
    for (let i = 0; i < months.length; i++) {
      const mName = months[i];
      const res = feeBillQueries.makeNewMonthTerm(db, {
        month_name: mName,
        session: sess,
        issue_date: issueStr,
        due_date: dueStr,
        expiry_date: expiry_date || '',
        copy_from_month: i === 0 ? (prevMonth || '') : copyFrom,
        carry_arrears: Boolean(carry_arrears),
        use_define_fee: Boolean(use_define_fee),
      });
      per_month.push(res);
      created_total += Number(res.created) || 0;
      skipped_total += Number(res.skipped) || 0;
      copyFrom = mName;
    }

    // 2. Persist stable per-student voucher sets + items + versioned snapshots (NEVER adds an extra charge)
    const activeStudents = db.queryAll("SELECT * FROM students WHERE status = 'Active'").sort(compareAcademicRows);
    const ts = nowIso();
    let sets_created = 0;
    let sets_reused = 0;
    let incomplete_sets = 0;
    const savedSets = [];

    for (const stu of activeStudents) {
      const adm = Number(stu.admission_no);
      const setRef = makeStableSetRef(sess, adm, months);
      const existingSet = db.queryOne('SELECT * FROM voucher_sets WHERE set_ref = ?', [setRef]);

      const monthBills = months.map((m) =>
        db.queryOne('SELECT * FROM fee_bills WHERE admission_no = ? AND month_name = ? AND session = ?', [adm, m, sess])
      );
      const missing = months.filter((_, i) => !monthBills[i]);
      const firstBill = monthBills[0];
      const lastBill = monthBills[monthBills.length - 1];

      const openingArr = firstBill ? clampNonNegInt(firstBill.arrears) : 0;
      const openingSrc = firstBill && openingArr > 0
        ? (firstBill.arrears_from_month || prevMonth || 'Manual')
        : '';
      const combinedNet = monthBills.reduce((s, b) => s + (b ? computeOwnNet(b) : 0), 0);
      const singleFine = (firstBill && clampNonNegInt(firstBill.late_fee_fine)) || (lastBill && clampNonNegInt(lastBill.late_fee_fine)) || 0;
      const finalDueBefore = lastBill ? clampNonNegInt(lastBill.total_amount) : (openingArr + combinedNet);
      const finalDueAfter = finalDueBefore + singleFine;
      const liveBal = lastBill ? clampNonNegInt(lastBill.balance) : finalDueBefore;

      let status = 'COMPLETE';
      let discrepancyNotes = '';
      if (missing.length > 0) {
        status = 'INCOMPLETE';
        discrepancyNotes = `Missing bill(s): ${missing.join(', ')}`;
        incomplete_sets++;
      } else if (!carry_arrears && openingArr + combinedNet !== finalDueBefore) {
        status = 'DISCREPANT';
        discrepancyNotes = 'Carry-forward disabled; chain does not roll into final month.';
      } else if (liveBal === 0 && finalDueBefore > 0) {
        status = 'PAID';
      } else if (liveBal < finalDueBefore) {
        status = 'PARTIAL';
      }

      let setId;
      if (existingSet) {
        setId = existingSet.id;
        sets_reused++;
        db.getDb().run(
          `UPDATE voucher_sets
           SET status=?, discrepancy_notes=?, opening_arrears=?, opening_source=?, combined_net=?,
               late_fee_fine=?, final_due_before=?, final_due_after=?, updated_at=?
           WHERE id=?`,
          [status, discrepancyNotes, openingArr, openingSrc, combinedNet, singleFine, finalDueBefore, finalDueAfter, ts, setId]
        );
      } else {
        sets_created++;
        db.getDb().run(
          `INSERT INTO voucher_sets (
            set_ref, batch_ref, campus_id, session, admission_no, months_json, first_month, last_month,
            status, discrepancy_notes, opening_arrears, opening_source, combined_net, late_fee_fine,
            final_due_before, final_due_after, created_at, updated_at, actor_id
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
          [
            setRef, batchRef, resolvedCampus, sess, adm, JSON.stringify(months), months[0], months[months.length - 1],
            status, discrepancyNotes, openingArr, openingSrc, combinedNet, singleFine,
            finalDueBefore, finalDueAfter, ts, ts, actor_id,
          ]
        );
        const inserted = db.queryOne('SELECT id FROM voucher_sets WHERE set_ref = ?', [setRef]);
        setId = inserted.id;
      }

      // Sync set items idempotently
      const snapBreakdown = [];
      for (let i = 0; i < months.length; i++) {
        const m = months[i];
        const b = monthBills[i];
        const bId = b ? Number(b.id) : null;
        const bNo = b ? String(b.bill_no || '') : '';
        const mOpen = b ? clampNonNegInt(b.arrears) : 0;
        const mSrc = i === 0 ? (openingSrc || '—') : months[i - 1].slice(0, 3);
        const mNet = b ? computeOwnNet(b) : 0;
        const mPaid = b ? clampNonNegInt(b.paid_amount) : 0;
        const mClose = b ? clampNonNegInt(b.balance) : 0;

        db.getDb().run(
          `INSERT INTO voucher_set_items (
            set_id, set_ref, month_name, month_order, bill_id, bill_no,
            opening_arrears, opening_source, own_net, paid_at_issue, closing_at_issue
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
          ON CONFLICT(set_ref, month_name) DO UPDATE SET
            bill_id = excluded.bill_id,
            bill_no = excluded.bill_no,
            opening_arrears = excluded.opening_arrears,
            opening_source = excluded.opening_source,
            own_net = excluded.own_net,
            paid_at_issue = excluded.paid_at_issue,
            closing_at_issue = excluded.closing_at_issue`,
          [setId, setRef, m, i, bId, bNo, mOpen, mSrc, mNet, mPaid, mClose]
        );

        snapBreakdown.push({
          bill_id: bId,
          month_name: m,
          bill_no: bNo,
          tuition_fee: b ? toInt(b.tuition_fee) : 0,
          discount: b ? toInt(b.discount) : 0,
          other_charges: b ? toInt(b.other_charges) : 0,
          admission_fee: b ? toInt(b.admission_fee) : 0,
          annual_exam_charges: b ? toInt(b.annual_exam_charges) : 0,
          annual_science_charges: b ? toInt(b.annual_science_charges) : 0,
          extra_charges: b ? (toInt(b.other_charges) + toInt(b.admission_fee) + toInt(b.annual_exam_charges) + toInt(b.annual_science_charges)) : 0,
          own_net: mNet,
          opening_arrears: mOpen,
          opening_source: mSrc,
          paid_amount: mPaid,
          arrears_transferred: b ? clampNonNegInt(b.arrears_transferred) : 0,
          closing_balance: mClose,
        });
      }

      // Create immutable snapshot only if none exists or financial contents changed
      const snapshotPayload = {
        set_ref: setRef,
        batch_ref: existingSet ? existingSet.batch_ref : batchRef,
        campus_id: resolvedCampus,
        session: sess,
        admission_no: adm,
        name: stu.name || '',
        father_name: stu.father_name || '',
        class_name: stu.class_name || '',
        section: stu.section || 'A',
        family_no: stu.family_no || '',
        mobile: stu.mobile || stu.home_tel || '',
        months,
        month_name: months.join(' + '),
        bill_no: snapBreakdown.map((x) => x.bill_no).filter(Boolean).join(', '),
        issued_date: firstBill?.issue_date || issueStr,
        due_date: firstBill?.due_date || dueStr,
        expiry_date: lastBill?.expiry_date || expiry_date || '',
        arrears: openingArr,
        arrears_from_month: openingSrc,
        tuition_fee: snapBreakdown.reduce((s, x) => s + x.tuition_fee, 0),
        discount: snapBreakdown.reduce((s, x) => s + x.discount, 0),
        other_charges: snapBreakdown.reduce((s, x) => s + x.other_charges, 0),
        admission_fee: snapBreakdown.reduce((s, x) => s + x.admission_fee, 0),
        annual_exam_charges: snapBreakdown.reduce((s, x) => s + x.annual_exam_charges, 0),
        annual_science_charges: snapBreakdown.reduce((s, x) => s + x.annual_science_charges, 0),
        late_fee_fine: singleFine,
        payable_before: finalDueBefore,
        payable_after: finalDueAfter,
        paid_amount: Math.max(0, finalDueBefore - liveBal),
        balance: liveBal,
        combined_months: snapBreakdown,
      };
      const snapStr = JSON.stringify(snapshotPayload);
      const hash = crypto.createHash('sha256').update(snapStr).digest('hex').slice(0, 16).toUpperCase();
      const prevSnap = db.queryOne('SELECT version, verification_hash FROM voucher_set_snapshots WHERE set_ref = ? ORDER BY version DESC LIMIT 1', [setRef]);
      if (!prevSnap || prevSnap.verification_hash !== hash) {
        const nextVer = prevSnap ? Number(prevSnap.version) + 1 : 1;
        db.getDb().run(
          `INSERT INTO voucher_set_snapshots (
            set_ref, version, issue_date, due_date, expiry_date, layout_meta_json, snapshot_json, verification_hash, created_at, actor_id
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
          [setRef, nextVer, snapshotPayload.issued_date, snapshotPayload.due_date, snapshotPayload.expiry_date, '{}', snapStr, hash, ts, actor_id]
        );
      }

      savedSets.push({
        set_ref: setRef,
        batch_ref: existingSet ? existingSet.batch_ref : batchRef,
        admission_no: adm,
        status,
        final_due_before: finalDueBefore,
        live_balance: liveBal,
      });
    }

    ledger.writeAuditLog(db, {
      entity_type: 'voucher_set_batch',
      entity_id: batchRef,
      action: 'SET_FEE_BILL_GENERATED',
      actor_id,
      reason: `Generated ${months.join(' + ')} (${sess})`,
      after_snapshot: { months, created_total, skipped_total, sets_created, sets_reused, incomplete_sets },
    });

    return {
      ok: true,
      batch_ref: batchRef,
      campus_id: resolvedCampus,
      session: sess,
      months,
      generated_months: months,
      first_month: months[0],
      final_month: months[months.length - 1],
      created_total,
      skipped_total,
      sets_created,
      sets_reused,
      incomplete_sets,
      per_month,
      sets: savedSets,
    };
  });
}

/**
 * Search saved voucher sets by set_ref/barcode, original Bill No., admission_no, family_no/CNIC,
 * class/section, or batch_ref. Sorted deterministically in academic rank order.
 */
function findVoucherSets(db, {
  query = '',
  session = '',
  campus_id = '',
  class_name = '',
  section = '',
  batch_ref = '',
  admission_no = 0,
  family_no = '',
  father_nic = '',
} = {}) {
  ensureVoucherSetTables(db);
  const where = ["vs.status != 'VOID'"];
  const params = [];

  if (session) {
    where.push('vs.session = ?');
    params.push(String(session).trim());
  }
  if (campus_id) {
    where.push('vs.campus_id = ?');
    params.push(getCampusId(db, campus_id));
  }
  if (batch_ref) {
    where.push('vs.batch_ref = ?');
    params.push(String(batch_ref).trim());
  }
  if (Number(admission_no) > 0) {
    where.push('vs.admission_no = ?');
    params.push(Number(admission_no));
  }
  if (class_name && class_name !== 'All') {
    where.push('LOWER(COALESCE(s.class_name, \'\')) = LOWER(?)');
    params.push(String(class_name).trim());
  }
  if (section && section !== 'All') {
    where.push('LOWER(COALESCE(s.section, \'\')) = LOWER(?)');
    params.push(String(section).trim());
  }

  let explicitFamilyAdms = null;
  // Explicit sibling lookup when family_no or father_nic is passed
  if (family_no || father_nic) {
    const { siblings } = feeBillQueries.resolveFamilySiblings(db, { family_no, father_nic });
    if (siblings.length === 0) return [];
    explicitFamilyAdms = siblings.map((x) => Number(x.admission_no));
    where.push(`vs.admission_no IN (${explicitFamilyAdms.map(() => '?').join(',')})`);
    params.push(...explicitFamilyAdms);
  }

  const q = String(query || '').trim();
  if (q) {
    const isNumericOnly = /^\d+$/.test(q);
    if (isNumericOnly) {
      const strippedAdm = String(Number(q)); // handles 0000000003 barcode scan!
      where.push(`(
        CAST(vs.admission_no AS TEXT) = ?
        OR LOWER(COALESCE(s.family_no, '')) = LOWER(?)
        OR EXISTS (SELECT 1 FROM voucher_set_items vi WHERE vi.set_ref = vs.set_ref AND LOWER(vi.bill_no) = LOWER(?))
      )`);
      params.push(strippedAdm, q, q);
    } else {
      where.push(`(
        LOWER(vs.set_ref) LIKE LOWER(?)
        OR LOWER(vs.batch_ref) LIKE LOWER(?)
        OR LOWER(COALESCE(s.name, '')) LIKE LOWER(?)
        OR LOWER(COALESCE(s.family_no, '')) = LOWER(?)
        OR EXISTS (SELECT 1 FROM voucher_set_items vi WHERE vi.set_ref = vs.set_ref AND LOWER(vi.bill_no) = LOWER(?))
      )`);
      params.push(`%${q}%`, `%${q}%`, `%${q}%`, q, q);
    }
  }

  const rows = db.queryAll(
    `SELECT vs.*, s.name AS student_name, s.class_name, s.section, s.family_no
     FROM voucher_sets vs
     LEFT JOIN students s ON s.admission_no = vs.admission_no
     WHERE ${where.join(' AND ')}
     ORDER BY vs.id DESC
     LIMIT 500`,
    params
  );

  const useBatchCtx = rows.length > 5 || (!query && !admission_no && !family_no && !father_nic);
  const batchCtx = useBatchCtx ? buildBatchLookupCtx(db, session) : null;
  const hydrated = rows.map((r) => computeLiveSetState(db, r, null, batchCtx));

  // Also include read-only derived chained multi-month sets for existing consecutive bills
  // ONLY for students/months not already covered by an explicit persisted voucher_sets row.
  if (!batch_ref || String(batch_ref).trim().toUpperCase() === 'CHAINED-BILLS') {
    const savedMonthsByStudent = new Map();
    for (const h of hydrated) {
      const sk = `${h.session}::${h.admission_no}`;
      if (!savedMonthsByStudent.has(sk)) savedMonthsByStudent.set(sk, new Set());
      for (const m of (h.months || [])) savedMonthsByStudent.get(sk).add(m);
    }
    const derivedRows = deriveChainedSetRows(db, {
      session,
      campus_id,
      admission_no,
      admission_nos: explicitFamilyAdms,
      class_name,
      section,
      query,
    });
    const ctxForDerived = batchCtx || (derivedRows.length > 5 ? buildBatchLookupCtx(db, session) : null);
    for (const dr of derivedRows) {
      const sk = `${dr.session}::${dr.admission_no}`;
      const existingMonths = savedMonthsByStudent.get(sk);
      const drMonths = JSON.parse(dr.months_json || '[]');
      if (existingMonths && drMonths.some((m) => existingMonths.has(m))) continue;
      hydrated.push(computeLiveSetState(db, dr, null, ctxForDerived));
    }
  }

  hydrated.sort((a, b) => compareAcademicRows(
    { class_name: a.class_name, section: a.section, admission_no: a.admission_no, month_name: a.first_month },
    { class_name: b.class_name, section: b.section, admission_no: b.admission_no, month_name: b.first_month }
  ));
  return hydrated.slice(0, 500);
}

function getVoucherSetDetail(db, { set_ref, session, campus_id } = {}) {
  ensureVoucherSetTables(db);
  const row = resolveSetRow(db, set_ref, session);
  if (!row) return null;
  if (session && String(row.session) !== String(session)) {
    throw new Error(`Session mismatch: set belongs to ${row.session}, not ${session}.`);
  }
  if (campus_id && String(row.campus_id) !== getCampusId(db, campus_id)) {
    throw new Error(`Campus mismatch: set belongs to campus "${row.campus_id}".`);
  }
  return computeLiveSetState(db, row);
}

/**
 * Atomic, idempotent Combined / Summer Voucher Set payment.
 * Revalidates live balance & reconciliation inside ONE transaction, reuses collectFeePaymentCore
 * & settleCarryForwardsFifo, records ONE receipt with exact cash-matching allocation lines.
 */
function collectSetPayment(db, {
  set_ref,
  amount,
  pay_date,
  payment_method = 'Cash',
  bank_name = '',
  cheque_no = '',
  note = '',
  received_by = 'Admin',
  idempotency_key = '',
  allow_credit_overpay = false,
  session = '',
  campus_id = '',
} = {}) {
  ensureVoucherSetTables(db);
  return db.runBatch(() => {
    const payAmt = clampNonNegInt(amount);
    if (payAmt <= 0) throw new Error('Payment amount must be greater than 0.');

    const idemKey = String(idempotency_key || '').trim();
    if (idemKey) {
      const existingTx = db.queryOne('SELECT * FROM fee_transactions WHERE idempotency_key = ?', [idemKey]);
      if (existingTx) {
        const allocs = db.queryAll(
          "SELECT * FROM settlement_allocations WHERE invoice_id = ? AND allocation_type = 'SET_CASH_ALLOCATION' ORDER BY id ASC",
          [existingTx.invoice_id]
        );
        return {
          ok: true,
          idempotent_replay: true,
          set_ref: existingTx.set_ref || set_ref,
          receipt: existingTx,
          allocations: allocs,
        };
      }
    }

    const preview = previewSetAllocation(db, { set_ref, amount: payAmt, session, campus_id });
    if (preview.blocked) {
      throw new Error(preview.reason || 'Unsafe combined collection blocked.');
    }
    const state = preview.state;
    if (state.live_balance <= 0) {
      throw new Error(`Voucher set ${state.set_ref} is already fully paid.`);
    }
    if (!allow_credit_overpay && payAmt > state.live_balance) {
      throw new Error(`Payment Rs. ${payAmt.toLocaleString()} exceeds live set balance Rs. ${state.live_balance.toLocaleString()}.`);
    }

    const lastBill = db.queryOne(
      'SELECT * FROM fee_bills WHERE admission_no = ? AND month_name = ? AND session = ?',
      [state.admission_no, state.last_month, state.session]
    );
    if (!lastBill) throw new Error(`Final month bill (${state.last_month}) missing for set ${state.set_ref}.`);

    const coveredMonths = preview.allocations.filter((a) => a.cash_to_apply > 0).map((a) => a.month_name);
    const fullNote = note
      ? `${note} [Set ${state.set_ref}: ${coveredMonths.join(', ')}]`
      : `Combined Set ${state.set_ref} (${state.months.join(' + ')}) — Applied: ${coveredMonths.join(', ')}`;

    const res = feeBillQueries.collectFeePaymentCore(db, {
      admission_no: state.admission_no,
      month_name: state.last_month,
      session: state.session,
      bill_id: Number(lastBill.id),
      amount: payAmt,
      payment_method,
      pay_date: pay_date || new Date().toISOString().slice(0, 10),
      bank_name,
      cheque_no,
      note: fullNote,
      received_by,
      idempotency_key: idemKey || undefined,
      strict_no_overpay: !allow_credit_overpay,
      student_name: state.student_name,
      father_name: state.father_name,
      class_name: state.class_name,
      section: state.section,
      mobile: state.mobile,
    });

    const ts = nowIso();
    // Stamp set_ref & original bill_no snapshot on the created receipt row
    db.getDb().run(
      'UPDATE fee_transactions SET set_ref = ?, bill_no_snapshot = ? WHERE id = ?',
      [state.set_ref, state.bill_nos.join(', '), res.id]
    );

    // Record exact cash-matching linked allocation lines (sum of cash_applied === applied cash!)
    const cashLines = [];
    for (const a of preview.allocations) {
      if (a.cash_to_apply <= 0) continue;
      db.getDb().run(
        `INSERT INTO settlement_allocations (
          idempotency_key, receipt_tx_id, invoice_id, admission_no, target_bill_id, target_month,
          transfer_id, allocation_type, amount, cash_applied, target_bill_no, created_at
        ) VALUES (?, ?, ?, ?, ?, ?, NULL, 'SET_CASH_ALLOCATION', ?, ?, ?, ?)`,
        [
          `setalloc:${res.invoice_id}:${a.month_name}`,
          res.id,
          res.invoice_id,
          state.admission_no,
          a.bill_id,
          a.month_name,
          a.cash_to_apply,
          a.cash_to_apply,
          a.bill_no,
          ts,
        ]
      );
      cashLines.push(a);
    }

    // Update voucher_sets status (only if persisted in voucher_sets; derived CHAIN-... refs are read-only)
    const updatedState = getVoucherSetDetail(db, { set_ref: state.set_ref, session: state.session });
    if (!state.is_derived_chain) {
      const nextStored = updatedState.live_balance === 0 ? 'PAID' : (updatedState.live_paid > 0 ? 'PARTIAL' : 'COMPLETE');
      db.getDb().run('UPDATE voucher_sets SET status = ?, updated_at = ? WHERE set_ref = ?', [nextStored, ts, state.set_ref]);
    }

    ledger.writeAuditLog(db, {
      entity_type: 'voucher_set',
      entity_id: state.set_ref,
      action: 'SET_PAYMENT_COLLECTED',
      actor_id: received_by,
      reason: `Receipt ${res.invoice_id} collected Rs. ${payAmt}`,
      after_snapshot: { invoice_id: res.invoice_id, amount: payAmt, cash_lines: cashLines, remaining_balance: updatedState.live_balance },
    });

    return {
      ok: true,
      idempotent_replay: false,
      set_ref: state.set_ref,
      receipt: {
        ...res,
        set_ref: state.set_ref,
        bill_no: state.bill_nos.join(', '),
        covered_months: coveredMonths,
        remaining_balance: updatedState.live_balance,
      },
      allocations: cashLines,
      updated_set: updatedState,
    };
  });
}

/**
 * Atomic Family Combined Set Payment (explicit sibling links ONLY — never merges by name or phone).
 * Preserves proportional/manual split, ignores paid/unselected/unlinked siblings,
 * applies oldest-first FIFO within each selected child.
 */
function collectFamilySetPayment(db, {
  family_no = '',
  father_nic = '',
  admission_no = 0,
  months = [],
  session = '2026-2027',
  amount,
  pay_date,
  payment_method = 'Cash',
  bank_name = '',
  cheque_no = '',
  note = '',
  received_by = 'Admin',
  idempotency_key = '',
  allocations = [],
  campus_id = '',
} = {}) {
  ensureVoucherSetTables(db);
  feeBillQueries.ensureFamilyReceiptTable(db);
  return db.runBatch(() => {
    const payAmt = clampNonNegInt(amount);
    if (payAmt <= 0) throw new Error('Payment amount must be greater than 0.');
    const sess = String(session || '2026-2027').trim();

    const idemKey = String(idempotency_key || '').trim();
    if (idemKey) {
      const existing = db.queryOne('SELECT * FROM family_receipts WHERE idempotency_key = ?', [idemKey]);
      if (existing) {
        return {
          ok: true,
          idempotent: true,
          receipt: { ...existing, breakdown: JSON.parse(existing.breakdown_json || '[]') },
        };
      }
    }

    // Explicit sibling lookup ONLY (family_no or father_nic; NEVER similar name or phone)
    const { resolvedFamilyNo, siblings } = feeBillQueries.resolveFamilySiblings(db, { family_no, father_nic, admission_no });
    if (siblings.length === 0) {
      throw new Error('No explicitly linked active siblings found for this Family No. / CNIC.');
    }

    const childStates = [];
    for (const s of siblings) {
      const adm = Number(s.admission_no);
      const setRef = Array.isArray(months) && months.length >= 2 ? makeStableSetRef(sess, adm, months) : '';
      let setRow = setRef ? db.queryOne('SELECT * FROM voucher_sets WHERE set_ref = ?', [setRef]) : null;
      if (!setRow) {
        setRow = db.queryOne(
          "SELECT * FROM voucher_sets WHERE admission_no = ? AND session = ? AND status NOT IN ('VOID', 'INCOMPLETE') ORDER BY id DESC LIMIT 1",
          [adm, sess]
        );
      }
      if (!setRow) {
        const derived = deriveChainedSetRows(db, { session: sess, campus_id, admission_no: adm });
        if (derived.length > 0) setRow = derived[derived.length - 1];
      }
      if (!setRow) continue;
      const st = computeLiveSetState(db, setRow);
      childStates.push(st);
    }

    if (childStates.length === 0) {
      throw new Error('No saved or chained multi-month voucher sets found for the linked siblings in this session.');
    }

    const byAdm = new Map(childStates.map((c) => [c.admission_no, c]));
    let plannedAllocs = [];
    if (Array.isArray(allocations) && allocations.length > 0) {
      plannedAllocs = allocations.map((a) => ({
        admission_no: Number(a.admission_no),
        amount: clampNonNegInt(a.amount),
      }));
    } else {
      // Proportional split across unpaid reliable siblings
      const eligible = childStates
        .filter((c) => c.reconciliation.reliable && c.live_balance > 0)
        .map((c) => ({ admission_no: c.admission_no, due_amount: c.live_balance }));
      plannedAllocs = feeBillQueries.computeProportionalAllocation(eligible, payAmt);
    }

    let sumAlloc = 0;
    for (const a of plannedAllocs) {
      if (a.amount <= 0) continue;
      const child = byAdm.get(a.admission_no);
      if (!child) throw new Error(`Student #${a.admission_no} is not an explicitly linked sibling in this family.`);
      if (!child.reconciliation.reliable) {
        throw new Error(`Set ${child.set_ref} for ${child.student_name} has discrepancies and cannot be collected safely.`);
      }
      if (a.amount > child.live_balance) {
        throw new Error(`Allocation Rs. ${a.amount} for ${child.student_name} exceeds live due Rs. ${child.live_balance}.`);
      }
      sumAlloc += a.amount;
    }
    if (sumAlloc !== payAmt) {
      throw new Error(`Allocated sum (Rs. ${sumAlloc}) must equal payment amount (Rs. ${payAmt}).`);
    }

    const maxIdRow = db.queryOne('SELECT COALESCE(MAX(id), 0) as m FROM family_receipts');
    const receiptNo = `FAM-SET-${1001 + (maxIdRow ? Number(maxIdRow.m) : 0)}`;
    const allocMap = new Map(plannedAllocs.map((a) => [a.admission_no, a.amount]));
    const totalDueBefore = childStates.reduce((s, c) => s + c.live_balance, 0);
    const breakdown = [];
    const childReceipts = [];

    for (const c of childStates) {
      const paidNow = allocMap.get(c.admission_no) || 0;
      let childRes = null;
      if (paidNow > 0) {
        childRes = collectSetPayment(db, {
          set_ref: c.set_ref,
          amount: paidNow,
          pay_date: pay_date || new Date().toISOString().slice(0, 10),
          payment_method,
          bank_name,
          cheque_no,
          note: note ? `${note} (${receiptNo})` : `Family Set Payment ${receiptNo}`,
          received_by,
          idempotency_key: idemKey ? `${idemKey}:set:${c.admission_no}` : undefined,
          session: sess,
          campus_id,
        });
        childReceipts.push(childRes.receipt);
      }
      const remAfter = Math.max(0, c.live_balance - paidNow);
      breakdown.push({
        admission_no: c.admission_no,
        set_ref: c.set_ref,
        name: c.student_name,
        class_name: c.class_name,
        section: c.section,
        bill_no: c.bill_nos.join(', '),
        months: c.months,
        due_before: c.live_balance,
        paid_now: paidNow,
        remaining_after: remAfter,
        status_after: remAfter === 0 ? 'Paid' : (c.live_paid + paidNow > 0 ? 'Partial' : 'Unpaid'),
        allocations: childRes ? childRes.allocations : [],
      });
    }

    const remainingBalance = Math.max(0, totalDueBefore - payAmt);
    const labelMonth = childStates[0].months.join(' + ');
    db.getDb().run(
      `INSERT INTO family_receipts (
        receipt_no, family_no, father_name, father_nic, month_name, session,
        total_due_before, amount_received, remaining_balance,
        pay_date, payment_method, received_by, note, breakdown_json, idempotency_key
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        receiptNo,
        resolvedFamilyNo,
        siblings[0]?.father_name || '',
        siblings[0]?.father_nic || '',
        labelMonth,
        sess,
        totalDueBefore,
        payAmt,
        remainingBalance,
        pay_date || new Date().toISOString().slice(0, 10),
        payment_method,
        received_by,
        note || `Family Set Payment ${receiptNo}`,
        JSON.stringify(breakdown),
        idemKey || null,
      ]
    );

    return {
      ok: true,
      idempotent: false,
      receipt: {
        receipt_no: receiptNo,
        family_no: resolvedFamilyNo,
        father_name: siblings[0]?.father_name || '',
        month_name: labelMonth,
        session: sess,
        total_due_before: totalDueBefore,
        amount_received: payAmt,
        remaining_balance: remainingBalance,
        pay_date: pay_date || new Date().toISOString().slice(0, 10),
        payment_method,
        received_by,
        breakdown,
        child_receipts: childReceipts,
      },
    };
  });
}

function getStudentVoucherSets(db, { admission_no, session = '' } = {}) {
  return findVoucherSets(db, { admission_no: Number(admission_no), session });
}

module.exports = {
  ensureVoucherSetTables,
  createSchemaBackup,
  rollbackSchemaFromBackup,
  resolveAcademicRange,
  makeStableSetRef,
  previewSetFeeBill,
  generateSetFeeBill,
  computeLiveSetState,
  findVoucherSets,
  getVoucherSetDetail,
  previewSetAllocation,
  collectSetPayment,
  collectFamilySetPayment,
  getStudentVoucherSets,
};

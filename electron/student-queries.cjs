const fs = require('fs');
const path = require('path');
const ledger = require('./ledger-service.cjs');

const BIO_COLS = [
  'admission_no', 'sr_no', 'name', 'father_name', 'mother_name', 'class_name', 'section',
  'adm_class', 'gender', 'dob', 'adm_date', 'b_form_nic', 'mobile', 'home_tel', 'mother_mobile',
  'address', 'occupation', 'religion', 'caste', 'medium', 'group_name', 'family_no', 'session',
  'status', 'monthly_fee', 'notes', 'discount_subsidy', 'net_tuition_fee', 'admission_fee',
  'annual_charges', 'lab_charges', 'late_fee_fine', 'fee_type', 'reg_no', 'form_no', 'age',
  'place_of_birth', 'blood_group', 'email', 'whatsapp_no', 'hostel_stay', 'handicap',
  'medical_problem', 'reference_by', 'sponsor_by', 'father_income', 'father_office_tel',
  'father_res_tel', 'father_email', 'father_employer', 'father_nic', 'mother_nic', 'mother_income',
  'mother_occ', 'mother_office_tel', 'mother_res_tel', 'mother_email', 'mother_employer',
  'guardian_name', 'guardian_nic', 'guardian_cell', 'guardian_income', 'guardian_occ',
  'guardian_office_tel', 'guardian_res_tel', 'guardian_email', 'guardian_employer',
  'emergency_name', 'emergency_mobile', 'prev_institutions_json', 'siblings_json', 'required_docs'
];

function ensureStudentNicColumns(db) {
  const cols = new Set(db.queryAll('PRAGMA table_info(students)').map((r) => r.name));
  if (!cols.has('father_nic')) {
    db.getDb().run("ALTER TABLE students ADD COLUMN father_nic TEXT DEFAULT ''");
  }
  try {
    db.getDb().run(
      "UPDATE students SET father_nic = b_form_nic WHERE (father_nic IS NULL OR TRIM(father_nic) = '') AND COALESCE(TRIM(b_form_nic), '') <> ''"
    );
  } catch {}
}

function getStudentMeta(db) {
  ensureStudentNicColumns(db);
  const totalStudents = db.queryOne("SELECT COUNT(*) as c FROM students WHERE status = 'Active'")?.c || 0;
  const lastAdmNo = db.queryOne("SELECT COALESCE(MAX(admission_no), 0) as m FROM students")?.m || 0;
  return { totalStudents, lastAdmNo };
}

function findStudentByField(db, { field, value }) {
  const v = String(value || '').trim();
  if (!v) return [];
  const q = `%${v}%`;
  switch (field) {
    case 'Admission No.':
      return db.queryAll("SELECT * FROM students WHERE admission_no = ? ORDER BY admission_no ASC", [Number(v) || 0]);
    case 'Family No.':
      return db.queryAll("SELECT * FROM students WHERE LOWER(COALESCE(family_no,'')) = LOWER(?) OR COALESCE(family_no,'') LIKE ? ORDER BY admission_no ASC", [v, q]);
    case 'Father CNIC': {
      const norm = `%${v.replace(/[\s-]/g, '')}%`;
      return db.queryAll(
        "SELECT * FROM students WHERE REPLACE(REPLACE(COALESCE(father_nic,''),'-',''),' ','') LIKE ? ORDER BY admission_no ASC",
        [norm]
      );
    }
    case 'Class':
      return db.queryAll("SELECT * FROM students WHERE class_name LIKE ? ORDER BY admission_no ASC", [q]);
    case "Father's Name":
      return db.queryAll("SELECT * FROM students WHERE father_name LIKE ? ORDER BY admission_no ASC", [q]);
    case 'Mobile No.':
      return db.queryAll("SELECT * FROM students WHERE mobile LIKE ? OR home_tel LIKE ? OR whatsapp_no LIKE ? ORDER BY admission_no ASC", [q, q, q]);
    case 'NIC No.': {
      const norm = `%${v.replace(/[\s-]/g, '')}%`;
      return db.queryAll(
        "SELECT * FROM students WHERE REPLACE(REPLACE(COALESCE(b_form_nic,''),'-',''),' ','') LIKE ? OR REPLACE(REPLACE(COALESCE(father_nic,''),'-',''),' ','') LIKE ? OR REPLACE(REPLACE(COALESCE(mother_nic,''),'-',''),' ','') LIKE ? OR REPLACE(REPLACE(COALESCE(guardian_nic,''),'-',''),' ','') LIKE ? ORDER BY admission_no ASC",
        [norm, norm, norm, norm]
      );
    }
    case "Student's Name":
    default:
      return db.queryAll("SELECT * FROM students WHERE name LIKE ? ORDER BY admission_no ASC", [q]);
  }
}

function extractValues(s, cols) {
  return cols.map((c) => {
    if (['admission_no', 'sr_no', 'monthly_fee', 'discount_subsidy', 'net_tuition_fee', 'admission_fee', 'annual_charges', 'lab_charges', 'late_fee_fine'].includes(c)) {
      return Number(s[c]) || 0;
    }
    return s[c] !== undefined && s[c] !== null ? String(s[c]) : '';
  });
}

const MONTH_NAMES = [
  'January', 'February', 'March', 'April', 'May', 'June',
  'July', 'August', 'September', 'October', 'November', 'December',
];

function resolveAdmissionMonthName(admDateStr) {
  const raw = String(admDateStr || '').trim();
  let m = raw.match(/^(\d{4})-(\d{1,2})/);
  if (m) {
    const idx = Math.max(0, Math.min(11, Number(m[2]) - 1));
    return MONTH_NAMES[idx];
  }
  m = raw.match(/^(\d{1,2})[\/\-](\d{1,2})[\/\-](\d{4})/);
  if (m) {
    const idx = Math.max(0, Math.min(11, Number(m[2]) - 1));
    return MONTH_NAMES[idx];
  }
  return MONTH_NAMES[new Date().getMonth()];
}

function formatDmy(d) {
  const pad = (n) => String(n).padStart(2, '0');
  return `${pad(d.getDate())}/${pad(d.getMonth() + 1)}/${d.getFullYear()}`;
}

function syncInitialStudentFeeBill(db, s, isCreate) {
  try {
    const admNo = Number(s.admission_no);
    if (!admNo) return;
    const sess = String(s.session || '2026-2027').trim() || '2026-2027';
    const monthName = resolveAdmissionMonthName(s.adm_date);
    let defRow = null;
    try {
      const dfRows = db.queryAll('SELECT * FROM define_fee');
      const normCls = String(s.class_name || '').toLowerCase().trim();
      defRow = dfRows.find((r) => String(r.class_name || '').toLowerCase().trim() === normCls) || null;
    } catch {}
    const tuition = Number(s.monthly_fee) > 0 ? Number(s.monthly_fee) : (defRow ? Number(defRow.tuition_fee) || 0 : 0);
    const disc = s.discount_subsidy ? -Math.abs(Number(s.discount_subsidy)) : 0;
    const admFee = Number(s.admission_fee) || 0;
    const examCharges = Number(s.annual_charges) || 0;
    const scienceCharges = Number(s.lab_charges) || 0;
    const lateFine = Number(s.late_fee_fine) || (defRow ? Number(defRow.late_fee_fine) || 0 : 0);
    const totalAmt = Math.max(0, tuition + disc + admFee + examCharges + scienceCharges);
    const payableAfter = Math.max(0, totalAmt + lateFine);

    const existing = db.queryOne(
      'SELECT * FROM fee_bills WHERE admission_no = ? AND month_name = ? AND session = ?',
      [admNo, monthName, sess]
    );

    if (!existing && isCreate) {
      const now = new Date();
      const issueStr = formatDmy(now);
      const dueDt = new Date(now.getTime() + 10 * 86400000);
      const dueStr = formatDmy(dueDt);
      const expDt = new Date(now.getTime() + 24 * 86400000);
      const pad = (n) => String(n).padStart(2, '0');
      const expiryStr = `${pad(expDt.getDate())}-${pad(expDt.getMonth() + 1)}-${expDt.getFullYear()}`;
      const maxBillRow = db.queryOne(
        "SELECT COALESCE(MAX(CAST(bill_no AS INTEGER)), 0) as m FROM fee_bills WHERE bill_no IS NOT NULL AND TRIM(bill_no) != '' AND bill_no NOT GLOB '*[^0-9]*'"
      );
      const billNo = String((maxBillRow && Number(maxBillRow.m) > 0 ? Number(maxBillRow.m) : 8800) + 1);
      db.runSql(
        `INSERT INTO fee_bills (
          admission_no, student_name, father_name, class_name, section, month_name, session,
          tuition_fee, other_charges, arrears, discount, total_amount, paid_amount, balance,
          issue_date, due_date, status,
          admission_fee, annual_exam_charges, annual_science_charges, late_fee_fine,
          payable_after_due, bill_no, family_no, expiry_date, fee_status
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, 0, 0, ?, ?, 0, ?, ?, ?, 'Unpaid', ?, ?, ?, ?, ?, ?, ?, ?, 'Full')`,
        [
          admNo, s.name || '', s.father_name || '', s.class_name || '', s.section || 'A',
          monthName, sess, tuition, disc, totalAmt, totalAmt, issueStr, dueStr,
          admFee, examCharges, scienceCharges, lateFine, payableAfter, billNo,
          s.family_no || String(admNo), expiryStr,
        ]
      );
    } else if (
      existing &&
      Number(existing.paid_amount || 0) === 0 &&
      Number(existing.arrears_transferred || 0) === 0 &&
      Number(existing.arrears || 0) === 0
    ) {
      const nextTotal = Math.max(0, tuition + disc + Number(existing.other_charges || 0) + admFee + examCharges + scienceCharges);
      const nextAfter = Math.max(0, nextTotal + lateFine);
      db.runSql(
        `UPDATE fee_bills SET
          student_name = ?, father_name = ?, class_name = ?, section = ?,
          tuition_fee = ?, discount = ?, admission_fee = ?, annual_exam_charges = ?,
          annual_science_charges = ?, late_fee_fine = ?, total_amount = ?,
          payable_after_due = ?, balance = ?, family_no = ?
         WHERE id = ?`,
        [
          s.name || '', s.father_name || '', s.class_name || '', s.section || 'A',
          tuition, disc, admFee, examCharges, scienceCharges, lateFine,
          nextTotal, nextAfter, nextTotal, s.family_no || String(admNo), existing.id,
        ]
      );
      if (Number(existing.balance) !== nextTotal) {
        try {
          ledger.cascadeArrearsForward(db, admNo, monthName, sess, nextTotal, 'Admin');
        } catch {}
      }
    }
  } catch {
    // Non-fatal if fee_bills table isn't initialized yet
  }
}

function createStudent(db, s) {
  db.runSql("INSERT OR IGNORE INTO classes (class_name, section) VALUES (?, ?)", [s.class_name || 'Unassigned', s.section || 'A']);
  const placeholders = BIO_COLS.map(() => '?').join(', ');
  const vals = extractValues({ ...s, sr_no: s.sr_no || s.admission_no }, BIO_COLS);
  const res = db.runSql(`INSERT INTO students (${BIO_COLS.join(', ')}) VALUES (${placeholders})`, vals);
  syncInitialStudentFeeBill(db, s, true);
  return res;
}

function updateStudent(db, s) {
  const updateCols = BIO_COLS.filter((c) => c !== 'admission_no' && c !== 'sr_no');
  const setClause = updateCols.map((c) => `${c} = ?`).join(', ');
  const vals = [...extractValues(s, updateCols), Number(s.id)];
  const res = db.runSql(`UPDATE students SET ${setClause} WHERE id = ?`, vals);
  try {
    const admNo = Number(s.admission_no);
    const sess = String(s.session || '2026-2027').trim() || '2026-2027';
    if (admNo > 0) {
      db.runSql(
        `UPDATE fee_bills
         SET student_name = ?, father_name = ?, class_name = ?, section = ?, family_no = ?
         WHERE admission_no = ? AND session = ?`,
        [
          String(s.name || '').trim(),
          String(s.father_name || '').trim(),
          String(s.class_name || '').trim(),
          String(s.section || 'A').trim() || 'A',
          String(s.family_no || admNo).trim(),
          admNo,
          sess,
        ]
      );
      db.runSql(
        `UPDATE fee_transactions
         SET student_name = ?, father_name = ?, class_name = ?, section = ?
         WHERE admission_no = ? AND session = ?`,
        [
          String(s.name || '').trim(),
          String(s.father_name || '').trim(),
          String(s.class_name || '').trim(),
          String(s.section || 'A').trim() || 'A',
          admNo,
          sess,
        ]
      );
    }
  } catch {
    // Non-fatal if fee tables aren't initialized yet
  }
  syncInitialStudentFeeBill(db, s, false);
  return res;
}

function saveStudentPhoto(db, baseDir, { admission_no, dataUrl }) {
  const photosDir = path.join(baseDir, 'data', 'photos');
  fs.mkdirSync(photosDir, { recursive: true });
  const base64 = String(dataUrl).replace(/^data:image\/\w+;base64,/, '');
  const fileName = `student${admission_no}.jpg`;
  const filePath = path.join(photosDir, fileName);
  fs.writeFileSync(filePath, Buffer.from(base64, 'base64'));
  db.runSql('UPDATE students SET photo_path = ? WHERE admission_no = ?', [filePath, Number(admission_no)]);
  return { photo_path: filePath };
}

function promoteStudents(db, payload = {}) {
  const admNos = Array.isArray(payload.admission_nos) ? payload.admission_nos.map(Number).filter((n) => n > 0) : [];
  if (admNos.length === 0) return { updated: 0, carriedCount: 0 };

  const targetClass = String(payload.target_class || '').trim();
  const targetSection = String(payload.target_section || 'A').trim() || 'A';
  const targetSession = String(payload.target_session || '').trim();
  const fromSession = String(payload.from_session || '').trim();
  const firstMonth = String(payload.first_month || 'April').trim() || 'April';
  const markPassedOut = !!payload.mark_passed_out;
  const updateFeeFromDefine = payload.update_fee_from_define !== false;
  const carryArrears = !!payload.carry_arrears;

  let defTuition = 0;
  if (!markPassedOut && targetClass) {
    db.runSql('INSERT OR IGNORE INTO classes (class_name, section) VALUES (?, ?)', [targetClass, targetSection]);
    if (updateFeeFromDefine) {
      const dfRows = db.queryAll('SELECT * FROM define_fee');
      const norm = targetClass.toLowerCase().trim();
      const matchedDf = dfRows.find((r) => String(r.class_name || '').toLowerCase().trim() === norm);
      if (matchedDf && Number(matchedDf.tuition_fee) > 0) {
        defTuition = Number(matchedDf.tuition_fee) || 0;
      }
    }
  }

  let updated = 0;
  let carriedCount = 0;

  db.runBatch(() => {
    for (const admNo of admNos) {
      const stu = db.queryOne('SELECT * FROM students WHERE admission_no = ?', [admNo]);
      if (!stu) continue;

      if (markPassedOut) {
        db.getDb().run("UPDATE students SET status = 'Passed Out' WHERE admission_no = ?", [admNo]);
        updated++;
        continue;
      }

      const nextClass = targetClass || stu.class_name;
      const nextTuition = defTuition > 0 ? defTuition : (Number(stu.monthly_fee) || 0);
      const disc = Math.abs(Number(stu.discount_subsidy) || 0);
      const nextNet = Math.max(0, nextTuition - disc);
      const nextSess = targetSession || stu.session || '2026-2027';

      db.getDb().run(
        'UPDATE students SET class_name = ?, section = ?, session = ?, monthly_fee = ?, net_tuition_fee = ? WHERE admission_no = ?',
        [nextClass, targetSection, nextSess, nextTuition, nextNet, admNo]
      );

      if (carryArrears && fromSession && nextSess && fromSession !== nextSess) {
        const unpaidRow = db.queryOne(
          "SELECT COALESCE(SUM(balance), 0) as bal FROM fee_bills WHERE admission_no = ? AND session = ? AND COALESCE(settlement_state, '') != 'CARRIED_FORWARD_OUT' AND balance > 0",
          [admNo, fromSession]
        );
        const unpaid = Math.max(0, Math.round(Number(unpaidRow?.bal || 0)));
        if (unpaid > 0) {
          const existingNewBill = db.queryOne(
            'SELECT * FROM fee_bills WHERE admission_no = ? AND month_name = ? AND session = ?',
            [admNo, firstMonth, nextSess]
          );
          if (existingNewBill) {
            const nextArrears = Number(existingNewBill.arrears || 0) + unpaid;
            const nextTotal = Number(existingNewBill.total_amount || 0) + unpaid;
            const nextBal = Math.max(0, nextTotal - Number(existingNewBill.paid_amount || 0));
            db.getDb().run(
              'UPDATE fee_bills SET arrears = ?, total_amount = ?, balance = ?, class_name = ?, section = ? WHERE id = ?',
              [nextArrears, nextTotal, nextBal, nextClass, targetSection, existingNewBill.id]
            );
          } else {
            const totalAmt = Math.max(0, nextNet + unpaid);
            const todayIso = new Date().toISOString().slice(0, 10);
            db.getDb().run(
              `INSERT INTO fee_bills (
                admission_no, student_name, father_name, class_name, section, month_name, session,
                tuition_fee, other_charges, arrears, discount, total_amount, paid_amount, balance,
                issue_date, due_date, status, family_no, fee_status
              ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, 0, ?, ?, ?, 0, ?, ?, ?, 'Unpaid', ?, 'Full')`,
              [
                admNo, stu.name || '', stu.father_name || '', nextClass, targetSection,
                firstMonth, nextSess, nextTuition, unpaid, -disc, totalAmt, totalAmt,
                todayIso, todayIso, stu.family_no || String(admNo),
              ]
            );
          }
          carriedCount++;
        }
      }
      updated++;
    }
  });

  return { updated, carriedCount, target_class: targetClass, target_section: targetSection, target_session: targetSession };
}

module.exports = {
  getStudentMeta,
  findStudentByField,
  createStudent,
  updateStudent,
  saveStudentPhoto,
  promoteStudents,
};

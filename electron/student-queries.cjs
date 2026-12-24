const fs = require('fs');
const path = require('path');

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

function createStudent(db, s) {
  db.runSql("INSERT OR IGNORE INTO classes (class_name, section) VALUES (?, ?)", [s.class_name || 'Unassigned', s.section || 'A']);
  const placeholders = BIO_COLS.map(() => '?').join(', ');
  const vals = extractValues({ ...s, sr_no: s.sr_no || s.admission_no }, BIO_COLS);
  return db.runSql(`INSERT INTO students (${BIO_COLS.join(', ')}) VALUES (${placeholders})`, vals);
}

function updateStudent(db, s) {
  const updateCols = BIO_COLS.filter((c) => c !== 'admission_no' && c !== 'sr_no');
  const setClause = updateCols.map((c) => `${c} = ?`).join(', ');
  const vals = [...extractValues(s, updateCols), Number(s.id)];
  return db.runSql(`UPDATE students SET ${setClause} WHERE id = ?`, vals);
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

module.exports = {
  getStudentMeta,
  findStudentByField,
  createStudent,
  updateStudent,
  saveStudentPhoto,
};

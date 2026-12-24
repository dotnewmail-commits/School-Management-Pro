function ensureAttendanceTables(db) {
  db.runSql(`
    CREATE TABLE IF NOT EXISTS attendance_monthly (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      session TEXT NOT NULL DEFAULT '2026-2027',
      month_name TEXT NOT NULL DEFAULT 'December',
      admission_no INTEGER NOT NULL,
      day_num INTEGER NOT NULL,
      status TEXT NOT NULL DEFAULT '',
      remarks TEXT DEFAULT '',
      updated_at TEXT DEFAULT CURRENT_TIMESTAMP,
      UNIQUE(session, month_name, admission_no, day_num)
    )
  `);

  db.runSql(`
    CREATE TABLE IF NOT EXISTS staff_attendance_monthly (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      session TEXT NOT NULL DEFAULT '2026-2027',
      month_name TEXT NOT NULL DEFAULT 'December',
      staff_id INTEGER NOT NULL,
      day_num INTEGER NOT NULL,
      status TEXT NOT NULL DEFAULT '',
      remarks TEXT DEFAULT '',
      updated_at TEXT DEFAULT CURRENT_TIMESTAMP,
      UNIQUE(session, month_name, staff_id, day_num)
    )
  `);
}

function getMonthlyStudentAttendance(db, { session = '2026-2027', month_name = 'December', class_name = '', section = '' } = {}) {
  ensureAttendanceTables(db);
  let sql = "SELECT admission_no, name, father_name, class_name, section, mobile FROM students WHERE status = 'Active'";
  const params = [];
  if (class_name && class_name !== 'All') {
    sql += ' AND class_name = ?';
    params.push(class_name);
  }
  if (section && section !== 'All') {
    sql += ' AND section = ?';
    params.push(section);
  }
  sql += ' ORDER BY class_name ASC, section ASC, admission_no ASC';
  const students = db.queryAll(sql, params);

  const marks = db.queryAll(
    'SELECT admission_no, day_num, status, remarks FROM attendance_monthly WHERE session = ? AND month_name = ?',
    [session, month_name]
  );
  const map = {};
  for (const m of marks) {
    if (!map[m.admission_no]) map[m.admission_no] = {};
    map[m.admission_no][m.day_num] = m.status;
  }

  return { students, marks: map };
}

function saveMonthlyStudentAttendance(db, { session = '2026-2027', month_name = 'December', entries = [] } = {}) {
  ensureAttendanceTables(db);
  return db.runBatch(() => {
    const rawDb = db.getDb();
    const ts = new Date().toISOString();
    let count = 0;
    for (const e of entries) {
      const adm = Number(e.admission_no);
      const day = Number(e.day_num);
      const st = String(e.status || '').trim().toUpperCase();
      if (!adm || day < 1 || day > 31) continue;
      if (!st) {
        rawDb.run(
          'DELETE FROM attendance_monthly WHERE session = ? AND month_name = ? AND admission_no = ? AND day_num = ?',
          [session, month_name, adm, day]
        );
      } else {
        rawDb.run(
          `INSERT INTO attendance_monthly (session, month_name, admission_no, day_num, status, remarks, updated_at)
           VALUES (?, ?, ?, ?, ?, ?, ?)
           ON CONFLICT(session, month_name, admission_no, day_num)
           DO UPDATE SET status = excluded.status, remarks = excluded.remarks, updated_at = excluded.updated_at`,
          [session, month_name, adm, day, st, e.remarks || '', ts]
        );
      }
      count++;
    }
    return { saved: count };
  });
}

function getMonthlyStaffAttendance(db, { session = '2026-2027', month_name = 'December', designation = 'All' } = {}) {
  ensureAttendanceTables(db);
  let sql = "SELECT id, name, designation, phone FROM staff WHERE status = 'Active'";
  const params = [];
  if (designation && designation !== 'All') {
    sql += ' AND designation = ?';
    params.push(designation);
  }
  sql += ' ORDER BY id ASC';
  const staff = db.queryAll(sql, params);

  const marks = db.queryAll(
    'SELECT staff_id, day_num, status FROM staff_attendance_monthly WHERE session = ? AND month_name = ?',
    [session, month_name]
  );
  const map = {};
  for (const m of marks) {
    if (!map[m.staff_id]) map[m.staff_id] = {};
    map[m.staff_id][m.day_num] = m.status;
  }
  return { staff, marks: map };
}

function saveMonthlyStaffAttendance(db, { session = '2026-2027', month_name = 'December', entries = [] } = {}) {
  ensureAttendanceTables(db);
  return db.runBatch(() => {
    const rawDb = db.getDb();
    const ts = new Date().toISOString();
    let count = 0;
    for (const e of entries) {
      const sid = Number(e.staff_id);
      const day = Number(e.day_num);
      const st = String(e.status || '').trim().toUpperCase();
      if (!sid || day < 1 || day > 31) continue;
      if (!st) {
        rawDb.run(
          'DELETE FROM staff_attendance_monthly WHERE session = ? AND month_name = ? AND staff_id = ? AND day_num = ?',
          [session, month_name, sid, day]
        );
      } else {
        rawDb.run(
          `INSERT INTO staff_attendance_monthly (session, month_name, staff_id, day_num, status, remarks, updated_at)
           VALUES (?, ?, ?, ?, ?, ?, ?)
           ON CONFLICT(session, month_name, staff_id, day_num)
           DO UPDATE SET status = excluded.status, remarks = excluded.remarks, updated_at = excluded.updated_at`,
          [session, month_name, sid, day, st, e.remarks || '', ts]
        );
      }
      count++;
    }
    return { saved: count };
  });
}

module.exports = {
  ensureAttendanceTables,
  getMonthlyStudentAttendance,
  saveMonthlyStudentAttendance,
  getMonthlyStaffAttendance,
  saveMonthlyStaffAttendance,
};

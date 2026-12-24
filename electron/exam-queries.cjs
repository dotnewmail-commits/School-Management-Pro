function ensureExamTables(db) {
  db.runSql(`
    CREATE TABLE IF NOT EXISTS exam_subjects (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      session TEXT NOT NULL DEFAULT '2026-2027',
      class_name TEXT NOT NULL DEFAULT '',
      section TEXT NOT NULL DEFAULT '',
      group_name TEXT NOT NULL DEFAULT '',
      sr_no INTEGER NOT NULL DEFAULT 1,
      subject_name TEXT NOT NULL DEFAULT '',
      max_marks INTEGER NOT NULL DEFAULT 100,
      pass_marks INTEGER NOT NULL DEFAULT 33,
      updated_at TEXT DEFAULT CURRENT_TIMESTAMP
    )
  `);

  db.runSql(`
    CREATE TABLE IF NOT EXISTS exam_remarks_bank (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      subjects_remarks TEXT DEFAULT '',
      class_teacher_remarks TEXT DEFAULT '',
      conduct TEXT DEFAULT '',
      head_teacher_remarks TEXT DEFAULT '',
      remarks TEXT DEFAULT '',
      attitude TEXT DEFAULT '',
      class_work TEXT DEFAULT '',
      home_work TEXT DEFAULT '',
      sort_order INTEGER DEFAULT 0
    )
  `);

  db.runSql(`
    CREATE TABLE IF NOT EXISTS exam_grading_rules (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      stars TEXT DEFAULT '',
      grade TEXT DEFAULT '',
      min_pct REAL NOT NULL DEFAULT 0,
      max_pct REAL NOT NULL DEFAULT 100,
      subjects_remarks TEXT DEFAULT '',
      class_teacher_remarks TEXT DEFAULT '',
      conduct_remarks TEXT DEFAULT '',
      head_teacher_remarks TEXT DEFAULT '',
      remarks TEXT DEFAULT '',
      interest_remarks TEXT DEFAULT '',
      class_work TEXT DEFAULT '',
      home_work TEXT DEFAULT '',
      sort_order INTEGER DEFAULT 0
    )
  `);

  db.runSql(`
    CREATE TABLE IF NOT EXISTS exam_datesheets (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      session TEXT NOT NULL DEFAULT '2026-2027',
      class_name TEXT NOT NULL DEFAULT '',
      section TEXT NOT NULL DEFAULT '',
      group_name TEXT NOT NULL DEFAULT '',
      term_name TEXT NOT NULL DEFAULT 'First Term',
      sr_no INTEGER NOT NULL DEFAULT 1,
      subject_name TEXT NOT NULL DEFAULT '',
      exam_date TEXT DEFAULT '',
      start_time TEXT DEFAULT '',
      end_time TEXT DEFAULT ''
    )
  `);

  db.runSql(`
    CREATE TABLE IF NOT EXISTS exam_datesheet_notes (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      session TEXT NOT NULL DEFAULT '2026-2027',
      class_name TEXT NOT NULL DEFAULT '',
      section TEXT NOT NULL DEFAULT '',
      group_name TEXT NOT NULL DEFAULT '',
      term_name TEXT NOT NULL DEFAULT 'First Term',
      note TEXT DEFAULT '',
      apply_all_classes INTEGER DEFAULT 0
    )
  `);

  db.runSql(`
    CREATE TABLE IF NOT EXISTS exam_roll_numbers (
      admission_no INTEGER NOT NULL,
      session TEXT NOT NULL DEFAULT '2026-2027',
      roll_no TEXT DEFAULT '',
      PRIMARY KEY (admission_no, session)
    )
  `);

  db.runSql(`
    CREATE TABLE IF NOT EXISTS exam_marks_grid (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      session TEXT NOT NULL DEFAULT '2026-2027',
      exam_name TEXT NOT NULL DEFAULT 'Term 1',
      class_name TEXT NOT NULL DEFAULT '',
      section TEXT NOT NULL DEFAULT 'A',
      admission_no INTEGER NOT NULL,
      subject_name TEXT NOT NULL,
      max_marks REAL NOT NULL DEFAULT 100,
      obtained_marks TEXT DEFAULT '',
      class_score REAL DEFAULT 0,
      exam_score REAL DEFAULT 0,
      attendance_days INTEGER DEFAULT 0,
      total_attendance INTEGER DEFAULT 0,
      remarks TEXT DEFAULT '',
      updated_at TEXT DEFAULT CURRENT_TIMESTAMP,
      UNIQUE(session, exam_name, admission_no, subject_name)
    )
  `);

  db.runSql(`
    CREATE TABLE IF NOT EXISTS exam_conduct_assessments (
      admission_no INTEGER NOT NULL,
      session TEXT NOT NULL DEFAULT '2026-2027',
      scores_json TEXT NOT NULL DEFAULT '{}',
      total_obtained REAL NOT NULL DEFAULT 0,
      position_in_class TEXT DEFAULT '',
      updated_at TEXT DEFAULT CURRENT_TIMESTAMP,
      PRIMARY KEY (admission_no, session)
    )
  `);

  const remCount = db.queryOne('SELECT COUNT(*) as c FROM exam_remarks_bank');
  if (!remCount || Number(remCount.c) === 0) {
    const defaultRemarks = [
      ['Distinction', 'Shows respect for teachers', 'Shows respect for others', 'Keep it up', 'Promoted', 'Anxious to learn can handle...', 'Doing well, very attentive', 'Takes a keen interest. Does...'],
      ['Excellent', 'Has improved', 'Faithfully performs duties', 'Has improved', 'Detained', 'The student exhibits a positive...', 'Generally doing well, could...', 'Sometimes fails to do homework'],
      ['Very Good', 'Arrives on time for school', 'Kind and helpful to peers', 'Could do better', '', 'The student appears well...', 'Should improve quickly', 'Very weak area. Parents...'],
      ['Good', 'Hardworking', 'Courteous and polite', 'More room for improvement', '', 'Should be more serious', 'Failing behind other students', 'Parents should get more involved'],
      ['Credit', 'Poor attitude towards class', 'Listens well and shares', 'Anxious to learn', '', 'Generally not satisfactory', 'Failing behind other subjects', ''],
      ['Pass', 'Always willing to help', 'Fails to complete work', 'Hardwork produces quality', '', 'Unacceptable attitude', 'Very weak area. Parents...', ''],
      ['Fail', 'Late for class sometimes', 'Uses class time well', '', '', 'Exhibits a positive outlook', 'Very weak area. Parents...', ''],
      ['', 'Lazy in doing class work', 'Poor attitude towards peers', '', '', 'Respectful of others', 'Takes a keen interest', ''],
      ['', 'Works independently', 'Able to separate work/play', '', '', 'An enthusiastic learner', 'Less interest in home...', ''],
    ];
    defaultRemarks.forEach((r, idx) => {
      db.runSql(
        `INSERT INTO exam_remarks_bank (subjects_remarks, class_teacher_remarks, conduct, head_teacher_remarks, remarks, attitude, class_work, home_work, sort_order)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        [...r, idx + 1]
      );
    });
  }

  const gradeCount = db.queryOne('SELECT COUNT(*) as c FROM exam_grading_rules');
  if (!gradeCount || Number(gradeCount.c) === 0) {
    const defaultGrades = [
      ['5 Stars *****', 'A++', 90, 100, 'Distinction', 'Has improved', 'Able to seperate work and play', 'Anxious to learn', 'Promoted', 'Exhibits a positive outlook', 'Doing well, very attentive', 'Takes a keen interest', 1],
      ['4 Stars ****', 'A+', 80, 89.99, 'Excellent', 'Arrives on time for school', 'Uses class time constructively', 'Could do better', 'Promoted', 'Should be more serious', 'Doing well, very attentive', 'Takes a keen interest', 2],
      ['4 Stars ****', 'B++', 75, 79.99, 'Very Good', 'Always willing to help', 'Courteous and shows respect', 'More room for improvement', 'Promoted', 'Should be more serious', 'Doing well, very attentive', 'Takes a keen interest', 3],
      ['4 Stars ****', 'B+', 70, 74.99, 'Good', 'Shows respect for teachers', 'Shows respect for peers', 'More room for improvement', 'Promoted', 'Doing well, very attentive', 'Generally doing well', 'Sometimes fails to do HW', 4],
      ['3 Stars ***', 'B', 60, 69.99, 'Credit', 'Works independently', 'Unable to share responsibility', 'May repeat if this continues', 'Promoted', 'Doing well, very attentive', 'Generally doing well', 'Sometimes fails to do HW', 5],
      ['3 Stars ***', 'C', 50, 59.99, 'Pass', 'Late for class sometimes', 'Fails to complete homework', 'More room for improvement', 'Promoted', 'Generally doing well', 'Generally doing well', 'Parents should check HW', 6],
      ['2 Stars **', 'D', 40, 49.99, 'Pass', 'Poor attitude towards class', 'Hardwork produces quality', 'More room for improvement', 'Promoted', 'Generally doing well', 'Parents should focus', 'Very weak area', 7],
      ['2 Stars **', 'E', 33, 39.99, 'Pass', 'Listens well and shares', 'Has improved', 'N/A', 'Promoted', 'Failing behind others', 'Less interest in class', 'Very weak area', 8],
      ['Failed', 'F', 0, 32.99, 'Fail', 'Faithfully performs duties', 'Keep it up', 'N/A', 'Detained', 'Should improve quickly', 'Less interest in class', 'Very weak area', 9],
    ];
    for (const g of defaultGrades) {
      db.runSql(
        `INSERT INTO exam_grading_rules (stars, grade, min_pct, max_pct, subjects_remarks, class_teacher_remarks, conduct_remarks, head_teacher_remarks, remarks, interest_remarks, class_work, home_work, sort_order)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        g
      );
    }
  }
}

function getExamSubjects(db, { session = '2026-2027', class_name = '', section = '', group_name = '' } = {}) {
  ensureExamTables(db);
  return db.queryAll(
    `SELECT * FROM exam_subjects
     WHERE session = ? AND class_name = ? AND section = ? AND group_name = ?
     ORDER BY sr_no ASC, id ASC`,
    [session, class_name, section, group_name]
  );
}

function saveExamSubjects(db, { session = '2026-2027', class_name = '', section = '', group_name = '', rows = [] } = {}) {
  ensureExamTables(db);
  return db.runBatch(() => {
    const rawDb = db.getDb();
    rawDb.run(
      'DELETE FROM exam_subjects WHERE session = ? AND class_name = ? AND section = ? AND group_name = ?',
      [session, class_name, section, group_name]
    );
    const ts = new Date().toISOString();
    rows.forEach((r, idx) => {
      const name = String(r.subject_name || '').trim();
      if (!name) return;
      rawDb.run(
        `INSERT INTO exam_subjects (session, class_name, section, group_name, sr_no, subject_name, max_marks, pass_marks, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        [session, class_name, section, group_name, Number(r.sr_no) || idx + 1, name, Number(r.max_marks) || 100, Number(r.pass_marks) || 33, ts]
      );
    });
    return { saved: rows.filter((r) => String(r.subject_name || '').trim()).length };
  });
}

function getExamRemarksBank(db) {
  ensureExamTables(db);
  return db.queryAll('SELECT * FROM exam_remarks_bank ORDER BY sort_order ASC, id ASC');
}

function saveExamRemarksBank(db, rows = []) {
  ensureExamTables(db);
  return db.runBatch(() => {
    const rawDb = db.getDb();
    rawDb.run('DELETE FROM exam_remarks_bank');
    rows.forEach((r, idx) => {
      rawDb.run(
        `INSERT INTO exam_remarks_bank (subjects_remarks, class_teacher_remarks, conduct, head_teacher_remarks, remarks, attitude, class_work, home_work, sort_order)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        [
          r.subjects_remarks || '',
          r.class_teacher_remarks || '',
          r.conduct || '',
          r.head_teacher_remarks || '',
          r.remarks || '',
          r.attitude || '',
          r.class_work || '',
          r.home_work || '',
          idx + 1,
        ]
      );
    });
    return { saved: rows.length };
  });
}

function getExamGradingRules(db) {
  ensureExamTables(db);
  return db.queryAll('SELECT * FROM exam_grading_rules ORDER BY sort_order ASC, id ASC');
}

function saveExamGradingRules(db, rows = []) {
  ensureExamTables(db);
  return db.runBatch(() => {
    const rawDb = db.getDb();
    rawDb.run('DELETE FROM exam_grading_rules');
    rows.forEach((r, idx) => {
      rawDb.run(
        `INSERT INTO exam_grading_rules (stars, grade, min_pct, max_pct, subjects_remarks, class_teacher_remarks, conduct_remarks, head_teacher_remarks, remarks, interest_remarks, class_work, home_work, sort_order)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        [
          r.stars || '',
          r.grade || '',
          Number(r.min_pct) || 0,
          Number(r.max_pct) || 0,
          r.subjects_remarks || '',
          r.class_teacher_remarks || '',
          r.conduct_remarks || '',
          r.head_teacher_remarks || '',
          r.remarks || '',
          r.interest_remarks || '',
          r.class_work || '',
          r.home_work || '',
          idx + 1,
        ]
      );
    });
    return { saved: rows.length };
  });
}

function getExamDatesheet(db, { session = '2026-2027', class_name = '', section = '', group_name = '', term_name = 'First Term' } = {}) {
  ensureExamTables(db);
  const rows = db.queryAll(
    `SELECT * FROM exam_datesheets
     WHERE session = ? AND class_name = ? AND section = ? AND group_name = ? AND term_name = ?
     ORDER BY sr_no ASC, id ASC`,
    [session, class_name, section, group_name, term_name]
  );
  let noteRow = db.queryOne(
    `SELECT * FROM exam_datesheet_notes
     WHERE session = ? AND class_name = ? AND section = ? AND group_name = ? AND term_name = ?`,
    [session, class_name, section, group_name, term_name]
  );
  if (!noteRow) {
    noteRow = db.queryOne(
      'SELECT * FROM exam_datesheet_notes WHERE session = ? AND term_name = ? AND apply_all_classes = 1 LIMIT 1',
      [session, term_name]
    );
  }
  const rollRows = db.queryAll('SELECT admission_no, roll_no FROM exam_roll_numbers WHERE session = ?', [session]);
  const rolls = {};
  for (const rr of rollRows) rolls[rr.admission_no] = rr.roll_no;
  return {
    rows,
    note: noteRow?.note || '',
    apply_all_classes: !!noteRow?.apply_all_classes,
    rolls,
  };
}

function saveExamDatesheet(db, { session = '2026-2027', class_name = '', section = '', group_name = '', term_name = 'First Term', rows = [], note = '', apply_all_classes = false, rolls = {} } = {}) {
  ensureExamTables(db);
  return db.runBatch(() => {
    const rawDb = db.getDb();
    rawDb.run(
      'DELETE FROM exam_datesheets WHERE session = ? AND class_name = ? AND section = ? AND group_name = ? AND term_name = ?',
      [session, class_name, section, group_name, term_name]
    );
    rows.forEach((r, idx) => {
      const subj = String(r.subject_name || '').trim();
      if (!subj) return;
      rawDb.run(
        `INSERT INTO exam_datesheets (session, class_name, section, group_name, term_name, sr_no, subject_name, exam_date, start_time, end_time)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        [session, class_name, section, group_name, term_name, Number(r.sr_no) || idx + 1, subj, r.exam_date || '', r.start_time || '', r.end_time || '']
      );
    });

    rawDb.run(
      'DELETE FROM exam_datesheet_notes WHERE session = ? AND class_name = ? AND section = ? AND group_name = ? AND term_name = ?',
      [session, class_name, section, group_name, term_name]
    );
    rawDb.run(
      `INSERT INTO exam_datesheet_notes (session, class_name, section, group_name, term_name, note, apply_all_classes)
       VALUES (?, ?, ?, ?, ?, ?, ?)`,
      [session, class_name, section, group_name, term_name, note || '', apply_all_classes ? 1 : 0]
    );

    if (rolls && typeof rolls === 'object') {
      for (const [admNo, rollNo] of Object.entries(rolls)) {
        rawDb.run(
          `INSERT INTO exam_roll_numbers (admission_no, session, roll_no)
           VALUES (?, ?, ?)
           ON CONFLICT(admission_no, session) DO UPDATE SET roll_no = excluded.roll_no`,
          [Number(admNo), session, String(rollNo || '')]
        );
      }
    }
    return { saved: rows.length };
  });
}

function listAllDatesheets(db, { session = '2026-2027', term_name = 'First Term' } = {}) {
  ensureExamTables(db);
  return db.queryAll(
    'SELECT * FROM exam_datesheets WHERE session = ? AND term_name = ? ORDER BY class_name ASC, section ASC, sr_no ASC',
    [session, term_name]
  );
}

function getExamMarksGrid(db, { session = '2026-2027', exam_name = 'Term 1', class_name = '', section = '' } = {}) {
  ensureExamTables(db);
  let sql = 'SELECT * FROM exam_marks_grid WHERE session = ? AND exam_name = ?';
  const params = [session, exam_name];
  if (class_name && class_name !== 'All') {
    sql += ' AND class_name = ?';
    params.push(class_name);
  }
  if (section && section !== 'All') {
    sql += ' AND section = ?';
    params.push(section);
  }
  return db.queryAll(sql, params);
}

function saveExamMarksGrid(db, { session = '2026-2027', exam_name = 'Term 1', entries = [] } = {}) {
  ensureExamTables(db);
  return db.runBatch(() => {
    const rawDb = db.getDb();
    const ts = new Date().toISOString();
    let count = 0;
    for (const e of entries) {
      const adm = Number(e.admission_no);
      const subj = String(e.subject_name || '').trim();
      if (!adm || !subj) continue;
      rawDb.run(
        `INSERT INTO exam_marks_grid (
          session, exam_name, class_name, section, admission_no, subject_name,
          max_marks, obtained_marks, class_score, exam_score, attendance_days, total_attendance, remarks, updated_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
        ON CONFLICT(session, exam_name, admission_no, subject_name) DO UPDATE SET
          class_name = excluded.class_name,
          section = excluded.section,
          max_marks = excluded.max_marks,
          obtained_marks = excluded.obtained_marks,
          class_score = excluded.class_score,
          exam_score = excluded.exam_score,
          attendance_days = excluded.attendance_days,
          total_attendance = excluded.total_attendance,
          remarks = excluded.remarks,
          updated_at = excluded.updated_at`,
        [
          session,
          exam_name,
          e.class_name || '',
          e.section || 'A',
          adm,
          subj,
          Number(e.max_marks) || 100,
          String(e.obtained_marks ?? ''),
          Number(e.class_score) || 0,
          Number(e.exam_score) || 0,
          Number(e.attendance_days) || 0,
          Number(e.total_attendance) || 0,
          e.remarks || '',
          ts,
        ]
      );
      count++;
    }
    return { saved: count };
  });
}

function getAllSessionMarks(db, { session = '2026-2027', class_name = '', section = '' } = {}) {
  ensureExamTables(db);
  let sql = 'SELECT * FROM exam_marks_grid WHERE session = ?';
  const params = [session];
  if (class_name && class_name !== 'All') {
    sql += ' AND class_name = ?';
    params.push(class_name);
  }
  if (section && section !== 'All') {
    sql += ' AND section = ?';
    params.push(section);
  }
  return db.queryAll(sql, params);
}

function getConductAssessment(db, { session = '2026-2027', admission_no } = {}) {
  ensureExamTables(db);
  return db.queryOne(
    'SELECT * FROM exam_conduct_assessments WHERE session = ? AND admission_no = ?',
    [session, Number(admission_no)]
  );
}

function saveConductAssessment(db, { session = '2026-2027', admission_no, scores = {}, total_obtained = 0, position_in_class = '' } = {}) {
  ensureExamTables(db);
  const ts = new Date().toISOString();
  db.runSql(
    `INSERT INTO exam_conduct_assessments (admission_no, session, scores_json, total_obtained, position_in_class, updated_at)
     VALUES (?, ?, ?, ?, ?, ?)
     ON CONFLICT(admission_no, session) DO UPDATE SET
       scores_json = excluded.scores_json,
       total_obtained = excluded.total_obtained,
       position_in_class = excluded.position_in_class,
       updated_at = excluded.updated_at`,
    [Number(admission_no), session, JSON.stringify(scores || {}), Number(total_obtained) || 0, String(position_in_class || ''), ts]
  );
  return { saved: 1 };
}

module.exports = {
  ensureExamTables,
  getExamSubjects,
  saveExamSubjects,
  getExamRemarksBank,
  saveExamRemarksBank,
  getExamGradingRules,
  saveExamGradingRules,
  getExamDatesheet,
  saveExamDatesheet,
  listAllDatesheets,
  getExamMarksGrid,
  saveExamMarksGrid,
  getAllSessionMarks,
  getConductAssessment,
  saveConductAssessment,
};

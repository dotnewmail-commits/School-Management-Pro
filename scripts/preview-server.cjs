const http = require('http');
const fs = require('fs');
const path = require('path');
const db = require('../electron/db.cjs');
const studentQueries = require('../electron/student-queries.cjs');
const moduleQueries = require('../electron/module-queries.cjs');
const feeBillQueries = require('../electron/fee-bill-queries.cjs');
const ledgerService = require('../electron/ledger-service.cjs');
const voucherSetsService = require('../electron/voucher-sets-service.cjs');
const examQueries = require('../electron/exam-queries.cjs');
const attendanceQueries = require('../electron/attendance-queries.cjs');
const infinityFree = require('../electron/infinityfree-portal.cjs');

const PORT = 5174;
const appRoot = path.join(__dirname, '..');

async function handleChannel(channel, arg) {
  switch (channel) {
    case 'dashboard:stats':
      return feeBillQueries.getDashboardStats(db);
    case 'settings:get':
      return feeBillQueries.getSchoolSettingsFull(db);
    case 'settings:update':
      return feeBillQueries.saveSchoolSettingsFull(db, arg, appRoot);
    case 'classes:list':
      return db.queryAll("SELECT * FROM classes ORDER BY class_name, section");
    case 'classes:add':
      return db.runSql("INSERT OR IGNORE INTO classes (class_name, section, class_teacher, monthly_fee) VALUES (?, ?, ?, ?)", [arg.class_name, arg.section || 'A', arg.class_teacher || '', Number(arg.monthly_fee) || 0]);
    case 'classes:delete':
      return db.runSql("DELETE FROM classes WHERE id = ?", [arg]);
    case 'students:list': {
      const filters = arg || {};
      let sql = "SELECT * FROM students WHERE 1=1";
      const params = [];
      if (filters.search) {
        sql += " AND (name LIKE ? OR father_name LIKE ? OR CAST(admission_no AS TEXT) LIKE ? OR mobile LIKE ? OR COALESCE(family_no,'') LIKE ? OR REPLACE(REPLACE(COALESCE(father_nic,''),'-',''),' ','') LIKE ?)";
        const q = `%${filters.search}%`;
        const nicQ = `%${String(filters.search).replace(/[\s-]/g, '')}%`;
        params.push(q, q, q, q, q, nicQ);
      }
      if (filters.class_name && filters.class_name !== 'All') { sql += " AND class_name = ?"; params.push(filters.class_name); }
      if (filters.section && filters.section !== 'All') { sql += " AND section = ?"; params.push(filters.section); }
      if (filters.status && filters.status !== 'All') { sql += " AND status = ?"; params.push(filters.status); }
      sql += " ORDER BY CAST(admission_no AS INTEGER) ASC";
      return db.queryAll(sql, params);
    }
    case 'students:nextAdmNo': {
      const row = db.queryOne("SELECT COALESCE(MAX(admission_no), 0) + 1 as nextNo FROM students");
      return row ? row.nextNo : 1;
    }
    case 'students:meta':
      return studentQueries.getStudentMeta(db);
    case 'students:findByField':
      return studentQueries.findStudentByField(db, arg);
    case 'students:create':
      return studentQueries.createStudent(db, arg);
    case 'students:update':
      return studentQueries.updateStudent(db, arg);
    case 'students:savePhoto':
      return studentQueries.saveStudentPhoto(db, appRoot, arg);
    case 'students:delete':
      return db.runSql("DELETE FROM students WHERE id = ?", [arg]);
    case 'students:promote':
      return studentQueries.promoteStudents(db, arg);
    case 'fees:transactions': {
      feeBillQueries.reconcileUnlinkedTransactions(db);
      return feeBillQueries.listFeeTransactions(db, arg || {});
    }
    case 'fees:bills': {
      const filters = arg || {};
      let sql = "SELECT * FROM fee_bills WHERE 1=1";
      const params = [];
      if (filters.search) { sql += " AND (student_name LIKE ? OR CAST(admission_no AS TEXT) LIKE ?)"; const q = `%${filters.search}%`; params.push(q, q); }
      if (filters.month_name && filters.month_name !== 'All') { sql += " AND month_name = ?"; params.push(filters.month_name); }
      if (filters.status && filters.status !== 'All') { sql += " AND status = ?"; params.push(filters.status); }
      sql += " ORDER BY id DESC LIMIT 500";
      return db.queryAll(sql, params);
    }
    case 'fees:collect':
      return feeBillQueries.collectFeePayment(db, arg || {});
    case 'fees:deleteTransaction':
      return feeBillQueries.deleteFeeTransaction(db, arg);
    case 'fees:generateMonthlyBills': {
      const { month_name, default_fee } = arg;
      const activeStudents = db.queryAll("SELECT * FROM students WHERE status = 'Active'");
      let created = 0;
      const today = new Date().toISOString().slice(0, 10);
      const due = new Date(Date.now() + 10 * 86400000).toISOString().slice(0, 10);
      db.runBatch(() => {
        for (const s of activeStudents) {
          const fee = Number(s.monthly_fee) > 0 ? Number(s.monthly_fee) : Number(default_fee || 2500);
          const exists = db.queryOne("SELECT id FROM fee_bills WHERE admission_no = ? AND month_name = ? AND session = ?", [s.admission_no, month_name, s.session || '2026-2027']);
          if (!exists) {
            db.getDb().run(
              `INSERT INTO fee_bills (admission_no, student_name, father_name, class_name, section, month_name, session, tuition_fee, total_amount, paid_amount, balance, issue_date, due_date, status) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 0, ?, ?, ?, 'Unpaid')`,
              [s.admission_no, s.name, s.father_name, s.class_name, s.section, month_name, s.session || '2026-2027', fee, fee, fee, today, due]
            );
            created++;
          }
        }
      });
      return { created };
    }
    case 'attendance:getByClassDate': {
      const { class_name, section, att_date } = arg;
      let sql = `SELECT s.admission_no, s.name, s.father_name, s.class_name, s.section, COALESCE(a.status, 'P') as status, COALESCE(a.remarks, '') as remarks FROM students s LEFT JOIN student_attendance a ON a.admission_no = s.admission_no AND a.att_date = ? WHERE s.status = 'Active'`;
      const params = [att_date];
      if (class_name && class_name !== 'All') { sql += " AND s.class_name = ?"; params.push(class_name); }
      if (section && section !== 'All') { sql += " AND s.section = ?"; params.push(section); }
      sql += " ORDER BY s.admission_no ASC";
      return db.queryAll(sql, params);
    }
    case 'attendance:saveBatch': {
      const { att_date, records } = arg;
      return db.runBatch(() => {
        for (const r of records) {
          db.getDb().run(
            `INSERT INTO student_attendance (admission_no, student_name, class_name, section, att_date, status, remarks) VALUES (?, ?, ?, ?, ?, ?, ?) ON CONFLICT(admission_no, att_date) DO UPDATE SET status=excluded.status, remarks=excluded.remarks`,
            [r.admission_no, r.name, r.class_name, r.section, att_date, r.status, r.remarks || '']
          );
        }
        return { saved: records.length };
      });
    }
    case 'staff:list':
      return db.queryAll("SELECT * FROM staff ORDER BY id DESC");
    case 'staff:create':
      return db.runSql(`INSERT INTO staff (code, name, father_name, designation, mobile, class_assigned, basic_salary, joining_date, status) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`, [Number(arg.code) || Math.floor(1000 + Math.random() * 9000), arg.name, arg.father_name || '', arg.designation || 'Teacher', arg.mobile || '', arg.class_assigned || '', Number(arg.basic_salary) || 0, arg.joining_date || new Date().toISOString().slice(0, 10), arg.status || 'Active']);
    case 'staff:delete':
      return db.runSql("DELETE FROM staff WHERE id = ?", [arg]);
    case 'exams:list': {
      const filters = arg || {};
      let sql = "SELECT * FROM exam_results WHERE 1=1";
      const params = [];
      if (filters.class_name && filters.class_name !== 'All') { sql += " AND class_name = ?"; params.push(filters.class_name); }
      if (filters.exam_name && filters.exam_name !== 'All') { sql += " AND exam_name = ?"; params.push(filters.exam_name); }
      if (filters.admission_no) { sql += " AND admission_no = ?"; params.push(Number(filters.admission_no)); }
      sql += " ORDER BY id DESC LIMIT 500";
      return db.queryAll(sql, params);
    }
    case 'exams:add': {
      const r = arg;
      const tot = Number(r.total_marks) || 100;
      const obt = Number(r.obtained_marks) || 0;
      const pct = tot > 0 ? Math.round((obt / tot) * 1000) / 10 : 0;
      const grade = pct >= 90 ? 'A+' : pct >= 80 ? 'A' : pct >= 70 ? 'B' : pct >= 60 ? 'C' : pct >= 50 ? 'D' : 'F';
      return db.runSql(`INSERT INTO exam_results (admission_no, student_name, father_name, class_name, section, session, exam_name, subject, total_marks, obtained_marks, percentage, grade, exam_date) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`, [Number(r.admission_no), r.student_name, r.father_name || '', r.class_name, r.section || 'A', r.session || '2026-2027', r.exam_name || 'Term Exam', r.subject, tot, obt, pct, grade, r.exam_date || new Date().toISOString().slice(0, 10)]);
    }
    case 'exams:delete':
      return db.runSql("DELETE FROM exam_results WHERE id = ?", [arg]);
    case 'timetable:list':
      return db.queryAll("SELECT * FROM timetable ORDER BY day_of_week, period_no");
    case 'moduleStore:get':
      return db.getModuleStore(arg);
    case 'moduleStore:set':
      return db.setModuleStore(arg?.key, arg?.data);
    case 'timetable:add':
      return db.runSql("INSERT INTO timetable (teacher_name, class_name, section, day_of_week, period_no, subject, time_slot) VALUES (?, ?, ?, ?, ?, ?, ?)", [arg.teacher_name, arg.class_name, arg.section || 'A', arg.day_of_week, Number(arg.period_no), arg.subject, arg.time_slot || '']);
    case 'timetable:delete':
      return db.runSql("DELETE FROM timetable WHERE id = ?", [arg]);
    case 'certificates:list': {
      const search = arg || '';
      if (search) {
        const q = `%${search}%`;
        return db.queryAll("SELECT * FROM certificates WHERE student_name LIKE ? OR CAST(admission_no AS TEXT) LIKE ? ORDER BY id DESC LIMIT 300", [q, q]);
      }
      return db.queryAll("SELECT * FROM certificates ORDER BY id DESC LIMIT 300");
    }
    case 'certificates:issue':
      return db.runSql(`INSERT INTO certificates (cert_no, admission_no, student_name, father_name, class_name, section, dob, reg_no, cert_type, issue_date, remarks, status) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'Issued')`, [arg.cert_no || ('CERT-' + Date.now().toString().slice(-5)), Number(arg.admission_no), arg.student_name, arg.father_name || '', arg.class_name || '', arg.section || 'A', arg.dob || '', arg.reg_no || '', arg.cert_type || 'School Leaving Certificate', arg.issue_date || new Date().toISOString().slice(0, 10), arg.remarks || '']);
    case 'library:books':
      return db.queryAll("SELECT * FROM library_books ORDER BY id DESC");
    case 'library:addBook': {
      const copies = Number(arg.total_copies) || 1;
      return db.runSql("INSERT INTO library_books (title, author, class_level, total_copies, available_copies, price, remarks) VALUES (?, ?, ?, ?, ?, ?, ?)", [arg.title, arg.author || '', arg.class_level || '', copies, copies, Number(arg.price) || 0, arg.remarks || '']);
    }
    case 'library:issues':
      return db.queryAll("SELECT * FROM book_issues ORDER BY id DESC");
    case 'library:issueBook':
      return db.runBatch(() => {
        db.getDb().run("INSERT INTO book_issues (book_id, book_title, admission_no, student_name, issue_date, due_date, status) VALUES (?, ?, ?, ?, ?, ?, 'Issued')", [arg.book_id, arg.book_title, Number(arg.admission_no), arg.student_name, arg.issue_date || new Date().toISOString().slice(0, 10), arg.due_date || '']);
        db.getDb().run("UPDATE library_books SET available_copies = MAX(0, available_copies - 1) WHERE id = ?", [arg.book_id]);
      });
    case 'library:returnBook':
      return db.runBatch(() => {
        db.getDb().run("UPDATE book_issues SET status='Returned', return_date=? WHERE id=?", [new Date().toISOString().slice(0, 10), arg.issue_id]);
        db.getDb().run("UPDATE library_books SET available_copies = available_copies + 1 WHERE id = ?", [arg.book_id]);
      });
    case 'visitors:list':
      return db.queryAll("SELECT * FROM visitors ORDER BY id DESC LIMIT 200");
    case 'visitors:add':
      return db.runSql("INSERT INTO visitors (visitor_name, phone, nic, visit_to, purpose, visit_date, time_in) VALUES (?, ?, ?, ?, ?, ?, ?)", [arg.visitor_name, arg.phone || '', arg.nic || '', arg.visit_to || '', arg.purpose || '', arg.visit_date || new Date().toISOString().slice(0, 10), arg.time_in || new Date().toTimeString().slice(0, 5)]);
    case 'visitors:checkout':
      return db.runSql("UPDATE visitors SET time_out = ? WHERE id = ?", [new Date().toTimeString().slice(0, 5), arg]);
    case 'expenses:heads':
      return db.queryAll("SELECT * FROM cash_heads ORDER BY head_name");
    case 'expenses:list':
      return db.queryAll("SELECT * FROM expenses ORDER BY id DESC LIMIT 200");
    case 'expenses:add':
      return db.runSql("INSERT INTO expenses (voucher_no, head_name, description, amount, expense_date, paid_to, payment_method) VALUES (?, ?, ?, ?, ?, ?, ?)", [arg.voucher_no || ('V-' + Date.now().toString().slice(-5)), arg.head_name, arg.description || '', Number(arg.amount) || 0, arg.expense_date || new Date().toISOString().slice(0, 10), arg.paid_to || '', arg.payment_method || 'Cash']);
    case 'formFields:get': {
      const config = db.queryOne("SELECT * FROM form_field_config WHERE id = 1") || {
        bank_account_no: '',
        session_start_month: 'March',
        month_language: 'English',
      };
      const rows = db.queryAll("SELECT * FROM form_fields ORDER BY sr_no ASC");
      return { config, rows };
    }
    case 'formFields:save': {
      const { config, rows } = arg;
      return db.runBatch(() => {
        db.getDb().run(
          "UPDATE form_field_config SET bank_account_no=?, session_start_month=?, month_language=? WHERE id=1",
          [config.bank_account_no || '', config.session_start_month || 'March', config.month_language || 'English']
        );
        for (const r of rows) {
          db.getDb().run(
            `INSERT INTO form_fields (
              sr_no, session_name, level_name, gender, status, designation, dep_board,
              medium, blood_group, religion, condition_val, last_date_of_fee, fine_per_day,
              banks_copy, school_copy, student_copy, currency, slip_record, show_fee_status,
              board_name, school_code, student_addresses
            ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
            ON CONFLICT(sr_no) DO UPDATE SET
              session_name=excluded.session_name, level_name=excluded.level_name, gender=excluded.gender,
              status=excluded.status, designation=excluded.designation, dep_board=excluded.dep_board,
              medium=excluded.medium, blood_group=excluded.blood_group, religion=excluded.religion,
              condition_val=excluded.condition_val, last_date_of_fee=excluded.last_date_of_fee,
              fine_per_day=excluded.fine_per_day, banks_copy=excluded.banks_copy,
              school_copy=excluded.school_copy, student_copy=excluded.student_copy,
              currency=excluded.currency, slip_record=excluded.slip_record,
              show_fee_status=excluded.show_fee_status, board_name=excluded.board_name,
              school_code=excluded.school_code, student_addresses=excluded.student_addresses`,
            [
              r.sr_no, r.session_name || '', r.level_name || '', r.gender || '', r.status || '',
              r.designation || '', r.dep_board || '', r.medium || '', r.blood_group || '',
              r.religion || '', r.condition_val || '', Number(r.last_date_of_fee) || 10,
              Number(r.fine_per_day) || 0, r.banks_copy || '', r.school_copy || '',
              r.student_copy || '', r.currency || 'Rs.', r.slip_record || '',
              r.show_fee_status || '', r.board_name || '', r.school_code || '', r.student_addresses || ''
            ]
          );
        }
        return { saved: true };
      });
    }
    case 'pos:payUdhar':
      return moduleQueries.payPosUdhar(db, arg);
    case 'medical:get':
      return moduleQueries.getMedicalHistory(db, arg);
    case 'medical:save':
      return moduleQueries.saveMedicalHistory(db, arg);
    case 'calendar:list':
      return moduleQueries.listCalendar(db);
    case 'calendar:add':
      return moduleQueries.addCalendar(db, arg);
    case 'calendar:delete':
      return moduleQueries.deleteCalendar(db, arg);
    case 'classBooks:list':
      return moduleQueries.listClassBooks(db, arg || {});
    case 'classBooks:add':
      return moduleQueries.addClassBook(db, arg);
    case 'classBooks:delete':
      return moduleQueries.deleteClassBook(db, arg);
    case 'pos:listSales':
      return moduleQueries.listPosSales(db);
    case 'pos:listUdharPayments':
      return moduleQueries.listUdharPayments(db);
    case 'pos:createSale':
      return moduleQueries.createPosSale(db, arg);
    case 'defineFee:get':
      return moduleQueries.getDefineFee(db);
    case 'defineFee:save':
      return moduleQueries.saveDefineFee(db, arg);
    case 'feeBills:getSettings':
      return feeBillQueries.getFeeBillSettings(db);
    case 'feeBills:saveSettings':
      return feeBillQueries.saveFeeBillSettings(db, arg);
    case 'feeBills:listDetailed':
      return feeBillQueries.listFeeBillsDetailed(db, arg);
    case 'feeBills:saveBatch':
      return feeBillQueries.saveFeeBillsBatch(db, arg);
    case 'feeBills:history':
      return feeBillQueries.getStudentPaymentHistory(db, arg.admission_no, arg.session);
    case 'feeBills:historyBatch':
      return feeBillQueries.getStudentsPaymentHistoryBatch(db, arg.admission_nos, arg.session);
    case 'feeBills:makeNewMonth':
      return feeBillQueries.makeNewMonthTerm(db, arg);
    case 'feeBills:redoMonth':
      return feeBillQueries.redoMonthTerm(db, arg);
    case 'feeBills:revertMonth':
      return feeBillQueries.revertMonthTerm(db, arg);
    case 'feeBills:makeBulkAdvance':
      return feeBillQueries.makeBulkAdvanceMonths(db, arg);
    case 'feeBills:prevMonthBalances':
      return feeBillQueries.getPreviousMonthBillsMap(db, arg.prev_month, arg.session);
    case 'feeBills:linkFamily':
      return feeBillQueries.linkFamilySiblings(db, arg || {});
    case 'feeBills:autoLinkSiblings':
      return feeBillQueries.autoLinkSiblingsByParent(db);
    case 'fees:familyReport':
      return feeBillQueries.getFamilyFeeReport(db, arg || {});
    case 'fees:lookupFamilyDues':
      return feeBillQueries.lookupFamilyDues(db, arg || {});
    case 'fees:collectFamilyPayment':
      return feeBillQueries.collectFamilyFeePayment(db, arg || {});
    case 'ledger:reverseReceipt':
      return ledgerService.reverseReceiptTransaction(db, arg.id, arg.reason, arg.actor_id);
    case 'ledger:editReceipt':
      return ledgerService.editReceiptTransaction(db, arg || {});
    case 'examSettings:getSubjects':
      return examQueries.getExamSubjects(db, arg || {});
    case 'examSettings:saveSubjects':
      return examQueries.saveExamSubjects(db, arg || {});
    case 'examSettings:getRemarks':
      return examQueries.getExamRemarksBank(db);
    case 'examSettings:saveRemarks':
      return examQueries.saveExamRemarksBank(db, arg || []);
    case 'examSettings:getGrading':
      return examQueries.getExamGradingRules(db);
    case 'examSettings:saveGrading':
      return examQueries.saveExamGradingRules(db, arg || []);
    case 'examSettings:getDatesheet':
      return examQueries.getExamDatesheet(db, arg || {});
    case 'examSettings:saveDatesheet':
      return examQueries.saveExamDatesheet(db, arg || {});
    case 'examSettings:listAllDatesheets':
      return examQueries.listAllDatesheets(db, arg || {});
    case 'examGrid:get':
      return examQueries.getExamMarksGrid(db, arg || {});
    case 'examGrid:save':
      return examQueries.saveExamMarksGrid(db, arg || {});
    case 'examGrid:allSession':
      return examQueries.getAllSessionMarks(db, arg || {});
    case 'examConduct:get':
      return examQueries.getConductAssessment(db, arg || {});
    case 'examConduct:save':
      return examQueries.saveConductAssessment(db, arg || {});
    case 'attMonthly:getStudents':
      return attendanceQueries.getMonthlyStudentAttendance(db, arg || {});
    case 'attMonthly:saveStudents':
      return attendanceQueries.saveMonthlyStudentAttendance(db, arg || {});
    case 'attMonthly:getStaff':
      return attendanceQueries.getMonthlyStaffAttendance(db, arg || {});
    case 'attMonthly:saveStaff':
      return attendanceQueries.saveMonthlyStaffAttendance(db, arg || {});
    case 'ledger:reconciliationSummary':
      return ledgerService.getReconciliationSummary(db, arg || {});
    case 'ledger:studentKhata':
      return ledgerService.getStudentKhata(db, arg || {});
    case 'voucherSets:preview':
      return voucherSetsService.previewSetFeeBill(db, arg || {});
    case 'voucherSets:generate':
      return voucherSetsService.generateSetFeeBill(db, arg || {});
    case 'voucherSets:find':
      return voucherSetsService.findVoucherSets(db, arg || {});
    case 'voucherSets:detail':
      return voucherSetsService.getVoucherSetDetail(db, arg || {});
    case 'voucherSets:previewAllocation':
      return voucherSetsService.previewSetAllocation(db, arg || {});
    case 'voucherSets:collect':
      return voucherSetsService.collectSetPayment(db, arg || {});
    case 'voucherSets:collectFamily':
      return voucherSetsService.collectFamilySetPayment(db, arg || {});
    case 'voucherSets:byStudent':
      return voucherSetsService.getStudentVoucherSets(db, arg || {});
    case 'pdf:issueDocument':
      return ledgerService.issuePdfDocument(db, arg || {});
    case 'pdf:logCirculation':
      return ledgerService.logPdfCirculation(db, arg || {});
    case 'system:getAppVersion': {
      const pkg = JSON.parse(fs.readFileSync(path.join(appRoot, 'package.json'), 'utf8'));
      return { version: pkg.version || '1.0.0', isPackaged: false, updateState: { status: 'idle', version: pkg.version || '1.0.0' } };
    }
    case 'system:checkForUpdates': {
      const pkg = JSON.parse(fs.readFileSync(path.join(appRoot, 'package.json'), 'utf8'));
      const curVer = pkg.version || '1.0.0';
      return fetch('https://api.github.com/repos/dotnewmail-commits/School-Management-Pro/releases/latest', {
        headers: { 'User-Agent': 'School-Management-Pro' },
      })
        .then(async (r) => {
          if (!r.ok) throw new Error('GitHub check failed');
          const data = await r.json();
          const latest = String(data.tag_name || '').replace(/^v/i, '') || curVer;
          const isNewer = latest !== curVer;
          return {
            status: isNewer ? 'available' : 'not-available',
            version: curVer,
            latestVersion: latest,
            message: isNewer ? `New release v${latest} is available on GitHub!` : `You are up to date (v${curVer}).`,
          };
        })
        .catch(() => ({
          status: 'not-available',
          version: curVer,
          latestVersion: curVer,
          message: `Current version v${curVer} (connected to dotnewmail-commits/School-Management-Pro).`,
        }));
    }
    case 'system:installUpdate':
      return { ok: false };
    case 'system:getDataFolder':
      return {
        dataRoot: appRoot,
        dbPath: db.getDbPath(),
        dailyDir: db.getDailyDir(),
        isCustom: false,
      };
    case 'system:chooseDataFolder':
      return { canceled: true };
    case 'system:backupNow': {
      return db.backupNow();
    }
    case 'system:getBackupHealth': {
      return {
        local: db.getBackupHealth(),
        gdrive: {
          enabled: false,
          driveFolderPath: '',
          branchName: 'Main Branch',
          autoBackupOnClose: true,
          keepDays: 30,
          lastBackupAt: '',
          lastBackupFile: '',
          lastBackupSize: 0,
          lastStatus: '',
          lastError: '',
        },
      };
    }
    case 'system:runSafeRestoreTest': {
      const result = await db.runSafeRestoreTest(arg || {});
      return {
        ok: result.status === 'pass',
        result,
        health: db.getBackupHealth(),
      };
    }
    case 'system:backupToWhatsApp': {
      const snap = db.backupNow();
      return { ok: true, filePath: snap.dailyPath, waWebUrl: 'https://web.whatsapp.com' };
    }
    case 'system:backupToGmail': {
      const snap = db.backupNow();
      return { ok: true, filePath: snap.dbPath };
    }
    case 'system:getGoogleDriveBackup': {
      return {
        config: {
          enabled: false,
          driveFolderPath: '',
          branchName: 'Main Branch',
          autoBackupOnClose: true,
          keepDays: 30,
          lastBackupAt: '',
          lastBackupFile: '',
          lastBackupSize: 0,
          lastStatus: '',
          lastError: '',
        },
        detectedDrives: [],
      };
    }
    case 'system:saveGoogleDriveBackupConfig':
      return { ok: true, config: payload || {}, detectedDrives: [] };
    case 'system:chooseGoogleDriveFolder':
      return { canceled: true };
    case 'system:backupToGoogleDrive':
      return { ok: false, error: 'Google Drive folder backup is available in the installed Desktop app (.exe).' };
    case 'system:openGoogleDriveFolder':
      return { ok: true, opened: 'web' };
    case 'system:restoreFromGoogleDrive':
      return { canceled: true };
    case 'googleAuth:getState':
      return {
        configured: true,
        connected: false,
        user: null,
        branchName: 'Main Branch',
        autoBackupOnClose: true,
        allowedEmails: '',
        lastBackupAt: '',
        lastBackupFile: '',
        lastBackupSize: 0,
        lastStatus: '',
        lastError: '',
      };
    case 'googleAuth:signIn':
      throw new Error('Google Sign-In is available in the installed Desktop App (.exe).');
    case 'googleAuth:signOut':
    case 'googleAuth:saveConfig':
      return {
        configured: true,
        connected: false,
        user: null,
        branchName: arg?.branchName || 'Main Branch',
        autoBackupOnClose: arg?.autoBackupOnClose !== false,
        allowedEmails: arg?.allowedEmails || '',
        lastBackupAt: '',
        lastBackupFile: '',
        lastBackupSize: 0,
        lastStatus: '',
        lastError: '',
      };
    case 'googleAuth:backupNow':
      return { ok: false, error: 'Google Drive Cloud Backup is available in the installed Desktop App (.exe).' };
    case 'googleAuth:listBackups':
      return [];
    case 'googleAuth:restoreBackup':
      throw new Error('Google Drive Restore is available in the installed Desktop App (.exe).');
    case 'googleAuth:checkNewerRemote':
      return { hasNewer: false };
    case 'googleAuth:acquireSessionLock':
    case 'googleAuth:heartbeatSessionLock':
    case 'googleAuth:releaseSessionLock':
      return { ok: true, skipped: true };
    case 'system:restoreBackup':
      return { canceled: true };
    case 'system:restoreBackupBuffer': {
      const b64 = String(arg?.base64 || '').replace(/^data:[^;]+;base64,/, '');
      const buf = Buffer.from(b64, 'base64');
      return db.restoreFromBuffer(buf);
    }
    case 'sscReg:get':
      return feeBillQueries.getSscRegistration(db, arg);
    case 'sscReg:save':
      return feeBillQueries.saveSscRegistration(db, arg);
    case 'system:wipeAllData':
      return feeBillQueries.wipeAllOperationalData(db, arg?.pin, appRoot);
    case 'infinity:getConfig':
      return infinityFree.loadConfig(appRoot);
    case 'infinity:saveConfig':
      return infinityFree.saveConfig(appRoot, arg);
    case 'infinity:deploySync':
      return infinityFree.deployAndSyncPortal(db, appRoot, arg);
    case 'infinity:pullAttendance':
      return infinityFree.pullTeacherAttendance(db, appRoot, arg);
    default:
      throw new Error(`Unknown channel: ${channel}`);
  }
}

const PORTAL_SYNC_CHANNELS = new Set([
  'fees:collect',
  'fees:deleteTransaction',
  'fees:generateMonthlyBills',
  'feeBills:saveBatch',
  'feeBills:makeNewMonth',
  'ledger:reverseReceipt',
  'ledger:editReceipt',
  'students:create',
  'students:update',
  'students:delete',
  'students:promote',
  'attendance:save',
  'attMonthly:saveStudents',
  'examMarks:saveGrid',
]);

async function start() {
  await db.initDatabase(appRoot);
  infinityFree.startAutoAttendancePull(db, appRoot);
  const server = http.createServer((req, res) => {
    if (req.method === 'GET' && req.url.startsWith('/api/photo/')) {
      const admNo = req.url.slice('/api/photo/'.length).split('?')[0];
      const row = db.queryOne('SELECT photo_path FROM students WHERE admission_no = ?', [Number(admNo)]);
      const candidates = [
        row?.photo_path,
        path.join(appRoot, 'data', 'photos', `student${admNo}.jpg`),
        `d:\\688\\pictures\\student${admNo}.jpg`,
      ].filter(Boolean);
      for (const p of candidates) {
        if (fs.existsSync(p)) {
          res.setHeader('Content-Type', 'image/jpeg');
          fs.createReadStream(p).pipe(res);
          return;
        }
      }
      res.statusCode = 404;
      res.end();
      return;
    }
    if (req.method === 'GET' && req.url.startsWith('/api/asset/')) {
      const name = path.basename(req.url.slice('/api/asset/'.length).split('?')[0]);
      const p = path.join(appRoot, 'data', 'assets', name);
      if (fs.existsSync(p)) {
        const ext = path.extname(name).toLowerCase();
        res.setHeader('Content-Type', ext === '.png' ? 'image/png' : ext === '.svg' ? 'image/svg+xml' : 'image/jpeg');
        res.setHeader('Cache-Control', 'no-store');
        fs.createReadStream(p).pipe(res);
        return;
      }
      res.statusCode = 404;
      res.end();
      return;
    }
    res.setHeader('Content-Type', 'application/json');
    if (req.method === 'POST' && req.url.startsWith('/api/')) {
      const channel = decodeURIComponent(req.url.slice(5));
      let body = '';
      req.on('data', (chunk) => { body += chunk; });
      req.on('end', async () => {
        try {
          const parsed = body ? JSON.parse(body) : {};
          const result = await handleChannel(channel, parsed.arg);
          if (PORTAL_SYNC_CHANNELS.has(channel)) {
            infinityFree.schedulePortalSync(db, appRoot);
          }
          res.end(JSON.stringify({ ok: true, data: result }));
        } catch (err) {
          res.statusCode = 500;
          res.end(JSON.stringify({ ok: false, error: err.message }));
        }
      });
    } else {
      res.statusCode = 404;
      res.end(JSON.stringify({ ok: false, error: 'Not found' }));
    }
  });
  server.listen(PORT, '127.0.0.1', () => {
    console.log(`Preview SQLite API server listening on http://127.0.0.1:${PORT}`);
    infinityFree.startAutoAttendancePull(db, appRoot, 20000);
  });
}

start();

function getMedicalHistory(db, admNo) {
  return db.queryOne('SELECT * FROM student_medical_history WHERE admission_no = ?', [Number(admNo)]) || null;
}

function saveMedicalHistory(db, m) {
  return db.runSql(
    `INSERT INTO student_medical_history (
      admission_no, illness_contact_name, illness_home_tel, illness_work_tel,
      em1_name, em1_tel, em1_mobile, em2_name, em2_tel, em2_mobile,
      chicken_pox, mumps, epilepsy, diabetes, asthma, blood_diseases,
      eczema, rheumatic_fever, speech_problems, no_problem,
      has_chronic, chronic_details, family_tb, family_epilepsy,
      family_diabetes, family_others, note, record_date, signature
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    ON CONFLICT(admission_no) DO UPDATE SET
      illness_contact_name=excluded.illness_contact_name, illness_home_tel=excluded.illness_home_tel,
      illness_work_tel=excluded.illness_work_tel, em1_name=excluded.em1_name, em1_tel=excluded.em1_tel,
      em1_mobile=excluded.em1_mobile, em2_name=excluded.em2_name, em2_tel=excluded.em2_tel,
      em2_mobile=excluded.em2_mobile, chicken_pox=excluded.chicken_pox, mumps=excluded.mumps,
      epilepsy=excluded.epilepsy, diabetes=excluded.diabetes, asthma=excluded.asthma,
      blood_diseases=excluded.blood_diseases, eczema=excluded.eczema, rheumatic_fever=excluded.rheumatic_fever,
      speech_problems=excluded.speech_problems, no_problem=excluded.no_problem,
      has_chronic=excluded.has_chronic, chronic_details=excluded.chronic_details,
      family_tb=excluded.family_tb, family_epilepsy=excluded.family_epilepsy,
      family_diabetes=excluded.family_diabetes, family_others=excluded.family_others,
      note=excluded.note, record_date=excluded.record_date, signature=excluded.signature`,
    [
      Number(m.admission_no), m.illness_contact_name || '', m.illness_home_tel || '', m.illness_work_tel || '',
      m.em1_name || '', m.em1_tel || '', m.em1_mobile || '', m.em2_name || '', m.em2_tel || '', m.em2_mobile || '',
      m.chicken_pox ? 1 : 0, m.mumps ? 1 : 0, m.epilepsy ? 1 : 0, m.diabetes ? 1 : 0, m.asthma ? 1 : 0,
      m.blood_diseases ? 1 : 0, m.eczema ? 1 : 0, m.rheumatic_fever ? 1 : 0, m.speech_problems ? 1 : 0,
      m.no_problem ? 1 : 0, m.has_chronic || 'No', m.chronic_details || '', m.family_tb || '',
      m.family_epilepsy || '', m.family_diabetes || '', m.family_others || '', m.note || '',
      m.record_date || new Date().toISOString().slice(0, 10), m.signature || ''
    ]
  );
}

function listCalendar(db) {
  return db.queryAll('SELECT * FROM academic_calendar ORDER BY id DESC');
}

function addCalendar(db, c) {
  const days = Number(c.days_count) || 30;
  const leaves = Number(c.total_leaves) || 0;
  const working = Math.max(0, days - leaves);
  return db.runSql(
    `INSERT INTO academic_calendar (
      session, month_name, year_val, days_count, events, events_total,
      vacations, vacations_total, celebration, celebration_total, total_leaves, working_days
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    [
      c.session || '2026-2027', c.month_name, c.year_val || '2026', days,
      c.events || '', Number(c.events_total) || 0, c.vacations || '', Number(c.vacations_total) || 0,
      c.celebration || '', Number(c.celebration_total) || 0, leaves, working
    ]
  );
}

function deleteCalendar(db, id) {
  return db.runSql('DELETE FROM academic_calendar WHERE id = ?', [Number(id)]);
}

function listClassBooks(db, { class_name, session }) {
  let sql = 'SELECT * FROM class_books_list WHERE 1=1';
  const params = [];
  if (class_name && class_name !== 'All') { sql += ' AND class_name = ?'; params.push(class_name); }
  if (session && session !== 'All') { sql += ' AND session = ?'; params.push(session); }
  sql += ' ORDER BY id ASC';
  return db.queryAll(sql, params);
}

function addClassBook(db, b) {
  return db.runSql(
    'INSERT INTO class_books_list (class_name, session, subject, book_name, author_name, copies, remarks) VALUES (?, ?, ?, ?, ?, ?, ?)',
    [b.class_name, b.session || '2025-2026', b.subject || '', b.book_name, b.author_name || '', Number(b.copies) || 1, b.remarks || '']
  );
}

function deleteClassBook(db, id) {
  return db.runSql('DELETE FROM class_books_list WHERE id = ?', [Number(id)]);
}

function listPosSales(db) {
  return db.queryAll('SELECT * FROM pos_sales ORDER BY id DESC LIMIT 300');
}

function listUdharPayments(db) {
  return db.queryAll('SELECT * FROM pos_udhar_payments ORDER BY id DESC LIMIT 300');
}

function createPosSale(db, sale) {
  return db.runBatch(() => {
    const items = Array.isArray(sale.items) ? sale.items : [];
    const subtotal = items.reduce((sum, it) => sum + (Number(it.qty) || 0) * (Number(it.price) || 0), 0);
    const discount = Math.max(0, Number(sale.discount) || 0);
    const grandTotal = Math.max(0, subtotal - discount);
    const paidAmount = Math.max(0, Number(sale.paid_amount) || 0);
    const udharBalance = Math.max(0, grandTotal - paidAmount);
    const inv = sale.invoice_no || ('POS-' + Date.now().toString().slice(-6));
    const saleDate = sale.sale_date || new Date().toISOString().slice(0, 10);

    db.getDb().run(
      `INSERT INTO pos_sales (
        invoice_no, sale_date, customer_name, admission_no, phone, items_json,
        subtotal, discount, grand_total, paid_amount, udhar_balance, payment_method, notes
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        inv, saleDate, sale.customer_name || 'Walk-in Customer', Number(sale.admission_no) || 0,
        sale.phone || '', JSON.stringify(items), subtotal, discount, grandTotal,
        paidAmount, udharBalance, sale.payment_method || (udharBalance > 0 ? 'Udhar' : 'Cash'),
        sale.notes || ''
      ]
    );

    for (const it of items) {
      if (it.book_id) {
        db.getDb().run(
          'UPDATE library_books SET available_copies = MAX(0, available_copies - ?) WHERE id = ?',
          [Number(it.qty) || 0, Number(it.book_id)]
        );
      }
    }

    return { invoice_no: inv, subtotal, discount, grand_total: grandTotal, paid_amount: paidAmount, udhar_balance: udharBalance };
  });
}

function payPosUdhar(db, { sale_id, amount, note }) {
  return db.runBatch(() => {
    const sale = db.queryOne('SELECT * FROM pos_sales WHERE id = ?', [Number(sale_id)]);
    if (!sale) throw new Error('Sale not found');
    const payAmt = Math.min(Number(sale.udhar_balance) || 0, Math.max(0, Number(amount) || 0));
    const newPaid = (Number(sale.paid_amount) || 0) + payAmt;
    const newBal = Math.max(0, (Number(sale.grand_total) || 0) - newPaid);
    const today = new Date().toISOString().slice(0, 10);

    db.getDb().run('UPDATE pos_sales SET paid_amount = ?, udhar_balance = ? WHERE id = ?', [newPaid, newBal, Number(sale_id)]);
    db.getDb().run(
      'INSERT INTO pos_udhar_payments (sale_id, invoice_no, customer_name, pay_date, amount, note) VALUES (?, ?, ?, ?, ?, ?)',
      [Number(sale_id), sale.invoice_no, sale.customer_name, today, payAmt, note || 'Udhar recovery']
    );
    return { new_balance: newBal };
  });
}

function getDefineFee(db) {
  const config = db.queryOne('SELECT * FROM define_fee_config WHERE id = 1') || { bank_account_no: '', vat_reg_no: '' };
  const rows = db.queryAll('SELECT * FROM define_fee ORDER BY sr_no ASC');
  return { config, rows };
}

function saveDefineFee(db, { config, rows }) {
  return db.runBatch(() => {
    db.getDb().run('UPDATE define_fee_config SET bank_account_no=?, vat_reg_no=? WHERE id=1', [config.bank_account_no || '', config.vat_reg_no || '']);
    for (const r of rows) {
      db.getDb().run(
        `INSERT INTO define_fee (sr_no, class_name, tuition_fee, discount_subsidy, admission_fee, annual_exam_charges, annual_science_charges, late_fee_fine)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?)
         ON CONFLICT(sr_no) DO UPDATE SET
           class_name=excluded.class_name, tuition_fee=excluded.tuition_fee, discount_subsidy=excluded.discount_subsidy,
           admission_fee=excluded.admission_fee, annual_exam_charges=excluded.annual_exam_charges,
           annual_science_charges=excluded.annual_science_charges, late_fee_fine=excluded.late_fee_fine`,
        [Number(r.sr_no), r.class_name || '', Number(r.tuition_fee) || 0, Number(r.discount_subsidy) || 0, Number(r.admission_fee) || 0, Number(r.annual_exam_charges) || 0, Number(r.annual_science_charges) || 0, Number(r.late_fee_fine) || 0]
      );
      if (r.class_name) {
        db.getDb().run('UPDATE classes SET monthly_fee = ? WHERE class_name = ?', [Number(r.tuition_fee) || 0, r.class_name]);
      }
    }
    return { saved: true };
  });
}

module.exports = {
  getMedicalHistory,
  saveMedicalHistory,
  listCalendar,
  addCalendar,
  deleteCalendar,
  listClassBooks,
  addClassBook,
  deleteClassBook,
  listPosSales,
  listUdharPayments,
  createPosSale,
  payPosUdhar,
  getDefineFee,
  saveDefineFee,
};

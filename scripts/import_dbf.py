"""
DBF to SQLite Migration Script for School Management Pro
Reads Visual FoxPro (.dbf) tables from d:\\688\\data\\2026-2027
and creates a clean relational SQLite database at data/school.db.
"""
import os
import sys
import struct
import sqlite3
import datetime
import shutil

DBF_DIR = sys.argv[1] if len(sys.argv) > 1 else r"d:\688\data\2026-2027"
PIC_DIR = r"d:\688\pictures"
PROJECT_DIR = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
DATA_DIR = os.path.join(PROJECT_DIR, "data")
DB_PATH = os.path.join(DATA_DIR, "school.db")


def parse_vfp_datetime(raw_bytes):
    if not raw_bytes or len(raw_bytes) < 8:
        return ""
    julian_day, ms = struct.unpack("<II", raw_bytes[:8])
    if julian_day == 0 or julian_day < 1721426:
        return ""
    try:
        # Julian day 2440588 == 1970-01-01
        days_since_epoch = julian_day - 2440588
        dt = datetime.datetime(1970, 1, 1) + datetime.timedelta(days=days_since_epoch, milliseconds=ms)
        if 1900 <= dt.year <= 2100:
            return dt.strftime("%Y-%m-%d")
    except Exception:
        pass
    return ""


def parse_dbf_date(raw_str):
    s = raw_str.strip()
    if len(s) == 8 and s.isdigit():
        return f"{s[0:4]}-{s[4:6]}-{s[6:8]}"
    return ""


def to_num(val, default=0.0):
    if val is None:
        return default
    s = str(val).strip()
    if not s:
        return default
    try:
        return float(s)
    except ValueError:
        return default


def to_int(val, default=0):
    return int(round(to_num(val, default)))


def read_dbf(path):
    if not os.path.exists(path):
        return []
    rows = []
    with open(path, "rb") as fp:
        hdr = fp.read(32)
        if len(hdr) < 32:
            return []
        num_recs = struct.unpack("<I", hdr[4:8])[0]
        hdr_len, rec_len = struct.unpack("<HH", hdr[8:12])
        if num_recs > 1000000:
            return []
        fields = []
        while True:
            fd = fp.read(32)
            if len(fd) < 32 or fd[0] == 0x0D:
                break
            fname = fd[:11].split(b"\x00")[0].decode("ascii", "ignore").upper()
            ftype = chr(fd[11])
            flen = fd[16]
            fields.append((fname, ftype, flen))

        fp.seek(hdr_len)
        for _ in range(num_recs):
            rec = fp.read(rec_len)
            if not rec or len(rec) < rec_len:
                break
            if rec[0] == 0x2A:  # deleted record
                continue
            row = {}
            offset = 1
            for fname, ftype, flen in fields:
                raw = rec[offset:offset + flen]
                offset += flen
                if ftype == "T":
                    row[fname] = parse_vfp_datetime(raw)
                elif ftype == "D":
                    row[fname] = parse_dbf_date(raw.decode("latin1", "ignore"))
                elif ftype == "L":
                    c = raw.decode("latin1", "ignore").strip().upper()
                    row[fname] = 1 if c in ("T", "Y") else 0
                elif ftype in ("N", "F"):
                    row[fname] = raw.decode("latin1", "ignore").strip()
                elif ftype in ("I",):
                    if len(raw) >= 4:
                        row[fname] = str(struct.unpack("<i", raw[:4])[0])
                    else:
                        row[fname] = "0"
                elif ftype in ("G", "M", "P"):
                    row[fname] = ""
                else:
                    row[fname] = raw.decode("latin1", "ignore").replace("\x00", "").strip()
            rows.append(row)
    return rows


def find_dbf(name):
    p = os.path.join(DBF_DIR, name)
    if os.path.exists(p):
        return p
    for f in os.listdir(DBF_DIR):
        if f.lower() == name.lower():
            return os.path.join(DBF_DIR, f)
    sub = os.path.join(DBF_DIR, "2026-2027")
    if os.path.isdir(sub):
        for f in os.listdir(sub):
            if f.lower() == name.lower():
                return os.path.join(sub, f)
    return None


def create_schema(conn):
    cur = conn.cursor()
    cur.executescript("""
    PRAGMA journal_mode = WAL;

    CREATE TABLE IF NOT EXISTS school_settings (
        id INTEGER PRIMARY KEY CHECK (id = 1),
        school_name TEXT NOT NULL,
        session TEXT NOT NULL,
        address TEXT DEFAULT '',
        phone TEXT DEFAULT '',
        email TEXT DEFAULT '',
        principal_name TEXT DEFAULT '',
        currency TEXT DEFAULT 'PKR'
    );

    CREATE TABLE IF NOT EXISTS classes (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        class_name TEXT NOT NULL,
        section TEXT NOT NULL DEFAULT 'A',
        class_teacher TEXT DEFAULT '',
        monthly_fee REAL DEFAULT 0,
        UNIQUE(class_name, section)
    );

    CREATE TABLE IF NOT EXISTS students (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        admission_no INTEGER UNIQUE NOT NULL,
        sr_no INTEGER DEFAULT 0,
        name TEXT NOT NULL,
        father_name TEXT DEFAULT '',
        mother_name TEXT DEFAULT '',
        class_name TEXT DEFAULT '',
        section TEXT DEFAULT 'A',
        adm_class TEXT DEFAULT '',
        gender TEXT DEFAULT '',
        dob TEXT DEFAULT '',
        adm_date TEXT DEFAULT '',
        b_form_nic TEXT DEFAULT '',
        mobile TEXT DEFAULT '',
        home_tel TEXT DEFAULT '',
        mother_mobile TEXT DEFAULT '',
        address TEXT DEFAULT '',
        occupation TEXT DEFAULT '',
        religion TEXT DEFAULT '',
        caste TEXT DEFAULT '',
        medium TEXT DEFAULT 'English',
        group_name TEXT DEFAULT '',
        family_no TEXT DEFAULT '',
        session TEXT DEFAULT '2026-2027',
        status TEXT DEFAULT 'Active',
        monthly_fee REAL DEFAULT 0,
        photo_path TEXT DEFAULT '',
        notes TEXT DEFAULT ''
    );

    CREATE TABLE IF NOT EXISTS fee_bills (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        admission_no INTEGER NOT NULL,
        student_name TEXT DEFAULT '',
        father_name TEXT DEFAULT '',
        class_name TEXT DEFAULT '',
        section TEXT DEFAULT '',
        month_name TEXT NOT NULL,
        session TEXT DEFAULT '2026-2027',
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
        UNIQUE(admission_no, month_name, session)
    );

    CREATE TABLE IF NOT EXISTS fee_transactions (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        legacy_id INTEGER DEFAULT 0,
        invoice_id TEXT DEFAULT '',
        admission_no INTEGER NOT NULL,
        student_name TEXT DEFAULT '',
        father_name TEXT DEFAULT '',
        class_name TEXT DEFAULT '',
        section TEXT DEFAULT '',
        mobile TEXT DEFAULT '',
        amount REAL NOT NULL DEFAULT 0,
        total REAL DEFAULT 0,
        balance REAL DEFAULT 0,
        payment_method TEXT DEFAULT 'Cash',
        pay_date TEXT DEFAULT '',
        paid_status TEXT DEFAULT 'Paid',
        received_by TEXT DEFAULT 'Admin',
        bank_name TEXT DEFAULT '',
        cheque_no TEXT DEFAULT '',
        note TEXT DEFAULT ''
    );

    CREATE TABLE IF NOT EXISTS student_attendance (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        admission_no INTEGER NOT NULL,
        student_name TEXT DEFAULT '',
        class_name TEXT DEFAULT '',
        section TEXT DEFAULT '',
        att_date TEXT NOT NULL,
        status TEXT NOT NULL DEFAULT 'P',
        remarks TEXT DEFAULT '',
        UNIQUE(admission_no, att_date)
    );

    CREATE TABLE IF NOT EXISTS staff (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        code INTEGER UNIQUE,
        name TEXT NOT NULL,
        father_name TEXT DEFAULT '',
        designation TEXT DEFAULT 'Teacher',
        mobile TEXT DEFAULT '',
        class_assigned TEXT DEFAULT '',
        basic_salary REAL DEFAULT 0,
        joining_date TEXT DEFAULT '',
        status TEXT DEFAULT 'Active'
    );

    CREATE TABLE IF NOT EXISTS staff_attendance (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        staff_id INTEGER NOT NULL,
        staff_name TEXT DEFAULT '',
        att_date TEXT NOT NULL,
        status TEXT NOT NULL DEFAULT 'P',
        remarks TEXT DEFAULT '',
        UNIQUE(staff_id, att_date)
    );

    CREATE TABLE IF NOT EXISTS exam_results (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        admission_no INTEGER NOT NULL,
        student_name TEXT DEFAULT '',
        father_name TEXT DEFAULT '',
        class_name TEXT DEFAULT '',
        section TEXT DEFAULT '',
        session TEXT DEFAULT '2026-2027',
        exam_name TEXT NOT NULL DEFAULT 'Annual Exam',
        subject TEXT NOT NULL,
        total_marks REAL DEFAULT 100,
        obtained_marks REAL DEFAULT 0,
        percentage REAL DEFAULT 0,
        grade TEXT DEFAULT '',
        position TEXT DEFAULT '',
        exam_date TEXT DEFAULT ''
    );

    CREATE TABLE IF NOT EXISTS timetable (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        teacher_name TEXT NOT NULL,
        teacher_code INTEGER DEFAULT 0,
        class_name TEXT DEFAULT '',
        section TEXT DEFAULT '',
        day_of_week TEXT NOT NULL,
        period_no INTEGER NOT NULL,
        subject TEXT DEFAULT '',
        time_slot TEXT DEFAULT ''
    );

    CREATE TABLE IF NOT EXISTS certificates (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        cert_no TEXT DEFAULT '',
        admission_no INTEGER NOT NULL,
        student_name TEXT NOT NULL,
        father_name TEXT DEFAULT '',
        class_name TEXT DEFAULT '',
        section TEXT DEFAULT '',
        dob TEXT DEFAULT '',
        reg_no TEXT DEFAULT '',
        cert_type TEXT DEFAULT 'School Leaving Certificate',
        issue_date TEXT DEFAULT '',
        remarks TEXT DEFAULT '',
        status TEXT DEFAULT 'Issued'
    );

    CREATE TABLE IF NOT EXISTS library_books (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        title TEXT NOT NULL,
        author TEXT DEFAULT '',
        class_level TEXT DEFAULT '',
        total_copies INTEGER DEFAULT 1,
        available_copies INTEGER DEFAULT 1,
        price REAL DEFAULT 0,
        remarks TEXT DEFAULT ''
    );

    CREATE TABLE IF NOT EXISTS book_issues (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        book_id INTEGER NOT NULL,
        book_title TEXT DEFAULT '',
        admission_no INTEGER NOT NULL,
        student_name TEXT DEFAULT '',
        issue_date TEXT NOT NULL,
        due_date TEXT DEFAULT '',
        return_date TEXT DEFAULT '',
        status TEXT DEFAULT 'Issued'
    );

    CREATE TABLE IF NOT EXISTS visitors (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        visitor_name TEXT NOT NULL,
        phone TEXT DEFAULT '',
        nic TEXT DEFAULT '',
        visit_to TEXT DEFAULT '',
        purpose TEXT DEFAULT '',
        visit_date TEXT NOT NULL,
        time_in TEXT DEFAULT '',
        time_out TEXT DEFAULT ''
    );

    CREATE TABLE IF NOT EXISTS cash_heads (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        head_name TEXT NOT NULL UNIQUE,
        category TEXT DEFAULT 'General'
    );

    CREATE TABLE IF NOT EXISTS expenses (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        voucher_no TEXT DEFAULT '',
        head_name TEXT NOT NULL,
        description TEXT DEFAULT '',
        amount REAL NOT NULL DEFAULT 0,
        expense_date TEXT NOT NULL,
        paid_to TEXT DEFAULT '',
        payment_method TEXT DEFAULT 'Cash'
    );
    """)
    conn.commit()


def migrate():
    os.makedirs(DATA_DIR, exist_ok=True)
    if os.path.exists(DB_PATH):
        os.remove(DB_PATH)

    conn = sqlite3.connect(DB_PATH)
    create_schema(conn)
    cur = conn.cursor()

    # 1. School settings from school_h.dbf
    sh_path = find_dbf("school_h.dbf")
    sh_rows = read_dbf(sh_path) if sh_path else []
    sh = sh_rows[0] if sh_rows else {}
    school_name = sh.get("H2", "").strip() or "Native Public High School"
    if school_name.upper() == "NATIVE PUBLIC HIGH S":
        school_name = "Native Public High School"
    phone = " / ".join(p for p in [sh.get("H3", "").strip(), sh.get("H5", "").strip()] if p) or "04236303206"
    principal = sh.get("H4", "").strip() or "Principal"

    # Copy school logo & signature if available
    assets_dir = os.path.join(DATA_DIR, "assets")
    os.makedirs(assets_dir, exist_ok=True)
    for img_name in ("mono.jpg", "sign.jpg"):
        src_img = os.path.join(r"d:\688\images", img_name)
        if os.path.exists(src_img):
            shutil.copy2(src_img, os.path.join(assets_dir, img_name))

    cur.execute("""
        INSERT INTO school_settings (id, school_name, session, address, phone, principal_name, currency)
        VALUES (1, ?, '2026-2027', 'Main Campus', ?, ?, 'PKR')
    """, (school_name, phone, principal))

    # 2. Students from ADMISSION.DBF
    adm_path = find_dbf("ADMISSION.DBF")
    students_rows = read_dbf(adm_path) if adm_path else []
    seen_adm = set()
    class_sec_set = set()
    for r in students_rows:
        adm_no = to_int(r.get("ADMISSION"))
        name = r.get("NAME", "").strip()
        if not adm_no or not name or adm_no in seen_adm:
            continue
        seen_adm.add(adm_no)
        cls = r.get("CLASS", "").strip() or "Unassigned"
        sec = r.get("SECTION", "").strip() or "A"
        class_sec_set.add((cls, sec))

        status = r.get("SOR", "").strip() or "Active"
        if status.lower() not in ("active", "left", "passout", "struck off"):
            status = "Active"

        pic_file = ""
        candidate = os.path.join(PIC_DIR, f"student{adm_no}.jpg")
        if os.path.exists(candidate):
            pic_file = candidate

        monthly_fee = to_num(r.get("TUITION")) or to_num(r.get("FEE")) or to_num(r.get("D_PAID")) or 0.0

        cur.execute("""
            INSERT INTO students (
                admission_no, sr_no, name, father_name, mother_name, class_name, section,
                adm_class, gender, dob, adm_date, b_form_nic, mobile, home_tel, mother_mobile,
                address, occupation, religion, caste, medium, group_name, family_no,
                session, status, monthly_fee, photo_path
            ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
        """, (
            adm_no, to_int(r.get("SR")), name, r.get("FNAME", ""), r.get("MNAME", ""),
            cls, sec, r.get("ADMCLASS", ""), r.get("GENDER", ""), r.get("BIRTH_DATE", ""),
            r.get("ADMDATE", ""), r.get("NIC", ""), r.get("MOBILE", ""), r.get("HOMETEL", ""),
            r.get("MMOBILE", ""), r.get("ADDRESS", ""), r.get("OCCUP", ""), r.get("RELIGION", ""),
            r.get("CAST", ""), r.get("MEDIUM", "") or "English", r.get("GROUP", ""),
            r.get("FAMILY", ""), r.get("SESSION", "") or "2026-2027", status,
            monthly_fee, pic_file
        ))

    # 3. Classes & Sections from m_section.dbf + students
    sec_path = find_dbf("m_section.dbf")
    if sec_path:
        for r in read_dbf(sec_path):
            cls = r.get("CLASS", "").strip()
            sec = r.get("SECTION", "").strip() or "A"
            if cls:
                class_sec_set.add((cls, sec))
                cur.execute("""
                    INSERT OR IGNORE INTO classes (class_name, section, class_teacher)
                    VALUES (?, ?, ?)
                """, (cls, sec, r.get("S_TEACHER", "")))

    for cls, sec in sorted(class_sec_set):
        cur.execute("INSERT OR IGNORE INTO classes (class_name, section) VALUES (?, ?)", (cls, sec))

    # 4. Fee Transactions from TRANSACTIONS.DBF
    tx_path = find_dbf("TRANSACTIONS.DBF")
    if tx_path:
        for r in read_dbf(tx_path):
            adm_no = to_int(r.get("ADMISSION"))
            amt = to_num(r.get("AMOUNT"))
            if not adm_no and amt == 0:
                continue
            cur.execute("""
                INSERT INTO fee_transactions (
                    legacy_id, invoice_id, admission_no, student_name, father_name,
                    class_name, section, mobile, amount, total, balance,
                    payment_method, pay_date, paid_status, received_by,
                    bank_name, cheque_no, note
                ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
            """, (
                to_int(r.get("ID")), r.get("INVOICE_ID", ""), adm_no,
                r.get("NAME", ""), r.get("FNAME", ""), r.get("CLASS", ""), r.get("SECTION", ""),
                r.get("MOBILE", ""), amt, to_num(r.get("TOTAL")), to_num(r.get("BALANCE")),
                r.get("PAYMENT_M", "") or "Cash", r.get("PAY_DATE", "") or "2026-01-01",
                r.get("PAID_STATU", "") or "Paid", r.get("REC_BY", "") or "Admin",
                r.get("BANK_NAME", ""), r.get("CHEQUE_NO", ""), r.get("NOTE", "")
            ))

    # 5. Fee Bills from FEEBILL.DBF
    fb_path = find_dbf("FEEBILL.DBF")
    if fb_path:
        for r in read_dbf(fb_path):
            adm_no = to_int(r.get("ADMISSION"))
            if not adm_no:
                continue
            month_name = r.get("MONTH", "").strip() or "February"
            session = r.get("SESSION", "").strip() or "2026-2027"
            # Sum monthly fee components if present
            tuition = to_num(r.get("FEB1")) or to_num(r.get("JAN1")) or to_num(r.get("APR1")) or 2000.0
            arrears = to_num(r.get("FEB_B")) or to_num(r.get("APR_B")) or 0.0
            total = tuition + arrears
            cur.execute("""
                INSERT OR IGNORE INTO fee_bills (
                    admission_no, student_name, father_name, class_name, section,
                    month_name, session, tuition_fee, arrears, total_amount,
                    paid_amount, balance, issue_date, due_date, status
                ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
            """, (
                adm_no, r.get("NAME", ""), r.get("FNAME", ""), r.get("CLASS", ""),
                r.get("SECTION", "") or "A", month_name, session, tuition, arrears,
                total, 0.0, total, r.get("IDATE", "") or "2026-02-01",
                r.get("DDATE", "") or "2026-02-10", "Unpaid"
            ))

    # 6. Staff from teacher_det.DBF & SALARY.DBF
    seen_tea = set()
    staff_idx = 0
    for dbf_name in ("teacher_det.DBF", "SALARY.DBF"):
        tea_path = find_dbf(dbf_name)
        if not tea_path:
            continue
        for r in read_dbf(tea_path):
            name = r.get("NAME", "").strip()
            if not name or name.lower() in seen_tea:
                continue
            seen_tea.add(name.lower())
            staff_idx += 1
            code = to_int(r.get("CODE")) or (1000 + staff_idx)
            mobile = r.get("MOBILE", "").strip() or r.get("MOBILE1", "").strip()
            cur.execute("""
                INSERT OR IGNORE INTO staff (
                    code, name, father_name, designation, mobile, class_assigned, status
                ) VALUES (?, ?, ?, ?, ?, ?, ?)
            """, (
                code, name, r.get("FNAME", ""), r.get("DES", "") or "Teacher",
                mobile, r.get("CLASS", ""), r.get("CONDITION", "") or "Active"
            ))

    # 7. Student Attendance sample from attendance.DBF (D1..D31 for latest month)
    att_path = find_dbf("attendance.DBF")
    if att_path:
        for r in read_dbf(att_path):
            adm_no = to_int(r.get("ADMISSION"))
            if not adm_no:
                continue
            for day in range(1, 32):
                val = r.get(f"D{day}", "").strip().upper()
                if val in ("P", "A", "L", "H"):
                    att_date = f"2026-02-{day:02d}"
                    cur.execute("""
                        INSERT OR IGNORE INTO student_attendance (
                            admission_no, student_name, class_name, section, att_date, status
                        ) VALUES (?, ?, ?, ?, ?, ?)
                    """, (
                        adm_no, r.get("NAME", ""), r.get("CLASS", ""),
                        r.get("SECTION", "") or "A", att_date, val
                    ))

    # 8. Exam Results from reports.DBF
    rep_path = find_dbf("reports.DBF")
    if rep_path:
        subj_map = [
            ("S1", "ENGA", "TENGA"),
            ("S2", "URDUA", "TURDUA"),
            ("S3", "MATHSARI", "TMATHSARI"),
            ("S4", "ISLAM", "TISLAM"),
            ("S5", "SCGEN", "TSCGEN"),
            ("S6", "SSTGEO", "TSSTGEO"),
        ]
        for r in read_dbf(rep_path):
            adm_no = to_int(r.get("ADMISSION"))
            if not adm_no:
                continue
            for s_col, obt_col, tot_col in subj_map:
                subj = r.get(s_col, "").strip()
                if not subj:
                    continue
                tot = to_num(r.get(tot_col), 50) or 50
                obt = to_num(r.get(obt_col), 0)
                pct = round((obt / tot) * 100, 1) if tot > 0 else 0
                grade = "A+" if pct >= 90 else "A" if pct >= 80 else "B" if pct >= 70 else "C" if pct >= 60 else "D" if pct >= 50 else "F"
                cur.execute("""
                    INSERT INTO exam_results (
                        admission_no, student_name, father_name, class_name, section,
                        session, exam_name, subject, total_marks, obtained_marks,
                        percentage, grade, exam_date
                    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
                """, (
                    adm_no, r.get("NAME", ""), r.get("FNAME", ""), r.get("CLASS", ""),
                    r.get("SECTION", "") or "A", r.get("SESSION", "") or "2026-2027",
                    r.get("EXIMS", "") or "Term Exam", subj, tot, obt, pct, grade,
                    r.get("DATE", "") or "2026-03-01"
                ))

    # 9. Timetable from timetable.DBF
    tt_path = find_dbf("timetable.DBF")
    if tt_path:
        day_prefixes = [("M", "Monday"), ("T", "Tuesday"), ("W", "Wednesday"), ("TH", "Thursday"), ("F", "Friday"), ("S", "Saturday")]
        for r in read_dbf(tt_path):
            tname = r.get("NAME", "").strip()
            if not tname:
                continue
            tcode = to_int(r.get("CODE"))
            cls = r.get("CLASS", "").strip()
            sec = r.get("SECTION", "").strip()
            for prefix, day_name in day_prefixes:
                for p in range(1, 9):
                    val = r.get(f"{prefix}{p}", "").strip()
                    if val:
                        cur.execute("""
                            INSERT INTO timetable (teacher_name, teacher_code, class_name, section, day_of_week, period_no, subject)
                            VALUES (?, ?, ?, ?, ?, ?, ?)
                        """, (tname, tcode, cls, sec, day_name, p, val))

    # 10. Certificates from certi.DBF
    cert_path = find_dbf("certi.DBF")
    if cert_path:
        for r in read_dbf(cert_path):
            adm_no = to_int(r.get("ADMISSION"))
            name = r.get("NAME", "").strip()
            if not adm_no or not name:
                continue
            cur.execute("""
                INSERT INTO certificates (
                    cert_no, admission_no, student_name, father_name, class_name, section,
                    dob, reg_no, cert_type, issue_date, status
                ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
            """, (
                str(r.get("SRNO", "") or adm_no), adm_no, name, r.get("FNAME", ""),
                r.get("CLASS", ""), r.get("SECTION", "") or "A", r.get("BIRTH_DATE", ""),
                r.get("REG_NO", ""), "School Leaving Certificate",
                r.get("DATE1", "") or "2026-03-01", r.get("SOR", "") or "Issued"
            ))

    # 11. Cash heads from cash_head.dbf
    ch_path = find_dbf("cash_head.dbf")
    if ch_path:
        seen_ch = set()
        for r in read_dbf(ch_path):
            for i in range(1, 21):
                h = r.get(f"H{i}", "").strip()
                if h and h not in seen_ch:
                    seen_ch.add(h)
                    cur.execute("INSERT OR IGNORE INTO cash_heads (head_name, category) VALUES (?, 'General')", (h,))

    conn.commit()

    # Print summary
    counts = {}
    for tbl in ["students", "classes", "fee_transactions", "fee_bills", "student_attendance", "staff", "exam_results", "timetable", "certificates", "cash_heads"]:
        counts[tbl] = cur.execute(f"SELECT COUNT(*) FROM {tbl}").fetchone()[0]
    conn.close()
    print("Migration complete ->", DB_PATH)
    for k, v in counts.items():
        print(f"  {k}: {v} rows")


if __name__ == "__main__":
    migrate()

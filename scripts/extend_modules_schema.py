import sqlite3

db_path = r"C:\Users\danis\.gemini\antigravity\scratch\school-management-pro\data\school.db"
conn = sqlite3.connect(db_path)
cur = conn.cursor()

cur.executescript("""
CREATE TABLE IF NOT EXISTS student_medical_history (
    admission_no INTEGER PRIMARY KEY,
    illness_contact_name TEXT DEFAULT '',
    illness_home_tel TEXT DEFAULT '',
    illness_work_tel TEXT DEFAULT '',
    em1_name TEXT DEFAULT '',
    em1_tel TEXT DEFAULT '',
    em1_mobile TEXT DEFAULT '',
    em2_name TEXT DEFAULT '',
    em2_tel TEXT DEFAULT '',
    em2_mobile TEXT DEFAULT '',
    chicken_pox INTEGER DEFAULT 0,
    mumps INTEGER DEFAULT 0,
    epilepsy INTEGER DEFAULT 0,
    diabetes INTEGER DEFAULT 0,
    asthma INTEGER DEFAULT 0,
    blood_diseases INTEGER DEFAULT 0,
    eczema INTEGER DEFAULT 0,
    rheumatic_fever INTEGER DEFAULT 0,
    speech_problems INTEGER DEFAULT 0,
    no_problem INTEGER DEFAULT 1,
    has_chronic TEXT DEFAULT 'No',
    chronic_details TEXT DEFAULT '',
    family_tb TEXT DEFAULT '',
    family_epilepsy TEXT DEFAULT '',
    family_diabetes TEXT DEFAULT '',
    family_others TEXT DEFAULT '',
    note TEXT DEFAULT '',
    record_date TEXT DEFAULT '',
    signature TEXT DEFAULT ''
);

CREATE TABLE IF NOT EXISTS academic_calendar (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    session TEXT DEFAULT '2026-2027',
    month_name TEXT NOT NULL,
    year_val TEXT DEFAULT '2026',
    days_count INTEGER DEFAULT 30,
    events TEXT DEFAULT '',
    events_total INTEGER DEFAULT 0,
    vacations TEXT DEFAULT '',
    vacations_total INTEGER DEFAULT 0,
    celebration TEXT DEFAULT '',
    celebration_total INTEGER DEFAULT 0,
    total_leaves INTEGER DEFAULT 0,
    working_days INTEGER DEFAULT 0
);

CREATE TABLE IF NOT EXISTS class_books_list (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    class_name TEXT NOT NULL,
    session TEXT DEFAULT '2025-2026',
    subject TEXT DEFAULT '',
    book_name TEXT NOT NULL,
    author_name TEXT DEFAULT '',
    copies INTEGER DEFAULT 1,
    remarks TEXT DEFAULT ''
);

CREATE TABLE IF NOT EXISTS pos_sales (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    invoice_no TEXT UNIQUE NOT NULL,
    sale_date TEXT NOT NULL,
    customer_name TEXT NOT NULL,
    admission_no INTEGER DEFAULT 0,
    phone TEXT DEFAULT '',
    items_json TEXT NOT NULL,
    subtotal REAL DEFAULT 0,
    discount REAL DEFAULT 0,
    grand_total REAL DEFAULT 0,
    paid_amount REAL DEFAULT 0,
    udhar_balance REAL DEFAULT 0,
    payment_method TEXT DEFAULT 'Cash',
    notes TEXT DEFAULT ''
);

CREATE TABLE IF NOT EXISTS pos_udhar_payments (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    sale_id INTEGER NOT NULL,
    invoice_no TEXT NOT NULL,
    customer_name TEXT NOT NULL,
    pay_date TEXT NOT NULL,
    amount REAL NOT NULL,
    note TEXT DEFAULT ''
);
""")

conn.commit()
conn.close()
print("Extended SQLite schema for Medical, Calendar, Class Books, and POS Udhar Khata.")

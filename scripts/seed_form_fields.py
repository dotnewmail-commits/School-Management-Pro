import sqlite3

db_path = r"C:\Users\danis\.gemini\antigravity\scratch\school-management-pro\data\school.db"
conn = sqlite3.connect(db_path)
cur = conn.cursor()

cur.executescript("""
CREATE TABLE IF NOT EXISTS form_field_config (
    id INTEGER PRIMARY KEY CHECK (id = 1),
    bank_account_no TEXT DEFAULT 'Bank AL Habib A/C No. 01230981003275014',
    session_start_month TEXT DEFAULT 'March',
    month_language TEXT DEFAULT 'English'
);

CREATE TABLE IF NOT EXISTS form_fields (
    sr_no INTEGER PRIMARY KEY,
    session_name TEXT DEFAULT '',
    level_name TEXT DEFAULT '',
    gender TEXT DEFAULT '',
    status TEXT DEFAULT '',
    designation TEXT DEFAULT '',
    dep_board TEXT DEFAULT '',
    medium TEXT DEFAULT '',
    blood_group TEXT DEFAULT '',
    religion TEXT DEFAULT '',
    condition_val TEXT DEFAULT '',
    last_date_of_fee INTEGER DEFAULT 10,
    fine_per_day REAL DEFAULT 0,
    banks_copy TEXT DEFAULT 'Banks Copy',
    school_copy TEXT DEFAULT 'School''s Copy',
    student_copy TEXT DEFAULT 'Student''s Copy',
    currency TEXT DEFAULT 'Rs.',
    slip_record TEXT DEFAULT '',
    show_fee_status TEXT DEFAULT '',
    board_name TEXT DEFAULT 'Group',
    school_code TEXT DEFAULT '',
    student_addresses TEXT DEFAULT ''
);
""")

cur.execute("INSERT OR IGNORE INTO form_field_config (id, bank_account_no, session_start_month, month_language) VALUES (1, 'Bank AL Habib A/C No. 01230981003275014', 'March', 'English')")

rows_data = [
    (1, '2026-2027', 'Montessori', 'Male', 'Active', 'Chief Executive', 'Teaching', 'English', 'A +ve', 'Islam', 'Available'),
    (2, '2026-2027', 'Primary', 'Female', 'Withdrawn', 'Administrator', '', 'Urdu', 'A -ve', 'Christian', 'Not Available'),
    (3, '2026-2027', 'Elementary', '', 'Expelled', 'Principal', '', '', 'B +ve', 'Sikh', ''),
    (4, '2026-2027', 'Secondary', '', 'Terminated', 'Vice Principal', '', '', 'B -ve', 'Hindu', ''),
    (5, '2026-2027', '', '', 'Left', 'Coordinator', '', '', 'AB +ve', 'Ahmadi', ''),
    (6, '2026-2027', '', '', 'S O R', 'Accountant', '', '', 'AB -ve', '', ''),
    (7, '2026-2027', '', '', 'Inactive', 'Teacher', '', '', 'O +ve', '', ''),
    (8, '2026-2027', '', '', '', 'Honorary', '', '', 'O -ve', '', ''),
    (9, '2026-2027', '', '', '', 'Peon', '', '', '', '', ''),
    (10, '2026-2027', '', '', '', 'Aya', '', '', '', '', ''),
    (11, '2026-2027', '', '', '', 'Nightwatch Man', '', '', '', '', ''),
]

for sr in range(1, 21):
    match = next((r for r in rows_data if r[0] == sr), None)
    if match:
        cur.execute("""
            INSERT OR IGNORE INTO form_fields (
                sr_no, session_name, level_name, gender, status, designation,
                dep_board, medium, blood_group, religion, condition_val
            ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
        """, match)
    else:
        cur.execute("INSERT OR IGNORE INTO form_fields (sr_no, session_name) VALUES (?, '2026-2027')", (sr,))

conn.commit()
conn.close()
print("form_fields seeded successfully.")

import sqlite3

db_path = r"C:\Users\danis\.gemini\antigravity\scratch\school-management-pro\data\school.db"
conn = sqlite3.connect(db_path)
cur = conn.cursor()

cur.executescript("""
CREATE TABLE IF NOT EXISTS define_fee_config (
    id INTEGER PRIMARY KEY CHECK (id = 1),
    bank_account_no TEXT DEFAULT 'Bank AL Habib A/C No. 01230981003275014',
    vat_reg_no TEXT DEFAULT ''
);

CREATE TABLE IF NOT EXISTS define_fee (
    sr_no INTEGER PRIMARY KEY,
    class_name TEXT NOT NULL,
    tuition_fee REAL DEFAULT 0,
    discount_subsidy REAL DEFAULT 0,
    admission_fee REAL DEFAULT 0,
    annual_exam_charges REAL DEFAULT 0,
    annual_science_charges REAL DEFAULT 0,
    late_fee_fine REAL DEFAULT 200
);
""")

cur.execute("INSERT OR IGNORE INTO define_fee_config (id, bank_account_no, vat_reg_no) VALUES (1, 'Bank AL Habib A/C No. 01230981003275014', '')")

seed = [
    (1, 'Playgroup', 5200, 0, 0, 8400, 0, 200),
    (2, 'Nursery', 5200, 0, 0, 8400, 0, 200),
    (3, 'Prep', 5200, 0, 0, 8400, 0, 200),
    (4, 'I', 5500, 0, 0, 8400, 0, 200),
    (5, 'II', 5500, 0, 0, 8400, 0, 200),
    (6, 'III', 5500, 0, 0, 8400, 0, 200),
    (7, 'IV', 5500, 0, 0, 8400, 0, 200),
    (8, 'V', 5500, 0, 0, 8400, 0, 200),
    (9, 'VI', 5800, 0, 0, 8400, 0, 200),
    (10, 'VII', 5800, 0, 0, 8400, 0, 200),
    (11, 'VIII', 5800, 0, 0, 8400, 0, 200),
    (12, 'IX', 6500, 0, 0, 8400, 3500, 200),
    (13, 'X', 6500, 0, 0, 8400, 3500, 200),
]
for row in seed:
    cur.execute("""
        INSERT OR IGNORE INTO define_fee (
            sr_no, class_name, tuition_fee, discount_subsidy, admission_fee,
            annual_exam_charges, annual_science_charges, late_fee_fine
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?)
    """, row)

conn.commit()
conn.close()
print("define_fee seeded.")

import sqlite3

db_path = r"C:\Users\danis\.gemini\antigravity\scratch\school-management-pro\data\school.db"
conn = sqlite3.connect(db_path)
cur = conn.cursor()

cur.execute("""
CREATE TABLE IF NOT EXISTS fee_bill_settings (
    id INTEGER PRIMARY KEY CHECK (id = 1),
    bill_heading TEXT DEFAULT 'Fee Bill',
    secondary_bank_text TEXT DEFAULT '',
    bottom_note TEXT DEFAULT '',
    print_new_voucher INTEGER DEFAULT 0,
    print_picture INTEGER DEFAULT 1,
    print_family_no INTEGER DEFAULT 0,
    auto_save INTEGER DEFAULT 1,
    upload_copies INTEGER DEFAULT 3,
    expiry_date TEXT DEFAULT '2026-12-24',
    custom_months_json TEXT DEFAULT '[]',
    default_issue_date TEXT DEFAULT '',
    default_due_date TEXT DEFAULT ''
)
""")
cur.execute("INSERT OR IGNORE INTO fee_bill_settings (id) VALUES (1)")

existing = {r[1] for r in cur.execute("PRAGMA table_info(fee_bills)").fetchall()}
new_cols = [
    ("admission_fee", "REAL DEFAULT 0"),
    ("annual_exam_charges", "REAL DEFAULT 0"),
    ("annual_science_charges", "REAL DEFAULT 0"),
    ("late_fee_fine", "REAL DEFAULT 0"),
    ("payable_after_due", "REAL DEFAULT 0"),
    ("bill_no", "TEXT DEFAULT ''"),
    ("family_no", "TEXT DEFAULT ''"),
    ("expiry_date", "TEXT DEFAULT ''"),
    ("fee_status", "TEXT DEFAULT 'Full'"),
]
added = 0
for col, col_type in new_cols:
    if col not in existing:
        cur.execute(f"ALTER TABLE fee_bills ADD COLUMN {col} {col_type}")
        added += 1

conn.commit()
conn.close()
print(f"fee_bill_settings ensured; added {added} columns to fee_bills.")

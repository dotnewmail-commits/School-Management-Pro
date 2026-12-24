import sqlite3

db_path = r"C:\Users\danis\.gemini\antigravity\scratch\school-management-pro\data\school.db"
conn = sqlite3.connect(db_path)
cur = conn.cursor()

existing = {r[1] for r in cur.execute("PRAGMA table_info(students)").fetchall()}

new_cols = [
    ("discount_subsidy", "REAL DEFAULT 0"),
    ("net_tuition_fee", "REAL DEFAULT 0"),
    ("admission_fee", "REAL DEFAULT 0"),
    ("annual_charges", "REAL DEFAULT 0"),
    ("lab_charges", "REAL DEFAULT 0"),
    ("late_fee_fine", "REAL DEFAULT 0"),
    ("fee_type", "TEXT DEFAULT 'Monthly'"),
    ("reg_no", "TEXT DEFAULT ''"),
    ("form_no", "TEXT DEFAULT ''"),
    ("age", "TEXT DEFAULT ''"),
    ("place_of_birth", "TEXT DEFAULT ''"),
    ("blood_group", "TEXT DEFAULT ''"),
    ("email", "TEXT DEFAULT ''"),
    ("whatsapp_no", "TEXT DEFAULT ''"),
    ("hostel_stay", "TEXT DEFAULT 'No'"),
    ("handicap", "TEXT DEFAULT 'No'"),
    ("medical_problem", "TEXT DEFAULT ''"),
    ("reference_by", "TEXT DEFAULT ''"),
    ("sponsor_by", "TEXT DEFAULT ''"),
    ("father_income", "TEXT DEFAULT ''"),
    ("father_office_tel", "TEXT DEFAULT ''"),
    ("father_res_tel", "TEXT DEFAULT ''"),
    ("father_email", "TEXT DEFAULT ''"),
    ("father_employer", "TEXT DEFAULT ''"),
    ("mother_nic", "TEXT DEFAULT ''"),
    ("mother_income", "TEXT DEFAULT ''"),
    ("mother_occ", "TEXT DEFAULT ''"),
    ("mother_office_tel", "TEXT DEFAULT ''"),
    ("mother_res_tel", "TEXT DEFAULT ''"),
    ("mother_email", "TEXT DEFAULT ''"),
    ("mother_employer", "TEXT DEFAULT ''"),
    ("guardian_name", "TEXT DEFAULT ''"),
    ("guardian_nic", "TEXT DEFAULT ''"),
    ("guardian_cell", "TEXT DEFAULT ''"),
    ("guardian_income", "TEXT DEFAULT ''"),
    ("guardian_occ", "TEXT DEFAULT ''"),
    ("guardian_office_tel", "TEXT DEFAULT ''"),
    ("guardian_res_tel", "TEXT DEFAULT ''"),
    ("guardian_email", "TEXT DEFAULT ''"),
    ("guardian_employer", "TEXT DEFAULT ''"),
    ("emergency_name", "TEXT DEFAULT ''"),
    ("emergency_mobile", "TEXT DEFAULT ''"),
    ("prev_institutions_json", "TEXT DEFAULT '[]'"),
    ("siblings_json", "TEXT DEFAULT '[]'"),
    ("required_docs", "TEXT DEFAULT ''"),
]

added = 0
for col, col_type in new_cols:
    if col not in existing:
        cur.execute(f"ALTER TABLE students ADD COLUMN {col} {col_type}")
        added += 1

conn.commit()
conn.close()
print(f"Added {added} Bio-Data columns to students table.")

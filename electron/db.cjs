const fs = require('fs');
const path = require('path');
const initSqlJs = require('sql.js');

let db = null;
let dbPath = '';
let lastDailyWriteMs = 0;

function todayLocalStamp() {
  const d = new Date();
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

function getDailyDir() {
  return dbPath ? path.join(path.dirname(dbPath), 'Daily_Backups') : '';
}

function getTodayBackupPath() {
  const dir = getDailyDir();
  return dir ? path.join(dir, `school_${todayLocalStamp()}.db`) : '';
}

function atomicWriteBuffer(targetPath, buffer) {
  fs.mkdirSync(path.dirname(targetPath), { recursive: true });
  const tmpPath = targetPath + '.tmp';
  fs.writeFileSync(tmpPath, buffer);
  try {
    fs.renameSync(tmpPath, targetPath);
  } catch (err) {
    fs.writeFileSync(targetPath, buffer);
    try {
      if (fs.existsSync(tmpPath)) fs.unlinkSync(tmpPath);
    } catch {}
  }
}

async function initDatabase(appPath) {
  dbPath = path.join(appPath, 'data', 'school.db');
  const wasmPath = path.join(path.dirname(require.resolve('sql.js')), 'sql-wasm.wasm');
  const wasmBinary = fs.readFileSync(wasmPath);
  const SQL = await initSqlJs({ wasmBinary });
  if (fs.existsSync(dbPath)) {
    try {
      const fileBuffer = fs.readFileSync(dbPath);
      if (fileBuffer.length > 0) {
        db = new SQL.Database(fileBuffer);
        return db;
      }
    } catch (err) {
      console.warn('[DB] Primary school.db unreadable, checking Daily_Backups:', err?.message || err);
    }
  }
  // Power-cut / corruption recovery from Daily_Backups
  const dailyDir = getDailyDir();
  if (dailyDir && fs.existsSync(dailyDir)) {
    const candidates = fs.readdirSync(dailyDir)
      .filter((f) => f.endsWith('.db'))
      .sort()
      .reverse();
    for (const f of candidates) {
      try {
        const buf = fs.readFileSync(path.join(dailyDir, f));
        if (buf.length > 0) {
          db = new SQL.Database(buf);
          atomicWriteBuffer(dbPath, buf);
          console.warn('[DB] Recovered school.db from daily backup:', f);
          return db;
        }
      } catch {}
    }
  }
  fs.mkdirSync(path.dirname(dbPath), { recursive: true });
  db = new SQL.Database();
  return db;
}

function saveDatabase(forceDaily = false) {
  if (!db || !dbPath) return;
  const data = db.export();
  const buffer = Buffer.from(data);
  atomicWriteBuffer(dbPath, buffer);

  const now = Date.now();
  if (forceDaily || now - lastDailyWriteMs >= 2000) {
    const dailyPath = getTodayBackupPath();
    if (dailyPath) {
      try {
        atomicWriteBuffer(dailyPath, buffer);
        lastDailyWriteMs = now;
      } catch (err) {
        console.warn('[DB] Daily backup write warning:', err?.message || err);
      }
    }
  }
}

function backupNow() {
  saveDatabase(true);
  return {
    dbPath,
    dailyDir: getDailyDir(),
    dailyPath: getTodayBackupPath(),
  };
}

async function restoreFromBuffer(fileBuffer) {
  if (!fileBuffer || fileBuffer.length === 0) {
    throw new Error('Selected backup file is empty.');
  }
  const wasmPath = path.join(path.dirname(require.resolve('sql.js')), 'sql-wasm.wasm');
  const wasmBinary = fs.readFileSync(wasmPath);
  const SQL = await initSqlJs({ wasmBinary });
  const candidate = new SQL.Database(fileBuffer);
  // Sanity check that it is a valid SQLite database with at least one table
  const stmt = candidate.prepare("SELECT name FROM sqlite_master WHERE type='table' LIMIT 1");
  const hasTable = stmt.step();
  stmt.free();
  if (!hasTable) {
    throw new Error('Selected file is not a valid School Management Pro database backup.');
  }
  // Safety snapshot of current DB before overwriting
  if (db && dbPath) {
    try {
      const preDir = getDailyDir();
      if (preDir) {
        const preName = `school_pre_restore_${todayLocalStamp()}_${Date.now()}.db`;
        atomicWriteBuffer(path.join(preDir, preName), Buffer.from(db.export()));
      }
    } catch {}
  }
  db = candidate;
  saveDatabase(true);
  return { ok: true, dbPath };
}

function queryAll(sql, params = []) {
  const stmt = db.prepare(sql);
  stmt.bind(params);
  const rows = [];
  while (stmt.step()) {
    rows.push(stmt.getAsObject());
  }
  stmt.free();
  return rows;
}

function queryOne(sql, params = []) {
  const rows = queryAll(sql, params);
  return rows.length > 0 ? rows[0] : null;
}

function runSql(sql, params = []) {
  db.run(sql, params);
  saveDatabase();
  const lastIdRow = queryOne('SELECT last_insert_rowid() as id');
  return { lastInsertRowid: lastIdRow ? lastIdRow.id : 0 };
}

function runBatch(fn) {
  db.run('BEGIN TRANSACTION');
  try {
    const res = fn();
    db.run('COMMIT');
    saveDatabase();
    return res;
  } catch (err) {
    db.run('ROLLBACK');
    throw err;
  }
}

function ensureModuleStoreTable() {
  if (!db) return;
  db.run(`
    CREATE TABLE IF NOT EXISTS app_modules_store (
      store_key TEXT PRIMARY KEY,
      json_data TEXT NOT NULL,
      updated_at TEXT DEFAULT CURRENT_TIMESTAMP
    )
  `);
}

function getModuleStore(key) {
  ensureModuleStoreTable();
  const row = queryOne('SELECT json_data FROM app_modules_store WHERE store_key = ?', [String(key || '')]);
  if (!row || !row.json_data) return null;
  try {
    return JSON.parse(row.json_data);
  } catch {
    return null;
  }
}

function setModuleStore(key, data) {
  ensureModuleStoreTable();
  const k = String(key || '');
  const json = JSON.stringify(data ?? null);
  runSql(
    `INSERT INTO app_modules_store (store_key, json_data, updated_at)
     VALUES (?, ?, CURRENT_TIMESTAMP)
     ON CONFLICT(store_key) DO UPDATE SET json_data = excluded.json_data, updated_at = CURRENT_TIMESTAMP`,
    [k, json]
  );
  return { ok: true };
}

module.exports = {
  initDatabase,
  saveDatabase,
  backupNow,
  restoreFromBuffer,
  queryAll,
  queryOne,
  runSql,
  runBatch,
  getModuleStore,
  setModuleStore,
  getDb: () => db,
  getDbPath: () => dbPath,
  getDailyDir,
};

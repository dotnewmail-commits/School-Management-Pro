const fs = require('fs');
const os = require('os');
const path = require('path');
const initSqlJs = require('sql.js');

let db = null;
let dbPath = '';
let lastDailyWriteMs = 0;

function getBackupHealthPath() {
  return dbPath ? path.join(path.dirname(dbPath), 'backup-health.json') : '';
}

function defaultBackupHealth() {
  return {
    lastStatus: 'never',
    lastAttemptAt: '',
    lastSuccessAt: '',
    lastError: '',
    lastBackupFile: '',
    lastBackupSize: 0,
    lastRestoreTest: {
      status: 'never',
      testedAt: '',
      backupFile: '',
      backupModifiedAt: '',
      sizeBytes: 0,
      tableCount: 0,
      integrityOk: false,
      coreTablesFound: [],
      rowCounts: {},
      error: '',
    },
  };
}

function loadBackupHealth() {
  const defaults = defaultBackupHealth();
  try {
    const p = getBackupHealthPath();
    if (p && fs.existsSync(p)) {
      const parsed = JSON.parse(fs.readFileSync(p, 'utf8'));
      return {
        ...defaults,
        ...parsed,
        lastRestoreTest: { ...defaults.lastRestoreTest, ...(parsed?.lastRestoreTest || {}) },
      };
    }
  } catch {}
  return defaults;
}

function saveBackupHealth(health) {
  try {
    const p = getBackupHealthPath();
    if (!p) return;
    fs.mkdirSync(path.dirname(p), { recursive: true });
    fs.writeFileSync(p, JSON.stringify(health, null, 2));
  } catch {}
}

function findLatestDailyBackup() {
  const dailyDir = getDailyDir();
  if (!dailyDir || !fs.existsSync(dailyDir)) return '';
  const candidates = fs.readdirSync(dailyDir)
    .filter((f) => f.endsWith('.db') && !f.endsWith('.tmp'))
    .map((f) => {
      const full = path.join(dailyDir, f);
      let mtimeMs = 0;
      let size = 0;
      try {
        const st = fs.statSync(full);
        mtimeMs = st.mtimeMs;
        size = st.size;
      } catch {}
      return { full, mtimeMs, size };
    })
    .filter((item) => item.size > 0)
    .sort((a, b) => b.mtimeMs - a.mtimeMs);
  return candidates[0]?.full || '';
}

function getBackupHealth() {
  const health = loadBackupHealth();
  if (health.lastStatus === 'never' && !health.lastSuccessAt) {
    const latest = findLatestDailyBackup();
    if (latest) {
      try {
        const st = fs.statSync(latest);
        return {
          ...health,
          lastStatus: 'ok',
          lastAttemptAt: st.mtime.toISOString(),
          lastSuccessAt: st.mtime.toISOString(),
          lastBackupFile: latest,
          lastBackupSize: st.size,
        };
      } catch {}
    }
  }
  return health;
}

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

function ensureBaseSchemaFromTemplate(SQL) {
  if (!db) return;
  try {
    const res = db.exec("SELECT COUNT(*) FROM sqlite_master WHERE type='table' AND name='school_settings'");
    const count = res?.[0]?.values?.[0]?.[0] || 0;
    if (count > 0) return;

    const candidates = [
      process.resourcesPath ? path.join(process.resourcesPath, 'data', 'school.db') : null,
      path.join(__dirname, '..', 'data', 'school.db'),
    ].filter(Boolean);

    for (const tplPath of candidates) {
      if (fs.existsSync(tplPath) && path.resolve(tplPath) !== path.resolve(dbPath)) {
        try {
          const tplBuf = fs.readFileSync(tplPath);
          if (tplBuf.length > 0) {
            const tplDb = new SQL.Database(tplBuf);
            const ddlRes = tplDb.exec("SELECT sql FROM sqlite_master WHERE sql IS NOT NULL AND name NOT LIKE 'sqlite_%' ORDER BY CASE type WHEN 'table' THEN 1 WHEN 'index' THEN 2 WHEN 'view' THEN 3 ELSE 4 END");
            const stmts = (ddlRes?.[0]?.values || []).map((r) => r[0]).filter(Boolean);
            tplDb.close();
            for (const sql of stmts) {
              try { db.run(sql); } catch {}
            }
            try {
              db.run("PRAGMA journal_mode = DELETE;");
              db.run("INSERT OR IGNORE INTO school_settings (id, school_name, session) VALUES (1, 'School Management Pro', '2026-2027')");
            } catch {}
            saveDatabase(true);
            console.log('[DB] Initialized empty database schema from template:', tplPath);
            return;
          }
        } catch {}
      }
    }
  } catch (err) {
    console.warn('[DB] ensureBaseSchemaFromTemplate warning:', err?.message || err);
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
        ensureBaseSchemaFromTemplate(SQL);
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
          ensureBaseSchemaFromTemplate(SQL);
          console.warn('[DB] Recovered school.db from daily backup:', f);
          return db;
        }
      } catch {}
    }
  }
  fs.mkdirSync(path.dirname(dbPath), { recursive: true });
  db = new SQL.Database();
  ensureBaseSchemaFromTemplate(SQL);
  return db;
}

function saveDatabase(forceDaily = false) {
  if (!db || !dbPath) return;
  let buffer;
  try {
    const data = db.export();
    buffer = Buffer.from(data);
    atomicWriteBuffer(dbPath, buffer);
  } catch (exportErr) {
    console.warn('[DB] db.export() warning:', exportErr?.message || exportErr);
    if (fs.existsSync(dbPath)) {
      buffer = fs.readFileSync(dbPath);
    } else {
      return;
    }
  }

  const now = Date.now();
  if (forceDaily || now - lastDailyWriteMs >= 2000) {
    const dailyPath = getTodayBackupPath();
    if (dailyPath) {
      const attemptAt = new Date(now).toISOString();
      const curHealth = loadBackupHealth();
      try {
        atomicWriteBuffer(dailyPath, buffer);
        const stat = fs.statSync(dailyPath);
        if (!stat || stat.size <= 0) {
          throw new Error('Written daily backup file is empty (0 bytes).');
        }
        lastDailyWriteMs = now;
        saveBackupHealth({
          ...curHealth,
          lastStatus: 'ok',
          lastAttemptAt: attemptAt,
          lastSuccessAt: attemptAt,
          lastError: '',
          lastBackupFile: dailyPath,
          lastBackupSize: stat.size,
        });
      } catch (err) {
        const msg = String(err?.message || err);
        console.warn('[DB] Daily backup write warning:', msg);
        saveBackupHealth({
          ...curHealth,
          lastStatus: 'error',
          lastAttemptAt: attemptAt,
          lastError: msg,
        });
      }
    }
  }
}

function backupNow() {
  if (!db || !dbPath) {
    const curHealth = loadBackupHealth();
    const errHealth = {
      ...curHealth,
      lastStatus: 'error',
      lastAttemptAt: new Date().toISOString(),
      lastError: 'Database is not initialized.',
    };
    saveBackupHealth(errHealth);
    return {
      ok: false,
      error: errHealth.lastError,
      dbPath,
      dailyDir: getDailyDir(),
      dailyPath: getTodayBackupPath(),
      health: errHealth,
    };
  }
  saveDatabase(true);
  // Maintain independent Weekly & Monthly local recovery backups (isolated from Google Drive)
  try {
    if (dbPath && fs.existsSync(dbPath)) {
      const dataDir = path.dirname(dbPath);
      const now = new Date();
      const yyyy = now.getFullYear();
      const mm = String(now.getMonth() + 1).padStart(2, '0');
      const startOfYear = new Date(yyyy, 0, 1);
      const weekNo = String(Math.ceil((((now - startOfYear) / 86400000) + startOfYear.getDay() + 1) / 7)).padStart(2, '0');

      const weeklyDir = path.join(dataDir, 'Weekly_Backups');
      const monthlyDir = path.join(dataDir, 'Monthly_Backups');
      fs.mkdirSync(weeklyDir, { recursive: true });
      fs.mkdirSync(monthlyDir, { recursive: true });

      const weeklyFile = path.join(weeklyDir, `school_${yyyy}-W${weekNo}.db`);
      const monthlyFile = path.join(monthlyDir, `school_${yyyy}-${mm}.db`);
      fs.copyFileSync(dbPath, weeklyFile);
      fs.copyFileSync(dbPath, monthlyFile);
    }
  } catch {}
  const health = getBackupHealth();
  return {
    ok: health.lastStatus !== 'error',
    ...(health.lastStatus === 'error' ? { error: health.lastError } : {}),
    dbPath,
    dailyDir: getDailyDir(),
    dailyPath: getTodayBackupPath(),
    health,
  };
}

async function runSafeRestoreTest(options = {}) {
  const testedAt = new Date().toISOString();
  const curHealth = loadBackupHealth();
  const targetBackup = options.backupFilePath || findLatestDailyBackup();

  if (!targetBackup || !fs.existsSync(targetBackup)) {
    const failResult = {
      status: 'fail',
      testedAt,
      backupFile: targetBackup || '',
      backupModifiedAt: '',
      sizeBytes: 0,
      tableCount: 0,
      integrityOk: false,
      coreTablesFound: [],
      rowCounts: {},
      error: 'No backup file found to verify.',
    };
    saveBackupHealth({ ...curHealth, lastRestoreTest: failResult });
    return failResult;
  }

  let tmpDir = '';
  let testDb = null;
  let backupModifiedAt = '';
  try {
    const srcStat = fs.statSync(targetBackup);
    backupModifiedAt = srcStat.mtime.toISOString();
    tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'smp-restore-test-'));
    const tmpCopyPath = path.join(tmpDir, 'isolated_restore_check.db');
    fs.copyFileSync(targetBackup, tmpCopyPath);

    const copiedBuffer = fs.readFileSync(tmpCopyPath);
    if (!copiedBuffer || copiedBuffer.length === 0) {
      throw new Error('Copied backup file is empty (0 bytes).');
    }

    const wasmPath = path.join(path.dirname(require.resolve('sql.js')), 'sql-wasm.wasm');
    const wasmBinary = fs.readFileSync(wasmPath);
    const SQL = await initSqlJs({ wasmBinary });
    testDb = new SQL.Database(copiedBuffer);

    // 1. SQLite PRAGMA integrity_check on the isolated copy
    const intStmt = testDb.prepare('PRAGMA integrity_check');
    let integrityVal = '';
    if (intStmt.step()) {
      const row = intStmt.getAsObject();
      integrityVal = String(Object.values(row)[0] || '').toLowerCase();
    }
    intStmt.free();
    if (integrityVal !== 'ok') {
      throw new Error(`SQLite integrity_check failed: ${integrityVal || 'unknown error'}`);
    }

    // 2. Verify schema tables exist and are readable
    const tblStmt = testDb.prepare("SELECT name FROM sqlite_master WHERE type='table' AND name NOT LIKE 'sqlite_%' ORDER BY name");
    const tableNames = [];
    while (tblStmt.step()) {
      const obj = tblStmt.getAsObject();
      if (obj.name) tableNames.push(String(obj.name));
    }
    tblStmt.free();
    if (tableNames.length === 0) {
      throw new Error('Backup contains no database tables.');
    }

    const keyTables = ['students', 'fee_bills', 'fee_transactions', 'users', 'app_modules_store'];
    const coreTablesFound = keyTables.filter((t) => tableNames.includes(t));
    const rowCounts = {};
    for (const t of coreTablesFound) {
      const cStmt = testDb.prepare(`SELECT COUNT(*) AS cnt FROM "${t}"`);
      if (cStmt.step()) {
        rowCounts[t] = Number(cStmt.getAsObject().cnt || 0);
      }
      cStmt.free();
    }

    const passResult = {
      status: 'pass',
      testedAt,
      backupFile: targetBackup,
      backupModifiedAt,
      sizeBytes: copiedBuffer.length,
      tableCount: tableNames.length,
      integrityOk: true,
      coreTablesFound,
      rowCounts,
      error: '',
    };
    saveBackupHealth({ ...curHealth, lastRestoreTest: passResult });
    return passResult;
  } catch (err) {
    const failResult = {
      status: 'fail',
      testedAt,
      backupFile: targetBackup,
      backupModifiedAt,
      sizeBytes: 0,
      tableCount: 0,
      integrityOk: false,
      coreTablesFound: [],
      rowCounts: {},
      error: String(err?.message || err),
    };
    saveBackupHealth({ ...curHealth, lastRestoreTest: failResult });
    return failResult;
  } finally {
    try {
      if (testDb) testDb.close();
    } catch {}
    if (tmpDir) {
      try {
        fs.rmSync(tmpDir, { recursive: true, force: true });
      } catch {}
    }
  }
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

let batchDepth = 0;

function runSql(sql, params = []) {
  db.run(sql, params);
  if (batchDepth === 0) saveDatabase();
  const lastIdRow = queryOne('SELECT last_insert_rowid() as id');
  return { lastInsertRowid: lastIdRow ? lastIdRow.id : 0 };
}

function runBatch(fn) {
  const isOuter = batchDepth === 0;
  const spName = `sp_batch_${batchDepth}`;
  batchDepth++;
  db.run(isOuter ? 'BEGIN TRANSACTION' : `SAVEPOINT ${spName}`);
  try {
    const res = fn();
    db.run(isOuter ? 'COMMIT' : `RELEASE SAVEPOINT ${spName}`);
    batchDepth--;
    if (isOuter) saveDatabase();
    return res;
  } catch (err) {
    try {
      if (isOuter) {
        db.run('ROLLBACK');
      } else {
        db.run(`ROLLBACK TO SAVEPOINT ${spName}`);
        db.run(`RELEASE SAVEPOINT ${spName}`);
      }
    } catch {}
    batchDepth = Math.max(0, batchDepth - 1);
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
  getBackupHealth,
  runSafeRestoreTest,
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

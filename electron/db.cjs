const fs = require('fs');
const path = require('path');
const initSqlJs = require('sql.js');

let db = null;
let dbPath = '';

async function initDatabase(appPath) {
  dbPath = path.join(appPath, 'data', 'school.db');
  const wasmPath = path.join(path.dirname(require.resolve('sql.js')), 'sql-wasm.wasm');
  const wasmBinary = fs.readFileSync(wasmPath);
  const SQL = await initSqlJs({ wasmBinary });
  if (fs.existsSync(dbPath)) {
    const fileBuffer = fs.readFileSync(dbPath);
    db = new SQL.Database(fileBuffer);
  } else {
    fs.mkdirSync(path.dirname(dbPath), { recursive: true });
    db = new SQL.Database();
  }
  return db;
}

function saveDatabase() {
  if (!db || !dbPath) return;
  const data = db.export();
  const buffer = Buffer.from(data);
  const tmpPath = dbPath + '.tmp';
  fs.writeFileSync(tmpPath, buffer);
  try {
    fs.renameSync(tmpPath, dbPath);
  } catch (err) {
    fs.writeFileSync(dbPath, buffer);
    try {
      if (fs.existsSync(tmpPath)) fs.unlinkSync(tmpPath);
    } catch {}
  }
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

module.exports = {
  initDatabase,
  saveDatabase,
  queryAll,
  queryOne,
  runSql,
  runBatch,
  getDb: () => db,
  getDbPath: () => dbPath,
};

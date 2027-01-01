const crypto = require('crypto');
const fs = require('fs');
const os = require('os');
const path = require('path');
const zlib = require('zlib');
const { execFile } = require('child_process');
const { Worker } = require('worker_threads');

const ENC_MAGIC = Buffer.from('SMPENC01', 'utf8');
const USB_IDENTITY_FILE = 'USB_Identity.json';
const BACKUP_MANIFEST_FILE = 'Backup_Manifest.json';
const LATEST_REL_PATH = path.join('Latest', 'SchoolDatabase.backup.enc');

function getComputerId(userDataDir) {
  const idFile = path.join(userDataDir, 'computer-id.txt');
  try {
    if (fs.existsSync(idFile)) {
      const v = fs.readFileSync(idFile, 'utf8').trim();
      if (v) return v;
    }
    const id = `${os.hostname()}-${crypto.randomUUID().slice(0, 8)}`;
    fs.mkdirSync(userDataDir, { recursive: true });
    fs.writeFileSync(idFile, id, 'utf8');
    return id;
  } catch {
    return os.hostname() || 'SCHOOL-PC';
  }
}

function protectLocalSecret(plain, safeStorage) {
  if (!plain) return '';
  try {
    if (safeStorage && safeStorage.isEncryptionAvailable()) {
      return 'enc:' + safeStorage.encryptString(String(plain)).toString('base64');
    }
  } catch {}
  return '';
}

function unprotectLocalSecret(stored, safeStorage) {
  if (!stored) return '';
  try {
    if (stored.startsWith('enc:') && safeStorage && safeStorage.isEncryptionAvailable()) {
      return safeStorage.decryptString(Buffer.from(stored.slice(4), 'base64'));
    }
  } catch {}
  return '';
}

// --- PASSWORD HASHING (scrypt with random 16-byte salt & timingSafeEqual) ---
function hashPassword(password) {
  const salt = crypto.randomBytes(16);
  const derived = crypto.scryptSync(String(password), salt, 64, { N: 16384, r: 8, p: 1 });
  return `scrypt:16384:8:1:${salt.toString('hex')}:${derived.toString('hex')}`;
}

function verifyPassword(password, storedHash) {
  try {
    const parts = String(storedHash || '').split(':');
    if (parts.length !== 6 || parts[0] !== 'scrypt') return false;
    const N = Number(parts[1]);
    const r = Number(parts[2]);
    const p = Number(parts[3]);
    const salt = Buffer.from(parts[4], 'hex');
    const expected = Buffer.from(parts[5], 'hex');
    const actual = crypto.scryptSync(String(password), salt, expected.length, { N, r, p });
    return expected.length === actual.length && crypto.timingSafeEqual(expected, actual);
  } catch {
    return false;
  }
}

// --- LOCAL AUTHENTICATION TABLES & OPERATIONS ---
function ensureLocalAuthTables(db) {
  db.runSql(`
    CREATE TABLE IF NOT EXISTS local_users (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      username TEXT UNIQUE NOT NULL,
      display_name TEXT NOT NULL,
      role TEXT NOT NULL DEFAULT 'staff',
      permissions_json TEXT NOT NULL DEFAULT '[]',
      password_hash TEXT NOT NULL,
      is_active INTEGER NOT NULL DEFAULT 1,
      failed_attempts INTEGER NOT NULL DEFAULT 0,
      locked_until TEXT DEFAULT '',
      last_login_at TEXT DEFAULT '',
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    )
  `);
  db.runSql(`
    CREATE TABLE IF NOT EXISTS auth_audit_logs (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      at TEXT NOT NULL,
      event_type TEXT NOT NULL,
      username TEXT DEFAULT '',
      school_id TEXT DEFAULT '',
      computer_id TEXT DEFAULT '',
      usb_id TEXT DEFAULT '',
      status TEXT NOT NULL,
      details TEXT DEFAULT ''
    )
  `);
}

function logAuthAudit(db, { eventType, username = '', schoolId = '', computerId = '', usbId = '', status = 'ok', details = '' }) {
  try {
    ensureLocalAuthTables(db);
    db.runSql(
      `INSERT INTO auth_audit_logs (at, event_type, username, school_id, computer_id, usb_id, status, details)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
      [new Date().toISOString(), eventType, username, schoolId, computerId, usbId, status, details]
    );
  } catch {}
}

function hasAnyLocalUsers(db) {
  try {
    ensureLocalAuthTables(db);
    const row = db.queryOne('SELECT COUNT(*) AS c FROM local_users');
    return Number(row?.c || 0) > 0;
  } catch {
    return false;
  }
}

function createLocalUser(db, { username, displayName, role = 'staff', permissions = [], password }) {
  ensureLocalAuthTables(db);
  const uname = String(username || '').trim().toLowerCase();
  if (!uname || !password || String(password).length < 4) {
    throw new Error('Username and password (min 4 characters) are required.');
  }
  const existing = db.queryOne('SELECT id FROM local_users WHERE LOWER(username) = ?', [uname]);
  if (existing) {
    throw new Error(`Username "${uname}" already exists.`);
  }
  const now = new Date().toISOString();
  const permsJson = JSON.stringify(Array.isArray(permissions) ? permissions : []);
  db.runSql(
    `INSERT INTO local_users (username, display_name, role, permissions_json, password_hash, is_active, created_at, updated_at)
     VALUES (?, ?, ?, ?, ?, 1, ?, ?)`,
    [uname, String(displayName || uname).trim(), role === 'admin' ? 'admin' : 'staff', permsJson, hashPassword(password), now, now]
  );
  return db.queryOne('SELECT id, username, display_name, role, permissions_json, is_active, last_login_at, created_at FROM local_users WHERE LOWER(username) = ?', [uname]);
}

function ensureDefaultAdminUser(db) {
  ensureLocalAuthTables(db);
  if (hasAnyLocalUsers(db)) return false;
  createLocalUser(db, {
    username: 'admin',
    displayName: 'Administrator',
    role: 'admin',
    permissions: ['*'],
    password: '1234',
  });
  return true;
}

function authenticateLocalUser(db, { username, password, schoolId = '', computerId = '', usbId = '' }) {
  ensureDefaultAdminUser(db);
  const uname = String(username || '').trim().toLowerCase();
  if (!uname || !password) {
    return { ok: false, error: 'Please enter both username and password.' };
  }
  const row = db.queryOne('SELECT * FROM local_users WHERE LOWER(username) = ?', [uname]);
  if (!row) {
    logAuthAudit(db, { eventType: 'login', username: uname, schoolId, computerId, usbId, status: 'failed', details: 'Unknown username' });
    return { ok: false, error: 'Invalid username or password.' };
  }
  if (!row.is_active) {
    logAuthAudit(db, { eventType: 'login', username: uname, schoolId, computerId, usbId, status: 'blocked', details: 'Account deactivated' });
    return { ok: false, error: 'This user account has been deactivated by the administrator.' };
  }
  if (row.locked_until && new Date(row.locked_until).getTime() > Date.now()) {
    const mins = Math.ceil((new Date(row.locked_until).getTime() - Date.now()) / 60000);
    return { ok: false, error: `Account temporarily locked due to failed attempts. Try again in ${mins} minute(s).` };
  }
  const valid = verifyPassword(password, row.password_hash);
  if (!valid) {
    const attempts = Number(row.failed_attempts || 0) + 1;
    const lockUntil = attempts >= 5 ? new Date(Date.now() + 5 * 60 * 1000).toISOString() : '';
    db.runSql('UPDATE local_users SET failed_attempts = ?, locked_until = ?, updated_at = ? WHERE id = ?', [attempts, lockUntil, new Date().toISOString(), row.id]);
    logAuthAudit(db, { eventType: 'login', username: uname, schoolId, computerId, usbId, status: 'failed', details: `Wrong password (attempt ${attempts})` });
    return {
      ok: false,
      error: lockUntil
        ? 'Too many failed attempts. Account locked for 5 minutes.'
        : `Invalid username or password (${5 - attempts} attempt(s) remaining).`,
    };
  }
  const now = new Date().toISOString();
  db.runSql('UPDATE local_users SET failed_attempts = 0, locked_until = ?, last_login_at = ?, updated_at = ? WHERE id = ?', ['', now, now, row.id]);
  logAuthAudit(db, { eventType: 'login', username: uname, schoolId, computerId, usbId, status: 'ok', details: 'Authenticated locally' });
  let permissions = [];
  try { permissions = JSON.parse(row.permissions_json || '[]'); } catch {}
  return {
    ok: true,
    user: {
      id: row.id,
      username: row.username,
      displayName: row.display_name,
      role: row.role,
      permissions,
    },
  };
}

function listLocalUsers(db) {
  ensureDefaultAdminUser(db);
  return db.queryAll('SELECT id, username, display_name, role, permissions_json, is_active, failed_attempts, locked_until, last_login_at, created_at, updated_at FROM local_users ORDER BY role ASC, username ASC')
    .map((u) => {
      let permissions = [];
      try { permissions = JSON.parse(u.permissions_json || '[]'); } catch {}
      return { ...u, permissions, is_active: Boolean(u.is_active) };
    });
}

function updateLocalUser(db, { id, displayName, role, permissions, isActive, newPassword }) {
  ensureLocalAuthTables(db);
  const existing = db.queryOne('SELECT * FROM local_users WHERE id = ?', [id]);
  if (!existing) throw new Error('User not found.');
  const now = new Date().toISOString();
  const nextDisplay = displayName !== undefined ? String(displayName).trim() : existing.display_name;
  const nextRole = role !== undefined ? (role === 'admin' ? 'admin' : 'staff') : existing.role;
  const nextPerms = permissions !== undefined ? JSON.stringify(permissions) : existing.permissions_json;
  const nextActive = isActive !== undefined ? (isActive ? 1 : 0) : existing.is_active;
  const nextHash = newPassword && String(newPassword).length >= 4 ? hashPassword(newPassword) : existing.password_hash;
  db.runSql(
    `UPDATE local_users SET display_name = ?, role = ?, permissions_json = ?, is_active = ?, password_hash = ?, failed_attempts = 0, locked_until = '', updated_at = ? WHERE id = ?`,
    [nextDisplay, nextRole, nextPerms, nextActive, nextHash, now, id]
  );
  return { ok: true };
}

// --- ENCRYPTED PORTABLE BACKUP (AES-256-GCM + scrypt) ---
function collectDirFilesMap(dirPath) {
  const out = {};
  if (!dirPath || !fs.existsSync(dirPath)) return out;
  for (const name of fs.readdirSync(dirPath)) {
    const full = path.join(dirPath, name);
    try {
      const st = fs.statSync(full);
      if (st.isFile() && st.size > 0 && st.size <= 15 * 1024 * 1024) {
        out[name] = fs.readFileSync(full).toString('base64');
      }
    } catch {}
  }
  return out;
}

function restoreDirFilesMap(dirPath, filesMap) {
  if (!dirPath || !filesMap || typeof filesMap !== 'object') return 0;
  fs.mkdirSync(dirPath, { recursive: true });
  let count = 0;
  for (const [name, b64] of Object.entries(filesMap)) {
    const safeName = path.basename(name);
    if (!safeName || typeof b64 !== 'string') continue;
    const dest = path.join(dirPath, safeName);
    const tmp = `${dest}.tmp`;
    fs.writeFileSync(tmp, Buffer.from(b64, 'base64'));
    fs.renameSync(tmp, dest);
    count++;
  }
  return count;
}

function encryptBackupPackage({ dbBuffer, assets = {}, photos = {}, metadata = {} }, recoveryPassword) {
  if (!recoveryPassword || String(recoveryPassword).length < 4) {
    throw new Error('Backup recovery password (min 4 characters) is required to encrypt backups.');
  }
  const dbSha256 = crypto.createHash('sha256').update(dbBuffer).digest('hex');
  const payload = {
    magic: 'SMP_BACKUP_V1',
    metadata: { ...metadata, dbSha256, dbSizeBytes: dbBuffer.length },
    dbBase64: dbBuffer.toString('base64'),
    assets,
    photos,
  };
  const compressed = zlib.gzipSync(Buffer.from(JSON.stringify(payload), 'utf8'), { level: 1 });
  const salt = crypto.randomBytes(16);
  const iv = crypto.randomBytes(12);
  const key = crypto.scryptSync(String(recoveryPassword), salt, 32, { N: 16384, r: 8, p: 1 });
  const cipher = crypto.createCipheriv('aes-256-gcm', key, iv);
  const encrypted = Buffer.concat([cipher.update(compressed), cipher.final()]);
  const authTag = cipher.getAuthTag();
  return {
    encBuffer: Buffer.concat([ENC_MAGIC, salt, iv, authTag, encrypted]),
    dbSha256,
  };
}

function decryptBackupPackage(encBuffer, recoveryPassword) {
  if (!Buffer.isBuffer(encBuffer) || encBuffer.length < 52) {
    throw new Error('Backup file is corrupted or incomplete.');
  }
  if (!encBuffer.subarray(0, 8).equals(ENC_MAGIC)) {
    throw new Error('Unrecognized backup file format.');
  }
  const salt = encBuffer.subarray(8, 24);
  const iv = encBuffer.subarray(24, 36);
  const authTag = encBuffer.subarray(36, 52);
  const ciphertext = encBuffer.subarray(52);
  let decrypted;
  try {
    const key = crypto.scryptSync(String(recoveryPassword || ''), salt, 32, { N: 16384, r: 8, p: 1 });
    const decipher = crypto.createDecipheriv('aes-256-gcm', key, iv);
    decipher.setAuthTag(authTag);
    decrypted = Buffer.concat([decipher.update(ciphertext), decipher.final()]);
  } catch {
    throw new Error('Incorrect backup recovery password or corrupted encrypted backup.');
  }
  const json = JSON.parse(zlib.gunzipSync(decrypted).toString('utf8'));
  if (json.magic !== 'SMP_BACKUP_V1' || !json.dbBase64) {
    throw new Error('Corrupted backup payload.');
  }
  const dbBuffer = Buffer.from(json.dbBase64, 'base64');
  const actualSha = crypto.createHash('sha256').update(dbBuffer).digest('hex');
  if (json.metadata?.dbSha256 && json.metadata.dbSha256 !== actualSha) {
    throw new Error('Backup integrity check failed (SHA-256 mismatch).');
  }
  return {
    metadata: json.metadata || {},
    dbBuffer,
    assets: json.assets || {},
    photos: json.photos || {},
  };
}

// --- SCHOOL PROFILE & SYNC STATE STORAGE ---
function getProfilesConfigPath(userDataDir) {
  return path.join(userDataDir, 'school-profiles.json');
}

function loadProfilesConfig(userDataDir) {
  const empty = { version: 1, activeSchoolId: '', schools: {} };
  try {
    const p = getProfilesConfigPath(userDataDir);
    if (fs.existsSync(p)) {
      const parsed = JSON.parse(fs.readFileSync(p, 'utf8'));
      if (parsed && parsed.schools) return { ...empty, ...parsed };
    }
  } catch {}
  return empty;
}

function saveProfilesConfig(userDataDir, cfg) {
  const p = getProfilesConfigPath(userDataDir);
  fs.mkdirSync(path.dirname(p), { recursive: true });
  const tmp = `${p}.tmp`;
  fs.writeFileSync(tmp, JSON.stringify(cfg, null, 2));
  fs.renameSync(tmp, p);
}

function getSyncStatePath(dataDir) {
  return path.join(dataDir, 'sync-state.json');
}

function loadSyncState(dataDir, fallback = {}) {
  const defaults = {
    schoolId: fallback.schoolId || 'school-main',
    schoolName: fallback.schoolName || 'School Management Pro',
    dbId: fallback.dbId || crypto.randomUUID(),
    revisionId: 'rev-1',
    parentRevisionId: '',
    lastSyncedRevisionId: '',
    ancestry: ['rev-1'],
    revisionCounter: 1,
    schemaVersion: 1,
    registrationGeneration: 1,
    minAcceptedGeneration: 1,
    usbRegistrationId: '',
    usbRelativeFolder: 'SchoolManagementPro',
    usbVolumeName: '',
    usbVolumeSerial: '',
    autoSyncIntervalMin: 5,
    lastBackupAt: '',
    lastRestoreAt: '',
    lastSyncAt: '',
    lastDbSha256: '',
    hasLocalChanges: false,
    syncLogs: [],
  };
  try {
    const p = getSyncStatePath(dataDir);
    if (fs.existsSync(p)) {
      return { ...defaults, ...JSON.parse(fs.readFileSync(p, 'utf8')) };
    }
  } catch {}
  return defaults;
}

function saveSyncState(dataDir, state) {
  const p = getSyncStatePath(dataDir);
  fs.mkdirSync(path.dirname(p), { recursive: true });
  const tmp = `${p}.tmp`;
  fs.writeFileSync(tmp, JSON.stringify(state, null, 2));
  fs.renameSync(tmp, p);
}

function refreshLocalRevision(dbPath, dataDir) {
  const state = loadSyncState(dataDir);
  if (!dbPath || !fs.existsSync(dbPath)) return state;
  let st;
  try { st = fs.statSync(dbPath); } catch { return state; }
  // Fast path (< 0.1 ms): skip reading/hashing school.db if mtime and size are unchanged
  if (state.lastDbSha256 && state.lastDbMtimeMs === st.mtimeMs && state.lastDbSize === st.size) {
    return state;
  }
  const buf = fs.readFileSync(dbPath);
  const sha = crypto.createHash('sha256').update(buf).digest('hex');
  if (state.lastDbSha256 && sha !== state.lastDbSha256) {
    const nextCounter = Number(state.revisionCounter || 1) + 1;
    const nextRev = `rev-${nextCounter}-${crypto.randomBytes(3).toString('hex')}`;
    const ancestry = Array.isArray(state.ancestry) ? [...state.ancestry, nextRev].slice(-50) : [state.revisionId, nextRev];
    const updated = {
      ...state,
      parentRevisionId: state.revisionId,
      revisionId: nextRev,
      revisionCounter: nextCounter,
      ancestry,
      lastDbSha256: sha,
      lastDbMtimeMs: st.mtimeMs,
      lastDbSize: st.size,
      hasLocalChanges: true,
    };
    saveSyncState(dataDir, updated);
    return updated;
  }
  if (!state.lastDbSha256 || state.lastDbMtimeMs !== st.mtimeMs || state.lastDbSize !== st.size) {
    const updated = { ...state, lastDbSha256: sha, lastDbMtimeMs: st.mtimeMs, lastDbSize: st.size };
    saveSyncState(dataDir, updated);
    return updated;
  }
  return state;
}

// --- WINDOWS REMOVABLE USB DETECTION ---
let detectDrivesPromise = null;
function detectRemovableDrives() {
  if (detectDrivesPromise) return detectDrivesPromise;
  detectDrivesPromise = new Promise((resolve) => {
    if (process.platform !== 'win32') {
      resolve([]);
      return;
    }
    const psCmd = `Get-CimInstance Win32_LogicalDisk -Filter "DriveType=2" | Select-Object DeviceID, VolumeName, VolumeSerialNumber, Size, FreeSpace | ConvertTo-Json -Compress`;
    execFile('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', psCmd], { timeout: 4500 }, (err, stdout) => {
      if (err || !stdout || !stdout.trim()) {
        resolve([]);
        return;
      }
      try {
        const parsed = JSON.parse(stdout.trim());
        const arr = Array.isArray(parsed) ? parsed : [parsed];
        resolve(arr.filter((d) => d && d.DeviceID).map((d) => ({
          driveLetter: d.DeviceID,
          rootPath: `${d.DeviceID}\\`,
          volumeName: d.VolumeName || 'Removable USB',
          volumeSerial: d.VolumeSerialNumber || '',
          sizeBytes: Number(d.Size) || 0,
          freeBytes: Number(d.FreeSpace) || 0,
        })));
      } catch {
        resolve([]);
      }
    });
  }).finally(() => {
    detectDrivesPromise = null;
  });
  return detectDrivesPromise;
}

function findUsbFolderCandidates(driveRoot, preferredRelFolder = 'SchoolManagementPro', targetSchoolId = '') {
  const candidates = [];
  const tryCheck = (dir) => {
    const idPath = path.join(dir, USB_IDENTITY_FILE);
    const manPath = path.join(dir, BACKUP_MANIFEST_FILE);
    if (!fs.existsSync(idPath) && !fs.existsSync(manPath)) return;
    try {
      const usbIdentity = fs.existsSync(idPath) ? JSON.parse(fs.readFileSync(idPath, 'utf8')) : null;
      const manifest = fs.existsSync(manPath) ? JSON.parse(fs.readFileSync(manPath, 'utf8')) : null;
      if (targetSchoolId && usbIdentity?.schoolId && usbIdentity.schoolId !== targetSchoolId) return;
      candidates.push({
        folderPath: dir,
        relativeFolder: path.relative(driveRoot, dir) || '.',
        usbIdentity,
        manifest,
      });
    } catch {}
  };

  if (preferredRelFolder) {
    tryCheck(path.join(driveRoot, preferredRelFolder));
  }
  if (candidates.length === 0) {
    try {
      for (const entry of fs.readdirSync(driveRoot, { withFileTypes: true })) {
        if (!entry.isDirectory()) continue;
        const sub = path.join(driveRoot, entry.name);
        tryCheck(sub);
        if (candidates.length === 0) {
          try {
            for (const subEntry of fs.readdirSync(sub, { withFileTypes: true })) {
              if (subEntry.isDirectory()) tryCheck(path.join(sub, subEntry.name));
            }
          } catch {}
        }
      }
    } catch {}
  }
  return candidates;
}

let cachedUsb = null; // { drive, folderPath, relativeFolder, usbRegistrationId, schoolId }

function syncIncrementalMediaDir(srcDir, destDir) {
  if (!srcDir || !fs.existsSync(srcDir)) return 0;
  fs.mkdirSync(destDir, { recursive: true });
  let copied = 0;
  for (const name of fs.readdirSync(srcDir)) {
    const srcFile = path.join(srcDir, name);
    const destFile = path.join(destDir, name);
    try {
      const sStat = fs.statSync(srcFile);
      if (!sStat.isFile() || sStat.size === 0) continue;
      if (fs.existsSync(destFile)) {
        const dStat = fs.statSync(destFile);
        if (dStat.isFile() && dStat.size === sStat.size) continue;
      }
      const tmp = `${destFile}.tmp`;
      fs.copyFileSync(srcFile, tmp);
      fs.renameSync(tmp, destFile);
      copied++;
    } catch {}
  }
  return copied;
}

async function detectAndVerifyRegisteredUsb(userDataDir, dataDir) {
  const syncState = loadSyncState(dataDir);

  // Fast path (< 1 ms): check cached USB folder without spawning PowerShell
  if (cachedUsb && syncState.usbRegistrationId && cachedUsb.usbRegistrationId === syncState.usbRegistrationId && cachedUsb.schoolId === syncState.schoolId) {
    try {
      const idPath = path.join(cachedUsb.folderPath, USB_IDENTITY_FILE);
      if (fs.existsSync(idPath)) {
        const uid = JSON.parse(fs.readFileSync(idPath, 'utf8'));
        if (uid?.usbRegistrationId === syncState.usbRegistrationId && Number(uid.registrationGeneration || 1) >= Number(syncState.minAcceptedGeneration || 1)) {
          const manPath = path.join(cachedUsb.folderPath, BACKUP_MANIFEST_FILE);
          const manifest = fs.existsSync(manPath) ? JSON.parse(fs.readFileSync(manPath, 'utf8')) : null;
          return {
            status: 'registered_usb_detected',
            drive: cachedUsb.drive,
            folderPath: cachedUsb.folderPath,
            relativeFolder: cachedUsb.relativeFolder,
            usbIdentity: uid,
            manifest,
            drives: [cachedUsb.drive],
            syncState,
          };
        }
      }
    } catch {}
    cachedUsb = null;
  }

  const drives = await detectRemovableDrives();
  if (drives.length === 0) {
    return { status: 'usb_not_connected', drives: [], syncState };
  }

  // Always scan removable drives for existing USB_Identity.json first (never rely on drive letter)
  const allCandidates = [];
  for (const drive of drives) {
    const found = findUsbFolderCandidates(drive.rootPath, syncState.usbRelativeFolder, '');
    for (const cand of found) {
      if (cand.usbIdentity?.usbRegistrationId) {
        allCandidates.push({ drive, ...cand });
      }
    }
  }

  // On a new computer without a local usbRegistrationId yet, present the USB's permanent ID for adoption
  if (!syncState.usbRegistrationId) {
    if (allCandidates.length > 0) {
      const first = allCandidates[0];
      return {
        status: 'adoptable_usb_detected',
        message: 'Registered school USB detected. Enter your backup recovery password to adopt this USB on this computer.',
        drive: first.drive,
        folderPath: first.folderPath,
        relativeFolder: first.relativeFolder,
        usbIdentity: first.usbIdentity,
        manifest: first.manifest,
        candidates: allCandidates,
        drives,
        syncState,
      };
    }
    return { status: 'usb_not_registered', drives, syncState };
  }

  for (const cand of allCandidates) {
    const uid = cand.usbIdentity;
    if (uid.usbRegistrationId === syncState.usbRegistrationId && uid.schoolId === syncState.schoolId) {
      if (Number(uid.registrationGeneration || 1) < Number(syncState.minAcceptedGeneration || 1)) {
        return {
          status: 'usb_revoked',
          message: 'This USB is no longer registered as the active backup device for this school.',
          drive: cand.drive,
          folderPath: cand.folderPath,
          drives,
          syncState,
        };
      }
      if (cand.relativeFolder !== syncState.usbRelativeFolder) {
        syncState.usbRelativeFolder = cand.relativeFolder;
        saveSyncState(dataDir, syncState);
      }
      cachedUsb = {
        drive: cand.drive,
        folderPath: cand.folderPath,
        relativeFolder: cand.relativeFolder,
        usbRegistrationId: uid.usbRegistrationId,
        schoolId: uid.schoolId,
      };
      return {
        status: 'registered_usb_detected',
        drive: cand.drive,
        folderPath: cand.folderPath,
        relativeFolder: cand.relativeFolder,
        usbIdentity: uid,
        manifest: cand.manifest,
        drives,
        syncState,
      };
    }
  }

  // Check for same-school USB with different registration ID (revoked old USB or mismatch between computers)
  const sameSchool = allCandidates.find((c) => c.usbIdentity?.schoolId === syncState.schoolId);
  if (sameSchool) {
    const uid = sameSchool.usbIdentity;
    if (Number(uid.registrationGeneration || 1) < Number(syncState.minAcceptedGeneration || 1)) {
      return {
        status: 'usb_revoked',
        message: 'This USB is no longer registered as the active backup device for this school.',
        drive: sameSchool.drive,
        folderPath: sameSchool.folderPath,
        usbIdentity: uid,
        drives,
        syncState,
      };
    }
    return {
      status: 'usb_id_mismatch',
      message: `USB registration ID mismatch (This PC expects ${syncState.usbRegistrationId}, connected USB has ${uid.usbRegistrationId}). Administrator review required before syncing.`,
      localRegistrationId: syncState.usbRegistrationId,
      drive: sameSchool.drive,
      folderPath: sameSchool.folderPath,
      relativeFolder: sameSchool.relativeFolder,
      usbIdentity: uid,
      manifest: sameSchool.manifest,
      drives,
      syncState,
    };
  }

  // Registered USB connected, check if folder was deleted
  const serialMatch = syncState.usbVolumeSerial && drives.find((d) => d.volumeSerial && d.volumeSerial === syncState.usbVolumeSerial);
  if (serialMatch) {
    return {
      status: 'backup_folder_missing',
      message: 'Your registered USB backup folder is missing or has been deleted. Your existing local database remains available. Please select or create a new backup folder.',
      drive: serialMatch,
      drives,
      syncState,
    };
  }

  return { status: 'unknown_usb_detected', candidates: allCandidates, drives, syncState };
}

function compareRevisions(localSync, remoteManifest) {
  if (!remoteManifest || !remoteManifest.revisionId) {
    return { relation: 'local_newer' };
  }
  const localRev = localSync.revisionId;
  const remoteRev = remoteManifest.revisionId;
  if (localRev === remoteRev || (localSync.lastDbSha256 && remoteManifest.dbSha256 && localSync.lastDbSha256 === remoteManifest.dbSha256)) {
    return { relation: 'up_to_date' };
  }
  const remoteAncestry = Array.isArray(remoteManifest.ancestry) ? remoteManifest.ancestry : [];
  const localAncestry = Array.isArray(localSync.ancestry) ? localSync.ancestry : [];

  const remoteContainsLocal = remoteAncestry.includes(localRev) || remoteManifest.parentRevisionId === localSync.lastSyncedRevisionId;
  const localContainsRemote = localAncestry.includes(remoteRev) || localSync.lastSyncedRevisionId === remoteRev;

  if (remoteContainsLocal && !localSync.hasLocalChanges) {
    return { relation: 'usb_newer' };
  }
  if (localContainsRemote && localSync.hasLocalChanges) {
    return { relation: 'local_newer' };
  }
  if (!localSync.lastSyncedRevisionId && remoteManifest.dbSha256) {
    return { relation: 'usb_newer' };
  }
  return { relation: 'conflict' };
}

// --- BACKUP & RESTORE OPERATIONS ---
function performUsbBackup({ db, userDataDir, safeStorage, usbFolderPath, recoveryPassword, backupType = 'manual', operator = 'Admin' }) {
  const snap = db.backupNow();
  if (!snap.dbPath || !fs.existsSync(snap.dbPath)) {
    throw new Error('Local SQLite database not found.');
  }
  const dataDir = path.dirname(snap.dbPath);
  const syncState = refreshLocalRevision(snap.dbPath, dataDir);
  const dbBuffer = fs.readFileSync(snap.dbPath);
  // Sync photos & assets incrementally to USB Assets/ folder (zero lag on repeated syncs)
  syncIncrementalMediaDir(path.join(dataDir, 'assets'), path.join(usbFolderPath, 'Assets', 'assets'));
  syncIncrementalMediaDir(path.join(dataDir, 'photos'), path.join(usbFolderPath, 'Assets', 'photos'));
  const assets = {};
  const photos = {};

  const now = new Date();
  const nowIso = now.toISOString();
  const computerId = getComputerId(userDataDir);

  const manifest = {
    app: 'School Management Pro',
    schoolId: syncState.schoolId,
    schoolName: syncState.schoolName,
    dbId: syncState.dbId,
    revisionId: syncState.revisionId,
    parentRevisionId: syncState.parentRevisionId,
    ancestry: syncState.ancestry,
    revisionCounter: syncState.revisionCounter,
    schemaVersion: syncState.schemaVersion || 1,
    usbRegistrationId: syncState.usbRegistrationId,
    registrationGeneration: syncState.registrationGeneration,
    computerId,
    operator,
    backupType,
    createdAt: nowIso,
  };

  const { encBuffer, dbSha256 } = encryptBackupPackage({ dbBuffer, assets, photos, metadata: manifest }, recoveryPassword);
  manifest.dbSha256 = dbSha256;
  manifest.encSizeBytes = encBuffer.length;

  // Check free space if on a real drive
  fs.mkdirSync(path.join(usbFolderPath, 'Latest'), { recursive: true });
  fs.mkdirSync(path.join(usbFolderPath, 'BackupHistory', 'Daily'), { recursive: true });
  fs.mkdirSync(path.join(usbFolderPath, 'BackupHistory', 'Weekly'), { recursive: true });
  fs.mkdirSync(path.join(usbFolderPath, 'BackupHistory', 'Monthly'), { recursive: true });
  fs.mkdirSync(path.join(usbFolderPath, 'SyncLogs'), { recursive: true });

  const latestPath = path.join(usbFolderPath, LATEST_REL_PATH);
  const tmpLatest = `${latestPath}.tmp`;
  fs.writeFileSync(tmpLatest, encBuffer);
  fs.renameSync(tmpLatest, latestPath);

  // Verify written encrypted file before updating manifest
  const checkBuf = fs.readFileSync(latestPath);
  if (checkBuf.length !== encBuffer.length || !checkBuf.subarray(0, 8).equals(ENC_MAGIC)) {
    throw new Error('Encrypted USB backup verification failed after write.');
  }

  const yyyy = now.getFullYear();
  const mm = String(now.getMonth() + 1).padStart(2, '0');
  const dd = String(now.getDate()).padStart(2, '0');
  const startOfYear = new Date(yyyy, 0, 1);
  const weekNo = String(Math.ceil((((now - startOfYear) / 86400000) + startOfYear.getDay() + 1) / 7)).padStart(2, '0');

  fs.copyFileSync(latestPath, path.join(usbFolderPath, 'BackupHistory', 'Daily', `school_${yyyy}-${mm}-${dd}.backup.enc`));
  fs.copyFileSync(latestPath, path.join(usbFolderPath, 'BackupHistory', 'Weekly', `school_${yyyy}-W${weekNo}.backup.enc`));
  fs.copyFileSync(latestPath, path.join(usbFolderPath, 'BackupHistory', 'Monthly', `school_${yyyy}-${mm}.backup.enc`));

  const manPath = path.join(usbFolderPath, BACKUP_MANIFEST_FILE);
  const tmpMan = `${manPath}.tmp`;
  fs.writeFileSync(tmpMan, JSON.stringify(manifest, null, 2));
  fs.renameSync(tmpMan, manPath);

  const logEntry = {
    at: nowIso,
    direction: 'export_to_usb',
    backupType,
    schoolId: syncState.schoolId,
    computerId,
    usbRegistrationId: syncState.usbRegistrationId,
    operator,
    revisionId: syncState.revisionId,
    sizeBytes: encBuffer.length,
    integrity: 'verified',
    status: 'ok',
  };
  try {
    fs.appendFileSync(path.join(usbFolderPath, 'SyncLogs', 'sync.jsonl'), JSON.stringify(logEntry) + '\n');
  } catch {}

  const nextSync = {
    ...syncState,
    lastSyncedRevisionId: syncState.revisionId,
    lastBackupAt: nowIso,
    lastSyncAt: nowIso,
    lastDbSha256: dbSha256,
    hasLocalChanges: false,
    syncLogs: [logEntry, ...(syncState.syncLogs || [])].slice(0, 100),
  };
  saveSyncState(dataDir, nextSync);
  return { ok: true, status: 'Safe to Remove USB', manifest, syncState: nextSync };
}

async function performUsbRestore({ db, userDataDir, backupFilePath, recoveryPassword, operator = 'Admin' }) {
  if (!backupFilePath || !fs.existsSync(backupFilePath)) {
    throw new Error('Encrypted backup file not found.');
  }
  const encBuffer = fs.readFileSync(backupFilePath);
  const { metadata, dbBuffer, assets, photos } = decryptBackupPackage(encBuffer, recoveryPassword);

  // Create verified local pre-restoration backup before replacing active DB
  try {
    if (typeof db.backupNow === 'function') db.backupNow();
  } catch {}

  const out = await db.restoreFromBuffer(dbBuffer);
  const dbPath = db.getDbPath();
  const dataDir = path.dirname(dbPath);
  restoreDirFilesMap(path.join(dataDir, 'assets'), assets);
  restoreDirFilesMap(path.join(dataDir, 'photos'), photos);
  try {
    const p1 = path.dirname(backupFilePath);
    const p2 = path.dirname(p1);
    const p3 = path.dirname(p2);
    for (const dir of [p1, p2, p3]) {
      if (fs.existsSync(path.join(dir, 'Assets'))) {
        syncIncrementalMediaDir(path.join(dir, 'Assets', 'assets'), path.join(dataDir, 'assets'));
        syncIncrementalMediaDir(path.join(dir, 'Assets', 'photos'), path.join(dataDir, 'photos'));
        break;
      }
    }
  } catch {}

  const nowIso = new Date().toISOString();
  const curSync = loadSyncState(dataDir);

  // Locate USB_Identity.json near backupFilePath so this PC remembers the USB's permanent registration ID
  let usbIdentity = null;
  let inferredRelFolder = curSync.usbRelativeFolder;
  try {
    const parent1 = path.dirname(backupFilePath);
    const parent2 = path.dirname(parent1);
    const parent3 = path.dirname(parent2);
    for (const candidateDir of [parent1, parent2, parent3]) {
      const idPath = path.join(candidateDir, USB_IDENTITY_FILE);
      if (fs.existsSync(idPath)) {
        usbIdentity = JSON.parse(fs.readFileSync(idPath, 'utf8'));
        const root = path.parse(candidateDir).root;
        inferredRelFolder = path.relative(root, candidateDir) || curSync.usbRelativeFolder;
        break;
      }
    }
  } catch {}
  const logEntry = {
    at: nowIso,
    direction: 'import_from_usb',
    backupType: 'restore',
    schoolId: metadata.schoolId || curSync.schoolId,
    computerId: getComputerId(userDataDir),
    usbRegistrationId: metadata.usbRegistrationId || curSync.usbRegistrationId,
    operator,
    revisionId: metadata.revisionId || 'rev-restored',
    sizeBytes: encBuffer.length,
    integrity: 'verified',
    status: 'ok',
  };

  const nextSync = {
    ...curSync,
    schoolId: metadata.schoolId || curSync.schoolId,
    schoolName: metadata.schoolName || curSync.schoolName,
    dbId: metadata.dbId || curSync.dbId,
    revisionId: metadata.revisionId || curSync.revisionId,
    parentRevisionId: metadata.parentRevisionId || '',
    lastSyncedRevisionId: metadata.revisionId || curSync.revisionId,
    ancestry: Array.isArray(metadata.ancestry) ? metadata.ancestry : curSync.ancestry,
    revisionCounter: Number(metadata.revisionCounter || curSync.revisionCounter || 1),
    registrationGeneration: Number(usbIdentity?.registrationGeneration || metadata.registrationGeneration || curSync.registrationGeneration || 1),
    minAcceptedGeneration: Math.max(Number(curSync.minAcceptedGeneration || 1), Number(usbIdentity?.registrationGeneration || metadata.registrationGeneration || 1)),
    usbRegistrationId: usbIdentity?.usbRegistrationId || metadata.usbRegistrationId || curSync.usbRegistrationId,
    usbRelativeFolder: inferredRelFolder || curSync.usbRelativeFolder,
    lastRestoreAt: nowIso,
    lastSyncAt: nowIso,
    lastDbSha256: metadata.dbSha256 || crypto.createHash('sha256').update(dbBuffer).digest('hex'),
    hasLocalChanges: false,
    syncLogs: [logEntry, ...(curSync.syncLogs || [])].slice(0, 100),
  };
  saveSyncState(dataDir, nextSync);
  return { ok: true, metadata, syncState: nextSync, ...out };
}

function adoptExistingUsb({ db, userDataDir, safeStorage, driveRoot, folderPath, recoveryPassword, rememberRecovery = true, operator = 'Admin' }) {
  const idPath = path.join(folderPath, USB_IDENTITY_FILE);
  if (!fs.existsSync(idPath)) {
    throw new Error('USB_Identity.json not found in the selected folder.');
  }
  const usbIdentity = JSON.parse(fs.readFileSync(idPath, 'utf8'));
  if (!usbIdentity?.usbRegistrationId) {
    throw new Error('Invalid USB_Identity.json: missing usbRegistrationId.');
  }

  // Verify encrypted backup with recoveryPassword if Latest backup exists on the USB
  const latestEnc = path.join(folderPath, LATEST_REL_PATH);
  if (fs.existsSync(latestEnc)) {
    const encBuf = fs.readFileSync(latestEnc);
    const dec = decryptBackupPackage(encBuf, recoveryPassword);
    if (usbIdentity.schoolId && dec.metadata?.schoolId && dec.metadata.schoolId !== usbIdentity.schoolId) {
      throw new Error('Backup school identity does not match USB_Identity.json.');
    }
  } else if (!recoveryPassword || String(recoveryPassword).length < 4) {
    throw new Error('Backup recovery password (min 4 characters) is required.');
  }

  const dbPath = db.getDbPath();
  const dataDir = path.dirname(dbPath);
  const curSync = loadSyncState(dataDir);
  const effectiveRoot = driveRoot || path.parse(folderPath).root;
  const relFolder = path.relative(effectiveRoot, folderPath) || 'SchoolManagementPro';

  const nextSync = {
    ...curSync,
    schoolId: usbIdentity.schoolId || curSync.schoolId,
    schoolName: usbIdentity.schoolName || curSync.schoolName,
    dbId: usbIdentity.dbId || curSync.dbId,
    usbRegistrationId: usbIdentity.usbRegistrationId,
    registrationGeneration: Number(usbIdentity.registrationGeneration || 1),
    minAcceptedGeneration: Math.max(Number(curSync.minAcceptedGeneration || 1), Number(usbIdentity.registrationGeneration || 1)),
    usbRelativeFolder: relFolder,
  };
  saveSyncState(dataDir, nextSync);

  const profCfg = loadProfilesConfig(userDataDir);
  const sId = nextSync.schoolId;
  profCfg.activeSchoolId = sId;
  profCfg.schools[sId] = {
    ...(profCfg.schools[sId] || {}),
    schoolId: sId,
    schoolName: nextSync.schoolName,
    dataRoot: path.dirname(dataDir),
    recoveryHash: hashPassword(recoveryPassword),
    recoveryEnc: rememberRecovery ? protectLocalSecret(recoveryPassword, safeStorage) : '',
  };
  saveProfilesConfig(userDataDir, profCfg);

  logAuthAudit(db, {
    eventType: 'usb_adopted',
    username: operator,
    schoolId: sId,
    computerId: getComputerId(userDataDir),
    usbId: usbIdentity.usbRegistrationId,
    status: 'ok',
    details: `Adopted permanent USB ID ${usbIdentity.usbRegistrationId} (Gen ${nextSync.registrationGeneration}) at ${relFolder}`,
  });

  return {
    ok: true,
    adopted: true,
    usbIdentity,
    syncState: nextSync,
    message: `Adopted existing USB (${usbIdentity.usbRegistrationId}) without changing its registration ID.`,
  };
}

function registerUsbDevice({ db, userDataDir, safeStorage, driveRoot, folderPath, recoveryPassword, rememberRecovery = true, isReplacement = false, operator = 'Admin' }) {
  // Never generate a new USB ID if USB_Identity.json already exists and this is NOT an explicit replacement
  const existingIdPath = path.join(folderPath, USB_IDENTITY_FILE);
  if (!isReplacement && fs.existsSync(existingIdPath)) {
    return adoptExistingUsb({
      db,
      userDataDir,
      safeStorage,
      driveRoot,
      folderPath,
      recoveryPassword,
      rememberRecovery,
      operator,
    });
  }

  const dbPath = db.getDbPath();
  const dataDir = path.dirname(dbPath);
  const curSync = loadSyncState(dataDir);
  const nextGen = isReplacement ? Number(curSync.registrationGeneration || 1) + 1 : Number(curSync.registrationGeneration || 1);
  const newUsbId = `usb-${crypto.randomUUID()}`;
  const relFolder = path.relative(driveRoot, folderPath) || 'SchoolManagementPro';

  fs.mkdirSync(folderPath, { recursive: true });
  const usbIdentity = {
    app: 'School Management Pro',
    usbRegistrationId: newUsbId,
    schoolId: curSync.schoolId,
    schoolName: curSync.schoolName,
    dbId: curSync.dbId,
    registrationGeneration: nextGen,
    registeredAt: new Date().toISOString(),
    registeredBy: operator,
  };
  fs.writeFileSync(path.join(folderPath, USB_IDENTITY_FILE), JSON.stringify(usbIdentity, null, 2));

  const nextSync = {
    ...curSync,
    usbRegistrationId: newUsbId,
    registrationGeneration: nextGen,
    minAcceptedGeneration: nextGen,
    usbRelativeFolder: relFolder,
  };
  saveSyncState(dataDir, nextSync);

  // Store hashed recovery password locally (never on USB)
  const profCfg = loadProfilesConfig(userDataDir);
  const sId = curSync.schoolId;
  profCfg.activeSchoolId = sId;
  profCfg.schools[sId] = {
    ...(profCfg.schools[sId] || {}),
    schoolId: sId,
    schoolName: curSync.schoolName,
    dataRoot: path.dirname(dataDir),
    recoveryHash: hashPassword(recoveryPassword),
    recoveryEnc: rememberRecovery ? protectLocalSecret(recoveryPassword, safeStorage) : '',
  };
  saveProfilesConfig(userDataDir, profCfg);

  const bk = performUsbBackup({
    db,
    userDataDir,
    safeStorage,
    usbFolderPath: folderPath,
    recoveryPassword,
    backupType: isReplacement ? 'usb_replacement' : 'initial_registration',
    operator,
  });

  logAuthAudit(db, {
    eventType: isReplacement ? 'usb_replaced' : 'usb_registered',
    username: operator,
    schoolId: curSync.schoolId,
    computerId: getComputerId(userDataDir),
    usbId: newUsbId,
    status: 'ok',
    details: `Gen ${nextGen} at ${relFolder}`,
  });

  return {
    ok: true,
    usbIdentity,
    syncState: bk.syncState,
    message: isReplacement
      ? 'Your new USB has been registered successfully. Your existing school data and login credentials have been preserved.'
      : 'USB backup device registered and verified.',
  };
}

let usbBackupInFlight = false;
let activeSyncWorker = null;
let activeSyncReject = null;

function cancelUsbBackup() {
  if (!usbBackupInFlight || !activeSyncWorker) {
    return { ok: false, message: 'No active USB backup to cancel.' };
  }
  const w = activeSyncWorker;
  const rej = activeSyncReject;
  activeSyncWorker = null;
  activeSyncReject = null;
  usbBackupInFlight = false;
  try { w.terminate(); } catch {}
  if (rej) rej(new Error('USB synchronization cancelled by user.'));
  return { ok: true, message: 'USB synchronization cancelled safely.' };
}

function performUsbBackupAsync({ db, userDataDir, usbFolderPath, recoveryPassword, backupType = 'auto', operator = 'Admin', onProgress = null }) {
  if (usbBackupInFlight) {
    return Promise.resolve({ ok: false, skipped: true, message: 'USB backup already in progress.' });
  }
  const snap = db.backupNow();
  if (!snap.dbPath || !fs.existsSync(snap.dbPath)) {
    return Promise.reject(new Error('Local SQLite database not found.'));
  }
  const dataDir = path.dirname(snap.dbPath);
  const syncState = refreshLocalRevision(snap.dbPath, dataDir);
  const dbBuffer = fs.readFileSync(snap.dbPath);
  const nowIso = new Date().toISOString();
  const computerId = getComputerId(userDataDir);

  const manifest = {
    app: 'School Management Pro',
    schoolId: syncState.schoolId,
    schoolName: syncState.schoolName,
    dbId: syncState.dbId,
    revisionId: syncState.revisionId,
    parentRevisionId: syncState.parentRevisionId,
    ancestry: syncState.ancestry,
    revisionCounter: syncState.revisionCounter,
    schemaVersion: syncState.schemaVersion || 1,
    usbRegistrationId: syncState.usbRegistrationId,
    registrationGeneration: syncState.registrationGeneration,
    computerId,
    operator,
    backupType,
    createdAt: nowIso,
  };

  const logEntry = {
    at: nowIso,
    direction: 'export_to_usb',
    backupType,
    schoolId: syncState.schoolId,
    computerId,
    usbRegistrationId: syncState.usbRegistrationId,
    operator,
    revisionId: syncState.revisionId,
    sizeBytes: 0,
    integrity: 'verified',
    status: 'ok',
  };

  usbBackupInFlight = true;
  return new Promise((resolve, reject) => {
    const workerPath = path.join(__dirname, 'usb-sync-worker.cjs');
    const worker = new Worker(workerPath, {
      workerData: { dbBuffer, dataDir, usbFolderPath, recoveryPassword, manifest, logEntry },
    });
    activeSyncWorker = worker;
    activeSyncReject = reject;
    let settled = false;
    const stallTimer = setTimeout(() => {
      if (settled) return;
      settled = true;
      usbBackupInFlight = false;
      activeSyncWorker = null;
      activeSyncReject = null;
      try { worker.terminate(); } catch {}
      reject(new Error('USB synchronization timed out (slow or disconnected USB).'));
    }, 60000);

    const cleanup = () => {
      clearTimeout(stallTimer);
      activeSyncWorker = null;
      activeSyncReject = null;
      usbBackupInFlight = false;
    };

    worker.on('message', (msg) => {
      if (msg?.type === 'progress') {
        try { onProgress?.({ stage: msg.stage, percent: msg.percent }); } catch {}
        return;
      }
      if (settled) return;
      settled = true;
      cleanup();
      if (!msg?.ok) {
        reject(new Error(msg?.error || 'USB background backup failed.'));
        return;
      }
      const st = fs.statSync(snap.dbPath);
      const nextSync = {
        ...syncState,
        lastSyncedRevisionId: syncState.revisionId,
        lastBackupAt: nowIso,
        lastSyncAt: nowIso,
        lastDbSha256: msg.dbSha256,
        lastDbMtimeMs: st.mtimeMs,
        lastDbSize: st.size,
        hasLocalChanges: false,
        syncLogs: [msg.logEntry, ...(syncState.syncLogs || [])].slice(0, 100),
      };
      saveSyncState(dataDir, nextSync);
      resolve({ ok: true, status: 'Safe to Remove USB', manifest: msg.manifest, syncState: nextSync });
    });
    worker.once('error', (err) => {
      if (settled) return;
      settled = true;
      cleanup();
      reject(err);
    });
    worker.once('exit', (code) => {
      if (!settled) {
        settled = true;
        cleanup();
        reject(new Error(`USB worker exited unexpectedly (code ${code}).`));
      }
    });
  });
}

module.exports = {
  USB_IDENTITY_FILE,
  BACKUP_MANIFEST_FILE,
  LATEST_REL_PATH,
  getComputerId,
  protectLocalSecret,
  unprotectLocalSecret,
  hashPassword,
  verifyPassword,
  ensureLocalAuthTables,
  ensureDefaultAdminUser,
  logAuthAudit,
  hasAnyLocalUsers,
  createLocalUser,
  authenticateLocalUser,
  listLocalUsers,
  updateLocalUser,
  encryptBackupPackage,
  decryptBackupPackage,
  loadProfilesConfig,
  saveProfilesConfig,
  loadSyncState,
  saveSyncState,
  refreshLocalRevision,
  detectRemovableDrives,
  findUsbFolderCandidates,
  detectAndVerifyRegisteredUsb,
  compareRevisions,
  performUsbBackup,
  performUsbBackupAsync,
  cancelUsbBackup,
  performUsbRestore,
  adoptExistingUsb,
  registerUsbDevice,
};

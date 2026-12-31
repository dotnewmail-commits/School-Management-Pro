const { parentPort, workerData } = require('worker_threads');
const crypto = require('crypto');
const fs = require('fs');
const path = require('path');
const zlib = require('zlib');

const ENC_MAGIC = Buffer.from('SMPENC01', 'utf8');
const BACKUP_MANIFEST_FILE = 'Backup_Manifest.json';
const LATEST_REL_PATH = path.join('Latest', 'SchoolDatabase.backup.enc');

function emitProgress(stage, percent) {
  try {
    parentPort.postMessage({ type: 'progress', stage, percent });
  } catch {}
}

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

try {
  const { dbBuffer: rawDbBuf, dataDir, usbFolderPath, recoveryPassword, manifest, logEntry } = workerData;
  const dbBuffer = Buffer.from(rawDbBuf);

  emitProgress('Checking USB', 10);
  if (!usbFolderPath) {
    throw new Error('USB backup folder path is missing.');
  }

  emitProgress('Comparing database versions', 20);
  const dbSha256 = crypto.createHash('sha256').update(dbBuffer).digest('hex');

  emitProgress('Preparing backup', 35);
  const fullMeta = { ...manifest, dbSha256, dbSizeBytes: dbBuffer.length };
  const payload = {
    magic: 'SMP_BACKUP_V1',
    metadata: fullMeta,
    dbBase64: dbBuffer.toString('base64'),
    assets: {},
    photos: {},
  };

  const compressed = zlib.gzipSync(Buffer.from(JSON.stringify(payload), 'utf8'), { level: 1 });
  const salt = crypto.randomBytes(16);
  const iv = crypto.randomBytes(12);
  const key = crypto.scryptSync(String(recoveryPassword), salt, 32, { N: 16384, r: 8, p: 1 });
  const cipher = crypto.createCipheriv('aes-256-gcm', key, iv);
  const encrypted = Buffer.concat([cipher.update(compressed), cipher.final()]);
  const authTag = cipher.getAuthTag();
  const encBuffer = Buffer.concat([ENC_MAGIC, salt, iv, authTag, encrypted]);
  fullMeta.encSizeBytes = encBuffer.length;

  emitProgress('Copying data', 55);
  fs.mkdirSync(path.join(usbFolderPath, 'Latest'), { recursive: true });
  fs.mkdirSync(path.join(usbFolderPath, 'BackupHistory', 'Daily'), { recursive: true });
  fs.mkdirSync(path.join(usbFolderPath, 'BackupHistory', 'Weekly'), { recursive: true });
  fs.mkdirSync(path.join(usbFolderPath, 'BackupHistory', 'Monthly'), { recursive: true });
  fs.mkdirSync(path.join(usbFolderPath, 'SyncLogs'), { recursive: true });

  // Check free USB disk space (require at least encBuffer.length * 2 + 1 MB headroom)
  if (typeof fs.statfsSync === 'function') {
    try {
      const stfs = fs.statfsSync(usbFolderPath);
      const freeBytes = Number(stfs.bavail) * Number(stfs.bsize);
      if (freeBytes > 0 && freeBytes < encBuffer.length * 2 + 1024 * 1024) {
        throw new Error('Insufficient USB storage space for encrypted backup.');
      }
    } catch (e) {
      if (String(e?.message || '').includes('Insufficient USB')) throw e;
    }
  }

  syncIncrementalMediaDir(path.join(dataDir, 'assets'), path.join(usbFolderPath, 'Assets', 'assets'));
  emitProgress('Copying data', 70);
  syncIncrementalMediaDir(path.join(dataDir, 'photos'), path.join(usbFolderPath, 'Assets', 'photos'));
  emitProgress('Copying data', 80);

  const latestPath = path.join(usbFolderPath, LATEST_REL_PATH);
  const tmpLatest = `${latestPath}.tmp`;
  fs.writeFileSync(tmpLatest, encBuffer);
  fs.renameSync(tmpLatest, latestPath);

  emitProgress('Verifying backup', 90);
  const checkBuf = fs.readFileSync(latestPath);
  if (checkBuf.length !== encBuffer.length || !checkBuf.subarray(0, 8).equals(ENC_MAGIC)) {
    throw new Error('Encrypted USB backup verification failed after write.');
  }

  const now = new Date();
  const yyyy = now.getFullYear();
  const mm = String(now.getMonth() + 1).padStart(2, '0');
  const dd = String(now.getDate()).padStart(2, '0');
  const startOfYear = new Date(yyyy, 0, 1);
  const weekNo = String(Math.ceil((((now - startOfYear) / 86400000) + startOfYear.getDay() + 1) / 7)).padStart(2, '0');

  fs.copyFileSync(latestPath, path.join(usbFolderPath, 'BackupHistory', 'Daily', `school_${yyyy}-${mm}-${dd}.backup.enc`));
  const weeklyDest = path.join(usbFolderPath, 'BackupHistory', 'Weekly', `school_${yyyy}-W${weekNo}.backup.enc`);
  const monthlyDest = path.join(usbFolderPath, 'BackupHistory', 'Monthly', `school_${yyyy}-${mm}.backup.enc`);
  if (!fs.existsSync(weeklyDest)) fs.copyFileSync(latestPath, weeklyDest);
  if (!fs.existsSync(monthlyDest)) fs.copyFileSync(latestPath, monthlyDest);

  const manPath = path.join(usbFolderPath, BACKUP_MANIFEST_FILE);
  const tmpMan = `${manPath}.tmp`;
  fs.writeFileSync(tmpMan, JSON.stringify(fullMeta, null, 2));
  fs.renameSync(tmpMan, manPath);

  const finalLog = { ...logEntry, sizeBytes: encBuffer.length };
  try {
    fs.appendFileSync(path.join(usbFolderPath, 'SyncLogs', 'sync.jsonl'), JSON.stringify(finalLog) + '\n');
  } catch {}

  emitProgress('Synchronization complete', 100);
  parentPort.postMessage({ type: 'done', ok: true, dbSha256, manifest: fullMeta, logEntry: finalLog });
} catch (err) {
  parentPort.postMessage({ type: 'done', ok: false, error: String(err?.message || err) });
}

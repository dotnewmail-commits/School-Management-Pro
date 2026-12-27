const assert = require('assert');
const fs = require('fs');
const os = require('os');
const path = require('path');

const db = require('../electron/db.cjs');

async function runTests() {
  const disposableRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'smp-bh-test-'));
  console.log('[TEST] Using disposable test directory:', disposableRoot);

  try {
    // 1. Initialize disposable SQLite database (never touches live data/school.db)
    await db.initDatabase(disposableRoot);
    db.runSql('CREATE TABLE students (admission_no INTEGER PRIMARY KEY, name TEXT NOT NULL)');
    db.runSql('CREATE TABLE fee_bills (id INTEGER PRIMARY KEY, admission_no INTEGER, amount INTEGER)');
    db.runSql('INSERT INTO students (admission_no, name) VALUES (?, ?)', [101, 'Test Student A']);
    db.runSql('INSERT INTO students (admission_no, name) VALUES (?, ?)', [102, 'Test Student B']);
    db.runSql('INSERT INTO fee_bills (id, admission_no, amount) VALUES (?, ?, ?)', [1, 101, 3500]);

    // 2. Run backupNow() and verify Backup Health status & timestamp
    const snap = db.backupNow();
    assert.strictEqual(snap.ok, true, 'backupNow() should succeed on disposable DB');
    assert.ok(fs.existsSync(snap.dailyPath), 'Daily backup file should exist');
    assert.strictEqual(snap.health.lastStatus, 'ok', 'lastStatus should be ok');
    assert.ok(!Number.isNaN(Date.parse(snap.health.lastSuccessAt)), 'lastSuccessAt should be a valid ISO timestamp');
    assert.strictEqual(snap.health.lastError, '', 'lastError should be empty after success');

    // Snapshot live disposable DB & backup bytes before safe restore test
    const liveBytesBefore = fs.readFileSync(snap.dbPath);
    const backupBytesBefore = fs.readFileSync(snap.dailyPath);

    // 3. Run Safe Restore Test in isolated temp directory
    const beforeTmpCount = fs.readdirSync(os.tmpdir()).filter((f) => f.startsWith('smp-restore-test-')).length;
    const passRes = await db.runSafeRestoreTest();
    const afterTmpCount = fs.readdirSync(os.tmpdir()).filter((f) => f.startsWith('smp-restore-test-')).length;

    assert.strictEqual(passRes.status, 'pass', `Expected pass, got fail: ${passRes.error}`);
    assert.strictEqual(passRes.integrityOk, true, 'PRAGMA integrity_check should be ok');
    assert.strictEqual(passRes.tableCount, 2, 'Should find 2 tables in disposable backup');
    assert.strictEqual(passRes.rowCounts.students, 2, 'Should read 2 student rows');
    assert.strictEqual(passRes.rowCounts.fee_bills, 1, 'Should read 1 fee_bill row');
    assert.strictEqual(afterTmpCount, beforeTmpCount, 'Isolated temp dir should be cleaned up');

    // Confirm live disposable DB and production backup file were NOT altered
    assert.deepStrictEqual(fs.readFileSync(snap.dbPath), liveBytesBefore, 'Live DB must remain unchanged');
    assert.deepStrictEqual(fs.readFileSync(snap.dailyPath), backupBytesBefore, 'Backup file must remain unchanged');

    // 4. Test Safe Restore Test failure on a corrupted backup copy
    const corruptFile = path.join(disposableRoot, 'corrupt_backup.db');
    fs.writeFileSync(corruptFile, Buffer.from('NOT_A_VALID_SQLITE_FILE'));
    const failRes = await db.runSafeRestoreTest({ backupFilePath: corruptFile });
    assert.strictEqual(failRes.status, 'fail', 'Corrupted backup must report fail');
    assert.ok(failRes.error && failRes.error.length > 0, 'Failure reason must be reported');

    // 5. Test Backup Failure alert when daily backup target cannot be written
    // Place a directory at the exact today backup file path to force atomicWriteBuffer to fail
    fs.unlinkSync(snap.dailyPath);
    fs.mkdirSync(snap.dailyPath, { recursive: true });
    const failSnap = db.backupNow();
    assert.strictEqual(failSnap.ok, false, 'backupNow() should report ok=false when daily write fails');
    assert.strictEqual(failSnap.health.lastStatus, 'error', 'lastStatus should become error on write failure');
    assert.ok(failSnap.health.lastError.length > 0, 'lastError should describe the failure');
    assert.strictEqual(failSnap.health.lastSuccessAt, snap.health.lastSuccessAt, 'lastSuccessAt must preserve last successful backup time');

    console.log('[PASS] All Backup Health & Safe Restore Test checks passed!');
  } finally {
    fs.rmSync(disposableRoot, { recursive: true, force: true });
  }
}

runTests().catch((err) => {
  console.error('[FAIL]', err);
  process.exit(1);
});

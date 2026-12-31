const assert = require('assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const dbMod = require('../electron/db.cjs');
const usbAuth = require('../electron/local-auth-usb.cjs');

async function runTests() {
  const tmpRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'smp-offline-usb-'));
  const schoolPcDir = path.join(tmpRoot, 'SchoolPC');
  const usbDriveRoot = path.join(tmpRoot, 'UsbDriveE');
  const usbFolder = path.join(usbDriveRoot, 'SchoolManagementPro');
  const userDataDir = path.join(tmpRoot, 'UserData');
  fs.mkdirSync(usbFolder, { recursive: true });
  fs.mkdirSync(userDataDir, { recursive: true });

  const safeStorage = { isEncryptionAvailable: () => false };

  // 1. Initialize isolated school DB & create local admin + staff accounts
  await dbMod.initDatabase(schoolPcDir);
  usbAuth.ensureLocalAuthTables(dbMod);

  const admin = usbAuth.createLocalUser(dbMod, {
    username: 'admin',
    displayName: 'School Admin',
    role: 'admin',
    permissions: ['*'],
    password: 'AdminPassword123',
  });
  assert.strictEqual(admin.role, 'admin');

  const staff = usbAuth.createLocalUser(dbMod, {
    username: 'cashier',
    displayName: 'Fee Cashier',
    role: 'staff',
    permissions: ['fee-collection'],
    password: 'StaffPassword123',
  });
  assert.strictEqual(staff.role, 'staff');

  // Verify scrypt hash (never plain text)
  const rawRow = dbMod.queryOne("SELECT password_hash FROM local_users WHERE username = 'admin'");
  assert.ok(rawRow.password_hash.startsWith('scrypt:16384:8:1:'));
  assert.ok(!rawRow.password_hash.includes('AdminPassword123'));

  // Auth success & failed attempt lockout
  const okLogin = usbAuth.authenticateLocalUser(dbMod, { username: 'admin', password: 'AdminPassword123' });
  assert.strictEqual(okLogin.ok, true);

  for (let i = 0; i < 5; i++) {
    const bad = usbAuth.authenticateLocalUser(dbMod, { username: 'cashier', password: 'WrongPassword' });
    assert.strictEqual(bad.ok, false);
  }
  const locked = usbAuth.authenticateLocalUser(dbMod, { username: 'cashier', password: 'StaffPassword123' });
  assert.strictEqual(locked.ok, false);
  assert.ok(locked.error.includes('locked'));

  // Deactivate & reactivate
  usbAuth.updateLocalUser(dbMod, { id: staff.id, isActive: false });
  const deact = usbAuth.authenticateLocalUser(dbMod, { username: 'cashier', password: 'StaffPassword123' });
  assert.strictEqual(deact.ok, false);
  assert.ok(deact.error.includes('deactivated'));

  // 2. Register USB & create AES-256-GCM encrypted backup
  const regRes = usbAuth.registerUsbDevice({
    db: dbMod,
    userDataDir,
    safeStorage,
    driveRoot: usbDriveRoot,
    folderPath: usbFolder,
    recoveryPassword: 'RecoverySecret99',
    operator: 'admin',
  });
  assert.strictEqual(regRes.ok, true);
  assert.ok(fs.existsSync(path.join(usbFolder, usbAuth.USB_IDENTITY_FILE)));
  assert.ok(fs.existsSync(path.join(usbFolder, usbAuth.BACKUP_MANIFEST_FILE)));
  assert.ok(fs.existsSync(path.join(usbFolder, usbAuth.LATEST_REL_PATH)));

  // Wrong recovery password must fail decryption
  const encBuf = fs.readFileSync(path.join(usbFolder, usbAuth.LATEST_REL_PATH));
  assert.throws(() => usbAuth.decryptBackupPackage(encBuf, 'WrongRecovery'), /Incorrect backup recovery password/);

  // Corrupted backup must fail decryption
  const corrupted = Buffer.from(encBuf);
  corrupted[corrupted.length - 5] ^= 0xff;
  assert.throws(() => usbAuth.decryptBackupPackage(corrupted, 'RecoverySecret99'), /corrupted|Incorrect/);

  // Correct recovery password succeeds & verifies SHA-256
  const dec = usbAuth.decryptBackupPackage(encBuf, 'RecoverySecret99');
  assert.ok(dec.dbBuffer.length > 0);
  assert.strictEqual(dec.metadata.usbRegistrationId, regRes.usbIdentity.usbRegistrationId);

  // 3. Moved/renamed USB folder rediscovery (regardless of drive letter)
  const renamedFolder = path.join(usbDriveRoot, 'MovedBackups', 'MySchool');
  fs.mkdirSync(path.dirname(renamedFolder), { recursive: true });
  fs.renameSync(usbFolder, renamedFolder);
  const found = usbAuth.findUsbFolderCandidates(usbDriveRoot, 'SchoolManagementPro', regRes.usbIdentity.schoolId);
  assert.strictEqual(found.length, 1);
  assert.strictEqual(found[0].usbIdentity.usbRegistrationId, regRes.usbIdentity.usbRegistrationId);

  // 4. Two-way revision comparison (C: up_to_date, A: usb_newer, B: local_newer, D: conflict)
  const localSync = {
    revisionId: 'rev-2-aaa',
    lastSyncedRevisionId: 'rev-2-aaa',
    ancestry: ['rev-1', 'rev-2-aaa'],
    lastDbSha256: 'sha2',
    hasLocalChanges: false,
  };
  assert.strictEqual(usbAuth.compareRevisions(localSync, { revisionId: 'rev-2-aaa', dbSha256: 'sha2' }).relation, 'up_to_date');
  assert.strictEqual(usbAuth.compareRevisions(localSync, { revisionId: 'rev-3-bbb', parentRevisionId: 'rev-2-aaa', ancestry: ['rev-1', 'rev-2-aaa', 'rev-3-bbb'], dbSha256: 'sha3' }).relation, 'usb_newer');
  assert.strictEqual(usbAuth.compareRevisions({ ...localSync, revisionId: 'rev-3-ccc', ancestry: ['rev-1', 'rev-2-aaa', 'rev-3-ccc'], hasLocalChanges: true, lastDbSha256: 'sha3c' }, { revisionId: 'rev-2-aaa', dbSha256: 'sha2' }).relation, 'local_newer');
  assert.strictEqual(usbAuth.compareRevisions({ ...localSync, revisionId: 'rev-3-ccc', ancestry: ['rev-1', 'rev-2-aaa', 'rev-3-ccc'], hasLocalChanges: true, lastDbSha256: 'sha3c' }, { revisionId: 'rev-3-bbb', parentRevisionId: 'rev-2-aaa', ancestry: ['rev-1', 'rev-2-aaa', 'rev-3-bbb'], dbSha256: 'sha3b' }).relation, 'conflict');

  // 4b. Same physical USB connected to Computer B (different drive letter G:, fresh local PC state) retains exact same USB Registration ID
  const homePcDir = path.join(tmpRoot, 'HomePC');
  const homeUserData = path.join(tmpRoot, 'HomeUserData');
  fs.mkdirSync(homeUserData, { recursive: true });
  const dbHome = require('../electron/db.cjs');
  await dbHome.initDatabase(homePcDir);
  // Wrong recovery password must NOT adopt
  assert.throws(() => usbAuth.adoptExistingUsb({
    db: dbHome,
    userDataDir: homeUserData,
    safeStorage,
    driveRoot: usbDriveRoot,
    folderPath: renamedFolder,
    recoveryPassword: 'WrongPassword',
  }), /Incorrect backup recovery password/);

  // Registering/adopting without isReplacement preserves exact USB ID from USB_Identity.json
  const adoptRes = usbAuth.registerUsbDevice({
    db: dbHome,
    userDataDir: homeUserData,
    safeStorage,
    driveRoot: usbDriveRoot,
    folderPath: renamedFolder,
    recoveryPassword: 'RecoverySecret99',
    isReplacement: false,
    operator: 'admin',
  });
  assert.strictEqual(adoptRes.adopted, true);
  assert.strictEqual(adoptRes.usbIdentity.usbRegistrationId, regRes.usbIdentity.usbRegistrationId, 'USB Registration ID must remain identical across computers');
  assert.strictEqual(adoptRes.syncState.usbRegistrationId, regRes.usbIdentity.usbRegistrationId);

  // 5. Explicit USB replacement increments generation & invalidates old USB
  const usb2Folder = path.join(tmpRoot, 'UsbDriveG', 'SchoolManagementPro');
  const repRes = usbAuth.registerUsbDevice({
    db: dbMod,
    userDataDir,
    safeStorage,
    driveRoot: path.join(tmpRoot, 'UsbDriveG'),
    folderPath: usb2Folder,
    recoveryPassword: 'RecoverySecret99',
    isReplacement: true,
    operator: 'admin',
  });
  assert.strictEqual(repRes.usbIdentity.registrationGeneration, 2);
  const dataDir = path.dirname(dbMod.getDbPath());
  const syncAfterRep = usbAuth.loadSyncState(dataDir);
  assert.strictEqual(syncAfterRep.minAcceptedGeneration, 2);
  assert.ok(found[0].usbIdentity.registrationGeneration < syncAfterRep.minAcceptedGeneration, 'Old USB gen must be rejected');

  fs.rmSync(tmpRoot, { recursive: true, force: true });
  console.log('[PASS] All Offline Local Auth & Encrypted USB Sync tests passed!');
}

runTests().catch((err) => {
  console.error('[FAIL]', err);
  process.exit(1);
});

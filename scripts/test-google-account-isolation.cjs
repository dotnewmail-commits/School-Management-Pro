const assert = require('assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const gdrive = require('../electron/google-oauth-drive.cjs');

async function runTests() {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'smp-gdrive-test-'));
  const safeStorage = {
    isEncryptionAvailable: () => false,
  };

  // 1. Legacy migration creates backup and isolates legacy account
  const legacyPath = path.join(tmpDir, 'google-oauth-state.json');
  fs.writeFileSync(legacyPath, JSON.stringify({
    connected: true,
    user: { email: 'legacy@school.pk', name: 'Legacy Admin' },
    branchName: 'Main Branch',
    lastBackupAt: '2026-12-01T00:00:00Z',
  }));
  const migrated = gdrive.loadState(tmpDir, safeStorage);
  assert.strictEqual(migrated.user.email, 'legacy@school.pk');
  assert.strictEqual(fs.existsSync(`${legacyPath}.pre-v2.bak.json`), true, 'Pre-v2 backup must exist');

  // 2. Account A & Account B isolation (different stable IDs & folders)
  const store = gdrive.loadStore(tmpDir);
  store.activeAccountId = 'google-sub-A';
  store.accounts['google-sub-A'] = {
    accountId: 'google-sub-A',
    connected: true,
    user: { id: 'google-sub-A', email: 'accountA@gmail.com', name: 'Account A' },
    schoolId: 'school-A',
    schoolName: 'School Alpha',
    branchName: 'Alpha Branch',
    driveFolderId: 'folder-id-A',
    driveFolderName: 'Alpha Backups',
    localDataRoot: path.join(tmpDir, 'Profiles', 'google-sub-A', 'school-A'),
    firstLoginCompleted: true,
    dbVersion: 5,
    lastRemoteVersion: 5,
    accessTokenEnc: 'raw:tokA',
    refreshTokenEnc: 'raw:refA',
    expiresAt: Date.now() + 3600000,
  };
  store.accounts['google-sub-B'] = {
    accountId: 'google-sub-B',
    connected: false,
    user: { id: 'google-sub-B', email: 'accountB@gmail.com', name: 'Account B' },
    schoolId: 'school-B',
    schoolName: 'School Beta',
    branchName: 'Beta Branch',
    driveFolderId: 'folder-id-B',
    driveFolderName: 'Beta Backups',
    localDataRoot: path.join(tmpDir, 'Profiles', 'google-sub-B', 'school-B'),
    firstLoginCompleted: true,
    dbVersion: 2,
    lastRemoteVersion: 2,
    accessTokenEnc: 'raw:tokB',
    refreshTokenEnc: 'raw:refB',
    expiresAt: Date.now() + 3600000,
  };
  gdrive.saveStore(tmpDir, store);

  let stateA = gdrive.sanitizePublicState(gdrive.loadState(tmpDir, safeStorage), tmpDir);
  assert.strictEqual(stateA.user.email, 'accountA@gmail.com');
  assert.strictEqual(stateA.driveFolderId, 'folder-id-A');
  assert.strictEqual(stateA.schoolName, 'School Alpha');

  // Switch to Account B
  const s2 = gdrive.loadStore(tmpDir);
  s2.accounts['google-sub-A'].connected = false;
  s2.accounts['google-sub-B'].connected = true;
  s2.activeAccountId = 'google-sub-B';
  gdrive.saveStore(tmpDir, s2);

  let stateB = gdrive.sanitizePublicState(gdrive.loadState(tmpDir, safeStorage), tmpDir);
  assert.strictEqual(stateB.user.email, 'accountB@gmail.com');
  assert.strictEqual(stateB.driveFolderId, 'folder-id-B');
  assert.strictEqual(stateB.schoolName, 'School Beta');
  assert.notStrictEqual(stateA.localDataRoot, stateB.localDataRoot, 'Local DB roots must be isolated');

  // 3. Test mid-flight account switch guard on backupDatabaseToDrive
  const fakeDb = {
    backupNow: () => {
      const p = path.join(tmpDir, 'fake.db');
      fs.writeFileSync(p, 'SQLite format 3');
      return { dbPath: p };
    },
    getDbPath: () => path.join(tmpDir, 'fake.db'),
  };
  const aborted = await gdrive.backupDatabaseToDrive({
    db: fakeDb,
    userDataDir: tmpDir,
    safeStorage,
    expectedAccountId: 'google-sub-A', // Active is google-sub-B!
  });
  assert.strictEqual(aborted.ok, false);
  assert.strictEqual(aborted.aborted, true, 'Account-bound backup must abort if active account changed');

  // 4. Test Drive Folder ID verification: rename, trashed, no write perm, copied folder
  const origFetch = global.fetch;
  try {
    // 4a. Renamed folder keeps same Folder ID and updates name
    global.fetch = async (url) => {
      if (url.includes('/files/folder-id-B?')) {
        return {
          ok: true, status: 200,
          json: async () => ({
            id: 'folder-id-B', name: 'Renamed Beta Backups', mimeType: 'application/vnd.google-apps.folder',
            trashed: false, parents: ['new-parent'], capabilities: { canAddChildren: true, canEdit: true },
          }),
        };
      }
      return { ok: true, status: 200, json: async () => ({ files: [] }) };
    };
    const vOk = await gdrive.verifyDriveFolder('tokB', 'folder-id-B', 'school-B', 'google-sub-B');
    assert.strictEqual(vOk.ok, true);
    assert.strictEqual(vOk.folderName, 'Renamed Beta Backups');

    // 4b. Trashed folder is rejected
    global.fetch = async () => ({
      ok: true, status: 200,
      json: async () => ({ id: 'folder-id-B', name: 'Beta', mimeType: 'application/vnd.google-apps.folder', trashed: true }),
    });
    const vTrash = await gdrive.verifyDriveFolder('tokB', 'folder-id-B');
    assert.strictEqual(vTrash.ok, false);
    assert.strictEqual(vTrash.reason, 'trashed');

    // 4c. Copied folder (manifest has different folderId) requires explicit confirmation
    global.fetch = async (url) => {
      if (url.includes('/files/copied-folder-id?')) {
        return {
          ok: true, status: 200,
          json: async () => ({
            id: 'copied-folder-id', name: 'Copy of Alpha', mimeType: 'application/vnd.google-apps.folder',
            trashed: false, capabilities: { canAddChildren: true, canEdit: true },
          }),
        };
      }
      if (url.includes('school_backup_manifest.json')) {
        return { ok: true, status: 200, json: async () => ({ files: [{ id: 'man-1', name: 'school_backup_manifest.json' }] }) };
      }
      return { ok: true, status: 200, json: async () => ({ folderId: 'folder-id-A', schoolId: 'school-A' }) };
    };
    const vCopy = await gdrive.verifyDriveFolder('tokB', 'copied-folder-id');
    assert.strictEqual(vCopy.ok, false);
    assert.strictEqual(vCopy.reason, 'copied_folder');

    // 4d. Network outage must NOT report folder deletion
    global.fetch = async () => { throw new Error('fetch failed: ENOTFOUND www.googleapis.com'); };
    const vNet = await gdrive.verifyDriveFolder('tokB', 'folder-id-B');
    assert.strictEqual(vNet.ok, false);
    assert.strictEqual(vNet.reason, 'network_offline');
    assert.strictEqual(vNet.transient, true);
    assert.strictEqual(vNet.confirmedDeleted, false);

    // 4e. 401 auth expired vs 403 lost permission vs 404 confirmed deleted
    global.fetch = async () => ({ ok: false, status: 401, json: async () => ({}) });
    const v401 = await gdrive.verifyDriveFolder('tokB', 'folder-id-B');
    assert.strictEqual(v401.reason, 'auth_expired');
    assert.strictEqual(v401.confirmedDeleted, false);

    global.fetch = async () => ({ ok: false, status: 403, json: async () => ({}) });
    const v403 = await gdrive.verifyDriveFolder('tokB', 'folder-id-B');
    assert.strictEqual(v403.reason, 'no_write_permission');
    assert.strictEqual(v403.confirmedDeleted, false);

    global.fetch = async () => ({ ok: false, status: 404, json: async () => ({}) });
    const v404 = await gdrive.verifyDriveFolder('tokB', 'folder-id-B');
    assert.strictEqual(v404.reason, 'missing_or_deleted');
    assert.strictEqual(v404.confirmedDeleted, true);
    assert.ok(v404.message.includes('Your Google Drive backup folder has been deleted. Your existing local database remains safe.'));

    // 4f. Recovering Account B to a new folder leaves Account A's folder untouched
    global.fetch = async (url) => {
      if (url.includes('/files/new-folder-B?')) {
        return {
          ok: true, status: 200,
          json: async () => ({
            id: 'new-folder-B', name: 'Recovered Beta', mimeType: 'application/vnd.google-apps.folder',
            trashed: false, capabilities: { canAddChildren: true, canEdit: true },
          }),
        };
      }
      return { ok: true, status: 200, json: async () => ({ files: [] }) };
    };
    const regB = await gdrive.registerDriveFolderForAccount({
      userDataDir: tmpDir,
      safeStorage,
      folderId: 'new-folder-B',
      folderName: 'Recovered Beta',
    });
    assert.strictEqual(regB.ok, true);
    assert.strictEqual(regB.state.driveFolderId, 'new-folder-B');
    const storeCheck = gdrive.loadStore(tmpDir);
    assert.strictEqual(storeCheck.accounts['google-sub-A'].driveFolderId, 'folder-id-A', 'Account A folder must remain untouched');
  } finally {
    global.fetch = origFetch;
  }

  // 5. Sign out preserves saved profile config for returning login
  const signedOut = gdrive.signOutGoogle(tmpDir, safeStorage);
  assert.strictEqual(signedOut.connected, false);
  const storeAfterOut = gdrive.loadStore(tmpDir);
  assert.strictEqual(storeAfterOut.accounts['google-sub-B'].driveFolderId, 'new-folder-B');

  fs.rmSync(tmpDir, { recursive: true, force: true });
  console.log('[PASS] All Google Account Isolation & Drive Folder ID tests passed!');
}

runTests().catch((err) => {
  console.error('[FAIL]', err);
  process.exit(1);
});

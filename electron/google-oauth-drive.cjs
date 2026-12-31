const crypto = require('crypto');
const fs = require('fs');
const http = require('http');
const os = require('os');
const path = require('path');

const SCOPES = [
  'openid',
  'email',
  'profile',
  'https://www.googleapis.com/auth/drive.file',
].join(' ');

const DRIVE_FOLDER_NAME = 'School Management Pro Backups';
const SESSION_LOCK_FILE = 'active_session_lock.json';
const SESSION_LOCK_TTL_MS = 5 * 60 * 1000;

function base64Url(buf) {
  return buf.toString('base64').replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/g, '');
}

function slugBranch(name) {
  return String(name || 'main-branch')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '') || 'main-branch';
}

function getClientConfig(userDataDir) {
  const candidates = [
    userDataDir ? path.join(userDataDir, 'google-oauth-client.json') : null,
    process.resourcesPath ? path.join(process.resourcesPath, 'data', 'google-oauth-client.json') : null,
    path.join(__dirname, '..', 'data', 'google-oauth-client.json'),
  ].filter(Boolean);

  for (const p of candidates) {
    try {
      if (fs.existsSync(p)) {
        const raw = JSON.parse(fs.readFileSync(p, 'utf8'));
        const cfg = raw.installed || raw.web || raw;
        if (cfg?.client_id) {
          return {
            client_id: cfg.client_id,
            client_secret: cfg.client_secret || '',
            auth_uri: cfg.auth_uri || 'https://accounts.google.com/o/oauth2/auth',
            token_uri: cfg.token_uri || 'https://oauth2.googleapis.com/token',
            sourcePath: p,
          };
        }
      }
    } catch {}
  }
  return null;
}

function getStatePath(userDataDir) {
  return path.join(userDataDir, 'google-oauth-state.json');
}

function protectSecret(plain, safeStorage) {
  if (!plain) return '';
  try {
    if (safeStorage && safeStorage.isEncryptionAvailable()) {
      return 'enc:' + safeStorage.encryptString(String(plain)).toString('base64');
    }
  } catch {}
  return 'raw:' + Buffer.from(String(plain), 'utf8').toString('base64');
}

function unprotectSecret(stored, safeStorage) {
  if (!stored) return '';
  try {
    if (stored.startsWith('enc:') && safeStorage && safeStorage.isEncryptionAvailable()) {
      return safeStorage.decryptString(Buffer.from(stored.slice(4), 'base64'));
    }
    if (stored.startsWith('raw:')) {
      return Buffer.from(stored.slice(4), 'base64').toString('utf8');
    }
  } catch {}
  return '';
}

const MANIFEST_FILE = 'school_backup_manifest.json';

function sanitizeId(raw) {
  return String(raw || '').replace(/[^a-zA-Z0-9._-]+/g, '_').replace(/^_+|_+$/g, '') || 'default';
}

function getDefaultProfileRoot(userDataDir, accountId, schoolId = 'school-main') {
  return path.join(userDataDir, 'Profiles', sanitizeId(accountId), sanitizeId(schoolId));
}

function defaultAccountProfile(overrides = {}) {
  return {
    accountId: '',
    connected: false,
    user: null, // { id, email, name, picture }
    schoolId: 'school-main',
    schoolName: 'Main School',
    branchName: 'Main Branch',
    driveFolderId: '',
    driveFolderName: '',
    driveFolderParents: [],
    localDataRoot: '',
    autoBackupOnClose: true,
    autoBackupIntervalMin: 15,
    keepDays: 30,
    firstLoginCompleted: false,
    lastBackupAt: '',
    lastBackupFile: '',
    lastBackupSize: 0,
    lastRestoreAt: '',
    lastStatus: '',
    lastError: '',
    pendingCloudBackup: false,
    pendingReason: '',
    dbVersion: 1,
    lastRemoteVersion: 0,
    lastDbSha256: '',
    lastSyncedRemoteTime: '',
    lastRemoteBackupId: '',
    lastRemoteDeviceId: '',
    blockedByNewerRemote: false,
    backupHistory: [],
    authorizedDevices: [],
    accessTokenEnc: '',
    refreshTokenEnc: '',
    expiresAt: 0,
    ...overrides,
  };
}

function loadStore(userDataDir) {
  const empty = {
    version: 2,
    activeAccountId: '',
    deviceId: '',
    allowedEmails: '',
    offlineCredsConfigured: false,
    accounts: {},
  };
  try {
    const p = getStatePath(userDataDir);
    if (!fs.existsSync(p)) return empty;
    const parsed = JSON.parse(fs.readFileSync(p, 'utf8'));
    if (parsed && parsed.version === 2 && parsed.accounts && typeof parsed.accounts === 'object') {
      return { ...empty, ...parsed };
    }
    // Migrate legacy v1 single-account state safely (only for that single account, with recovery backup)
    try {
      const bakPath = `${p}.pre-v2.bak.json`;
      if (!fs.existsSync(bakPath)) fs.copyFileSync(p, bakPath);
    } catch {}
    const legacyEmail = String(parsed?.user?.email || '').trim().toLowerCase();
    const legacyId = String(parsed?.user?.id || (legacyEmail ? `email:${legacyEmail}` : '')).trim();
    const migrated = {
      ...empty,
      deviceId: parsed?.deviceId || '',
      allowedEmails: parsed?.allowedEmails || '',
      offlineCredsConfigured: Boolean(parsed?.offlineCredsConfigured),
      activeAccountId: parsed?.connected && legacyId ? legacyId : '',
      accounts: {},
    };
    if (legacyId) {
      migrated.accounts[legacyId] = defaultAccountProfile({
        ...parsed,
        accountId: legacyId,
        firstLoginCompleted: Boolean(parsed?.connected),
      });
    }
    fs.writeFileSync(p, JSON.stringify(migrated, null, 2));
    return migrated;
  } catch {
    return empty;
  }
}

function saveStore(userDataDir, store) {
  try {
    const p = getStatePath(userDataDir);
    fs.mkdirSync(path.dirname(p), { recursive: true });
    fs.writeFileSync(p, JSON.stringify(store, null, 2));
  } catch {}
}

function loadState(userDataDir, safeStorage) {
  const store = loadStore(userDataDir);
  const activeId = store.activeAccountId || '';
  const prof = activeId && store.accounts[activeId]
    ? defaultAccountProfile(store.accounts[activeId])
    : defaultAccountProfile();
  return {
    ...prof,
    accountId: activeId || prof.accountId || '',
    deviceId: store.deviceId || prof.deviceId || '',
    allowedEmails: store.allowedEmails || prof.allowedEmails || '',
    offlineCredsConfigured: Boolean(store.offlineCredsConfigured || prof.offlineCredsConfigured),
  };
}

function saveState(userDataDir, state) {
  const store = loadStore(userDataDir);
  const nextStore = {
    ...store,
    deviceId: state.deviceId || store.deviceId || '',
    allowedEmails: typeof state.allowedEmails === 'string' ? state.allowedEmails : store.allowedEmails,
    offlineCredsConfigured: typeof state.offlineCredsConfigured === 'boolean'
      ? state.offlineCredsConfigured
      : store.offlineCredsConfigured,
  };
  const acctId = String(state.accountId || state.user?.id || store.activeAccountId || '').trim();
  if (acctId) {
    const existing = store.accounts[acctId] || defaultAccountProfile({ accountId: acctId });
    nextStore.accounts[acctId] = defaultAccountProfile({
      ...existing,
      ...state,
      accountId: acctId,
    });
    if (state.connected) {
      nextStore.activeAccountId = acctId;
    } else if (store.activeAccountId === acctId && state.connected === false) {
      nextStore.activeAccountId = '';
    }
  }
  saveStore(userDataDir, nextStore);
}

function sanitizePublicState(state, userDataDir) {
  const client = getClientConfig(userDataDir);
  const store = loadStore(userDataDir);
  const savedAccounts = Object.values(store.accounts || {}).map((a) => ({
    accountId: a.accountId,
    email: a.user?.email || '',
    name: a.user?.name || '',
    schoolId: a.schoolId || 'school-main',
    schoolName: a.schoolName || 'Main School',
    driveFolderId: a.driveFolderId || '',
    driveFolderName: a.driveFolderName || '',
    localDataRoot: a.localDataRoot || '',
    lastBackupAt: a.lastBackupAt || '',
  }));
  return {
    configured: Boolean(client?.client_id),
    connected: Boolean(state.connected && state.user?.email),
    accountId: state.accountId || state.user?.id || '',
    user: state.user || null,
    schoolId: state.schoolId || 'school-main',
    schoolName: state.schoolName || 'Main School',
    branchName: state.branchName || 'Main Branch',
    driveFolderId: state.driveFolderId || '',
    driveFolderName: state.driveFolderName || '',
    localDataRoot: state.localDataRoot || '',
    firstLoginCompleted: Boolean(state.firstLoginCompleted),
    autoBackupOnClose: state.autoBackupOnClose !== false,
    autoBackupIntervalMin: Number(state.autoBackupIntervalMin) || 15,
    allowedEmails: state.allowedEmails || '',
    lastBackupAt: state.lastBackupAt || '',
    lastBackupFile: state.lastBackupFile || '',
    lastBackupSize: Number(state.lastBackupSize) || 0,
    lastRestoreAt: state.lastRestoreAt || '',
    lastStatus: state.lastStatus || '',
    lastError: state.lastError || '',
    pendingCloudBackup: Boolean(state.pendingCloudBackup),
    offlineCredsConfigured: Boolean(state.offlineCredsConfigured),
    deviceId: state.deviceId || '',
    dbVersion: Number(state.dbVersion) || 1,
    lastRemoteVersion: Number(state.lastRemoteVersion) || 0,
    lastSyncedRemoteTime: state.lastSyncedRemoteTime || '',
    blockedByNewerRemote: Boolean(state.blockedByNewerRemote),
    backupHistory: Array.isArray(state.backupHistory) ? state.backupHistory.slice(0, 20) : [],
    authorizedDevices: Array.isArray(state.authorizedDevices) ? state.authorizedDevices : [],
    savedAccounts,
  };
}

async function signInWithGoogle({ userDataDir, safeStorage, shell, purpose = 'login' }) {
  const client = getClientConfig(userDataDir);
  if (!client) {
    throw new Error('Google OAuth client configuration (google-oauth-client.json) not found.');
  }

  const codeVerifier = base64Url(crypto.randomBytes(32));
  const codeChallenge = base64Url(crypto.createHash('sha256').update(codeVerifier).digest());
  const oauthState = base64Url(crypto.randomBytes(16));

  const code = await new Promise((resolve, reject) => {
    let settled = false;
    const server = http.createServer((req, res) => {
      try {
        const u = new URL(req.url || '/', 'http://127.0.0.1');
        if (u.pathname !== '/callback') {
          res.statusCode = 404;
          res.end('Not found');
          return;
        }
        const errParam = u.searchParams.get('error');
        const stateParam = u.searchParams.get('state');
        const codeParam = u.searchParams.get('code');

        if (errParam) {
          res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
          res.end('<h2>Google Sign-In Cancelled</h2><p>You can close this browser tab and return to School Management Pro.</p>');
          if (!settled) {
            settled = true;
            clearTimeout(timer);
            server.close();
            reject(new Error(`Google Sign-In failed: ${errParam}`));
          }
          return;
        }

        if (!codeParam || stateParam !== oauthState) {
          res.writeHead(400, { 'Content-Type': 'text/html; charset=utf-8' });
          res.end('<h2>Invalid OAuth Response</h2><p>Please try signing in again from School Management Pro.</p>');
          if (!settled) {
            settled = true;
            clearTimeout(timer);
            server.close();
            reject(new Error('Invalid OAuth state or missing authorization code.'));
          }
          return;
        }

        res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
        res.end(`
          <div style="font-family:Segoe UI,sans-serif;max-width:460px;margin:60px auto;text-align:center;padding:24px;border:1px solid #e2e8f0;border-radius:14px;">
            <h2 style="color:#059669;margin-bottom:8px;">Google Account Connected!</h2>
            <p style="color:#475569;">You can close this browser tab and return to <strong>School Management Pro</strong>.</p>
          </div>
        `);
        if (!settled) {
          settled = true;
          clearTimeout(timer);
          server.close();
          resolve(codeParam);
        }
      } catch (e) {
        if (!settled) {
          settled = true;
          clearTimeout(timer);
          server.close();
          reject(e);
        }
      }
    });

    const timer = setTimeout(() => {
      if (!settled) {
        settled = true;
        try { server.close(); } catch {}
        reject(new Error('Google Sign-In timed out after 3 minutes. Please try again.'));
      }
    }, 180000);

    server.listen(0, '127.0.0.1', () => {
      const addr = server.address();
      const port = typeof addr === 'object' && addr ? addr.port : 0;
      const redirectUri = `http://127.0.0.1:${port}/callback`;
      server.__redirectUri = redirectUri;

      const authUrl = new URL(client.auth_uri);
      authUrl.searchParams.set('client_id', client.client_id);
      authUrl.searchParams.set('redirect_uri', redirectUri);
      authUrl.searchParams.set('response_type', 'code');
      authUrl.searchParams.set('scope', SCOPES);
      authUrl.searchParams.set('code_challenge', codeChallenge);
      authUrl.searchParams.set('code_challenge_method', 'S256');
      authUrl.searchParams.set('state', oauthState);
      authUrl.searchParams.set('access_type', 'offline');
      authUrl.searchParams.set('prompt', 'select_account consent');

      shell.openExternal(authUrl.toString()).catch((err) => {
        if (!settled) {
          settled = true;
          clearTimeout(timer);
          try { server.close(); } catch {}
          reject(err);
        }
      });
    });

    server.__getRedirectUri = () => server.__redirectUri;
    signInWithGoogle._lastServer = server;
  });

  const redirectUri = signInWithGoogle._lastServer?.__redirectUri || 'http://127.0.0.1/callback';
  const tokenParams = new URLSearchParams({
    code,
    client_id: client.client_id,
    redirect_uri: redirectUri,
    grant_type: 'authorization_code',
    code_verifier: codeVerifier,
  });
  if (client.client_secret) {
    tokenParams.set('client_secret', client.client_secret);
  }

  const tokenRes = await fetch(client.token_uri, {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: tokenParams.toString(),
  });
  const tokenJson = await tokenRes.json();
  if (!tokenRes.ok || !tokenJson.access_token) {
    throw new Error(tokenJson.error_description || tokenJson.error || 'Failed to exchange Google OAuth code.');
  }

  const userRes = await fetch('https://www.googleapis.com/oauth2/v2/userinfo', {
    headers: { Authorization: `Bearer ${tokenJson.access_token}` },
  });
  const userJson = await userRes.json();
  if (!userRes.ok || !userJson.email) {
    throw new Error('Could not fetch Google user profile.');
  }

  const store = loadStore(userDataDir);
  if (purpose === 'login' && store.allowedEmails && store.allowedEmails.trim()) {
    const allowed = store.allowedEmails
      .split(/[,;\s]+/)
      .map((s) => s.trim().toLowerCase())
      .filter(Boolean);
    if (allowed.length > 0 && !allowed.includes(String(userJson.email).toLowerCase())) {
      throw new Error(`Google account "${userJson.email}" is not in the Authorized Gmail list (Settings -> Backup & Restore).`);
    }
  }

  const emailLower = String(userJson.email).trim().toLowerCase();
  const accountId = String(userJson.id || '').trim() || `email:${emailLower}`;

  // Promote any legacy email-keyed profile to stable Google OAuth ID
  let existingProfile = store.accounts[accountId] || store.accounts[`email:${emailLower}`] || null;
  const isFirstTimeAccount = !existingProfile || !existingProfile.firstLoginCompleted;
  if (!existingProfile) {
    existingProfile = defaultAccountProfile({
      accountId,
      schoolId: `school-${sanitizeId(accountId).slice(0, 12)}`,
      localDataRoot: getDefaultProfileRoot(userDataDir, accountId, `school-${sanitizeId(accountId).slice(0, 12)}`),
    });
  } else if (store.accounts[`email:${emailLower}`] && !store.accounts[accountId]) {
    delete store.accounts[`email:${emailLower}`];
  }

  // Suspend / clear previous active session tokens cleanly before switching
  if (store.activeAccountId && store.activeAccountId !== accountId && store.accounts[store.activeAccountId]) {
    store.accounts[store.activeAccountId].connected = false;
  }

  const deviceId = store.deviceId || crypto.randomUUID();
  const deviceName = String(os.hostname() || 'School PC').slice(0, 64);
  const devList = Array.isArray(existingProfile.authorizedDevices) ? [...existingProfile.authorizedDevices] : [];
  const devIdx = devList.findIndex((d) => d.deviceId === deviceId);
  const devEntry = { deviceId, deviceName, lastSeenAt: new Date().toISOString() };
  if (devIdx >= 0) devList[devIdx] = devEntry;
  else devList.push(devEntry);

  const nextProfile = defaultAccountProfile({
    ...existingProfile,
    accountId,
    connected: true,
    user: {
      id: userJson.id || accountId,
      email: userJson.email,
      name: userJson.name || userJson.email,
      picture: userJson.picture || '',
    },
    localDataRoot: existingProfile.localDataRoot || getDefaultProfileRoot(userDataDir, accountId, existingProfile.schoolId || 'school-main'),
    authorizedDevices: devList.slice(-20),
    accessTokenEnc: protectSecret(tokenJson.access_token, safeStorage),
    refreshTokenEnc: tokenJson.refresh_token
      ? protectSecret(tokenJson.refresh_token, safeStorage)
      : existingProfile.refreshTokenEnc,
    expiresAt: Date.now() + (Number(tokenJson.expires_in) || 3600) * 1000,
    lastError: '',
  });

  store.deviceId = deviceId;
  store.activeAccountId = accountId;
  store.accounts[accountId] = nextProfile;
  saveStore(userDataDir, store);

  const fullState = loadState(userDataDir, safeStorage);
  return {
    ok: true,
    isFirstTimeAccount,
    state: sanitizePublicState(fullState, userDataDir),
  };
}

async function getValidAccessToken(userDataDir, safeStorage) {
  const state = loadState(userDataDir, safeStorage);
  if (!state.connected) {
    throw new Error('Please sign in with your Google account first.');
  }
  const access = unprotectSecret(state.accessTokenEnc, safeStorage);
  if (access && state.expiresAt && Date.now() < state.expiresAt - 60000) {
    return access;
  }

  const refresh = unprotectSecret(state.refreshTokenEnc, safeStorage);
  if (!refresh) {
    throw new Error('Google session expired. Please click "Sign in with Google" again.');
  }
  const client = getClientConfig(userDataDir);
  if (!client) {
    throw new Error('Google OAuth client configuration missing.');
  }

  const params = new URLSearchParams({
    client_id: client.client_id,
    refresh_token: refresh,
    grant_type: 'refresh_token',
  });
  if (client.client_secret) params.set('client_secret', client.client_secret);

  const res = await fetch(client.token_uri, {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: params.toString(),
  });
  const json = await res.json();
  if (!res.ok || !json.access_token) {
    throw new Error(json.error_description || json.error || 'Failed to refresh Google access token.');
  }

  const updated = {
    ...state,
    accessTokenEnc: protectSecret(json.access_token, safeStorage),
    expiresAt: Date.now() + (Number(json.expires_in) || 3600) * 1000,
  };
  saveState(userDataDir, updated);
  return json.access_token;
}

async function ensureDriveBackupFolder(accessToken) {
  const q = encodeURIComponent(`name='${DRIVE_FOLDER_NAME}' and mimeType='application/vnd.google-apps.folder' and trashed=false`);
  const listRes = await fetch(`https://www.googleapis.com/drive/v3/files?q=${q}&fields=files(id,name)`, {
    headers: { Authorization: `Bearer ${accessToken}` },
  });
  const listJson = await listRes.json();
  if (listRes.ok && listJson.files?.length > 0) {
    return listJson.files[0].id;
  }

  const createRes = await fetch('https://www.googleapis.com/drive/v3/files', {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${accessToken}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      name: DRIVE_FOLDER_NAME,
      mimeType: 'application/vnd.google-apps.folder',
    }),
  });
  const createJson = await createRes.json();
  if (!createRes.ok || !createJson.id) {
    throw new Error(createJson.error?.message || 'Failed to create Google Drive backup folder.');
  }
  return createJson.id;
}

const MEDIA_EXT_MIME = {
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.png': 'image/png',
  '.webp': 'image/webp',
  '.gif': 'image/gif',
  '.bmp': 'image/bmp',
};

async function findOrCreateSubfolder(accessToken, parentFolderId, folderName, createIfMissing = true) {
  const safeName = String(folderName).replace(/'/g, "\\'");
  const q = encodeURIComponent(
    `name='${safeName}' and '${parentFolderId}' in parents and mimeType='application/vnd.google-apps.folder' and trashed=false`
  );
  const listRes = await fetch(`https://www.googleapis.com/drive/v3/files?q=${q}&fields=files(id,name)`, {
    headers: { Authorization: `Bearer ${accessToken}` },
  });
  const listJson = await listRes.json();
  if (listRes.ok && listJson.files?.length > 0) {
    return listJson.files[0].id;
  }
  if (!createIfMissing) return null;

  const createRes = await fetch('https://www.googleapis.com/drive/v3/files', {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${accessToken}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      name: folderName,
      parents: [parentFolderId],
      mimeType: 'application/vnd.google-apps.folder',
    }),
  });
  const createJson = await createRes.json();
  if (!createRes.ok || !createJson.id) {
    throw new Error(createJson.error?.message || `Failed to create Google Drive subfolder ${folderName}.`);
  }
  return createJson.id;
}

async function listAllDriveFolderFiles(accessToken, folderId) {
  const files = [];
  let pageToken = '';
  do {
    const q = encodeURIComponent(`'${folderId}' in parents and trashed=false`);
    const url = `https://www.googleapis.com/drive/v3/files?q=${q}&pageSize=1000&fields=nextPageToken,files(id,name,size,modifiedTime)${pageToken ? `&pageToken=${encodeURIComponent(pageToken)}` : ''}`;
    const res = await fetch(url, { headers: { Authorization: `Bearer ${accessToken}` } });
    const json = await res.json();
    if (!res.ok) {
      throw new Error(json.error?.message || 'Failed to list Google Drive folder files.');
    }
    if (Array.isArray(json.files)) files.push(...json.files);
    pageToken = json.nextPageToken || '';
  } while (pageToken);
  return files;
}

async function uploadMediaFileToDrive(accessToken, folderId, existingId, fileName, fileBuffer, mimeType) {
  const boundary = `smp_${Date.now()}_${Math.random().toString(36).slice(2)}`;
  const metadata = existingId ? { name: fileName } : { name: fileName, parents: [folderId] };
  const headerPart = Buffer.from(
    `--${boundary}\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n${JSON.stringify(metadata)}\r\n` +
    `--${boundary}\r\nContent-Type: ${mimeType}\r\n\r\n`,
    'utf8'
  );
  const footerPart = Buffer.from(`\r\n--${boundary}--\r\n`, 'utf8');
  const bodyBuffer = Buffer.concat([headerPart, fileBuffer, footerPart]);
  const url = existingId
    ? `https://www.googleapis.com/upload/drive/v3/files/${existingId}?uploadType=multipart&fields=id,name,size`
    : `https://www.googleapis.com/upload/drive/v3/files?uploadType=multipart&fields=id,name,size`;
  const uploadRes = await fetch(url, {
    method: existingId ? 'PATCH' : 'POST',
    headers: {
      Authorization: `Bearer ${accessToken}`,
      'Content-Type': `multipart/related; boundary=${boundary}`,
    },
    body: bodyBuffer,
  });
  const uploadJson = await uploadRes.json();
  if (!uploadRes.ok || !uploadJson.id) {
    throw new Error(uploadJson.error?.message || `Failed to upload ${fileName}`);
  }
  return uploadJson;
}

async function runWithConcurrency(items, concurrency, worker) {
  let idx = 0;
  const runners = Array.from({ length: Math.min(concurrency, items.length) }, async () => {
    while (idx < items.length) {
      const current = items[idx++];
      await worker(current);
    }
  });
  await Promise.all(runners);
}

async function syncMediaDirToDrive(accessToken, parentFolderId, subFolderName, localDir) {
  if (!localDir || !fs.existsSync(localDir)) return { uploaded: 0, skipped: 0 };
  const subId = await findOrCreateSubfolder(accessToken, parentFolderId, subFolderName, true);
  const remoteFiles = await listAllDriveFolderFiles(accessToken, subId);
  const remoteByName = new Map(remoteFiles.map((f) => [f.name, f]));

  const localNames = fs.readdirSync(localDir).filter((name) => {
    const ext = path.extname(name).toLowerCase();
    return Boolean(MEDIA_EXT_MIME[ext]);
  });

  const toUpload = [];
  let skipped = 0;
  for (const name of localNames) {
    const fullPath = path.join(localDir, name);
    let stat;
    try {
      stat = fs.statSync(fullPath);
    } catch {
      continue;
    }
    if (!stat.isFile() || stat.size === 0) continue;
    const remote = remoteByName.get(name);
    if (remote && Number(remote.size) === stat.size) {
      skipped++;
      continue;
    }
    toUpload.push({ name, fullPath, existingId: remote?.id || null, ext: path.extname(name).toLowerCase() });
  }

  let uploaded = 0;
  await runWithConcurrency(toUpload, 6, async (item) => {
    const buf = fs.readFileSync(item.fullPath);
    await uploadMediaFileToDrive(accessToken, subId, item.existingId, item.name, buf, MEDIA_EXT_MIME[item.ext] || 'application/octet-stream');
    uploaded++;
  });
  return { uploaded, skipped };
}

async function restoreMediaDirFromDrive(accessToken, parentFolderId, subFolderName, localDir) {
  if (!localDir) return { downloaded: 0, skipped: 0 };
  const subId = await findOrCreateSubfolder(accessToken, parentFolderId, subFolderName, false);
  if (!subId) return { downloaded: 0, skipped: 0 };
  fs.mkdirSync(localDir, { recursive: true });

  const remoteFiles = await listAllDriveFolderFiles(accessToken, subId);
  const toDownload = [];
  let skipped = 0;
  for (const rf of remoteFiles) {
    if (!rf?.id || !rf?.name) continue;
    const ext = path.extname(rf.name).toLowerCase();
    if (!MEDIA_EXT_MIME[ext]) continue;
    const destPath = path.join(localDir, path.basename(rf.name));
    if (fs.existsSync(destPath)) {
      try {
        const st = fs.statSync(destPath);
        if (st.isFile() && st.size > 0 && (!rf.size || Number(rf.size) === st.size)) {
          skipped++;
          continue;
        }
      } catch {}
    }
    toDownload.push({ id: rf.id, destPath });
  }

  let downloaded = 0;
  await runWithConcurrency(toDownload, 6, async (item) => {
    const dlRes = await fetch(`https://www.googleapis.com/drive/v3/files/${encodeURIComponent(item.id)}?alt=media`, {
      headers: { Authorization: `Bearer ${accessToken}` },
    });
    if (!dlRes.ok) return;
    const buf = Buffer.from(await dlRes.arrayBuffer());
    if (buf.length === 0) return;
    const tmpPath = `${item.destPath}.tmp`;
    fs.writeFileSync(tmpPath, buf);
    fs.renameSync(tmpPath, item.destPath);
    downloaded++;
  });
  return { downloaded, skipped };
}

function getOrCreateDeviceId(userDataDir, safeStorage) {
  const cur = loadState(userDataDir, safeStorage);
  if (cur.deviceId) return cur.deviceId;
  const id = crypto.randomUUID ? crypto.randomUUID() : crypto.randomBytes(16).toString('hex');
  saveState(userDataDir, { ...cur, deviceId: id });
  return id;
}

function isRemoteNewerFromOtherPc(remote, cur) {
  if (!remote || !remote.id) return false;
  const remoteDev = String(remote.appProperties?.deviceId || '');
  if (remoteDev && cur.deviceId && remoteDev === cur.deviceId) return false;
  const remoteMs = remote.modifiedTime ? new Date(remote.modifiedTime).getTime() : 0;
  const syncedMs = cur.lastSyncedRemoteTime
    ? new Date(cur.lastSyncedRemoteTime).getTime()
    : (cur.lastBackupAt ? new Date(cur.lastBackupAt).getTime() : 0);
  if (!syncedMs) return true;
  return remoteMs > syncedMs + 2000;
}

function formatRemoteInfo(remote) {
  if (!remote) return null;
  return {
    id: remote.id,
    name: remote.name || '',
    size: Number(remote.size) || 0,
    modifiedTime: remote.modifiedTime || '',
    deviceName: remote.appProperties?.deviceName || 'Another PC',
    deviceId: remote.appProperties?.deviceId || '',
  };
}

async function getDriveLatestBranchFile(accessToken, folderId, branchName) {
  const slug = slugBranch(branchName);
  const fileName = `school_${slug}_latest.db`;
  const q = encodeURIComponent(`name='${fileName}' and '${folderId}' in parents and trashed=false`);
  const res = await fetch(
    `https://www.googleapis.com/drive/v3/files?q=${q}&fields=files(id,name,size,modifiedTime,appProperties)`,
    { headers: { Authorization: `Bearer ${accessToken}` } }
  );
  const json = await res.json();
  if (!res.ok) {
    throw new Error(json.error?.message || 'Failed to inspect Google Drive backup metadata.');
  }
  return json.files?.[0] || null;
}

async function upsertDriveFile(accessToken, folderId, fileName, fileBuffer, appProperties = null) {
  const q = encodeURIComponent(`name='${fileName}' and '${folderId}' in parents and trashed=false`);
  const searchRes = await fetch(`https://www.googleapis.com/drive/v3/files?q=${q}&fields=files(id,name)`, {
    headers: { Authorization: `Bearer ${accessToken}` },
  });
  const searchJson = await searchRes.json();
  const existingId = searchRes.ok && searchJson.files?.[0]?.id ? searchJson.files[0].id : null;

  const boundary = `smp_${Date.now()}_${Math.random().toString(36).slice(2)}`;
  const metadata = existingId
    ? { name: fileName, ...(appProperties ? { appProperties } : {}) }
    : { name: fileName, parents: [folderId], ...(appProperties ? { appProperties } : {}) };

  const headerPart = Buffer.from(
    `--${boundary}\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n${JSON.stringify(metadata)}\r\n` +
    `--${boundary}\r\nContent-Type: application/x-sqlite3\r\n\r\n`,
    'utf8'
  );
  const footerPart = Buffer.from(`\r\n--${boundary}--\r\n`, 'utf8');
  const bodyBuffer = Buffer.concat([headerPart, fileBuffer, footerPart]);

  const url = existingId
    ? `https://www.googleapis.com/upload/drive/v3/files/${existingId}?uploadType=multipart&fields=id,name,size,modifiedTime,appProperties`
    : `https://www.googleapis.com/upload/drive/v3/files?uploadType=multipart&fields=id,name,size,modifiedTime,appProperties`;

  const uploadRes = await fetch(url, {
    method: existingId ? 'PATCH' : 'POST',
    headers: {
      Authorization: `Bearer ${accessToken}`,
      'Content-Type': `multipart/related; boundary=${boundary}`,
    },
    body: bodyBuffer,
  });
  const uploadJson = await uploadRes.json();
  if (!uploadRes.ok || !uploadJson.id) {
    throw new Error(uploadJson.error?.message || `Failed to upload ${fileName} to Google Drive.`);
  }
  return uploadJson;
}

async function readDriveJsonFile(accessToken, folderId, fileName) {
  try {
    const q = encodeURIComponent(`name='${fileName}' and '${folderId}' in parents and trashed=false`);
    const res = await fetch(`https://www.googleapis.com/drive/v3/files?q=${q}&fields=files(id,name)`, {
      headers: { Authorization: `Bearer ${accessToken}` },
    });
    const json = await res.json();
    const id = res.ok ? json.files?.[0]?.id : null;
    if (!id) return null;
    const dl = await fetch(`https://www.googleapis.com/drive/v3/files/${encodeURIComponent(id)}?alt=media`, {
      headers: { Authorization: `Bearer ${accessToken}` },
    });
    if (!dl.ok) return null;
    return await dl.json();
  } catch {
    return null;
  }
}

async function verifyDriveFolder(accessToken, folderId, expectedSchoolId = '', expectedAccountId = '') {
  if (!folderId) {
    return {
      ok: false,
      reason: 'not_configured',
      confirmedDeleted: false,
      transient: false,
      message: 'No Google Drive backup folder is selected for this account.',
    };
  }
  const url = `https://www.googleapis.com/drive/v3/files/${encodeURIComponent(folderId)}?fields=id,name,mimeType,trashed,parents,capabilities(canAddChildren,canEdit,canListChildren)`;
  let res;
  try {
    res = await fetch(url, { headers: { Authorization: `Bearer ${accessToken}` } });
  } catch (netErr) {
    return {
      ok: false,
      reason: 'network_offline',
      confirmedDeleted: false,
      transient: true,
      message: 'Cannot reach Google Drive (offline or network error). Your local database remains safe and backups are queued.',
      detail: String(netErr?.message || netErr),
    };
  }
  if (res.status === 401) {
    return {
      ok: false,
      reason: 'auth_expired',
      confirmedDeleted: false,
      transient: false,
      message: 'Google authentication expired. Please reconnect your Google account.',
    };
  }
  if (res.status === 403) {
    return {
      ok: false,
      reason: 'no_write_permission',
      confirmedDeleted: false,
      transient: false,
      message: 'Your Google account no longer has permission to access this backup folder.',
    };
  }
  if (res.status === 404) {
    return {
      ok: false,
      reason: 'missing_or_deleted',
      confirmedDeleted: true,
      transient: false,
      message: 'Your Google Drive backup folder has been deleted. Your existing local database remains safe. Please select or create a new backup folder to resume automatic backups.',
    };
  }
  let meta;
  try {
    meta = await res.json();
  } catch {
    return {
      ok: false,
      reason: 'inaccessible',
      confirmedDeleted: false,
      transient: true,
      message: 'Google Drive returned an unexpected response. Retrying later.',
    };
  }
  if (!res.ok || !meta?.id) {
    return {
      ok: false,
      reason: 'inaccessible',
      confirmedDeleted: false,
      transient: res.status >= 500,
      message: meta?.error?.message || 'Cannot access the registered Google Drive folder.',
    };
  }
  if (meta.trashed) {
    return {
      ok: false,
      reason: 'trashed',
      confirmedDeleted: true,
      transient: false,
      folderName: meta.name || '',
      message: 'Your Google Drive backup folder has been deleted. Your existing local database remains safe. Please select or create a new backup folder to resume automatic backups.',
    };
  }
  if (meta.mimeType !== 'application/vnd.google-apps.folder') {
    return { ok: false, reason: 'not_a_folder', confirmedDeleted: false, transient: false, message: 'The registered Google Drive ID is not a folder.' };
  }
  if (meta.capabilities && (meta.capabilities.canAddChildren === false || meta.capabilities.canEdit === false)) {
    return { ok: false, reason: 'no_write_permission', confirmedDeleted: false, transient: false, folderName: meta.name || '', message: `Your Google account does not have write permission for "${meta.name}".` };
  }
  const manifest = await readDriveJsonFile(accessToken, folderId, MANIFEST_FILE);
  if (manifest && manifest.folderId && manifest.folderId !== folderId) {
    return {
      ok: false,
      reason: 'copied_folder',
      confirmedDeleted: false,
      transient: false,
      folderId,
      folderName: meta.name || '',
      manifest,
      message: `Folder "${meta.name}" appears to be a copy of another backup folder (original ID: ${manifest.folderId}). Please confirm before using it.`,
    };
  }
  if (manifest && expectedSchoolId && manifest.schoolId && manifest.schoolId !== expectedSchoolId) {
    return {
      ok: false,
      reason: 'school_mismatch',
      confirmedDeleted: false,
      transient: false,
      folderId,
      folderName: meta.name || '',
      manifest,
      message: `Folder "${meta.name}" belongs to a different school (${manifest.schoolName || manifest.schoolId}).`,
    };
  }
  return {
    ok: true,
    confirmedDeleted: false,
    transient: false,
    folderId: meta.id,
    folderName: meta.name || '',
    parents: meta.parents || [],
    capabilities: meta.capabilities || {},
    manifest,
  };
}

async function listDriveFolders(accessToken, search = '') {
  const safeSearch = String(search || '').trim().replace(/'/g, "\\'");
  const qStr = safeSearch
    ? `mimeType='application/vnd.google-apps.folder' and trashed=false and name contains '${safeSearch}'`
    : `mimeType='application/vnd.google-apps.folder' and trashed=false`;
  const q = encodeURIComponent(qStr);
  const res = await fetch(
    `https://www.googleapis.com/drive/v3/files?q=${q}&orderBy=modifiedTime desc&pageSize=100&fields=files(id,name,parents,modifiedTime,capabilities(canAddChildren,canEdit))`,
    { headers: { Authorization: `Bearer ${accessToken}` } }
  );
  const json = await res.json();
  if (!res.ok) {
    throw new Error(json.error?.message || 'Failed to list Google Drive folders.');
  }
  return (json.files || []).filter((f) => !f.capabilities || f.capabilities.canAddChildren !== false);
}

async function createDriveFolder(accessToken, folderName) {
  const name = String(folderName || '').trim() || DRIVE_FOLDER_NAME;
  const createRes = await fetch('https://www.googleapis.com/drive/v3/files?fields=id,name,parents', {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${accessToken}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      name,
      mimeType: 'application/vnd.google-apps.folder',
    }),
  });
  const createJson = await createRes.json();
  if (!createRes.ok || !createJson.id) {
    throw new Error(createJson.error?.message || 'Failed to create Google Drive folder.');
  }
  return { id: createJson.id, name: createJson.name || name, parents: createJson.parents || [] };
}

async function discoverAccountBackupsOnDrive(accessToken) {
  const q = encodeURIComponent(`(name='${MANIFEST_FILE}' or (name contains 'school_' and name contains '_latest.db')) and trashed=false`);
  const res = await fetch(
    `https://www.googleapis.com/drive/v3/files?q=${q}&orderBy=modifiedTime desc&pageSize=50&fields=files(id,name,parents,size,modifiedTime,appProperties)`,
    { headers: { Authorization: `Bearer ${accessToken}` } }
  );
  const json = await res.json();
  if (!res.ok) {
    throw new Error(json.error?.message || 'Failed to search Google Drive backups.');
  }
  const files = json.files || [];
  const byFolder = new Map();
  for (const f of files) {
    const folderId = f.parents?.[0] || '';
    if (!folderId) continue;
    const entry = byFolder.get(folderId) || { folderId, folderName: '', dbFiles: [], manifest: null, modifiedTime: f.modifiedTime || '' };
    if (f.name === MANIFEST_FILE) {
      entry.manifest = await readDriveJsonFile(accessToken, folderId, MANIFEST_FILE);
    } else if (String(f.name || '').endsWith('.db')) {
      entry.dbFiles.push(f);
    }
    if (!entry.modifiedTime || (f.modifiedTime && f.modifiedTime > entry.modifiedTime)) {
      entry.modifiedTime = f.modifiedTime;
    }
    byFolder.set(folderId, entry);
  }
  const results = [];
  for (const [folderId, item] of byFolder.entries()) {
    try {
      const fRes = await fetch(`https://www.googleapis.com/drive/v3/files/${encodeURIComponent(folderId)}?fields=id,name,trashed`, {
        headers: { Authorization: `Bearer ${accessToken}` },
      });
      if (fRes.ok) {
        const fMeta = await fRes.json();
        if (fMeta.trashed) continue;
        item.folderName = fMeta.name || item.manifest?.folderName || folderId;
      }
    } catch {}
    results.push({
      folderId,
      folderName: item.folderName || folderId,
      schoolId: item.manifest?.schoolId || '',
      schoolName: item.manifest?.schoolName || item.folderName || 'School Backup',
      dbVersion: Number(item.manifest?.dbVersion) || 0,
      modifiedTime: item.modifiedTime || '',
      latestFile: item.dbFiles[0] || null,
      manifest: item.manifest,
    });
  }
  return results;
}

async function registerDriveFolderForAccount({ userDataDir, safeStorage, folderId, folderName = '', schoolName = '', schoolId = '', confirmCopy = false }) {
  const cur = loadState(userDataDir, safeStorage);
  if (!cur.connected || !cur.accountId) {
    throw new Error('Please sign in with Google first.');
  }
  const accessToken = await getValidAccessToken(userDataDir, safeStorage);
  const v = await verifyDriveFolder(accessToken, folderId, '', cur.accountId);
  if (!v.ok) {
    if (v.reason === 'copied_folder' && confirmCopy) {
      // Operator explicitly confirmed registering the copied folder
    } else {
      throw new Error(v.message || 'Selected Google Drive folder is not accessible.');
    }
  }
  const nextSchoolName = String(schoolName || v.manifest?.schoolName || cur.schoolName || 'Main School').trim();
  const nextSchoolId = String(schoolId || v.manifest?.schoolId || cur.schoolId || `school-${sanitizeId(cur.accountId).slice(0, 12)}`).trim();
  const nextProfile = {
    ...cur,
    driveFolderId: folderId,
    driveFolderName: v.folderName || folderName || cur.driveFolderName,
    driveFolderParents: v.parents || [],
    schoolId: nextSchoolId,
    schoolName: nextSchoolName,
    firstLoginCompleted: true,
    lastError: '',
  };
  saveState(userDataDir, nextProfile);
  return { ok: true, verification: v, state: sanitizePublicState(nextProfile, userDataDir) };
}

async function resolveVerifiedAccountFolder(accessToken, cur, userDataDir, safeStorage) {
  if (!cur.driveFolderId) {
    return {
      ok: false,
      reason: 'not_configured',
      message: 'No Google Drive backup folder is registered for this account. Please select or create one in Google Drive Settings.',
    };
  }
  const v = await verifyDriveFolder(accessToken, cur.driveFolderId, cur.schoolId, cur.accountId);
  if (!v.ok) return v;
  // Auto-update folder name/parents if user renamed or relocated the folder in Google Drive
  if (v.folderName && v.folderName !== cur.driveFolderName) {
    saveState(userDataDir, {
      ...cur,
      driveFolderName: v.folderName,
      driveFolderParents: v.parents || [],
    });
  }
  return v;
}

async function checkNewerRemoteBackup({ userDataDir, safeStorage }) {
  const deviceId = getOrCreateDeviceId(userDataDir, safeStorage);
  const cur = { ...loadState(userDataDir, safeStorage), deviceId };
  if (!cur.connected || !cur.user?.email || !cur.driveFolderId) return { hasNewer: false };
  const accessToken = await getValidAccessToken(userDataDir, safeStorage);
  const v = await resolveVerifiedAccountFolder(accessToken, cur, userDataDir, safeStorage);
  if (!v.ok) {
    return { hasNewer: false, folderError: v, state: sanitizePublicState(cur, userDataDir) };
  }
  const remote = await getDriveLatestBranchFile(accessToken, v.folderId, cur.branchName);
  const remoteVer = Number(v.manifest?.dbVersion || remote?.appProperties?.dbVersion || 0);
  const hasNewerVersion = remoteVer > 0 && cur.lastRemoteVersion > 0 && remoteVer > cur.lastRemoteVersion;
  if (hasNewerVersion || isRemoteNewerFromOtherPc(remote, cur)) {
    const updated = { ...cur, driveFolderName: v.folderName || cur.driveFolderName, blockedByNewerRemote: true };
    saveState(userDataDir, updated);
    return {
      hasNewer: true,
      remote: { ...formatRemoteInfo(remote), dbVersion: remoteVer },
      state: sanitizePublicState(updated, userDataDir),
    };
  }
  if (cur.blockedByNewerRemote) {
    const updated = { ...cur, blockedByNewerRemote: false };
    saveState(userDataDir, updated);
    return { hasNewer: false, state: sanitizePublicState(updated, userDataDir) };
  }
  return { hasNewer: false, state: sanitizePublicState(cur, userDataDir) };
}

async function backupDatabaseToDrive({ db, userDataDir, safeStorage, forceOverwrite = false, expectedAccountId = '' }) {
  const deviceId = getOrCreateDeviceId(userDataDir, safeStorage);
  const cur = { ...loadState(userDataDir, safeStorage), deviceId };
  const jobAccountId = cur.accountId || '';
  if (expectedAccountId && expectedAccountId !== jobAccountId) {
    return { ok: false, aborted: true, error: 'Backup cancelled because the active Google account changed.' };
  }
  try {
    const accessToken = await getValidAccessToken(userDataDir, safeStorage);
    const folderCheck = await resolveVerifiedAccountFolder(accessToken, cur, userDataDir, safeStorage);
    if (!folderCheck.ok) {
      const updated = { ...cur, lastStatus: 'error', lastError: folderCheck.message, pendingCloudBackup: true };
      saveState(userDataDir, updated);
      return { ok: false, folderError: folderCheck, error: folderCheck.message, state: sanitizePublicState(updated, userDataDir) };
    }
    const folderId = folderCheck.folderId;

    const existingRemote = await getDriveLatestBranchFile(accessToken, folderId, cur.branchName);
    const remoteVer = Number(folderCheck.manifest?.dbVersion || existingRemote?.appProperties?.dbVersion || 0);
    const localVer = Number(cur.dbVersion) || 1;
    const remoteAhead = (remoteVer > 0 && cur.lastRemoteVersion > 0 && remoteVer > cur.lastRemoteVersion) || isRemoteNewerFromOtherPc(existingRemote, cur);

    if (!forceOverwrite && remoteAhead) {
      const msg = `Newer backup found (v${remoteVer || '?'} from ${existingRemote?.appProperties?.deviceName || 'another PC'}). Restore or resolve conflict before uploading.`;
      const updated = {
        ...cur,
        driveFolderName: folderCheck.folderName || cur.driveFolderName,
        blockedByNewerRemote: true,
        lastStatus: 'error',
        lastError: msg,
      };
      saveState(userDataDir, updated);
      return {
        ok: false,
        conflict: true,
        remote: { ...formatRemoteInfo(existingRemote), dbVersion: remoteVer },
        localVersion: localVer,
        error: msg,
        state: sanitizePublicState(updated, userDataDir),
      };
    }

    // Re-verify active account before reading/uploading DB (prevents cross-account leakage during account switch)
    const latestActive = loadState(userDataDir, safeStorage);
    if (latestActive.accountId !== jobAccountId || !latestActive.connected) {
      return { ok: false, aborted: true, error: 'Backup aborted because Google account session changed.' };
    }

    const snap = db.backupNow();
    if (!snap.dbPath || !fs.existsSync(snap.dbPath)) {
      throw new Error('Source database (school.db) not found.');
    }
    const buf = fs.readFileSync(snap.dbPath);
    if (!buf || buf.length === 0) {
      throw new Error('Source database is empty.');
    }
    const sha256 = crypto.createHash('sha256').update(buf).digest('hex');
    const nextVersion = Math.max(localVer, remoteVer) + (sha256 !== cur.lastDbSha256 ? 1 : 0);

    const slug = slugBranch(cur.branchName);
    const today = new Date().toISOString().slice(0, 10);
    const latestName = `school_${slug}_latest.db`;
    const dailyName = `school_${slug}_${today}.db`;
    const appProperties = {
      deviceId,
      deviceName: String(os.hostname() || 'School PC').slice(0, 64),
      branchSlug: slug,
      accountId: jobAccountId,
      schoolId: cur.schoolId || 'school-main',
      dbVersion: String(nextVersion),
    };

    const latestMeta = await upsertDriveFile(accessToken, folderId, latestName, buf, appProperties);
    const dailyMeta = await upsertDriveFile(accessToken, folderId, dailyName, buf, appProperties);

    const nowIso = new Date().toISOString();
    const manifestPayload = {
      app: 'School Management Pro',
      accountId: jobAccountId,
      email: cur.user?.email || '',
      schoolId: cur.schoolId || 'school-main',
      schoolName: cur.schoolName || 'Main School',
      folderId,
      folderName: folderCheck.folderName || cur.driveFolderName || '',
      branchName: cur.branchName || 'Main Branch',
      dbVersion: nextVersion,
      sha256,
      sizeBytes: buf.length,
      deviceId,
      deviceName: String(os.hostname() || 'School PC').slice(0, 64),
      updatedAt: nowIso,
    };
    await upsertDriveFile(
      accessToken,
      folderId,
      MANIFEST_FILE,
      Buffer.from(JSON.stringify(manifestPayload, null, 2), 'utf8'),
      { accountId: jobAccountId, schoolId: cur.schoolId || 'school-main' }
    );

    const dataDir = path.dirname(snap.dbPath);
    let mediaSync = { photos: { uploaded: 0, skipped: 0 }, assets: { uploaded: 0, skipped: 0 } };
    try {
      mediaSync.photos = await syncMediaDirToDrive(accessToken, folderId, 'photos', path.join(dataDir, 'photos'));
      mediaSync.assets = await syncMediaDirToDrive(accessToken, folderId, 'assets', path.join(dataDir, 'assets'));
    } catch (mediaErr) {
      console.warn('[GDrive] Non-fatal media sync warning:', mediaErr?.message || mediaErr);
    }

    const hist = Array.isArray(cur.backupHistory) ? cur.backupHistory : [];
    const nextHist = [
      {
        type: 'backup',
        at: nowIso,
        fileName: dailyMeta.name || dailyName,
        sizeBytes: buf.length,
        dbVersion: nextVersion,
        folderId,
        folderName: folderCheck.folderName || cur.driveFolderName || '',
        deviceName: manifestPayload.deviceName,
      },
      ...hist,
    ].slice(0, 50);

    const updated = {
      ...cur,
      driveFolderName: folderCheck.folderName || cur.driveFolderName,
      lastBackupAt: nowIso,
      lastBackupFile: dailyMeta.name || dailyName,
      lastBackupSize: buf.length,
      lastStatus: 'ok',
      lastError: '',
      pendingCloudBackup: false,
      blockedByNewerRemote: false,
      dbVersion: nextVersion,
      lastRemoteVersion: nextVersion,
      lastDbSha256: sha256,
      lastSyncedRemoteTime: latestMeta.modifiedTime || nowIso,
      lastRemoteBackupId: latestMeta.id || '',
      lastRemoteDeviceId: deviceId,
      backupHistory: nextHist,
    };
    saveState(userDataDir, updated);
    return {
      ok: true,
      fileName: dailyName,
      latestName,
      sizeBytes: buf.length,
      dbVersion: nextVersion,
      mediaSync,
      state: sanitizePublicState(updated, userDataDir),
    };
  } catch (err) {
    const msg = String(err?.message || err);
    const updated = { ...cur, lastStatus: 'error', lastError: msg, pendingCloudBackup: true };
    saveState(userDataDir, updated);
    return { ok: false, error: msg, state: sanitizePublicState(updated, userDataDir) };
  }
}

function needsDriveBackup({ db, userDataDir, safeStorage }) {
  const cur = loadState(userDataDir, safeStorage);
  if (!cur.connected || !cur.user?.email) return false;
  if (cur.pendingCloudBackup) return true;
  if (cur.autoBackupOnClose !== false && db?.getDbPath) {
    try {
      const dbPath = db.getDbPath();
      if (dbPath && fs.existsSync(dbPath)) {
        const mtime = fs.statSync(dbPath).mtimeMs;
        const lastMs = cur.lastBackupAt ? new Date(cur.lastBackupAt).getTime() : 0;
        if (!lastMs || mtime > lastMs + 5000) return true;
      }
    } catch {}
  }
  return false;
}

function markPendingCloudBackup(userDataDir, safeStorage, reason = '') {
  try {
    const cur = loadState(userDataDir, safeStorage);
    const updated = {
      ...cur,
      pendingCloudBackup: true,
      ...(reason ? { lastStatus: 'error', lastError: String(reason) } : {}),
    };
    saveState(userDataDir, updated);
    return sanitizePublicState(updated, userDataDir);
  } catch {
    return null;
  }
}

let pendingSyncInFlight = false;
async function syncPendingDriveBackup({ db, userDataDir, safeStorage, onStatus, onNewerBackup }) {
  if (pendingSyncInFlight) return { skipped: true, reason: 'in-flight' };
  const cur = loadState(userDataDir, safeStorage);
  if (!cur.connected || !cur.user?.email) return { skipped: true, reason: 'not-connected' };

  pendingSyncInFlight = true;
  try {
    try {
      const check = await checkNewerRemoteBackup({ userDataDir, safeStorage });
      if (check?.hasNewer) {
        onNewerBackup?.(check.remote);
        return { skipped: true, reason: 'newer-remote', remote: check.remote };
      }
    } catch {}

    if (!needsDriveBackup({ db, userDataDir, safeStorage })) {
      return { skipped: true, reason: 'up-to-date' };
    }

    onStatus?.({ status: 'syncing' });
    const res = await backupDatabaseToDrive({ db, userDataDir, safeStorage });
    if (res?.conflict && res?.remote) {
      onNewerBackup?.(res.remote);
      return res;
    }
    onStatus?.({ status: res.ok ? 'synced' : 'error', ...res });
    return res;
  } finally {
    pendingSyncInFlight = false;
  }
}

async function listDriveBackups({ userDataDir, safeStorage, folderId: explicitFolderId = '' }) {
  const cur = loadState(userDataDir, safeStorage);
  const accessToken = await getValidAccessToken(userDataDir, safeStorage);
  const targetFolderId = explicitFolderId || cur.driveFolderId;
  if (!targetFolderId) {
    throw new Error('No Google Drive backup folder is registered for this account.');
  }
  const v = await verifyDriveFolder(accessToken, targetFolderId, '', cur.accountId);
  if (!v.ok) {
    throw new Error(v.message || 'Registered Google Drive folder is inaccessible.');
  }
  const q = encodeURIComponent(`'${v.folderId}' in parents and trashed=false`);
  const res = await fetch(
    `https://www.googleapis.com/drive/v3/files?q=${q}&orderBy=modifiedTime desc&fields=files(id,name,size,modifiedTime,appProperties)`,
    { headers: { Authorization: `Bearer ${accessToken}` } }
  );
  const json = await res.json();
  if (!res.ok) {
    throw new Error(json.error?.message || 'Failed to list Google Drive backups.');
  }
  return (json.files || []).filter((f) => String(f.name || '').endsWith('.db'));
}

async function restoreBackupFromDrive({ db, userDataDir, safeStorage, fileId, folderId: explicitFolderId = '' }) {
  const deviceId = getOrCreateDeviceId(userDataDir, safeStorage);
  const cur = { ...loadState(userDataDir, safeStorage), deviceId };
  const accessToken = await getValidAccessToken(userDataDir, safeStorage);
  const targetFolderId = explicitFolderId || cur.driveFolderId;

  let targetId = fileId;
  let targetMeta = null;
  if (!targetId) {
    const files = await listDriveBackups({ userDataDir, safeStorage, folderId: targetFolderId });
    if (files.length === 0) {
      throw new Error('No .db backup files found in the selected Google Drive folder.');
    }
    targetId = files[0].id;
    targetMeta = files[0];
  } else {
    try {
      const mRes = await fetch(
        `https://www.googleapis.com/drive/v3/files/${encodeURIComponent(targetId)}?fields=id,name,size,modifiedTime,appProperties,parents`,
        { headers: { Authorization: `Bearer ${accessToken}` } }
      );
      if (mRes.ok) targetMeta = await mRes.json();
    } catch {}
  }

  // Create local recovery backup before importing remote database
  try {
    if (typeof db.backupNow === 'function') {
      db.backupNow();
    }
  } catch {}

  const dlRes = await fetch(`https://www.googleapis.com/drive/v3/files/${encodeURIComponent(targetId)}?alt=media`, {
    headers: { Authorization: `Bearer ${accessToken}` },
  });
  if (!dlRes.ok) {
    throw new Error('Failed to download backup file from Google Drive.');
  }
  const arrBuf = await dlRes.arrayBuffer();
  const buf = Buffer.from(arrBuf);
  const sha256 = crypto.createHash('sha256').update(buf).digest('hex');
  const out = await db.restoreFromBuffer(buf);

  const effectiveFolderId = targetFolderId || targetMeta?.parents?.[0] || '';
  let mediaRestored = { photos: { downloaded: 0, skipped: 0 }, assets: { downloaded: 0, skipped: 0 } };
  if (effectiveFolderId) {
    try {
      const dbPath = typeof db.getDbPath === 'function' ? db.getDbPath() : '';
      if (dbPath) {
        const dataDir = path.dirname(dbPath);
        mediaRestored.photos = await restoreMediaDirFromDrive(accessToken, effectiveFolderId, 'photos', path.join(dataDir, 'photos'));
        mediaRestored.assets = await restoreMediaDirFromDrive(accessToken, effectiveFolderId, 'assets', path.join(dataDir, 'assets'));
      }
    } catch (mediaErr) {
      console.warn('[GDrive] Non-fatal media restore warning:', mediaErr?.message || mediaErr);
    }
  }

  const nowIso = new Date().toISOString();
  const remoteVer = Number(targetMeta?.appProperties?.dbVersion || cur.lastRemoteVersion || 1);
  const hist = Array.isArray(cur.backupHistory) ? cur.backupHistory : [];
  const nextHist = [
    {
      type: 'restore',
      at: nowIso,
      fileName: targetMeta?.name || targetId,
      sizeBytes: buf.length,
      dbVersion: remoteVer,
      folderId: effectiveFolderId,
      folderName: cur.driveFolderName || '',
      deviceName: String(os.hostname() || 'School PC').slice(0, 64),
    },
    ...hist,
  ].slice(0, 50);

  const updated = {
    ...cur,
    driveFolderId: effectiveFolderId || cur.driveFolderId,
    firstLoginCompleted: true,
    lastRestoreAt: nowIso,
    lastBackupAt: nowIso,
    lastBackupFile: targetMeta?.name || targetId,
    lastBackupSize: buf.length,
    lastStatus: 'ok',
    lastError: '',
    pendingCloudBackup: false,
    blockedByNewerRemote: false,
    dbVersion: remoteVer,
    lastRemoteVersion: remoteVer,
    lastDbSha256: sha256,
    lastSyncedRemoteTime: targetMeta?.modifiedTime || nowIso,
    lastRemoteBackupId: targetMeta?.id || targetId,
    lastRemoteDeviceId: targetMeta?.appProperties?.deviceId || '',
    backupHistory: nextHist,
  };
  saveState(userDataDir, updated);
  return { ok: true, restoredFile: targetMeta?.name || targetId, mediaRestored, state: sanitizePublicState(updated, userDataDir), ...out };
}

function isSessionLockActiveFromOtherPc(lockObj, myDeviceId, nowMs = Date.now()) {
  if (!lockObj || lockObj.released) return false;
  if (lockObj.deviceId && myDeviceId && String(lockObj.deviceId) === String(myDeviceId)) return false;
  const lastMs = lockObj.lastHeartbeatAt ? new Date(lockObj.lastHeartbeatAt).getTime() : 0;
  if (!lastMs || Number.isNaN(lastMs)) return false;
  return (nowMs - lastMs) < SESSION_LOCK_TTL_MS;
}

async function readDriveSessionLock(accessToken, folderId) {
  const q = encodeURIComponent(`name='${SESSION_LOCK_FILE}' and '${folderId}' in parents and trashed=false`);
  const listRes = await fetch(
    `https://www.googleapis.com/drive/v3/files?q=${q}&fields=files(id,name,modifiedTime)`,
    { headers: { Authorization: `Bearer ${accessToken}` } }
  );
  const listJson = await listRes.json();
  if (!listRes.ok) {
    throw new Error(listJson.error?.message || 'Failed to check Google Drive session lock.');
  }
  const file = listJson.files?.[0];
  if (!file?.id) return { fileId: null, lock: null };
  const dlRes = await fetch(`https://www.googleapis.com/drive/v3/files/${encodeURIComponent(file.id)}?alt=media`, {
    headers: { Authorization: `Bearer ${accessToken}` },
  });
  if (!dlRes.ok) return { fileId: file.id, lock: null };
  try {
    const lock = await dlRes.json();
    return { fileId: file.id, lock };
  } catch {
    return { fileId: file.id, lock: null };
  }
}

async function writeDriveSessionLock(accessToken, folderId, existingFileId, payload) {
  const boundary = `smp_lock_${Date.now()}_${Math.random().toString(36).slice(2)}`;
  const metadata = existingFileId
    ? { name: SESSION_LOCK_FILE }
    : { name: SESSION_LOCK_FILE, parents: [folderId] };
  const jsonBuf = Buffer.from(JSON.stringify(payload), 'utf8');
  const headerPart = Buffer.from(
    `--${boundary}\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n${JSON.stringify(metadata)}\r\n` +
    `--${boundary}\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n`,
    'utf8'
  );
  const footerPart = Buffer.from(`\r\n--${boundary}--\r\n`, 'utf8');
  const bodyBuffer = Buffer.concat([headerPart, jsonBuf, footerPart]);

  const url = existingFileId
    ? `https://www.googleapis.com/upload/drive/v3/files/${existingFileId}?uploadType=multipart&fields=id,name,modifiedTime`
    : `https://www.googleapis.com/upload/drive/v3/files?uploadType=multipart&fields=id,name,modifiedTime`;

  const res = await fetch(url, {
    method: existingFileId ? 'PATCH' : 'POST',
    headers: {
      Authorization: `Bearer ${accessToken}`,
      'Content-Type': `multipart/related; boundary=${boundary}`,
    },
    body: bodyBuffer,
  });
  const json = await res.json();
  if (!res.ok || !json.id) {
    throw new Error(json.error?.message || 'Failed to update session lock on Google Drive.');
  }
  return json;
}

async function acquireSessionLock({ userDataDir, safeStorage, force = false }) {
  const deviceId = getOrCreateDeviceId(userDataDir, safeStorage);
  const cur = { ...loadState(userDataDir, safeStorage), deviceId };
  if (!cur.connected || !cur.user?.email) return { ok: true, skipped: true };

  try {
    const accessToken = await getValidAccessToken(userDataDir, safeStorage);
    const folderId = await ensureDriveBackupFolder(accessToken);
    const { fileId, lock } = await readDriveSessionLock(accessToken, folderId);

    if (!force && isSessionLockActiveFromOtherPc(lock, deviceId)) {
      return {
        ok: false,
        lockedByOther: true,
        lock: {
          deviceId: lock.deviceId || '',
          deviceName: lock.deviceName || 'Another PC',
          userEmail: lock.userEmail || cur.user.email,
          branchName: lock.branchName || '',
          startedAt: lock.startedAt || '',
          lastHeartbeatAt: lock.lastHeartbeatAt || '',
        },
      };
    }

    const nowIso = new Date().toISOString();
    const sameDevice = lock && String(lock.deviceId || '') === String(deviceId) && !lock.released;
    const payload = {
      deviceId,
      deviceName: String(os.hostname() || 'School PC').slice(0, 64),
      userEmail: cur.user.email,
      branchName: cur.branchName || 'Main Branch',
      startedAt: sameDevice && lock.startedAt ? lock.startedAt : nowIso,
      lastHeartbeatAt: nowIso,
      released: false,
    };
    await writeDriveSessionLock(accessToken, folderId, fileId, payload);
    return { ok: true, lock: payload };
  } catch (err) {
    return { ok: true, offline: true, error: String(err?.message || err) };
  }
}

async function heartbeatSessionLock({ userDataDir, safeStorage }) {
  const deviceId = getOrCreateDeviceId(userDataDir, safeStorage);
  const cur = { ...loadState(userDataDir, safeStorage), deviceId };
  if (!cur.connected || !cur.user?.email) return { ok: true, skipped: true };

  try {
    const accessToken = await getValidAccessToken(userDataDir, safeStorage);
    const folderId = await ensureDriveBackupFolder(accessToken);
    const { fileId, lock } = await readDriveSessionLock(accessToken, folderId);

    if (isSessionLockActiveFromOtherPc(lock, deviceId)) {
      const updated = { ...cur, blockedByNewerRemote: true };
      saveState(userDataDir, updated);
      return {
        ok: false,
        takenOver: true,
        lock: {
          deviceId: lock.deviceId || '',
          deviceName: lock.deviceName || 'Another PC',
          userEmail: lock.userEmail || cur.user.email,
          branchName: lock.branchName || '',
          startedAt: lock.startedAt || '',
          lastHeartbeatAt: lock.lastHeartbeatAt || '',
        },
      };
    }

    const nowIso = new Date().toISOString();
    const sameDevice = lock && String(lock.deviceId || '') === String(deviceId) && !lock.released;
    const payload = {
      deviceId,
      deviceName: String(os.hostname() || 'School PC').slice(0, 64),
      userEmail: cur.user.email,
      branchName: cur.branchName || 'Main Branch',
      startedAt: sameDevice && lock.startedAt ? lock.startedAt : nowIso,
      lastHeartbeatAt: nowIso,
      released: false,
    };
    await writeDriveSessionLock(accessToken, folderId, fileId, payload);
    return { ok: true, lock: payload };
  } catch (err) {
    return { ok: true, offline: true, error: String(err?.message || err) };
  }
}

async function releaseSessionLock({ userDataDir, safeStorage }) {
  const deviceId = getOrCreateDeviceId(userDataDir, safeStorage);
  const cur = { ...loadState(userDataDir, safeStorage), deviceId };
  if (!cur.connected || !cur.user?.email) return { ok: true, skipped: true };

  try {
    const accessToken = await getValidAccessToken(userDataDir, safeStorage);
    const folderId = await ensureDriveBackupFolder(accessToken);
    const { fileId, lock } = await readDriveSessionLock(accessToken, folderId);
    if (!fileId) return { ok: true };
    if (lock?.deviceId && String(lock.deviceId) !== String(deviceId) && !lock.released) {
      return { ok: true, skipped: true, reason: 'owned-by-other-pc' };
    }
    const nowIso = new Date().toISOString();
    await writeDriveSessionLock(accessToken, folderId, fileId, {
      ...(lock || {}),
      deviceId,
      deviceName: String(os.hostname() || 'School PC').slice(0, 64),
      userEmail: cur.user.email,
      branchName: cur.branchName || 'Main Branch',
      lastHeartbeatAt: nowIso,
      releasedAt: nowIso,
      released: true,
    });
    return { ok: true };
  } catch (err) {
    return { ok: false, offline: true, error: String(err?.message || err) };
  }
}

function signOutGoogle(userDataDir, safeStorage) {
  const store = loadStore(userDataDir);
  const activeId = store.activeAccountId;
  if (activeId && store.accounts[activeId]) {
    store.accounts[activeId] = {
      ...store.accounts[activeId],
      connected: false,
      accessTokenEnc: '',
      refreshTokenEnc: '',
      expiresAt: 0,
      lastError: '',
    };
  }
  store.activeAccountId = '';
  saveStore(userDataDir, store);
  return sanitizePublicState(defaultAccountProfile(), userDataDir);
}

async function listDriveFoldersForAccount({ userDataDir, safeStorage, search = '' }) {
  const accessToken = await getValidAccessToken(userDataDir, safeStorage);
  return listDriveFolders(accessToken, search);
}

async function createDriveFolderForAccount({ userDataDir, safeStorage, folderName = '' }) {
  const accessToken = await getValidAccessToken(userDataDir, safeStorage);
  return createDriveFolder(accessToken, folderName);
}

async function verifyDriveFolderForAccount({ userDataDir, safeStorage, folderId = '' }) {
  const cur = loadState(userDataDir, safeStorage);
  if (!cur.connected || !cur.user?.email) {
    return { ok: false, reason: 'not_signed_in', confirmedDeleted: false, transient: false, message: 'Google account is not signed in.' };
  }
  let accessToken;
  try {
    accessToken = await getValidAccessToken(userDataDir, safeStorage);
  } catch (err) {
    const msg = String(err?.message || err);
    const isNet = /fetch failed|ENOTFOUND|ECONNREFUSED|ETIMEDOUT|network/i.test(msg);
    return {
      ok: false,
      reason: isNet ? 'network_offline' : 'auth_expired',
      confirmedDeleted: false,
      transient: isNet,
      message: isNet ? 'Offline or network unavailable. Local database remains safe.' : msg,
    };
  }
  const targetId = folderId || cur.driveFolderId;
  const v = await verifyDriveFolder(accessToken, targetId, cur.schoolId, cur.accountId);
  if (v.ok && v.folderName && v.folderName !== cur.driveFolderName && !folderId) {
    saveState(userDataDir, { ...cur, driveFolderName: v.folderName, driveFolderParents: v.parents || [] });
  }
  return v;
}

async function discoverBackupsForAccount({ userDataDir, safeStorage }) {
  const accessToken = await getValidAccessToken(userDataDir, safeStorage);
  return discoverAccountBackupsOnDrive(accessToken);
}

module.exports = {
  getClientConfig,
  loadStore,
  saveStore,
  loadState,
  saveState,
  sanitizePublicState,
  getDefaultProfileRoot,
  signInWithGoogle,
  signOutGoogle,
  verifyDriveFolder,
  listDriveFolders,
  createDriveFolder,
  discoverAccountBackupsOnDrive,
  listDriveFoldersForAccount,
  createDriveFolderForAccount,
  verifyDriveFolderForAccount,
  discoverBackupsForAccount,
  registerDriveFolderForAccount,
  backupDatabaseToDrive,
  checkNewerRemoteBackup,
  isRemoteNewerFromOtherPc,
  isSessionLockActiveFromOtherPc,
  acquireSessionLock,
  heartbeatSessionLock,
  releaseSessionLock,
  needsDriveBackup,
  markPendingCloudBackup,
  syncPendingDriveBackup,
  listDriveBackups,
  restoreBackupFromDrive,
};

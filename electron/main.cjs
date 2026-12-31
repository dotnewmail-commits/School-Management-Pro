const { app, BrowserWindow, ipcMain, dialog, protocol, session, shell, Menu, safeStorage } = require('electron');
const path = require('path');
const fs = require('fs');
const localAuthUsb = require('./local-auth-usb.cjs');
const { execFile } = require('child_process');
const db = require('./db.cjs');
const studentQueries = require('./student-queries.cjs');
const moduleQueries = require('./module-queries.cjs');
const feeBillQueries = require('./fee-bill-queries.cjs');
const financialReconciliation = require('./financial-reconciliation.cjs');
const pdfWorker = require('./pdf-worker.cjs');
const whatsappSvc = require('./whatsapp-service.cjs');
const ledgerService = require('./ledger-service.cjs');
const voucherSetsService = require('./voucher-sets-service.cjs');
const examQueries = require('./exam-queries.cjs');
const attendanceQueries = require('./attendance-queries.cjs');
const infinityFree = require('./infinityfree-portal.cjs');
let autoUpdater = null;
try {
  ({ autoUpdater } = require('electron-updater'));
} catch {
  // Optional in dev if not bundled
}

let mainWindow = null;
let dbBaseDir = path.join(__dirname, '..');

// Prevent GPU/driver hangs on older Intel HD Graphics (e.g., HD 3000/4000) & Win7-10 PCs
try {
  app.disableHardwareAcceleration();
} catch {}

process.on('uncaughtException', (err) => {
  try {
    if (app.isReady()) {
      dialog.showErrorBox('School Management Pro — Startup Error', String(err?.stack || err));
    }
  } catch {}
});

protocol.registerSchemesAsPrivileged([
  { scheme: 'smp-media', privileges: { standard: true, secure: true, supportFetchAPI: true, bypassCSP: true } },
]);

function attachWindowZoomSupport(win) {
  if (!win || win.isDestroyed() || win.__zoomSupportAttached) return;
  win.__zoomSupportAttached = true;
  win.webContents.on('before-input-event', (event, input) => {
    if (!(input.control || input.meta) || input.alt || input.type !== 'keyDown') return;
    const isZoomIn =
      input.key === '+' || input.key === '=' || input.code === 'Equal' || input.code === 'NumpadAdd';
    const isZoomOut =
      input.key === '-' || input.key === '_' || input.code === 'Minus' || input.code === 'NumpadSubtract';
    const isZoomReset =
      input.key === '0' || input.code === 'Digit0' || input.code === 'Numpad0';

    if (isZoomIn) {
      event.preventDefault();
      const cur = win.webContents.getZoomFactor();
      win.webContents.setZoomFactor(Math.min(2.5, Math.round((cur + 0.1) * 10) / 10));
    } else if (isZoomOut) {
      event.preventDefault();
      const cur = win.webContents.getZoomFactor();
      win.webContents.setZoomFactor(Math.max(0.5, Math.round((cur - 0.1) * 10) / 10));
    } else if (isZoomReset) {
      event.preventDefault();
      win.webContents.setZoomFactor(1.0);
    }
  });
}

app.on('browser-window-created', (_event, win) => {
  attachWindowZoomSupport(win);
});

function createWindow() {
  const iconPng = path.join(__dirname, '..', 'build', 'icon.png');
  const iconIco = path.join(__dirname, '..', 'build', 'icon.ico');
  const winIcon = fs.existsSync(iconPng) ? iconPng : (fs.existsSync(iconIco) ? iconIco : undefined);
  mainWindow = new BrowserWindow({
    width: 1380,
    height: 860,
    minWidth: 1100,
    minHeight: 700,
    title: 'School Management Pro — 2026-2027',
    ...(winIcon ? { icon: winIcon } : {}),
    backgroundColor: '#f8fafc',
    webPreferences: {
      preload: path.join(__dirname, 'preload.cjs'),
      contextIsolation: true,
      nodeIntegration: false,
      webviewTag: true,
    },
  });

  mainWindow.setMenuBarVisibility(false);

  // When closing the main window, check for unsynchronized local changes & sync to registered USB if connected
  let isBackingUpOnClose = false;
  let allowCloseAfterBackup = false;

  const finishCloseCleanup = () => {
    try { db.saveDatabase(true); } catch {}
    for (const win of BrowserWindow.getAllWindows()) {
      if (win !== mainWindow && !win.isDestroyed()) {
        try { win.destroy(); } catch {}
      }
    }
  };

  mainWindow.on('close', (event) => {
    if (allowCloseAfterBackup) {
      finishCloseCleanup();
      return;
    }
    if (isBackingUpOnClose) {
      event.preventDefault();
      return;
    }

    const dbPath = db.getDbPath?.();
    if (!dbPath || !fs.existsSync(dbPath)) {
      finishCloseCleanup();
      return;
    }
    const dataDir = path.dirname(dbPath);
    const syncState = localAuthUsb.refreshLocalRevision(dbPath, dataDir);
    if (!syncState.hasLocalChanges || !syncState.usbRegistrationId) {
      finishCloseCleanup();
      return;
    }

    event.preventDefault();
    isBackingUpOnClose = true;
    const userDataDir = app.getPath('userData');
    const finishAndClose = () => {
      isBackingUpOnClose = false;
      allowCloseAfterBackup = true;
      try {
        if (mainWindow && !mainWindow.isDestroyed()) {
          finishCloseCleanup();
          mainWindow.close();
        }
      } catch {}
    };

    const tryUsbCloseSync = async () => {
      try {
        const det = await localAuthUsb.detectAndVerifyRegisteredUsb(userDataDir, dataDir);
        if (det.status === 'registered_usb_detected' && det.folderPath) {
          const profCfg = localAuthUsb.loadProfilesConfig(userDataDir);
          const recPass = localAuthUsb.unprotectLocalSecret(profCfg.schools?.[syncState.schoolId]?.recoveryEnc || '', safeStorage);
          if (recPass) {
            if (mainWindow && !mainWindow.isDestroyed()) {
              mainWindow.webContents.send('usbSync:progress', { stage: 'Saving to PC & Preparing USB Backup...', percent: 10, modal: true, title: 'Closing Software — Syncing PC & USB' });
            }
            await localAuthUsb.performUsbBackupAsync({
              db,
              userDataDir,
              usbFolderPath: det.folderPath,
              recoveryPassword: recPass,
              backupType: 'auto_on_close',
              operator: 'AutoClose',
              onProgress: (p) => {
                if (mainWindow && !mainWindow.isDestroyed()) {
                  mainWindow.webContents.send('usbSync:progress', { ...p, modal: true, title: 'Closing Software — Syncing PC & USB' });
                }
              },
            });
            finishAndClose();
            return;
          }
        }
        const win = mainWindow && !mainWindow.isDestroyed() ? mainWindow : undefined;
        const choice = await dialog.showMessageBox(win, {
          type: 'warning',
          title: 'Unsynchronized Local Changes',
          message: 'You have unsynchronized local changes. Please connect your registered USB to transfer your latest work.',
          detail: 'Your data is saved safely on this computer. Connect your registered USB and click Retry, or close without USB synchronization.',
          buttons: ['Connect USB & Retry', 'Close Without USB Backup', 'Cancel'],
          defaultId: 0,
          cancelId: 2,
          noLink: true,
        });
        if (choice.response === 0) {
          await tryUsbCloseSync();
        } else if (choice.response === 1) {
          finishAndClose();
        } else {
          if (mainWindow && !mainWindow.isDestroyed()) {
            mainWindow.webContents.send('usbSync:progress', { stage: '', percent: 0, modal: false });
          }
          isBackingUpOnClose = false;
        }
      } catch {
        finishAndClose();
      }
    };
    tryUsbCloseSync();
  });

  mainWindow.on('closed', () => {
    mainWindow = null;
    for (const win of BrowserWindow.getAllWindows()) {
      if (!win.isDestroyed()) {
        try { win.destroy(); } catch {}
      }
    }
    app.quit();
  });

  const isDev = !app.isPackaged && process.env.VITE_DEV_SERVER_URL;
  if (isDev) {
    mainWindow.loadURL(process.env.VITE_DEV_SERVER_URL);
  } else {
    mainWindow.loadFile(path.join(__dirname, '..', 'dist', 'index.html'));
  }

  const ssIdx = process.argv.indexOf('--screenshot');
  if (ssIdx !== -1 && process.argv[ssIdx + 1]) {
    const outPath = process.argv[ssIdx + 1];
    mainWindow.webContents.once('did-finish-load', () => {
      setTimeout(async () => {
        const img = await mainWindow.webContents.capturePage();
        fs.writeFileSync(outPath, img.toPNG());
        app.quit();
      }, 1200);
    });
  }
}

function copyMissingDirFiles(srcDir, destDir) {
  if (!fs.existsSync(srcDir)) return;
  fs.mkdirSync(destDir, { recursive: true });
  for (const entry of fs.readdirSync(srcDir, { withFileTypes: true })) {
    if (!entry.isFile()) continue;
    const destFile = path.join(destDir, entry.name);
    if (!fs.existsSync(destFile)) {
      fs.copyFileSync(path.join(srcDir, entry.name), destFile);
    }
  }
}

app.on('web-contents-created', (_event, contents) => {
  contents.on('context-menu', (_e, params) => {
    const template = [
      {
        label: 'Print',
        accelerator: 'CmdOrCtrl+P',
        click: () => {
          contents.executeJavaScript(
            `window.dispatchEvent(new KeyboardEvent('keydown', { key: 'p', code: 'KeyP', ctrlKey: true, bubbles: true, cancelable: true }));`
          ).catch(() => {
            try { contents.print({ printBackground: true }); } catch {}
          });
        },
      },
      { type: 'separator' },
    ];
    if (params.isEditable) {
      template.push(
        { role: 'cut', enabled: params.editFlags.canCut },
        { role: 'copy', enabled: params.editFlags.canCopy },
        { role: 'paste', enabled: params.editFlags.canPaste },
        { type: 'separator' },
        { role: 'selectAll', enabled: params.editFlags.canSelectAll },
      );
    } else if (params.selectionText && params.selectionText.trim().length > 0) {
      template.push(
        { role: 'copy' },
        { role: 'selectAll' },
      );
    } else {
      template.push({ role: 'selectAll' });
    }
    const menu = Menu.buildFromTemplate(template);
    const win = BrowserWindow.fromWebContents(contents);
    menu.popup({ window: win || undefined });
  });
});

app.whenReady().then(async () => {
  try {
  dbBaseDir = path.join(__dirname, '..');
  const dataLocFile = path.join(app.getPath('userData'), 'data-location.json');
  let customDataRoot = '';
  try {
    if (fs.existsSync(dataLocFile)) {
      const parsed = JSON.parse(fs.readFileSync(dataLocFile, 'utf8'));
      if (parsed?.dataRoot && fs.existsSync(parsed.dataRoot)) {
        customDataRoot = String(parsed.dataRoot);
      }
    }
  } catch {}

  if (customDataRoot) {
    dbBaseDir = customDataRoot;
    copyMissingDirFiles(app.isPackaged ? path.join(process.resourcesPath, 'data', 'assets') : path.join(__dirname, '..', 'data', 'assets'), path.join(dbBaseDir, 'data', 'assets'));
  } else if (app.isPackaged) {
    dbBaseDir = app.getPath('userData');
    const userDb = path.join(dbBaseDir, 'data', 'school.db');
    const legacyDb = path.join(app.getPath('appData'), 'Native Public High School', 'data', 'school.db');
    const seedDb = path.join(process.resourcesPath, 'data', 'school.db');
    if (!fs.existsSync(userDb)) {
      if (fs.existsSync(legacyDb)) {
        fs.mkdirSync(path.dirname(userDb), { recursive: true });
        fs.copyFileSync(legacyDb, userDb);
      } else if (fs.existsSync(seedDb)) {
        fs.mkdirSync(path.dirname(userDb), { recursive: true });
        fs.copyFileSync(seedDb, userDb);
      }
    }
    copyMissingDirFiles(path.join(process.resourcesPath, 'data', 'assets'), path.join(dbBaseDir, 'data', 'assets'));
    copyMissingDirFiles(path.join(process.resourcesPath, 'data', 'photos'), path.join(dbBaseDir, 'data', 'photos'));
  }
  await db.initDatabase(dbBaseDir);
  db.backupNow();
  infinityFree.startAutoAttendancePull(db, app.getPath('userData'));

  protocol.registerFileProtocol('smp-media', (request, callback) => {
    try {
      const url = new URL(request.url);
      const pathname = decodeURIComponent(url.pathname || '');
      if (pathname.startsWith('/asset/')) {
        const name = path.basename(pathname.slice('/asset/'.length));
        const candidates = [
          path.join(dbBaseDir, 'data', 'assets', name),
          app.isPackaged ? path.join(process.resourcesPath, 'data', 'assets', name) : null,
          path.join(__dirname, '..', 'data', 'assets', name),
        ].filter(Boolean);
        for (const p of candidates) {
          if (fs.existsSync(p)) {
            callback({ path: p });
            return;
          }
        }
        callback({ error: -6 });
        return;
      }
      if (pathname.startsWith('/photo/')) {
        const admNo = path.basename(pathname.slice('/photo/'.length));
        const row = db.queryOne('SELECT photo_path FROM students WHERE admission_no = ?', [Number(admNo)]);
        const candidates = [
          row?.photo_path,
          path.join(dbBaseDir, 'data', 'photos', `student${admNo}.jpg`),
          path.join(dbBaseDir, 'data', 'photos', `${admNo}.jpg`),
          path.join(dbBaseDir, 'data', 'photos', `${admNo}.png`),
          path.join(dbBaseDir, 'data', 'photos', `${admNo}.webp`),
          app.isPackaged ? path.join(process.resourcesPath, 'data', 'photos', `student${admNo}.jpg`) : null,
          path.join(__dirname, '..', 'data', 'photos', `student${admNo}.jpg`),
        ].filter(Boolean);
        for (const p of candidates) {
          if (fs.existsSync(p)) {
            callback({ path: p });
            return;
          }
        }
        callback({ error: -6 });
        return;
      }
    } catch {}
    callback({ error: -6 });
  });

  session.defaultSession.webRequest.onBeforeRequest(
    { urls: ['file:///*/api/asset/*', 'file:///*/api/photo/*', 'file://*/api/asset/*', 'file://*/api/photo/*'] },
    (details, callback) => {
      const idx = details.url.indexOf('/api/');
      if (idx !== -1) {
        const sub = details.url.slice(idx + '/api/'.length).split('?')[0];
        callback({ redirectURL: `smp-media://local/${sub}` });
        return;
      }
      callback({});
    }
  );

  // Register custom protocol to safely serve local student photos
  protocol.registerFileProtocol('local-photo', (request, callback) => {
    const filePath = decodeURIComponent(request.url.replace('local-photo://', ''));
    callback({ path: filePath });
  });

  registerIpcHandlers();
  try {
    session.fromPartition('persist:whatsapp').setUserAgent(
      'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36'
    );
  } catch {}
  createWindow();
  setupAutoUpdater();

  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) createWindow();
  });
  } catch (err) {
    try {
      dialog.showErrorBox('School Management Pro — Startup Failed', String(err?.stack || err));
    } catch {}
    app.quit();
  }
});

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') app.quit();
});

let updateState = {
  status: 'idle',
  version: '1.0.0',
  latestVersion: '',
  progress: 0,
  transferredBytes: 0,
  totalBytes: 0,
  remainingBytes: 0,
  bytesPerSecond: 0,
  autoUpdateEnabled: true,
  message: '',
};

function getUpdaterConfigPath() {
  return path.join(app.getPath('userData'), 'updater-config.json');
}

function loadAutoUpdateEnabled() {
  try {
    const p = getUpdaterConfigPath();
    if (fs.existsSync(p)) {
      const parsed = JSON.parse(fs.readFileSync(p, 'utf8'));
      if (typeof parsed?.autoUpdateEnabled === 'boolean') return parsed.autoUpdateEnabled;
    }
  } catch {}
  return true;
}

function saveAutoUpdateEnabled(enabled) {
  try {
    fs.writeFileSync(getUpdaterConfigPath(), JSON.stringify({ autoUpdateEnabled: !!enabled }, null, 2));
  } catch {}
}

function formatBytesMB(bytes) {
  const mb = (Number(bytes) || 0) / (1024 * 1024);
  return `${mb.toFixed(1)} MB`;
}

function broadcastUpdateState() {
  try {
    for (const win of BrowserWindow.getAllWindows()) {
      if (win && !win.isDestroyed()) {
        win.webContents.send('system:updateState', updateState);
      }
    }
  } catch {}
}

function triggerAutoUpdateCheck(_force = false) {
  if (!app.isPackaged || !autoUpdater || process.argv.includes('--screenshot')) return;
  if (updateState.status === 'checking' || updateState.status === 'downloading' || updateState.status === 'downloaded') return;
  // Mandatory updates: whenever online and a new release exists, download automatically
  autoUpdater.autoDownload = true;
  autoUpdater.checkForUpdates().catch(() => {});
}

function setupAutoUpdater() {
  updateState.version = app.getVersion();
  updateState.autoUpdateEnabled = true;
  if (!app.isPackaged || !autoUpdater || process.argv.includes('--screenshot')) return;
  autoUpdater.autoDownload = true;
  autoUpdater.autoInstallOnAppQuit = true;
  autoUpdater.on('checking-for-update', () => {
    updateState = { ...updateState, status: 'checking', message: 'Checking GitHub Releases...' };
    broadcastUpdateState();
  });
  autoUpdater.on('update-available', (info) => {
    updateState = {
      ...updateState,
      status: 'available',
      latestVersion: info?.version || '',
      progress: 0,
      transferredBytes: 0,
      totalBytes: 0,
      remainingBytes: 0,
      message: `Update v${info?.version || ''} found. Starting download...`,
    };
    broadcastUpdateState();
  });
  autoUpdater.on('update-not-available', (info) => {
    updateState = {
      ...updateState,
      status: 'not-available',
      latestVersion: info?.version || app.getVersion(),
      message: `You are on the latest version (v${app.getVersion()}).`,
    };
    broadcastUpdateState();
  });
  autoUpdater.on('download-progress', (p) => {
    const pct = Math.min(100, Math.max(0, Math.round(p?.percent || 0)));
    const transferred = Number(p?.transferred) || 0;
    const total = Number(p?.total) || 0;
    const remaining = Math.max(0, total - transferred);
    const speed = Number(p?.bytesPerSecond) || 0;
    updateState = {
      ...updateState,
      status: 'downloading',
      progress: pct,
      transferredBytes: transferred,
      totalBytes: total,
      remainingBytes: remaining,
      bytesPerSecond: speed,
      message: `Downloading v${updateState.latestVersion || 'update'}: ${pct}% (${formatBytesMB(transferred)} done, ${formatBytesMB(remaining)} left)`,
    };
    broadcastUpdateState();
  });
  autoUpdater.on('error', (err) => {
    console.warn('[AutoUpdater] Check skipped/failed:', err?.message || err);
    updateState = {
      ...updateState,
      status: 'error',
      message: err?.message || 'Waiting for internet connection to check GitHub Releases.',
    };
    broadcastUpdateState();
  });
  autoUpdater.on('update-downloaded', (info) => {
    updateState = {
      ...updateState,
      status: 'downloaded',
      latestVersion: info?.version || '',
      progress: 100,
      remainingBytes: 0,
      message: `Update v${info?.version || ''} downloaded & ready to install.`,
    };
    broadcastUpdateState();
    const win = mainWindow && !mainWindow.isDestroyed() ? mainWindow : undefined;
    dialog.showMessageBox(win, {
      type: 'info',
      title: 'Required Update Ready',
      message: `School Management Pro v${info?.version || 'new'} is ready to install.`,
      detail: 'Please restart the application now to install this required update and continue working.',
      buttons: ['Restart & Install Now'],
      defaultId: 0,
      noLink: true,
    }).then(() => {
      autoUpdater.quitAndInstall();
    }).catch(() => {});
  });
  setTimeout(() => {
    triggerAutoUpdateCheck(false);
  }, 3000);
  setInterval(() => {
    if (updateState.autoUpdateEnabled && (updateState.status === 'idle' || updateState.status === 'error')) {
      triggerAutoUpdateCheck(false);
    }
  }, 5 * 60 * 1000);
}

function getActiveGoogleEmail() {
  try {
    const st = googleOAuthDrive.loadState(app.getPath('userData'), safeStorage);
    return String(st?.user?.email || '').trim().toLowerCase();
  } catch {
    return '';
  }
}

function getGDriveConfigPath() {
  return path.join(app.getPath('userData'), 'google-drive-backup.json');
}

function getGDriveConfig() {
  const defaults = {
    enabled: false,
    driveFolderPath: '',
    branchName: 'Main Branch',
    autoBackupOnClose: true,
    keepDays: 30,
    lastBackupAt: '',
    lastBackupFile: '',
    lastBackupSize: 0,
    lastStatus: '',
    lastError: '',
  };
  try {
    const p = getGDriveConfigPath();
    if (fs.existsSync(p)) {
      const raw = JSON.parse(fs.readFileSync(p, 'utf8'));
      const email = getActiveGoogleEmail();
      if (raw && typeof raw === 'object' && raw.accounts && typeof raw.accounts === 'object') {
        if (email) {
          return raw.accounts[email] ? { ...defaults, ...raw.accounts[email] } : { ...defaults };
        }
        return { ...defaults, ...(raw.defaultConfig || {}) };
      }
      // Legacy single-account format: bind to current/first email or defaultConfig
      return { ...defaults, ...raw };
    }
  } catch {}
  return defaults;
}

function saveGDriveConfig(cfg) {
  try {
    const p = getGDriveConfigPath();
    fs.mkdirSync(path.dirname(p), { recursive: true });
    const email = getActiveGoogleEmail();
    let raw = {};
    if (fs.existsSync(p)) {
      try {
        raw = JSON.parse(fs.readFileSync(p, 'utf8')) || {};
      } catch {}
    }
    const existingAccounts = raw.accounts && typeof raw.accounts === 'object' ? { ...raw.accounts } : {};
    const existingDefault = raw.defaultConfig && typeof raw.defaultConfig === 'object'
      ? raw.defaultConfig
      : (!raw.accounts && raw.driveFolderPath ? { ...raw } : {});
    const cleanCfg = { ...cfg };
    delete cleanCfg.accounts;
    delete cleanCfg.defaultConfig;

    if (email) {
      existingAccounts[email] = cleanCfg;
    }
    const nextStore = {
      defaultConfig: email ? existingDefault : cleanCfg,
      accounts: existingAccounts,
    };
    fs.writeFileSync(p, JSON.stringify(nextStore, null, 2));
  } catch {}
}

function detectGoogleDrivePaths() {
  const found = [];
  const home = app.getPath('home');
  const candidates = [
    path.join(home, 'Google Drive'),
    path.join(home, 'My Drive'),
    'G:\\My Drive',
    'H:\\My Drive',
    'I:\\My Drive',
    'J:\\My Drive',
    'K:\\My Drive',
    'D:\\Google Drive',
    'E:\\Google Drive',
    'F:\\Google Drive',
  ];
  // Also scan mounted drive letters D:..Z: for "My Drive"
  if (process.platform === 'win32') {
    for (let code = 68; code <= 90; code++) {
      const letter = String.fromCharCode(code);
      const p = `${letter}:\\My Drive`;
      if (!candidates.includes(p)) candidates.push(p);
    }
  }
  for (const c of candidates) {
    try {
      if (fs.existsSync(c) && fs.statSync(c).isDirectory() && !found.includes(c)) {
        found.push(c);
      }
    } catch {}
  }
  return found;
}

function slugBranch(name) {
  return String(name || 'main-branch')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '') || 'main-branch';
}

function runGoogleDriveBackup() {
  const cfg = getGDriveConfig();
  if (!cfg.driveFolderPath) {
    return { ok: false, error: 'Please select a Google Drive folder first.', config: cfg };
  }
  try {
    fs.mkdirSync(cfg.driveFolderPath, { recursive: true });
    const snap = db.backupNow();
    if (!snap.dbPath || !fs.existsSync(snap.dbPath)) {
      throw new Error('Source database (school.db) not found.');
    }
    const slug = slugBranch(cfg.branchName);
    const today = new Date().toISOString().slice(0, 10);
    const latestFile = path.join(cfg.driveFolderPath, `school_${slug}_latest.db`);
    const dailyFile = path.join(cfg.driveFolderPath, `school_${slug}_${today}.db`);
    const manifestFile = path.join(cfg.driveFolderPath, `school_${slug}_manifest.json`);

    // Atomic copy via temp file so Google Drive never syncs a half-written DB
    const copyAtomic = (src, dest) => {
      const tmp = `${dest}.tmp`;
      fs.copyFileSync(src, tmp);
      fs.renameSync(tmp, dest);
    };
    copyAtomic(snap.dbPath, latestFile);
    copyAtomic(snap.dbPath, dailyFile);

    // Copy missing/updated photos & assets into subfolders
    copyMissingDirFiles(path.join(dbBaseDir, 'data', 'photos'), path.join(cfg.driveFolderPath, `photos_${slug}`));
    copyMissingDirFiles(path.join(dbBaseDir, 'data', 'assets'), path.join(cfg.driveFolderPath, `assets_${slug}`));

    const stat = fs.statSync(dailyFile);
    const nowIso = new Date().toISOString();
    fs.writeFileSync(manifestFile, JSON.stringify({
      app: 'School Management Pro',
      version: app.getVersion(),
      branchName: cfg.branchName || 'Main Branch',
      backupDate: today,
      backupAt: nowIso,
      latestFile: path.basename(latestFile),
      dailyFile: path.basename(dailyFile),
      sizeBytes: stat.size,
    }, null, 2));

    // Prune old daily snapshots beyond keepDays
    const keepDays = Math.max(1, Number(cfg.keepDays) || 30);
    const cutoff = Date.now() - keepDays * 24 * 60 * 60 * 1000;
    const prefix = `school_${slug}_`;
    for (const f of fs.readdirSync(cfg.driveFolderPath)) {
      if (!f.startsWith(prefix) || !f.endsWith('.db') || f === `school_${slug}_latest.db`) continue;
      const m = f.match(/(\d{4}-\d{2}-\d{2})\.db$/);
      if (!m) continue;
      const dt = new Date(`${m[1]}T00:00:00`).getTime();
      if (!Number.isNaN(dt) && dt < cutoff) {
        try { fs.unlinkSync(path.join(cfg.driveFolderPath, f)); } catch {}
      }
    }

    const updated = {
      ...cfg,
      enabled: true,
      lastBackupAt: nowIso,
      lastBackupFile: dailyFile,
      lastBackupSize: stat.size,
      lastStatus: 'ok',
      lastError: '',
    };
    saveGDriveConfig(updated);
    return { ok: true, filePath: dailyFile, latestPath: latestFile, sizeBytes: stat.size, config: updated };
  } catch (err) {
    const msg = String(err?.message || err);
    const updated = { ...cfg, lastStatus: 'error', lastError: msg };
    saveGDriveConfig(updated);
    return { ok: false, error: msg, config: updated };
  }
}

function registerIpcHandlers() {
  // --- DASHBOARD & SETTINGS ---
  ipcMain.handle('system:getDataFolder', () => {
    const dataLocFile = path.join(app.getPath('userData'), 'data-location.json');
    let isCustom = false;
    try {
      isCustom = fs.existsSync(dataLocFile) && Boolean(JSON.parse(fs.readFileSync(dataLocFile, 'utf8'))?.dataRoot);
    } catch {}
    return {
      dataRoot: dbBaseDir,
      dbPath: db.getDbPath(),
      dailyDir: db.getDailyDir(),
      isCustom,
    };
  });

  ipcMain.handle('system:chooseDataFolder', async (event) => {
    const win = BrowserWindow.fromWebContents(event.sender) || mainWindow;
    const res = await dialog.showOpenDialog(win, {
      title: 'Select School Data & Daily Backup Folder',
      defaultPath: dbBaseDir,
      properties: ['openDirectory', 'createDirectory'],
    });
    if (res.canceled || !res.filePaths?.[0]) return { canceled: true };
    const chosenRoot = res.filePaths[0];
    db.saveDatabase(true);
    const oldDataDir = path.join(dbBaseDir, 'data');
    const newDataDir = path.join(chosenRoot, 'data');
    fs.mkdirSync(newDataDir, { recursive: true });
    const targetDb = path.join(newDataDir, 'school.db');
    const currentDb = db.getDbPath();
    if (!fs.existsSync(targetDb) && currentDb && fs.existsSync(currentDb)) {
      fs.copyFileSync(currentDb, targetDb);
    }
    copyMissingDirFiles(path.join(oldDataDir, 'assets'), path.join(newDataDir, 'assets'));
    copyMissingDirFiles(path.join(oldDataDir, 'photos'), path.join(newDataDir, 'photos'));
    copyMissingDirFiles(path.join(oldDataDir, 'Daily_Backups'), path.join(newDataDir, 'Daily_Backups'));

    const dataLocFile = path.join(app.getPath('userData'), 'data-location.json');
    fs.mkdirSync(path.dirname(dataLocFile), { recursive: true });
    let prevLoc = {};
    try {
      if (fs.existsSync(dataLocFile)) prevLoc = JSON.parse(fs.readFileSync(dataLocFile, 'utf8')) || {};
    } catch {}
    const perAccount = prevLoc.perAccount && typeof prevLoc.perAccount === 'object' ? { ...prevLoc.perAccount } : {};
    const activeEmail = getActiveGoogleEmail();
    if (activeEmail) perAccount[activeEmail] = chosenRoot;
    fs.writeFileSync(dataLocFile, JSON.stringify({ dataRoot: chosenRoot, perAccount }, null, 2));
    dbBaseDir = chosenRoot;
    await db.initDatabase(dbBaseDir);
    const snap = db.backupNow();
    return { canceled: false, dataRoot: chosenRoot, isCustom: true, ...snap };
  });

  ipcMain.handle('system:backupNow', () => {
    return db.backupNow();
  });

  ipcMain.handle('system:getBackupHealth', () => {
    return {
      local: db.getBackupHealth(),
      gdrive: getGDriveConfig(),
    };
  });

  ipcMain.handle('system:runSafeRestoreTest', async (_event, payload = {}) => {
    const result = await db.runSafeRestoreTest(payload || {});
    return {
      ok: result.status === 'pass',
      result,
      health: db.getBackupHealth(),
    };
  });

  ipcMain.handle('system:backupToWhatsApp', async () => {
    const snap = db.backupNow();
    if (snap.dailyPath && fs.existsSync(snap.dailyPath)) {
      shell.showItemInFolder(snap.dailyPath);
    }
    return {
      ok: true,
      filePath: snap.dailyPath,
      waWebUrl: 'https://web.whatsapp.com',
    };
  });

  ipcMain.handle('system:backupToGmail', async () => {
    const snap = db.backupNow();
    if (snap.dbPath && fs.existsSync(snap.dbPath)) {
      shell.showItemInFolder(snap.dbPath);
    }
    const today = new Date().toISOString().slice(0, 10);
    const su = encodeURIComponent(`School Management Pro — Database Backup (${today})`);
    const body = encodeURIComponent(`Assalam-o-Alaikum,\n\nAttached is the School Management Pro major database backup (school.db) saved on ${today}.\n\nFile location: ${snap.dbPath}`);
    await shell.openExternal(`https://mail.google.com/mail/?view=cm&fs=1&su=${su}&body=${body}`);
    return { ok: true, filePath: snap.dbPath };
  });

  ipcMain.handle('system:getGoogleDriveBackup', () => {
    const config = getGDriveConfig();
    const detectedDrives = detectGoogleDrivePaths();
    return { config, detectedDrives };
  });

  ipcMain.handle('system:saveGoogleDriveBackupConfig', (_event, partial = {}) => {
    const cur = getGDriveConfig();
    const next = {
      ...cur,
      ...(typeof partial.enabled === 'boolean' ? { enabled: partial.enabled } : {}),
      ...(typeof partial.autoBackupOnClose === 'boolean' ? { autoBackupOnClose: partial.autoBackupOnClose } : {}),
      ...(typeof partial.branchName === 'string' ? { branchName: partial.branchName.trim() || 'Main Branch' } : {}),
      ...(typeof partial.driveFolderPath === 'string' ? { driveFolderPath: partial.driveFolderPath.trim() } : {}),
      ...(typeof partial.keepDays === 'number' && partial.keepDays >= 1 ? { keepDays: Math.min(365, Math.round(partial.keepDays)) } : {}),
    };
    saveGDriveConfig(next);
    return { ok: true, config: next, detectedDrives: detectGoogleDrivePaths() };
  });

  ipcMain.handle('system:chooseGoogleDriveFolder', async (event) => {
    const win = BrowserWindow.fromWebContents(event.sender) || mainWindow;
    const detected = detectGoogleDrivePaths();
    const cur = getGDriveConfig();
    const defaultPath = cur.driveFolderPath || detected[0] || dbBaseDir;
    const res = await dialog.showOpenDialog(win, {
      title: 'Select Google Drive Backup Folder',
      defaultPath,
      properties: ['openDirectory', 'createDirectory'],
    });
    if (res.canceled || !res.filePaths?.[0]) return { canceled: true };
    const chosen = res.filePaths[0];
    const next = { ...cur, driveFolderPath: chosen, enabled: true };
    saveGDriveConfig(next);
    return { canceled: false, config: next, detectedDrives: detectGoogleDrivePaths() };
  });

  ipcMain.handle('system:backupToGoogleDrive', () => {
    return runGoogleDriveBackup();
  });

  ipcMain.handle('system:openGoogleDriveFolder', async () => {
    const cfg = getGDriveConfig();
    if (cfg.driveFolderPath && fs.existsSync(cfg.driveFolderPath)) {
      await shell.openPath(cfg.driveFolderPath);
      return { ok: true, opened: 'folder' };
    }
    await shell.openExternal('https://drive.google.com/drive/my-drive');
    return { ok: true, opened: 'web' };
  });

  ipcMain.handle('system:restoreFromGoogleDrive', async (event) => {
    const win = BrowserWindow.fromWebContents(event.sender) || mainWindow;
    const cfg = getGDriveConfig();
    const defaultPath = cfg.driveFolderPath && fs.existsSync(cfg.driveFolderPath)
      ? cfg.driveFolderPath
      : (detectGoogleDrivePaths()[0] || dbBaseDir);
    const res = await dialog.showOpenDialog(win, {
      title: 'Restore Backup from Google Drive (.db)',
      defaultPath,
      filters: [{ name: 'SQLite Database Backup', extensions: ['db'] }],
      properties: ['openFile'],
    });
    if (res.canceled || !res.filePaths?.[0]) return { canceled: true };
    const buf = fs.readFileSync(res.filePaths[0]);
    const out = await db.restoreFromBuffer(buf);
    return { canceled: false, restoredFrom: res.filePaths[0], ...out };
  });

  ipcMain.handle('localAuth:status', () => {
    const userDataDir = app.getPath('userData');
    const dbPath = db.getDbPath?.() || '';
    const dataDir = dbPath ? path.dirname(dbPath) : path.join(dbBaseDir, 'data');
    const hasUsers = localAuthUsb.hasAnyLocalUsers(db);
    let schoolName = 'School Management Pro';
    let studentCount = 0;
    try {
      const s = db.queryOne('SELECT school_name FROM school_settings WHERE id = 1');
      if (s?.school_name) schoolName = s.school_name;
      studentCount = Number(db.queryOne('SELECT COUNT(*) AS c FROM students')?.c || 0);
    } catch {}
    const syncState = localAuthUsb.refreshLocalRevision(dbPath, dataDir);
    const profCfg = localAuthUsb.loadProfilesConfig(userDataDir);
    const hasSavedRecovery = Boolean(profCfg.schools?.[syncState.schoolId]?.recoveryEnc);
    return {
      hasUsers,
      hasSchoolData: studentCount > 0 || hasUsers,
      schoolName,
      dataRoot: dbBaseDir,
      dbPath,
      syncState,
      hasSavedRecovery,
      computerId: localAuthUsb.getComputerId(userDataDir),
    };
  });

  ipcMain.handle('localAuth:createNewSchool', async (_event, payload = {}) => {
    const userDataDir = app.getPath('userData');
    const { schoolName, adminUsername, adminDisplayName, adminPassword, recoveryPassword, usbDriveRoot, usbFolderPath } = payload || {};
    if (!schoolName || !adminUsername || !adminPassword || !recoveryPassword) {
      throw new Error('School name, admin username, admin password, and recovery password are required.');
    }
    const schoolId = `school-${Date.now()}`;
    const profileRoot = path.join(userDataDir, 'Profiles', schoolId);
    fs.mkdirSync(path.join(profileRoot, 'data'), { recursive: true });
    try { db.saveDatabase(true); } catch {}
    dbBaseDir = profileRoot;
    await db.initDatabase(dbBaseDir);
    try { db.runSql('UPDATE school_settings SET school_name = ? WHERE id = 1', [String(schoolName).trim()]); } catch {}
    localAuthUsb.createLocalUser(db, {
      username: adminUsername,
      displayName: adminDisplayName || 'Administrator',
      role: 'admin',
      permissions: ['*'],
      password: adminPassword,
    });
    const dataDir = path.dirname(db.getDbPath());
    localAuthUsb.saveSyncState(dataDir, {
      ...localAuthUsb.loadSyncState(dataDir),
      schoolId,
      schoolName: String(schoolName).trim(),
    });
    const dataLocFile = path.join(userDataDir, 'data-location.json');
    fs.writeFileSync(dataLocFile, JSON.stringify({ dataRoot: profileRoot }, null, 2));

    let usbResult = null;
    if (usbDriveRoot && usbFolderPath) {
      usbResult = localAuthUsb.registerUsbDevice({
        db,
        userDataDir,
        safeStorage,
        driveRoot: usbDriveRoot,
        folderPath: usbFolderPath,
        recoveryPassword,
        rememberRecovery: true,
        isReplacement: false,
        operator: adminUsername,
      });
    }
    return { ok: true, schoolId, dataRoot: profileRoot, usbResult };
  });

  ipcMain.handle('localAuth:restoreExistingSchool', async (_event, payload = {}) => {
    const userDataDir = app.getPath('userData');
    const { backupFilePath, recoveryPassword } = payload || {};
    const res = await localAuthUsb.performUsbRestore({
      db,
      userDataDir,
      backupFilePath,
      recoveryPassword,
      operator: 'RestoreWizard',
    });
    return res;
  });

  ipcMain.handle('localAuth:login', (_event, payload = {}) => {
    const userDataDir = app.getPath('userData');
    const dbPath = db.getDbPath?.() || '';
    const dataDir = dbPath ? path.dirname(dbPath) : path.join(dbBaseDir, 'data');
    const syncState = localAuthUsb.loadSyncState(dataDir);
    return localAuthUsb.authenticateLocalUser(db, {
      username: payload?.username || '',
      password: payload?.password || '',
      schoolId: syncState.schoolId,
      computerId: localAuthUsb.getComputerId(userDataDir),
      usbId: syncState.usbRegistrationId,
    });
  });

  ipcMain.handle('localAuth:emergencyLogin', (_event, payload = {}) => {
    const userDataDir = app.getPath('userData');
    const dbPath = db.getDbPath?.() || '';
    const dataDir = dbPath ? path.dirname(dbPath) : path.join(dbBaseDir, 'data');
    const syncState = localAuthUsb.loadSyncState(dataDir);
    const authRes = localAuthUsb.authenticateLocalUser(db, {
      username: payload?.username || '',
      password: payload?.password || '',
      schoolId: syncState.schoolId,
      computerId: localAuthUsb.getComputerId(userDataDir),
      usbId: 'EMERGENCY_ACCESS',
    });
    if (!authRes.ok) return authRes;
    if (authRes.user.role !== 'admin') {
      return { ok: false, error: 'Emergency access is restricted to Administrator accounts only.' };
    }
    const profCfg = localAuthUsb.loadProfilesConfig(userDataDir);
    const recHash = profCfg.schools?.[syncState.schoolId]?.recoveryHash;
    if (recHash && !localAuthUsb.verifyPassword(payload?.recoveryPassword || '', recHash)) {
      return { ok: false, error: 'Incorrect backup recovery password.' };
    }
    localAuthUsb.logAuthAudit(db, {
      eventType: 'emergency_access',
      username: authRes.user.username,
      schoolId: syncState.schoolId,
      computerId: localAuthUsb.getComputerId(userDataDir),
      usbId: 'EMERGENCY_ACCESS',
      status: 'ok',
      details: 'Administrator emergency access granted without USB',
    });
    return { ...authRes, emergency: true };
  });

  ipcMain.handle('localAuth:bootstrapAdmin', (_event, payload = {}) => {
    if (localAuthUsb.hasAnyLocalUsers(db)) {
      throw new Error('Administrator account already exists.');
    }
    const user = localAuthUsb.createLocalUser(db, {
      username: payload?.username || 'admin',
      displayName: payload?.displayName || 'Administrator',
      role: 'admin',
      permissions: ['*'],
      password: payload?.password || '',
    });
    return { ok: true, user };
  });

  ipcMain.handle('localAuth:listUsers', () => localAuthUsb.listLocalUsers(db));
  ipcMain.handle('localAuth:createUser', (_event, payload) => localAuthUsb.createLocalUser(db, payload || {}));
  ipcMain.handle('localAuth:updateUser', (_event, payload) => localAuthUsb.updateLocalUser(db, payload || {}));
  ipcMain.handle('localAuth:getAuditLogs', () => {
    localAuthUsb.ensureLocalAuthTables(db);
    return db.queryAll('SELECT * FROM auth_audit_logs ORDER BY id DESC LIMIT 100');
  });

  ipcMain.handle('usbSync:detect', async () => {
    const userDataDir = app.getPath('userData');
    const dbPath = db.getDbPath?.() || '';
    const dataDir = dbPath ? path.dirname(dbPath) : path.join(dbBaseDir, 'data');
    localAuthUsb.refreshLocalRevision(dbPath, dataDir);
    return localAuthUsb.detectAndVerifyRegisteredUsb(userDataDir, dataDir);
  });

  ipcMain.handle('usbSync:chooseFolder', async (event) => {
    const win = BrowserWindow.fromWebContents(event.sender) || mainWindow;
    const drives = await localAuthUsb.detectRemovableDrives();
    const defaultPath = drives[0]?.rootPath || dbBaseDir;
    const res = await dialog.showOpenDialog(win, {
      title: 'Select USB Backup Folder',
      defaultPath,
      properties: ['openDirectory', 'createDirectory'],
    });
    if (res.canceled || !res.filePaths?.[0]) return { canceled: true };
    const folderPath = res.filePaths[0];
    const driveRoot = path.parse(folderPath).root;
    return { canceled: false, folderPath, driveRoot };
  });

  ipcMain.handle('usbSync:chooseBackupFile', async (event) => {
    const win = BrowserWindow.fromWebContents(event.sender) || mainWindow;
    const drives = await localAuthUsb.detectRemovableDrives();
    const defaultPath = drives[0]?.rootPath || dbBaseDir;
    const res = await dialog.showOpenDialog(win, {
      title: 'Select Encrypted School Backup File (.backup.enc)',
      defaultPath,
      filters: [{ name: 'Encrypted School Backup', extensions: ['enc'] }],
      properties: ['openFile'],
    });
    if (res.canceled || !res.filePaths?.[0]) return { canceled: true };
    return { canceled: false, filePath: res.filePaths[0] };
  });

  ipcMain.handle('usbSync:adoptUsb', (_event, payload = {}) => {
    const userDataDir = app.getPath('userData');
    return localAuthUsb.adoptExistingUsb({
      db,
      userDataDir,
      safeStorage,
      driveRoot: payload?.driveRoot || path.parse(payload?.folderPath || '').root,
      folderPath: payload?.folderPath || '',
      recoveryPassword: payload?.recoveryPassword || '',
      rememberRecovery: payload?.rememberRecovery !== false,
      operator: payload?.operator || 'Admin',
    });
  });

  ipcMain.handle('usbSync:registerUsb', (_event, payload = {}) => {
    const userDataDir = app.getPath('userData');
    return localAuthUsb.registerUsbDevice({
      db,
      userDataDir,
      safeStorage,
      driveRoot: payload?.driveRoot || path.parse(payload?.folderPath || '').root,
      folderPath: payload?.folderPath || '',
      recoveryPassword: payload?.recoveryPassword || '',
      rememberRecovery: payload?.rememberRecovery !== false,
      isReplacement: Boolean(payload?.isReplacement),
      operator: payload?.operator || 'Admin',
    });
  });

  ipcMain.handle('usbSync:backupNow', (_event, payload = {}) => {
    const userDataDir = app.getPath('userData');
    const dbPath = db.getDbPath?.() || '';
    const dataDir = dbPath ? path.dirname(dbPath) : path.join(dbBaseDir, 'data');
    const syncState = localAuthUsb.loadSyncState(dataDir);
    const profCfg = localAuthUsb.loadProfilesConfig(userDataDir);
    const recPass = payload?.recoveryPassword || localAuthUsb.unprotectLocalSecret(profCfg.schools?.[syncState.schoolId]?.recoveryEnc || '', safeStorage);
    return localAuthUsb.performUsbBackupAsync({
      db,
      userDataDir,
      usbFolderPath: payload?.folderPath || '',
      recoveryPassword: recPass,
      backupType: payload?.backupType || 'manual',
      operator: payload?.operator || 'Admin',
      onProgress: (p) => {
        if (mainWindow && !mainWindow.isDestroyed()) {
          mainWindow.webContents.send('usbSync:progress', p);
        }
      },
    });
  });

  ipcMain.handle('usbSync:cancel', () => {
    return localAuthUsb.cancelUsbBackup();
  });

  ipcMain.handle('usbSync:syncNow', async (_event, payload = {}) => {
    const userDataDir = app.getPath('userData');
    const dbPath = db.getDbPath?.() || '';
    const dataDir = dbPath ? path.dirname(dbPath) : path.join(dbBaseDir, 'data');
    const syncState = localAuthUsb.refreshLocalRevision(dbPath, dataDir);
    const det = await localAuthUsb.detectAndVerifyRegisteredUsb(userDataDir, dataDir);
    if (det.status !== 'registered_usb_detected') {
      return { ok: false, status: det.status, message: det.message || 'Registered USB is not connected.' };
    }
    const profCfg = localAuthUsb.loadProfilesConfig(userDataDir);
    const recPass = payload?.recoveryPassword || localAuthUsb.unprotectLocalSecret(profCfg.schools?.[syncState.schoolId]?.recoveryEnc || '', safeStorage);
    const rel = localAuthUsb.compareRevisions(syncState, det.manifest);
    if (rel.relation === 'up_to_date') {
      return { ok: true, relation: 'up_to_date', message: 'Your database is already up to date.', syncState };
    }
    if (rel.relation === 'conflict' && !payload?.resolution) {
      return {
        ok: false,
        conflict: true,
        relation: 'conflict',
        localSync: syncState,
        remoteManifest: det.manifest,
        message: 'Database synchronization conflict detected. Both computers contain independent changes. Administrator review is required.',
      };
    }
    if (rel.relation === 'usb_newer' || payload?.resolution === 'use_usb') {
      const latestEnc = path.join(det.folderPath, localAuthUsb.LATEST_REL_PATH);
      const res = await localAuthUsb.performUsbRestore({
        db,
        userDataDir,
        backupFilePath: latestEnc,
        recoveryPassword: recPass,
        operator: payload?.operator || 'Admin',
      });
      return { ok: true, relation: 'usb_newer', restored: true, message: 'Synchronization Complete — Updated from USB.', ...res };
    }
    const res = await localAuthUsb.performUsbBackupAsync({
      db,
      userDataDir,
      usbFolderPath: det.folderPath,
      recoveryPassword: recPass,
      backupType: 'two_way_sync',
      operator: payload?.operator || 'Admin',
      onProgress: (p) => {
        if (mainWindow && !mainWindow.isDestroyed()) {
          mainWindow.webContents.send('usbSync:progress', p);
        }
      },
    });
    return { ok: true, relation: 'local_newer', exported: true, message: 'Synchronization Complete — Safe to Remove USB.', ...res };
  });

  ipcMain.handle('usbSync:restoreFile', async (_event, payload = {}) => {
    const userDataDir = app.getPath('userData');
    return localAuthUsb.performUsbRestore({
      db,
      userDataDir,
      backupFilePath: payload?.filePath || '',
      recoveryPassword: payload?.recoveryPassword || '',
      operator: payload?.operator || 'Admin',
    });
  });

  ipcMain.handle('usbSync:updateConfig', (_event, payload = {}) => {
    const dbPath = db.getDbPath?.() || '';
    const dataDir = dbPath ? path.dirname(dbPath) : path.join(dbBaseDir, 'data');
    const cur = localAuthUsb.loadSyncState(dataDir);
    const next = {
      ...cur,
      ...(typeof payload?.autoSyncIntervalMin === 'number' ? { autoSyncIntervalMin: Math.max(1, Number(payload.autoSyncIntervalMin)) } : {}),
    };
    localAuthUsb.saveSyncState(dataDir, next);
    return { ok: true, syncState: next };
  });

  ipcMain.handle('usbSync:openFolder', async (_event, folderPath = '') => {
    if (folderPath && fs.existsSync(folderPath)) {
      await shell.openPath(folderPath);
      return { ok: true };
    }
    return { ok: false };
  });

  ipcMain.handle('system:restoreBackup', async (event) => {
    const win = BrowserWindow.fromWebContents(event.sender) || mainWindow;
    const res = await dialog.showOpenDialog(win, {
      title: 'Select Database Backup File (.db) to Restore',
      defaultPath: db.getDailyDir() || dbBaseDir,
      filters: [{ name: 'SQLite Database Backup', extensions: ['db'] }],
      properties: ['openFile'],
    });
    if (res.canceled || !res.filePaths?.[0]) return { canceled: true };
    const buf = fs.readFileSync(res.filePaths[0]);
    const out = await db.restoreFromBuffer(buf);
    return { canceled: false, restoredFrom: res.filePaths[0], ...out };
  });

  ipcMain.handle('system:restoreBackupBuffer', async (_event, payload = {}) => {
    const b64 = String(payload.base64 || '').replace(/^data:[^;]+;base64,/, '');
    const buf = Buffer.from(b64, 'base64');
    return db.restoreFromBuffer(buf);
  });

  ipcMain.handle('system:getAppVersion', () => ({
    version: app.getVersion(),
    isPackaged: app.isPackaged,
    updateState,
  }));
  ipcMain.handle('system:checkForUpdates', async () => {
    const curVer = app.getVersion();
    if (!app.isPackaged || !autoUpdater) {
      try {
        const res = await fetch('https://api.github.com/repos/dotnewmail-commits/School-Management-Pro/releases/latest', {
          headers: { 'User-Agent': 'School-Management-Pro' },
        });
        if (res.ok) {
          const data = await res.json();
          const latest = String(data.tag_name || '').replace(/^v/i, '');
          const isNewer = latest && latest !== curVer;
          updateState = {
            ...updateState,
            version: curVer,
            latestVersion: latest || curVer,
            status: isNewer ? 'available' : 'not-available',
            message: isNewer
              ? `New release v${latest} is available on GitHub!`
              : `You are up to date (v${curVer}).`,
          };
          return updateState;
        }
      } catch {}
      updateState = { ...updateState, version: curVer, status: 'not-available', message: `Current version v${curVer} (dev mode).` };
      return updateState;
    }
    try {
      updateState = { ...updateState, status: 'checking', message: 'Checking GitHub Releases...' };
      await autoUpdater.checkForUpdates();
      return updateState;
    } catch (err) {
      updateState = { ...updateState, status: 'error', message: err?.message || 'Failed to check for updates.' };
      return updateState;
    }
  });
  ipcMain.handle('system:installUpdate', () => {
    if (app.isPackaged && autoUpdater && updateState.status === 'downloaded') {
      autoUpdater.quitAndInstall();
      return { ok: true };
    }
    return { ok: false };
  });
  ipcMain.handle('system:setAutoUpdate', (_e, enabled) => {
    const val = !!enabled;
    saveAutoUpdateEnabled(val);
    updateState = { ...updateState, autoUpdateEnabled: val };
    if (autoUpdater) autoUpdater.autoDownload = val;
    broadcastUpdateState();
    if (val) triggerAutoUpdateCheck(false);
    return updateState;
  });
  ipcMain.handle('system:notifyOnline', () => {
    triggerAutoUpdateCheck(false);
    infinityFree.pullTeacherAttendanceSafe(db, app.getPath('userData'));
    infinityFree.schedulePortalSync(db, app.getPath('userData'), 1500);
    return updateState;
  });
  ipcMain.handle('infinity:getConfig', () => infinityFree.loadConfig(app.getPath('userData')));
  ipcMain.handle('infinity:saveConfig', (_e, cfg) => infinityFree.saveConfig(app.getPath('userData'), cfg));
  ipcMain.handle('infinity:deploySync', (_e, cfg) => infinityFree.deployAndSyncPortal(db, app.getPath('userData'), cfg));
  ipcMain.handle('infinity:pullAttendance', (_e, cfg) => infinityFree.pullTeacherAttendance(db, app.getPath('userData'), cfg));

  ipcMain.handle('dashboard:stats', () => feeBillQueries.getDashboardStats(db));

  ipcMain.handle('settings:get', () => feeBillQueries.getSchoolSettingsFull(db));
  ipcMain.handle('settings:update', (_e, data) => {
    const appRoot = app.isPackaged ? app.getPath('userData') : path.join(__dirname, '..');
    return feeBillQueries.saveSchoolSettingsFull(db, data, appRoot);
  });

  // --- CLASSES ---
  ipcMain.handle('classes:list', () => db.queryAll("SELECT * FROM classes ORDER BY class_name, section"));
  ipcMain.handle('classes:add', (_e, data) => {
    return db.runSql(
      "INSERT OR IGNORE INTO classes (class_name, section, class_teacher, monthly_fee) VALUES (?, ?, ?, ?)",
      [data.class_name, data.section || 'A', data.class_teacher || '', Number(data.monthly_fee) || 0]
    );
  });
  ipcMain.handle('classes:delete', (_e, id) => db.runSql("DELETE FROM classes WHERE id = ?", [id]));

  // --- STUDENTS ---
  ipcMain.handle('students:list', (_e, filters = {}) => {
    let sql = "SELECT * FROM students WHERE 1=1";
    const params = [];
    if (filters.search) {
      sql += " AND (name LIKE ? OR father_name LIKE ? OR CAST(admission_no AS TEXT) LIKE ? OR mobile LIKE ? OR COALESCE(family_no,'') LIKE ? OR REPLACE(REPLACE(COALESCE(father_nic,''),'-',''),' ','') LIKE ?)";
      const q = `%${filters.search}%`;
      const nicQ = `%${String(filters.search).replace(/[\s-]/g, '')}%`;
      params.push(q, q, q, q, q, nicQ);
    }
    if (filters.class_name && filters.class_name !== 'All') {
      sql += " AND class_name = ?";
      params.push(filters.class_name);
    }
    if (filters.section && filters.section !== 'All') {
      sql += " AND section = ?";
      params.push(filters.section);
    }
    if (filters.status && filters.status !== 'All') {
      sql += " AND status = ?";
      params.push(filters.status);
    }
    sql += " ORDER BY CAST(admission_no AS INTEGER) ASC";
    return db.queryAll(sql, params);
  });

  ipcMain.handle('students:nextAdmNo', () => {
    const row = db.queryOne("SELECT COALESCE(MAX(admission_no), 0) + 1 as nextNo FROM students");
    return row ? row.nextNo : 1;
  });

  ipcMain.handle('students:meta', () => studentQueries.getStudentMeta(db));
  ipcMain.handle('students:findByField', (_e, payload) => studentQueries.findStudentByField(db, payload));
  ipcMain.handle('students:create', (_e, s) => studentQueries.createStudent(db, s));
  ipcMain.handle('students:update', (_e, s) => studentQueries.updateStudent(db, s));
  ipcMain.handle('students:savePhoto', (_e, payload) => {
    const baseDir = app.isPackaged ? app.getPath('userData') : path.join(__dirname, '..');
    return studentQueries.saveStudentPhoto(db, baseDir, payload);
  });

  ipcMain.handle('students:delete', (_e, id) => db.runSql("DELETE FROM students WHERE id = ?", [id]));
  ipcMain.handle('students:promote', (_e, payload) => {
    const res = studentQueries.promoteStudents(db, payload);
    infinityFree.schedulePortalSync(db, app.getPath('userData'));
    return res;
  });

  // --- FEES & TRANSACTIONS ---
  ipcMain.handle('fees:transactions', (_e, filters = {}) => {
    feeBillQueries.reconcileUnlinkedTransactions(db);
    return feeBillQueries.listFeeTransactions(db, filters);
  });

  ipcMain.handle('fees:bills', (_e, filters = {}) => {
    let sql = "SELECT * FROM fee_bills WHERE 1=1";
    const params = [];
    if (filters.search) {
      sql += " AND (student_name LIKE ? OR CAST(admission_no AS TEXT) LIKE ?)";
      const q = `%${filters.search}%`;
      params.push(q, q);
    }
    if (filters.month_name && filters.month_name !== 'All') {
      sql += " AND month_name = ?";
      params.push(filters.month_name);
    }
    if (filters.status && filters.status !== 'All') {
      sql += " AND status = ?";
      params.push(filters.status);
    }
    sql += " ORDER BY id DESC LIMIT 500";
    return db.queryAll(sql, params);
  });

  ipcMain.handle('fees:collect', (_e, tx) => {
    const res = feeBillQueries.collectFeePayment(db, tx);
    infinityFree.schedulePortalSync(db, app.getPath('userData'));
    return res;
  });

  ipcMain.handle('fees:deleteTransaction', (_e, id) => {
    const res = feeBillQueries.deleteFeeTransaction(db, id);
    infinityFree.schedulePortalSync(db, app.getPath('userData'));
    return res;
  });

  ipcMain.handle('fees:generateMonthlyBills', (_e, { month_name, default_fee }) => {
    const activeStudents = db.queryAll("SELECT * FROM students WHERE status = 'Active'");
    let created = 0;
    const today = new Date().toISOString().slice(0, 10);
    const due = new Date(Date.now() + 10 * 86400000).toISOString().slice(0, 10);
    db.runBatch(() => {
      for (const s of activeStudents) {
        const fee = Number(s.monthly_fee) > 0 ? Number(s.monthly_fee) : Number(default_fee || 2500);
        const exists = db.queryOne(
          "SELECT id FROM fee_bills WHERE admission_no = ? AND month_name = ? AND session = ?",
          [s.admission_no, month_name, s.session || '2026-2027']
        );
        if (!exists) {
          db.getDb().run(
            `INSERT INTO fee_bills (
              admission_no, student_name, father_name, class_name, section,
              month_name, session, tuition_fee, total_amount, paid_amount, balance,
              issue_date, due_date, status
            ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 0, ?, ?, ?, 'Unpaid')`,
            [
              s.admission_no, s.name, s.father_name, s.class_name, s.section,
              month_name, s.session || '2026-2027', fee, fee, fee, today, due
            ]
          );
          created++;
        }
      }
    });
    return { created };
  });

  // --- ATTENDANCE ---
  ipcMain.handle('attendance:getByClassDate', (_e, { class_name, section, att_date }) => {
    let sql = `
      SELECT s.admission_no, s.name, s.father_name, s.class_name, s.section,
             COALESCE(a.status, 'P') as status, COALESCE(a.remarks, '') as remarks
      FROM students s
      LEFT JOIN student_attendance a ON a.admission_no = s.admission_no AND a.att_date = ?
      WHERE s.status = 'Active'
    `;
    const params = [att_date];
    if (class_name && class_name !== 'All') {
      sql += " AND s.class_name = ?";
      params.push(class_name);
    }
    if (section && section !== 'All') {
      sql += " AND s.section = ?";
      params.push(section);
    }
    sql += " ORDER BY s.admission_no ASC";
    return db.queryAll(sql, params);
  });

  ipcMain.handle('attendance:saveBatch', (_e, { att_date, records }) => {
    return db.runBatch(() => {
      for (const r of records) {
        db.getDb().run(
          `INSERT INTO student_attendance (admission_no, student_name, class_name, section, att_date, status, remarks)
           VALUES (?, ?, ?, ?, ?, ?, ?)
           ON CONFLICT(admission_no, att_date) DO UPDATE SET status=excluded.status, remarks=excluded.remarks`,
          [r.admission_no, r.name, r.class_name, r.section, att_date, r.status, r.remarks || '']
        );
      }
      return { saved: records.length };
    });
  });

  // --- STAFF ---
  ipcMain.handle('staff:list', () => db.queryAll("SELECT * FROM staff ORDER BY id DESC"));
  ipcMain.handle('staff:create', (_e, st) => {
    return db.runSql(
      `INSERT INTO staff (code, name, father_name, designation, mobile, class_assigned, basic_salary, joining_date, status)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        Number(st.code) || Math.floor(1000 + Math.random() * 9000),
        st.name, st.father_name || '', st.designation || 'Teacher',
        st.mobile || '', st.class_assigned || '', Number(st.basic_salary) || 0,
        st.joining_date || new Date().toISOString().slice(0, 10), st.status || 'Active'
      ]
    );
  });
  ipcMain.handle('staff:delete', (_e, id) => db.runSql("DELETE FROM staff WHERE id = ?", [id]));

  // --- EXAMS & RESULTS ---
  ipcMain.handle('exams:list', (_e, filters = {}) => {
    let sql = "SELECT * FROM exam_results WHERE 1=1";
    const params = [];
    if (filters.class_name && filters.class_name !== 'All') {
      sql += " AND class_name = ?";
      params.push(filters.class_name);
    }
    if (filters.exam_name && filters.exam_name !== 'All') {
      sql += " AND exam_name = ?";
      params.push(filters.exam_name);
    }
    if (filters.admission_no) {
      sql += " AND admission_no = ?";
      params.push(Number(filters.admission_no));
    }
    sql += " ORDER BY id DESC LIMIT 500";
    return db.queryAll(sql, params);
  });

  ipcMain.handle('exams:add', (_e, r) => {
    const tot = Number(r.total_marks) || 100;
    const obt = Number(r.obtained_marks) || 0;
    const pct = tot > 0 ? Math.round((obt / tot) * 1000) / 10 : 0;
    const grade = pct >= 90 ? 'A+' : pct >= 80 ? 'A' : pct >= 70 ? 'B' : pct >= 60 ? 'C' : pct >= 50 ? 'D' : 'F';
    return db.runSql(
      `INSERT INTO exam_results (
        admission_no, student_name, father_name, class_name, section, session,
        exam_name, subject, total_marks, obtained_marks, percentage, grade, exam_date
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        Number(r.admission_no), r.student_name, r.father_name || '', r.class_name, r.section || 'A',
        r.session || '2026-2027', r.exam_name || 'Term Exam', r.subject, tot, obt, pct, grade,
        r.exam_date || new Date().toISOString().slice(0, 10)
      ]
    );
  });

  ipcMain.handle('exams:delete', (_e, id) => db.runSql("DELETE FROM exam_results WHERE id = ?", [id]));

  // --- TIMETABLE ---
  ipcMain.handle('timetable:list', () => db.queryAll("SELECT * FROM timetable ORDER BY day_of_week, period_no"));
  ipcMain.handle('timetable:add', (_e, t) => {
    return db.runSql(
      "INSERT INTO timetable (teacher_name, class_name, section, day_of_week, period_no, subject, time_slot) VALUES (?, ?, ?, ?, ?, ?, ?)",
      [t.teacher_name, t.class_name, t.section || 'A', t.day_of_week, Number(t.period_no), t.subject, t.time_slot || '']
    );
  });
  ipcMain.handle('timetable:delete', (_e, id) => db.runSql("DELETE FROM timetable WHERE id = ?", [id]));

  // --- CERTIFICATES ---
  ipcMain.handle('certificates:list', (_e, search = '') => {
    if (search) {
      const q = `%${search}%`;
      return db.queryAll(
        "SELECT * FROM certificates WHERE student_name LIKE ? OR CAST(admission_no AS TEXT) LIKE ? ORDER BY id DESC LIMIT 300",
        [q, q]
      );
    }
    return db.queryAll("SELECT * FROM certificates ORDER BY id DESC LIMIT 300");
  });

  ipcMain.handle('certificates:issue', (_e, c) => {
    return db.runSql(
      `INSERT INTO certificates (cert_no, admission_no, student_name, father_name, class_name, section, dob, reg_no, cert_type, issue_date, remarks, status)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'Issued')`,
      [
        c.cert_no || ('CERT-' + Date.now().toString().slice(-5)),
        Number(c.admission_no), c.student_name, c.father_name || '', c.class_name || '',
        c.section || 'A', c.dob || '', c.reg_no || '', c.cert_type || 'School Leaving Certificate',
        c.issue_date || new Date().toISOString().slice(0, 10), c.remarks || ''
      ]
    );
  });

  // --- LIBRARY ---
  ipcMain.handle('library:books', () => db.queryAll("SELECT * FROM library_books ORDER BY id DESC"));
  ipcMain.handle('library:addBook', (_e, b) => {
    const copies = Number(b.total_copies) || 1;
    return db.runSql(
      "INSERT INTO library_books (title, author, class_level, total_copies, available_copies, price, remarks) VALUES (?, ?, ?, ?, ?, ?, ?)",
      [b.title, b.author || '', b.class_level || '', copies, copies, Number(b.price) || 0, b.remarks || '']
    );
  });
  ipcMain.handle('library:issues', () => db.queryAll("SELECT * FROM book_issues ORDER BY id DESC"));
  ipcMain.handle('library:issueBook', (_e, data) => {
    return db.runBatch(() => {
      db.getDb().run(
        "INSERT INTO book_issues (book_id, book_title, admission_no, student_name, issue_date, due_date, status) VALUES (?, ?, ?, ?, ?, ?, 'Issued')",
        [data.book_id, data.book_title, Number(data.admission_no), data.student_name, data.issue_date || new Date().toISOString().slice(0, 10), data.due_date || '']
      );
      db.getDb().run("UPDATE library_books SET available_copies = MAX(0, available_copies - 1) WHERE id = ?", [data.book_id]);
    });
  });
  ipcMain.handle('library:returnBook', (_e, { issue_id, book_id }) => {
    return db.runBatch(() => {
      db.getDb().run("UPDATE book_issues SET status='Returned', return_date=? WHERE id=?", [new Date().toISOString().slice(0, 10), issue_id]);
      db.getDb().run("UPDATE library_books SET available_copies = available_copies + 1 WHERE id = ?", [book_id]);
    });
  });

  // --- VISITORS ---
  ipcMain.handle('visitors:list', () => db.queryAll("SELECT * FROM visitors ORDER BY id DESC LIMIT 200"));
  ipcMain.handle('visitors:add', (_e, v) => {
    return db.runSql(
      "INSERT INTO visitors (visitor_name, phone, nic, visit_to, purpose, visit_date, time_in) VALUES (?, ?, ?, ?, ?, ?, ?)",
      [v.visitor_name, v.phone || '', v.nic || '', v.visit_to || '', v.purpose || '', v.visit_date || new Date().toISOString().slice(0, 10), v.time_in || new Date().toTimeString().slice(0, 5)]
    );
  });
  ipcMain.handle('visitors:checkout', (_e, id) => {
    return db.runSql("UPDATE visitors SET time_out = ? WHERE id = ?", [new Date().toTimeString().slice(0, 5), id]);
  });

  // --- EXPENSES & CASH HEADS ---
  ipcMain.handle('expenses:heads', () => db.queryAll("SELECT * FROM cash_heads ORDER BY head_name"));
  ipcMain.handle('expenses:list', () => db.queryAll("SELECT * FROM expenses ORDER BY id DESC LIMIT 200"));
  ipcMain.handle('expenses:add', (_e, ex) => {
    return db.runSql(
      "INSERT INTO expenses (voucher_no, head_name, description, amount, expense_date, paid_to, payment_method) VALUES (?, ?, ?, ?, ?, ?, ?)",
      [ex.voucher_no || ('V-' + Date.now().toString().slice(-5)), ex.head_name, ex.description || '', Number(ex.amount) || 0, ex.expense_date || new Date().toISOString().slice(0, 10), ex.paid_to || '', ex.payment_method || 'Cash']
    );
  });

  // --- DBF RE-IMPORT ---
  ipcMain.handle('system:reimportDbf', async () => {
    const res = await dialog.showOpenDialog(mainWindow, {
      title: 'Select DBF Data Folder (e.g. d:\\688\\data\\2026-2027)',
      properties: ['openDirectory'],
    });
    if (res.canceled || !res.filePaths.length) return { canceled: true };
    const folder = res.filePaths[0];
    const scriptPath = path.join(__dirname, '..', 'scripts', 'import_dbf.py');
    return new Promise((resolve, reject) => {
      execFile('python', [scriptPath, folder], async (err, stdout, stderr) => {
        if (err) return reject(new Error(stderr || err.message));
        await db.initDatabase(path.join(__dirname, '..'));
        resolve({ canceled: false, output: stdout });
      });
    });
  });

  // --- PRINT CURRENT VIEW & PRINTER DISCOVERY ---
  ipcMain.handle('system:getPrinters', async (event) => {
    const win = BrowserWindow.fromWebContents(event.sender) || mainWindow;
    if (!win) return [];
    try {
      const printers = await win.webContents.getPrintersAsync();
      return (printers || []).map((p) => ({
        name: p.name,
        displayName: p.displayName || p.name,
        description: p.description || '',
        status: Number(p.status ?? 0),
        isDefault: Boolean(p.isDefault),
      }));
    } catch {
      return [];
    }
  });

  const pdfBufferCache = new Map();
  const MAX_PDF_CACHE = 12;

  async function getOrRenderPdfBuffer(win, payload = {}) {
    const paper = String(payload.paperSize || payload.pageSize || 'A4 landscape').toLowerCase();
    const landscape = typeof payload.landscape === 'boolean' ? payload.landscape : paper.includes('landscape');
    const pageSize = (typeof payload.pageSize === 'string' && /^(a4|legal)$/i.test(payload.pageSize.trim()))
      ? (payload.pageSize.trim().toLowerCase() === 'legal' ? 'Legal' : 'A4')
      : (paper.includes('legal') ? 'Legal' : 'A4');
    const noMargin = Boolean(payload.noMargin !== false);
    const cacheKey = payload.cacheKey ? `${payload.cacheKey}:${pageSize}:${landscape ? 'land' : 'port'}:${noMargin ? '0' : '1'}` : '';

    if (cacheKey && pdfBufferCache.has(cacheKey)) {
      const hit = pdfBufferCache.get(cacheKey);
      pdfBufferCache.delete(cacheKey);
      pdfBufferCache.set(cacheKey, hit);
      return { buffer: hit, cached: true, renderMs: 0, pageSize, landscape };
    }

    const t0 = Date.now();
    const pdfOpts = {
      printBackground: payload.printBackground !== false,
      landscape,
      pageSize,
      preferCSSPageSize: true,
      margins: noMargin
        ? { top: 0, bottom: 0, left: 0, right: 0 }
        : { top: 0.15, bottom: 0.15, left: 0.15, right: 0.15 },
    };
    console.log('[PRINT_PIPELINE:PDF]', JSON.stringify({ pageSize, landscape, noMargin, cacheKey: cacheKey || null }));
    const buffer = await win.webContents.printToPDF(pdfOpts);
    const renderMs = Date.now() - t0;

    if (cacheKey) {
      pdfBufferCache.set(cacheKey, buffer);
      while (pdfBufferCache.size > MAX_PDF_CACHE) {
        const oldest = pdfBufferCache.keys().next().value;
        if (!oldest) break;
        pdfBufferCache.delete(oldest);
      }
    }
    return { buffer, cached: false, renderMs, pageSize, landscape };
  }

  ipcMain.handle('system:clearPdfCache', () => {
    pdfBufferCache.clear();
    return { ok: true };
  });

  ipcMain.handle('system:preparePdfCache', async (event, payload = {}) => {
    const win = BrowserWindow.fromWebContents(event.sender) || mainWindow;
    if (!win) return { ok: false };
    try {
      const res = await getOrRenderPdfBuffer(win, payload);
      return { ok: true, cached: res.cached, renderMs: res.renderMs, bytes: res.buffer.length };
    } catch (err) {
      return { ok: false, error: err?.message || 'PDF pre-render failed.' };
    }
  });

  ipcMain.handle('system:print', async (event, payload = {}) => {
    const win = BrowserWindow.fromWebContents(event.sender) || mainWindow;
    if (!win) return { ok: false, error: 'No active window.' };

    const rawPaper = String(payload.paperSize || payload.pageSize || 'A4 landscape').toLowerCase();
    const landscape = typeof payload.landscape === 'boolean' ? payload.landscape : rawPaper.includes('landscape');
    const pageSize = (typeof payload.pageSize === 'string' && /^(a4|legal)$/i.test(payload.pageSize.trim()))
      ? (payload.pageSize.trim().toLowerCase() === 'legal' ? 'Legal' : 'A4')
      : (rawPaper.includes('legal') ? 'Legal' : 'A4');
    const silent = Boolean(payload.silent);
    const deviceName = String(payload.deviceName || '').trim();
    const scaleFactor = Number.isFinite(Number(payload.scaleFactor))
      ? Math.max(50, Math.min(150, Math.round(Number(payload.scaleFactor))))
      : 100;

    // Bypass Windows 11 Print Dialog Portrait/Letter override when printing to Microsoft Print to PDF
    const isMsPrintToPdf = /microsoft\s+print\s+to\s+pdf/i.test(deviceName);
    if (isMsPrintToPdf && payload.usePdfBackend !== false && !payload.forceNativeDialog) {
      const safeName = String(payload.title || 'School-Voucher')
        .replace(/[\\/:*?"<>|]+/g, ' ')
        .replace(/\s+/g, ' ')
        .trim() || 'School-Voucher';
      let targetPath = payload.outPath ? String(payload.outPath) : '';
      if (!targetPath) {
        const res = await dialog.showSaveDialog(win, {
          title: `Microsoft Print to PDF (${pageSize} ${landscape ? 'Landscape' : 'Portrait'})`,
          defaultPath: `${safeName}.pdf`,
          filters: [{ name: 'PDF Document', extensions: ['pdf'] }],
        });
        if (res.canceled || !res.filePath) {
          return { ok: false, canceled: true, error: 'Print canceled.' };
        }
        targetPath = res.filePath;
      }
      const { buffer, cached, renderMs } = await getOrRenderPdfBuffer(win, {
        ...payload,
        pageSize,
        landscape,
        noMargin: payload.noMargin !== false,
      });
      fs.writeFileSync(targetPath, buffer);
      console.log('[PRINT_PIPELINE:MS_PDF_SAVED]', JSON.stringify({ targetPath, pageSize, landscape, cached, renderMs, bytes: buffer.length }));
      return { ok: true, filePath: targetPath, cached, renderMs, usedPdfBackend: true };
    }

    if (silent) {
      if (!deviceName) {
        return {
          ok: false,
          unavailable: true,
          error: 'No default printer is configured for Quick Print. Please select a printer in Settings → Printer Settings or use Normal Print.',
        };
      }
      try {
        const printers = await win.webContents.getPrintersAsync();
        const match = (printers || []).find((p) => p.name === deviceName);
        if (!match) {
          return {
            ok: false,
            unavailable: true,
            error: `Saved printer "${deviceName}" is unavailable on this computer. Please use Normal Print or select another printer.`,
          };
        }
        const st = Number(match.status || 0);
        if ((st & 0x80) !== 0 || (st & 0x400) !== 0 || (st & 0x1000) !== 0) {
          return {
            ok: false,
            unavailable: true,
            error: `Saved printer "${match.displayName || deviceName}" appears offline or in an error state. Please use Normal Print.`,
          };
        }
      } catch {}
    }

    const printOptions = {
      silent,
      printBackground: payload.printBackground !== false,
      landscape,
      pageSize,
      margins: payload.margins || { marginType: 'none' },
      copies: 1,
      scaleFactor,
    };
    if (deviceName) {
      printOptions.deviceName = deviceName;
    }

    console.log('[PRINT_PIPELINE:NATIVE]', JSON.stringify(printOptions));

    return await new Promise((resolve) => {
      try {
        win.webContents.print(printOptions, (success, failureReason) => {
          resolve({
            ok: Boolean(success),
            printOptions,
            error: success ? undefined : (failureReason || 'Print cancelled or failed.'),
          });
        });
      } catch (err) {
        resolve({ ok: false, printOptions, error: err?.message || 'Print failed.' });
      }
    });
  });

  ipcMain.handle('system:savePdf', async (event, payload = {}) => {
    const win = BrowserWindow.fromWebContents(event.sender) || mainWindow;
    if (!win) return { canceled: true };
    const safeName = String(payload.title || 'School-Report')
      .replace(/[\\/:*?"<>|]+/g, ' ')
      .replace(/\s+/g, ' ')
      .trim() || 'School-Report';
    const res = await dialog.showSaveDialog(win, {
      title: 'Save as PDF',
      defaultPath: `${safeName}.pdf`,
      filters: [{ name: 'PDF Document', extensions: ['pdf'] }],
    });
    if (res.canceled || !res.filePath) return { canceled: true };
    const { buffer, cached, renderMs } = await getOrRenderPdfBuffer(win, payload);
    fs.writeFileSync(res.filePath, buffer);
    return { canceled: false, filePath: res.filePath, cached, renderMs };
  });

  ipcMain.handle('system:exportPdfForWhatsApp', async (event, payload = {}) => {
    const win = BrowserWindow.fromWebContents(event.sender) || mainWindow;
    if (!win) return { ok: false };
    const safeName = String(payload.title || 'School-Voucher')
      .replace(/[\\/:*?"<>|]+/g, ' ')
      .replace(/\s+/g, ' ')
      .trim() || 'School-Voucher';
    const outDir = path.join(app.getPath('documents'), 'School-Vouchers');
    fs.mkdirSync(outDir, { recursive: true });
    const filePath = path.join(outDir, `${safeName}.pdf`);
    const { buffer, cached, renderMs } = await getOrRenderPdfBuffer(win, payload);
    fs.writeFileSync(filePath, buffer);
    shell.showItemInFolder(filePath);
    const digits = String(payload.phone || '').replace(/\D/g, '');
    const intl = digits.startsWith('0') ? `92${digits.slice(1)}` : digits;
    const text = encodeURIComponent(payload.text || `Assalam-o-Alaikum, please find attached ${safeName}.pdf`);
    const waWebUrl = intl ? `https://web.whatsapp.com/send?phone=${intl}&text=${text}` : 'https://web.whatsapp.com';
    const waExternalUrl = intl ? `https://wa.me/${intl}?text=${text}` : `https://wa.me/?text=${text}`;
    if (payload.openExternal) {
      await shell.openExternal(waExternalUrl);
    }
    return { ok: true, filePath, waWebUrl, waExternalUrl, cached, renderMs };
  });

  // --- DEFINE FORM FIELDS ---
  ipcMain.handle('formFields:get', () => {
    const config = db.queryOne("SELECT * FROM form_field_config WHERE id = 1") || {
      bank_account_no: '',
      session_start_month: 'March',
      month_language: 'English',
    };
    const rows = db.queryAll("SELECT * FROM form_fields ORDER BY sr_no ASC");
    return { config, rows };
  });

  ipcMain.handle('formFields:save', (_e, { config, rows }) => {
    return db.runBatch(() => {
      db.getDb().run(
        "UPDATE form_field_config SET bank_account_no=?, session_start_month=?, month_language=? WHERE id=1",
        [config.bank_account_no || '', config.session_start_month || 'March', config.month_language || 'English']
      );
      for (const r of rows) {
        db.getDb().run(
          `INSERT INTO form_fields (
            sr_no, session_name, level_name, gender, status, designation, dep_board,
            medium, blood_group, religion, condition_val, last_date_of_fee, fine_per_day,
            banks_copy, school_copy, student_copy, currency, slip_record, show_fee_status,
            board_name, school_code, student_addresses
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
          ON CONFLICT(sr_no) DO UPDATE SET
            session_name=excluded.session_name, level_name=excluded.level_name, gender=excluded.gender,
            status=excluded.status, designation=excluded.designation, dep_board=excluded.dep_board,
            medium=excluded.medium, blood_group=excluded.blood_group, religion=excluded.religion,
            condition_val=excluded.condition_val, last_date_of_fee=excluded.last_date_of_fee,
            fine_per_day=excluded.fine_per_day, banks_copy=excluded.banks_copy,
            school_copy=excluded.school_copy, student_copy=excluded.student_copy,
            currency=excluded.currency, slip_record=excluded.slip_record,
            show_fee_status=excluded.show_fee_status, board_name=excluded.board_name,
            school_code=excluded.school_code, student_addresses=excluded.student_addresses`,
          [
            r.sr_no, r.session_name || '', r.level_name || '', r.gender || '', r.status || '',
            r.designation || '', r.dep_board || '', r.medium || '', r.blood_group || '',
            r.religion || '', r.condition_val || '', Number(r.last_date_of_fee) || 10,
            Number(r.fine_per_day) || 0, r.banks_copy || '', r.school_copy || '',
            r.student_copy || '', r.currency || 'Rs.', r.slip_record || '',
            r.show_fee_status || '', r.board_name || '', r.school_code || '', r.student_addresses || ''
          ]
        );
      }
      return { saved: true };
    });
  });

  ipcMain.handle('medical:get', (_e, admNo) => moduleQueries.getMedicalHistory(db, admNo));
  ipcMain.handle('medical:save', (_e, m) => moduleQueries.saveMedicalHistory(db, m));
  ipcMain.handle('calendar:list', () => moduleQueries.listCalendar(db));
  ipcMain.handle('calendar:add', (_e, c) => moduleQueries.addCalendar(db, c));
  ipcMain.handle('calendar:delete', (_e, id) => moduleQueries.deleteCalendar(db, id));
  ipcMain.handle('classBooks:list', (_e, f) => moduleQueries.listClassBooks(db, f));
  ipcMain.handle('classBooks:add', (_e, b) => moduleQueries.addClassBook(db, b));
  ipcMain.handle('classBooks:delete', (_e, id) => moduleQueries.deleteClassBook(db, id));
  ipcMain.handle('pos:listSales', () => moduleQueries.listPosSales(db));
  ipcMain.handle('pos:listUdharPayments', () => moduleQueries.listUdharPayments(db));
  ipcMain.handle('pos:createSale', (_e, sale) => moduleQueries.createPosSale(db, sale));
  ipcMain.handle('pos:payUdhar', (_e, payload) => moduleQueries.payPosUdhar(db, payload));
  ipcMain.handle('defineFee:get', () => moduleQueries.getDefineFee(db));
  ipcMain.handle('defineFee:save', (_e, payload) => moduleQueries.saveDefineFee(db, payload));
  ipcMain.handle('feeBills:getSettings', () => feeBillQueries.getFeeBillSettings(db));
  ipcMain.handle('feeBills:saveSettings', (_e, cfg) => feeBillQueries.saveFeeBillSettings(db, cfg));
  ipcMain.handle('moduleStore:get', (_e, key) => db.getModuleStore(key));
  ipcMain.handle('moduleStore:set', (_e, payload) => db.setModuleStore(payload?.key, payload?.data));
  ipcMain.handle('feeBills:listDetailed', (_e, payload) => feeBillQueries.listFeeBillsDetailed(db, payload));
  ipcMain.handle('feeBills:saveBatch', (_e, payload) => {
    const res = feeBillQueries.saveFeeBillsBatch(db, payload);
    infinityFree.schedulePortalSync(db, app.getPath('userData'));
    return res;
  });
  ipcMain.handle('feeBills:history', (_e, payload) => feeBillQueries.getStudentPaymentHistory(db, payload.admission_no, payload.session));
  ipcMain.handle('feeBills:historyBatch', (_e, payload) => feeBillQueries.getStudentsPaymentHistoryBatch(db, payload.admission_nos, payload.session));
  ipcMain.handle('feeBills:makeNewMonth', (_e, payload) => {
    const res = feeBillQueries.makeNewMonthTerm(db, payload);
    infinityFree.schedulePortalSync(db, app.getPath('userData'));
    return res;
  });
  ipcMain.handle('feeBills:redoMonth', (_e, payload) => {
    const res = feeBillQueries.redoMonthTerm(db, payload);
    infinityFree.schedulePortalSync(db, app.getPath('userData'));
    return res;
  });
  ipcMain.handle('feeBills:revertMonth', (_e, payload) => {
    const res = feeBillQueries.revertMonthTerm(db, payload);
    infinityFree.schedulePortalSync(db, app.getPath('userData'));
    return res;
  });
  ipcMain.handle('feeBills:makeBulkAdvance', (_e, payload) => {
    const res = feeBillQueries.makeBulkAdvanceMonths(db, payload);
    infinityFree.schedulePortalSync(db, app.getPath('userData'));
    return res;
  });
  ipcMain.handle('feeBills:generateMissing', (_e, payload) => {
    const res = feeBillQueries.generateMissingBills(db, payload || {});
    db.save();
    infinityFree.schedulePortalSync(db, app.getPath('userData'));
    return res;
  });
  ipcMain.handle('feeBills:previewUndo', (_e, payload) => feeBillQueries.previewUndoGeneration(db, payload || {}));
  ipcMain.handle('feeBills:executeUndo', (_e, payload) => {
    const res = feeBillQueries.executeUndoGeneration(db, payload || {});
    db.save();
    infinityFree.schedulePortalSync(db, app.getPath('userData'));
    return res;
  });
  ipcMain.handle('feeBills:resumeAutoGen', (_e, payload) => {
    const res = feeBillQueries.resumeAutoGeneration(db, payload || {});
    db.save();
    return res;
  });
  ipcMain.handle('feeBills:previewRebuild', (_e, payload) => feeBillQueries.previewRebuildFeeBills(db, payload || {}));
  ipcMain.handle('feeBills:executeRebuild', (_e, payload) => {
    const res = feeBillQueries.executeRebuildFeeBills(db, payload || {});
    db.save();
    infinityFree.schedulePortalSync(db, app.getPath('userData'));
    return res;
  });
  ipcMain.handle('feeBills:recalcArrears', (_e, payload) => {
    const res = feeBillQueries.recalculatePreviousArrears(db, payload || {});
    db.save();
    infinityFree.schedulePortalSync(db, app.getPath('userData'));
    return res;
  });
  ipcMain.handle('feeBills:monthStatuses', (_e, payload) => feeBillQueries.getMonthStatuses(db, payload?.session));
  ipcMain.handle('feeBills:generationHistory', (_e, payload) => feeBillQueries.getGenerationHistory(db, payload || {}));
  ipcMain.handle('feeBills:billVersions', (_e, payload) => feeBillQueries.getBillVersionsForMonth(db, payload || {}));
  ipcMain.handle('feeBills:restoreVersion', (_e, payload) => {
    const res = feeBillQueries.restoreGenerationVersion(db, payload || {});
    db.save();
    infinityFree.schedulePortalSync(db, app.getPath('userData'));
    return res;
  });
  ipcMain.handle('feeBills:validateForPayment', (_e, payload) => feeBillQueries.validateBillForPayment(db, payload || {}));
  ipcMain.handle('accounts:financialHealthCheck', (_e, payload) => financialReconciliation.runFinancialHealthCheck(db, payload || {}));

  // --- BACKGROUND PDF WORKER & CENTRALIZED WHATSAPP SERVICE ---
  ipcMain.handle('system:renderHtmlPdf', async (_e, payload = {}) => {
    const buf = await pdfWorker.renderHtmlToPdfBuffer(String(payload.html || ''), payload);
    if (payload.outPath) {
      fs.mkdirSync(path.dirname(payload.outPath), { recursive: true });
      fs.writeFileSync(payload.outPath, buf);
      return { ok: true, filePath: payload.outPath, bytes: buf.length };
    }
    return { ok: true, bytes: buf.length };
  });

  ipcMain.handle('whatsapp:getTemplates', () => whatsappSvc.listTemplates(db));
  ipcMain.handle('whatsapp:saveTemplate', (_e, payload) => {
    const res = whatsappSvc.saveTemplate(db, payload || {});
    db.save();
    return res;
  });
  ipcMain.handle('whatsapp:validatePhone', (_e, payload) => whatsappSvc.validateWhatsAppPhone(payload?.phone));
  ipcMain.handle('whatsapp:enqueueBatch', (_e, payload) => {
    const res = whatsappSvc.enqueueWhatsAppBatch(db, payload || {});
    db.save();
    return res;
  });
  ipcMain.handle('whatsapp:updateQueueItem', (_e, payload) => {
    const res = whatsappSvc.updateQueueItemStatus(db, payload || {});
    db.save();
    return res;
  });
  ipcMain.handle('whatsapp:controlQueue', (_e, payload) => {
    const res = whatsappSvc.controlQueue(db, payload || {});
    db.save();
    return res;
  });
  ipcMain.handle('whatsapp:listQueue', (_e, payload) => whatsappSvc.listQueue(db, payload || {}));
  ipcMain.handle('whatsapp:listHistory', (_e, payload) => whatsappSvc.listHistory(db, payload || {}));

  ipcMain.handle('whatsapp:getConnectionStatus', async () => {
    try {
      const { webContents } = require('electron');
      const waWc = webContents.getAllWebContents().find((wc) => !wc.isDestroyed() && wc.getURL().includes('web.whatsapp.com'));
      if (!waWc) return { status: 'Disconnected', ready: false };
      const state = await waWc.executeJavaScript(`
        (() => {
          if (document.querySelector('[data-testid="chat-list"], #pane-side')) return 'Connected';
          if (document.querySelector('canvas[aria-label*="Scan"], [data-ref]')) return 'Authentication Required';
          return 'Connecting';
        })()
      `).catch(() => 'Connecting');
      return { status: state, ready: state === 'Connected' };
    } catch {
      return { status: 'Disconnected', ready: false };
    }
  });

  ipcMain.handle('whatsapp:attachPdf', async (_e, payload = {}) => {
    const filePath = String(payload.filePath || '').trim();
    if (!filePath || !fs.existsSync(filePath)) {
      return { ok: false, error: 'PDF file does not exist on disk.' };
    }
    try {
      const { webContents } = require('electron');
      const waWc = webContents.getAllWebContents().find((wc) => !wc.isDestroyed() && wc.getURL().includes('web.whatsapp.com'));
      if (!waWc) {
        return { ok: false, status: 'Disconnected', error: 'Built-in WhatsApp session is not open or disconnected.' };
      }
      // Check if logged in
      const loggedIn = await waWc.executeJavaScript(`Boolean(document.querySelector('[data-testid="chat-list"], #pane-side'))`).catch(() => false);
      if (!loggedIn) {
        return { ok: false, status: 'Authentication Required', error: 'WhatsApp Web requires QR authentication first.' };
      }
      // Try attaching directly to WhatsApp Web file input via CDP DOM.setFileInputFiles
      try {
        if (!waWc.debugger.isAttached()) waWc.debugger.attach('1.3');
        // Click attach button if file input isn't mounted yet
        await waWc.executeJavaScript(`
          (() => {
            const btn = document.querySelector('[data-testid="attach-menu-plus"], [aria-label="Attach"], span[data-icon="plus"]')?.closest('button,div[role="button"]');
            if (btn) btn.click();
          })()
        `).catch(() => {});
        await new Promise((r) => setTimeout(r, 250));
        const { root } = await waWc.debugger.sendCommand('DOM.getDocument', { depth: -1 });
        const { nodeId } = await waWc.debugger.sendCommand('DOM.querySelector', {
          nodeId: root.nodeId,
          selector: 'input[type="file"][accept="*"], input[type="file"]',
        });
        if (nodeId) {
          await waWc.debugger.sendCommand('DOM.setFileInputFiles', { nodeId, files: [filePath] });
          return { ok: true, attached: true, filePath };
        }
      } catch {}
      return { ok: true, attached: false, filePath, fallback: 'ready_in_panel' };
    } catch (err) {
      return { ok: false, error: err?.message || 'Failed to attach PDF.' };
    }
  });
  ipcMain.handle('feeBills:prevMonthBalances', (_e, payload) => feeBillQueries.getPreviousMonthBillsMap(db, payload.prev_month, payload.session));
  ipcMain.handle('feeBills:linkFamily', (_e, payload) => feeBillQueries.linkFamilySiblings(db, payload || {}));
  ipcMain.handle('feeBills:autoLinkSiblings', () => feeBillQueries.autoLinkSiblingsByParent(db));
  ipcMain.handle('fees:familyReport', (_e, payload) => feeBillQueries.getFamilyFeeReport(db, payload || {}));
  ipcMain.handle('fees:lookupFamilyDues', (_e, payload) => feeBillQueries.lookupFamilyDues(db, payload || {}));
  ipcMain.handle('fees:collectFamilyPayment', (_e, payload) => {
    const res = feeBillQueries.collectFamilyFeePayment(db, payload || {});
    infinityFree.schedulePortalSync(db, app.getPath('userData'));
    return res;
  });
  ipcMain.handle('ledger:reverseReceipt', (_e, payload) => {
    const res = ledgerService.reverseReceiptTransaction(db, payload.id, payload.reason, payload.actor_id);
    infinityFree.schedulePortalSync(db, app.getPath('userData'));
    return res;
  });
  ipcMain.handle('ledger:editReceipt', (_e, payload) => {
    const res = ledgerService.editReceiptTransaction(db, payload || {});
    infinityFree.schedulePortalSync(db, app.getPath('userData'));
    return res;
  });
  ipcMain.handle('ledger:reconciliationSummary', (_e, payload) => ledgerService.getReconciliationSummary(db, payload || {}));
  ipcMain.handle('ledger:studentKhata', (_e, payload) => ledgerService.getStudentKhata(db, payload || {}));
  ipcMain.handle('voucherSets:preview', (_e, payload) => voucherSetsService.previewSetFeeBill(db, payload || {}));
  ipcMain.handle('voucherSets:generate', (_e, payload) => {
    const res = voucherSetsService.generateSetFeeBill(db, payload || {});
    infinityFree.schedulePortalSync(db, app.getPath('userData'));
    return res;
  });
  ipcMain.handle('voucherSets:find', (_e, payload) => voucherSetsService.findVoucherSets(db, payload || {}));
  ipcMain.handle('voucherSets:detail', (_e, payload) => voucherSetsService.getVoucherSetDetail(db, payload || {}));
  ipcMain.handle('voucherSets:previewAllocation', (_e, payload) => voucherSetsService.previewSetAllocation(db, payload || {}));
  ipcMain.handle('voucherSets:collect', (_e, payload) => {
    const res = voucherSetsService.collectSetPayment(db, payload || {});
    infinityFree.schedulePortalSync(db, app.getPath('userData'));
    return res;
  });
  ipcMain.handle('voucherSets:collectFamily', (_e, payload) => {
    const res = voucherSetsService.collectFamilySetPayment(db, payload || {});
    infinityFree.schedulePortalSync(db, app.getPath('userData'));
    return res;
  });
  ipcMain.handle('voucherSets:byStudent', (_e, payload) => voucherSetsService.getStudentVoucherSets(db, payload || {}));
  ipcMain.handle('pdf:issueDocument', (_e, payload) => ledgerService.issuePdfDocument(db, payload || {}));
  ipcMain.handle('pdf:logCirculation', (_e, payload) => ledgerService.logPdfCirculation(db, payload || {}));
  ipcMain.handle('sscReg:get', (_e, admNo) => feeBillQueries.getSscRegistration(db, admNo));
  ipcMain.handle('sscReg:save', (_e, data) => feeBillQueries.saveSscRegistration(db, data));
  ipcMain.handle('system:wipeAllData', (_e, payload) => feeBillQueries.wipeAllOperationalData(db, payload?.pin, dbBaseDir));

  ipcMain.handle('examSettings:getSubjects', (_e, payload) => examQueries.getExamSubjects(db, payload || {}));
  ipcMain.handle('examSettings:saveSubjects', (_e, payload) => examQueries.saveExamSubjects(db, payload || {}));
  ipcMain.handle('examSettings:getRemarks', () => examQueries.getExamRemarksBank(db));
  ipcMain.handle('examSettings:saveRemarks', (_e, rows) => examQueries.saveExamRemarksBank(db, rows || []));
  ipcMain.handle('examSettings:getGrading', () => examQueries.getExamGradingRules(db));
  ipcMain.handle('examSettings:saveGrading', (_e, rows) => examQueries.saveExamGradingRules(db, rows || []));
  ipcMain.handle('examSettings:getDatesheet', (_e, payload) => examQueries.getExamDatesheet(db, payload || {}));
  ipcMain.handle('examSettings:saveDatesheet', (_e, payload) => examQueries.saveExamDatesheet(db, payload || {}));
  ipcMain.handle('examSettings:listAllDatesheets', (_e, payload) => examQueries.listAllDatesheets(db, payload || {}));
  ipcMain.handle('examGrid:get', (_e, payload) => examQueries.getExamMarksGrid(db, payload || {}));
  ipcMain.handle('examGrid:save', (_e, payload) => examQueries.saveExamMarksGrid(db, payload || {}));
  ipcMain.handle('examGrid:allSession', (_e, payload) => examQueries.getAllSessionMarks(db, payload || {}));
  ipcMain.handle('examConduct:get', (_e, payload) => examQueries.getConductAssessment(db, payload || {}));
  ipcMain.handle('examConduct:save', (_e, payload) => examQueries.saveConductAssessment(db, payload || {}));
  ipcMain.handle('attMonthly:getStudents', (_e, payload) => attendanceQueries.getMonthlyStudentAttendance(db, payload || {}));
  ipcMain.handle('attMonthly:saveStudents', (_e, payload) => attendanceQueries.saveMonthlyStudentAttendance(db, payload || {}));
  ipcMain.handle('attMonthly:getStaff', (_e, payload) => attendanceQueries.getMonthlyStaffAttendance(db, payload || {}));
  ipcMain.handle('attMonthly:saveStaff', (_e, payload) => attendanceQueries.saveMonthlyStaffAttendance(db, payload || {}));

  ipcMain.handle('system:openBookPosWindow', () => {
    const posWin = new BrowserWindow({
      width: 1380,
      height: 860,
      minWidth: 1024,
      minHeight: 680,
      title: 'KitabPOS — Bookshop & Stationery Suite',
      backgroundColor: '#F6F7F9',
      webPreferences: {
        preload: path.join(__dirname, 'preload.cjs'),
        contextIsolation: true,
        nodeIntegration: false,
      },
    });
    posWin.setMenuBarVisibility(false);
    const isDev = !app.isPackaged && process.env.VITE_DEV_SERVER_URL;
    if (isDev) {
      posWin.loadURL(`${process.env.VITE_DEV_SERVER_URL}kitabpos/index.html`);
    } else {
      posWin.loadFile(path.join(__dirname, '..', 'dist', 'kitabpos', 'index.html'));
    }
  });

  ipcMain.handle('system:openModuleWindow', (_e, { mode, title } = {}) => {
    const modWin = new BrowserWindow({
      width: 1400,
      height: 860,
      minWidth: 1080,
      minHeight: 680,
      title: title || 'School Management Pro',
      backgroundColor: '#f1f6bc',
      webPreferences: {
        preload: path.join(__dirname, 'preload.cjs'),
        contextIsolation: true,
        nodeIntegration: false,
      },
    });
    modWin.setMenuBarVisibility(false);
    const isDev = !app.isPackaged && process.env.VITE_DEV_SERVER_URL;
    if (isDev) {
      modWin.loadURL(`${process.env.VITE_DEV_SERVER_URL}?mode=${encodeURIComponent(mode)}`);
    } else {
      modWin.loadFile(path.join(__dirname, '..', 'dist', 'index.html'), { search: `mode=${encodeURIComponent(mode)}` });
    }
  });

  ipcMain.handle('system:openFeeBillWindow', () => {
    const fbWin = new BrowserWindow({
      width: 1400,
      height: 840,
      minWidth: 1100,
      minHeight: 680,
      title: 'MAKE FEE BILL',
      backgroundColor: '#f1f6bc',
      webPreferences: {
        preload: path.join(__dirname, 'preload.cjs'),
        contextIsolation: true,
        nodeIntegration: false,
      },
    });
    fbWin.setMenuBarVisibility(false);
    const isDev = !app.isPackaged && process.env.VITE_DEV_SERVER_URL;
    if (isDev) {
      fbWin.loadURL(`${process.env.VITE_DEV_SERVER_URL}?mode=feebill`);
    } else {
      fbWin.loadFile(path.join(__dirname, '..', 'dist', 'index.html'), { search: 'mode=feebill' });
    }
  });
}

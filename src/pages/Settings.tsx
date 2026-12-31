import React, { useEffect, useState } from 'react';
import { Activity, AlertTriangle, Check, CheckCircle2, Cloud, CloudUpload, Database, Download, Eye, EyeOff, FileText, FolderOpen, Globe, HardDrive, Image as ImageIcon, Keyboard, Lock, Mail, MessageCircle, Palette, Printer, RefreshCw, RotateCcw, Save, ShieldAlert, ShieldCheck, Trash2, Upload, User, X } from 'lucide-react';
import { FeeBillSettings, GoogleDriveBackupConfig, GoogleDriveBackupFile, GoogleOAuthState, SchoolSettings, VoucherTemplateId } from '../types';
import { useEscapeHandler } from '../utils/shortcuts';
import { AppFontSize, AppThemeId, applyThemeToDom, FONT_OPTIONS, getSavedFontSize, getSavedTheme, THEME_OPTIONS } from '../utils/theme';
import { VOUCHER_TEMPLATES } from '../utils/voucherTemplates';
import { VoucherBrandingPreviewAndEditor } from '../components/VoucherBrandingPreviewAndEditor';
import { PrinterSettingsPanel } from '../components/PrinterSettingsPanel';
import { SortingSettingsPanel } from '../components/SortingSettingsPanel';
import { GoogleAccountSetupModal } from '../components/GoogleAccountSetupModal';
import { showToast } from '../utils/toast';

export const Settings: React.FC = () => {
  const [settings, setSettings] = useState<SchoolSettings | null>(null);
  const [billSettings, setBillSettings] = useState<FeeBillSettings | null>(null);
  const [msg, setMsg] = useState('');
  const [wipeModalOpen, setWipeModalOpen] = useState(false);
  const [wipePin, setWipePin] = useState('');
  const [wipeError, setWipeError] = useState('');
  const [wiping, setWiping] = useState(false);
  const [activeTheme, setActiveTheme] = useState<AppThemeId>(() => getSavedTheme());
  const [activeFont, setActiveFont] = useState<AppFontSize>(() => getSavedFontSize());
  const [appVersion, setAppVersion] = useState('1.0.0');
  const [updateInfo, setUpdateInfo] = useState<{
    status: string;
    latestVersion?: string;
    progress?: number;
    transferredBytes?: number;
    totalBytes?: number;
    remainingBytes?: number;
    bytesPerSecond?: number;
    autoUpdateEnabled?: boolean;
    message?: string;
  }>({ status: 'idle', autoUpdateEnabled: true });
  const [checkingUpdate, setCheckingUpdate] = useState(false);
  const [dataFolder, setDataFolder] = useState<{ dataRoot: string; dbPath: string; dailyDir: string; isCustom: boolean } | null>(null);
  const [backupHealth, setBackupHealth] = useState<{
    lastStatus: 'ok' | 'error' | 'never';
    lastAttemptAt: string;
    lastSuccessAt: string;
    lastError: string;
    lastBackupFile: string;
    lastBackupSize: number;
    lastRestoreTest: {
      status: 'pass' | 'fail' | 'never';
      testedAt: string;
      backupFile: string;
      backupModifiedAt: string;
      sizeBytes: number;
      tableCount: number;
      integrityOk: boolean;
      coreTablesFound: string[];
      rowCounts: Record<string, number>;
      error: string;
    };
  } | null>(null);
  const [testingRestore, setTestingRestore] = useState(false);
  const [gDriveCfg, setGDriveCfg] = useState<GoogleDriveBackupConfig>({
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
  });
  const [detectedDrives, setDetectedDrives] = useState<string[]>([]);
  const [backingUpDrive, setBackingUpDrive] = useState(false);
  const [gOAuth, setGOAuth] = useState<GoogleOAuthState | null>(null);
  const [signingInGoogle, setSigningInGoogle] = useState(false);
  const [driveBackups, setDriveBackups] = useState<GoogleDriveBackupFile[]>([]);
  const [loadingDriveBackups, setLoadingDriveBackups] = useState(false);
  const [restoringDriveId, setRestoringDriveId] = useState<string | null>(null);
  const [setupModalOpen, setSetupModalOpen] = useState(false);
  const [setupModalMode, setSetupModalMode] = useState<'setup' | 'change_folder' | 'discover_restore'>('setup');
  const [showDriveHistory, setShowDriveHistory] = useState(false);
  const [loginRequired, setLoginRequired] = useState(() => {
    try {
      return localStorage.getItem('smp_login_required') !== '0';
    } catch {
      return true;
    }
  });
  const [infinityCfg, setInfinityCfg] = useState<any>({
    ftpHost: 'ftpupload.net',
    ftpUser: '',
    ftpPassword: '',
    remoteDir: '/htdocs',
    portalUrl: '',
    teacherPin: '4321',
    lastSyncedAt: '',
  });
  const [syncingPortal, setSyncingPortal] = useState(false);
  const [pullingAtt, setPullingAtt] = useState(false);
  const [settingsTab, setSettingsTab] = useState<'school' | 'security' | 'appearance' | 'printing' | 'backup' | 'portal'>('school');
  const [newUsername, setNewUsername] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showCredPass, setShowCredPass] = useState(false);

  const changeTheme = (t: AppThemeId) => {
    setActiveTheme(t);
    applyThemeToDom(t, activeFont);
    window.dispatchEvent(new CustomEvent('app:theme-change', { detail: { theme: t, fontSize: activeFont } }));
  };

  const changeFont = (f: AppFontSize) => {
    setActiveFont(f);
    applyThemeToDom(activeTheme, f);
    window.dispatchEvent(new CustomEvent('app:theme-change', { detail: { theme: activeTheme, fontSize: f } }));
  };

  useEscapeHandler(() => {
    if (wipeModalOpen) {
      setWipeModalOpen(false);
      return true;
    }
    return false;
  }, [wipeModalOpen]);

  const loadData = async () => {
    const [st, bs, ver, dfInfo, infCfg, gdInfo, bhInfo, gaState] = await Promise.all([
      window.api.getSettings(),
      window.api.getFeeBillSettings(),
      window.api.getAppVersion().catch(() => ({ version: '1.0.0', updateState: { status: 'idle' } })),
      window.api.getDataFolder().catch(() => null),
      window.api.getInfinityConfig?.().catch(() => null),
      window.api.getGoogleDriveBackup?.().catch(() => null),
      window.api.getBackupHealth?.().catch(() => null),
      window.api.googleAuthGetState?.().catch(() => null),
    ]);
    setSettings(st);
    setNewUsername(st?.admin_name || 'Admin');
    setNewPassword(st?.security_pin || '1234');
    setConfirmPassword(st?.security_pin || '1234');
    setBillSettings(bs);
    if (ver?.version) setAppVersion(ver.version);
    if (ver?.updateState) setUpdateInfo(ver.updateState);
    if (dfInfo) setDataFolder(dfInfo);
    if (infCfg) setInfinityCfg(infCfg);
    if (gdInfo?.config) setGDriveCfg(gdInfo.config);
    if (Array.isArray(gdInfo?.detectedDrives)) setDetectedDrives(gdInfo.detectedDrives);
    if (bhInfo?.local) setBackupHealth(bhInfo.local);
    if (gaState) setGOAuth(gaState);
  };

  const handleCheckForUpdates = async () => {
    setCheckingUpdate(true);
    try {
      const res = await window.api.checkForUpdates();
      setUpdateInfo(res || { status: 'not-available' });
    } catch (err: any) {
      setUpdateInfo({ status: 'error', message: err?.message || 'Could not check for updates.' });
    } finally {
      setCheckingUpdate(false);
    }
  };

  const selectVoucherTemplate = async (templateId: VoucherTemplateId) => {
    if (!billSettings) return;
    const next = { ...billSettings, voucher_template: templateId };
    setBillSettings(next);
    await window.api.saveFeeBillSettings(next);
    const tplName = VOUCHER_TEMPLATES.find((t) => t.id === templateId)?.name || templateId;
    setMsg(`Voucher template updated to "${tplName}".`);
    setTimeout(() => setMsg(''), 3500);
  };

  useEffect(() => {
    loadData();
    const unsub = window.api.onUpdateState?.((st) => {
      if (st) setUpdateInfo(st);
    });
    return () => {
      if (typeof unsub === 'function') unsub();
    };
  }, []);

  const handleSaveSettings = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!settings) return;
    await window.api.updateSettings(settings);
    window.dispatchEvent(new CustomEvent('app:branding-updated', { detail: settings }));
    setMsg('School profile, session, administrator, logo, stamp & signatures saved across all documents.');
    setTimeout(() => setMsg(''), 4000);
  };

  const applyGlobalSession = async (newSession: string) => {
    const clean = newSession.trim();
    if (!settings || !clean) return;
    const next = { ...settings, session: clean };
    setSettings(next);
    await window.api.updateSettings(next);
    window.dispatchEvent(new CustomEvent('app:branding-updated', { detail: next }));
    showToast(`Academic Session switched to ${clean} across the entire software!`, 'success');
  };

  const handleImageUpload = (
    field: 'logo_data' | 'principal_sig_data' | 'accountant_sig_data' | 'stamp_data',
    file?: File
  ) => {
    if (!file || !settings) return;
    const reader = new FileReader();
    reader.onload = () => {
      setSettings({ ...settings, [field]: String(reader.result || '') });
    };
    reader.readAsDataURL(file);
  };

  const handleWipeAllData = async (e: React.FormEvent) => {
    e.preventDefault();
    setWipeError('');
    if (!wipePin.trim()) {
      setWipeError('Please enter your Security PIN.');
      return;
    }
    setWiping(true);
    try {
      await window.api.wipeAllData({ pin: wipePin.trim() });
      setWipeModalOpen(false);
      setWipePin('');
      setMsg('All operational data (students, bills, payments, attendance, exams & POS) has been removed. Classes, Define Fee & Settings were kept.');
      setTimeout(() => setMsg(''), 6000);
    } catch (err: any) {
      setWipeError(err?.message || 'Incorrect PIN or wipe failed.');
    } finally {
      setWiping(false);
    }
  };

  const handleReimport = async () => {
    if (!confirm('This will re-import all DBF tables from the selected folder into SQLite. Continue?')) return;
    const res = await window.api.reimportDbf();
    if (!res.canceled) {
      showToast('DBF Re-import complete!', 'success');
      loadData();
    }
  };

  if (!settings) {
    return (
      <div className="p-6 text-sm text-slate-600 flex items-center gap-2">
        <RefreshCw className="w-4 h-4 animate-spin text-sky-600" /> Loading settings...
      </div>
    );
  }

  const assetBoxes: {
    field: 'logo_data' | 'principal_sig_data' | 'accountant_sig_data' | 'stamp_data';
    title: string;
    hint: string;
    fallbackUrl: string;
  }[] = [
    {
      field: 'logo_data',
      title: 'School Logo / Monogram',
      hint: 'Auto-prints on all Fee Bills, Certificates, Forms & Reports',
      fallbackUrl: '/api/asset/mono.jpg',
    },
    {
      field: 'principal_sig_data',
      title: "Principal's Signature",
      hint: 'Auto-prints on Certificates, Fee Registers & Summaries',
      fallbackUrl: '/api/asset/principal-sig.png',
    },
    {
      field: 'accountant_sig_data',
      title: 'Accountant / Authorized Signature',
      hint: 'Auto-prints on Fee Vouchers & Fee Collection Receipts',
      fallbackUrl: '/api/asset/accountant-sig.png',
    },
    {
      field: 'stamp_data',
      title: 'Official School Stamp',
      hint: 'Auto-prints on Vouchers, Certificates & Leaving Forms',
      fallbackUrl: '/api/asset/stamp.png',
    },
  ];

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold text-slate-900">School Settings &amp; Document Branding</h1>
          <p className="text-xs text-slate-500">
            Configure institution details, administrator name, school logo, stamp, and signatures — automatically shown on all printed documents
          </p>
        </div>
        <button
          type="button"
          onClick={() => window.dispatchEvent(new CustomEvent('app:open-shortcuts'))}
          className="px-4 py-2 bg-slate-900 hover:bg-slate-800 text-white rounded-xl text-xs font-bold flex items-center gap-2 shadow-sm"
        >
          <Keyboard className="w-4 h-4 text-amber-400" /> View Shortcut Keys &amp; ESC Integration (F1)
        </button>
      </div>

      {msg && (
        <div className="p-3 bg-emerald-50 border border-emerald-200 text-emerald-800 text-xs font-semibold rounded-xl flex items-center gap-2">
          <Check className="w-4 h-4" /> {msg}
        </div>
      )}

      {/* Settings Category Tabs */}
      <div className="flex flex-wrap gap-2 bg-white p-2 rounded-2xl border border-slate-200 shadow-sm">
        {[
          { id: 'school', label: 'School & Session', icon: FileText },
          { id: 'security', label: 'Account & Password', icon: Lock },
          { id: 'appearance', label: 'Vouchers & Theme', icon: Palette },
          { id: 'printing', label: 'Printer & Sorting', icon: Printer },
          { id: 'backup', label: 'Backup & Restore', icon: HardDrive },
          { id: 'portal', label: 'Updates & Web Portal', icon: Globe },
        ].map((tab) => {
          const Icon = tab.icon;
          const active = settingsTab === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              onClick={() => setSettingsTab(tab.id as any)}
              className={`px-4 py-2 rounded-xl text-xs font-bold flex items-center gap-2 transition ${
                active
                  ? 'bg-indigo-600 text-white shadow-sm'
                  : 'text-slate-600 hover:bg-slate-100'
              }`}
            >
              <Icon className="w-4 h-4" /> {tab.label}
            </button>
          );
        })}
      </div>

      {/* Printer Settings, Academic Class Order & Display Sorting Preferences */}
      {settingsTab === 'printing' && (
        <div className="space-y-4">
          <PrinterSettingsPanel />
          <SortingSettingsPanel />
        </div>
      )}

      {/* Global Academic Session Switcher */}
      {settingsTab === 'school' && (
      <div className="bg-white rounded-2xl border border-indigo-200 shadow-sm p-5 flex flex-wrap items-center justify-between gap-4">
        <div>
          <h2 className="font-bold text-slate-800 text-sm">Academic Session (Whole Software)</h2>
          <p className="text-xs text-slate-500 mt-0.5">
            Changing the session here updates the header, Fee Bills, Fee Collection, Attendance, Exams, and Portal everywhere.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {['2025-2026', '2026-2027', '2027-2028', '2028-2029'].map((yr) => (
            <button
              key={yr}
              type="button"
              onClick={() => applyGlobalSession(yr)}
              className={`px-3 py-1.5 rounded-xl text-xs font-bold border transition ${
                settings.session === yr
                  ? 'bg-indigo-600 text-white border-indigo-600 shadow-sm'
                  : 'bg-slate-50 text-slate-700 border-slate-200 hover:border-indigo-400'
              }`}
            >
              {yr}
            </button>
          ))}
          <input
            type="text"
            value={settings.session || ''}
            onChange={(e) => setSettings({ ...settings, session: e.target.value })}
            placeholder="YYYY-YYYY"
            className="w-28 px-2.5 py-1.5 text-xs font-mono font-bold border border-slate-300 rounded-xl"
          />
          <button
            type="button"
            onClick={() => applyGlobalSession(settings.session || '2026-2027')}
            className="px-3.5 py-1.5 bg-emerald-600 hover:bg-emerald-700 text-white rounded-xl text-xs font-bold shadow-sm"
          >
            Apply Session
          </button>
        </div>
      </div>
      )}

      {/* Software Updates Card */}
      {settingsTab === 'portal' && (
      <div className="bg-white rounded-2xl border border-slate-200 shadow-sm p-5 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-indigo-50 border border-indigo-200 flex items-center justify-center text-indigo-600 shrink-0">
              <RefreshCw className={`w-5 h-5 ${checkingUpdate || updateInfo.status === 'downloading' ? 'animate-spin' : ''}`} />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <h2 className="font-bold text-slate-800 text-sm">Software Updates</h2>
                <span className="px-2 py-0.5 rounded-full bg-slate-100 text-slate-700 font-mono text-[11px] font-bold">
                  v{appVersion}
                </span>
              </div>
              <p className="text-xs text-slate-500 mt-0.5">
                {updateInfo.message || 'Connected to GitHub Releases (dotnewmail-commits/School-Management-Pro)'}
              </p>
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-3">
            <label className="flex items-center gap-2 text-xs font-semibold text-slate-700 bg-slate-50 border border-slate-200 px-3 py-1.5 rounded-xl cursor-pointer select-none">
              <input
                type="checkbox"
                checked={updateInfo.autoUpdateEnabled !== false}
                onChange={async (e) => {
                  const res = await window.api.setAutoUpdate(e.target.checked);
                  if (res) setUpdateInfo(res);
                }}
                className="w-3.5 h-3.5 accent-indigo-600 rounded"
              />
              Auto-download when internet connects
            </label>
            {updateInfo.status === 'downloaded' && (
              <button
                type="button"
                onClick={() => window.api.installUpdate()}
                className="px-4 py-2 bg-emerald-600 hover:bg-emerald-700 text-white rounded-xl text-xs font-bold flex items-center gap-2 shadow-sm"
              >
                <Download className="w-4 h-4" /> Restart &amp; Install Update
              </button>
            )}
            <button
              type="button"
              onClick={handleCheckForUpdates}
              disabled={checkingUpdate || updateInfo.status === 'downloading'}
              className="px-4 py-2 bg-indigo-600 hover:bg-indigo-700 disabled:opacity-60 text-white rounded-xl text-xs font-bold flex items-center gap-2 shadow-sm"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${checkingUpdate ? 'animate-spin' : ''}`} />
              {checkingUpdate ? 'Checking...' : 'Check for Updates'}
            </button>
          </div>
        </div>
        {updateInfo.status === 'downloading' && (
          <div className="p-3 rounded-xl bg-indigo-50/70 border border-indigo-200 space-y-1.5">
            <div className="flex items-center justify-between text-xs font-bold text-indigo-900">
              <span>Downloading v{updateInfo.latestVersion || 'update'}... {updateInfo.progress || 0}%</span>
              <span className="font-mono text-[11px] text-indigo-700">
                {((Number(updateInfo.transferredBytes) || 0) / (1024 * 1024)).toFixed(1)} MB done &bull;{' '}
                {((Number(updateInfo.remainingBytes) || 0) / (1024 * 1024)).toFixed(1)} MB left
                {updateInfo.bytesPerSecond ? ` • ${((Number(updateInfo.bytesPerSecond) || 0) / (1024 * 1024)).toFixed(1)} MB/s` : ''}
              </span>
            </div>
            <div className="w-full h-2 bg-indigo-200/80 rounded-full overflow-hidden">
              <div
                className="h-full bg-indigo-600 transition-all duration-300"
                style={{ width: `${Math.min(100, Math.max(0, Number(updateInfo.progress) || 0))}%` }}
              />
            </div>
          </div>
        )}
      </div>
      )}

      {/* Data Folder & Auto-Backups Card (Ctrl+S) */}
      {settingsTab === 'backup' && (
      <div className="space-y-4">
      <div className="bg-white rounded-2xl border border-slate-200 shadow-sm p-5 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-emerald-50 border border-emerald-200 flex items-center justify-center text-emerald-600 shrink-0">
              <HardDrive className="w-5 h-5" />
            </div>
            <div>
              <h2 className="font-bold text-slate-800 text-sm">PC Backup &amp; Crash-Safe Local Storage</h2>
              <p className="text-xs text-slate-500">
                Every save writes atomically to your <strong>Major Database</strong> and updates today's <strong>Daily Backup</strong> automatically on this PC.
              </p>
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={async () => {
                const res = await window.api.chooseDataFolder();
                if (!res.canceled && res.dataRoot) {
                  const info = await window.api.getDataFolder();
                  setDataFolder(info);
                  showToast(`Data folder changed to ${res.dataRoot}`, 'success');
                }
              }}
              className="px-3.5 py-2 bg-slate-900 hover:bg-slate-800 text-white rounded-xl text-xs font-bold flex items-center gap-1.5"
            >
              <FolderOpen className="w-3.5 h-3.5 text-amber-400" /> Choose Folder (Ctrl+S)
            </button>
            <button
              type="button"
              onClick={async () => {
                const snap = await window.api.backupNow();
                if (snap?.health) setBackupHealth(snap.health);
                if (snap?.ok) {
                  showToast('Major DB & Daily Backup updated!', 'success');
                } else {
                  showToast(snap?.error || 'Backup failed!', 'error');
                }
              }}
              className="px-3.5 py-2 bg-emerald-600 hover:bg-emerald-700 text-white rounded-xl text-xs font-bold flex items-center gap-1.5"
            >
              <Save className="w-3.5 h-3.5" /> Backup Now
            </button>
            <label className="px-3.5 py-2 bg-amber-600 hover:bg-amber-700 text-white rounded-xl text-xs font-bold flex items-center gap-1.5 cursor-pointer">
              <Upload className="w-3.5 h-3.5" /> Upload / Restore Backup (.db)
              <input
                type="file"
                accept=".db"
                className="hidden"
                onChange={async (e) => {
                  const file = e.target.files?.[0];
                  e.target.value = '';
                  if (!file) return;
                  if (!confirm(`Restore database from "${file.name}"? A safety copy of your current database will be saved in Daily_Backups first.`)) return;
                  try {
                    const reader = new FileReader();
                    reader.onload = async () => {
                      try {
                        await window.api.restoreBackupBuffer({ base64: String(reader.result || ''), fileName: file.name });
                        showToast(`Database restored from ${file.name}! Reloading...`, 'success');
                        setTimeout(() => window.location.reload(), 900);
                      } catch (err: any) {
                        showToast(err?.message || 'Failed to restore backup file.', 'error');
                      }
                    };
                    reader.readAsDataURL(file);
                  } catch (err: any) {
                    showToast(err?.message || 'Failed to read backup file.', 'error');
                  }
                }}
              />
            </label>
          </div>
        </div>
        {dataFolder && (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-2 text-[11px] bg-slate-50 border border-slate-200 rounded-xl p-3 font-mono">
            <div className="truncate"><strong className="font-sans text-slate-700">Major DB:</strong> {dataFolder.dbPath}</div>
            <div className="truncate"><strong className="font-sans text-slate-700">Daily Backups:</strong> {dataFolder.dailyDir}</div>
          </div>
        )}
      </div>

      {/* Backup Health & Safe Restore Verification Card */}
      <div className="bg-white rounded-2xl border border-slate-200 shadow-sm p-5 space-y-4">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="flex items-center gap-3">
            <div className={`w-10 h-10 rounded-xl border flex items-center justify-center shrink-0 ${
              backupHealth?.lastStatus === 'error'
                ? 'bg-red-50 border-red-200 text-red-600'
                : backupHealth?.lastStatus === 'ok'
                ? 'bg-emerald-50 border-emerald-200 text-emerald-600'
                : 'bg-amber-50 border-amber-200 text-amber-600'
            }`}>
              <Activity className="w-5 h-5" />
            </div>
            <div>
              <div className="flex items-center gap-2 flex-wrap">
                <h2 className="font-bold text-slate-800 text-sm">Backup Health</h2>
                {backupHealth?.lastStatus === 'error' ? (
                  <span className="px-2 py-0.5 rounded-full bg-red-100 text-red-700 border border-red-200 text-[10px] font-bold">
                    Backup Failed
                  </span>
                ) : backupHealth?.lastStatus === 'ok' ? (
                  <span className="px-2 py-0.5 rounded-full bg-emerald-100 text-emerald-700 border border-emerald-200 text-[10px] font-bold">
                    Healthy
                  </span>
                ) : (
                  <span className="px-2 py-0.5 rounded-full bg-amber-100 text-amber-700 border border-amber-200 text-[10px] font-bold">
                    No Backup Recorded
                  </span>
                )}
              </div>
              <p className="text-xs text-slate-500">
                Tracks actual daily auto-backup &amp; manual backup results and verifies a copy safely in an isolated temporary folder.
              </p>
            </div>
          </div>

          <button
            type="button"
            disabled={testingRestore}
            onClick={async () => {
              setTestingRestore(true);
              try {
                const res = await window.api.runSafeRestoreTest();
                if (res?.health) setBackupHealth(res.health);
                if (res?.ok) {
                  showToast('Safe Restore Test PASSED — backup copy verified in isolated temp location.', 'success');
                } else {
                  showToast(res?.result?.error || 'Safe Restore Test FAILED.', 'error');
                }
              } catch (err: any) {
                showToast(err?.message || 'Safe Restore Test failed.', 'error');
              } finally {
                setTestingRestore(false);
              }
            }}
            className="px-3.5 py-2 bg-indigo-600 hover:bg-indigo-700 disabled:opacity-50 text-white rounded-xl text-xs font-bold flex items-center gap-1.5 shrink-0"
          >
            {testingRestore ? <RefreshCw className="w-3.5 h-3.5 animate-spin" /> : <ShieldCheck className="w-3.5 h-3.5" />}
            {testingRestore ? 'Verifying Copy...' : 'Run Safe Restore Test'}
          </button>
        </div>

        {/* Clear Failure Alert */}
        {(backupHealth?.lastStatus === 'error' || gDriveCfg.lastStatus === 'error') && (
          <div className="rounded-xl border border-red-300 bg-red-50 px-3.5 py-2.5 flex items-start gap-2.5 text-xs text-red-900">
            <AlertTriangle className="w-4 h-4 text-red-600 shrink-0 mt-0.5" />
            <div className="space-y-0.5">
              {backupHealth?.lastStatus === 'error' && (
                <div>
                  <strong>Local Daily Backup Alert:</strong> {backupHealth.lastError || 'Last backup attempt failed.'}
                  {backupHealth.lastAttemptAt && (
                    <span className="text-red-700 ml-1">({new Date(backupHealth.lastAttemptAt).toLocaleString()})</span>
                  )}
                </div>
              )}
              {gDriveCfg.lastStatus === 'error' && (
                <div>
                  <strong>Google Drive Backup Alert:</strong> {gDriveCfg.lastError || 'Google Drive backup failed.'}
                </div>
              )}
            </div>
          </div>
        )}

        {/* Last Successful Backup + Restore Test Result */}
        <div className="grid grid-cols-1 md:grid-cols-2 gap-3 text-xs">
          <div className="rounded-xl border border-slate-200 bg-slate-50 p-3 space-y-1">
            <div className="font-bold text-slate-700 flex items-center gap-1.5">
              <CheckCircle2 className={`w-3.5 h-3.5 ${backupHealth?.lastSuccessAt ? 'text-emerald-600' : 'text-slate-400'}`} />
              Last Successful Local Backup
            </div>
            {backupHealth?.lastSuccessAt ? (
              <>
                <div className="font-mono text-[11px] font-bold text-slate-900">
                  {new Date(backupHealth.lastSuccessAt).toLocaleString()}
                </div>
                <div className="text-[11px] text-slate-600 font-mono truncate" title={backupHealth.lastBackupFile}>
                  {backupHealth.lastBackupFile}
                  {backupHealth.lastBackupSize ? ` (${Math.round(backupHealth.lastBackupSize / 1024)} KB)` : ''}
                </div>
              </>
            ) : (
              <div className="text-[11px] text-slate-500">No successful backup recorded yet.</div>
            )}
          </div>

          <div className="rounded-xl border border-slate-200 bg-slate-50 p-3 space-y-1">
            <div className="font-bold text-slate-700 flex items-center justify-between gap-2">
              <span className="flex items-center gap-1.5">
                <ShieldCheck className={`w-3.5 h-3.5 ${
                  backupHealth?.lastRestoreTest?.status === 'pass'
                    ? 'text-emerald-600'
                    : backupHealth?.lastRestoreTest?.status === 'fail'
                    ? 'text-red-600'
                    : 'text-slate-400'
                }`} />
                Safe Restore Test (Isolated Copy)
              </span>
              {backupHealth?.lastRestoreTest?.status === 'pass' && (
                <span className="px-2 py-0.5 rounded-full bg-emerald-100 text-emerald-700 border border-emerald-200 text-[10px] font-bold">
                  PASS
                </span>
              )}
              {backupHealth?.lastRestoreTest?.status === 'fail' && (
                <span className="px-2 py-0.5 rounded-full bg-red-100 text-red-700 border border-red-200 text-[10px] font-bold">
                  FAIL
                </span>
              )}
            </div>
            {backupHealth?.lastRestoreTest?.status === 'pass' ? (
              <div className="text-[11px] text-slate-700 space-y-0.5">
                <div className="font-mono font-semibold text-slate-900">
                  Tested: {new Date(backupHealth.lastRestoreTest.testedAt).toLocaleString()}
                </div>
                <div>
                  SQLite <code className="bg-white border border-slate-200 px-1 rounded">PRAGMA integrity_check = ok</code> &bull;{' '}
                  <strong>{backupHealth.lastRestoreTest.tableCount}</strong> tables readable
                  {backupHealth.lastRestoreTest.rowCounts?.students !== undefined && (
                    <> &bull; <strong>{backupHealth.lastRestoreTest.rowCounts.students}</strong> students</>
                  )}
                </div>
              </div>
            ) : backupHealth?.lastRestoreTest?.status === 'fail' ? (
              <div className="text-[11px] text-red-700 space-y-0.5">
                <div className="font-mono">Tested: {new Date(backupHealth.lastRestoreTest.testedAt).toLocaleString()}</div>
                <div className="font-semibold">{backupHealth.lastRestoreTest.error}</div>
              </div>
            ) : (
              <div className="text-[11px] text-slate-500">
                Not tested yet. Click <strong>Run Safe Restore Test</strong> to verify your latest backup copy without touching the live database.
              </div>
            )}
          </div>
        </div>

        <div className="bg-slate-50 border border-slate-200 rounded-xl px-3 py-2 text-[11px] text-slate-600">
          <strong>What this test verifies &amp; limitations:</strong> Copies the latest backup into an isolated OS temp folder, runs SQLite <code className="bg-white border border-slate-200 px-1 rounded">PRAGMA integrity_check</code>, and verifies schema tables and core row counts without modifying <code className="bg-white border border-slate-200 px-1 rounded">school.db</code> or any backup files. It does not test restoring external photo/asset folders or launching a full separate app instance.
        </div>
      </div>

      {/* Google OAuth & Cloud Backup Card */}
      <div className="bg-white rounded-2xl border border-slate-200 shadow-sm p-5 space-y-4">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-sky-50 border border-sky-200 flex items-center justify-center text-sky-600 shrink-0">
              <Cloud className="w-5 h-5" />
            </div>
            <div>
              <div className="flex items-center gap-2 flex-wrap">
                <h2 className="font-bold text-slate-800 text-sm">Google OAuth &amp; Google Drive Cloud Backup</h2>
                {gOAuth?.connected ? (
                  <span className="px-2 py-0.5 rounded-full bg-emerald-100 text-emerald-700 border border-emerald-200 text-[10px] font-bold">
                    Connected: {gOAuth.user?.email}
                  </span>
                ) : (
                  <span className="px-2 py-0.5 rounded-full bg-slate-100 text-slate-600 border border-slate-200 text-[10px] font-bold">
                    Not Signed In
                  </span>
                )}
                {gOAuth?.connected && gOAuth?.blockedByNewerRemote && (
                  <span className="px-2 py-0.5 rounded-full bg-rose-100 text-rose-700 border border-rose-200 text-[10px] font-bold">
                    Newer Backup on Drive — Restore First
                  </span>
                )}
                {gOAuth?.connected && gOAuth?.pendingCloudBackup && !gOAuth?.blockedByNewerRemote && (
                  <span className="px-2 py-0.5 rounded-full bg-amber-100 text-amber-800 border border-amber-200 text-[10px] font-bold">
                    Pending Upload (Auto-syncs when online)
                  </span>
                )}
              </div>
              <p className="text-xs text-slate-500">
                Sign in with your Google Account to enable Google Login and direct cloud backup/restore of <strong>school.db</strong> to your Google Drive (<code className="bg-slate-100 px-1 rounded">School Management Pro Backups</code>).
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {!gOAuth?.connected ? (
              <button
                type="button"
                disabled={signingInGoogle}
                onClick={async () => {
                  setSigningInGoogle(true);
                  try {
                    const res = await window.api.googleSignIn('backup');
                    if (res?.state) setGOAuth(res.state);
                    const [gdInfo, dfInfo] = await Promise.all([
                      window.api.getGoogleDriveBackup?.(),
                      window.api.getDataFolder?.(),
                    ]);
                    if (gdInfo?.config) setGDriveCfg(gdInfo.config);
                    if (dfInfo) setDataFolder(dfInfo);
                    if (res?.isFirstTimeAccount || !res?.state?.driveFolderId) {
                      setSetupModalMode('setup');
                      setSetupModalOpen(true);
                    }
                    showToast(
                      res?.switchedDataRoot
                        ? `Signed in as ${res?.state?.user?.email} (Data folder: ${res.switchedDataRoot})`
                        : `Signed in as ${res?.state?.user?.email || 'Google Account'}`,
                      'success'
                    );
                  } catch (err: any) {
                    showToast(err?.message || 'Google Sign-In failed.', 'error');
                  } finally {
                    setSigningInGoogle(false);
                  }
                }}
                className="px-3.5 py-2 bg-slate-900 hover:bg-slate-800 disabled:opacity-60 text-white rounded-xl text-xs font-bold flex items-center gap-1.5"
              >
                <User className="w-3.5 h-3.5 text-sky-400" /> {signingInGoogle ? 'Signing in...' : 'Sign in with Google'}
              </button>
            ) : (
              <>
                <button
                  type="button"
                  disabled={backingUpDrive}
                  onClick={async () => {
                    setBackingUpDrive(true);
                    try {
                      const res = await window.api.googleDriveBackupNow();
                      if (res?.state) setGOAuth(res.state);
                      if (res?.ok) {
                        const kb = res.sizeBytes ? ` (${Math.round(res.sizeBytes / 1024)} KB)` : '';
                        showToast(`Backed up to Google Drive!${kb}`, 'success');
                        const list = await window.api.googleDriveListBackups().catch(() => []);
                        if (Array.isArray(list)) setDriveBackups(list);
                      } else if (res?.folderError) {
                        showToast(res.folderError.message || 'Registered Google Drive folder is missing or inaccessible.', 'error');
                        setSetupModalMode('change_folder');
                        setSetupModalOpen(true);
                      } else if (res?.conflict && res?.remote) {
                        window.dispatchEvent(new CustomEvent('app:newer-remote-backup', { detail: res.remote }));
                        showToast(res.error || 'Newer backup found on another PC — restore it first!', 'error');
                      } else {
                        showToast(res?.error || 'Could not back up to Google Drive.', 'error');
                      }
                    } finally {
                      setBackingUpDrive(false);
                    }
                  }}
                  className="px-3.5 py-2 bg-sky-600 hover:bg-sky-700 disabled:opacity-60 text-white rounded-xl text-xs font-bold flex items-center gap-1.5"
                >
                  <CloudUpload className="w-3.5 h-3.5" /> {backingUpDrive ? 'Uploading...' : 'Backup to Google Drive Now'}
                </button>
                <button
                  type="button"
                  disabled={loadingDriveBackups}
                  onClick={async () => {
                    setLoadingDriveBackups(true);
                    try {
                      const list = await window.api.googleDriveListBackups();
                      setDriveBackups(Array.isArray(list) ? list : []);
                      if (!list?.length) showToast('No cloud backups found in Google Drive yet.', 'info');
                    } catch (err: any) {
                      showToast(err?.message || 'Could not list Google Drive backups.', 'error');
                    } finally {
                      setLoadingDriveBackups(false);
                    }
                  }}
                  className="px-3.5 py-2 bg-amber-600 hover:bg-amber-700 disabled:opacity-60 text-white rounded-xl text-xs font-bold flex items-center gap-1.5"
                >
                  <RefreshCw className={`w-3.5 h-3.5 ${loadingDriveBackups ? 'animate-spin' : ''}`} /> {loadingDriveBackups ? 'Loading...' : 'Restore from Google Drive'}
                </button>
                <button
                  type="button"
                  disabled={signingInGoogle}
                  onClick={async () => {
                    setSigningInGoogle(true);
                    try {
                      const res = await window.api.googleSignIn('backup');
                      if (res?.state) setGOAuth(res.state);
                      setDriveBackups([]);
                      const [gdInfo, dfInfo] = await Promise.all([
                        window.api.getGoogleDriveBackup?.(),
                        window.api.getDataFolder?.(),
                      ]);
                      if (gdInfo?.config) setGDriveCfg(gdInfo.config);
                      if (dfInfo) setDataFolder(dfInfo);
                      if (res?.isFirstTimeAccount || !res?.state?.driveFolderId) {
                        setSetupModalMode('setup');
                        setSetupModalOpen(true);
                      }
                      showToast(
                        res?.switchedDataRoot
                          ? `Switched to ${res?.state?.user?.email} (Data folder: ${res.switchedDataRoot})`
                          : `Switched to ${res?.state?.user?.email}`,
                        'success'
                      );
                    } catch (err: any) {
                      showToast(err?.message || 'Could not switch Google account.', 'error');
                    } finally {
                      setSigningInGoogle(false);
                    }
                  }}
                  className="px-3 py-2 bg-slate-100 hover:bg-slate-200 text-slate-800 border border-slate-300 rounded-xl text-xs font-bold"
                >
                  Switch Account
                </button>
                <button
                  type="button"
                  onClick={async () => {
                    const next = await window.api.googleSignOut();
                    setGOAuth(next);
                    setDriveBackups([]);
                    const gdInfo = await window.api.getGoogleDriveBackup?.();
                    if (gdInfo?.config) setGDriveCfg(gdInfo.config);
                    showToast('Signed out of Google Account.', 'info');
                  }}
                  className="px-3 py-2 bg-red-50 hover:bg-red-100 text-red-700 border border-red-200 rounded-xl text-xs font-bold"
                >
                  Disconnect Google Account
                </button>
                <button
                  type="button"
                  onClick={() => { setSetupModalMode('change_folder'); setSetupModalOpen(true); }}
                  className="px-3 py-2 bg-sky-50 hover:bg-sky-100 text-sky-900 border border-sky-300 rounded-xl text-xs font-bold"
                >
                  Change Backup Folder
                </button>
                {gOAuth?.driveFolderId && (
                  <button
                    type="button"
                    onClick={() => window.api.googleOpenDriveFolderUrl(gOAuth.driveFolderId)}
                    className="px-3 py-2 bg-white hover:bg-slate-50 text-slate-700 border border-slate-300 rounded-xl text-xs font-bold"
                  >
                    Open Backup Folder
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => setShowDriveHistory((v) => !v)}
                  className="px-3 py-2 bg-white hover:bg-slate-50 text-slate-700 border border-slate-300 rounded-xl text-xs font-bold"
                >
                  {showDriveHistory ? 'Hide History' : 'View Backup History'}
                </button>
              </>
            )}
          </div>

          {gOAuth?.connected && (
            <div className="p-3 bg-slate-50 border border-slate-200 rounded-xl grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2 text-[11px]">
              <div><span className="font-semibold text-slate-500">Account:</span> <span className="font-bold text-slate-800">{gOAuth.user?.email}</span></div>
              <div><span className="font-semibold text-slate-500">School:</span> <span className="font-bold text-slate-800">{gOAuth.schoolName || 'Main School'}</span></div>
              <div>
                <span className="font-semibold text-slate-500">Drive Folder:</span>{' '}
                {gOAuth.driveFolderId ? (
                  <span className="font-bold text-emerald-700">{gOAuth.driveFolderName || 'Selected'} <span className="font-mono text-[10px] text-slate-500">({gOAuth.driveFolderId})</span></span>
                ) : (
                  <span className="font-bold text-amber-700">Not selected — click Change Backup Folder</span>
                )}
              </div>
              <div><span className="font-semibold text-slate-500">Local DB:</span> <span className="font-mono text-[10px] text-slate-700">{dataFolder?.dbPath || gOAuth.localDataRoot || 'Default'}</span></div>
              <div><span className="font-semibold text-slate-500">DB Version:</span> <span className="font-mono font-bold text-slate-800">v{gOAuth.dbVersion || 1}</span> <span className="text-slate-400">• Interval: {gOAuth.autoBackupIntervalMin || 15}m</span></div>
              <div><span className="font-semibold text-slate-500">Pending Sync:</span> <span className={`font-bold ${gOAuth.pendingCloudBackup ? 'text-amber-700' : 'text-emerald-700'}`}>{gOAuth.pendingCloudBackup ? 'Yes (Queued)' : 'Up to date'}</span></div>
              <div><span className="font-semibold text-slate-500">Last Backup:</span> <span className="text-slate-700">{gOAuth.lastBackupAt ? new Date(gOAuth.lastBackupAt).toLocaleString() : 'Never'}</span></div>
              <div><span className="font-semibold text-slate-500">Last Restore:</span> <span className="text-slate-700">{gOAuth.lastRestoreAt ? new Date(gOAuth.lastRestoreAt).toLocaleString() : 'Never'}</span></div>
            </div>
          )}

          {showDriveHistory && gOAuth?.backupHistory && gOAuth.backupHistory.length > 0 && (
            <div className="p-3 bg-white border border-slate-200 rounded-xl space-y-1.5 text-[11px]">
              <div className="font-bold text-slate-700">Account Backup &amp; Restore History ({gOAuth.user?.email})</div>
              <div className="max-h-40 overflow-y-auto divide-y divide-slate-100">
                {gOAuth.backupHistory.map((h, i) => (
                  <div key={i} className="py-1 flex items-center justify-between gap-2">
                    <span className="font-semibold uppercase text-[10px] px-1.5 py-0.5 rounded bg-slate-100 text-slate-700">{h.type}</span>
                    <span className="font-mono text-slate-700 truncate flex-1">{h.fileName} (v{h.dbVersion || 1})</span>
                    <span className="text-slate-500">{h.folderName || h.folderId || ''}</span>
                    <span className="text-slate-400">{new Date(h.at).toLocaleString()}</span>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>

        {/* Config Fields */}
        <div className="grid grid-cols-1 md:grid-cols-12 gap-3 text-xs">
          <div className="md:col-span-4">
            <label className="block font-bold text-slate-700 mb-1">Branch Label</label>
            <input
              value={gOAuth?.branchName ?? 'Main Branch'}
              onChange={(e) => setGOAuth((prev) => (prev ? { ...prev, branchName: e.target.value } : prev))}
              onBlur={() => gOAuth && window.api.googleAuthSaveConfig({ branchName: gOAuth.branchName }).then(setGOAuth)}
              placeholder="e.g. Main Branch"
              className="w-full px-3 py-1.5 border border-slate-300 rounded-lg bg-white font-semibold"
            />
          </div>
          <div className="md:col-span-8">
            <label className="block font-bold text-slate-700 mb-1">
              Authorized Gmail Whitelist for Login <span className="font-normal text-slate-400">(optional, comma-separated; leave blank to allow any Google account)</span>
            </label>
            <input
              value={gOAuth?.allowedEmails ?? ''}
              onChange={(e) => setGOAuth((prev) => (prev ? { ...prev, allowedEmails: e.target.value } : prev))}
              onBlur={() => gOAuth && window.api.googleAuthSaveConfig({ allowedEmails: gOAuth.allowedEmails }).then(setGOAuth)}
              placeholder="e.g. principal@gmail.com, accountant@gmail.com"
              className="w-full px-3 py-1.5 border border-slate-300 rounded-lg bg-white font-mono text-[11px]"
            />
          </div>
        </div>

        {/* Cloud Backup List for Restore */}
        {driveBackups.length > 0 && (
          <div className="border border-slate-200 rounded-xl overflow-hidden">
            <div className="bg-slate-50 px-3 py-2 text-xs font-bold text-slate-700 flex items-center justify-between border-b border-slate-200">
              <span>Google Drive Backups ({driveBackups.length})</span>
              <button
                type="button"
                onClick={() => setDriveBackups([])}
                className="text-slate-400 hover:text-slate-600 text-[11px]"
              >
                Hide
              </button>
            </div>
            <div className="divide-y divide-slate-100 max-h-56 overflow-y-auto">
              {driveBackups.map((f) => (
                <div key={f.id} className="px-3 py-2 flex items-center justify-between gap-2 text-xs hover:bg-slate-50">
                  <div className="min-w-0">
                    <div className="font-mono font-semibold text-slate-800 truncate">{f.name}</div>
                    <div className="text-[11px] text-slate-500">
                      {f.modifiedTime ? new Date(f.modifiedTime).toLocaleString() : ''}
                      {f.size ? ` • ${Math.round(f.size / 1024)} KB` : ''}
                    </div>
                  </div>
                  <button
                    type="button"
                    disabled={restoringDriveId === f.id}
                    onClick={async () => {
                      if (!confirm(`Restore database from Google Drive "${f.name}"? A local safety copy of your current database will be saved first.`)) return;
                      setRestoringDriveId(f.id);
                      try {
                        const res = await window.api.googleDriveRestoreBackup(f.id);
                        if (res?.ok) {
                          showToast('Database restored from Google Drive! Reloading...', 'success');
                          setTimeout(() => window.location.reload(), 900);
                        }
                      } catch (err: any) {
                        showToast(err?.message || 'Restore failed.', 'error');
                      } finally {
                        setRestoringDriveId(null);
                      }
                    }}
                    className="px-3 py-1 bg-amber-600 hover:bg-amber-700 disabled:opacity-60 text-white rounded-lg font-bold text-[11px] shrink-0"
                  >
                    {restoringDriveId === f.id ? 'Restoring...' : 'Restore'}
                  </button>
                </div>
              ))}
            </div>
          </div>
        )}

        {/* Options & Status Footer */}
        <div className="flex flex-wrap items-center justify-between gap-3 pt-2 border-t border-slate-100 text-xs">
          <label className="flex items-center gap-2 font-semibold text-slate-700 cursor-pointer">
            <input
              type="checkbox"
              checked={gOAuth?.autoBackupOnClose !== false}
              onChange={async (e) => {
                const next = await window.api.googleAuthSaveConfig({ autoBackupOnClose: e.target.checked });
                setGOAuth(next);
                showToast(e.target.checked ? 'Auto-backup to Google Drive on app close enabled.' : 'Auto-backup on app close disabled.', 'info');
              }}
              className="rounded border-slate-300"
            />
            Automatically back up to Google Drive when closing the app
          </label>
          <div className="text-[11px] font-mono text-slate-600">
            {gOAuth?.lastStatus === 'error' ? (
              <span className="text-red-600 font-sans font-bold">Last backup error: {gOAuth.lastError}</span>
            ) : gOAuth?.lastBackupAt ? (
              <span>
                <strong className="font-sans text-emerald-700">Last cloud backup:</strong>{' '}
                {new Date(gOAuth.lastBackupAt).toLocaleString()}
                {gOAuth.lastBackupSize ? ` (${Math.round(gOAuth.lastBackupSize / 1024)} KB)` : ''}
              </span>
            ) : (
              <span className="font-sans text-slate-400">No Google Drive cloud backup yet</span>
            )}
          </div>
        </div>
      </div>
      </div>
      )}

      {/* Account & Password / Login Screen Security Card */}
      {settingsTab === 'security' && (
      <div className="space-y-5">
        <div className="bg-white rounded-2xl border border-slate-200 shadow-sm p-5 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 pb-3">
            <div className="flex items-center gap-3">
              <div className="w-10 h-10 rounded-xl bg-indigo-50 border border-indigo-200 flex items-center justify-center text-indigo-600 shrink-0">
                <User className="w-5 h-5" />
              </div>
              <div>
                <h2 className="font-bold text-slate-800 text-sm">Change Login Username &amp; Password / PIN</h2>
                <p className="text-xs text-slate-500">
                  Used on the Login Screen and to confirm sensitive actions like wiping data.
                </p>
              </div>
            </div>
            <label className="flex items-center gap-2 text-xs font-bold text-slate-700 bg-slate-50 border border-slate-200 px-3 py-2 rounded-xl cursor-pointer">
              <input
                type="checkbox"
                checked={loginRequired}
                onChange={(e) => {
                  const v = e.target.checked;
                  setLoginRequired(v);
                  try {
                    localStorage.setItem('smp_login_required', v ? '1' : '0');
                  } catch {}
                  showToast(v ? 'Login screen enabled on startup.' : 'Login screen disabled on startup.', 'success');
                }}
                className="w-4 h-4 accent-indigo-600 rounded"
              />
              Require Login Screen on Startup
            </label>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs">
            <div>
              <label className="block font-bold text-slate-700 mb-1">Username</label>
              <input
                type="text"
                value={newUsername}
                onChange={(e) => setNewUsername(e.target.value)}
                placeholder="Admin"
                className="w-full px-3 py-2 border border-slate-300 rounded-xl"
              />
            </div>
            <div>
              <label className="block font-bold text-slate-700 mb-1">New Password / PIN</label>
              <div className="relative">
                <input
                  type={showCredPass ? 'text' : 'password'}
                  value={newPassword}
                  onChange={(e) => setNewPassword(e.target.value)}
                  placeholder="Enter new password or PIN"
                  className="w-full pl-3 pr-9 py-2 border border-slate-300 rounded-xl font-mono"
                />
                <button
                  type="button"
                  onClick={() => setShowCredPass((v) => !v)}
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600"
                >
                  {showCredPass ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                </button>
              </div>
            </div>
            <div>
              <label className="block font-bold text-slate-700 mb-1">Confirm Password / PIN</label>
              <input
                type={showCredPass ? 'text' : 'password'}
                value={confirmPassword}
                onChange={(e) => setConfirmPassword(e.target.value)}
                placeholder="Re-enter password or PIN"
                className="w-full px-3 py-2 border border-slate-300 rounded-xl font-mono"
              />
            </div>
          </div>

          <div className="flex items-center justify-between flex-wrap gap-2">
            <span className="text-[11px] text-slate-500">
              Current Username: <strong>{settings.admin_name || 'Admin'}</strong>
            </span>
            <button
              type="button"
              onClick={async () => {
                const u = newUsername.trim();
                const p = newPassword.trim();
                if (!u) {
                  showToast('Username cannot be empty.', 'error');
                  return;
                }
                if (!p) {
                  showToast('Password / PIN cannot be empty.', 'error');
                  return;
                }
                if (p !== confirmPassword.trim()) {
                  showToast('New Password and Confirm Password do not match.', 'error');
                  return;
                }
                const next = { ...settings, admin_name: u, security_pin: p };
                setSettings(next);
                await window.api.updateSettings(next);
                await window.api.googleAuthSaveConfig?.({ offlineCredsConfigured: true }).catch(() => {});
                try {
                  localStorage.setItem('smp_remembered_user', u);
                  localStorage.setItem('smp_offline_creds_set', '1');
                } catch {}
                window.dispatchEvent(new CustomEvent('app:branding-updated', { detail: next }));
                showToast('Login Username & Password updated!', 'success');
              }}
              className="px-4 py-2 bg-indigo-600 hover:bg-indigo-700 text-white rounded-xl text-xs font-bold flex items-center gap-1.5 shadow-sm"
            >
              <Save className="w-3.5 h-3.5" /> Save Username &amp; Password
            </button>
          </div>
        </div>

        <div className="bg-white rounded-2xl border border-red-200 shadow-sm p-5 space-y-3">
          <h2 className="font-bold text-slate-800 text-sm">Database Migration &amp; Danger Zone</h2>
          <p className="text-xs text-slate-500">
            Re-import legacy FoxPro .DBF files or permanently wipe operational records (requires your Security PIN).
          </p>
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              onClick={handleReimport}
              className="px-4 py-2 bg-slate-900 hover:bg-slate-800 text-white rounded-xl text-xs font-semibold inline-flex items-center gap-2"
            >
              <Database className="w-4 h-4" /> Re-import from .DBF Folder
            </button>
            <button
              type="button"
              onClick={() => { setWipePin(''); setWipeError(''); setWipeModalOpen(true); }}
              className="px-4 py-2 bg-red-600 hover:bg-red-700 text-white rounded-xl text-xs font-semibold inline-flex items-center gap-2"
            >
              <Trash2 className="w-4 h-4" /> Remove All Data (PIN Required)
            </button>
          </div>
        </div>
      </div>
      )}

      {/* InfinityFree Web Portal Card */}
      {settingsTab === 'portal' && (
      <div className="bg-white rounded-2xl border border-slate-200 shadow-sm p-5 space-y-4">

        <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-cyan-50 border border-cyan-200 flex items-center justify-center text-cyan-600 shrink-0">
              <Globe className="w-5 h-5" />
            </div>
            <div>
              <h2 className="font-bold text-slate-800 text-sm">Teacher &amp; Parent Web Portal</h2>
              <p className="text-xs text-slate-500">
                Sync student fees, results &amp; pull teacher daily attendance from your online portal.
              </p>
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            {infinityCfg.lastSyncedAt && (
              <span className="text-[11px] font-semibold text-emerald-700 bg-emerald-50 border border-emerald-200 px-2.5 py-1 rounded-full">
                Last Synced: {new Date(infinityCfg.lastSyncedAt).toLocaleString()}
              </span>
            )}
            <button
              type="button"
              onClick={() => window.open('https://schoolmanagementpro.rf.gd', '_blank')}
              className="px-3.5 py-2 bg-slate-800 hover:bg-slate-900 text-white rounded-xl text-xs font-bold flex items-center gap-1.5"
            >
              <Globe className="w-3.5 h-3.5 text-cyan-300" /> Open Portal
            </button>
            <button
              type="button"
              disabled={syncingPortal}
              onClick={async () => {
                setSyncingPortal(true);
                try {
                  const res = await window.api.deployInfinitySync();
                  if (res?.config) setInfinityCfg(res.config);
                  showToast(`Portal synced (${res?.studentCount || 0} students)!`, 'success');
                } catch (err: any) {
                  showToast(err?.message || 'Portal sync failed.', 'error');
                } finally {
                  setSyncingPortal(false);
                }
              }}
              className="px-3.5 py-2 bg-cyan-600 hover:bg-cyan-700 disabled:opacity-60 text-white rounded-xl text-xs font-bold flex items-center gap-1.5"
            >
              <Upload className="w-3.5 h-3.5" /> {syncingPortal ? 'Syncing...' : 'Sync Portal Now'}
            </button>
            <button
              type="button"
              disabled={pullingAtt}
              onClick={async () => {
                setPullingAtt(true);
                try {
                  const res = await window.api.pullInfinityAttendance();
                  showToast(res?.message || `Imported ${res?.imported || 0} attendance records.`, 'success');
                } catch (err: any) {
                  showToast(err?.message || 'Could not pull teacher attendance.', 'error');
                } finally {
                  setPullingAtt(false);
                }
              }}
              className="px-3.5 py-2 bg-emerald-600 hover:bg-emerald-700 disabled:opacity-60 text-white rounded-xl text-xs font-bold flex items-center gap-1.5"
            >
              <Download className="w-3.5 h-3.5" /> {pullingAtt ? 'Pulling...' : 'Pull Teacher Attendance'}
            </button>
          </div>
        </div>
      </div>
      )}

      {/* Theme & Responsive Font Size Card */}
      {settingsTab === 'appearance' && (
      <div className="bg-white rounded-2xl border border-slate-200 shadow-sm p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 pb-3">
          <div className="flex items-center gap-2">
            <Palette className="w-5 h-5 text-indigo-600" />
            <div>
              <h2 className="font-bold text-slate-800 text-sm">Software Theme &amp; Font Size</h2>
              <p className="text-xs text-slate-500">Applies across all tabs, tables, and separate windows (printouts remain crisp black-on-white)</p>
            </div>
          </div>
          <div className="flex items-center gap-1.5 bg-slate-100 p-1 rounded-xl">
            {FONT_OPTIONS.map((f) => (
              <button
                key={f.id}
                type="button"
                onClick={() => changeFont(f.id)}
                className={`px-3 py-1.5 rounded-lg text-xs font-bold transition ${
                  activeFont === f.id ? 'bg-indigo-600 text-white shadow-sm' : 'text-slate-700 hover:bg-white'
                }`}
              >
                {f.label} ({f.px})
              </button>
            ))}
          </div>
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
          {THEME_OPTIONS.map((t) => {
            const isSel = activeTheme === t.id;
            return (
              <button
                key={t.id}
                type="button"
                onClick={() => changeTheme(t.id)}
                className={`p-3 rounded-xl border-2 text-left transition ${
                  isSel ? 'border-indigo-600 bg-indigo-50/40 shadow-sm' : 'border-slate-200 hover:border-slate-300'
                }`}
              >
                <div className="flex items-center gap-2 mb-2">
                  <div className="w-8 h-6 rounded border border-slate-300 flex overflow-hidden shrink-0">
                    <span className="w-2.5 h-full" style={{ backgroundColor: t.previewSidebar }} />
                    <span className="flex-1 h-full flex items-end justify-end p-0.5" style={{ backgroundColor: t.previewBg }}>
                      <span className="w-2 h-2 rounded-full" style={{ backgroundColor: t.previewAccent }} />
                    </span>
                  </div>
                  <span className="font-bold text-xs text-slate-900">{t.name}</span>
                  {isSel && <Check className="w-3.5 h-3.5 text-indigo-600 ml-auto" />}
                </div>
                <p className="text-[11px] text-slate-500 leading-snug">{t.desc}</p>
              </button>
            );
          })}
        </div>
      </div>
      )}

      {/* Fee Voucher / Challan Template Card */}
      {settingsTab === 'appearance' && (
      <div className="bg-white rounded-2xl border border-slate-200 shadow-sm p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 pb-3">
          <div className="flex items-center gap-2">
            <FileText className="w-5 h-5 text-indigo-600" />
            <div>
              <h2 className="font-bold text-slate-800 text-sm">Fee Voucher / Challan Template</h2>
              <p className="text-xs text-slate-500">Choose from Pakistani &amp; International school voucher designs (applies to Make Fee Bill &amp; Fee Collection)</p>
            </div>
          </div>
          <span className="px-2.5 py-1 rounded-lg bg-indigo-50 border border-indigo-200 text-indigo-700 text-xs font-bold">
            Active: {VOUCHER_TEMPLATES.find((t) => t.id === (billSettings?.voucher_template || 'classic'))?.name}
          </span>
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3">
          {VOUCHER_TEMPLATES.map((tpl) => {
            const isSel = (billSettings?.voucher_template || 'classic') === tpl.id;
            return (
              <button
                key={tpl.id}
                type="button"
                onClick={() => selectVoucherTemplate(tpl.id)}
                className={`p-3 rounded-xl border-2 text-left transition flex flex-col gap-2 ${
                  isSel ? 'border-indigo-600 bg-indigo-50/40 shadow-sm' : 'border-slate-200 hover:border-slate-300'
                }`}
              >
                {/* Mini Voucher Preview */}
                <div className="w-full rounded-md overflow-hidden border bg-white text-[8px]" style={{ borderColor: tpl.borderColor }}>
                  <div className="px-2 py-1 font-bold flex items-center justify-between" style={{ backgroundColor: tpl.headerBg, color: tpl.headerText, borderBottom: `1px solid ${tpl.borderColor}` }}>
                    <span className="truncate">SCHOOL NAME</span>
                    <span className="px-1 rounded text-[7px]" style={{ backgroundColor: tpl.badgeBg, color: tpl.badgeText }}>COPY</span>
                  </div>
                  <div className="p-1.5 space-y-1">
                    <div className="h-1.5 rounded w-3/4" style={{ backgroundColor: tpl.accentBg, border: `1px solid ${tpl.borderColor}` }} />
                    <div className="h-1.5 rounded w-full" style={{ backgroundColor: tpl.tableStripe }} />
                    <div className="px-1 py-0.5 rounded font-bold text-right" style={{ backgroundColor: tpl.totalBg, color: tpl.totalText }}>
                      Total: 6,500
                    </div>
                  </div>
                </div>
                <div className="flex items-start justify-between gap-1">
                  <div>
                    <div className="font-bold text-xs text-slate-900 leading-tight">{tpl.name}</div>
                    <span className="inline-block mt-1 px-1.5 py-0.5 rounded bg-slate-100 text-slate-600 text-[10px] font-semibold">
                      {tpl.regionTag}
                    </span>
                  </div>
                  {isSel && <Check className="w-4 h-4 text-indigo-600 shrink-0" />}
                </div>
                <p className="text-[11px] text-slate-500 leading-snug">{tpl.description}</p>
              </button>
            );
          })}
        </div>
      </div>
      )}

      {settingsTab === 'school' && (
      <form onSubmit={handleSaveSettings} className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {/* Left: Institution Profile & Administrator */}
        <div className="bg-white rounded-2xl border border-slate-200 shadow-sm p-6 space-y-4">
          <h2 className="font-bold text-slate-800">Institution Profile &amp; Administrator</h2>
          <div>
            <label className="block text-xs font-medium text-slate-600 mb-1">School Name</label>
            <input
              type="text"
              value={settings.school_name}
              onChange={(e) => setSettings({ ...settings, school_name: e.target.value })}
              className="w-full px-3 py-2 text-sm border border-slate-200 rounded-xl"
            />
          </div>
          <div className="grid grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-medium text-slate-600 mb-1">Administrator / Handling Name</label>
              <input
                type="text"
                value={settings.admin_name || 'Admin'}
                onChange={(e) => setSettings({ ...settings, admin_name: e.target.value })}
                placeholder="e.g. Admin / Maryam Zaheer"
                className="w-full px-3 py-2 text-sm border border-slate-200 rounded-xl"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-600 mb-1">Principal Name</label>
              <input
                type="text"
                value={settings.principal_name || ''}
                onChange={(e) => setSettings({ ...settings, principal_name: e.target.value })}
                placeholder="Printed under Principal's Signature"
                className="w-full px-3 py-2 text-sm border border-slate-200 rounded-xl"
              />
            </div>
          </div>
          <div className="grid grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-medium text-slate-600 mb-1">Academic Session</label>
              <input
                type="text"
                value={settings.session}
                onChange={(e) => setSettings({ ...settings, session: e.target.value })}
                className="w-full px-3 py-2 text-sm border border-slate-200 rounded-xl"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-600 mb-1">Currency</label>
              <input
                type="text"
                value={settings.currency}
                onChange={(e) => setSettings({ ...settings, currency: e.target.value })}
                className="w-full px-3 py-2 text-sm border border-slate-200 rounded-xl"
              />
            </div>
          </div>
          <div className="grid grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-medium text-slate-600 mb-1">Phone</label>
              <input
                type="text"
                value={settings.phone}
                onChange={(e) => setSettings({ ...settings, phone: e.target.value })}
                className="w-full px-3 py-2 text-sm border border-slate-200 rounded-xl"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-600 mb-1">Email</label>
              <input
                type="email"
                value={settings.email || ''}
                onChange={(e) => setSettings({ ...settings, email: e.target.value })}
                className="w-full px-3 py-2 text-sm border border-slate-200 rounded-xl"
              />
            </div>
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-600 mb-1">Address</label>
            <input
              type="text"
              value={settings.address}
              onChange={(e) => setSettings({ ...settings, address: e.target.value })}
              className="w-full px-3 py-2 text-sm border border-slate-200 rounded-xl"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-600 mb-1">Data Wipe Security PIN (Default: 1234)</label>
            <input
              type="password"
              value={settings.security_pin || '1234'}
              onChange={(e) => setSettings({ ...settings, security_pin: e.target.value })}
              placeholder="Enter 4-6 digit Security PIN"
              className="w-full px-3 py-2 text-sm border border-slate-200 rounded-xl font-mono"
            />
          </div>

          <button
            type="submit"
            className="px-5 py-2.5 bg-blue-600 hover:bg-blue-700 text-white rounded-xl text-sm font-semibold inline-flex items-center gap-2 shadow-sm"
          >
            <Save className="w-4 h-4" /> Save Settings &amp; Branding
          </button>

          <div className="pt-4 border-t border-slate-200 space-y-3">
            <h3 className="font-semibold text-sm text-slate-800">FoxPro DBF Migration &amp; Data Reset</h3>
            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                onClick={handleReimport}
                className="px-4 py-2 bg-slate-900 hover:bg-slate-800 text-white rounded-xl text-xs font-semibold inline-flex items-center gap-2"
              >
                <Database className="w-4 h-4" /> Re-import from .DBF Folder
              </button>
              <button
                type="button"
                onClick={() => { setWipePin(''); setWipeError(''); setWipeModalOpen(true); }}
                className="px-4 py-2 bg-red-600 hover:bg-red-700 text-white rounded-xl text-xs font-semibold inline-flex items-center gap-2"
              >
                <Trash2 className="w-4 h-4" /> Remove All Data (PIN Required)
              </button>
            </div>
          </div>
        </div>

        {/* Right: Logo, Stamp, Signature & Live Voucher Preview + Visual Editor */}
        <div className="bg-white rounded-2xl border border-slate-200 shadow-sm p-6 space-y-4">
          <div className="flex items-center justify-between">
            <div>
              <h2 className="font-bold text-slate-800">Logo, Stamp, Signature &amp; Voucher Elements</h2>
              <p className="text-xs text-slate-500">Upload, edit size/width visually, and see live Fee Voucher preview</p>
            </div>
            <button
              type="submit"
              className="px-3.5 py-1.5 bg-emerald-600 hover:bg-emerald-700 text-white rounded-lg text-xs font-bold inline-flex items-center gap-1.5"
            >
              <Save className="w-3.5 h-3.5" /> Save All
            </button>
          </div>

          <VoucherBrandingPreviewAndEditor
            settings={settings}
            billSettings={billSettings}
            onChangeSettings={setSettings}
            onImageUpload={handleImageUpload}
          />
        </div>
      </form>
      )}

      {wipeModalOpen && (
        <div className="fixed inset-0 bg-slate-900/60 flex items-center justify-center z-50 p-4">
          <form onSubmit={handleWipeAllData} className="bg-white rounded-2xl border border-red-200 shadow-2xl w-full max-w-md p-5 space-y-4">
            <div className="flex items-center justify-between border-b pb-3">
              <div className="flex items-center gap-2 text-red-700 font-bold text-sm">
                <ShieldAlert className="w-5 h-5" /> Remove All Operational Data
              </div>
              <button type="button" onClick={() => setWipeModalOpen(false)} className="text-slate-400 hover:text-slate-700">
                <X className="w-4 h-4" />
              </button>
            </div>
            <p className="text-xs text-slate-600 leading-relaxed">
              This will permanently remove all <strong>Students, Student Photos, Fee Bills, Fee Transactions, Attendance, Exams, Certificates, Staff, Expenses &amp; Book POS Sales</strong>.
              Your <strong>Classes, Define Fee rates &amp; School Branding</strong> will be kept.
            </p>
            <div>
              <label className="block text-xs font-bold text-slate-800 mb-1 flex items-center gap-1">
                <Lock className="w-3.5 h-3.5 text-red-600" /> Enter Security PIN to Confirm Delete
              </label>
              <input
                type="password"
                autoFocus
                value={wipePin}
                onChange={(e) => { setWipePin(e.target.value); setWipeError(''); }}
                placeholder="Enter Security PIN (default: 1234)"
                className="w-full px-3 py-2 border border-slate-300 rounded-xl text-sm font-mono"
              />
              {wipeError && <p className="text-xs text-red-600 font-semibold mt-1">{wipeError}</p>}
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setWipeModalOpen(false)}
                className="px-4 py-2 border border-slate-300 rounded-xl text-xs font-semibold"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={wiping}
                className="px-4 py-2 bg-red-600 hover:bg-red-700 disabled:opacity-50 text-white rounded-xl text-xs font-bold"
              >
                {wiping ? 'Removing...' : 'Verify PIN & Delete All Data'}
              </button>
            </div>
          </form>
        </div>
      )}
      <GoogleAccountSetupModal
        open={setupModalOpen}
        state={gOAuth}
        initialMode={setupModalMode}
        onClose={() => setSetupModalOpen(false)}
        onCompleted={async (nextState, message, shouldReload) => {
          setGOAuth(nextState);
          setSetupModalOpen(false);
          const dfInfo = await window.api.getDataFolder?.();
          if (dfInfo) setDataFolder(dfInfo);
          showToast(message, 'success');
          if (shouldReload) {
            setTimeout(() => window.location.reload(), 600);
          }
        }}
      />
    </div>
  );
};

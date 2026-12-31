import React, { useEffect, useState } from 'react';
import {
  Eye, EyeOff, Shield, User, Usb, RefreshCw, FolderOpen, FileKey,
  AlertTriangle, CheckCircle2, KeyRound, Database, Lock,
} from 'lucide-react';
import { SchoolSettings } from '../types';

interface LoginScreenProps {
  branding: SchoolSettings | null;
  onUnlock: (username: string) => void;
}

export const LoginScreen: React.FC<LoginScreenProps> = ({ branding, onUnlock }) => {
  const [authStatus, setAuthStatus] = useState<any>(null);
  const [usbInfo, setUsbInfo] = useState<any>(null);
  const [checkingUsb, setCheckingUsb] = useState(true);

  const [username, setUsername] = useState(() => {
    try { return localStorage.getItem('smp_remembered_user') || 'admin'; } catch { return 'admin'; }
  });
  const [password, setPassword] = useState('');
  const [rememberMe, setRememberMe] = useState(true);
  const [showPass, setShowPass] = useState(false);
  const [error, setError] = useState('');
  const [infoMsg, setInfoMsg] = useState('');
  const [submitting, setSubmitting] = useState(false);

  // Mode: 'login' | 'wizard' | 'bootstrap_admin' | 'emergency' | 'register_usb' | 'restore_file' | 'conflict'
  const [mode, setMode] = useState<'login' | 'wizard' | 'bootstrap_admin' | 'emergency' | 'register_usb' | 'restore_file' | 'conflict'>('login');
  const [wizardTab, setWizardTab] = useState<'new' | 'restore'>('new');

  // Setup / Bootstrap / Emergency / Register USB fields
  const [schoolName, setSchoolName] = useState(branding?.school_name || 'School Management Pro');
  const [adminUser, setAdminUser] = useState('admin');
  const [adminDisplay, setAdminDisplay] = useState('Administrator');
  const [adminPass, setAdminPass] = useState('');
  const [recoveryPass, setRecoveryPass] = useState('');
  const [selectedUsbFolder, setSelectedUsbFolder] = useState('');
  const [selectedUsbRoot, setSelectedUsbRoot] = useState('');
  const [selectedBackupFile, setSelectedBackupFile] = useState('');
  const [conflictData, setConflictData] = useState<any>(null);

  const refreshStatusAndUsb = async () => {
    setCheckingUsb(true);
    try {
      const timeout = new Promise<null>((resolve) => setTimeout(() => resolve(null), 5000));
      const [st, usb] = await Promise.all([
        Promise.race([window.api.localAuthStatus(), timeout]),
        Promise.race([window.api.usbSyncDetect(), timeout]),
      ]);
      if (st) {
        setAuthStatus(st);
        if (st.schoolName) setSchoolName(st.schoolName);
        if (!st.hasSchoolData && !st.hasUsers) {
          setMode('wizard');
        } else if (st.hasSchoolData && !st.hasUsers) {
          setMode('bootstrap_admin');
        }
      }
      if (usb) setUsbInfo(usb);
    } catch (err: any) {
      setError(err?.message || 'Could not check local database or USB status.');
    } finally {
      setCheckingUsb(false);
    }
  };

  useEffect(() => {
    refreshStatusAndUsb();
  }, []);

  const isUsbVerified = usbInfo?.status === 'registered_usb_detected';
  const usbNotRequiredYet = !authStatus?.syncState?.usbRegistrationId;

  const finishUnlock = (uname: string, isEmergency = false) => {
    try {
      if (rememberMe) localStorage.setItem('smp_remembered_user', uname);
      else localStorage.removeItem('smp_remembered_user');
      if (isEmergency) sessionStorage.setItem('smp_emergency_session', '1');
      else sessionStorage.removeItem('smp_emergency_session');
    } catch {}
    onUnlock(uname);
  };

  const handleNormalLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setInfoMsg('');
    if (!isUsbVerified && !usbNotRequiredYet) {
      setError('Please connect your registered USB backup device to continue, or use Emergency Administrator Access.');
      return;
    }
    setSubmitting(true);
    try {
      const res = await window.api.localAuthLogin({ username, password });
      if (!res?.ok || !res.user) {
        setError(res?.error || 'Invalid username or password.');
        return;
      }
      if (isUsbVerified) {
        const syncRes = await window.api.usbSyncSyncNow({ operator: res.user.username });
        if (syncRes?.conflict) {
          setConflictData(syncRes);
          setMode('conflict');
          return;
        }
        if (syncRes?.message) setInfoMsg(syncRes.message);
      }
      finishUnlock(res.user.displayName || res.user.username, false);
    } catch (err: any) {
      setError(err?.message || 'Login failed.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleEmergencyLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setSubmitting(true);
    try {
      const res = await window.api.localAuthEmergencyLogin({ username, password, recoveryPassword: recoveryPass });
      if (!res?.ok || !res.user) {
        setError(res?.error || 'Emergency administrator authentication failed.');
        return;
      }
      finishUnlock(res.user.displayName || res.user.username, true);
    } catch (err: any) {
      setError(err?.message || 'Emergency access failed.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleBootstrapAdmin = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setSubmitting(true);
    try {
      await window.api.localAuthBootstrapAdmin({ username: adminUser, displayName: adminDisplay, password: adminPass });
      if (selectedUsbFolder && recoveryPass) {
        await window.api.usbSyncRegisterUsb({
          driveRoot: selectedUsbRoot,
          folderPath: selectedUsbFolder,
          recoveryPassword: recoveryPass,
          operator: adminUser,
        });
      }
      setUsername(adminUser);
      setMode('login');
      await refreshStatusAndUsb();
      setInfoMsg('Administrator account created on your existing school database. You can now log in.');
    } catch (err: any) {
      setError(err?.message || 'Could not create administrator account.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleCreateNewSchool = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setSubmitting(true);
    try {
      await window.api.localAuthCreateNewSchool({
        schoolName,
        adminUsername: adminUser,
        adminDisplayName: adminDisplay,
        adminPassword: adminPass,
        recoveryPassword: recoveryPass,
        usbDriveRoot: selectedUsbRoot,
        usbFolderPath: selectedUsbFolder,
      });
      setUsername(adminUser);
      setMode('login');
      await refreshStatusAndUsb();
      setInfoMsg('School database initialized & USB registered. Please sign in.');
    } catch (err: any) {
      setError(err?.message || 'Could not create new school.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleRestoreFromFile = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    if (!selectedBackupFile || !recoveryPass) {
      setError('Select an encrypted backup file and enter your backup recovery password.');
      return;
    }
    setSubmitting(true);
    try {
      await window.api.localAuthRestoreExistingSchool({
        backupFilePath: selectedBackupFile,
        recoveryPassword: recoveryPass,
      });
      setMode('login');
      await refreshStatusAndUsb();
      setInfoMsg('School database restored & verified! Please log in with your school username and password.');
    } catch (err: any) {
      setError(err?.message || 'Failed to decrypt or restore backup.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleRegisterUsb = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    if (!selectedUsbFolder || !recoveryPass) {
      setError('Please select a USB folder and enter a backup recovery password.');
      return;
    }
    setSubmitting(true);
    try {
      const res = await window.api.usbSyncRegisterUsb({
        driveRoot: selectedUsbRoot,
        folderPath: selectedUsbFolder,
        recoveryPassword: recoveryPass,
        isReplacement: Boolean(authStatus?.syncState?.usbRegistrationId),
        operator: username || 'Admin',
      });
      setMode('login');
      await refreshStatusAndUsb();
      setInfoMsg(res?.message || 'USB registered successfully.');
    } catch (err: any) {
      setError(err?.message || 'Could not register USB.');
    } finally {
      setSubmitting(false);
    }
  };

  const usbStatusBadge = () => {
    if (checkingUsb) return <span className="text-sky-700 bg-sky-50 border border-sky-200 px-2 py-0.5 rounded-full font-bold">Checking USB...</span>;
    switch (usbInfo?.status) {
      case 'registered_usb_detected':
        return <span className="text-emerald-700 bg-emerald-50 border border-emerald-200 px-2 py-0.5 rounded-full font-bold">Registered USB Connected ({usbInfo.drive?.driveLetter})</span>;
      case 'adoptable_usb_detected':
        return <span className="text-sky-700 bg-sky-50 border border-sky-200 px-2 py-0.5 rounded-full font-bold">School USB Found ({usbInfo.drive?.driveLetter}) — Adopt</span>;
      case 'usb_id_mismatch':
        return <span className="text-amber-700 bg-amber-50 border border-amber-200 px-2 py-0.5 rounded-full font-bold">USB ID Mismatch ({usbInfo.drive?.driveLetter})</span>;
      case 'usb_revoked':
        return <span className="text-red-700 bg-red-50 border border-red-200 px-2 py-0.5 rounded-full font-bold">Revoked / Old USB</span>;
      case 'backup_folder_missing':
        return <span className="text-amber-700 bg-amber-50 border border-amber-200 px-2 py-0.5 rounded-full font-bold">USB Folder Missing</span>;
      case 'unknown_usb_detected':
        return <span className="text-amber-700 bg-amber-50 border border-amber-200 px-2 py-0.5 rounded-full font-bold">Unknown USB Detected</span>;
      case 'usb_not_registered':
        return <span className="text-slate-700 bg-slate-100 border border-slate-300 px-2 py-0.5 rounded-full font-bold">No USB Registered Yet</span>;
      default:
        return <span className="text-rose-700 bg-rose-50 border border-rose-200 px-2 py-0.5 rounded-full font-bold">USB Not Connected</span>;
    }
  };

  return (
    <div className="min-h-screen bg-gradient-to-br from-slate-900 via-slate-800 to-blue-950 flex items-center justify-center p-4">
      <div className="bg-white rounded-2xl shadow-2xl border border-slate-200 max-w-2xl w-full overflow-hidden">
        {/* Header */}
        <div className="bg-slate-900 text-white px-6 py-4 flex items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-sky-500/20 border border-sky-400/30 flex items-center justify-center text-sky-300">
              <Shield className="w-5 h-5" />
            </div>
            <div>
              <h1 className="text-base font-extrabold tracking-tight">{authStatus?.schoolName || branding?.school_name || 'School Management Pro'}</h1>
              <p className="text-[11px] text-slate-300">Offline SQLite Ledger &amp; Encrypted USB Synchronization</p>
            </div>
          </div>
          <div className="text-[11px]">{usbStatusBadge()}</div>
        </div>

        <div className="p-6 space-y-4 text-xs">
          {/* Status Summary Strip */}
          <div className="p-3 bg-slate-50 border border-slate-200 rounded-xl grid grid-cols-1 sm:grid-cols-2 gap-2 text-[11px]">
            <div><span className="text-slate-500 font-semibold">Registered USB:</span> <span className="font-mono font-bold text-slate-800">{(authStatus?.syncState?.usbRegistrationId || usbInfo?.usbIdentity?.usbRegistrationId) ? (authStatus?.syncState?.usbRegistrationId || usbInfo?.usbIdentity?.usbRegistrationId).slice(0, 18) : 'Not registered'}</span></div>
            <div><span className="text-slate-500 font-semibold">Backup Folder:</span> <span className="font-mono text-slate-700">{usbInfo?.folderPath || authStatus?.syncState?.usbRelativeFolder || '—'}</span></div>
            <div><span className="text-slate-500 font-semibold">Local DB:</span> <span className="text-emerald-700 font-bold">{authStatus?.dbPath ? 'Ready (Internal SQLite)' : 'Initializing'}</span></div>
            <div><span className="text-slate-500 font-semibold">Last Sync:</span> <span className="text-slate-700">{authStatus?.syncState?.lastSyncAt ? new Date(authStatus.syncState.lastSyncAt).toLocaleString() : 'Never'}</span></div>
          </div>

          {error && (
            <div className="p-2.5 bg-red-50 border border-red-200 text-red-800 rounded-xl flex items-center gap-2 font-semibold">
              <AlertTriangle className="w-4 h-4 shrink-0" /> <span>{error}</span>
            </div>
          )}
          {infoMsg && (
            <div className="p-2.5 bg-emerald-50 border border-emerald-200 text-emerald-800 rounded-xl flex items-center gap-2 font-semibold">
              <CheckCircle2 className="w-4 h-4 shrink-0" /> <span>{infoMsg}</span>
            </div>
          )}

          {mode === 'wizard' && (
            <div className="space-y-3">
              <div className="flex gap-2">
                <button type="button" onClick={() => setWizardTab('new')} className={`flex-1 py-2 rounded-xl font-bold border ${wizardTab === 'new' ? 'bg-sky-600 text-white border-sky-600' : 'bg-slate-50 text-slate-700 border-slate-200'}`}>
                  Option A — Create New School
                </button>
                <button type="button" onClick={() => setWizardTab('restore')} className={`flex-1 py-2 rounded-xl font-bold border ${wizardTab === 'restore' ? 'bg-amber-600 text-white border-amber-600' : 'bg-slate-50 text-slate-700 border-slate-200'}`}>
                  Option B — Restore Existing School
                </button>
              </div>
              {wizardTab === 'new' ? (
                <form onSubmit={handleCreateNewSchool} className="space-y-2.5">
                  <input required value={schoolName} onChange={(e) => setSchoolName(e.target.value)} placeholder="School Name" className="w-full px-3 py-2 border border-slate-300 rounded-xl" />
                  <div className="grid grid-cols-2 gap-2">
                    <input required value={adminUser} onChange={(e) => setAdminUser(e.target.value)} placeholder="Admin Username" className="px-3 py-2 border border-slate-300 rounded-xl" />
                    <input required value={adminDisplay} onChange={(e) => setAdminDisplay(e.target.value)} placeholder="Display Name" className="px-3 py-2 border border-slate-300 rounded-xl" />
                  </div>
                  <div className="grid grid-cols-2 gap-2">
                    <input required type="password" value={adminPass} onChange={(e) => setAdminPass(e.target.value)} placeholder="Admin Login Password" className="px-3 py-2 border border-slate-300 rounded-xl" />
                    <input required type="password" value={recoveryPass} onChange={(e) => setRecoveryPass(e.target.value)} placeholder="USB Backup Recovery Password" className="px-3 py-2 border border-slate-300 rounded-xl" />
                  </div>
                  <div className="flex items-center gap-2">
                    <button type="button" onClick={async () => { const r = await window.api.usbSyncChooseFolder(); if (!r.canceled && r.folderPath) { setSelectedUsbFolder(r.folderPath); setSelectedUsbRoot(r.driveRoot || ''); } }} className="px-3 py-2 bg-slate-100 border border-slate-300 rounded-xl font-semibold flex items-center gap-1.5">
                      <FolderOpen className="w-3.5 h-3.5" /> Select USB Folder
                    </button>
                    <span className="font-mono text-[11px] text-slate-600 truncate">{selectedUsbFolder || 'Optional — can register USB after setup'}</span>
                  </div>
                  <button type="submit" disabled={submitting} className="w-full py-2.5 bg-sky-600 hover:bg-sky-700 text-white rounded-xl font-bold">
                    {submitting ? 'Creating School...' : 'Initialize School & Register USB'}
                  </button>
                </form>
              ) : (
                <form onSubmit={handleRestoreFromFile} className="space-y-2.5">
                  <div className="flex items-center gap-2">
                    <button type="button" onClick={async () => { const r = await window.api.usbSyncChooseBackupFile(); if (!r.canceled && r.filePath) setSelectedBackupFile(r.filePath); }} className="px-3 py-2 bg-slate-100 border border-slate-300 rounded-xl font-semibold flex items-center gap-1.5">
                      <FileKey className="w-3.5 h-3.5" /> Select Encrypted Backup (.enc)
                    </button>
                    <span className="font-mono text-[11px] text-slate-600 truncate">{selectedBackupFile || 'No file selected'}</span>
                  </div>
                  <input required type="password" value={recoveryPass} onChange={(e) => setRecoveryPass(e.target.value)} placeholder="Backup Recovery Password" className="w-full px-3 py-2 border border-slate-300 rounded-xl" />
                  <button type="submit" disabled={submitting} className="w-full py-2.5 bg-amber-600 hover:bg-amber-700 text-white rounded-xl font-bold">
                    {submitting ? 'Decrypting & Restoring...' : 'Restore Existing School Database'}
                  </button>
                </form>
              )}
            </div>
          )}

          {mode === 'bootstrap_admin' && (
            <form onSubmit={handleBootstrapAdmin} className="space-y-2.5 p-3 bg-sky-50 border border-sky-200 rounded-xl">
              <div className="font-bold text-sky-900 flex items-center gap-1.5">
                <Database className="w-4 h-4" /> Existing School Database Detected — Set Local Administrator Password
              </div>
              <p className="text-[11px] text-sky-800">All existing school records are preserved. Create your local administrator login and optionally register your USB drive.</p>
              <div className="grid grid-cols-2 gap-2">
                <input required value={adminUser} onChange={(e) => setAdminUser(e.target.value)} placeholder="Admin Username" className="px-3 py-2 border border-slate-300 rounded-xl bg-white" />
                <input required type="password" value={adminPass} onChange={(e) => setAdminPass(e.target.value)} placeholder="Admin Password (min 4 chars)" className="px-3 py-2 border border-slate-300 rounded-xl bg-white" />
              </div>
              <div className="flex items-center gap-2">
                <button type="button" onClick={async () => { const r = await window.api.usbSyncChooseFolder(); if (!r.canceled && r.folderPath) { setSelectedUsbFolder(r.folderPath); setSelectedUsbRoot(r.driveRoot || ''); } }} className="px-3 py-1.5 bg-white border border-slate-300 rounded-xl font-semibold">
                  Select USB Folder (Optional)
                </button>
                {selectedUsbFolder && (
                  <input type="password" value={recoveryPass} onChange={(e) => setRecoveryPass(e.target.value)} placeholder="Backup Recovery Password" className="flex-1 px-3 py-1.5 border border-slate-300 rounded-xl bg-white" />
                )}
              </div>
              <button type="submit" disabled={submitting} className="w-full py-2 bg-sky-600 hover:bg-sky-700 text-white rounded-xl font-bold">
                Save Administrator Account &amp; Continue
              </button>
            </form>
          )}

          {mode === 'login' && (usbInfo?.status === 'adoptable_usb_detected' || usbInfo?.status === 'usb_id_mismatch') && (
            <div className="p-3 bg-sky-50 border border-sky-300 rounded-xl space-y-2">
              <div className="font-bold text-sky-900">
                {usbInfo.status === 'usb_id_mismatch'
                  ? 'USB Registration ID Mismatch Detected'
                  : 'Existing Registered School USB Detected'}
              </div>
              <p className="text-[11px] text-sky-900">
                {usbInfo.status === 'usb_id_mismatch'
                  ? `This PC expects ${usbInfo.localRegistrationId}, but the connected USB has permanent ID ${usbInfo.usbIdentity?.usbRegistrationId}. Enter your recovery password to adopt this USB without overwriting either database.`
                  : `USB ID: ${usbInfo.usbIdentity?.usbRegistrationId} (${usbInfo.usbIdentity?.schoolName || 'School'}). Enter your backup recovery password to remember this USB on this computer.`}
              </p>
              <div className="flex gap-2">
                <input
                  type="password"
                  value={recoveryPass}
                  onChange={(e) => setRecoveryPass(e.target.value)}
                  placeholder="Backup Recovery Password"
                  className="flex-1 px-3 py-1.5 border border-slate-300 rounded-lg bg-white"
                />
                <button
                  type="button"
                  disabled={submitting || !recoveryPass}
                  onClick={async () => {
                    setError('');
                    setSubmitting(true);
                    try {
                      const res = await window.api.usbSyncAdoptUsb({
                        driveRoot: usbInfo.drive?.rootPath,
                        folderPath: usbInfo.folderPath,
                        recoveryPassword: recoveryPass,
                        operator: username || 'Admin',
                      });
                      setRecoveryPass('');
                      setInfoMsg(res?.message || 'USB adopted on this computer.');
                      await refreshStatusAndUsb();
                    } catch (err: any) {
                      setError(err?.message || 'Could not adopt USB.');
                    } finally {
                      setSubmitting(false);
                    }
                  }}
                  className="px-3 py-1.5 bg-sky-600 hover:bg-sky-700 disabled:opacity-50 text-white rounded-lg font-bold"
                >
                  Verify &amp; Adopt USB
                </button>
              </div>
            </div>
          )}

          {mode === 'login' && (
            <form onSubmit={handleNormalLogin} className="space-y-3">
              {!isUsbVerified && !usbNotRequiredYet && (
                <div className="p-3 bg-amber-50 border border-amber-300 text-amber-900 rounded-xl font-semibold flex items-center gap-2">
                  <Usb className="w-4 h-4 shrink-0 text-amber-700" />
                  <span>Please connect your registered USB backup device to continue.</span>
                </div>
              )}
              <div>
                <label className="block font-bold text-slate-700 mb-1">Username</label>
                <div className="relative">
                  <User className="w-4 h-4 text-slate-400 absolute left-3 top-2.5" />
                  <input
                    required
                    value={username}
                    onChange={(e) => setUsername(e.target.value)}
                    className="w-full pl-9 pr-3 py-2 border border-slate-300 rounded-xl"
                    placeholder="Enter username"
                  />
                </div>
              </div>
              <div>
                <label className="block font-bold text-slate-700 mb-1">Password</label>
                <div className="relative">
                  <Lock className="w-4 h-4 text-slate-400 absolute left-3 top-2.5" />
                  <input
                    required
                    type={showPass ? 'text' : 'password'}
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    className="w-full pl-9 pr-9 py-2 border border-slate-300 rounded-xl"
                    placeholder="Enter password"
                  />
                  <button type="button" onClick={() => setShowPass((v) => !v)} className="absolute right-3 top-2.5 text-slate-400 hover:text-slate-700">
                    {showPass ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                  </button>
                </div>
              </div>
              <label className="flex items-center gap-2 text-slate-600 cursor-pointer">
                <input type="checkbox" checked={rememberMe} onChange={(e) => setRememberMe(e.target.checked)} />
                <span>Remember username</span>
              </label>
              <button
                type="submit"
                disabled={submitting || (!isUsbVerified && !usbNotRequiredYet)}
                className="w-full py-2.5 bg-slate-900 hover:bg-slate-800 disabled:opacity-50 text-white rounded-xl font-bold text-sm"
              >
                {submitting ? 'Verifying & Synchronizing...' : 'Log In'}
              </button>
            </form>
          )}

          {mode === 'emergency' && (
            <form onSubmit={handleEmergencyLogin} className="space-y-3 p-3 bg-rose-50 border border-rose-200 rounded-xl">
              <div className="font-bold text-rose-900 flex items-center gap-1.5">
                <KeyRound className="w-4 h-4" /> Emergency Administrator Access (Without USB)
              </div>
              <p className="text-[11px] text-rose-800">Restricted to Administrators. This event is recorded in the audit log.</p>
              <input required value={username} onChange={(e) => setUsername(e.target.value)} placeholder="Administrator Username" className="w-full px-3 py-2 border border-slate-300 rounded-xl bg-white" />
              <input required type="password" value={password} onChange={(e) => setPassword(e.target.value)} placeholder="Administrator Password" className="w-full px-3 py-2 border border-slate-300 rounded-xl bg-white" />
              <input type="password" value={recoveryPass} onChange={(e) => setRecoveryPass(e.target.value)} placeholder="Backup Recovery Password" className="w-full px-3 py-2 border border-slate-300 rounded-xl bg-white" />
              <div className="flex gap-2">
                <button type="submit" disabled={submitting} className="flex-1 py-2 bg-rose-600 hover:bg-rose-700 text-white rounded-xl font-bold">Grant Emergency Access</button>
                <button type="button" onClick={() => setMode('login')} className="px-4 py-2 bg-white border border-slate-300 rounded-xl font-semibold">Cancel</button>
              </div>
            </form>
          )}

          {mode === 'register_usb' && (
            <form onSubmit={handleRegisterUsb} className="space-y-3 p-3 bg-sky-50 border border-sky-200 rounded-xl">
              <div className="font-bold text-sky-900">Register / Replace USB Backup Device</div>
              <p className="text-[11px] text-sky-800">Please select the USB folder where School Management Pro will automatically save and synchronize your school database.</p>
              <div className="flex items-center gap-2">
                <button type="button" onClick={async () => { const r = await window.api.usbSyncChooseFolder(); if (!r.canceled && r.folderPath) { setSelectedUsbFolder(r.folderPath); setSelectedUsbRoot(r.driveRoot || ''); } }} className="px-3 py-2 bg-white border border-slate-300 rounded-xl font-semibold">
                  Select USB Folder
                </button>
                <span className="font-mono text-[11px] text-slate-700 truncate">{selectedUsbFolder || 'No folder selected'}</span>
              </div>
              <input required type="password" value={recoveryPass} onChange={(e) => setRecoveryPass(e.target.value)} placeholder="Backup Recovery Password (min 4 chars)" className="w-full px-3 py-2 border border-slate-300 rounded-xl bg-white" />
              <div className="flex gap-2">
                <button type="submit" disabled={submitting} className="flex-1 py-2 bg-sky-600 hover:bg-sky-700 text-white rounded-xl font-bold">Register USB &amp; Create Encrypted Backup</button>
                <button type="button" onClick={() => setMode('login')} className="px-4 py-2 bg-white border border-slate-300 rounded-xl font-semibold">Cancel</button>
              </div>
            </form>
          )}

          {mode === 'restore_file' && (
            <form onSubmit={handleRestoreFromFile} className="space-y-3 p-3 bg-amber-50 border border-amber-200 rounded-xl">
              <div className="font-bold text-amber-900">Restore from Encrypted USB Backup File</div>
              <div className="flex items-center gap-2">
                <button type="button" onClick={async () => { const r = await window.api.usbSyncChooseBackupFile(); if (!r.canceled && r.filePath) setSelectedBackupFile(r.filePath); }} className="px-3 py-2 bg-white border border-slate-300 rounded-xl font-semibold">
                  Select .backup.enc File
                </button>
                <span className="font-mono text-[11px] text-slate-700 truncate">{selectedBackupFile || 'No file selected'}</span>
              </div>
              <input required type="password" value={recoveryPass} onChange={(e) => setRecoveryPass(e.target.value)} placeholder="Backup Recovery Password" className="w-full px-3 py-2 border border-slate-300 rounded-xl bg-white" />
              <div className="flex gap-2">
                <button type="submit" disabled={submitting} className="flex-1 py-2 bg-amber-600 hover:bg-amber-700 text-white rounded-xl font-bold">Decrypt &amp; Restore</button>
                <button type="button" onClick={() => setMode('login')} className="px-4 py-2 bg-white border border-slate-300 rounded-xl font-semibold">Cancel</button>
              </div>
            </form>
          )}

          {mode === 'conflict' && conflictData && (
            <div className="space-y-3 p-3 bg-amber-50 border border-amber-300 rounded-xl">
              <div className="font-bold text-amber-900">Database Synchronization Conflict Detected</div>
              <p className="text-[11px] text-amber-900">Both computers contain independent changes. Administrator review is required.</p>
              <div className="grid grid-cols-2 gap-2 text-[11px] bg-white p-2 rounded-lg border border-amber-200">
                <div><strong>This PC:</strong> {conflictData.localSync?.revisionId}</div>
                <div><strong>USB Backup:</strong> {conflictData.remoteManifest?.revisionId}</div>
              </div>
              <div className="flex gap-2">
                <button type="button" onClick={async () => { await window.api.usbSyncSyncNow({ resolution: 'use_usb', operator: username }); finishUnlock(username); }} className="flex-1 py-2 bg-amber-600 text-white rounded-xl font-bold">Use USB Database</button>
                <button type="button" onClick={async () => { await window.api.usbSyncSyncNow({ resolution: 'use_local', operator: username }); finishUnlock(username); }} className="flex-1 py-2 bg-sky-600 text-white rounded-xl font-bold">Keep This PC &amp; Update USB</button>
              </div>
            </div>
          )}

          {/* USB Management Controls */}
          <div className="pt-2 border-t border-slate-200 flex flex-wrap gap-2 text-[11px]">
            <button type="button" onClick={refreshStatusAndUsb} disabled={checkingUsb} className="px-2.5 py-1.5 bg-slate-100 hover:bg-slate-200 rounded-lg font-semibold flex items-center gap-1">
              <RefreshCw className={`w-3 h-3 ${checkingUsb ? 'animate-spin' : ''}`} /> Detect USB Again
            </button>
            <button type="button" onClick={() => setMode('register_usb')} className="px-2.5 py-1.5 bg-slate-100 hover:bg-slate-200 rounded-lg font-semibold flex items-center gap-1">
              <Usb className="w-3 h-3" /> {authStatus?.syncState?.usbRegistrationId ? 'Replace / Register USB' : 'Register New USB'}
            </button>
            <button type="button" onClick={() => setMode('restore_file')} className="px-2.5 py-1.5 bg-slate-100 hover:bg-slate-200 rounded-lg font-semibold flex items-center gap-1">
              <FileKey className="w-3 h-3" /> Select Backup File
            </button>
            <button type="button" onClick={() => setMode('emergency')} className="px-2.5 py-1.5 bg-rose-50 hover:bg-rose-100 text-rose-800 border border-rose-200 rounded-lg font-semibold ml-auto">
              Emergency Admin Access
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};

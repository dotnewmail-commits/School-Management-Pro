import React, { useEffect, useState } from 'react';
import {
  Eye, EyeOff, Shield, User, Usb, RefreshCw, FolderOpen, FileKey,
  AlertTriangle, CheckCircle2, KeyRound, Database,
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
  const [appVer, setAppVer] = useState('1.0.45');

  const [username, setUsername] = useState(() => {
    try { return localStorage.getItem('smp_remembered_user') || 'admin'; } catch { return 'admin'; }
  });
  const [password, setPassword] = useState('');
  const [rememberMe, setRememberMe] = useState(true);
  const [showPass, setShowPass] = useState(false);
  const [error, setError] = useState('');
  const [infoMsg, setInfoMsg] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const [mode, setMode] = useState<'login' | 'wizard' | 'bootstrap_admin' | 'emergency' | 'register_usb' | 'restore_file' | 'conflict'>('login');
  const [wizardTab, setWizardTab] = useState<'new' | 'restore'>('new');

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
    window.api?.getAppVersion?.().then((v) => {
      if (v?.version) setAppVer(v.version);
    }).catch(() => {});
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
        isReplacement: false,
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

  const usbStatusPill = () => {
    if (checkingUsb) return <span className="text-sky-700 bg-sky-50 border border-sky-200 px-2.5 py-0.5 rounded-full text-[11px] font-bold">Checking USB...</span>;
    switch (usbInfo?.status) {
      case 'registered_usb_detected':
        return <span className="text-emerald-700 bg-emerald-50 border border-emerald-200 px-2.5 py-0.5 rounded-full text-[11px] font-bold">USB Verified ({usbInfo.drive?.driveLetter})</span>;
      case 'adoptable_usb_detected':
        return <span className="text-sky-700 bg-sky-50 border border-sky-200 px-2.5 py-0.5 rounded-full text-[11px] font-bold">School USB Found ({usbInfo.drive?.driveLetter})</span>;
      case 'usb_id_mismatch':
        return <span className="text-amber-700 bg-amber-50 border border-amber-200 px-2.5 py-0.5 rounded-full text-[11px] font-bold">USB ID Mismatch ({usbInfo.drive?.driveLetter})</span>;
      case 'usb_revoked':
        return <span className="text-red-700 bg-red-50 border border-red-200 px-2.5 py-0.5 rounded-full text-[11px] font-bold">Revoked / Old USB</span>;
      case 'backup_folder_missing':
        return <span className="text-amber-700 bg-amber-50 border border-amber-200 px-2.5 py-0.5 rounded-full text-[11px] font-bold">USB Folder Missing</span>;
      case 'unknown_usb_detected':
        return <span className="text-amber-700 bg-amber-50 border border-amber-200 px-2.5 py-0.5 rounded-full text-[11px] font-bold">Unknown USB</span>;
      case 'usb_not_registered':
        return <span className="text-slate-600 bg-slate-100 border border-slate-300 px-2.5 py-0.5 rounded-full text-[11px] font-bold">No USB Registered</span>;
      default:
        return <span className="text-rose-700 bg-rose-50 border border-rose-200 px-2.5 py-0.5 rounded-full text-[11px] font-bold">USB Not Connected</span>;
    }
  };

  return (
    <div className="min-h-screen w-full flex flex-col md:flex-row bg-white select-none">
      {/* Left Hero Panel (Restored Classic Teal/Emerald Design) */}
      <div
        className="relative md:w-[48%] lg:w-[46%] flex flex-col justify-between p-8 sm:p-10 text-white overflow-hidden"
        style={{
          background: 'linear-gradient(155deg, #09172a 0%, #0d3b4c 52%, #0f7b6c 100%)',
        }}
      >
        <style>{`
          @keyframes emeraldDriftA {
            0%, 100% { transform: translate3d(0, 0, 0) scale(1); opacity: 0.22; }
            35% { transform: translate3d(-120px, -110px, 0) scale(1.22); opacity: 0.42; }
            70% { transform: translate3d(-40px, -210px, 0) scale(0.95); opacity: 0.16; }
          }
          @keyframes emeraldDriftB {
            0%, 100% { transform: translate3d(0, 0, 0) scale(0.95); opacity: 0.1; }
            50% { transform: translate3d(110px, 120px, 0) scale(1.25); opacity: 0.3; }
          }
        `}</style>
        <div
          className="absolute -bottom-24 -right-24 w-[28rem] h-[28rem] rounded-full pointer-events-none blur-2xl"
          style={{
            background: 'radial-gradient(circle, #34d399 0%, #10b981 35%, transparent 72%)',
            animation: 'emeraldDriftA 11s ease-in-out infinite',
            willChange: 'transform, opacity',
          }}
        />
        <div
          className="absolute -top-20 -left-20 w-[22rem] h-[22rem] rounded-full pointer-events-none blur-2xl"
          style={{
            background: 'radial-gradient(circle, #2dd4bf 0%, #059669 40%, transparent 72%)',
            animation: 'emeraldDriftB 14s ease-in-out infinite',
            willChange: 'transform, opacity',
          }}
        />

        <div className="relative z-10 flex items-center gap-3">
          <div className="w-10 h-10 rounded-xl bg-white/10 border border-white/20 flex items-center justify-center shadow-md overflow-hidden">
            <Shield className="w-5 h-5 text-cyan-300" />
          </div>
          <span className="text-lg font-bold tracking-tight text-white">School Management Pro</span>
        </div>

        <div className="relative z-10 my-auto py-6 flex flex-col items-center text-center">
          <svg viewBox="0 0 360 220" className="w-full max-w-[330px] drop-shadow-xl" fill="none" xmlns="http://www.w3.org/2000/svg">
            <ellipse cx="180" cy="128" rx="125" ry="72" fill="#ffffff" fillOpacity="0.08" />
            <g transform="translate(225 32) rotate(8)">
              <polygon points="34,0 68,14 34,28 0,14" fill="#334155" stroke="#0f172a" strokeWidth="2" />
              <path d="M14 20 V34 C14 39 54 39 54 34 V20" fill="#1e293b" stroke="#0f172a" strokeWidth="2" />
              <line x1="60" y1="16" x2="60" y2="38" stroke="#94a3b8" strokeWidth="2" />
              <circle cx="60" cy="40" r="3" fill="#cbd5e1" />
            </g>
            <g transform="translate(70 38) rotate(-10)">
              <rect x="0" y="0" width="44" height="58" rx="4" fill="#f8fafc" stroke="#1e293b" strokeWidth="2" />
              <line x1="8" y1="14" x2="36" y2="14" stroke="#94a3b8" strokeWidth="2" />
              <line x1="8" y1="24" x2="32" y2="24" stroke="#94a3b8" strokeWidth="2" />
              <line x1="8" y1="34" x2="28" y2="34" stroke="#94a3b8" strokeWidth="2" />
            </g>
            <g transform="translate(46 92) rotate(-28)">
              <rect x="0" y="0" width="12" height="54" rx="2" fill="#cbd5e1" stroke="#1e293b" strokeWidth="2" />
              <polygon points="0,0 12,0 6,-12" fill="#f1f5f9" stroke="#1e293b" strokeWidth="2" />
            </g>
            <g transform="translate(262 84) rotate(24)">
              <rect x="0" y="0" width="18" height="72" rx="3" fill="#e2e8f0" stroke="#1e293b" strokeWidth="2" />
              <line x1="0" y1="14" x2="7" y2="14" stroke="#475569" strokeWidth="1.5" />
              <line x1="0" y1="26" x2="7" y2="26" stroke="#475569" strokeWidth="1.5" />
              <line x1="0" y1="38" x2="7" y2="38" stroke="#475569" strokeWidth="1.5" />
              <line x1="0" y1="50" x2="7" y2="50" stroke="#475569" strokeWidth="1.5" />
            </g>
            <line x1="180" y1="32" x2="180" y2="56" stroke="#1e293b" strokeWidth="2.5" />
            <path d="M180 34 L204 40 L180 46 Z" fill="#10b981" stroke="#065f46" strokeWidth="1.5" />
            <rect x="76" y="106" width="64" height="66" fill="#f8fafc" stroke="#1e293b" strokeWidth="2" />
            <rect x="72" y="98" width="68" height="10" rx="2" fill="#0f766e" stroke="#0f172a" strokeWidth="2" />
            <rect x="220" y="106" width="64" height="66" fill="#f8fafc" stroke="#1e293b" strokeWidth="2" />
            <rect x="220" y="98" width="68" height="10" rx="2" fill="#0f766e" stroke="#0f172a" strokeWidth="2" />
            <rect x="88" y="118" width="14" height="18" rx="1.5" fill="#cbd5e1" stroke="#334155" strokeWidth="1.5" />
            <rect x="110" y="118" width="14" height="18" rx="1.5" fill="#cbd5e1" stroke="#334155" strokeWidth="1.5" />
            <rect x="88" y="144" width="14" height="18" rx="1.5" fill="#cbd5e1" stroke="#334155" strokeWidth="1.5" />
            <rect x="110" y="144" width="14" height="18" rx="1.5" fill="#cbd5e1" stroke="#334155" strokeWidth="1.5" />
            <rect x="236" y="118" width="14" height="18" rx="1.5" fill="#cbd5e1" stroke="#334155" strokeWidth="1.5" />
            <rect x="258" y="118" width="14" height="18" rx="1.5" fill="#cbd5e1" stroke="#334155" strokeWidth="1.5" />
            <rect x="236" y="144" width="14" height="18" rx="1.5" fill="#cbd5e1" stroke="#334155" strokeWidth="1.5" />
            <rect x="258" y="144" width="14" height="18" rx="1.5" fill="#cbd5e1" stroke="#334155" strokeWidth="1.5" />
            <rect x="136" y="84" width="88" height="88" fill="#ffffff" stroke="#1e293b" strokeWidth="2" />
            <polygon points="130,86 180,54 230,86" fill="#e2e8f0" stroke="#1e293b" strokeWidth="2" />
            <circle cx="180" cy="74" r="10" fill="#ffffff" stroke="#1e293b" strokeWidth="2" />
            <polyline points="180,68 180,74 184,76" stroke="#1e293b" strokeWidth="1.8" strokeLinecap="round" />
            <rect x="150" y="96" width="14" height="20" rx="2" fill="#cbd5e1" stroke="#334155" strokeWidth="1.5" />
            <rect x="173" y="96" width="14" height="20" rx="2" fill="#cbd5e1" stroke="#334155" strokeWidth="1.5" />
            <rect x="196" y="96" width="14" height="20" rx="2" fill="#cbd5e1" stroke="#334155" strokeWidth="1.5" />
            <rect x="164" y="134" width="32" height="38" rx="2" fill="#38bdf8" stroke="#1e293b" strokeWidth="2" />
            <line x1="180" y1="134" x2="180" y2="172" stroke="#1e293b" strokeWidth="1.8" />
            <rect x="64" y="172" width="232" height="7" rx="2" fill="#e2e8f0" stroke="#1e293b" strokeWidth="2" />
            <rect x="42" y="160" width="66" height="14" rx="4" fill="#10b981" stroke="#0f172a" strokeWidth="2" />
            <rect x="48" y="146" width="60" height="14" rx="4" fill="#38bdf8" stroke="#0f172a" strokeWidth="2" />
            <rect x="54" y="133" width="54" height="13" rx="4" fill="#f1f5f9" stroke="#0f172a" strokeWidth="2" />
            <rect x="242" y="160" width="70" height="14" rx="4" fill="#0d9488" stroke="#0f172a" strokeWidth="2" />
            <rect x="248" y="146" width="62" height="14" rx="4" fill="#e2e8f0" stroke="#0f172a" strokeWidth="2" />
          </svg>

          <h2 className="mt-4 text-2xl sm:text-3xl font-extrabold tracking-tight text-white">
            School Management Pro
          </h2>
          <p className="mt-2 text-sm text-cyan-100/90 max-w-xs leading-relaxed">
            Manage students, attendance, grades, and fees securely offline.
          </p>
        </div>

        <div className="relative z-10 text-xs text-cyan-100/70 hidden md:block">
          {authStatus?.schoolName || branding?.school_name || 'Local School Workspace'} &bull; Session {branding?.session || '2026-2027'}
        </div>
      </div>

      {/* Right Sign-In Form Panel */}
      <div className="flex-1 bg-white flex flex-col justify-between p-6 sm:p-10 overflow-y-auto">
        <div className="w-full max-w-md mx-auto my-auto space-y-4">
          <div className="text-center space-y-1.5">
            <h1 className="text-2xl sm:text-3xl font-extrabold text-slate-900 tracking-tight">
              Welcome Back
            </h1>
            <p className="text-xs sm:text-sm text-slate-500">
              Sign in to access your local school workspace.
            </p>
            <div className="pt-1 flex items-center justify-center gap-2 flex-wrap">
              {usbStatusPill()}
              {(authStatus?.syncState?.usbRegistrationId || usbInfo?.usbIdentity?.usbRegistrationId) && (
                <span className="text-[10px] font-mono text-slate-400">
                  {(authStatus?.syncState?.usbRegistrationId || usbInfo?.usbIdentity?.usbRegistrationId).slice(0, 16)}
                </span>
              )}
            </div>
          </div>

          {error && (
            <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-700 text-xs font-semibold flex items-center gap-2">
              <AlertTriangle className="w-4 h-4 shrink-0" /> <span>{error}</span>
            </div>
          )}
          {infoMsg && (
            <div className="p-3 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-800 text-xs font-semibold flex items-center gap-2">
              <CheckCircle2 className="w-4 h-4 shrink-0" /> <span>{infoMsg}</span>
            </div>
          )}

          {mode === 'wizard' && (
            <div className="space-y-3">
              <div className="flex gap-2 text-xs">
                <button type="button" onClick={() => setWizardTab('new')} className={`flex-1 py-2 rounded-lg font-bold border ${wizardTab === 'new' ? 'bg-[#1d63ed] text-white border-[#1d63ed]' : 'bg-slate-50 text-slate-700 border-slate-200'}`}>
                  Create New School
                </button>
                <button type="button" onClick={() => setWizardTab('restore')} className={`flex-1 py-2 rounded-lg font-bold border ${wizardTab === 'restore' ? 'bg-amber-600 text-white border-amber-600' : 'bg-slate-50 text-slate-700 border-slate-200'}`}>
                  Restore Existing School
                </button>
              </div>
              {wizardTab === 'new' ? (
                <form onSubmit={handleCreateNewSchool} className="space-y-3 text-xs">
                  <input required value={schoolName} onChange={(e) => setSchoolName(e.target.value)} placeholder="School Name" className="w-full px-3.5 py-2.5 text-sm border border-slate-300 rounded-lg" />
                  <div className="grid grid-cols-2 gap-2">
                    <input required value={adminUser} onChange={(e) => setAdminUser(e.target.value)} placeholder="Admin Username" className="px-3 py-2 border border-slate-300 rounded-lg" />
                    <input required value={adminDisplay} onChange={(e) => setAdminDisplay(e.target.value)} placeholder="Display Name" className="px-3 py-2 border border-slate-300 rounded-lg" />
                  </div>
                  <div className="grid grid-cols-2 gap-2">
                    <input required type="password" value={adminPass} onChange={(e) => setAdminPass(e.target.value)} placeholder="Admin Password" className="px-3 py-2 border border-slate-300 rounded-lg" />
                    <input required type="password" value={recoveryPass} onChange={(e) => setRecoveryPass(e.target.value)} placeholder="USB Recovery Password" className="px-3 py-2 border border-slate-300 rounded-lg" />
                  </div>
                  <div className="flex items-center gap-2">
                    <button type="button" onClick={async () => { const r = await window.api.usbSyncChooseFolder(); if (!r.canceled && r.folderPath) { setSelectedUsbFolder(r.folderPath); setSelectedUsbRoot(r.driveRoot || ''); } }} className="px-3 py-2 bg-slate-100 border border-slate-300 rounded-lg font-semibold flex items-center gap-1.5">
                      <FolderOpen className="w-3.5 h-3.5" /> Select USB Folder
                    </button>
                    <span className="font-mono text-[11px] text-slate-600 truncate">{selectedUsbFolder || 'Optional'}</span>
                  </div>
                  <button type="submit" disabled={submitting} className="w-full py-2.5 rounded-lg bg-[#1d63ed] hover:bg-[#1552cc] text-white text-sm font-bold shadow-sm transition">
                    {submitting ? 'Creating School...' : 'Initialize School & Register USB'}
                  </button>
                </form>
              ) : (
                <form onSubmit={handleRestoreFromFile} className="space-y-3 text-xs">
                  <div className="flex items-center gap-2">
                    <button type="button" onClick={async () => { const r = await window.api.usbSyncChooseBackupFile(); if (!r.canceled && r.filePath) setSelectedBackupFile(r.filePath); }} className="px-3 py-2 bg-slate-100 border border-slate-300 rounded-lg font-semibold flex items-center gap-1.5">
                      <FileKey className="w-3.5 h-3.5" /> Select Encrypted Backup (.enc)
                    </button>
                    <span className="font-mono text-[11px] text-slate-600 truncate">{selectedBackupFile || 'No file selected'}</span>
                  </div>
                  <input required type="password" value={recoveryPass} onChange={(e) => setRecoveryPass(e.target.value)} placeholder="Backup Recovery Password" className="w-full px-3.5 py-2.5 text-sm border border-slate-300 rounded-lg" />
                  <button type="submit" disabled={submitting} className="w-full py-2.5 rounded-lg bg-amber-600 hover:bg-amber-700 text-white text-sm font-bold shadow-sm transition">
                    {submitting ? 'Decrypting & Restoring...' : 'Restore Existing School Database'}
                  </button>
                </form>
              )}
            </div>
          )}

          {mode === 'bootstrap_admin' && (
            <form onSubmit={handleBootstrapAdmin} className="space-y-3 p-3.5 bg-sky-50 border border-sky-200 rounded-xl text-xs">
              <div className="font-bold text-sky-900 flex items-center gap-1.5">
                <Database className="w-4 h-4" /> Set Local Administrator Password
              </div>
              <p className="text-[11px] text-sky-800">Existing school records are preserved. Create your local administrator login below.</p>
              <div className="grid grid-cols-2 gap-2">
                <input required value={adminUser} onChange={(e) => setAdminUser(e.target.value)} placeholder="Admin Username" className="px-3 py-2 border border-slate-300 rounded-lg bg-white" />
                <input required type="password" value={adminPass} onChange={(e) => setAdminPass(e.target.value)} placeholder="Admin Password" className="px-3 py-2 border border-slate-300 rounded-lg bg-white" />
              </div>
              <div className="flex items-center gap-2">
                <button type="button" onClick={async () => { const r = await window.api.usbSyncChooseFolder(); if (!r.canceled && r.folderPath) { setSelectedUsbFolder(r.folderPath); setSelectedUsbRoot(r.driveRoot || ''); } }} className="px-3 py-1.5 bg-white border border-slate-300 rounded-lg font-semibold">
                  Select USB Folder (Optional)
                </button>
                {selectedUsbFolder && (
                  <input type="password" value={recoveryPass} onChange={(e) => setRecoveryPass(e.target.value)} placeholder="Recovery Password" className="flex-1 px-3 py-1.5 border border-slate-300 rounded-lg bg-white" />
                )}
              </div>
              <button type="submit" disabled={submitting} className="w-full py-2.5 rounded-lg bg-[#1d63ed] hover:bg-[#1552cc] text-white text-sm font-bold shadow-sm transition">
                Save Administrator Account &amp; Continue
              </button>
            </form>
          )}

          {mode === 'login' && (usbInfo?.status === 'adoptable_usb_detected' || usbInfo?.status === 'usb_id_mismatch') && (
            <div className="p-3 bg-sky-50 border border-sky-200 rounded-xl space-y-2 text-xs">
              <div className="font-bold text-sky-900">
                {usbInfo.status === 'usb_id_mismatch' ? 'USB Registration ID Mismatch' : 'Existing Registered School USB Detected'}
              </div>
              <p className="text-[11px] text-sky-900">
                {usbInfo.status === 'usb_id_mismatch'
                  ? `This PC expects ${usbInfo.localRegistrationId}, connected USB has ${usbInfo.usbIdentity?.usbRegistrationId}.`
                  : `USB ID: ${usbInfo.usbIdentity?.usbRegistrationId} (${usbInfo.usbIdentity?.schoolName || 'School'}). Enter recovery password to adopt.`}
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
                  className="px-3 py-1.5 bg-[#1d63ed] text-white rounded-lg font-bold"
                >
                  Adopt USB
                </button>
              </div>
            </div>
          )}

          {mode === 'login' && (
            <form onSubmit={handleNormalLogin} className="space-y-4">
              {!isUsbVerified && !usbNotRequiredYet && (
                <div className="p-2.5 bg-amber-50 border border-amber-200 text-amber-900 rounded-xl text-xs font-semibold flex items-center gap-2">
                  <Usb className="w-4 h-4 shrink-0 text-amber-700" />
                  <span>Please connect your registered USB backup device to continue.</span>
                </div>
              )}
              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1.5">Username</label>
                <div className="relative">
                  <User className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
                  <input
                    required
                    type="text"
                    value={username}
                    onChange={(e) => setUsername(e.target.value)}
                    className="w-full pl-10 pr-3.5 py-2.5 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#1d63ed] focus:border-[#1d63ed] text-slate-900"
                    placeholder="Enter your username"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1.5">Password</label>
                <div className="relative">
                  <input
                    required
                    type={showPass ? 'text' : 'password'}
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    className="w-full pl-3.5 pr-10 py-2.5 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#1d63ed] focus:border-[#1d63ed] text-slate-900"
                    placeholder="Enter your password"
                  />
                  <button
                    type="button"
                    onClick={() => setShowPass((v) => !v)}
                    className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600"
                    tabIndex={-1}
                  >
                    {showPass ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                  </button>
                </div>
              </div>

              <label className="flex items-center gap-2 text-xs font-medium text-slate-700 cursor-pointer select-none">
                <input
                  type="checkbox"
                  checked={rememberMe}
                  onChange={(e) => setRememberMe(e.target.checked)}
                  className="w-4 h-4 accent-[#1d63ed] rounded"
                />
                Remember me
              </label>

              <button
                type="submit"
                disabled={submitting || (!isUsbVerified && !usbNotRequiredYet)}
                className="w-full py-2.5 rounded-lg bg-[#1d63ed] hover:bg-[#1552cc] disabled:opacity-50 text-white text-sm font-bold shadow-sm transition"
              >
                {submitting ? 'Verifying & Synchronizing...' : 'Sign In Offline'}
              </button>
            </form>
          )}

          {mode === 'emergency' && (
            <form onSubmit={handleEmergencyLogin} className="space-y-3 p-3.5 bg-rose-50 border border-rose-200 rounded-xl text-xs">
              <div className="font-bold text-rose-900 flex items-center gap-1.5">
                <KeyRound className="w-4 h-4" /> Emergency Administrator Access
              </div>
              <input required value={username} onChange={(e) => setUsername(e.target.value)} placeholder="Administrator Username" className="w-full px-3 py-2 border border-slate-300 rounded-lg bg-white" />
              <input required type="password" value={password} onChange={(e) => setPassword(e.target.value)} placeholder="Administrator Password" className="w-full px-3 py-2 border border-slate-300 rounded-lg bg-white" />
              <input type="password" value={recoveryPass} onChange={(e) => setRecoveryPass(e.target.value)} placeholder="Backup Recovery Password" className="w-full px-3 py-2 border border-slate-300 rounded-lg bg-white" />
              <div className="flex gap-2">
                <button type="submit" disabled={submitting} className="flex-1 py-2 bg-rose-600 hover:bg-rose-700 text-white rounded-lg font-bold">Grant Emergency Access</button>
                <button type="button" onClick={() => setMode('login')} className="px-4 py-2 bg-white border border-slate-300 rounded-lg font-semibold">Cancel</button>
              </div>
            </form>
          )}

          {mode === 'register_usb' && (
            <form onSubmit={handleRegisterUsb} className="space-y-3 p-3.5 bg-sky-50 border border-sky-200 rounded-xl text-xs">
              <div className="font-bold text-sky-900">Register / Select USB Backup Folder</div>
              <div className="flex items-center gap-2">
                <button type="button" onClick={async () => { const r = await window.api.usbSyncChooseFolder(); if (!r.canceled && r.folderPath) { setSelectedUsbFolder(r.folderPath); setSelectedUsbRoot(r.driveRoot || ''); } }} className="px-3 py-2 bg-white border border-slate-300 rounded-lg font-semibold">
                  Select USB Folder
                </button>
                <span className="font-mono text-[11px] text-slate-700 truncate">{selectedUsbFolder || 'No folder selected'}</span>
              </div>
              <input required type="password" value={recoveryPass} onChange={(e) => setRecoveryPass(e.target.value)} placeholder="Backup Recovery Password" className="w-full px-3 py-2 border border-slate-300 rounded-lg bg-white" />
              <div className="flex gap-2">
                <button type="submit" disabled={submitting} className="flex-1 py-2 bg-[#1d63ed] text-white rounded-lg font-bold">Register USB</button>
                <button type="button" onClick={() => setMode('login')} className="px-4 py-2 bg-white border border-slate-300 rounded-lg font-semibold">Cancel</button>
              </div>
            </form>
          )}

          {mode === 'restore_file' && (
            <form onSubmit={handleRestoreFromFile} className="space-y-3 p-3.5 bg-amber-50 border border-amber-200 rounded-xl text-xs">
              <div className="font-bold text-amber-900">Restore from Encrypted USB Backup</div>
              <div className="flex items-center gap-2">
                <button type="button" onClick={async () => { const r = await window.api.usbSyncChooseBackupFile(); if (!r.canceled && r.filePath) setSelectedBackupFile(r.filePath); }} className="px-3 py-2 bg-white border border-slate-300 rounded-lg font-semibold">
                  Select .backup.enc File
                </button>
                <span className="font-mono text-[11px] text-slate-700 truncate">{selectedBackupFile || 'No file selected'}</span>
              </div>
              <input required type="password" value={recoveryPass} onChange={(e) => setRecoveryPass(e.target.value)} placeholder="Backup Recovery Password" className="w-full px-3 py-2 border border-slate-300 rounded-lg bg-white" />
              <div className="flex gap-2">
                <button type="submit" disabled={submitting} className="flex-1 py-2 bg-amber-600 text-white rounded-lg font-bold">Decrypt &amp; Restore</button>
                <button type="button" onClick={() => setMode('login')} className="px-4 py-2 bg-white border border-slate-300 rounded-lg font-semibold">Cancel</button>
              </div>
            </form>
          )}

          {mode === 'conflict' && conflictData && (
            <div className="space-y-3 p-3.5 bg-amber-50 border border-amber-300 rounded-xl text-xs">
              <div className="font-bold text-amber-900">Database Synchronization Conflict</div>
              <p className="text-[11px] text-amber-900">Both computers contain independent changes. Choose which version to keep:</p>
              <div className="flex gap-2">
                <button type="button" onClick={async () => { await window.api.usbSyncSyncNow({ resolution: 'use_usb', operator: username }); finishUnlock(username); }} className="flex-1 py-2 bg-amber-600 text-white rounded-lg font-bold">Use USB Database</button>
                <button type="button" onClick={async () => { await window.api.usbSyncSyncNow({ resolution: 'use_local', operator: username }); finishUnlock(username); }} className="flex-1 py-2 bg-[#1d63ed] text-white rounded-lg font-bold">Keep This PC &amp; Update USB</button>
              </div>
            </div>
          )}

          {/* Compact USB Controls */}
          <div className="pt-2 border-t border-slate-100 flex flex-wrap items-center justify-center gap-2 text-[11px]">
            <button type="button" onClick={refreshStatusAndUsb} disabled={checkingUsb} className="px-2.5 py-1 bg-slate-50 hover:bg-slate-100 border border-slate-200 rounded-lg font-semibold flex items-center gap-1 text-slate-700">
              <RefreshCw className={`w-3 h-3 ${checkingUsb ? 'animate-spin' : ''}`} /> Detect USB
            </button>
            <button type="button" onClick={() => setMode('register_usb')} className="px-2.5 py-1 bg-slate-50 hover:bg-slate-100 border border-slate-200 rounded-lg font-semibold flex items-center gap-1 text-slate-700">
              <Usb className="w-3 h-3" /> USB Folder
            </button>
            <button type="button" onClick={() => setMode('restore_file')} className="px-2.5 py-1 bg-slate-50 hover:bg-slate-100 border border-slate-200 rounded-lg font-semibold flex items-center gap-1 text-slate-700">
              <FileKey className="w-3 h-3" /> Backup File
            </button>
            <button type="button" onClick={() => setMode('emergency')} className="px-2.5 py-1 bg-rose-50 hover:bg-rose-100 text-rose-700 border border-rose-200 rounded-lg font-semibold">
              Emergency Access
            </button>
          </div>

          <div className="text-center text-xs text-slate-500">
            Need help?{' '}
            <a href="https://wa.me/923244201147" target="_blank" rel="noreferrer" className="text-[#1d63ed] font-semibold hover:underline">
              Contact System Admin
            </a>{' '}
            &bull; Version {appVer} Local
          </div>
        </div>

        {/* Classic Footer */}
        <div className="pt-6 text-center text-xs font-semibold text-slate-900">
          Developed by Danish Ishaque &nbsp;|&nbsp; Drop Solutions &nbsp;|&nbsp; +92 324 4201147
        </div>
      </div>
    </div>
  );
};

import React, { useEffect, useState } from 'react';
import { Eye, EyeOff, Shield, User } from 'lucide-react';
import { GoogleSessionLockInfo, SchoolSettings } from '../types';

interface LoginScreenProps {
  branding: SchoolSettings | null;
  onUnlock: (username: string) => void;
}

export const LoginScreen: React.FC<LoginScreenProps> = ({ branding, onUnlock }) => {
  const defaultUser = branding?.admin_name?.trim() || 'Admin';
  const expectedPin = String(branding?.security_pin || '').trim() || '1234';

  const [username, setUsername] = useState(() => {
    try {
      return localStorage.getItem('smp_remembered_user') || defaultUser;
    } catch {
      return defaultUser;
    }
  });
  const [password, setPassword] = useState('');
  const [rememberMe, setRememberMe] = useState(true);
  const [showPass, setShowPass] = useState(false);
  const [error, setError] = useState('');
  const [googleLoading, setGoogleLoading] = useState(false);
  const [appVer, setAppVer] = useState('1.0.5');
  const [offlineCredsReady, setOfflineCredsReady] = useState(() => {
    try {
      return localStorage.getItem('smp_offline_creds_set') === '1';
    } catch {
      return false;
    }
  });
  const [pendingGoogleUnlock, setPendingGoogleUnlock] = useState<{
    email: string;
    label: string;
    isConfigured: boolean;
  } | null>(null);
  const [activeLockConflict, setActiveLockConflict] = useState<{
    email: string;
    label: string;
    isConfigured: boolean;
    lock: GoogleSessionLockInfo;
  } | null>(null);
  const [lockBusy, setLockBusy] = useState(false);
  const [setupUser, setSetupUser] = useState('');
  const [setupPass, setSetupPass] = useState('');
  const [setupConfirm, setSetupConfirm] = useState('');
  const [savingSetup, setSavingSetup] = useState(false);

  useEffect(() => {
    window.api?.getAppVersion?.().then((v) => {
      if (v?.version) setAppVer(v.version);
    }).catch(() => {});
    window.api?.googleAuthGetState?.().then((st) => {
      if (st?.offlineCredsConfigured) {
        setOfflineCredsReady(true);
        try {
          localStorage.setItem('smp_offline_creds_set', '1');
        } catch {}
      }
    }).catch(() => {});
  }, []);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    if (!username.trim()) {
      setError('Please enter your username.');
      return;
    }
    if (password.trim() !== expectedPin) {
      setError('Incorrect Password / PIN. Please try again.');
      return;
    }
    try {
      if (rememberMe) localStorage.setItem('smp_remembered_user', username.trim());
      else localStorage.removeItem('smp_remembered_user');
    } catch {}
    onUnlock(username.trim());
  };

  const handleGoogleSignIn = async () => {
    setError('');
    setGoogleLoading(true);
    try {
      const res = await window.api.googleSignIn('login');
      const st = res?.state;
      const email = st?.user?.email || '';
      if (!res?.ok || !email) {
        setError('Google Sign-In did not return an account email.');
        return;
      }
      const rawAllowed = String(st?.allowedEmails || '').trim();
      if (rawAllowed) {
        const list = rawAllowed
          .split(/[\s,;]+/)
          .map((s) => s.trim().toLowerCase())
          .filter(Boolean);
        if (list.length > 0 && !list.includes(email.toLowerCase())) {
          await window.api.googleSignOut().catch(() => {});
          setError(`Access denied: ${email} is not in the authorized Google accounts list.`);
          return;
        }
      }
      const isConfigured = offlineCredsReady || Boolean(st.offlineCredsConfigured);
      const label = st.user?.name ? `${st.user.name} (${email})` : email;
      const lockRes = await window.api.googleAcquireSessionLock?.().catch(() => null);
      if (lockRes && lockRes.ok === false && lockRes.lockedByOther && lockRes.lock) {
        setActiveLockConflict({ email, label, isConfigured, lock: lockRes.lock });
        return;
      }
      if (!isConfigured) {
        setPendingGoogleUnlock({ email, label, isConfigured });
        setSetupUser(branding?.admin_name?.trim() || st.user?.name || email.split('@')[0] || 'Admin');
        setSetupPass('');
        setSetupConfirm('');
        return;
      }
      onUnlock(label);
    } catch (err: any) {
      setError(err?.message || 'Google Sign-In failed.');
    } finally {
      setGoogleLoading(false);
    }
  };

  const handleRetrySessionLock = async (force = false) => {
    if (!activeLockConflict) return;
    setError('');
    setLockBusy(true);
    try {
      const lockRes = await window.api.googleAcquireSessionLock?.({ force });
      if (lockRes && lockRes.ok === false && lockRes.lockedByOther && lockRes.lock) {
        setActiveLockConflict((prev) => (prev ? { ...prev, lock: lockRes.lock! } : prev));
        return;
      }
      const { email, label, isConfigured } = activeLockConflict;
      setActiveLockConflict(null);
      if (!isConfigured) {
        setPendingGoogleUnlock({ email, label, isConfigured });
        setSetupUser(branding?.admin_name?.trim() || email.split('@')[0] || 'Admin');
        setSetupPass('');
        setSetupConfirm('');
        return;
      }
      onUnlock(label);
    } catch (err: any) {
      setError(err?.message || 'Could not verify session lock.');
    } finally {
      setLockBusy(false);
    }
  };

  const handleSaveOfflineSetup = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    const u = setupUser.trim();
    const p = setupPass.trim();
    if (!u) {
      setError('Please enter an offline username.');
      return;
    }
    if (!p) {
      setError('Please enter an offline password or PIN.');
      return;
    }
    if (p !== setupConfirm.trim()) {
      setError('Password and Confirm Password do not match.');
      return;
    }
    setSavingSetup(true);
    try {
      const nextSettings = { ...(branding || {}), admin_name: u, security_pin: p };
      await window.api?.updateSettings?.(nextSettings as any);
      await window.api?.googleAuthSaveConfig?.({ offlineCredsConfigured: true }).catch(() => {});
      try {
        localStorage.setItem('smp_offline_creds_set', '1');
        localStorage.setItem('smp_remembered_user', u);
      } catch {}
      setOfflineCredsReady(true);
      window.dispatchEvent(new CustomEvent('app:branding-updated', { detail: nextSettings }));
      onUnlock(pendingGoogleUnlock?.label || u);
    } catch (err: any) {
      setError(err?.message || 'Could not save offline credentials.');
    } finally {
      setSavingSetup(false);
    }
  };

  return (
    <div className="fixed inset-0 z-[95] flex flex-col md:flex-row bg-white overflow-y-auto">
      {/* Left Brand & Illustration Panel */}
      <div
        className="w-full md:w-[44%] min-h-[260px] md:min-h-screen text-white p-7 sm:p-10 flex flex-col justify-between relative overflow-hidden shrink-0"
        style={{
          background: 'linear-gradient(155deg, #09172a 0%, #0d3b4c 52%, #0f7b6c 100%)',
        }}
      >
        {/* Animated emerald & teal ambient glow (smoothly fades & drifts) */}
        <style>{`
          @keyframes emeraldDriftA {
            0%, 100% {
              transform: translate3d(0, 0, 0) scale(1);
              opacity: 0.22;
            }
            35% {
              transform: translate3d(-120px, -110px, 0) scale(1.22);
              opacity: 0.42;
            }
            70% {
              transform: translate3d(-40px, -210px, 0) scale(0.95);
              opacity: 0.16;
            }
          }
          @keyframes emeraldDriftB {
            0%, 100% {
              transform: translate3d(0, 0, 0) scale(0.95);
              opacity: 0.1;
            }
            50% {
              transform: translate3d(110px, 120px, 0) scale(1.25);
              opacity: 0.3;
            }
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

        {/* Top-left Logo (School logo shown only after login) */}
        <div className="relative z-10 flex items-center gap-3">
          <div className="w-10 h-10 rounded-xl bg-white/10 border border-white/20 flex items-center justify-center shadow-md overflow-hidden">
            <Shield className="w-5 h-5 text-cyan-300" />
          </div>
          <span className="text-lg font-bold tracking-tight text-white">School Management Pro</span>
        </div>

        {/* Center Illustration */}
        <div className="relative z-10 my-auto py-6 flex flex-col items-center text-center">
          <svg
            viewBox="0 0 360 220"
            className="w-full max-w-[330px] drop-shadow-xl"
            fill="none"
            xmlns="http://www.w3.org/2000/svg"
          >
            {/* Soft backdrop blob */}
            <ellipse cx="180" cy="128" rx="125" ry="72" fill="#ffffff" fillOpacity="0.08" />
            {/* Graduation cap */}
            <g transform="translate(225 32) rotate(8)">
              <polygon points="34,0 68,14 34,28 0,14" fill="#334155" stroke="#0f172a" strokeWidth="2" />
              <path d="M14 20 V34 C14 39 54 39 54 34 V20" fill="#1e293b" stroke="#0f172a" strokeWidth="2" />
              <line x1="60" y1="16" x2="60" y2="38" stroke="#94a3b8" strokeWidth="2" />
              <circle cx="60" cy="40" r="3" fill="#cbd5e1" />
            </g>
            {/* Paper sheet behind */}
            <g transform="translate(70 38) rotate(-10)">
              <rect x="0" y="0" width="44" height="58" rx="4" fill="#f8fafc" stroke="#1e293b" strokeWidth="2" />
              <line x1="8" y1="14" x2="36" y2="14" stroke="#94a3b8" strokeWidth="2" />
              <line x1="8" y1="24" x2="32" y2="24" stroke="#94a3b8" strokeWidth="2" />
              <line x1="8" y1="34" x2="28" y2="34" stroke="#94a3b8" strokeWidth="2" />
            </g>
            {/* Pencil */}
            <g transform="translate(46 92) rotate(-28)">
              <rect x="0" y="0" width="12" height="54" rx="2" fill="#cbd5e1" stroke="#1e293b" strokeWidth="2" />
              <polygon points="0,0 12,0 6,-12" fill="#f1f5f9" stroke="#1e293b" strokeWidth="2" />
            </g>
            {/* Ruler */}
            <g transform="translate(262 84) rotate(24)">
              <rect x="0" y="0" width="18" height="72" rx="3" fill="#e2e8f0" stroke="#1e293b" strokeWidth="2" />
              <line x1="0" y1="14" x2="7" y2="14" stroke="#475569" strokeWidth="1.5" />
              <line x1="0" y1="26" x2="7" y2="26" stroke="#475569" strokeWidth="1.5" />
              <line x1="0" y1="38" x2="7" y2="38" stroke="#475569" strokeWidth="1.5" />
              <line x1="0" y1="50" x2="7" y2="50" stroke="#475569" strokeWidth="1.5" />
            </g>
            {/* Flag */}
            <line x1="180" y1="32" x2="180" y2="56" stroke="#1e293b" strokeWidth="2.5" />
            <path d="M180 34 L204 40 L180 46 Z" fill="#10b981" stroke="#065f46" strokeWidth="1.5" />
            {/* Left & Right Wings */}
            <rect x="76" y="106" width="64" height="66" fill="#f8fafc" stroke="#1e293b" strokeWidth="2" />
            <rect x="72" y="98" width="68" height="10" rx="2" fill="#0f766e" stroke="#0f172a" strokeWidth="2" />
            <rect x="220" y="106" width="64" height="66" fill="#f8fafc" stroke="#1e293b" strokeWidth="2" />
            <rect x="220" y="98" width="68" height="10" rx="2" fill="#0f766e" stroke="#0f172a" strokeWidth="2" />
            {/* Wing Windows */}
            <rect x="88" y="118" width="14" height="18" rx="1.5" fill="#cbd5e1" stroke="#334155" strokeWidth="1.5" />
            <rect x="110" y="118" width="14" height="18" rx="1.5" fill="#cbd5e1" stroke="#334155" strokeWidth="1.5" />
            <rect x="88" y="144" width="14" height="18" rx="1.5" fill="#cbd5e1" stroke="#334155" strokeWidth="1.5" />
            <rect x="110" y="144" width="14" height="18" rx="1.5" fill="#cbd5e1" stroke="#334155" strokeWidth="1.5" />
            <rect x="236" y="118" width="14" height="18" rx="1.5" fill="#cbd5e1" stroke="#334155" strokeWidth="1.5" />
            <rect x="258" y="118" width="14" height="18" rx="1.5" fill="#cbd5e1" stroke="#334155" strokeWidth="1.5" />
            <rect x="236" y="144" width="14" height="18" rx="1.5" fill="#cbd5e1" stroke="#334155" strokeWidth="1.5" />
            <rect x="258" y="144" width="14" height="18" rx="1.5" fill="#cbd5e1" stroke="#334155" strokeWidth="1.5" />
            {/* Center Building */}
            <rect x="136" y="84" width="88" height="88" fill="#ffffff" stroke="#1e293b" strokeWidth="2" />
            <polygon points="130,86 180,54 230,86" fill="#e2e8f0" stroke="#1e293b" strokeWidth="2" />
            {/* Clock */}
            <circle cx="180" cy="74" r="10" fill="#ffffff" stroke="#1e293b" strokeWidth="2" />
            <polyline points="180,68 180,74 184,76" stroke="#1e293b" strokeWidth="1.8" strokeLinecap="round" />
            {/* Center Windows & Door */}
            <rect x="150" y="96" width="14" height="20" rx="2" fill="#cbd5e1" stroke="#334155" strokeWidth="1.5" />
            <rect x="173" y="96" width="14" height="20" rx="2" fill="#cbd5e1" stroke="#334155" strokeWidth="1.5" />
            <rect x="196" y="96" width="14" height="20" rx="2" fill="#cbd5e1" stroke="#334155" strokeWidth="1.5" />
            <rect x="164" y="134" width="32" height="38" rx="2" fill="#38bdf8" stroke="#1e293b" strokeWidth="2" />
            <line x1="180" y1="134" x2="180" y2="172" stroke="#1e293b" strokeWidth="1.8" />
            {/* Base steps */}
            <rect x="64" y="172" width="232" height="7" rx="2" fill="#e2e8f0" stroke="#1e293b" strokeWidth="2" />
            {/* Books Left */}
            <rect x="42" y="160" width="66" height="14" rx="4" fill="#10b981" stroke="#0f172a" strokeWidth="2" />
            <rect x="48" y="146" width="60" height="14" rx="4" fill="#38bdf8" stroke="#0f172a" strokeWidth="2" />
            <rect x="54" y="133" width="54" height="13" rx="4" fill="#f1f5f9" stroke="#0f172a" strokeWidth="2" />
            {/* Books Right */}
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
          {branding?.school_name || 'Local School Workspace'} &bull; Session {branding?.session || '2026-2027'}
        </div>
      </div>

      {/* Right Sign-In Form Panel */}
      <div className="flex-1 bg-white flex flex-col justify-between p-6 sm:p-12">
        <div className="w-full max-w-md mx-auto my-auto space-y-6">
          <div className="text-center space-y-1.5">
            <h1 className="text-2xl sm:text-3xl font-extrabold text-slate-900 tracking-tight">
              Welcome Back
            </h1>
            <p className="text-sm text-slate-500">
              Sign in to access your local school workspace.
            </p>
          </div>

          {error && (
            <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-700 text-xs font-semibold text-center">
              {error}
            </div>
          )}

          {activeLockConflict ? (
            <div className="space-y-4">
              <div className="p-4 rounded-xl bg-amber-50 border border-amber-200 text-amber-900 space-y-2">
                <div className="flex items-center gap-2 font-extrabold text-sm">
                  <Shield className="w-4 h-4 text-amber-600 shrink-0" />
                  Someone is using this account right now
                </div>
                <p className="text-xs leading-relaxed">
                  <strong>{activeLockConflict.email}</strong> is currently active on another PC. Please ask them to close the app or log out first so both PCs do not overwrite data.
                </p>
                <div className="bg-white/80 border border-amber-200/80 rounded-lg p-2.5 text-[11px] space-y-0.5 text-slate-700">
                  <div><strong>Active PC:</strong> {activeLockConflict.lock.deviceName || 'Another PC'}</div>
                  {activeLockConflict.lock.branchName && (
                    <div><strong>Branch:</strong> {activeLockConflict.lock.branchName}</div>
                  )}
                  <div>
                    <strong>Last Active:</strong>{' '}
                    {activeLockConflict.lock.lastHeartbeatAt
                      ? new Date(activeLockConflict.lock.lastHeartbeatAt).toLocaleString()
                      : 'Just now'}
                  </div>
                </div>
              </div>

              <button
                type="button"
                disabled={lockBusy}
                onClick={() => handleRetrySessionLock(false)}
                className="w-full py-2.5 rounded-lg bg-[#1d63ed] hover:bg-[#1552cc] disabled:opacity-60 text-white text-sm font-bold shadow-sm transition"
              >
                {lockBusy ? 'Checking...' : 'Check Again'}
              </button>

              <button
                type="button"
                disabled={lockBusy}
                onClick={() => {
                  if (confirm('Take over this account session? Only do this if the other PC crashed or lost power — any unsynced work on that PC may be missing.')) {
                    handleRetrySessionLock(true);
                  }
                }}
                className="w-full py-2 rounded-lg border border-amber-300 bg-amber-50 hover:bg-amber-100 disabled:opacity-60 text-amber-900 text-xs font-bold transition"
              >
                Force Take Over (If Other PC Crashed)
              </button>

              <button
                type="button"
                disabled={lockBusy}
                onClick={() => {
                  setActiveLockConflict(null);
                  setError('');
                }}
                className="w-full py-2 rounded-lg border border-slate-200 hover:bg-slate-50 text-slate-600 text-xs font-semibold transition"
              >
                Back / Use Another Account
              </button>
            </div>
          ) : pendingGoogleUnlock ? (
            <form onSubmit={handleSaveOfflineSetup} className="space-y-4">
              <div className="p-3 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-800 text-xs">
                <strong>Signed in as {pendingGoogleUnlock.email}.</strong> Set a Username &amp; Password so you can also unlock this software when working offline.
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1.5">
                  Offline Username
                </label>
                <div className="relative">
                  <User className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
                  <input
                    type="text"
                    value={setupUser}
                    onChange={(e) => setSetupUser(e.target.value)}
                    className="w-full pl-10 pr-3.5 py-2.5 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#1d63ed] text-slate-900"
                    placeholder="Choose offline username"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1.5">
                  Offline Password / PIN
                </label>
                <input
                  type="password"
                  value={setupPass}
                  onChange={(e) => setSetupPass(e.target.value)}
                  autoFocus
                  className="w-full px-3.5 py-2.5 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#1d63ed] text-slate-900"
                  placeholder="Create offline password or PIN"
                />
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1.5">
                  Confirm Password / PIN
                </label>
                <input
                  type="password"
                  value={setupConfirm}
                  onChange={(e) => setSetupConfirm(e.target.value)}
                  className="w-full px-3.5 py-2.5 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#1d63ed] text-slate-900"
                  placeholder="Re-enter password or PIN"
                />
              </div>

              <button
                type="submit"
                disabled={savingSetup}
                className="w-full py-2.5 rounded-lg bg-[#1d63ed] hover:bg-[#1552cc] disabled:opacity-60 text-white text-sm font-bold shadow-sm transition"
              >
                {savingSetup ? 'Saving...' : 'Save Offline Login & Continue'}
              </button>

              <button
                type="button"
                onClick={() => onUnlock(pendingGoogleUnlock.label)}
                className="w-full py-2 rounded-lg border border-slate-200 hover:bg-slate-50 text-slate-600 text-xs font-semibold transition"
              >
                Skip for Now (Require Google Sign-In Next Time)
              </button>
            </form>
          ) : (
            <>
              <button
                type="button"
                disabled={googleLoading}
                onClick={handleGoogleSignIn}
                className="w-full py-2.5 px-4 rounded-lg border border-slate-300 bg-white hover:bg-slate-50 disabled:opacity-60 text-slate-800 text-sm font-bold shadow-sm transition flex items-center justify-center gap-2.5"
              >
                <svg className="w-4 h-4 shrink-0" viewBox="0 0 24 24" aria-hidden="true">
                  <path fill="#4285F4" d="M23.745 12.27c0-.7-.06-1.4-.19-2.07H12v4.51h6.6c-.29 1.52-1.14 2.82-2.4 3.68v3.05h3.88c2.27-2.09 3.665-5.17 3.665-9.17Z" />
                  <path fill="#34A853" d="M12 24c3.24 0 5.95-1.08 7.93-2.91l-3.88-3.05c-1.08.72-2.45 1.16-4.05 1.16-3.12 0-5.77-2.11-6.72-4.96H1.29v3.14C3.26 21.3 7.31 24 12 24Z" />
                  <path fill="#FBBC05" d="M5.28 14.24c-.24-.72-.38-1.49-.38-2.24s.14-1.52.38-2.24V6.62H1.29C.47 8.24 0 10.06 0 12s.47 3.76 1.29 5.38l3.99-3.14Z" />
                  <path fill="#EA4335" d="M12 4.75c1.77 0 3.35.61 4.6 1.8l3.42-3.42C17.95 1.19 15.24 0 12 0 7.31 0 3.26 2.7 1.29 6.62l3.99 3.14c.95-2.85 3.6-4.96 6.72-4.96Z" />
                </svg>
                {googleLoading ? 'Waiting for Google Sign-In...' : 'Sign in with Google'}
              </button>

              {!offlineCredsReady ? (
                <p className="text-center text-xs text-slate-500 bg-slate-50 border border-slate-200 rounded-lg px-3 py-2.5">
                  Sign in with your Google account first. After signing in, you can set a Username &amp; Password for offline login.
                </p>
              ) : (
                <>
                  <div className="relative flex items-center py-0.5">
                    <div className="flex-grow border-t border-slate-200" />
                    <span className="mx-3 text-[11px] font-semibold uppercase tracking-wider text-slate-400">or offline login</span>
                    <div className="flex-grow border-t border-slate-200" />
                  </div>

                  <form onSubmit={handleSubmit} className="space-y-4">
                    <div>
                      <label className="block text-xs font-bold text-slate-700 mb-1.5">
                        Username
                      </label>
                      <div className="relative">
                        <User className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
                        <input
                          type="text"
                          value={username}
                          onChange={(e) => setUsername(e.target.value)}
                          className="w-full pl-10 pr-3.5 py-2.5 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#1d63ed] focus:border-[#1d63ed] text-slate-900"
                          placeholder="Enter your username"
                        />
                      </div>
                    </div>

                    <div>
                      <label className="block text-xs font-bold text-slate-700 mb-1.5">
                        Password
                      </label>
                      <div className="relative">
                        <input
                          type={showPass ? 'text' : 'password'}
                          value={password}
                          onChange={(e) => setPassword(e.target.value)}
                          className="w-full pl-3.5 pr-10 py-2.5 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#1d63ed] focus:border-[#1d63ed] text-slate-900"
                          placeholder="Enter your password or PIN"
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
                      className="w-full py-2.5 rounded-lg bg-[#1d63ed] hover:bg-[#1552cc] text-white text-sm font-bold shadow-sm transition"
                    >
                      Sign In Offline
                    </button>
                  </form>
                </>
              )}
            </>
          )}

          <div className="text-center text-xs text-slate-500">
            Need help?{' '}
            <a
              href="https://wa.me/923244201147"
              target="_blank"
              rel="noreferrer"
              className="text-[#1d63ed] font-semibold hover:underline"
            >
              Contact System Admin
            </a>{' '}
            &bull; Version {appVer} Local
          </div>
        </div>

        {/* Footer */}
        <div className="pt-6 text-center text-xs font-semibold text-slate-900">
          Developed by Danish Ishaque &nbsp;|&nbsp; Drop Solutions &nbsp;|&nbsp; +92 324 4201147
        </div>
      </div>
    </div>
  );
};

import React, { useEffect, useState } from 'react';
import {
  Eye, EyeOff, Shield, User, AlertTriangle, CheckCircle2, Database, KeyRound,
} from 'lucide-react';
import { SchoolSettings } from '../types';

interface LoginScreenProps {
  branding: SchoolSettings | null;
  onUnlock: (username: string) => void;
}

export const LoginScreen: React.FC<LoginScreenProps> = ({ branding, onUnlock }) => {
  const [schoolName, setSchoolName] = useState(branding?.school_name || 'School Management Pro');
  const [appVer, setAppVer] = useState('1.0.48');

  const [username, setUsername] = useState(() => {
    try { return localStorage.getItem('smp_remembered_user') || 'admin'; } catch { return 'admin'; }
  });
  const [password, setPassword] = useState('');
  const [rememberMe, setRememberMe] = useState(true);
  const [showPass, setShowPass] = useState(false);
  const [error, setError] = useState('');
  const [infoMsg, setInfoMsg] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const refreshStatus = async () => {
    try {
      const st = await window.api?.localAuthStatus?.();
      if (st?.schoolName) setSchoolName(st.schoolName);
    } catch {}
  };

  useEffect(() => {
    refreshStatus();
    window.api?.getAppVersion?.().then((v) => {
      if (v?.version) setAppVer(v.version);
    }).catch(() => {});
  }, []);

  const handleNormalLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setInfoMsg('');
    setSubmitting(true);
    try {
      const res = await window.api.localAuthLogin({ username, password });
      if (!res?.ok || !res.user) {
        setError(res?.error || 'Invalid username or password.');
        return;
      }
      const display = res.user.displayName || res.user.username;
      try {
        if (rememberMe) localStorage.setItem('smp_remembered_user', res.user.username);
        else localStorage.removeItem('smp_remembered_user');
        sessionStorage.removeItem('smp_emergency_session');
      } catch {}
      onUnlock(display);
    } catch (err: any) {
      setError(err?.message || 'Login failed.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleRestoreLocalBackup = async () => {
    setError('');
    setInfoMsg('');
    try {
      const res = await window.api.restoreBackup?.();
      if (!res || res.canceled) return;
      await refreshStatus();
      setInfoMsg('Local database backup restored successfully. Please sign in.');
    } catch (err: any) {
      setError(err?.message || 'Could not restore local backup file.');
    }
  };

  return (
    <div className="min-h-screen w-full flex flex-col md:flex-row bg-white select-none">
      {/* Left Hero Panel (Classic Teal/Emerald Design) */}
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
          {schoolName} &bull; Session {branding?.session || '2026-2027'}
        </div>
      </div>

      {/* Right Sign-In Form Panel */}
      <div className="flex-1 bg-white flex flex-col justify-between p-6 sm:p-10 overflow-y-auto">
        <div className="w-full max-w-md mx-auto my-auto space-y-5">
          <div className="text-center space-y-1.5">
            <h1 className="text-2xl sm:text-3xl font-extrabold text-slate-900 tracking-tight">
              Welcome Back
            </h1>
            <p className="text-xs sm:text-sm text-slate-500">
              Sign in to access your local school workspace.
            </p>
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

          <form onSubmit={handleNormalLogin} className="space-y-4">
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1.5">Username</label>
              <div className="relative">
                <User className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  required
                  value={username}
                  onChange={(e) => setUsername(e.target.value)}
                  placeholder="admin"
                  className="w-full pl-10 pr-3.5 py-2.5 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500 focus:border-blue-500"
                />
              </div>
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1.5">Password</label>
              <div className="relative">
                <KeyRound className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
                <input
                  type={showPass ? 'text' : 'password'}
                  required
                  autoFocus
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="Enter password"
                  className="w-full pl-10 pr-10 py-2.5 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500 focus:border-blue-500"
                />
                <button
                  type="button"
                  onClick={() => setShowPass((v) => !v)}
                  className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600"
                  title={showPass ? 'Hide password' : 'Show password'}
                >
                  {showPass ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                </button>
              </div>
            </div>

            <div className="flex items-center justify-between text-xs">
              <label className="flex items-center gap-2 text-slate-600 cursor-pointer">
                <input
                  type="checkbox"
                  checked={rememberMe}
                  onChange={(e) => setRememberMe(e.target.checked)}
                  className="rounded border-slate-300"
                />
                Remember username
              </label>
              <span className="text-[11px] text-slate-400">
                Default: <span className="font-mono text-slate-500">admin / 1234</span>
              </span>
            </div>

            <button
              type="submit"
              disabled={submitting}
              className="w-full py-2.5 rounded-lg bg-[#1d63ed] hover:bg-[#1552cc] text-white font-semibold text-sm shadow-sm transition disabled:opacity-50"
            >
              {submitting ? 'Signing in...' : 'Login'}
            </button>
          </form>

          <div className="pt-3 border-t border-slate-100 flex items-center justify-center">
            <button
              type="button"
              onClick={handleRestoreLocalBackup}
              className="px-3 py-1.5 rounded-lg border border-slate-200 hover:bg-slate-50 text-slate-600 text-xs font-semibold flex items-center gap-1.5 transition"
            >
              <Database className="w-3.5 h-3.5 text-slate-500" /> Restore Local Backup (.db)
            </button>
          </div>
        </div>

        <div className="pt-6 text-center text-[11px] text-slate-400">
          Offline Local Database &bull; v{appVer}
        </div>
      </div>
    </div>
  );
};

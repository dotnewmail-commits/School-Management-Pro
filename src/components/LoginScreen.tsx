import React, { useState } from 'react';
import { Eye, EyeOff, GraduationCap, Lock, LogIn, ShieldCheck } from 'lucide-react';
import { SchoolSettings } from '../types';

interface LoginScreenProps {
  branding: SchoolSettings | null;
  onUnlock: (username: string) => void;
}

export const LoginScreen: React.FC<LoginScreenProps> = ({ branding, onUnlock }) => {
  const defaultUser = branding?.admin_name?.trim() || 'Admin';
  const expectedPin = String(branding?.security_pin || '').trim() || '1234';
  const [username, setUsername] = useState(defaultUser);
  const [password, setPassword] = useState('');
  const [showPass, setShowPass] = useState(false);
  const [error, setError] = useState('');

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
    onUnlock(username.trim());
  };

  return (
    <div className="fixed inset-0 z-[95] bg-gradient-to-br from-slate-950 via-indigo-950 to-slate-900 flex items-center justify-center p-4">
      <div className="w-full max-w-md bg-white rounded-3xl shadow-2xl border border-slate-200 overflow-hidden">
        {/* Header */}
        <div className="bg-gradient-to-r from-indigo-700 via-blue-700 to-cyan-700 px-6 py-6 text-white text-center space-y-2">
          <div className="w-16 h-16 mx-auto rounded-2xl bg-white/15 border border-white/25 flex items-center justify-center overflow-hidden shadow-lg">
            {branding?.logo_data ? (
              <img
                src={branding.logo_data}
                alt="School Logo"
                className="w-full h-full object-contain p-1 bg-white"
              />
            ) : (
              <GraduationCap className="w-9 h-9 text-white" />
            )}
          </div>
          <h1 className="text-lg font-extrabold tracking-tight">
            {branding?.school_name || 'School Management Pro'}
          </h1>
          <p className="text-xs text-blue-100">
            Session {branding?.session || '2026-2027'} &bull; Authorized Access Only
          </p>
        </div>

        {/* Form */}
        <form onSubmit={handleSubmit} className="p-6 space-y-4">
          {error && (
            <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-700 text-xs font-semibold">
              {error}
            </div>
          )}

          <div>
            <label className="block text-xs font-bold text-slate-700 mb-1.5">
              Operator / Admin Username
            </label>
            <input
              type="text"
              value={username}
              onChange={(e) => setUsername(e.target.value)}
              className="w-full px-3.5 py-2.5 text-sm border border-slate-300 rounded-xl focus:outline-none focus:ring-2 focus:ring-indigo-500 text-slate-900"
              placeholder="Admin"
            />
          </div>

          <div>
            <label className="block text-xs font-bold text-slate-700 mb-1.5">
              Password / Security PIN
            </label>
            <div className="relative">
              <Lock className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
              <input
                type={showPass ? 'text' : 'password'}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                autoFocus
                className="w-full pl-10 pr-10 py-2.5 text-sm border border-slate-300 rounded-xl focus:outline-none focus:ring-2 focus:ring-indigo-500 text-slate-900"
                placeholder="Enter Password / PIN"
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
            {!branding?.security_pin && (
              <p className="mt-1.5 text-[11px] text-slate-500 flex items-center gap-1">
                <ShieldCheck className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
                Default PIN is <strong className="font-mono">1234</strong>. Change it anytime in Settings.
              </p>
            )}
          </div>

          <button
            type="submit"
            className="w-full py-2.5 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-sm font-bold shadow-md flex items-center justify-center gap-2 transition"
          >
            <LogIn className="w-4 h-4" /> Login to Software
          </button>

          <div className="pt-2 border-t border-slate-100 text-center text-[11px] text-slate-400">
            School Management Pro &bull; Drop Solution
          </div>
        </form>
      </div>
    </div>
  );
};

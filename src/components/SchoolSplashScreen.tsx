import React, { useEffect, useState } from 'react';
import { ArrowRight, GraduationCap, Sparkles } from 'lucide-react';
import { SchoolSettings } from '../types';

interface SchoolSplashScreenProps {
  branding: SchoolSettings | null;
  onFinish: () => void;
}

export const SchoolSplashScreen: React.FC<SchoolSplashScreenProps> = ({ branding, onFinish }) => {
  const [exiting, setExiting] = useState(false);
  const [logoFailed, setLogoFailed] = useState(false);

  const triggerExit = () => {
    if (exiting) return;
    setExiting(true);
    setTimeout(() => {
      onFinish();
    }, 380);
  };

  useEffect(() => {
    const autoTimer = setTimeout(() => {
      triggerExit();
    }, 2800);

    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Enter' || e.key === ' ' || e.key === 'Escape') {
        e.preventDefault();
        triggerExit();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => {
      clearTimeout(autoTimer);
      window.removeEventListener('keydown', onKey);
    };
  }, []);

  const logoSrc = branding?.logo_data || '/api/asset/mono.jpg';
  const schoolName = branding?.school_name || 'School Management Pro';
  const address = branding?.address || 'Academic & Financial Management System';
  const session = branding?.session || '2026-2027';

  return (
    <div
      className={`fixed inset-0 z-[100] flex flex-col items-center justify-center bg-gradient-to-br from-slate-950 via-indigo-950 to-slate-900 text-white overflow-hidden select-none transition-all duration-400 ${
        exiting ? 'opacity-0 scale-105 pointer-events-none' : 'opacity-100 scale-100'
      }`}
    >
      {/* Ambient Radial Glows */}
      <div className="pointer-events-none absolute -top-32 -left-32 w-96 h-96 rounded-full bg-indigo-500/20 blur-3xl" />
      <div className="pointer-events-none absolute -bottom-32 -right-32 w-96 h-96 rounded-full bg-blue-500/20 blur-3xl" />

      {/* Center Emblem & Details */}
      <div className="relative z-10 flex flex-col items-center text-center px-6 max-w-xl">
        {/* Animated Orbital Ring + School Logo */}
        <div className="relative w-36 h-36 sm:w-40 sm:h-40 flex items-center justify-center mb-6 smp-logo-pop">
          <div className="absolute inset-0 rounded-full border-2 border-dashed border-amber-400/50 smp-orbit-spin" />
          <div className="absolute inset-2 rounded-full border border-indigo-400/40" />
          <div className="w-28 h-28 sm:w-32 sm:h-32 rounded-full bg-white shadow-2xl shadow-indigo-950/80 border-4 border-amber-300/80 flex items-center justify-center overflow-hidden p-2">
            {!logoFailed ? (
              <img
                src={logoSrc}
                alt={schoolName}
                className="w-full h-full object-contain"
                onError={() => setLogoFailed(true)}
              />
            ) : (
              <GraduationCap className="w-14 h-14 text-indigo-700" />
            )}
          </div>
        </div>

        {/* School Name & Address */}
        <div className="smp-fade-up space-y-2">
          <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-white/10 border border-white/15 text-amber-300 text-xs font-bold tracking-wider uppercase">
            <Sparkles className="w-3.5 h-3.5" /> Academic Session {session}
          </div>
          <h1 className="text-2xl sm:text-3xl font-extrabold tracking-tight text-white drop-shadow">
            {schoolName}
          </h1>
          <p className="text-xs sm:text-sm text-slate-300 font-medium">{address}</p>
        </div>

        {/* Progress Bar */}
        <div className="w-64 sm:w-80 mt-7 space-y-2 smp-fade-up-delayed">
          <div className="h-1.5 w-full bg-white/15 rounded-full overflow-hidden">
            <div className="h-full bg-gradient-to-r from-amber-400 via-indigo-400 to-emerald-400 rounded-full smp-progress-fill" />
          </div>
          <div className="text-[11px] text-slate-300 tracking-wide">
            Loading School Database &amp; Workspace...
          </div>
        </div>

        {/* Instant Skip / Enter Button */}
        <button
          type="button"
          onClick={triggerExit}
          className="mt-6 px-5 py-2 rounded-xl bg-white/10 hover:bg-white/20 border border-white/20 text-xs font-bold text-white flex items-center gap-2 transition smp-fade-up-delayed"
        >
          Continue to Dashboard <ArrowRight className="w-3.5 h-3.5" />
        </button>

        {/* Developer & Company Branding */}
        <div className="mt-8 pt-4 border-t border-white/10 w-full max-w-md smp-fade-up-delayed">
          <div className="text-[11px] text-slate-300 font-semibold tracking-wide">
            Developed by <span className="text-amber-300 font-bold">Danish Ishaque</span> &bull;{' '}
            <span className="text-white font-bold">Drop Solution</span>
          </div>
          <div className="text-[11px] text-indigo-200 mt-0.5 font-mono">
            Phone / WhatsApp: <span className="text-white font-bold">03244201147</span>
          </div>
        </div>
      </div>
    </div>
  );
};

import React, { useEffect, useState } from 'react';
import { CheckCircle2, AlertCircle, Info, AlertTriangle, X } from 'lucide-react';
import { ToastPayload, ToastType } from '../utils/toast';

const ICON_MAP: Record<ToastType, React.ReactNode> = {
  success: <CheckCircle2 className="w-4 h-4 text-emerald-500 shrink-0" />,
  error: <AlertCircle className="w-4 h-4 text-rose-500 shrink-0" />,
  warning: <AlertTriangle className="w-4 h-4 text-amber-500 shrink-0" />,
  info: <Info className="w-4 h-4 text-blue-500 shrink-0" />,
};

const BORDER_MAP: Record<ToastType, string> = {
  success: 'border-emerald-200 bg-emerald-50/95 text-emerald-950',
  error: 'border-rose-200 bg-rose-50/95 text-rose-950',
  warning: 'border-amber-200 bg-amber-50/95 text-amber-950',
  info: 'border-slate-200 bg-white/95 text-slate-900',
};

export const ToastContainer: React.FC = () => {
  const [toasts, setToasts] = useState<ToastPayload[]>([]);

  useEffect(() => {
    const onToast = (e: Event) => {
      const detail = (e as CustomEvent<ToastPayload>).detail;
      if (!detail?.message) return;
      setToasts((prev) => [...prev.slice(-4), detail]);
      const timeout = detail.durationMs ?? 3500;
      setTimeout(() => {
        setToasts((prev) => prev.filter((t) => t.id !== detail.id));
      }, timeout);
    };

    window.addEventListener('app:toast', onToast);
    return () => window.removeEventListener('app:toast', onToast);
  }, []);

  if (toasts.length === 0) return null;

  return (
    <div className="fixed bottom-4 right-4 z-[90] flex flex-col gap-2 max-w-sm w-full pointer-events-none no-print">
      {toasts.map((t) => (
        <div
          key={t.id}
          className={`pointer-events-auto flex items-start gap-2.5 px-3.5 py-2.5 rounded-xl border shadow-lg backdrop-blur-sm text-xs sm:text-sm font-medium transition-all ${BORDER_MAP[t.type]}`}
        >
          <div className="mt-0.5">{ICON_MAP[t.type]}</div>
          <div className="flex-1 leading-snug">{t.message}</div>
          <button
            type="button"
            onClick={() => setToasts((prev) => prev.filter((item) => item.id !== t.id))}
            className="p-0.5 rounded hover:bg-black/5 opacity-60 hover:opacity-100 transition shrink-0"
            aria-label="Dismiss notification"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      ))}
    </div>
  );
};

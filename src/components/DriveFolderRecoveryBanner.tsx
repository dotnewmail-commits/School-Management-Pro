import React, { useEffect, useState } from 'react';
import { AlertTriangle, FolderPlus, FolderSearch, RefreshCw, User, Clock } from 'lucide-react';
import { GoogleOAuthState } from '../types';
import { GoogleAccountSetupModal } from './GoogleAccountSetupModal';
import { showToast } from '../utils/toast';

export const DriveFolderRecoveryBanner: React.FC = () => {
  const [issue, setIssue] = useState<{
    reason?: string;
    confirmedDeleted?: boolean;
    message?: string;
  } | null>(null);
  const [minimized, setMinimized] = useState(false);
  const [busy, setBusy] = useState(false);
  const [oauthState, setOauthState] = useState<GoogleOAuthState | null>(null);
  const [setupOpen, setSetupOpen] = useState(false);
  const [setupMode, setSetupMode] = useState<'setup' | 'change_folder' | 'discover_restore'>('change_folder');

  const checkFolder = async () => {
    try {
      const st = await window.api.googleAuthGetState?.();
      setOauthState(st || null);
      if (!st?.connected || !st?.driveFolderId) return;
      const v = await window.api.googleVerifyDriveFolder();
      if (v && !v.ok && !v.transient && v.reason !== 'not_signed_in' && v.reason !== 'not_configured') {
        setIssue(v);
      } else if (v?.ok) {
        setIssue(null);
      }
    } catch {}
  };

  useEffect(() => {
    const t = setTimeout(checkFolder, 2500);
    const unsub = window.api.onGoogleFolderHealth?.((health) => {
      if (health && !health.ok && !health.transient) {
        setIssue(health);
        setMinimized(false);
      }
    });
    const onOnline = () => {
      checkFolder();
    };
    window.addEventListener('online', onOnline);
    return () => {
      clearTimeout(t);
      if (unsub) unsub();
      window.removeEventListener('online', onOnline);
    };
  }, []);

  if (!issue) {
    return (
      <GoogleAccountSetupModal
        open={setupOpen}
        state={oauthState}
        initialMode={setupMode}
        onClose={() => setSetupOpen(false)}
        onCompleted={async (nextState, message) => {
          setOauthState(nextState);
          setSetupOpen(false);
          showToast(message, 'success');
        }}
      />
    );
  }

  const displayMsg = issue.confirmedDeleted
    ? 'Your Google Drive backup folder has been deleted. Your existing local database remains safe. Please select or create a new backup folder to resume automatic backups.'
    : (issue.message || 'Your Google Drive backup folder is currently inaccessible. Your existing local database remains safe.');

  const handleRetry = async () => {
    setBusy(true);
    try {
      const v = await window.api.googleVerifyDriveFolder();
      if (v?.ok) {
        setIssue(null);
        showToast('Google Drive backup folder connection restored!', 'success');
      } else if (v && !v.transient) {
        setIssue(v);
        showToast(v.message || 'Folder still inaccessible.', 'error');
      } else if (v?.transient) {
        showToast(v.message || 'Network offline — local database remains safe.', 'info');
      }
    } finally {
      setBusy(false);
    }
  };

  const handleReconnect = async () => {
    setBusy(true);
    try {
      const res = await window.api.googleSignIn('backup');
      if (res?.state) setOauthState(res.state);
      await checkFolder();
    } catch (err: any) {
      showToast(err?.message || 'Google reconnect failed.', 'error');
    } finally {
      setBusy(false);
    }
  };

  return (
    <>
      {minimized ? (
        <div className="bg-amber-50 border-b border-amber-300 px-4 py-1.5 flex items-center justify-between gap-3 text-xs text-amber-950 no-print">
          <div className="flex items-center gap-2 font-semibold truncate">
            <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0" />
            <span className="truncate">{displayMsg}</span>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => setMinimized(false)}
              className="px-2.5 py-1 bg-amber-600 hover:bg-amber-700 text-white rounded-lg font-bold"
            >
              Recover Backup Folder
            </button>
          </div>
        </div>
      ) : (
        <div className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4 no-print">
          <div className="bg-white rounded-2xl border border-amber-300 shadow-2xl max-w-lg w-full p-5 space-y-4">
            <div className="flex items-start gap-3">
              <div className="p-2.5 bg-amber-100 rounded-xl text-amber-700 shrink-0">
                <AlertTriangle className="w-6 h-6" />
              </div>
              <div className="space-y-1">
                <h3 className="text-sm font-bold text-slate-900">
                  {issue.confirmedDeleted ? 'Google Drive Backup Folder Deleted' : 'Google Drive Backup Folder Inaccessible'}
                </h3>
                <p className="text-xs text-slate-700 leading-relaxed">{displayMsg}</p>
                {oauthState?.user?.email && (
                  <p className="text-[11px] text-slate-500">
                    Account: <strong>{oauthState.user.email}</strong> • School: <strong>{oauthState.schoolName || 'Main School'}</strong>
                  </p>
                )}
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-xs">
              <button
                type="button"
                disabled={busy}
                onClick={() => { setSetupMode('change_folder'); setSetupOpen(true); }}
                className="px-3 py-2 bg-sky-600 hover:bg-sky-700 text-white rounded-xl font-bold flex items-center justify-center gap-1.5"
              >
                <FolderSearch className="w-3.5 h-3.5" /> Select New Backup Folder
              </button>
              <button
                type="button"
                disabled={busy}
                onClick={() => { setSetupMode('setup'); setSetupOpen(true); }}
                className="px-3 py-2 bg-emerald-600 hover:bg-emerald-700 text-white rounded-xl font-bold flex items-center justify-center gap-1.5"
              >
                <FolderPlus className="w-3.5 h-3.5" /> Create New Backup Folder
              </button>
              <button
                type="button"
                disabled={busy}
                onClick={handleReconnect}
                className="px-3 py-2 bg-slate-800 hover:bg-slate-900 text-white rounded-xl font-bold flex items-center justify-center gap-1.5"
              >
                <User className="w-3.5 h-3.5 text-sky-400" /> Reconnect Google Account
              </button>
              <button
                type="button"
                disabled={busy}
                onClick={handleRetry}
                className="px-3 py-2 bg-slate-100 hover:bg-slate-200 text-slate-800 border border-slate-300 rounded-xl font-bold flex items-center justify-center gap-1.5"
              >
                <RefreshCw className={`w-3.5 h-3.5 ${busy ? 'animate-spin' : ''}`} /> Retry Connection
              </button>
            </div>

            <div className="flex justify-end pt-1 border-t border-slate-100">
              <button
                type="button"
                onClick={() => setMinimized(true)}
                className="px-3 py-1.5 text-xs font-semibold text-slate-600 hover:text-slate-900 flex items-center gap-1"
              >
                <Clock className="w-3.5 h-3.5" /> Remind Me Later
              </button>
            </div>
          </div>
        </div>
      )}

      <GoogleAccountSetupModal
        open={setupOpen}
        state={oauthState}
        initialMode={setupMode}
        onClose={() => setSetupOpen(false)}
        onCompleted={async (nextState, message, shouldReload) => {
          setOauthState(nextState);
          setSetupOpen(false);
          setIssue(null);
          showToast(message, 'success');
          // Upload full verified snapshot of current local database to newly registered folder
          try {
            const bk = await window.api.googleDriveBackupNow();
            if (bk?.ok) {
              showToast('Local database snapshot uploaded & verified in new Drive folder!', 'success');
            }
          } catch {}
          if (shouldReload) {
            setTimeout(() => window.location.reload(), 600);
          }
        }}
      />
    </>
  );
};

import React, { useEffect, useState } from 'react';
import { Usb, RefreshCw, FolderOpen, FileKey, ShieldCheck, AlertTriangle, CheckCircle2, Users, History, Lock } from 'lucide-react';
import { showToast } from '../utils/toast';

export const LocalUsbBackupSettingsPanel: React.FC = () => {
  const [status, setStatus] = useState<any>(null);
  const [usb, setUsb] = useState<any>(null);
  const [busy, setBusy] = useState(false);
  const [showHistory, setShowHistory] = useState(false);
  const [users, setUsers] = useState<any[]>([]);
  const [auditLogs, setAuditLogs] = useState<any[]>([]);
  const [conflict, setConflict] = useState<any>(null);

  // Register / Replace USB modal state
  const [showRegModal, setShowRegModal] = useState(false);
  const [regFolder, setRegFolder] = useState('');
  const [regRoot, setRegRoot] = useState('');
  const [regRecoveryPass, setRegRecoveryPass] = useState('');
  const [explicitReplace, setExplicitReplace] = useState(false);

  // New user form
  const [newUser, setNewUser] = useState({ username: '', displayName: '', role: 'staff' as 'admin' | 'staff', password: '' });

  const loadAll = async () => {
    try {
      const [st, u, usrList, logs] = await Promise.all([
        window.api.localAuthStatus(),
        window.api.usbSyncDetect(),
        window.api.localAuthListUsers().catch(() => []),
        window.api.localAuthGetAuditLogs().catch(() => []),
      ]);
      setStatus(st);
      setUsb(u);
      setUsers(Array.isArray(usrList) ? usrList : []);
      setAuditLogs(Array.isArray(logs) ? logs : []);
    } catch {}
  };

  useEffect(() => {
    loadAll();
  }, []);

  const syncState = status?.syncState || {};
  const isConnected = usb?.status === 'registered_usb_detected';

  const handleSyncNow = async () => {
    setBusy(true);
    setConflict(null);
    try {
      const res = await window.api.usbSyncSyncNow();
      if (res?.conflict) {
        setConflict(res);
        showToast(res.message, 'error');
      } else if (res?.ok) {
        showToast(res.message || 'Synchronization complete — Safe to Remove USB.', 'success');
        await loadAll();
      } else {
        showToast(res?.message || 'Could not synchronize with USB.', 'error');
      }
    } catch (err: any) {
      showToast(err?.message || 'USB sync failed.', 'error');
    } finally {
      setBusy(false);
    }
  };

  const handleBackupNow = async () => {
    if (!usb?.folderPath) {
      showToast('Connect your registered USB drive first.', 'error');
      return;
    }
    setBusy(true);
    try {
      const res = await window.api.usbSyncBackupNow({ folderPath: usb.folderPath });
      if (res?.ok) {
        showToast('Encrypted backup saved & verified — Safe to Remove USB.', 'success');
        await loadAll();
      }
    } catch (err: any) {
      showToast(err?.message || 'USB backup failed.', 'error');
    } finally {
      setBusy(false);
    }
  };

  const handleRestoreFile = async () => {
    const picked = await window.api.usbSyncChooseBackupFile();
    if (picked.canceled || !picked.filePath) return;
    const recPass = window.prompt('Enter your Backup Recovery Password to decrypt & restore:');
    if (!recPass) return;
    setBusy(true);
    try {
      const res = await window.api.usbSyncRestoreFile({ filePath: picked.filePath, recoveryPassword: recPass });
      if (res?.ok) {
        showToast('Encrypted backup restored! Reloading...', 'success');
        setTimeout(() => window.location.reload(), 800);
      }
    } catch (err: any) {
      showToast(err?.message || 'Failed to decrypt or restore backup.', 'error');
    } finally {
      setBusy(false);
    }
  };

  const handleRegisterSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!regFolder || !regRecoveryPass) {
      showToast('Select a USB folder and enter recovery password.', 'error');
      return;
    }
    setBusy(true);
    try {
      const res = await window.api.usbSyncRegisterUsb({
        driveRoot: regRoot,
        folderPath: regFolder,
        recoveryPassword: regRecoveryPass,
        isReplacement: explicitReplace,
      });
      setShowRegModal(false);
      setRegRecoveryPass('');
      showToast(res?.message || 'USB registered!', 'success');
      await loadAll();
    } catch (err: any) {
      showToast(err?.message || 'Failed to register USB.', 'error');
    } finally {
      setBusy(false);
    }
  };

  const handleCreateUser = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await window.api.localAuthCreateUser(newUser);
      setNewUser({ username: '', displayName: '', role: 'staff', password: '' });
      showToast('Local user account created!', 'success');
      await loadAll();
    } catch (err: any) {
      showToast(err?.message || 'Failed to create user.', 'error');
    }
  };

  return (
    <div className="space-y-4">
      {/* Local & USB Backup Card */}
      <div className="bg-white rounded-2xl border border-slate-200 shadow-sm p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-start gap-3">
            <div className="p-2.5 bg-sky-50 border border-sky-200 rounded-xl text-sky-700 shrink-0">
              <Usb className="w-5 h-5" />
            </div>
            <div>
              <h2 className="font-bold text-slate-800 text-sm">Local &amp; Encrypted USB Backup / Two-Way Sync</h2>
              <p className="text-xs text-slate-500">
                All school records are saved internally in SQLite. Connect your registered USB drive to transfer encrypted updates between School and Home without internet.
              </p>
            </div>
          </div>
          <span className={`px-2.5 py-1 rounded-full text-[11px] font-bold border ${isConnected ? 'bg-emerald-50 text-emerald-700 border-emerald-200' : 'bg-amber-50 text-amber-800 border-amber-200'}`}>
            {isConnected ? `Registered USB Connected (${usb.drive?.driveLetter})` : (usb?.status?.replace(/_/g, ' ') || 'USB Not Connected')}
          </span>
        </div>

        <div className="p-3 bg-slate-50 border border-slate-200 rounded-xl grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2 text-[11px]">
          <div><span className="font-semibold text-slate-500">School:</span> <span className="font-bold text-slate-800">{status?.schoolName || 'School Management Pro'}</span></div>
          <div><span className="font-semibold text-slate-500">Local DB:</span> <span className="font-mono text-[10px] text-slate-700 break-all">{status?.dbPath || '—'}</span></div>
          <div><span className="font-semibold text-slate-500">DB Revision:</span> <span className="font-mono font-bold text-slate-800">{syncState.revisionId || 'rev-1'}</span></div>
          <div><span className="font-semibold text-slate-500">USB ID:</span> <span className="font-mono text-slate-700">{syncState.usbRegistrationId ? `${syncState.usbRegistrationId.slice(0, 14)} (Gen ${syncState.registrationGeneration || 1})` : 'Not registered'}</span></div>
          <div><span className="font-semibold text-slate-500">USB Folder:</span> <span className="font-mono text-slate-700">{usb?.folderPath || syncState.usbRelativeFolder || '—'}</span></div>
          <div><span className="font-semibold text-slate-500">Pending Changes:</span> <span className={`font-bold ${syncState.hasLocalChanges ? 'text-amber-700' : 'text-emerald-700'}`}>{syncState.hasLocalChanges ? 'Yes (Needs USB Sync)' : 'Up to date'}</span></div>
          <div><span className="font-semibold text-slate-500">Last Backup:</span> <span className="text-slate-700">{syncState.lastBackupAt ? new Date(syncState.lastBackupAt).toLocaleString() : 'Never'}</span></div>
          <div><span className="font-semibold text-slate-500">Last Sync:</span> <span className="text-slate-700">{syncState.lastSyncAt ? new Date(syncState.lastSyncAt).toLocaleString() : 'Never'}</span></div>
          <div>
            <span className="font-semibold text-slate-500">Auto-Sync Interval:</span>{' '}
            <select
              value={syncState.autoSyncIntervalMin || 5}
              onChange={async (e) => {
                await window.api.usbSyncUpdateConfig({ autoSyncIntervalMin: Number(e.target.value) });
                await loadAll();
              }}
              className="ml-1 px-1.5 py-0.5 border border-slate-300 rounded bg-white text-[11px]"
            >
              <option value={1}>1 min</option>
              <option value={5}>5 min</option>
              <option value={15}>15 min</option>
              <option value={30}>30 min</option>
            </select>
          </div>
        </div>

        {conflict && (
          <div className="p-3 bg-amber-50 border border-amber-300 rounded-xl text-xs space-y-2">
            <div className="font-bold text-amber-900 flex items-center gap-1.5">
              <AlertTriangle className="w-4 h-4" /> Synchronization Conflict Detected
            </div>
            <p className="text-amber-900">{conflict.message}</p>
            <div className="flex gap-2">
              <button type="button" onClick={async () => { await window.api.usbSyncSyncNow({ resolution: 'use_usb' }); setConflict(null); await loadAll(); showToast('Restored USB version.', 'success'); }} className="px-3 py-1.5 bg-amber-600 text-white rounded-lg font-bold">Use USB Database</button>
              <button type="button" onClick={async () => { await window.api.usbSyncSyncNow({ resolution: 'use_local' }); setConflict(null); await loadAll(); showToast('Kept local DB & updated USB.', 'success'); }} className="px-3 py-1.5 bg-sky-600 text-white rounded-lg font-bold">Keep Local &amp; Overwrite USB</button>
            </div>
          </div>
        )}

        <div className="flex flex-wrap gap-2 text-xs">
          <button type="button" disabled={busy} onClick={loadAll} className="px-3 py-2 bg-slate-100 hover:bg-slate-200 border border-slate-300 rounded-xl font-bold flex items-center gap-1.5">
            <RefreshCw className="w-3.5 h-3.5" /> Detect USB
          </button>
          <button type="button" disabled={busy} onClick={handleSyncNow} className="px-3 py-2 bg-sky-600 hover:bg-sky-700 text-white rounded-xl font-bold flex items-center gap-1.5">
            <CheckCircle2 className="w-3.5 h-3.5" /> Sync Now (Two-Way)
          </button>
          <button type="button" disabled={busy || !isConnected} onClick={handleBackupNow} className="px-3 py-2 bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 text-white rounded-xl font-bold flex items-center gap-1.5">
            <ShieldCheck className="w-3.5 h-3.5" /> Backup Now
          </button>
          <button type="button" disabled={busy} onClick={handleRestoreFile} className="px-3 py-2 bg-amber-600 hover:bg-amber-700 text-white rounded-xl font-bold flex items-center gap-1.5">
            <FileKey className="w-3.5 h-3.5" /> Restore Encrypted Backup
          </button>
          <button type="button" onClick={() => setShowRegModal((v) => !v)} className="px-3 py-2 bg-slate-900 hover:bg-slate-800 text-white rounded-xl font-bold flex items-center gap-1.5">
            <Usb className="w-3.5 h-3.5 text-sky-400" /> {syncState.usbRegistrationId ? 'Replace / Change USB' : 'Register USB'}
          </button>
          {usb?.folderPath && (
            <button type="button" onClick={() => window.api.usbSyncOpenFolder(usb.folderPath)} className="px-3 py-2 bg-white hover:bg-slate-50 border border-slate-300 rounded-xl font-bold flex items-center gap-1.5">
              <FolderOpen className="w-3.5 h-3.5" /> Open USB Folder
            </button>
          )}
          <button type="button" onClick={() => setShowHistory((v) => !v)} className="px-3 py-2 bg-white hover:bg-slate-50 border border-slate-300 rounded-xl font-bold flex items-center gap-1.5">
            <History className="w-3.5 h-3.5" /> {showHistory ? 'Hide History' : 'View Backup History'}
          </button>
        </div>

        {showRegModal && (
          <form onSubmit={handleRegisterSubmit} className="p-3 bg-sky-50 border border-sky-200 rounded-xl space-y-2.5 text-xs">
            <div className="font-bold text-sky-900">Register or Replace USB Backup Device</div>
            <div className="flex items-center gap-2">
              <button type="button" onClick={async () => { const r = await window.api.usbSyncChooseFolder(); if (!r.canceled && r.folderPath) { setRegFolder(r.folderPath); setRegRoot(r.driveRoot || ''); } }} className="px-3 py-1.5 bg-white border border-slate-300 rounded-lg font-semibold">
                Select USB Folder
              </button>
              <span className="font-mono text-[11px] text-slate-700 truncate">{regFolder || 'No folder selected'}</span>
            </div>
            <input required type="password" value={regRecoveryPass} onChange={(e) => setRegRecoveryPass(e.target.value)} placeholder="Backup Recovery Password (AES-256-GCM)" className="w-full px-3 py-1.5 border border-slate-300 rounded-lg bg-white" />
            {syncState.usbRegistrationId && (
              <label className="flex items-center gap-2 text-[11px] text-amber-900 font-semibold cursor-pointer">
                <input type="checkbox" checked={explicitReplace} onChange={(e) => setExplicitReplace(e.target.checked)} />
                <span>Generate a new USB Registration ID (only check this if replacing a lost/damaged USB)</span>
              </label>
            )}
            <div className="flex gap-2">
              <button type="submit" disabled={busy} className="px-4 py-1.5 bg-sky-600 text-white rounded-lg font-bold">Register USB &amp; Create Encrypted Backup</button>
              <button type="button" onClick={() => setShowRegModal(false)} className="px-3 py-1.5 bg-white border border-slate-300 rounded-lg font-semibold">Cancel</button>
            </div>
          </form>
        )}

        {showHistory && (
          <div className="p-3 bg-slate-50 border border-slate-200 rounded-xl space-y-2 text-[11px]">
            <div className="font-bold text-slate-700">Synchronization &amp; Audit History</div>
            <div className="max-h-44 overflow-y-auto divide-y divide-slate-200">
              {(syncState.syncLogs || []).map((l: any, i: number) => (
                <div key={i} className="py-1 flex items-center justify-between gap-2">
                  <span className="font-bold uppercase text-[10px] px-1.5 py-0.5 bg-white border rounded">{l.direction}</span>
                  <span className="font-mono text-slate-700">{l.revisionId} ({Math.round((l.sizeBytes || 0) / 1024)} KB)</span>
                  <span className="text-slate-500">{l.operator}</span>
                  <span className="text-slate-400">{new Date(l.at).toLocaleString()}</span>
                </div>
              ))}
              {auditLogs.slice(0, 15).map((a: any) => (
                <div key={`a-${a.id}`} className="py-1 flex items-center justify-between gap-2 text-slate-600">
                  <span className="font-semibold uppercase text-[10px] px-1.5 py-0.5 bg-amber-50 border border-amber-200 rounded">{a.event_type}</span>
                  <span className="truncate flex-1">{a.username} — {a.details}</span>
                  <span className="text-slate-400">{new Date(a.at).toLocaleString()}</span>
                </div>
              ))}
            </div>
          </div>
        )}
      </div>

      {/* Local User Accounts & Permissions */}
      <div className="bg-white rounded-2xl border border-slate-200 shadow-sm p-5 space-y-3">
        <div className="flex items-center gap-2 font-bold text-slate-800 text-sm">
          <Users className="w-4 h-4 text-sky-600" /> Local User Accounts &amp; Role Permissions
        </div>
        <div className="overflow-x-auto border border-slate-200 rounded-xl">
          <table className="w-full text-xs text-left">
            <thead className="bg-slate-50 border-b border-slate-200 text-slate-600">
              <tr>
                <th className="px-3 py-2">Username</th>
                <th className="px-3 py-2">Display Name</th>
                <th className="px-3 py-2">Role</th>
                <th className="px-3 py-2">Status</th>
                <th className="px-3 py-2">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {users.map((u) => (
                <tr key={u.id}>
                  <td className="px-3 py-2 font-mono font-bold">{u.username}</td>
                  <td className="px-3 py-2">{u.display_name}</td>
                  <td className="px-3 py-2 uppercase font-bold text-[10px]">{u.role}</td>
                  <td className="px-3 py-2">{u.is_active ? <span className="text-emerald-700 font-bold">Active</span> : <span className="text-red-600 font-bold">Inactive</span>}</td>
                  <td className="px-3 py-2 flex gap-2">
                    <button
                      type="button"
                      onClick={async () => {
                        await window.api.localAuthUpdateUser({ id: u.id, isActive: !u.is_active });
                        await loadAll();
                      }}
                      className="px-2 py-1 border border-slate-300 rounded text-[11px] font-semibold"
                    >
                      {u.is_active ? 'Deactivate' : 'Activate'}
                    </button>
                    <button
                      type="button"
                      onClick={async () => {
                        const np = window.prompt(`Enter new password for ${u.username} (min 4 chars):`);
                        if (!np) return;
                        await window.api.localAuthUpdateUser({ id: u.id, newPassword: np });
                        showToast(`Password updated for ${u.username}. Sync USB to transfer to other PC.`, 'success');
                      }}
                      className="px-2 py-1 border border-slate-300 rounded text-[11px] font-semibold flex items-center gap-1"
                    >
                      <Lock className="w-3 h-3" /> Change Password
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <form onSubmit={handleCreateUser} className="grid grid-cols-1 sm:grid-cols-5 gap-2 text-xs pt-1">
          <input required value={newUser.username} onChange={(e) => setNewUser({ ...newUser, username: e.target.value })} placeholder="New username" className="px-2.5 py-1.5 border border-slate-300 rounded-lg" />
          <input required value={newUser.displayName} onChange={(e) => setNewUser({ ...newUser, displayName: e.target.value })} placeholder="Full name" className="px-2.5 py-1.5 border border-slate-300 rounded-lg" />
          <select value={newUser.role} onChange={(e) => setNewUser({ ...newUser, role: e.target.value as any })} className="px-2.5 py-1.5 border border-slate-300 rounded-lg bg-white">
            <option value="staff">Staff</option>
            <option value="admin">Administrator</option>
          </select>
          <input required type="password" value={newUser.password} onChange={(e) => setNewUser({ ...newUser, password: e.target.value })} placeholder="Password" className="px-2.5 py-1.5 border border-slate-300 rounded-lg" />
          <button type="submit" className="px-3 py-1.5 bg-slate-900 text-white rounded-lg font-bold">Add User</button>
        </form>
      </div>
    </div>
  );
};

import React, { useEffect, useState } from 'react';
import { RefreshCw, FolderOpen, Database, Users, Lock, Upload } from 'lucide-react';
import { showToast } from '../utils/toast';

export const LocalUsbBackupSettingsPanel: React.FC = () => {
  const [dataInfo, setDataInfo] = useState<any>(null);
  const [busy, setBusy] = useState(false);
  const [users, setUsers] = useState<any[]>([]);

  // New user form
  const [newUser, setNewUser] = useState({ username: '', displayName: '', role: 'staff' as 'admin' | 'staff', password: '' });

  // Change password modal state (window.prompt is unsupported in Electron)
  const [pwModalUser, setPwModalUser] = useState<{ id: number; username: string; display_name?: string } | null>(null);
  const [pwNew, setPwNew] = useState('');
  const [pwConfirm, setPwConfirm] = useState('');
  const [pwError, setPwError] = useState('');
  const [pwSaving, setPwSaving] = useState(false);

  const loadAll = async () => {
    try {
      const [folder, usrList] = await Promise.all([
        window.api.getDataFolder?.().catch(() => null),
        window.api.localAuthListUsers?.().catch(() => []),
      ]);
      setDataInfo(folder);
      setUsers(Array.isArray(usrList) ? usrList : []);
    } catch {}
  };

  useEffect(() => {
    loadAll();
  }, []);

  const handleSaveLocalBackup = async () => {
    setBusy(true);
    try {
      const res = await window.api.backupNow?.();
      if (res?.dailyPath) {
        showToast(`Local backup saved: ${res.dailyPath}`, 'success');
      } else {
        showToast('Local database backup saved.', 'success');
      }
      await loadAll();
    } catch (err: any) {
      showToast(err?.message || 'Backup failed.', 'error');
    } finally {
      setBusy(false);
    }
  };

  const handleRestoreLocalBackup = async () => {
    if (!window.confirm('Restore a local .db backup file? Your current database will be backed up first.')) return;
    setBusy(true);
    try {
      const res = await window.api.restoreBackup?.();
      if (!res || res.canceled) return;
      showToast('Local backup restored! Reloading workspace...', 'success');
      setTimeout(() => window.location.reload(), 600);
    } catch (err: any) {
      showToast(err?.message || 'Restore failed.', 'error');
    } finally {
      setBusy(false);
    }
  };

  const handleChooseFolder = async () => {
    setBusy(true);
    try {
      const res = await window.api.chooseDataFolder?.();
      if (res && !res.canceled) {
        showToast(`Local data & backup folder set to: ${res.dataRoot}`, 'success');
        await loadAll();
      }
    } catch (err: any) {
      showToast(err?.message || 'Could not change folder.', 'error');
    } finally {
      setBusy(false);
    }
  };

  const handleCreateUser = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await window.api.localAuthCreateUser({ ...newUser, permissions: newUser.role === 'admin' ? ['*'] : ['basic'] });
      setNewUser({ username: '', displayName: '', role: 'staff', password: '' });
      showToast('User account created.', 'success');
      await loadAll();
    } catch (err: any) {
      showToast(err?.message || 'Could not create user.', 'error');
    }
  };

  const handleSavePassword = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!pwModalUser) return;
    if (pwNew.length < 4) {
      setPwError('Password must be at least 4 characters.');
      return;
    }
    if (pwNew !== pwConfirm) {
      setPwError('Passwords do not match.');
      return;
    }
    setPwSaving(true);
    setPwError('');
    try {
      await window.api.localAuthUpdateUser({ id: pwModalUser.id, newPassword: pwNew });
      showToast(`Password updated for ${pwModalUser.username}.`, 'success');
      setPwModalUser(null);
      setPwNew('');
      setPwConfirm('');
      await loadAll();
    } catch (err: any) {
      setPwError(err?.message || 'Failed to update password.');
    } finally {
      setPwSaving(false);
    }
  };

  return (
    <div className="space-y-5">
      {/* Local Backup File Card */}
      <div className="bg-white rounded-2xl border border-slate-200 shadow-sm p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 pb-3">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-700 flex items-center justify-center">
              <Database className="w-5 h-5" />
            </div>
            <div>
              <h2 className="font-bold text-slate-900 text-sm">Local Backup File Management</h2>
              <p className="text-xs text-slate-500">Save or restore local SQLite (.db) backup files directly on this PC.</p>
            </div>
          </div>
          <span className="px-3 py-1 rounded-full text-xs font-bold bg-emerald-100 text-emerald-800">
            Local Database Active
          </span>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-3 text-xs">
          <div className="p-3 bg-slate-50 rounded-xl border border-slate-200">
            <div className="text-slate-500 font-semibold">Active Database File</div>
            <div className="font-mono text-slate-800 truncate mt-0.5">{dataInfo?.dbPath || 'Local SQLite'}</div>
          </div>
          <div className="p-3 bg-slate-50 rounded-xl border border-slate-200">
            <div className="text-slate-500 font-semibold">Daily Backup Folder</div>
            <div className="font-mono text-slate-800 truncate mt-0.5">{dataInfo?.dailyDir || 'Daily_Backups'}</div>
          </div>
        </div>

        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            disabled={busy}
            onClick={handleSaveLocalBackup}
            className="px-3 py-2 bg-emerald-600 hover:bg-emerald-700 text-white rounded-xl text-xs font-bold flex items-center gap-1.5"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${busy ? 'animate-spin' : ''}`} /> Save Local Backup Now
          </button>
          <button
            type="button"
            disabled={busy}
            onClick={handleRestoreLocalBackup}
            className="px-3 py-2 bg-amber-600 hover:bg-amber-700 text-white rounded-xl text-xs font-bold flex items-center gap-1.5"
          >
            <Upload className="w-3.5 h-3.5" /> Restore Local Backup (.db)
          </button>
          <button
            type="button"
            disabled={busy}
            onClick={handleChooseFolder}
            className="px-3 py-2 border border-slate-300 hover:bg-slate-50 text-slate-700 rounded-xl text-xs font-bold flex items-center gap-1.5"
          >
            <FolderOpen className="w-3.5 h-3.5" /> Change Backup Folder
          </button>
        </div>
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
                      onClick={() => {
                        setPwModalUser({ id: u.id, username: u.username, display_name: u.display_name });
                        setPwNew('');
                        setPwConfirm('');
                        setPwError('');
                      }}
                      className="px-2 py-1 border border-slate-300 rounded text-[11px] font-semibold flex items-center gap-1 hover:bg-slate-50"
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

      {pwModalUser && (
        <div className="fixed inset-0 z-50 bg-slate-950/60 backdrop-blur-sm flex items-center justify-center p-4">
          <form onSubmit={handleSavePassword} className="bg-white rounded-2xl border border-slate-200 shadow-2xl w-full max-w-sm p-5 space-y-3">
            <div className="flex items-center gap-2 font-bold text-slate-900 text-sm">
              <Lock className="w-4 h-4 text-sky-600" />
              Change Password — <span className="font-mono">{pwModalUser.username}</span>
            </div>
            <div className="space-y-2 text-xs">
              <div>
                <label className="block font-semibold text-slate-700 mb-1">New Password (min 4 chars)</label>
                <input
                  type="password"
                  required
                  autoFocus
                  minLength={4}
                  value={pwNew}
                  onChange={(e) => { setPwNew(e.target.value); setPwError(''); }}
                  placeholder="Enter new password"
                  className="w-full px-3 py-2 border border-slate-300 rounded-lg"
                />
              </div>
              <div>
                <label className="block font-semibold text-slate-700 mb-1">Confirm New Password</label>
                <input
                  type="password"
                  required
                  minLength={4}
                  value={pwConfirm}
                  onChange={(e) => { setPwConfirm(e.target.value); setPwError(''); }}
                  placeholder="Re-enter new password"
                  className="w-full px-3 py-2 border border-slate-300 rounded-lg"
                />
              </div>
              {pwError && (
                <div className="text-red-600 font-semibold bg-red-50 border border-red-200 rounded-lg px-2.5 py-1.5">
                  {pwError}
                </div>
              )}
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                disabled={pwSaving}
                onClick={() => { setPwModalUser(null); setPwNew(''); setPwConfirm(''); setPwError(''); }}
                className="px-3 py-1.5 border border-slate-300 rounded-lg text-xs font-semibold text-slate-700"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={pwSaving}
                className="px-3 py-1.5 bg-slate-900 text-white rounded-lg text-xs font-bold disabled:opacity-50"
              >
                {pwSaving ? 'Saving...' : 'Save Password'}
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
};

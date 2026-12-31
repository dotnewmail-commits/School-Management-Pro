import React, { useEffect, useState } from 'react';
import { FolderPlus, FolderSearch, RefreshCw, Database, Check, AlertTriangle, X } from 'lucide-react';
import { GoogleOAuthState } from '../types';

interface Props {
  open: boolean;
  state: GoogleOAuthState | null;
  initialMode?: 'setup' | 'change_folder' | 'discover_restore';
  onClose: () => void;
  onCompleted: (nextState: GoogleOAuthState, message: string, shouldReload?: boolean) => void;
}

export const GoogleAccountSetupModal: React.FC<Props> = ({
  open,
  state,
  initialMode = 'setup',
  onClose,
  onCompleted,
}) => {
  const [tab, setTab] = useState<'existing_folder' | 'create_folder' | 'restore_db' | 'new_db'>('existing_folder');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [folders, setFolders] = useState<Array<{ id: string; name: string; modifiedTime?: string }>>([]);
  const [search, setSearch] = useState('');
  const [selectedFolderId, setSelectedFolderId] = useState('');
  const [newFolderName, setNewFolderName] = useState('School Management Pro Backups');
  const [schoolName, setSchoolName] = useState(state?.schoolName || 'Main School');
  const [discovered, setDiscovered] = useState<Array<{
    folderId: string;
    folderName: string;
    schoolId: string;
    schoolName: string;
    dbVersion: number;
    modifiedTime: string;
    latestFile?: any;
  }>>([]);
  const [copyWarning, setCopyWarning] = useState<{ folderId: string; folderName: string; message: string } | null>(null);

  useEffect(() => {
    if (!open) return;
    setError('');
    setCopyWarning(null);
    setSchoolName(state?.schoolName || 'Main School');
    setSelectedFolderId(state?.driveFolderId || '');
    if (initialMode === 'discover_restore') {
      setTab('restore_db');
      loadDiscovered();
    } else {
      setTab('existing_folder');
      loadFolders('');
    }
  }, [open, initialMode]);

  const loadFolders = async (q: string) => {
    setLoading(true);
    setError('');
    try {
      const list = await window.api.googleListDriveFolders(q);
      setFolders(Array.isArray(list) ? list : []);
    } catch (err: any) {
      setError(err?.message || 'Failed to load Google Drive folders.');
    } finally {
      setLoading(false);
    }
  };

  const loadDiscovered = async () => {
    setLoading(true);
    setError('');
    try {
      const list = await window.api.googleDiscoverBackups();
      setDiscovered(Array.isArray(list) ? list : []);
    } catch (err: any) {
      setError(err?.message || 'Failed to search Google Drive backups.');
    } finally {
      setLoading(false);
    }
  };

  if (!open || !state?.connected) return null;

  const email = state.user?.email || '';
  const accountId = state.accountId || state.user?.id || '';

  const handleRegisterExisting = async (confirmCopy = false) => {
    if (!selectedFolderId) {
      setError('Please select a Google Drive folder first.');
      return;
    }
    setLoading(true);
    setError('');
    try {
      const chosen = folders.find((f) => f.id === selectedFolderId);
      const res = await window.api.googleRegisterDriveFolder({
        folderId: selectedFolderId,
        folderName: chosen?.name || '',
        schoolName,
        confirmCopy,
      });
      if (res?.ok && res.state) {
        onCompleted(res.state, `Registered folder "${res.state.driveFolderName || selectedFolderId}" for ${email}.`);
      }
    } catch (err: any) {
      const msg = String(err?.message || 'Failed to register folder.');
      if (msg.toLowerCase().includes('copy of another backup folder') && !confirmCopy) {
        const chosen = folders.find((f) => f.id === selectedFolderId);
        setCopyWarning({ folderId: selectedFolderId, folderName: chosen?.name || selectedFolderId, message: msg });
      } else {
        setError(msg);
      }
    } finally {
      setLoading(false);
    }
  };

  const handleCreateFolder = async () => {
    if (!newFolderName.trim()) {
      setError('Please enter a folder name.');
      return;
    }
    setLoading(true);
    setError('');
    try {
      const created = await window.api.googleCreateDriveFolder(newFolderName.trim());
      const res = await window.api.googleRegisterDriveFolder({
        folderId: created.id,
        folderName: created.name,
        schoolName,
      });
      if (res?.ok && res.state) {
        onCompleted(res.state, `Created & linked folder "${created.name}" (${created.id}) for ${email}.`);
      }
    } catch (err: any) {
      setError(err?.message || 'Failed to create Google Drive folder.');
    } finally {
      setLoading(false);
    }
  };

  const handleRestoreDiscovered = async (item: typeof discovered[number]) => {
    setLoading(true);
    setError('');
    try {
      await window.api.googleRegisterDriveFolder({
        folderId: item.folderId,
        folderName: item.folderName,
        schoolName: item.schoolName || schoolName,
        schoolId: item.schoolId || undefined,
        confirmCopy: true,
      });
      const res = await window.api.googleDriveRestoreBackup({
        fileId: item.latestFile?.id || undefined,
        folderId: item.folderId,
      });
      if (res?.ok && res.state) {
        onCompleted(res.state, `Restored "${res.restoredFile}" for ${email}.`, true);
      }
    } catch (err: any) {
      setError(err?.message || 'Failed to restore backup.');
    } finally {
      setLoading(false);
    }
  };

  const handleStartNewDb = async () => {
    setLoading(true);
    setError('');
    try {
      const res = await window.api.googleStartNewSchoolDb({ schoolName });
      if (res?.ok && res.state) {
        onCompleted(res.state, `Initialized isolated school database at ${res.dataRoot}.`, true);
      }
    } catch (err: any) {
      setError(err?.message || 'Failed to create isolated school database.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 bg-slate-900/60 flex items-center justify-center p-4">
      <div className="bg-white rounded-2xl border border-slate-200 shadow-2xl max-w-2xl w-full overflow-hidden">
        <div className="px-5 py-3.5 bg-slate-900 text-white flex items-center justify-between">
          <div>
            <div className="text-sm font-bold">Google Account &amp; Backup Folder Setup</div>
            <div className="text-[11px] text-slate-300">
              Authenticated: <span className="font-semibold text-sky-300">{email}</span>
              {accountId ? <span className="ml-2 text-slate-400 font-mono">ID: {accountId}</span> : null}
            </div>
          </div>
          <button type="button" onClick={onClose} className="p-1 rounded-lg hover:bg-slate-800 text-slate-300">
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-4 space-y-3 text-xs">
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
            <button
              type="button"
              onClick={() => { setTab('existing_folder'); loadFolders(search); }}
              className={`px-2.5 py-2 rounded-xl border font-semibold flex items-center gap-1.5 ${tab === 'existing_folder' ? 'bg-sky-50 border-sky-500 text-sky-900' : 'bg-slate-50 border-slate-200 text-slate-700'}`}
            >
              <FolderSearch className="w-3.5 h-3.5" /> Select Existing Folder
            </button>
            <button
              type="button"
              onClick={() => setTab('create_folder')}
              className={`px-2.5 py-2 rounded-xl border font-semibold flex items-center gap-1.5 ${tab === 'create_folder' ? 'bg-sky-50 border-sky-500 text-sky-900' : 'bg-slate-50 border-slate-200 text-slate-700'}`}
            >
              <FolderPlus className="w-3.5 h-3.5" /> Create New Folder
            </button>
            <button
              type="button"
              onClick={() => { setTab('restore_db'); loadDiscovered(); }}
              className={`px-2.5 py-2 rounded-xl border font-semibold flex items-center gap-1.5 ${tab === 'restore_db' ? 'bg-amber-50 border-amber-500 text-amber-900' : 'bg-slate-50 border-slate-200 text-slate-700'}`}
            >
              <RefreshCw className="w-3.5 h-3.5" /> Restore Existing DB
            </button>
            <button
              type="button"
              onClick={() => setTab('new_db')}
              className={`px-2.5 py-2 rounded-xl border font-semibold flex items-center gap-1.5 ${tab === 'new_db' ? 'bg-emerald-50 border-emerald-500 text-emerald-900' : 'bg-slate-50 border-slate-200 text-slate-700'}`}
            >
              <Database className="w-3.5 h-3.5" /> Start New School DB
            </button>
          </div>

          <div>
            <label className="block font-semibold text-slate-600 mb-1">School Identity / Name</label>
            <input
              type="text"
              value={schoolName}
              onChange={(e) => setSchoolName(e.target.value)}
              className="w-full px-3 py-1.5 border border-slate-300 rounded-lg"
              placeholder="e.g. Native Public High School"
            />
          </div>

          {error && (
            <div className="p-2.5 bg-red-50 border border-red-200 text-red-800 rounded-xl flex items-center gap-2">
              <AlertTriangle className="w-4 h-4 shrink-0" /> <span>{error}</span>
            </div>
          )}

          {copyWarning && (
            <div className="p-3 bg-amber-50 border border-amber-300 text-amber-900 rounded-xl space-y-2">
              <div className="font-bold flex items-center gap-1.5">
                <AlertTriangle className="w-4 h-4 text-amber-600" /> Copied Backup Folder Detected
              </div>
              <p>{copyWarning.message}</p>
              <div className="flex gap-2">
                <button
                  type="button"
                  onClick={() => handleRegisterExisting(true)}
                  className="px-3 py-1.5 bg-amber-600 text-white rounded-lg font-bold"
                >
                  Confirm &amp; Register This Folder
                </button>
                <button
                  type="button"
                  onClick={() => setCopyWarning(null)}
                  className="px-3 py-1.5 bg-white border border-slate-300 rounded-lg font-semibold"
                >
                  Cancel
                </button>
              </div>
            </div>
          )}

          {tab === 'existing_folder' && (
            <div className="space-y-2">
              <div className="flex gap-2">
                <input
                  type="text"
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder="Search folders in your Google Drive..."
                  className="flex-1 px-3 py-1.5 border border-slate-300 rounded-lg"
                />
                <button
                  type="button"
                  onClick={() => loadFolders(search)}
                  disabled={loading}
                  className="px-3 py-1.5 bg-slate-100 hover:bg-slate-200 border border-slate-300 rounded-lg font-semibold"
                >
                  Search
                </button>
              </div>
              <div className="max-h-56 overflow-y-auto border border-slate-200 rounded-xl divide-y divide-slate-100">
                {loading ? (
                  <div className="p-4 text-center text-slate-500">Loading authorized Google Drive folders...</div>
                ) : folders.length === 0 ? (
                  <div className="p-4 text-center text-slate-500">No folders found. You can create a new folder in the next tab.</div>
                ) : (
                  folders.map((f) => (
                    <label
                      key={f.id}
                      className={`flex items-center justify-between px-3 py-2 cursor-pointer hover:bg-slate-50 ${selectedFolderId === f.id ? 'bg-sky-50' : ''}`}
                    >
                      <div className="flex items-center gap-2">
                        <input
                          type="radio"
                          name="gdrive-folder"
                          checked={selectedFolderId === f.id}
                          onChange={() => setSelectedFolderId(f.id)}
                        />
                        <div>
                          <div className="font-semibold text-slate-800">{f.name}</div>
                          <div className="text-[10px] font-mono text-slate-500">Folder ID: {f.id}</div>
                        </div>
                      </div>
                      {f.modifiedTime && (
                        <span className="text-[10px] text-slate-400">{new Date(f.modifiedTime).toLocaleDateString()}</span>
                      )}
                    </label>
                  ))
                )}
              </div>
              <div className="flex justify-end">
                <button
                  type="button"
                  disabled={loading || !selectedFolderId}
                  onClick={() => handleRegisterExisting(false)}
                  className="px-4 py-2 bg-sky-600 hover:bg-sky-700 disabled:opacity-50 text-white rounded-xl font-bold flex items-center gap-1.5"
                >
                  <Check className="w-3.5 h-3.5" /> Save Backup Folder for {email}
                </button>
              </div>
            </div>
          )}

          {tab === 'create_folder' && (
            <div className="space-y-3">
              <div>
                <label className="block font-semibold text-slate-600 mb-1">New Google Drive Backup Folder Name</label>
                <input
                  type="text"
                  value={newFolderName}
                  onChange={(e) => setNewFolderName(e.target.value)}
                  className="w-full px-3 py-1.5 border border-slate-300 rounded-lg"
                />
              </div>
              <div className="flex justify-end">
                <button
                  type="button"
                  disabled={loading}
                  onClick={handleCreateFolder}
                  className="px-4 py-2 bg-sky-600 hover:bg-sky-700 disabled:opacity-50 text-white rounded-xl font-bold flex items-center gap-1.5"
                >
                  <FolderPlus className="w-3.5 h-3.5" /> Create &amp; Link Folder
                </button>
              </div>
            </div>
          )}

          {tab === 'restore_db' && (
            <div className="space-y-2">
              <div className="max-h-56 overflow-y-auto border border-slate-200 rounded-xl divide-y divide-slate-100">
                {loading ? (
                  <div className="p-4 text-center text-slate-500">Searching Google Drive for registered school backups...</div>
                ) : discovered.length === 0 ? (
                  <div className="p-4 text-center text-slate-500">No existing school backups found in this Google account.</div>
                ) : (
                  discovered.map((item) => (
                    <div key={item.folderId} className="p-3 flex items-center justify-between gap-3">
                      <div>
                        <div className="font-bold text-slate-800">{item.schoolName} — {item.folderName}</div>
                        <div className="text-[10px] font-mono text-slate-500">
                          Folder ID: {item.folderId} • v{item.dbVersion || 1} • Updated {item.modifiedTime ? new Date(item.modifiedTime).toLocaleString() : '—'}
                        </div>
                      </div>
                      <button
                        type="button"
                        disabled={loading}
                        onClick={() => handleRestoreDiscovered(item)}
                        className="px-3 py-1.5 bg-amber-600 hover:bg-amber-700 text-white rounded-lg font-bold shrink-0"
                      >
                        Restore &amp; Link
                      </button>
                    </div>
                  ))
                )}
              </div>
            </div>
          )}

          {tab === 'new_db' && (
            <div className="space-y-3 p-3 bg-emerald-50 border border-emerald-200 rounded-xl">
              <p className="text-emerald-900">
                Creates a completely isolated local database directory for <strong>{email}</strong> so no records from any other Google account or school are shared.
              </p>
              <div className="flex justify-end">
                <button
                  type="button"
                  disabled={loading}
                  onClick={handleStartNewDb}
                  className="px-4 py-2 bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 text-white rounded-xl font-bold flex items-center gap-1.5"
                >
                  <Database className="w-3.5 h-3.5" /> Create Isolated School Database
                </button>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};

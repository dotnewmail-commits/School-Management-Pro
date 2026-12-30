import React, { useCallback, useEffect, useState } from 'react';
import { AlertTriangle, CheckCircle2, History, Play, RefreshCw, RotateCcw, ShieldCheck, Undo2, UserPlus, X } from 'lucide-react';
import { FeeBillDetailedRow } from '../types';
import { showToast } from '../utils/toast';
import { printCacheManager } from '../utils/printCacheManager';

export type ManageFeeBillsTab = 'undo' | 'rebuild' | 'arrears' | 'missing' | 'history';

interface ManageFeeBillsDialogProps {
  open: boolean;
  initialTab?: ManageFeeBillsTab;
  month: string;
  session: string;
  selectedRow: FeeBillDetailedRow | null;
  classes: string[];
  onClose: () => void;
  onChanged: () => Promise<void> | void;
}

export const ManageFeeBillsDialog: React.FC<ManageFeeBillsDialogProps> = ({
  open,
  initialTab = 'undo',
  month,
  session,
  selectedRow,
  classes,
  onClose,
  onChanged,
}) => {
  const [tab, setTab] = useState<ManageFeeBillsTab>(initialTab);
  const [busy, setBusy] = useState(false);

  // Undo state
  const [scopeType, setScopeType] = useState<'MONTH' | 'CLASS' | 'SECTION' | 'STUDENT' | 'FAMILY'>('MONTH');
  const [scopeClass, setScopeClass] = useState<string>(classes[0] || '');
  const [scopeSection, setScopeSection] = useState<string>('A');
  const [undoReason, setUndoReason] = useState<string>('');
  const [pauseAutoGen, setPauseAutoGen] = useState<boolean>(true);
  const [undoPreview, setUndoPreview] = useState<any>(null);

  // Rebuild state
  const [rebuildOpts, setRebuildOpts] = useState({
    refreshTuition: true,
    refreshDiscount: true,
    recalcArrears: true,
    refreshAdmission: false,
    refreshExam: false,
    refreshScience: false,
    refreshLateFee: false,
    preserveManualAdjustments: true,
    preserveManualArrears: true,
    rebuildDependentMonths: false,
  });
  const [rebuildPreview, setRebuildPreview] = useState<any>(null);
  const [rebuildReason, setRebuildReason] = useState<string>('');

  // History state
  const [historyRows, setHistoryRows] = useState<any[]>([]);
  const [historyMonthFilter, setHistoryMonthFilter] = useState<string>('All');
  const [historyOperatorFilter, setHistoryOperatorFilter] = useState<string>('');

  useEffect(() => {
    if (open) {
      setTab(initialTab);
      setUndoPreview(null);
      setRebuildPreview(null);
    }
  }, [open, initialTab]);

  const buildScopePayload = () => ({
    month_name: month,
    session,
    scope_type: scopeType,
    class_name: scopeType === 'CLASS' || scopeType === 'SECTION' ? scopeClass : undefined,
    section: scopeType === 'SECTION' ? scopeSection : undefined,
    admission_no: scopeType === 'STUDENT' ? selectedRow?.admission_no : undefined,
    family_no: scopeType === 'FAMILY' ? selectedRow?.family_no : undefined,
  });

  const loadUndoPreview = useCallback(async () => {
    setBusy(true);
    try {
      const res = await window.api.previewUndoGeneration(buildScopePayload());
      setUndoPreview(res);
    } catch (err: any) {
      showToast(err?.message || 'Failed to preview undo.', 'error');
    } finally {
      setBusy(false);
    }
  }, [month, session, scopeType, scopeClass, scopeSection, selectedRow]);

  const handleConfirmUndo = async () => {
    setBusy(true);
    try {
      const res = await window.api.executeUndoGeneration({
        ...buildScopePayload(),
        reason: undoReason.trim() || `Undo ${month} generation`,
        pause_auto_generation: pauseAutoGen,
      });
      printCacheManager.invalidateAll();
      await onChanged();
      showToast(
        `Withdrew ${res.withdrawn_count} unpaid voucher(s). Protected ${res.protected_count} paid/active voucher(s).${res.paused ? ' Auto-generation paused.' : ''}`,
        'success'
      );
      setUndoPreview(null);
      onClose();
    } catch (err: any) {
      showToast(err?.message || 'Undo generation failed.', 'error');
    } finally {
      setBusy(false);
    }
  };

  const handlePreviewRebuild = async (arrearsOnly = false) => {
    setBusy(true);
    try {
      const opts = arrearsOnly
        ? {
            refreshTuition: false,
            refreshDiscount: false,
            recalcArrears: true,
            refreshAdmission: false,
            refreshExam: false,
            refreshScience: false,
            refreshLateFee: false,
            preserveManualAdjustments: true,
            preserveManualArrears: rebuildOpts.preserveManualArrears,
          }
        : rebuildOpts;
      const res = await window.api.previewRebuildFeeBills({
        ...buildScopePayload(),
        ...opts,
      });
      setRebuildPreview(res);
    } catch (err: any) {
      showToast(err?.message || 'Failed to preview rebuild.', 'error');
    } finally {
      setBusy(false);
    }
  };

  const handleConfirmRebuild = async (arrearsOnly = false) => {
    setBusy(true);
    try {
      const res = arrearsOnly
        ? await window.api.recalculatePreviousArrears({
            ...buildScopePayload(),
            preserveManualArrears: rebuildOpts.preserveManualArrears,
            rebuildDependentMonths: rebuildOpts.rebuildDependentMonths,
            reason: rebuildReason.trim() || `Recalculate arrears for ${month}`,
          })
        : await window.api.executeRebuildFeeBills({
            ...buildScopePayload(),
            ...rebuildOpts,
            reason: rebuildReason.trim() || `Rebuild ${month} fee bills`,
          });
      printCacheManager.invalidateAll();
      await onChanged();
      showToast(
        `Updated ${res.updated_count} bill(s). Protected ${res.protected_count} financially active bill(s).`,
        'success'
      );
      setRebuildPreview(null);
      onClose();
    } catch (err: any) {
      showToast(err?.message || 'Rebuild failed.', 'error');
    } finally {
      setBusy(false);
    }
  };

  const handleGenerateMissing = async () => {
    if (busy) return;
    setBusy(true);
    try {
      const res = await window.api.generateMissingBills({ month_name: month, session });
      printCacheManager.invalidateAll();
      await onChanged();
      showToast(
        res.created > 0
          ? `Generated ${res.created} missing voucher(s) for ${month}. Skipped ${res.skipped} existing.`
          : `No missing vouchers needed for ${month} (${res.skipped} existing).`,
        'success'
      );
      onClose();
    } catch (err: any) {
      showToast(err?.message || 'Failed to generate missing bills.', 'error');
    } finally {
      setBusy(false);
    }
  };

  const loadHistory = useCallback(async () => {
    setBusy(true);
    try {
      const rows = await window.api.getGenerationHistory({
        session,
        month_name: historyMonthFilter,
        operator: historyOperatorFilter.trim() || undefined,
      });
      setHistoryRows(rows || []);
    } catch {
      setHistoryRows([]);
    } finally {
      setBusy(false);
    }
  }, [session, historyMonthFilter, historyOperatorFilter]);

  useEffect(() => {
    if (open && tab === 'history') {
      loadHistory();
    }
  }, [open, tab, loadHistory]);

  const handleRestoreVersion = async (generationId: string) => {
    setBusy(true);
    try {
      const res = await window.api.restoreGenerationVersion({
        generation_id: generationId,
        session,
        month_name: month,
      });
      printCacheManager.invalidateAll();
      await onChanged();
      showToast(
        `Restored ${res.restored} eligible bill(s) from ${generationId}. Skipped ${res.skipped_protected} protected.`,
        'success'
      );
      loadHistory();
    } catch (err: any) {
      showToast(err?.message || 'No archived bill snapshots for this entry.', 'error');
    } finally {
      setBusy(false);
    }
  };

  const handleResumeAutoGen = async () => {
    setBusy(true);
    try {
      await window.api.resumeAutoGeneration({ session, month_name: month });
      await onChanged();
      showToast(`Automatic generation resumed for ${month} ${session}.`, 'success');
    } catch (err: any) {
      showToast(err?.message || 'Failed to resume.', 'error');
    } finally {
      setBusy(false);
    }
  };

  if (!open) return null;

  return (
    <div className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4">
      <div className="bg-white rounded-2xl border border-slate-300 shadow-2xl w-full max-w-5xl max-h-[90vh] flex flex-col overflow-hidden">
        {/* Header */}
        <div className="px-5 py-3 bg-slate-900 text-white flex items-center justify-between">
          <div>
            <h2 className="text-sm font-bold">Manage Fee Bills — {month} ({session})</h2>
            <p className="text-[11px] text-slate-300">
              Safe Undo, Rebuild, Arrears Recalculation, Missing Bills &amp; Versioned Audit History (paid bills are always protected)
            </p>
          </div>
          <button onClick={onClose} className="p-1 hover:bg-slate-700 rounded-lg"><X className="w-4 h-4" /></button>
        </div>

        {/* Tabs */}
        <div className="px-4 pt-2 bg-slate-100 border-b border-slate-300 flex flex-wrap gap-1.5 text-xs font-bold">
          {[
            { id: 'undo', label: 'Undo Generation', icon: Undo2 },
            { id: 'rebuild', label: 'Rebuild Fee Bills', icon: RefreshCw },
            { id: 'arrears', label: 'Recalculate Arrears', icon: RotateCcw },
            { id: 'missing', label: 'Generate Missing Bills', icon: UserPlus },
            { id: 'history', label: 'Generation History & Restore', icon: History },
          ].map((t) => {
            const Icon = t.icon;
            const active = tab === t.id;
            return (
              <button
                key={t.id}
                type="button"
                onClick={() => { setTab(t.id as ManageFeeBillsTab); setUndoPreview(null); setRebuildPreview(null); }}
                className={`px-3 py-2 rounded-t-lg border-t border-x flex items-center gap-1.5 ${
                  active ? 'bg-white border-slate-300 text-blue-700 -mb-px' : 'bg-slate-200/70 border-transparent text-slate-600 hover:bg-white/60'
                }`}
              >
                <Icon className="w-3.5 h-3.5" /> {t.label}
              </button>
            );
          })}
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto p-5 space-y-4 text-xs">
          {(tab === 'undo' || tab === 'rebuild' || tab === 'arrears') && (
            <div className="bg-slate-50 border border-slate-200 rounded-xl p-3 flex flex-wrap items-end gap-3">
              <div>
                <label className="block font-bold text-slate-700 mb-1">Scope</label>
                <select
                  value={scopeType}
                  onChange={(e) => setScopeType(e.target.value as any)}
                  className="border border-slate-300 rounded-lg px-2.5 py-1.5 bg-white font-semibold"
                >
                  <option value="MONTH">Entire Month ({month})</option>
                  <option value="CLASS">Selected Class</option>
                  <option value="SECTION">Selected Section</option>
                  <option value="STUDENT" disabled={!selectedRow}>Selected Student {selectedRow ? `(${selectedRow.name})` : ''}</option>
                  <option value="FAMILY" disabled={!selectedRow}>Selected Family {selectedRow ? `(${selectedRow.family_no})` : ''}</option>
                </select>
              </div>
              {(scopeType === 'CLASS' || scopeType === 'SECTION') && (
                <div>
                  <label className="block font-bold text-slate-700 mb-1">Class</label>
                  <select value={scopeClass} onChange={(e) => setScopeClass(e.target.value)} className="border border-slate-300 rounded-lg px-2.5 py-1.5 bg-white font-semibold">
                    {classes.map((c) => <option key={c} value={c}>{c}</option>)}
                  </select>
                </div>
              )}
              {scopeType === 'SECTION' && (
                <div>
                  <label className="block font-bold text-slate-700 mb-1">Section</label>
                  <input type="text" value={scopeSection} onChange={(e) => setScopeSection(e.target.value)} className="w-20 border border-slate-300 rounded-lg px-2.5 py-1.5 bg-white font-semibold" />
                </div>
              )}
              <div className="flex-1 min-w-[200px]">
                <label className="block font-bold text-slate-700 mb-1">Audit Reason</label>
                <input
                  type="text"
                  value={tab === 'undo' ? undoReason : rebuildReason}
                  onChange={(e) => (tab === 'undo' ? setUndoReason(e.target.value) : setRebuildReason(e.target.value))}
                  placeholder={tab === 'undo' ? 'e.g. Correcting December arrears before re-issuing January' : 'e.g. Updated fee/arrears correction'}
                  className="w-full border border-slate-300 rounded-lg px-2.5 py-1.5 bg-white"
                />
              </div>
            </div>
          )}

          {/* UNDO TAB */}
          {tab === 'undo' && (
            <div className="space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <label className="inline-flex items-center gap-2 font-semibold text-slate-700 cursor-pointer">
                  <input type="checkbox" checked={pauseAutoGen} onChange={(e) => setPauseAutoGen(e.target.checked)} />
                  Pause automatic generation for this scope after Undo (recommended)
                </label>
                <div className="flex items-center gap-2">
                  <button type="button" onClick={handleResumeAutoGen} disabled={busy} className="px-3 py-1.5 bg-emerald-50 hover:bg-emerald-100 text-emerald-800 border border-emerald-300 rounded-lg font-bold flex items-center gap-1">
                    <Play className="w-3.5 h-3.5" /> Resume Auto-Gen
                  </button>
                  <button type="button" onClick={loadUndoPreview} disabled={busy} className="px-3 py-1.5 bg-blue-600 hover:bg-blue-700 text-white rounded-lg font-bold">
                    {busy ? 'Checking...' : 'Preview Changes'}
                  </button>
                </div>
              </div>

              {undoPreview && (
                <div className="border border-amber-300 bg-amber-50/50 rounded-xl p-4 space-y-3">
                  <div className="flex items-center justify-between border-b border-amber-200 pb-2">
                    <span className="font-extrabold text-slate-900 text-sm">UNDO FEE BILL GENERATION SUMMARY</span>
                    <span className="font-mono text-slate-600">{undoPreview.session} &bull; {undoPreview.month_name}</span>
                  </div>
                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                    <div className="bg-white border border-slate-200 rounded-lg p-2">
                      <div className="text-[10px] text-slate-500">Total Generated</div>
                      <div className="text-base font-extrabold">{undoPreview.total_generated}</div>
                    </div>
                    <div className="bg-white border border-emerald-200 rounded-lg p-2">
                      <div className="text-[10px] text-emerald-700">Unpaid &amp; Eligible (Withdraw)</div>
                      <div className="text-base font-extrabold text-emerald-700">{undoPreview.eligible_count}</div>
                    </div>
                    <div className="bg-white border border-blue-200 rounded-lg p-2">
                      <div className="text-[10px] text-blue-700">Protected (Paid / Partial)</div>
                      <div className="text-base font-extrabold text-blue-700">
                        {undoPreview.protected_count} ({undoPreview.fully_paid_count} full, {undoPreview.partially_paid_count} partial)
                      </div>
                    </div>
                    <div className="bg-white border border-slate-200 rounded-lg p-2">
                      <div className="text-[10px] text-slate-500">Affected Amount</div>
                      <div className="text-base font-extrabold font-mono">Rs. {Number(undoPreview.affected_amount || 0).toLocaleString()}</div>
                    </div>
                  </div>

                  {undoPreview.dependent_months?.length > 0 && (
                    <div className="bg-rose-50 border border-rose-300 text-rose-900 rounded-lg p-2.5 flex items-start gap-2">
                      <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5 text-rose-600" />
                      <div>
                        <strong>Dependent Future Months Detected:</strong>{' '}
                        {undoPreview.dependent_months.map((d: any) => `${d.month_name} (${d.count} bills, ${d.protected_count} protected)`).join(', ')}.
                        These future months contain balances carried forward from {undoPreview.month_name} and may require recalculation after rebuilding.
                      </div>
                    </div>
                  )}

                  <div className="flex items-center justify-end gap-2 pt-2">
                    <button type="button" onClick={() => setUndoPreview(null)} className="px-3 py-1.5 bg-white border border-slate-300 rounded-lg font-bold">Cancel</button>
                    <button
                      type="button"
                      disabled={busy || undoPreview.eligible_count === 0}
                      onClick={handleConfirmUndo}
                      className="px-4 py-1.5 bg-rose-600 hover:bg-rose-700 disabled:opacity-50 text-white rounded-lg font-bold flex items-center gap-1.5"
                    >
                      <ShieldCheck className="w-4 h-4" /> Confirm Undo Generation ({undoPreview.eligible_count} bills)
                    </button>
                  </div>
                </div>
              )}
            </div>
          )}

          {/* REBUILD & RECALCULATE ARREARS TABS */}
          {(tab === 'rebuild' || tab === 'arrears') && (
            <div className="space-y-3">
              {tab === 'rebuild' && (
                <div className="grid grid-cols-2 sm:grid-cols-3 gap-2 bg-white border border-slate-200 rounded-xl p-3">
                  {[
                    ['refreshTuition', 'Refresh tuition fees'],
                    ['refreshDiscount', 'Refresh discounts & subsidies'],
                    ['recalcArrears', 'Recalculate previous balances'],
                    ['refreshAdmission', 'Refresh admission charges'],
                    ['refreshExam', 'Refresh annual exam charges'],
                    ['refreshScience', 'Refresh science charges'],
                    ['refreshLateFee', 'Refresh late fee settings'],
                    ['preserveManualAdjustments', 'Preserve manual adjustments'],
                    ['preserveManualArrears', 'Preserve manually entered arrears'],
                    ['rebuildDependentMonths', 'Rebuild eligible dependent months'],
                  ].map(([k, label]) => (
                    <label key={k} className="inline-flex items-center gap-2 font-semibold text-slate-700 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={(rebuildOpts as any)[k]}
                        onChange={(e) => setRebuildOpts((p) => ({ ...p, [k]: e.target.checked }))}
                      />
                      {label}
                    </label>
                  ))}
                </div>
              )}

              <div className="flex justify-end">
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => handlePreviewRebuild(tab === 'arrears')}
                  className="px-4 py-1.5 bg-blue-600 hover:bg-blue-700 text-white rounded-lg font-bold"
                >
                  {busy ? 'Calculating...' : 'Preview Differences'}
                </button>
              </div>

              {rebuildPreview && (
                <div className="border border-slate-300 rounded-xl overflow-hidden">
                  <div className="bg-slate-100 px-3 py-2 flex flex-wrap items-center justify-between gap-2 border-b border-slate-300 font-bold">
                    <span>
                      Eligible: {rebuildPreview.eligible_count} &bull; Protected: {rebuildPreview.protected_count}
                    </span>
                    <span>
                      Old Total: Rs. {Number(rebuildPreview.old_grand_total).toLocaleString()} &rarr; New Total: Rs. {Number(rebuildPreview.new_grand_total).toLocaleString()}{' '}
                      <span className={rebuildPreview.difference >= 0 ? 'text-blue-700' : 'text-rose-700'}>
                        ({rebuildPreview.difference >= 0 ? '+' : ''}Rs. {Number(rebuildPreview.difference).toLocaleString()})
                      </span>
                    </span>
                  </div>
                  <div className="max-h-60 overflow-y-auto">
                    <table className="w-full text-left border-collapse text-[11px]">
                      <thead className="bg-slate-50 border-b border-slate-300 sticky top-0">
                        <tr>
                          <th className="px-2 py-1.5">Student</th>
                          <th className="px-2 py-1.5 text-right">Old Tuition</th>
                          <th className="px-2 py-1.5 text-right">New Tuition</th>
                          <th className="px-2 py-1.5 text-right">Old Arrears</th>
                          <th className="px-2 py-1.5 text-right">New Arrears</th>
                          <th className="px-2 py-1.5 text-right">Old Total</th>
                          <th className="px-2 py-1.5 text-right">New Total</th>
                          <th className="px-2 py-1.5 text-right">Diff</th>
                          <th className="px-2 py-1.5">Status</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-200">
                        {(rebuildPreview.diffs || []).slice(0, 100).map((d: any) => (
                          <tr key={d.bill_id} className={d.protected ? 'bg-blue-50/40' : ''}>
                            <td className="px-2 py-1 font-semibold">{d.student_name} <span className="text-slate-400">#{d.admission_no}</span></td>
                            <td className="px-2 py-1 text-right font-mono">{d.old_tuition}</td>
                            <td className="px-2 py-1 text-right font-mono">{d.new_tuition}</td>
                            <td className="px-2 py-1 text-right font-mono">{d.old_arrears}</td>
                            <td className="px-2 py-1 text-right font-mono">{d.new_arrears}</td>
                            <td className="px-2 py-1 text-right font-mono">{d.old_total}</td>
                            <td className="px-2 py-1 text-right font-mono font-bold">{d.new_total}</td>
                            <td className={`px-2 py-1 text-right font-mono font-bold ${d.difference > 0 ? 'text-blue-700' : d.difference < 0 ? 'text-rose-700' : 'text-slate-400'}`}>
                              {d.difference > 0 ? `+${d.difference}` : d.difference}
                            </td>
                            <td className="px-2 py-1">
                              {d.protected ? <span className="text-blue-700 font-bold">Protected</span> : <span className="text-emerald-700">Eligible</span>}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                  <div className="p-3 bg-slate-50 border-t border-slate-200 flex justify-end gap-2">
                    <button type="button" onClick={() => setRebuildPreview(null)} className="px-3 py-1.5 bg-white border border-slate-300 rounded-lg font-bold">Cancel</button>
                    <button
                      type="button"
                      disabled={busy || rebuildPreview.eligible_count === 0}
                      onClick={() => handleConfirmRebuild(tab === 'arrears')}
                      className="px-4 py-1.5 bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 text-white rounded-lg font-bold flex items-center gap-1.5"
                    >
                      <CheckCircle2 className="w-4 h-4" /> Confirm {tab === 'arrears' ? 'Recalculate Arrears' : 'Rebuild'} ({rebuildPreview.eligible_count})
                    </button>
                  </div>
                </div>
              )}
            </div>
          )}

          {/* MISSING BILLS TAB */}
          {tab === 'missing' && (
            <div className="bg-slate-50 border border-slate-200 rounded-xl p-4 space-y-3">
              <p className="text-slate-700">
                Scans active students for <strong>{month} ({session})</strong>, checks admission dates, skips withdrawn/inactive students and existing bills, and generates <strong>only missing vouchers</strong> without touching existing records.
              </p>
              <button
                type="button"
                disabled={busy}
                onClick={handleGenerateMissing}
                className="px-4 py-2 bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 text-white rounded-lg font-bold flex items-center gap-1.5"
              >
                <UserPlus className="w-4 h-4" /> {busy ? 'Generating...' : `Generate Missing Bills for ${month}`}
              </button>
            </div>
          )}

          {/* HISTORY TAB */}
          {tab === 'history' && (
            <div className="space-y-3">
              <div className="flex flex-wrap items-center gap-2">
                <select value={historyMonthFilter} onChange={(e) => setHistoryMonthFilter(e.target.value)} className="border border-slate-300 rounded-lg px-2.5 py-1.5 bg-white font-semibold">
                  <option value="All">All Months</option>
                  {['March','April','May','June','July','August','September','October','November','December','January','February'].map((m) => (
                    <option key={m} value={m}>{m}</option>
                  ))}
                </select>
                <input
                  type="text"
                  value={historyOperatorFilter}
                  onChange={(e) => setHistoryOperatorFilter(e.target.value)}
                  placeholder="Filter by operator..."
                  className="border border-slate-300 rounded-lg px-2.5 py-1.5 bg-white"
                />
                <button type="button" onClick={loadHistory} className="px-3 py-1.5 bg-slate-200 hover:bg-slate-300 rounded-lg font-bold">Refresh</button>
              </div>
              <div className="border border-slate-300 rounded-xl overflow-hidden max-h-80 overflow-y-auto">
                <table className="w-full text-left border-collapse text-[11px]">
                  <thead className="bg-slate-100 border-b border-slate-300 sticky top-0">
                    <tr>
                      <th className="px-2 py-1.5">Generation ID</th>
                      <th className="px-2 py-1.5">Month</th>
                      <th className="px-2 py-1.5">Source</th>
                      <th className="px-2 py-1.5">Status</th>
                      <th className="px-2 py-1.5 text-right">Created</th>
                      <th className="px-2 py-1.5 text-right">Skipped</th>
                      <th className="px-2 py-1.5 text-right">Protected</th>
                      <th className="px-2 py-1.5 text-right">Amount</th>
                      <th className="px-2 py-1.5">Operator</th>
                      <th className="px-2 py-1.5">Reason</th>
                      <th className="px-2 py-1.5 text-right">Action</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-200">
                    {historyRows.length === 0 ? (
                      <tr><td colSpan={11} className="px-3 py-4 text-center text-slate-400">No generation history entries yet.</td></tr>
                    ) : historyRows.map((h) => (
                      <tr key={h.generation_id} className="hover:bg-slate-50">
                        <td className="px-2 py-1 font-mono text-[10px]">{h.generation_id}</td>
                        <td className="px-2 py-1 font-bold">{h.month_name}</td>
                        <td className="px-2 py-1">{h.source}</td>
                        <td className="px-2 py-1 font-semibold">{h.status}</td>
                        <td className="px-2 py-1 text-right font-mono">{h.created_count}</td>
                        <td className="px-2 py-1 text-right font-mono">{h.skipped_count}</td>
                        <td className="px-2 py-1 text-right font-mono">{h.protected_count}</td>
                        <td className="px-2 py-1 text-right font-mono">{Number(h.total_amount || 0).toLocaleString()}</td>
                        <td className="px-2 py-1">{h.actor_id}</td>
                        <td className="px-2 py-1 max-w-[160px] truncate" title={h.reason}>{h.reason || '—'}</td>
                        <td className="px-2 py-1 text-right">
                          {['UNDO', 'REBUILD', 'RESTORE'].includes(h.source) && (
                            <button
                              type="button"
                              disabled={busy}
                              onClick={() => handleRestoreVersion(h.generation_id)}
                              className="px-2 py-0.5 bg-indigo-50 hover:bg-indigo-100 text-indigo-700 border border-indigo-300 rounded font-bold"
                            >
                              Restore
                            </button>
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};

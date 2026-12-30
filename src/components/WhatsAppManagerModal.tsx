import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { CheckCircle2, History, ListChecks, MessageCircle, Pause, Play, RefreshCw, RotateCcw, Send, X } from 'lucide-react';
import { FeeBillDetailedRow } from '../types';
import { compareStudentsDefault } from '../utils/sorting/sortRecords';
import { showToast } from '../utils/toast';

interface WhatsAppManagerModalProps {
  open: boolean;
  initialTab?: 'bulk' | 'queue' | 'history' | 'templates';
  month?: string;
  session?: string;
  schoolName?: string;
  rows?: FeeBillDetailedRow[];
  selectedRow?: FeeBillDetailedRow | null;
  onClose: () => void;
}

function normalizePhoneClient(raw?: string): { valid: boolean; status: 'valid' | 'missing' | 'invalid'; normalized: string } {
  const digits = String(raw || '').replace(/\D/g, '');
  if (!digits) return { valid: false, status: 'missing', normalized: '' };
  let n = digits;
  if (n.startsWith('00')) n = n.slice(2);
  if (n.startsWith('0') && n.length === 11) n = `92${n.slice(1)}`;
  else if (n.startsWith('3') && n.length === 10) n = `92${n}`;
  if (n.length < 10 || n.length > 15) return { valid: false, status: 'invalid', normalized: n };
  return { valid: true, status: 'valid', normalized: n };
}

export const WhatsAppManagerModal: React.FC<WhatsAppManagerModalProps> = ({
  open,
  initialTab = 'bulk',
  month = 'December',
  session = '2026-2027',
  schoolName = 'School Management Pro',
  rows = [],
  selectedRow = null,
  onClose,
}) => {
  const [tab, setTab] = useState<'bulk' | 'queue' | 'history' | 'templates'>(initialTab);
  const [connStatus, setConnStatus] = useState<string>('Checking...');
  const [busy, setBusy] = useState(false);

  // Bulk state
  const [scope, setScope] = useState<'selected' | 'family' | 'section' | 'class' | 'school'>('class');
  const [targetClass, setTargetClass] = useState<string>('');
  const [targetSection, setTargetSection] = useState<string>('');
  const [docType, setDocType] = useState<'FEE_VOUCHER' | 'FEE_RECEIPT' | 'FAMILY_VOUCHER'>('FEE_VOUCHER');
  const [lang, setLang] = useState<'en' | 'ur'>('en');

  // Data
  const [templates, setTemplates] = useState<{ id: number; code: string; language: string; title: string; body: string }[]>([]);
  const [queueRows, setQueueRows] = useState<any[]>([]);
  const [historyRows, setHistoryRows] = useState<any[]>([]);
  const [histFilterStatus, setHistFilterStatus] = useState('All');
  const [histFilterStudent, setHistFilterStudent] = useState('');
  const [paused, setPaused] = useState(false);

  const classes = useMemo(
    () => Array.from(new Set(rows.map((r) => String(r.class_name || '').trim()).filter(Boolean))),
    [rows]
  );

  useEffect(() => {
    if (!targetClass && classes.length > 0) setTargetClass(classes[0]);
  }, [classes, targetClass]);

  const refreshAll = useCallback(async () => {
    try {
      const [st, tpls, q, h] = await Promise.all([
        window.api.waGetConnectionStatus?.().catch(() => ({ status: 'Disconnected', ready: false })),
        window.api.waGetTemplates?.().catch(() => []),
        window.api.waListQueue?.({}).catch(() => []),
        window.api.waListHistory?.({ status: histFilterStatus, student: histFilterStudent || undefined }).catch(() => []),
      ]);
      setConnStatus(st?.status || 'Disconnected');
      setTemplates(tpls || []);
      setQueueRows(q || []);
      setHistoryRows(h || []);
    } catch {}
  }, [histFilterStatus, histFilterStudent]);

  useEffect(() => {
    if (open) {
      setTab(initialTab);
      refreshAll();
    }
  }, [open, initialTab, refreshAll]);

  const scopedRows = useMemo(() => {
    let base: FeeBillDetailedRow[] = [];
    if (scope === 'selected') base = selectedRow ? [selectedRow] : [];
    else if (scope === 'family') base = selectedRow ? rows.filter((r) => r.family_no && r.family_no === selectedRow.family_no) : [];
    else if (scope === 'section') base = rows.filter((r) => r.class_name === targetClass && (!targetSection || r.section === targetSection));
    else if (scope === 'class') base = rows.filter((r) => r.class_name === targetClass);
    else base = [...rows];
    return [...base].sort(compareStudentsDefault);
  }, [scope, selectedRow, rows, targetClass, targetSection]);

  const bulkSummary = useMemo(() => {
    let valid = 0;
    let missing = 0;
    let invalid = 0;
    for (const r of scopedRows) {
      const ph = normalizePhoneClient(r.whatsapp_no || r.mobile);
      if (ph.status === 'valid') valid++;
      else if (ph.status === 'missing') missing++;
      else invalid++;
    }
    return { total: scopedRows.length, valid, missing, invalid };
  }, [scopedRows]);

  const activeTemplate = useMemo(
    () => templates.find((t) => t.code === docType && t.language === lang) || templates[0],
    [templates, docType, lang]
  );

  const handleEnqueueBulk = async () => {
    if (scopedRows.length === 0) return;
    setBusy(true);
    try {
      const items = scopedRows.map((r) => {
        const body = (activeTemplate?.body || '')
          .replace(/\{StudentName\}/g, r.name || '')
          .replace(/\{ClassName\}/g, `${r.class_name || ''} ${r.section || ''}`.trim())
          .replace(/\{Month\}/g, `${month} ${session}`)
          .replace(/\{BillNumber\}/g, String(r.bill_no || r.bill_id || ''))
          .replace(/\{TotalPayable\}/g, String(r.payable_before ?? 0))
          .replace(/\{DueDate\}/g, String(r.due_date || ''))
          .replace(/\{ReceivedAmount\}/g, String(r.paid_amount ?? 0))
          .replace(/\{Balance\}/g, String(r.balance ?? 0))
          .replace(/\{SchoolName\}/g, schoolName);
        return {
          admission_no: r.admission_no,
          student_name: r.name,
          class_name: r.class_name,
          section: r.section,
          roll_no: (r as any).roll_no || r.admission_no,
          doc_type: docType,
          bill_no: String(r.bill_no || ''),
          doc_version: 1,
          recipient_phone: r.whatsapp_no || r.mobile || '',
          message_text: body,
        };
      });
      const res = await window.api.waEnqueueBatch({ items, actorId: 'Admin' });
      await refreshAll();
      setTab('queue');
      showToast(
        `Queued ${res.queued} message(s). Skipped duplicates: ${res.skippedDuplicates}, Invalid/missing numbers: ${res.invalidNumbers}.`,
        'success'
      );
    } catch (err: any) {
      showToast(err?.message || 'Failed to queue WhatsApp batch.', 'error');
    } finally {
      setBusy(false);
    }
  };

  const handleQueueControl = async (action: 'cancel_pending' | 'retry_failed') => {
    setBusy(true);
    try {
      await window.api.waControlQueue({ action });
      await refreshAll();
    } finally {
      setBusy(false);
    }
  };

  const handleSendNextInWebview = async () => {
    const nextItem = queueRows.find((q) => q.status === 'Ready' || q.status === 'Pending');
    if (!nextItem) {
      showToast('No pending/ready items in queue.', 'info');
      return;
    }
    setPaused(false);
    const digits = String(nextItem.recipient_phone || '').replace(/\D/g, '');
    const url = `https://web.whatsapp.com/send?phone=${digits}&text=${encodeURIComponent(nextItem.message_text || '')}`;
    window.dispatchEvent(new CustomEvent('app:open-whatsapp', { detail: { url, filePath: nextItem.pdf_path || '' } }));
    if (nextItem.pdf_path && window.api.waAttachPdf) {
      await window.api.waAttachPdf({ filePath: nextItem.pdf_path }).catch(() => {});
    }
    await window.api.waUpdateQueueItem({ id: nextItem.id, status: 'Sent', message_ref: `WA-${nextItem.id}` });
    await refreshAll();
    showToast(`Opened WhatsApp chat for ${nextItem.student_name} (${digits}).`, 'success');
  };

  if (!open) return null;

  return (
    <div className="fixed inset-0 z-50 bg-slate-900/55 flex items-center justify-center p-4">
      <div className="bg-white rounded-2xl border border-slate-300 shadow-2xl w-full max-w-5xl max-h-[90vh] flex flex-col overflow-hidden">
        <div className="px-5 py-3 bg-slate-900 text-white flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2.5">
            <MessageCircle className="w-5 h-5 text-emerald-400" />
            <div>
              <h3 className="text-sm font-bold">WhatsApp Document Sending Centre</h3>
              <p className="text-[11px] text-slate-300">Shared session (persist:whatsapp) &bull; Direct PDF Attachment &bull; Persistent Queue &amp; Audit History</p>
            </div>
          </div>
          <div className="flex items-center gap-2">
            <span className={`px-2.5 py-0.5 rounded-full text-[11px] font-bold ${
              connStatus === 'Connected' ? 'bg-emerald-500/20 text-emerald-300 border border-emerald-400/40' :
              connStatus === 'Authentication Required' ? 'bg-amber-500/20 text-amber-300 border border-amber-400/40' :
              'bg-rose-500/20 text-rose-300 border border-rose-400/40'
            }`}>
              {connStatus}
            </span>
            <button type="button" onClick={refreshAll} className="p-1 hover:bg-slate-700 rounded-lg" title="Refresh status"><RefreshCw className="w-4 h-4" /></button>
            <button type="button" onClick={onClose} className="p-1 hover:bg-slate-700 rounded-lg"><X className="w-4 h-4" /></button>
          </div>
        </div>

        <div className="px-4 pt-2 bg-slate-100 border-b border-slate-300 flex flex-wrap gap-1.5 text-xs font-bold">
          {[
            { id: 'bulk', label: 'Bulk Send', icon: Send },
            { id: 'queue', label: `Queue (${queueRows.filter((q) => ['Pending', 'Ready', 'Preparing PDF'].includes(q.status)).length})`, icon: ListChecks },
            { id: 'history', label: 'History', icon: History },
            { id: 'templates', label: 'Templates (EN/UR)', icon: MessageCircle },
          ].map((t) => {
            const Icon = t.icon;
            return (
              <button
                key={t.id}
                type="button"
                onClick={() => setTab(t.id as any)}
                className={`px-3 py-2 rounded-t-lg border-t border-x flex items-center gap-1.5 ${
                  tab === t.id ? 'bg-white border-slate-300 text-emerald-700 -mb-px' : 'bg-slate-200/70 border-transparent text-slate-600'
                }`}
              >
                <Icon className="w-3.5 h-3.5" /> {t.label}
              </button>
            );
          })}
        </div>

        <div className="flex-1 overflow-y-auto p-5 text-xs space-y-4">
          {tab === 'bulk' && (
            <div className="space-y-4">
              <div className="grid grid-cols-1 md:grid-cols-4 gap-3 bg-slate-50 border border-slate-200 rounded-xl p-3">
                <div>
                  <label className="block font-bold text-slate-700 mb-1">Scope</label>
                  <select value={scope} onChange={(e) => setScope(e.target.value as any)} className="w-full border border-slate-300 rounded-lg px-2.5 py-1.5 bg-white font-semibold">
                    <option value="selected" disabled={!selectedRow}>Selected Student</option>
                    <option value="family" disabled={!selectedRow}>Selected Family</option>
                    <option value="class">Selected Class</option>
                    <option value="section">Selected Section</option>
                    <option value="school">Entire School ({rows.length})</option>
                  </select>
                </div>
                {(scope === 'class' || scope === 'section') && (
                  <div>
                    <label className="block font-bold text-slate-700 mb-1">Class</label>
                    <select value={targetClass} onChange={(e) => setTargetClass(e.target.value)} className="w-full border border-slate-300 rounded-lg px-2.5 py-1.5 bg-white font-semibold">
                      {classes.map((c) => <option key={c} value={c}>{c}</option>)}
                    </select>
                  </div>
                )}
                {scope === 'section' && (
                  <div>
                    <label className="block font-bold text-slate-700 mb-1">Section</label>
                    <input type="text" value={targetSection} onChange={(e) => setTargetSection(e.target.value)} placeholder="A" className="w-full border border-slate-300 rounded-lg px-2.5 py-1.5 bg-white" />
                  </div>
                )}
                <div>
                  <label className="block font-bold text-slate-700 mb-1">Document &amp; Language</label>
                  <div className="flex gap-1.5">
                    <select value={docType} onChange={(e) => setDocType(e.target.value as any)} className="flex-1 border border-slate-300 rounded-lg px-2 py-1.5 bg-white font-semibold">
                      <option value="FEE_VOUCHER">Fee Voucher</option>
                      <option value="FEE_RECEIPT">Fee Receipt</option>
                      <option value="FAMILY_VOUCHER">Family Voucher</option>
                    </select>
                    <select value={lang} onChange={(e) => setLang(e.target.value as any)} className="border border-slate-300 rounded-lg px-2 py-1.5 bg-white font-semibold">
                      <option value="en">EN</option>
                      <option value="ur">UR</option>
                    </select>
                  </div>
                </div>
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                <div className="bg-white border border-slate-200 rounded-lg p-2.5"><div className="text-[10px] text-slate-500">Total Selected</div><div className="text-base font-extrabold">{bulkSummary.total}</div></div>
                <div className="bg-emerald-50 border border-emerald-200 rounded-lg p-2.5"><div className="text-[10px] text-emerald-700">Valid WhatsApp Numbers</div><div className="text-base font-extrabold text-emerald-800">{bulkSummary.valid}</div></div>
                <div className="bg-amber-50 border border-amber-200 rounded-lg p-2.5"><div className="text-[10px] text-amber-700">Missing Numbers</div><div className="text-base font-extrabold text-amber-800">{bulkSummary.missing}</div></div>
                <div className="bg-rose-50 border border-rose-200 rounded-lg p-2.5"><div className="text-[10px] text-rose-700">Invalid Numbers</div><div className="text-base font-extrabold text-rose-800">{bulkSummary.invalid}</div></div>
              </div>

              <div className="flex justify-end">
                <button
                  type="button"
                  disabled={busy || bulkSummary.total === 0}
                  onClick={handleEnqueueBulk}
                  className="px-4 py-2 bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 text-white rounded-xl font-bold flex items-center gap-1.5"
                >
                  <CheckCircle2 className="w-4 h-4" /> Confirm &amp; Queue {bulkSummary.valid} Valid Recipients
                </button>
              </div>
            </div>
          )}

          {tab === 'queue' && (
            <div className="space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex flex-wrap gap-1.5">
                  <button type="button" onClick={handleSendNextInWebview} disabled={busy || paused} className="px-3 py-1.5 bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 text-white rounded-lg font-bold flex items-center gap-1"><Play className="w-3.5 h-3.5" /> Start / Send Next</button>
                  <button type="button" onClick={() => setPaused((p) => !p)} className="px-3 py-1.5 bg-amber-100 text-amber-900 border border-amber-300 rounded-lg font-bold flex items-center gap-1"><Pause className="w-3.5 h-3.5" /> {paused ? 'Resume' : 'Pause'}</button>
                  <button type="button" onClick={() => handleQueueControl('retry_failed')} className="px-3 py-1.5 bg-blue-50 text-blue-800 border border-blue-300 rounded-lg font-bold flex items-center gap-1"><RotateCcw className="w-3.5 h-3.5" /> Retry Failed</button>
                  <button type="button" onClick={() => handleQueueControl('cancel_pending')} className="px-3 py-1.5 bg-rose-50 text-rose-800 border border-rose-300 rounded-lg font-bold">Cancel Pending</button>
                </div>
                <button type="button" onClick={refreshAll} className="px-2.5 py-1.5 border border-slate-300 rounded-lg font-semibold">Refresh</button>
              </div>
              <div className="border border-slate-300 rounded-xl overflow-hidden max-h-80 overflow-y-auto">
                <table className="w-full text-left border-collapse text-[11px]">
                  <thead className="bg-slate-100 border-b border-slate-300 sticky top-0">
                    <tr>
                      <th className="px-2 py-1.5">Student</th>
                      <th className="px-2 py-1.5">Class</th>
                      <th className="px-2 py-1.5">Doc</th>
                      <th className="px-2 py-1.5">Bill No.</th>
                      <th className="px-2 py-1.5">Recipient</th>
                      <th className="px-2 py-1.5">Status</th>
                      <th className="px-2 py-1.5 text-right">Attempts</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-200">
                    {queueRows.length === 0 ? (
                      <tr><td colSpan={7} className="py-6 text-center text-slate-400">Queue is empty.</td></tr>
                    ) : queueRows.map((q) => (
                      <tr key={q.id}>
                        <td className="px-2 py-1 font-semibold">{q.student_name}</td>
                        <td className="px-2 py-1">{q.class_name} {q.section}</td>
                        <td className="px-2 py-1">{q.doc_type}</td>
                        <td className="px-2 py-1 font-mono">{q.bill_no || '—'}</td>
                        <td className="px-2 py-1 font-mono">{q.recipient_phone || 'Missing'}</td>
                        <td className="px-2 py-1 font-bold">{q.status}{q.error_message ? ` (${q.error_message})` : ''}</td>
                        <td className="px-2 py-1 text-right font-mono">{q.attempts}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          {tab === 'history' && (
            <div className="space-y-3">
              <div className="flex flex-wrap gap-2">
                <input type="text" value={histFilterStudent} onChange={(e) => setHistFilterStudent(e.target.value)} placeholder="Search student or adm no..." className="border border-slate-300 rounded-lg px-2.5 py-1.5" />
                <select value={histFilterStatus} onChange={(e) => setHistFilterStatus(e.target.value)} className="border border-slate-300 rounded-lg px-2.5 py-1.5 bg-white font-semibold">
                  <option value="All">All Statuses</option>
                  <option value="Sent">Sent</option>
                  <option value="Delivered">Delivered</option>
                  <option value="Failed">Failed</option>
                  <option value="Cancelled">Cancelled</option>
                </select>
                <button type="button" onClick={refreshAll} className="px-3 py-1.5 bg-slate-200 rounded-lg font-bold">Filter</button>
              </div>
              <div className="border border-slate-300 rounded-xl overflow-hidden max-h-80 overflow-y-auto">
                <table className="w-full text-left border-collapse text-[11px]">
                  <thead className="bg-slate-100 border-b border-slate-300 sticky top-0">
                    <tr>
                      <th className="px-2 py-1.5">Student</th>
                      <th className="px-2 py-1.5">Doc</th>
                      <th className="px-2 py-1.5">Bill</th>
                      <th className="px-2 py-1.5">Phone</th>
                      <th className="px-2 py-1.5">Status</th>
                      <th className="px-2 py-1.5">Sent By</th>
                      <th className="px-2 py-1.5">Sent At</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-200">
                    {historyRows.length === 0 ? (
                      <tr><td colSpan={7} className="py-6 text-center text-slate-400">No sending history yet.</td></tr>
                    ) : historyRows.map((h) => (
                      <tr key={h.id}>
                        <td className="px-2 py-1 font-semibold">{h.student_name} (#{h.admission_no})</td>
                        <td className="px-2 py-1">{h.doc_type} v{h.doc_version}</td>
                        <td className="px-2 py-1 font-mono">{h.bill_no || '—'}</td>
                        <td className="px-2 py-1 font-mono">{h.recipient_phone}</td>
                        <td className="px-2 py-1 font-bold">{h.status}</td>
                        <td className="px-2 py-1">{h.sent_by}</td>
                        <td className="px-2 py-1 font-mono text-[10px]">{h.sent_at}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          {tab === 'templates' && (
            <div className="space-y-3">
              {templates.map((t) => (
                <div key={`${t.code}-${t.language}`} className="border border-slate-200 rounded-xl p-3 space-y-2">
                  <div className="flex items-center justify-between">
                    <span className="font-bold text-slate-800">{t.title} ({t.code} / {t.language.toUpperCase()})</span>
                    <button
                      type="button"
                      onClick={async () => {
                        await window.api.waSaveTemplate({ code: t.code, language: t.language, title: t.title, body: t.body });
                        showToast(`Saved template ${t.title}.`, 'success');
                      }}
                      className="px-2.5 py-1 bg-blue-600 text-white rounded-lg font-bold"
                    >
                      Save
                    </button>
                  </div>
                  <textarea
                    rows={4}
                    value={t.body}
                    onChange={(e) => setTemplates((prev) => prev.map((x) => (x.id === t.id ? { ...x, body: e.target.value } : x)))}
                    className="w-full border border-slate-300 rounded-lg p-2 font-mono text-[11px]"
                  />
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};

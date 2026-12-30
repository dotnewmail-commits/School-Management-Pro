import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { AlertTriangle, CheckCircle2, FileText, Layers, Printer, RefreshCw, Search, X } from 'lucide-react';
import { FeeBillDetailedRow } from '../types';
import { BillPrintType } from './FeeBillPrintView';
import { compareAcademicRows } from '../utils/academicSort';
import { useEscapeHandler } from '../utils/shortcuts';

export interface SetReprintLaunch {
  rows: FeeBillDetailedRow[];
  monthLabel: string;
  printType: BillPrintType;
  reprintMode: 'reprint' | 'statement';
  isReceipt?: boolean;
}

interface FindSetReprintModalProps {
  session: string;
  initialQuery?: string;
  initialAdmissionNo?: number;
  initialTitle?: string;
  onLaunchReprint: (payload: SetReprintLaunch) => void;
  onClose: () => void;
}

function buildRowFromSet(setItem: any, mode: 'reprint' | 'statement'): FeeBillDetailedRow {
  const snap = setItem.snapshot?.data;
  if (mode === 'reprint' && snap && Array.isArray(snap.combined_months) && snap.combined_months.length > 0) {
    return {
      bill_id: snap.combined_months[snap.combined_months.length - 1]?.bill_id || null,
      admission_no: Number(snap.admission_no || setItem.admission_no),
      name: snap.name || setItem.student_name || '',
      father_name: snap.father_name || setItem.father_name || '',
      class_name: snap.class_name || setItem.class_name || '',
      section: snap.section || setItem.section || 'A',
      level: '',
      mobile: snap.mobile || setItem.mobile || '',
      whatsapp_no: snap.mobile || setItem.mobile || '',
      b_form_nic: '',
      father_nic: setItem.father_nic || '',
      family_no: snap.family_no || setItem.family_no || '',
      student_status: 'Active',
      session: snap.session || setItem.session,
      month_name: snap.month_name || (setItem.months || []).join(' + '),
      tuition_fee: Number(snap.tuition_fee) || 0,
      discount: Number(snap.discount) || 0,
      other_charges: Number(snap.other_charges) || 0,
      admission_fee: Number(snap.admission_fee) || 0,
      annual_exam_charges: Number(snap.annual_exam_charges) || 0,
      annual_science_charges: Number(snap.annual_science_charges) || 0,
      arrears: Number(snap.arrears) || 0,
      arrears_from_month: snap.arrears_from_month || setItem.opening_source || '',
      late_fee_fine: Number(snap.late_fee_fine) || 0,
      payable_before: Number(snap.payable_before) || 0,
      payable_after: Number(snap.payable_after) || 0,
      paid_amount: Number(snap.paid_amount) || 0,
      balance: Number(snap.balance) || 0,
      issued_date: snap.issued_date || setItem.snapshot?.issue_date || '',
      due_date: snap.due_date || setItem.snapshot?.due_date || '',
      expiry_date: snap.expiry_date || setItem.snapshot?.expiry_date || '',
      bill_no: snap.bill_no || (setItem.bill_nos || []).join(', '),
      fee_status: 'Full',
      payment_status: Number(snap.balance) === 0 && Number(snap.payable_before) > 0 ? 'Paid' : 'Unpaid',
      combined_months: snap.combined_months,
      set_ref: setItem.set_ref,
      batch_ref: setItem.batch_ref,
      reprint_mode: 'reprint',
      snapshot_version: setItem.snapshot?.version || 1,
      reconciliation: setItem.reconciliation,
      transfer_note: `REPRINT of Original Issued Snapshot v${setItem.snapshot?.version || 1} (${setItem.set_ref}).`,
    };
  }

  // Current Outstanding Statement (live updated payments & balance)
  const breakdown = setItem.breakdown || [];
  const lastRow = breakdown[breakdown.length - 1] || {};
  const firstRow = breakdown[0] || {};
  const latestReceipt = (setItem.receipts || [])[0];
  return {
    bill_id: lastRow.bill_id || null,
    admission_no: Number(setItem.admission_no),
    name: setItem.student_name || '',
    father_name: setItem.father_name || '',
    class_name: setItem.class_name || '',
    section: setItem.section || 'A',
    level: '',
    mobile: setItem.mobile || '',
    whatsapp_no: setItem.mobile || '',
    b_form_nic: '',
    father_nic: setItem.father_nic || '',
    family_no: setItem.family_no || '',
    student_status: 'Active',
    session: setItem.session,
    month_name: (setItem.months || []).join(' + '),
    tuition_fee: breakdown.reduce((s: number, x: any) => s + (Number(x.tuition_fee) || 0), 0),
    discount: breakdown.reduce((s: number, x: any) => s + (Number(x.discount) || 0), 0),
    other_charges: breakdown.reduce((s: number, x: any) => s + (Number(x.other_charges) || 0), 0),
    admission_fee: breakdown.reduce((s: number, x: any) => s + (Number(x.admission_fee) || 0), 0),
    annual_exam_charges: breakdown.reduce((s: number, x: any) => s + (Number(x.annual_exam_charges) || 0), 0),
    annual_science_charges: breakdown.reduce((s: number, x: any) => s + (Number(x.annual_science_charges) || 0), 0),
    arrears: Number(setItem.opening_arrears) || 0,
    arrears_from_month: setItem.opening_source || '',
    late_fee_fine: Number(setItem.late_fee_fine) || 0,
    payable_before: Number(setItem.live_total_before) || 0,
    payable_after: Number(setItem.live_total_after) || 0,
    paid_amount: Number(setItem.live_paid) || 0,
    balance: Number(setItem.live_balance) || 0,
    issued_date: firstRow.issued_date || setItem.snapshot?.issue_date || '',
    due_date: firstRow.due_date || setItem.snapshot?.due_date || '',
    expiry_date: setItem.snapshot?.expiry_date || '',
    bill_no: (setItem.bill_nos || []).join(', '),
    receipt_no: latestReceipt?.invoice_id || undefined,
    fee_status: setItem.status === 'Paid' ? 'Paid' : 'Full',
    payment_status: setItem.status || 'Unpaid',
    combined_months: breakdown,
    set_ref: setItem.set_ref,
    batch_ref: setItem.batch_ref,
    reprint_mode: 'statement',
    snapshot_version: setItem.snapshot?.version || 1,
    reconciliation: setItem.reconciliation,
    transfer_note:
      setItem.status === 'Paid'
        ? `PAID IN FULL — Current Statement (${setItem.set_ref})${latestReceipt ? ` • Receipt ${latestReceipt.invoice_id}` : ''}.`
        : `CURRENT OUTSTANDING STATEMENT (${setItem.set_ref}) — Live Paid: Rs. ${Number(setItem.live_paid || 0).toLocaleString()} | Live Due: Rs. ${Number(setItem.live_balance || 0).toLocaleString()}.`,
  };
}

export const FindSetReprintModal: React.FC<FindSetReprintModalProps> = ({
  session,
  initialQuery = '',
  initialAdmissionNo,
  initialTitle = 'Find Saved Voucher Set / Reprint',
  onLaunchReprint,
  onClose,
}) => {
  const [query, setQuery] = useState(initialQuery);
  const [admFilter, setAdmFilter] = useState<number | undefined>(initialAdmissionNo);
  const [classFilter, setClassFilter] = useState('All');
  const [sets, setSets] = useState<any[]>([]);
  const [loading, setLoading] = useState(false);
  const [selectedRef, setSelectedRef] = useState<string>('');
  const [copyMode, setCopyMode] = useState<BillPrintType>('bank3');
  const [errMsg, setErrMsg] = useState('');

  useEscapeHandler(() => {
    onClose();
    return true;
  });

  const runSearch = useCallback(async (overrideAdm?: number | null, overrideQuery?: string) => {
    const activeQ = (overrideQuery !== undefined ? overrideQuery : query).trim();
    const activeAdm = overrideAdm === null ? undefined : (overrideAdm !== undefined ? overrideAdm : admFilter);
    setLoading(true);
    setErrMsg('');
    try {
      const list = await window.api.findVoucherSets({
        query: activeQ || undefined,
        session,
        admission_no: !activeQ && activeAdm ? activeAdm : undefined,
        class_name: classFilter !== 'All' ? classFilter : undefined,
      });
      const arr = Array.isArray(list) ? list : [];
      setSets(arr);
      if (arr.length > 0 && (!selectedRef || !arr.some((x) => x.set_ref === selectedRef))) {
        setSelectedRef(arr[0].set_ref);
      }
    } catch (e: any) {
      setErrMsg(e?.message || 'Failed to load saved voucher sets.');
    } finally {
      setLoading(false);
    }
  }, [query, session, admFilter, classFilter, selectedRef]);

  useEffect(() => {
    runSearch();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [session, classFilter]);

  const uniqueClasses = useMemo(() => {
    const cSet = new Set<string>();
    for (const s of sets) if (s.class_name) cSet.add(s.class_name);
    return Array.from(cSet);
  }, [sets]);

  const activeSet = useMemo(() => sets.find((s) => s.set_ref === selectedRef) || sets[0] || null, [sets, selectedRef]);

  const launchSetRows = (targetSets: any[], mode: 'reprint' | 'statement', asReceipt = false) => {
    if (!targetSets.length) return;
    const sorted = [...targetSets].sort((a, b) =>
      compareAcademicRows(
        { class_name: a.class_name, section: a.section, admission_no: a.admission_no, month_name: a.first_month },
        { class_name: b.class_name, section: b.section, admission_no: b.admission_no, month_name: b.first_month }
      )
    );
    const rows = sorted.map((s) => buildRowFromSet(s, mode));
    const monthLabel = sorted[0]?.months?.join(' + ') || 'Set';
    onLaunchReprint({
      rows,
      monthLabel,
      printType: copyMode,
      reprintMode: mode,
      isReceipt: asReceipt,
    });
  };

  return (
    <div role="dialog" aria-modal="true" className="fixed inset-0 z-50 bg-slate-900/60 flex items-center justify-center p-3">
      <div className="bg-white rounded-2xl border border-slate-300 shadow-2xl w-full max-w-6xl max-h-[92vh] flex flex-col overflow-hidden text-xs">
        <div className="flex items-center justify-between px-4 py-3 bg-slate-900 text-white shrink-0">
          <div className="flex items-center gap-2 font-extrabold text-sm">
            <Layers className="w-4 h-4 text-amber-300" />
            <span>{initialTitle}</span>
            <span className="text-[11px] font-normal text-slate-300">
              (Session {session} &bull; Read-Only &bull; Never Modifies Ledger)
            </span>
          </div>
          <button type="button" onClick={onClose} className="p-1 rounded-lg hover:bg-white/15">
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Search & Filter Bar */}
        <div className="p-3 bg-slate-50 border-b border-slate-200 flex flex-wrap items-center gap-2">
          <div className="relative flex-1 min-w-[240px]">
            <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
            <input
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              onKeyDown={(e) => { if (e.key === 'Enter') runSearch(); }}
              placeholder="Search Set Ref (SET-...), Bill No., Adm #, Name, Family #, or Batch Ref..."
              className="w-full pl-8 pr-3 py-1.5 bg-white border border-slate-300 rounded-lg font-medium"
            />
          </div>
          <select
            value={classFilter}
            onChange={(e) => setClassFilter(e.target.value)}
            className="px-2.5 py-1.5 bg-white border border-slate-300 rounded-lg font-semibold"
          >
            <option value="All">All Classes</option>
            {uniqueClasses.map((c) => <option key={c} value={c}>{c}</option>)}
          </select>
          <select
            value={copyMode}
            onChange={(e) => setCopyMode(e.target.value as BillPrintType)}
            className="px-2.5 py-1.5 bg-white border border-slate-300 rounded-lg font-semibold"
          >
            <option value="bank3">3 Copies (Bank Challan)</option>
            <option value="bank4">4 Copies</option>
            <option value="two">2 Copies</option>
            <option value="single">1 Copy (Portrait)</option>
          </select>
          <button
            type="button"
            onClick={() => runSearch()}
            className="px-3.5 py-1.5 bg-indigo-600 hover:bg-indigo-700 text-white rounded-lg font-bold flex items-center gap-1"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} /> Search
          </button>
          {admFilter && (
            <button
              type="button"
              onClick={() => {
                setAdmFilter(undefined);
                setQuery('');
                runSearch(null, '');
              }}
              className="px-3 py-1.5 bg-amber-100 hover:bg-amber-200 border border-amber-400 text-amber-950 rounded-lg font-bold"
            >
              Show All Students
            </button>
          )}
        </div>

        {errMsg && (
          <div className="mx-3 mt-2 p-2 rounded-lg bg-rose-50 border border-rose-300 text-rose-800 font-semibold">{errMsg}</div>
        )}

        <div className="flex-1 min-h-0 grid grid-cols-1 lg:grid-cols-12 overflow-hidden">
          {/* Left: Saved Sets List */}
          <div className="lg:col-span-5 border-r border-slate-200 overflow-y-auto">
            <table className="w-full border-collapse text-[11px]">
              <thead className="bg-slate-100 sticky top-0 border-b border-slate-300 font-bold">
                <tr>
                  <th className="px-2 py-1.5 text-left">Student / Set Ref</th>
                  <th className="px-2 py-1.5 text-left">Months</th>
                  <th className="px-2 py-1.5 text-right">Live Due</th>
                  <th className="px-2 py-1.5 text-center">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200">
                {sets.map((s) => {
                  const sel = activeSet?.set_ref === s.set_ref;
                  return (
                    <tr
                      key={s.set_ref}
                      onClick={() => setSelectedRef(s.set_ref)}
                      className={`cursor-pointer ${sel ? 'bg-indigo-50' : 'hover:bg-slate-50'}`}
                    >
                      <td className="px-2 py-1.5">
                        <div className="font-bold text-slate-900">
                          {s.student_name} <span className="font-mono text-indigo-700">#{s.admission_no}</span>
                          {s.is_derived_chain && (
                            <span className="ml-1 px-1 py-0.5 rounded bg-sky-100 text-sky-800 text-[9px] font-bold">Chained</span>
                          )}
                        </div>
                        <div className="text-[10px] text-slate-500 font-mono">{s.set_ref} &bull; {s.class_name} {s.section}</div>
                      </td>
                      <td className="px-2 py-1.5 text-[10.5px] font-semibold">
                        {(s.months || []).map((m: string) => m.slice(0, 3)).join(' + ')}
                      </td>
                      <td className="px-2 py-1.5 text-right font-mono font-bold text-rose-700">
                        {Number(s.live_balance || 0).toLocaleString()}
                      </td>
                      <td className="px-2 py-1.5 text-center">
                        <span className={`px-1.5 py-0.5 rounded-full text-[9.5px] font-bold ${
                          s.status === 'Paid' ? 'bg-emerald-100 text-emerald-800' :
                          s.status === 'Partial' ? 'bg-amber-100 text-amber-800' :
                          s.status === 'Incomplete' || s.status === 'Discrepant' ? 'bg-rose-100 text-rose-800' :
                          'bg-slate-100 text-slate-700'
                        }`}>{s.status}</span>
                      </td>
                    </tr>
                  );
                })}
                {!loading && sets.length === 0 && (
                  <tr>
                    <td colSpan={4} className="px-4 py-10 text-center text-slate-400">
                      No saved voucher sets found. Generate a set via Make Fee Bill &rarr; New Month/Term &rarr; Set Fee Bill.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>

          {/* Right: Selected Set Breakdown & Reprint Controls */}
          <div className="lg:col-span-7 p-4 overflow-y-auto space-y-3 bg-white">
            {activeSet ? (
              <>
                <div className="flex flex-wrap items-start justify-between gap-2 border-b border-slate-200 pb-2.5">
                  <div>
                    <div className="text-sm font-extrabold text-slate-900">
                      {activeSet.student_name} <span className="font-mono text-indigo-700">(Adm #{activeSet.admission_no})</span>
                    </div>
                    <div className="text-[11px] text-slate-600">
                      Class: <strong>{activeSet.class_name} {activeSet.section}</strong> &bull; Set Ref: <strong className="font-mono">{activeSet.set_ref}</strong> &bull; Batch: <span className="font-mono">{activeSet.batch_ref}</span>
                    </div>
                    <div className="text-[11px] text-slate-600">
                      Bill Nos: <strong className="font-mono">{(activeSet.bill_nos || []).join(', ') || '—'}</strong> &bull; Snapshot v{activeSet.snapshot?.version || 1} ({activeSet.snapshot?.issue_date || '—'})
                    </div>
                  </div>
                  <div className="text-right">
                    <div className="text-[10px] uppercase font-bold text-slate-500">Live Final Due (Before Fine)</div>
                    <div className="text-lg font-mono font-extrabold text-rose-700">Rs. {Number(activeSet.live_balance || 0).toLocaleString()}</div>
                    <div className="text-[10px] text-slate-500">
                      Billed: Rs. {Number(activeSet.live_total_before || 0).toLocaleString()} &bull; Paid: Rs. {Number(activeSet.live_paid || 0).toLocaleString()} &bull; Fine: Rs. {Number(activeSet.late_fee_fine || 0).toLocaleString()}
                    </div>
                  </div>
                </div>

                {!activeSet.reconciliation?.reliable && (
                  <div className="p-2.5 rounded-xl bg-amber-50 border border-amber-300 text-amber-950 flex items-start gap-2">
                    <AlertTriangle className="w-4 h-4 text-amber-700 shrink-0 mt-0.5" />
                    <div>
                      <div className="font-bold">Chain Discrepancy Flagged (Unsafe Combined Collection Blocked)</div>
                      <ul className="list-disc pl-4 text-[11px]">
                        {(activeSet.reconciliation?.issues || []).map((iss: string, i: number) => <li key={i}>{iss}</li>)}
                      </ul>
                    </div>
                  </div>
                )}

                {/* Ruled Monthly Arrears Breakdown Table */}
                <div className="border border-slate-300 rounded-xl overflow-hidden">
                  <div className="bg-slate-100 px-3 py-1.5 font-bold text-slate-800 border-b border-slate-300 flex justify-between">
                    <span>Monthly Arrears Breakdown (Earlier Rolling Balances: Informational Only)</span>
                    <span className="text-[10px] text-slate-500">Prior unpaid debt counted once</span>
                  </div>
                  <table className="w-full border-collapse text-[11px]">
                    <thead className="bg-slate-50 border-b border-slate-300 font-bold">
                      <tr>
                        <th className="px-2 py-1 text-left border-r">Month</th>
                        <th className="px-2 py-1 text-center border-r">Bill No.</th>
                        <th className="px-2 py-1 text-right border-r">Opening (Src)</th>
                        <th className="px-2 py-1 text-right border-r">Net Fee</th>
                        <th className="px-2 py-1 text-right border-r">Paid / Cr</th>
                        <th className="px-2 py-1 text-right">Info Bal.*</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-200">
                      {(activeSet.breakdown || []).map((m: any, idx: number) => {
                        const isLast = idx === (activeSet.breakdown || []).length - 1;
                        return (
                          <tr key={m.month_name} className={isLast ? 'bg-indigo-50/70 font-bold' : ''}>
                            <td className="px-2 py-1 border-r">{m.month_name}</td>
                            <td className="px-2 py-1 text-center font-mono border-r">{m.bill_no || '—'}</td>
                            <td className="px-2 py-1 text-right font-mono border-r">
                              {Number(m.opening_arrears || 0).toLocaleString()} <span className="text-[9.5px] text-slate-500">({m.opening_source || '—'})</span>
                            </td>
                            <td className="px-2 py-1 text-right font-mono border-r">{Number(m.own_net || 0).toLocaleString()}</td>
                            <td className="px-2 py-1 text-right font-mono text-emerald-700 border-r">
                              {Number(m.paid_amount || 0).toLocaleString()}
                              {Number(m.credit_applied || 0) > 0 ? ` (+${m.credit_applied} cr)` : ''}
                            </td>
                            <td className="px-2 py-1 text-right font-mono">
                              {Number(m.closing_balance || 0).toLocaleString()}{isLast ? ' (FINAL)' : '*'}
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>

                {/* Single-Student Reprint Actions */}
                <div className="bg-slate-50 border border-slate-200 rounded-xl p-3 space-y-2">
                  <div className="font-bold text-slate-800">Selected Student Reprint (Read-Only):</div>
                  <div className="flex flex-wrap gap-2">
                    <button
                      type="button"
                      onClick={() => launchSetRows([activeSet], 'reprint', false)}
                      className="px-3 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-900 text-white font-bold flex items-center gap-1.5"
                    >
                      <Printer className="w-3.5 h-3.5" /> REPRINT Original Snapshot
                    </button>
                    <button
                      type="button"
                      onClick={() => launchSetRows([activeSet], 'statement', activeSet.status === 'Paid')}
                      className="px-3 py-1.5 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white font-bold flex items-center gap-1.5"
                    >
                      <FileText className="w-3.5 h-3.5" />
                      {activeSet.status === 'Paid' ? 'Print Paid Statement / Receipt' : 'Current Outstanding Statement'}
                    </button>
                  </div>
                </div>

                {/* Class / Original Batch Reprint Actions */}
                <div className="bg-indigo-50/60 border border-indigo-200 rounded-xl p-3 space-y-2">
                  <div className="font-bold text-indigo-950">Batch / Class Reprint (Academic Rank Order):</div>
                  <div className="flex flex-wrap gap-2">
                    <button
                      type="button"
                      onClick={() => {
                        const clsSets = sets.filter((s) => s.class_name === activeSet.class_name && s.section === activeSet.section);
                        launchSetRows(clsSets, 'reprint', false);
                      }}
                      className="px-3 py-1.5 rounded-lg bg-white hover:bg-indigo-100 border border-indigo-300 text-indigo-900 font-bold"
                    >
                      Reprint Class {activeSet.class_name} {activeSet.section} ({sets.filter((s) => s.class_name === activeSet.class_name && s.section === activeSet.section).length})
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        const batchSets = sets.filter((s) => s.batch_ref === activeSet.batch_ref);
                        launchSetRows(batchSets, 'reprint', false);
                      }}
                      className="px-3 py-1.5 rounded-lg bg-white hover:bg-indigo-100 border border-indigo-300 text-indigo-900 font-bold"
                    >
                      Reprint Original Batch ({sets.filter((s) => s.batch_ref === activeSet.batch_ref).length})
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        const batchSets = sets.filter((s) => s.batch_ref === activeSet.batch_ref);
                        launchSetRows(batchSets, 'statement', false);
                      }}
                      className="px-3 py-1.5 rounded-lg bg-white hover:bg-emerald-50 border border-emerald-300 text-emerald-900 font-bold"
                    >
                      Current Statements for Batch ({sets.filter((s) => s.batch_ref === activeSet.batch_ref).length})
                    </button>
                  </div>
                </div>

                {/* Linked Receipts */}
                {(activeSet.receipts || []).length > 0 && (
                  <div className="border border-emerald-200 rounded-xl p-2.5 bg-emerald-50/40 space-y-1">
                    <div className="font-bold text-emerald-900 flex items-center gap-1">
                      <CheckCircle2 className="w-3.5 h-3.5" /> Linked Payment Receipts ({activeSet.receipts.length})
                    </div>
                    {activeSet.receipts.map((rx: any, rxi: number) => (
                      <div key={rx.id ?? `${rx.invoice_id || 'rx'}-${rxi}`} className="flex justify-between text-[11px] font-mono">
                        <span>{rx.invoice_id} ({rx.pay_date}) &bull; {rx.payment_method}</span>
                        <strong className="text-emerald-800">Rs. {Number(rx.amount || 0).toLocaleString()}</strong>
                      </div>
                    ))}
                  </div>
                )}
              </>
            ) : (
              <div className="py-16 text-center text-slate-400">Select a saved voucher set on the left to inspect or reprint.</div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};

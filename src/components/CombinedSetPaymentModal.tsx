import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { AlertTriangle, CheckCircle2, Layers, Printer, Search, Users, X } from 'lucide-react';
import { useEscapeHandler } from '../utils/shortcuts';

interface CombinedSetPaymentModalProps {
  session: string;
  initialQuery?: string;
  receivedBy?: string;
  onPaymentComplete: () => void;
  onOpenReprint?: (setDetail: any, mode: 'reprint' | 'statement', asReceipt?: boolean) => void;
  onClose: () => void;
}

export const CombinedSetPaymentModal: React.FC<CombinedSetPaymentModalProps> = ({
  session,
  initialQuery = '',
  receivedBy = 'Admin',
  onPaymentComplete,
  onOpenReprint,
  onClose,
}) => {
  const [searchMode, setSearchMode] = useState<'student' | 'family'>('student');
  const [query, setQuery] = useState(initialQuery);
  const [matches, setMatches] = useState<any[]>([]);
  const [hasSearched, setHasSearched] = useState(false);
  const [selectedSetRef, setSelectedSetRef] = useState('');
  const [loading, setLoading] = useState(false);

  const [amount, setAmount] = useState('');
  const [payDate, setPayDate] = useState(() => new Date().toISOString().slice(0, 10));
  const [payMethod, setPayMethod] = useState('Cash');
  const [note, setNote] = useState('');
  const [allowCreditOverpay, setAllowCreditOverpay] = useState(false);

  const [allocPreview, setAllocPreview] = useState<any>(null);
  const [familyAllocs, setFamilyAllocs] = useState<Record<number, number>>({});
  const [familySelected, setFamilySelected] = useState<Record<number, boolean>>({});

  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');
  const [receiptResult, setReceiptResult] = useState<any>(null);
  const [idemKey, setIdemKey] = useState(() => `setpay:${Date.now()}:${Math.random().toString(36).slice(2, 8)}`);

  useEscapeHandler(() => {
    onClose();
    return true;
  });

  const runSearch = useCallback(async (overrideQuery?: string) => {
    const q = (overrideQuery !== undefined ? overrideQuery : query).trim();
    setLoading(true);
    setErrorMsg('');
    setReceiptResult(null);
    try {
      const list = await window.api.findVoucherSets(
        searchMode === 'family'
          ? { family_no: q || undefined, session }
          : { query: q || undefined, session }
      );
      const arr = Array.isArray(list) ? list : [];
      setMatches(arr);
      if (arr.length > 0) {
        setSelectedSetRef(arr[0].set_ref);
        if (searchMode === 'student') {
          setAmount(arr[0].live_balance > 0 ? String(arr[0].live_balance) : '');
        } else {
          const sel: Record<number, boolean> = {};
          const allocs: Record<number, number> = {};
          let tot = 0;
          for (const c of arr) {
            const eligible = c.reconciliation?.reliable && Number(c.live_balance) > 0;
            sel[c.admission_no] = eligible;
            allocs[c.admission_no] = eligible ? Number(c.live_balance) : 0;
            if (eligible) tot += Number(c.live_balance);
          }
          setFamilySelected(sel);
          setFamilyAllocs(allocs);
          setAmount(tot > 0 ? String(tot) : '');
        }
      } else {
        setSelectedSetRef('');
        setAllocPreview(null);
      }
      setIdemKey(`setpay:${Date.now()}:${Math.random().toString(36).slice(2, 8)}`);
      setHasSearched(true);
    } catch (e: any) {
      setErrorMsg(e?.message || 'Search failed.');
      setHasSearched(true);
    } finally {
      setLoading(false);
    }
  }, [query, searchMode, session]);

  useEffect(() => {
    runSearch(initialQuery || '');
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const activeSet = useMemo(() => matches.find((m) => m.set_ref === selectedSetRef) || matches[0] || null, [matches, selectedSetRef]);

  // Live FIFO allocation preview for individual set payment
  useEffect(() => {
    if (searchMode !== 'student' || !activeSet) {
      setAllocPreview(null);
      return;
    }
    const amtNum = Math.max(0, Math.round(Number(amount) || 0));
    if (amtNum <= 0) {
      setAllocPreview(null);
      return;
    }
    let cancelled = false;
    window.api.previewSetAllocation({ set_ref: activeSet.set_ref, amount: amtNum, session })
      .then((res) => { if (!cancelled) setAllocPreview(res); })
      .catch((e) => { if (!cancelled) setAllocPreview({ ok: false, blocked: true, reason: e?.message || 'Preview failed' }); });
    return () => { cancelled = true; };
  }, [searchMode, activeSet, amount, session]);

  // Recompute proportional family split when total amount or child selection changes
  const autoSplitFamily = (totalVal: number, selMap: Record<number, boolean>) => {
    const selectedChildren = matches.filter((m) => selMap[m.admission_no] && m.reconciliation?.reliable && Number(m.live_balance) > 0);
    const totalDue = selectedChildren.reduce((s, c) => s + Number(c.live_balance), 0);
    const target = Math.min(Math.max(0, Math.round(totalVal)), totalDue);
    const next: Record<number, number> = {};
    for (const m of matches) next[m.admission_no] = 0;
    if (target > 0 && totalDue > 0) {
      const shares = selectedChildren.map((c) => {
        const due = Number(c.live_balance);
        const exact = (target * due) / totalDue;
        const fl = Math.min(due, Math.floor(exact));
        return { adm: c.admission_no, due, fl, rem: exact - fl };
      });
      let sum = 0;
      for (const s of shares) { next[s.adm] = s.fl; sum += s.fl; }
      let left = target - sum;
      for (const s of [...shares].sort((a, b) => b.rem - a.rem || a.adm - b.adm)) {
        if (left <= 0) break;
        if (next[s.adm] < s.due) { next[s.adm]++; left--; }
      }
    }
    setFamilyAllocs(next);
  };

  const handleConfirmPayment = async () => {
    if (submitting) return;
    setErrorMsg('');
    const amtNum = Math.max(0, Math.round(Number(amount) || 0));
    if (amtNum <= 0) {
      setErrorMsg('Enter a valid payment amount greater than 0.');
      return;
    }

    setSubmitting(true);
    try {
      if (searchMode === 'student') {
        if (!activeSet) throw new Error('Select a voucher set first.');
        const res = await window.api.collectSetPayment({
          set_ref: activeSet.set_ref,
          amount: amtNum,
          pay_date: payDate,
          payment_method: payMethod,
          note,
          received_by: receivedBy,
          idempotency_key: idemKey,
          allow_credit_overpay: allowCreditOverpay,
          session,
        });
        setReceiptResult(res);
        onPaymentComplete();
      } else {
        const allocList = matches
          .filter((m) => familySelected[m.admission_no] && (familyAllocs[m.admission_no] || 0) > 0)
          .map((m) => ({ admission_no: m.admission_no, set_ref: m.set_ref, amount: familyAllocs[m.admission_no] || 0 }));
        const res = await window.api.collectFamilySetPayment({
          family_no: query.trim() || matches[0]?.family_no,
          months: matches[0]?.months || [],
          session,
          amount: amtNum,
          pay_date: payDate,
          payment_method: payMethod,
          note,
          received_by: receivedBy,
          idempotency_key: idemKey,
          allocations: allocList,
        });
        setReceiptResult(res);
        onPaymentComplete();
      }
    } catch (e: any) {
      setErrorMsg(e?.message || 'Payment collection failed.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div role="dialog" aria-modal="true" className="fixed inset-0 z-50 bg-slate-900/60 flex items-center justify-center p-3">
      <div className="bg-white rounded-2xl border border-slate-300 shadow-2xl w-full max-w-4xl max-h-[92vh] flex flex-col overflow-hidden text-xs">
        <div className="flex items-center justify-between px-4 py-3 bg-emerald-900 text-white shrink-0">
          <div className="flex items-center gap-2 font-extrabold text-sm">
            <Layers className="w-4 h-4 text-emerald-300" />
            <span>Combined / Summer Voucher Collection ({session})</span>
          </div>
          <button type="button" onClick={onClose} className="p-1 rounded-lg hover:bg-white/15">
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-4 overflow-y-auto space-y-3 flex-1">
          {/* Mode Toggle + Search */}
          <div className="flex flex-wrap items-center gap-2 bg-slate-50 border border-slate-200 rounded-xl p-2.5">
            <div className="flex rounded-lg border border-slate-300 overflow-hidden bg-white">
              <button
                type="button"
                onClick={() => { setSearchMode('student'); setMatches([]); setReceiptResult(null); }}
                className={`px-3 py-1.5 font-bold ${searchMode === 'student' ? 'bg-emerald-700 text-white' : 'text-slate-700'}`}
              >
                Single Student Set
              </button>
              <button
                type="button"
                onClick={() => { setSearchMode('family'); setMatches([]); setReceiptResult(null); }}
                className={`px-3 py-1.5 font-bold flex items-center gap-1 ${searchMode === 'family' ? 'bg-indigo-700 text-white' : 'text-slate-700'}`}
              >
                <Users className="w-3.5 h-3.5" /> Linked Family Sets
              </button>
            </div>
            <div className="relative flex-1 min-w-[240px]">
              <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
              <input
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                onKeyDown={(e) => { if (e.key === 'Enter') runSearch(); }}
                placeholder={searchMode === 'family' ? 'Enter explicit Family No. (never merges by name/phone)...' : 'Scan Barcode / Set Ref (SET-...) / Bill No. / Adm #...'}
                className="w-full pl-8 pr-3 py-1.5 bg-white border border-slate-300 rounded-lg font-mono font-semibold"
              />
            </div>
            <button
              type="button"
              onClick={() => runSearch()}
              disabled={loading}
              className="px-4 py-1.5 bg-emerald-700 hover:bg-emerald-800 text-white rounded-lg font-bold"
            >
              {loading ? 'Searching...' : 'Lookup Live'}
            </button>
          </div>

          {errorMsg && (
            <div className="p-2.5 rounded-xl bg-rose-50 border border-rose-300 text-rose-800 font-bold flex items-center gap-2">
              <AlertTriangle className="w-4 h-4 shrink-0" /> {errorMsg}
            </div>
          )}

          {!loading && hasSearched && matches.length === 0 && !receiptResult && !errorMsg && (
            <div className="p-6 rounded-xl bg-slate-50 border border-dashed border-slate-300 text-center space-y-2">
              <div className="font-extrabold text-slate-700 text-sm">
                No multi-month voucher set found{query.trim() ? ` for "${query.trim()}"` : ''} in session {session}.
              </div>
              <div className="text-[11px] text-slate-500 max-w-lg mx-auto">
                Combined / Summer Collection finds saved multi-month sets (created via <strong>Make Fee Bill &rarr; New Month/Term &rarr; Set Fee Bill</strong>) as well as existing chained consecutive bills (2+ months with carried arrears).
              </div>
              {query.trim() && (
                <button
                  type="button"
                  onClick={() => { setQuery(''); runSearch(''); }}
                  className="px-3 py-1 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white font-bold text-[11px]"
                >
                  Show All Multi-Month Sets in {session}
                </button>
              )}
            </div>
          )}

          {/* Success Receipt Banner */}
          {receiptResult && (
            <div className="p-3.5 rounded-xl bg-emerald-50 border-2 border-emerald-500 space-y-2">
              <div className="flex items-center justify-between">
                <div className="font-extrabold text-emerald-900 text-sm flex items-center gap-1.5">
                  <CheckCircle2 className="w-5 h-5 text-emerald-600" />
                  Payment Recorded {receiptResult.idempotent_replay || receiptResult.idempotent ? '(Idempotent Replay — No Duplicate Charge)' : ''}
                </div>
                <div className="font-mono font-bold text-emerald-900">
                  Receipt #: {receiptResult.receipt?.invoice_id || receiptResult.receipt?.receipt_no}
                </div>
              </div>
              {Array.isArray(receiptResult.allocations) && receiptResult.allocations.length > 0 && (
                <div className="text-[11px] text-emerald-900">
                  <strong>FIFO Applied:</strong>{' '}
                  {receiptResult.allocations.map((a: any) => `${a.month_name} (Bill ${a.bill_no || '-'}): Rs. ${Number(a.cash_to_apply || a.amount).toLocaleString()}`).join(' • ')}
                  {' • '}<strong>Remaining Balance: Rs. {Number(receiptResult.receipt?.remaining_balance ?? 0).toLocaleString()}</strong>
                </div>
              )}
              {onOpenReprint && receiptResult.updated_set && (
                <button
                  type="button"
                  onClick={() => onOpenReprint(receiptResult.updated_set, 'statement', true)}
                  className="px-3 py-1.5 rounded-lg bg-emerald-700 hover:bg-emerald-800 text-white font-bold flex items-center gap-1.5"
                >
                  <Printer className="w-3.5 h-3.5" /> Print Updated Statement / Receipt
                </button>
              )}
            </div>
          )}

          {/* Disambiguation List (when multiple matching sets exist in single mode) */}
          {searchMode === 'student' && matches.length > 1 && (
            <div className="border border-amber-300 bg-amber-50/70 rounded-xl p-2.5 space-y-1.5">
              <div className="font-bold text-amber-950">Multiple Matching Sets Found — Select Exact Set:</div>
              <div className="flex flex-wrap gap-1.5">
                {matches.map((m) => (
                  <button
                    key={m.set_ref}
                    type="button"
                    onClick={() => {
                      setSelectedSetRef(m.set_ref);
                      setAmount(m.live_balance > 0 ? String(m.live_balance) : '');
                      setIdemKey(`setpay:${Date.now()}:${Math.random().toString(36).slice(2, 8)}`);
                    }}
                    className={`px-2.5 py-1 rounded-lg border font-bold text-[11px] ${
                      activeSet?.set_ref === m.set_ref ? 'bg-indigo-700 text-white border-indigo-800' : 'bg-white text-slate-800 border-slate-300'
                    }`}
                  >
                    {m.set_ref} • {m.student_name} ({m.months.map((x: string) => x.slice(0, 3)).join('+')}) — Due Rs. {Number(m.live_balance).toLocaleString()}
                  </button>
                ))}
              </div>
            </div>
          )}

          {/* SINGLE STUDENT SET VIEW */}
          {searchMode === 'student' && activeSet && !receiptResult && (
            <div className="space-y-3">
              <div className="bg-slate-50 border border-slate-300 rounded-xl p-3 flex flex-wrap justify-between gap-2">
                <div>
                  <div className="font-extrabold text-sm text-slate-900">
                    {activeSet.student_name} <span className="font-mono text-indigo-700">#{activeSet.admission_no}</span> &bull; {activeSet.class_name} {activeSet.section}
                  </div>
                  <div className="text-[11px] text-slate-600">
                    Set Ref: <strong className="font-mono">{activeSet.set_ref}</strong> &bull; Months: <strong>{activeSet.months.join(' + ')}</strong> &bull; Bill Nos: <strong className="font-mono">{activeSet.bill_nos.join(', ')}</strong>
                  </div>
                </div>
                <div className="text-right">
                  <div className="text-[10px] font-bold uppercase text-slate-500">Live Outstanding Balance</div>
                  <div className="text-lg font-mono font-extrabold text-rose-700">Rs. {Number(activeSet.live_balance).toLocaleString()}</div>
                  <div className="text-[10px] text-slate-500">Status: <strong>{activeSet.status}</strong> (Billed Rs. {Number(activeSet.live_total_before).toLocaleString()} / Paid Rs. {Number(activeSet.live_paid).toLocaleString()})</div>
                </div>
              </div>

              {!activeSet.reconciliation?.reliable && (
                <div className="p-3 rounded-xl bg-rose-50 border border-rose-400 text-rose-900 font-bold">
                  Collection Blocked — Discrepancy Detected: {(activeSet.reconciliation?.issues || []).join('; ')}
                </div>
              )}

              {/* Payment Inputs */}
              <div className="grid grid-cols-1 sm:grid-cols-4 gap-2.5 bg-white border border-slate-200 rounded-xl p-3">
                <div>
                  <label className="block font-bold text-rose-700 mb-1">Amount to Collect*</label>
                  <input
                    type="number"
                    min={0}
                    value={amount}
                    onChange={(e) => setAmount(e.target.value)}
                    className="w-full px-2.5 py-1.5 border border-slate-400 rounded-lg font-mono font-bold"
                  />
                </div>
                <div>
                  <label className="block font-bold text-slate-700 mb-1">Date*</label>
                  <input
                    type="date"
                    value={payDate}
                    onChange={(e) => setPayDate(e.target.value)}
                    className="w-full px-2.5 py-1.5 border border-slate-300 rounded-lg font-mono"
                  />
                </div>
                <div>
                  <label className="block font-bold text-slate-700 mb-1">Method</label>
                  <select value={payMethod} onChange={(e) => setPayMethod(e.target.value)} className="w-full px-2.5 py-1.5 border border-slate-300 rounded-lg bg-white font-semibold">
                    <option value="Cash">Cash</option>
                    <option value="Bank">Bank</option>
                    <option value="Online">Online</option>
                    <option value="Cheque">Cheque</option>
                  </select>
                </div>
                <div>
                  <label className="block font-bold text-slate-700 mb-1">Note</label>
                  <input value={note} onChange={(e) => setNote(e.target.value)} placeholder="Optional receipt note..." className="w-full px-2.5 py-1.5 border border-slate-300 rounded-lg" />
                </div>
              </div>

              {/* FIFO Allocation Preview */}
              {allocPreview?.allocations && allocPreview.allocations.length > 0 && (
                <div className="border border-emerald-300 rounded-xl overflow-hidden">
                  <div className="bg-emerald-50 px-3 py-1.5 font-bold text-emerald-950 border-b border-emerald-200 flex justify-between">
                    <span>FIFO Allocation Review (Oldest Eligible Unpaid Debt First — Including Earlier Linked Opening)</span>
                    <span>Applied: Rs. {Number(allocPreview.total_applied || 0).toLocaleString()}</span>
                  </div>
                  <table className="w-full border-collapse text-[11px]">
                    <thead className="bg-slate-50 border-b font-bold">
                      <tr>
                        <th className="px-2 py-1 text-left border-r">Month</th>
                        <th className="px-2 py-1 text-center border-r">Original Bill No.</th>
                        <th className="px-2 py-1 text-right border-r">Unpaid Before</th>
                        <th className="px-2 py-1 text-right border-r">Cash to Apply</th>
                        <th className="px-2 py-1 text-right border-r">Remaining After</th>
                        <th className="px-2 py-1 text-center">Status After</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-200">
                      {allocPreview.allocations.map((a: any, i: number) => (
                        <tr key={`${a.month_name}-${i}`} className={a.is_prior_opening ? 'bg-amber-50/50' : ''}>
                          <td className="px-2 py-1 font-bold border-r">
                            {a.month_name} {a.is_prior_opening ? <span className="text-[9.5px] text-amber-800">(Earlier Opening)</span> : ''}
                          </td>
                          <td className="px-2 py-1 text-center font-mono border-r">{a.bill_no || '—'}</td>
                          <td className="px-2 py-1 text-right font-mono border-r">{Number(a.unpaid_before).toLocaleString()}</td>
                          <td className="px-2 py-1 text-right font-mono font-bold text-emerald-700 border-r">{Number(a.cash_to_apply).toLocaleString()}</td>
                          <td className="px-2 py-1 text-right font-mono font-bold text-rose-700 border-r">{Number(a.remaining_after).toLocaleString()}</td>
                          <td className="px-2 py-1 text-center font-bold">{a.status_after}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}

              {Number(amount) > Number(activeSet.live_balance) && Number(activeSet.live_balance) > 0 && (
                <label className="flex items-center gap-2 text-amber-900 bg-amber-50 border border-amber-300 rounded-lg px-3 py-1.5 font-bold cursor-pointer">
                  <input type="checkbox" checked={allowCreditOverpay} onChange={(e) => setAllowCreditOverpay(e.target.checked)} />
                  Explicitly allow overpayment excess (Rs. {(Number(amount) - Number(activeSet.live_balance)).toLocaleString()}) into student advance credit flow
                </label>
              )}
            </div>
          )}

          {/* FAMILY COMBINED SET VIEW */}
          {searchMode === 'family' && matches.length > 0 && !receiptResult && (
            <div className="space-y-3">
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5 bg-indigo-50 border border-indigo-200 rounded-xl p-3">
                <div>
                  <label className="block font-bold text-indigo-950 mb-1">Total Family Payment*</label>
                  <input
                    type="number"
                    min={0}
                    value={amount}
                    onChange={(e) => {
                      setAmount(e.target.value);
                      autoSplitFamily(Number(e.target.value) || 0, familySelected);
                    }}
                    className="w-full px-2.5 py-1.5 border border-indigo-400 rounded-lg bg-white font-mono font-bold"
                  />
                </div>
                <div>
                  <label className="block font-bold text-slate-700 mb-1">Date*</label>
                  <input type="date" value={payDate} onChange={(e) => setPayDate(e.target.value)} className="w-full px-2.5 py-1.5 border border-slate-300 rounded-lg bg-white font-mono" />
                </div>
                <div>
                  <label className="block font-bold text-slate-700 mb-1">Method</label>
                  <select value={payMethod} onChange={(e) => setPayMethod(e.target.value)} className="w-full px-2.5 py-1.5 border border-slate-300 rounded-lg bg-white font-semibold">
                    <option value="Cash">Cash</option>
                    <option value="Bank">Bank</option>
                    <option value="Online">Online</option>
                    <option value="Cheque">Cheque</option>
                  </select>
                </div>
              </div>

              <div className="border border-slate-300 rounded-xl overflow-hidden">
                <div className="bg-slate-100 px-3 py-1.5 font-bold text-slate-800 border-b">
                  Explicitly Linked Siblings — Per-Child Split Review (Oldest-First FIFO Within Each Selected Child)
                </div>
                <table className="w-full border-collapse text-[11px]">
                  <thead className="bg-slate-50 border-b font-bold">
                    <tr>
                      <th className="px-2 py-1 text-center border-r">Include</th>
                      <th className="px-2 py-1 text-left border-r">Child / Set Ref</th>
                      <th className="px-2 py-1 text-center border-r">Bill Nos.</th>
                      <th className="px-2 py-1 text-right border-r">Live Due</th>
                      <th className="px-2 py-1 text-right border-r">Allocate Now</th>
                      <th className="px-2 py-1 text-center">Status</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-200">
                    {matches.map((c) => {
                      const canPay = c.reconciliation?.reliable && Number(c.live_balance) > 0;
                      return (
                        <tr key={c.set_ref}>
                          <td className="px-2 py-1 text-center border-r">
                            <input
                              type="checkbox"
                              disabled={!canPay}
                              checked={Boolean(familySelected[c.admission_no])}
                              onChange={(e) => {
                                const nextSel = { ...familySelected, [c.admission_no]: e.target.checked };
                                setFamilySelected(nextSel);
                                autoSplitFamily(Number(amount) || 0, nextSel);
                              }}
                            />
                          </td>
                          <td className="px-2 py-1 border-r">
                            <div className="font-bold">{c.student_name} <span className="font-mono text-indigo-700">#{c.admission_no}</span></div>
                            <div className="text-[10px] text-slate-500 font-mono">{c.set_ref} &bull; {c.class_name} {c.section}</div>
                          </td>
                          <td className="px-2 py-1 text-center font-mono text-[10px] border-r">{c.bill_nos.join(', ')}</td>
                          <td className="px-2 py-1 text-right font-mono font-bold text-rose-700 border-r">{Number(c.live_balance).toLocaleString()}</td>
                          <td className="px-2 py-1 text-right border-r">
                            <input
                              type="number"
                              min={0}
                              max={Number(c.live_balance)}
                              disabled={!familySelected[c.admission_no] || !canPay}
                              value={familyAllocs[c.admission_no] ?? 0}
                              onChange={(e) => {
                                const v = Math.max(0, Math.min(Number(c.live_balance), Math.round(Number(e.target.value) || 0)));
                                const next = { ...familyAllocs, [c.admission_no]: v };
                                setFamilyAllocs(next);
                                setAmount(String(Object.values(next).reduce((s, x) => s + x, 0)));
                              }}
                              className="w-24 px-1.5 py-0.5 border border-slate-300 rounded text-right font-mono font-bold"
                            />
                          </td>
                          <td className="px-2 py-1 text-center font-bold">{c.status}</td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </div>
          )}
        </div>

        <div className="px-4 py-3 bg-slate-100 border-t border-slate-300 flex items-center justify-between">
          <div className="text-[11px] text-slate-600 font-medium">
            Atomic transaction with idempotency protection &bull; Live balance revalidated at commit
          </div>
          <div className="flex items-center gap-2">
            {!receiptResult && (
              <button
                type="button"
                disabled={
                  submitting ||
                  (searchMode === 'student'
                    ? !activeSet || !activeSet.reconciliation?.reliable || Number(activeSet.live_balance) <= 0 || Number(amount) <= 0
                    : matches.length === 0 || Number(amount) <= 0)
                }
                onClick={handleConfirmPayment}
                className="px-4 py-2 rounded-xl bg-emerald-700 hover:bg-emerald-800 disabled:opacity-40 text-white font-extrabold"
              >
                {submitting ? 'Collecting...' : 'Confirm & Record Receipt'}
              </button>
            )}
            <button type="button" onClick={onClose} className="px-4 py-2 rounded-xl bg-slate-200 hover:bg-slate-300 text-slate-800 font-bold">
              Close
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};

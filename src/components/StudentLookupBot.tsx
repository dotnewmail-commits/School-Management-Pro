import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Bot,
  Search,
  X,
  Users,
  User,
  Calendar,
  CreditCard,
  Receipt,
  ArrowRight,
  Phone,
  IdCard,
  Hash,
  Sparkles,
} from 'lucide-react';
import { Student } from '../types';

interface StudentLookupBotProps {
  open: boolean;
  onClose: () => void;
  session: string;
  currency?: string;
  initialQuery?: string;
}

const SESSION_MONTHS = [
  'April',
  'May',
  'June',
  'July',
  'August',
  'September',
  'October',
  'November',
  'December',
  'January',
  'February',
  'March',
];

function normalizeNic(val?: string | null): string {
  return String(val || '').replace(/[\s-]/g, '').trim().toLowerCase();
}

function formatMoney(n: number | undefined | null, currency = 'Rs.'): string {
  const num = Math.round(Number(n) || 0);
  return `${currency} ${num.toLocaleString()}`;
}

function formatDateDisplay(d?: string | null): string {
  const s = String(d || '').trim();
  if (!s) return 'N/A';
  const m = s.match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (m) return `${m[3]}/${m[2]}/${m[1]}`;
  return s;
}

export const StudentLookupBot: React.FC<StudentLookupBotProps> = ({
  open,
  onClose,
  session,
  currency = 'Rs.',
  initialQuery,
}) => {
  const [query, setQuery] = useState('');
  const [students, setStudents] = useState<Student[]>([]);
  const [loadingStudents, setLoadingStudents] = useState(false);
  const [loadingReport, setLoadingReport] = useState(false);
  const [report, setReport] = useState<any | null>(null);
  const [activeAdmNo, setActiveAdmNo] = useState<number | null>(null);
  const [highlightedIdx, setHighlightedIdx] = useState(0);
  const [errorMsg, setErrorMsg] = useState('');
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (!open) return;
    setErrorMsg('');
    if (initialQuery && initialQuery.trim()) {
      setQuery(initialQuery.trim());
    }
    setTimeout(() => inputRef.current?.focus(), 30);
    let cancelled = false;
    setLoadingStudents(true);
    window.api
      .listStudents({})
      .then((rows) => {
        if (!cancelled) {
          const list = Array.isArray(rows) ? rows : [];
          setStudents(list);
          if (initialQuery && initialQuery.trim()) {
            const q = initialQuery.trim().toLowerCase();
            const qNic = normalizeNic(initialQuery);
            const match = list.find(
              (s: Student) =>
                String(s.admission_no) === initialQuery.trim() ||
                String(s.family_no || '').trim().toLowerCase() === q ||
                (qNic.length >= 7 && (normalizeNic(s.father_nic) === qNic || normalizeNic(s.b_form_nic) === qNic)) ||
                String(s.name || '').toLowerCase().includes(q)
            );
            if (match) {
              loadStudentOrFamily({ admission_no: Number(match.admission_no) });
            }
          }
        }
      })
      .catch(() => {
        if (!cancelled) setStudents([]);
      })
      .finally(() => {
        if (!cancelled) setLoadingStudents(false);
      });
    return () => {
      cancelled = true;
    };
  }, [open, initialQuery]);

  const matches = useMemo(() => {
    const raw = query.trim();
    if (!raw) return [];
    const qLower = raw.toLowerCase();
    const qNic = normalizeNic(raw);
    const isNumeric = /^\d+$/.test(raw);

    const scored: { student: Student; score: number }[] = [];
    for (const s of students) {
      const admStr = String(s.admission_no || '');
      const famStr = String(s.family_no || '').trim().toLowerCase();
      const fNic = normalizeNic(s.father_nic);
      const bNic = normalizeNic(s.b_form_nic);
      const nameLower = String(s.name || '').toLowerCase();
      const fatherLower = String(s.father_name || '').toLowerCase();
      const mobileStr = String(s.mobile || '').replace(/[\s-]/g, '');

      let score = 0;
      if (admStr === raw) score = 100;
      else if (famStr && famStr === qLower) score = 98;
      else if (qNic.length >= 7 && (fNic === qNic || bNic === qNic)) score = 96;
      else if (isNumeric && admStr.startsWith(raw)) score = 85;
      else if (famStr && famStr.includes(qLower)) score = 80;
      else if (qNic.length >= 4 && (fNic.includes(qNic) || bNic.includes(qNic))) score = 75;
      else if (nameLower.startsWith(qLower)) score = 70;
      else if (nameLower.includes(qLower)) score = 60;
      else if (fatherLower.includes(qLower)) score = 55;
      else if (qNic.length >= 4 && mobileStr.includes(qNic)) score = 50;

      if (score > 0) scored.push({ student: s, score });
    }

    scored.sort((a, b) => b.score - a.score || Number(a.student.admission_no) - Number(b.student.admission_no));
    return scored.slice(0, 12).map((x) => x.student);
  }, [query, students]);

  useEffect(() => {
    setHighlightedIdx(0);
  }, [query]);

  const loadStudentOrFamily = async (target: {
    admission_no?: number;
    family_no?: string;
    father_nic?: string;
  }) => {
    setLoadingReport(true);
    setErrorMsg('');
    try {
      const res = await window.api.getFamilyFeeReport({
        ...target,
        session,
      });
      if (!res || !Array.isArray(res.siblings) || res.siblings.length === 0) {
        setReport(null);
        setErrorMsg('No matching student or family record found.');
        return;
      }
      setReport(res);
      if (target.admission_no) {
        setActiveAdmNo(Number(target.admission_no));
      } else {
        setActiveAdmNo(Number(res.siblings[0].admission_no));
      }
    } catch (err: any) {
      setErrorMsg(err?.message || 'Failed to load student history.');
    } finally {
      setLoadingReport(false);
    }
  };

  const handleSelectStudent = (s: Student) => {
    loadStudentOrFamily({ admission_no: Number(s.admission_no) });
  };

  const handleSmartSubmit = () => {
    const raw = query.trim();
    if (!raw) return;
    if (matches.length > 0) {
      const picked = matches[highlightedIdx] || matches[0];
      handleSelectStudent(picked);
      return;
    }
    const qNic = normalizeNic(raw);
    if (/^\d+$/.test(raw) && raw.length <= 6) {
      loadStudentOrFamily({ admission_no: Number(raw), family_no: raw });
    } else if (qNic.length >= 7) {
      loadStudentOrFamily({ father_nic: raw });
    } else {
      loadStudentOrFamily({ family_no: raw });
    }
  };

  const activeSibling = useMemo(() => {
    if (!report?.siblings?.length) return null;
    return (
      report.siblings.find((s: any) => Number(s.admission_no) === Number(activeAdmNo)) ||
      report.siblings[0]
    );
  }, [report, activeAdmNo]);

  const activeStudentMeta = useMemo(() => {
    if (!activeSibling) return null;
    return students.find((s) => Number(s.admission_no) === Number(activeSibling.admission_no)) || null;
  }, [students, activeSibling]);

  const lastPayment = useMemo(() => {
    const txs: any[] = activeSibling?.transactions || [];
    if (txs.length === 0) return null;
    return txs[txs.length - 1];
  }, [activeSibling]);

  const monthlyRows = useMemo(() => {
    if (!activeSibling) return [];
    const bills: any[] = activeSibling.bills || [];
    const txs: any[] = activeSibling.transactions || [];

    const billByMonth = new Map<string, any>();
    for (const b of bills) {
      billByMonth.set(String(b.month_name || '').trim(), b);
    }

    const txByMonth = new Map<string, { lastDate: string; count: number; paidSum: number }>();
    for (const t of txs) {
      const m = String(t.month_name || '').trim();
      if (!m) continue;
      const prev = txByMonth.get(m) || { lastDate: '', count: 0, paidSum: 0 };
      txByMonth.set(m, {
        lastDate: t.pay_date || prev.lastDate,
        count: prev.count + 1,
        paidSum: prev.paidSum + (Number(t.amount) || 0),
      });
    }

    const orderedMonths = [...SESSION_MONTHS];
    for (const b of bills) {
      const m = String(b.month_name || '').trim();
      if (m && !orderedMonths.includes(m)) orderedMonths.push(m);
    }

    return orderedMonths.map((month) => {
      const b = billByMonth.get(month);
      const txInfo = txByMonth.get(month);
      return {
        month,
        hasBill: !!b,
        billed: b ? Number(b.total_amount) || 0 : 0,
        discount: b ? Math.abs(Number(b.discount) || 0) : 0,
        paid: b ? Number(b.paid_amount) || 0 : txInfo?.paidSum || 0,
        balance: b ? Number(b.balance) || 0 : 0,
        status: b ? String(b.status || 'Unpaid') : '-',
        settlementState: b?.settlement_state || '',
        lastPaidDate: txInfo?.lastDate ? formatDateDisplay(txInfo.lastDate) : '',
        payCount: txInfo?.count || 0,
      };
    });
  }, [activeSibling]);

  if (!open) return null;

  const handleKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === 'ArrowDown' && matches.length > 0) {
      e.preventDefault();
      setHighlightedIdx((p) => (p + 1) % matches.length);
    } else if (e.key === 'ArrowUp' && matches.length > 0) {
      e.preventDefault();
      setHighlightedIdx((p) => (p - 1 + matches.length) % matches.length);
    } else if (e.key === 'Enter') {
      e.preventDefault();
      handleSmartSubmit();
    } else if (e.key === 'Escape') {
      e.preventDefault();
      onClose();
    }
  };

  return (
    <div
      className="fixed inset-0 z-[85] bg-slate-950/65 backdrop-blur-[2px] flex items-start justify-center pt-[4vh] p-3 sm:p-5 no-print"
      onClick={onClose}
    >
      <div
        className="w-full max-w-5xl bg-white rounded-2xl border border-slate-200 shadow-2xl overflow-hidden flex flex-col max-h-[91vh]"
        onClick={(e) => e.stopPropagation()}
        onKeyDown={handleKeyDown}
      >
        {/* Bot Header */}
        <div className="bg-gradient-to-r from-indigo-700 via-blue-700 to-cyan-700 text-white px-4 sm:px-5 py-3 flex items-center justify-between gap-3 shrink-0">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-8 h-8 rounded-xl bg-white/15 border border-white/20 flex items-center justify-center shrink-0">
              <Bot className="w-5 h-5 text-cyan-200" />
            </div>
            <div className="min-w-0">
              <div className="text-sm sm:text-base font-bold leading-tight truncate flex items-center gap-2">
                Smart Student &amp; Family Lookup Bot
                <span className="hidden sm:inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-white/15 text-[10px] font-semibold">
                  <Sparkles className="w-3 h-3 text-amber-300" /> Instant History
                </span>
              </div>
              <div className="text-[11px] text-blue-100 truncate">
                Enter Family No., Father CNIC, Admission No., or Student Name &bull; Session {session}
              </div>
            </div>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <kbd className="hidden sm:inline-block px-2 py-0.5 text-[10px] font-mono font-bold bg-black/25 border border-white/20 rounded">
              F2 / Ctrl+Space
            </kbd>
            <button
              type="button"
              onClick={onClose}
              className="p-1.5 rounded-lg bg-white/10 hover:bg-white/20 text-white transition"
              title="Close (Esc)"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Search Input */}
        <div className="p-3 sm:p-4 bg-slate-50 border-b border-slate-200 shrink-0">
          <div className="flex items-center gap-2">
            <div className="relative flex-1">
              <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
              <input
                ref={inputRef}
                type="text"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Type Family No. (e.g. 001), Father CNIC, Adm No., or Name..."
                className="w-full pl-10 pr-9 py-2.5 text-sm bg-white border border-slate-300 rounded-xl focus:outline-none focus:ring-2 focus:ring-indigo-500 focus:border-indigo-500 text-slate-900 placeholder:text-slate-400 shadow-sm"
              />
              {query && (
                <button
                  type="button"
                  onClick={() => {
                    setQuery('');
                    setReport(null);
                    setErrorMsg('');
                    inputRef.current?.focus();
                  }}
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1 rounded-md text-slate-400 hover:text-slate-600 hover:bg-slate-100"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              )}
            </div>
            <button
              type="button"
              onClick={handleSmartSubmit}
              disabled={!query.trim() || loadingReport}
              className="px-4 py-2.5 rounded-xl bg-indigo-600 hover:bg-indigo-700 disabled:opacity-50 text-white text-xs sm:text-sm font-bold shadow-sm transition shrink-0"
            >
              {loadingReport ? 'Loading...' : 'Lookup'}
            </button>
          </div>

          {/* Live Match Chips / Dropdown */}
          {query.trim() && matches.length > 0 && (
            <div className="mt-2.5 flex flex-wrap gap-1.5 max-h-28 overflow-y-auto">
              {matches.map((s, idx) => {
                const isSelected = idx === highlightedIdx;
                const isLoaded = Number(activeSibling?.admission_no) === Number(s.admission_no);
                return (
                  <button
                    key={s.admission_no}
                    type="button"
                    onMouseEnter={() => setHighlightedIdx(idx)}
                    onClick={() => handleSelectStudent(s)}
                    className={`flex items-center gap-2 px-2.5 py-1.5 rounded-lg border text-left text-xs transition ${
                      isLoaded
                        ? 'bg-indigo-600 text-white border-indigo-600 shadow-sm'
                        : isSelected
                          ? 'bg-indigo-50 text-indigo-900 border-indigo-300'
                          : 'bg-white text-slate-700 border-slate-200 hover:border-indigo-300'
                    }`}
                  >
                    <span className="font-mono font-bold">#{s.admission_no}</span>
                    <span className="font-semibold">{s.name}</span>
                    <span className={isLoaded ? 'text-indigo-100' : 'text-slate-400'}>
                      ({s.class_name})
                    </span>
                    {s.family_no && (
                      <span
                        className={`px-1.5 py-0.5 rounded text-[10px] font-bold ${
                          isLoaded ? 'bg-white/20 text-white' : 'bg-slate-100 text-slate-600'
                        }`}
                      >
                        Fam {s.family_no}
                      </span>
                    )}
                  </button>
                );
              })}
            </div>
          )}
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto p-3 sm:p-5 space-y-4 bg-white">
          {errorMsg && (
            <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-700 text-xs sm:text-sm font-medium">
              {errorMsg}
            </div>
          )}

          {!report && !loadingReport && (
            <div className="py-10 text-center space-y-3">
              <div className="w-14 h-14 mx-auto rounded-2xl bg-indigo-50 border border-indigo-100 flex items-center justify-center text-indigo-600">
                <Bot className="w-7 h-7" />
              </div>
              <div className="text-sm font-bold text-slate-800">
                Ask me about any Student or Family
              </div>
              <p className="text-xs text-slate-500 max-w-md mx-auto leading-relaxed">
                Type a <strong>Family No.</strong>, <strong>Father CNIC</strong>,{' '}
                <strong>Admission No.</strong>, or <strong>Name</strong> above and press{' '}
                <kbd className="px-1.5 py-0.5 bg-slate-100 border border-slate-200 rounded text-[10px] font-mono">
                  Enter
                </kbd>{' '}
                to pop up admission date, whole-year month-by-month fee history, last payment, sibling
                records, and both single-student &amp; family balances.
              </p>
              {loadingStudents ? (
                <div className="text-xs text-slate-400">Loading student directory...</div>
              ) : (
                <div className="text-[11px] text-slate-400">
                  {students.length} students indexed &amp; ready for instant lookup.
                </div>
              )}
            </div>
          )}

          {report && activeSibling && (
            <>
              {/* Balance & Last Paid Summary Cards */}
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                {/* Single Student Balance */}
                <div className="rounded-xl border border-slate-200 bg-slate-50 p-3.5">
                  <div className="flex items-center justify-between text-[11px] font-bold uppercase tracking-wider text-slate-500">
                    <span className="flex items-center gap-1">
                      <User className="w-3.5 h-3.5 text-indigo-600" /> Single Student Balance
                    </span>
                    <span className="font-mono text-slate-600">#{activeSibling.admission_no}</span>
                  </div>
                  <div
                    className={`mt-1.5 text-xl font-extrabold ${
                      (activeSibling.totals?.current_due || 0) > 0 ? 'text-rose-600' : 'text-emerald-600'
                    }`}
                  >
                    {(activeSibling.totals?.current_due || 0) > 0
                      ? formatMoney(activeSibling.totals.current_due, currency)
                      : 'Cleared (0)'}
                  </div>
                  <div className="mt-1 text-[11px] text-slate-500 flex items-center justify-between">
                    <span>Billed: {formatMoney(activeSibling.totals?.total_billed, currency)}</span>
                    <span>Paid: {formatMoney(activeSibling.totals?.total_paid, currency)}</span>
                  </div>
                </div>

                {/* Family Total Balance */}
                <div className="rounded-xl border border-indigo-200 bg-indigo-50/70 p-3.5">
                  <div className="flex items-center justify-between text-[11px] font-bold uppercase tracking-wider text-indigo-700">
                    <span className="flex items-center gap-1">
                      <Users className="w-3.5 h-3.5" /> Family Total Balance
                    </span>
                    <span className="px-1.5 py-0.5 rounded bg-indigo-100 text-indigo-800 text-[10px]">
                      {report.siblings.length} {report.siblings.length === 1 ? 'Student' : 'Siblings'}
                    </span>
                  </div>
                  <div
                    className={`mt-1.5 text-xl font-extrabold ${
                      (report.totals?.current_due || 0) > 0 ? 'text-rose-600' : 'text-emerald-600'
                    }`}
                  >
                    {(report.totals?.current_due || 0) > 0
                      ? formatMoney(report.totals.current_due, currency)
                      : 'Cleared (0)'}
                  </div>
                  <div className="mt-1 text-[11px] text-indigo-800/80 flex items-center justify-between">
                    <span>Billed: {formatMoney(report.totals?.total_billed, currency)}</span>
                    <span>Paid: {formatMoney(report.totals?.total_paid, currency)}</span>
                  </div>
                </div>

                {/* Last Paid Info */}
                <div className="rounded-xl border border-emerald-200 bg-emerald-50/60 p-3.5">
                  <div className="flex items-center justify-between text-[11px] font-bold uppercase tracking-wider text-emerald-700">
                    <span className="flex items-center gap-1">
                      <CreditCard className="w-3.5 h-3.5" /> Last Paid (This Student)
                    </span>
                    {lastPayment?.invoice_id && (
                      <span className="font-mono text-[10px] text-emerald-800">
                        {lastPayment.invoice_id}
                      </span>
                    )}
                  </div>
                  {lastPayment ? (
                    <>
                      <div className="mt-1.5 text-xl font-extrabold text-emerald-700">
                        {formatMoney(lastPayment.amount, currency)}
                      </div>
                      <div className="mt-1 text-[11px] text-emerald-800/80 flex items-center justify-between">
                        <span>{formatDateDisplay(lastPayment.pay_date)}</span>
                        <span>
                          {lastPayment.month_name || ''} &bull; {lastPayment.payment_method || 'Cash'}
                        </span>
                      </div>
                    </>
                  ) : (
                    <>
                      <div className="mt-1.5 text-sm font-bold text-slate-500">No payments yet</div>
                      <div className="mt-1 text-[11px] text-slate-400">
                        No receipts recorded in {session}
                      </div>
                    </>
                  )}
                </div>
              </div>

              {/* Sibling Switcher */}
              <div className="rounded-xl border border-slate-200 bg-slate-50/80 p-3">
                <div className="flex items-center justify-between mb-2">
                  <div className="text-xs font-bold text-slate-700 flex items-center gap-1.5">
                    <Users className="w-4 h-4 text-indigo-600" />
                    Family / Siblings ({report.siblings.length})
                    {report.family_no && (
                      <span className="px-2 py-0.5 rounded-full bg-indigo-100 text-indigo-800 text-[11px] font-bold">
                        Family No: {report.family_no}
                      </span>
                    )}
                  </div>
                  <span className="text-[11px] text-slate-500">
                    Click any sibling to view their full history
                  </span>
                </div>
                <div className="flex flex-wrap gap-2">
                  {report.siblings.map((sib: any) => {
                    const isActive = Number(sib.admission_no) === Number(activeSibling.admission_no);
                    const due = Number(sib.totals?.current_due || 0);
                    return (
                      <button
                        key={sib.admission_no}
                        type="button"
                        onClick={() => setActiveAdmNo(Number(sib.admission_no))}
                        className={`flex items-center gap-2.5 px-3 py-2 rounded-xl border text-left transition ${
                          isActive
                            ? 'bg-indigo-600 text-white border-indigo-600 shadow-sm'
                            : 'bg-white text-slate-800 border-slate-200 hover:border-indigo-400 hover:bg-indigo-50/40'
                        }`}
                      >
                        <div>
                          <div className="text-xs font-bold flex items-center gap-1.5">
                            <span>#{sib.admission_no}</span>
                            <span>{sib.name}</span>
                          </div>
                          <div
                            className={`text-[11px] ${
                              isActive ? 'text-indigo-100' : 'text-slate-500'
                            }`}
                          >
                            {sib.class_name} ({sib.section || 'A'}) &bull;{' '}
                            <span
                              className={`font-bold ${
                                isActive
                                  ? 'text-white'
                                  : due > 0
                                    ? 'text-rose-600'
                                    : 'text-emerald-600'
                              }`}
                            >
                              Bal: {formatMoney(due, currency)}
                            </span>
                          </div>
                        </div>
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Selected Student Bio & Admission Date */}
              <div className="rounded-xl border border-slate-200 p-3.5 bg-white flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div className="space-y-1.5">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="text-base font-extrabold text-slate-900">
                      {activeSibling.name}
                    </span>
                    <span className="px-2 py-0.5 rounded-md bg-slate-100 text-slate-700 text-xs font-mono font-bold">
                      Adm #{activeSibling.admission_no}
                    </span>
                    <span className="px-2 py-0.5 rounded-md bg-blue-50 text-blue-700 text-xs font-bold">
                      {activeSibling.class_name} ({activeSibling.section || 'A'})
                    </span>
                    <span
                      className={`px-2 py-0.5 rounded-md text-xs font-bold ${
                        String(activeSibling.status || 'Active').toLowerCase() === 'active'
                          ? 'bg-emerald-50 text-emerald-700'
                          : 'bg-amber-50 text-amber-700'
                      }`}
                    >
                      {activeSibling.status || 'Active'}
                    </span>
                  </div>
                  <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-slate-600">
                    <span className="flex items-center gap-1 font-semibold text-indigo-700">
                      <Calendar className="w-3.5 h-3.5" />
                      Admitted: {formatDateDisplay(activeSibling.adm_date || activeStudentMeta?.adm_date)}
                    </span>
                    <span className="flex items-center gap-1">
                      <User className="w-3.5 h-3.5 text-slate-400" />
                      Father: <strong>{activeSibling.father_name || 'N/A'}</strong>
                    </span>
                    <span className="flex items-center gap-1">
                      <IdCard className="w-3.5 h-3.5 text-slate-400" />
                      CNIC: <strong>{activeSibling.father_nic || activeStudentMeta?.father_nic || 'N/A'}</strong>
                    </span>
                    <span className="flex items-center gap-1">
                      <Phone className="w-3.5 h-3.5 text-slate-400" />
                      {activeSibling.mobile || activeStudentMeta?.mobile || 'N/A'}
                    </span>
                    <span className="flex items-center gap-1">
                      <Hash className="w-3.5 h-3.5 text-slate-400" />
                      Family: <strong>{activeSibling.family_no || report.family_no}</strong>
                    </span>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    window.dispatchEvent(
                      new CustomEvent('app:navigate-collect-fee', {
                        detail: {
                          admission_no: activeSibling.admission_no,
                          name: activeSibling.name,
                        },
                      })
                    );
                    onClose();
                  }}
                  className="px-3.5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold flex items-center gap-1.5 shadow-sm transition shrink-0 self-start sm:self-center"
                >
                  Collect Fee <ArrowRight className="w-3.5 h-3.5" />
                </button>
              </div>

              {/* Whole Year Fee Month-by-Month */}
              <div className="rounded-xl border border-slate-200 overflow-hidden">
                <div className="px-3.5 py-2.5 bg-slate-50 border-b border-slate-200 flex items-center justify-between">
                  <div className="text-xs font-bold text-slate-800 uppercase tracking-wider">
                    Whole Year Fee History — Month by Month ({session})
                  </div>
                  <div className="text-[11px] text-slate-500">
                    Discount: {formatMoney(activeSibling.totals?.total_discount, currency)}
                  </div>
                </div>
                <div className="overflow-x-auto">
                  <table className="w-full text-xs text-left">
                    <thead className="bg-slate-100/80 text-slate-600 border-b border-slate-200">
                      <tr>
                        <th className="py-2 px-3 font-bold">Month</th>
                        <th className="py-2 px-3 font-bold text-right">Billed</th>
                        <th className="py-2 px-3 font-bold text-right">Discount</th>
                        <th className="py-2 px-3 font-bold text-right">Paid</th>
                        <th className="py-2 px-3 font-bold text-right">Balance</th>
                        <th className="py-2 px-3 font-bold">Status</th>
                        <th className="py-2 px-3 font-bold">Paid Date</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {monthlyRows.map((r) => (
                        <tr key={r.month} className={r.hasBill ? 'hover:bg-slate-50' : 'text-slate-400'}>
                          <td className="py-2 px-3 font-semibold text-slate-800">{r.month}</td>
                          <td className="py-2 px-3 text-right font-mono">
                            {r.hasBill ? formatMoney(r.billed, currency) : '-'}
                          </td>
                          <td className="py-2 px-3 text-right font-mono text-amber-700">
                            {r.discount > 0 ? formatMoney(r.discount, currency) : '-'}
                          </td>
                          <td className="py-2 px-3 text-right font-mono text-emerald-700 font-semibold">
                            {r.paid > 0 ? formatMoney(r.paid, currency) : '-'}
                          </td>
                          <td
                            className={`py-2 px-3 text-right font-mono font-bold ${
                              r.balance > 0 ? 'text-rose-600' : 'text-slate-500'
                            }`}
                          >
                            {r.hasBill ? formatMoney(r.balance, currency) : '-'}
                          </td>
                          <td className="py-2 px-3">
                            {r.hasBill ? (
                              <span
                                className={`inline-block px-2 py-0.5 rounded-full text-[10px] font-bold ${
                                  r.status === 'Paid'
                                    ? 'bg-emerald-100 text-emerald-800'
                                    : r.status === 'Partial'
                                      ? 'bg-amber-100 text-amber-800'
                                      : 'bg-rose-100 text-rose-800'
                                }`}
                              >
                                {r.status}
                                {r.settlementState === 'CARRIED_FORWARD_OUT' ? ' (Carried)' : ''}
                              </span>
                            ) : (
                              <span>-</span>
                            )}
                          </td>
                          <td className="py-2 px-3 text-slate-600">
                            {r.lastPaidDate || '-'}
                            {r.payCount > 1 && (
                              <span className="ml-1 text-[10px] text-indigo-600 font-semibold">
                                ({r.payCount}x)
                              </span>
                            )}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>

              {/* Individual Payment Receipts */}
              <div className="rounded-xl border border-slate-200 overflow-hidden">
                <div className="px-3.5 py-2.5 bg-slate-50 border-b border-slate-200 flex items-center justify-between">
                  <div className="text-xs font-bold text-slate-800 uppercase tracking-wider flex items-center gap-1.5">
                    <Receipt className="w-3.5 h-3.5 text-emerald-600" />
                    Payment Receipts ({(activeSibling.transactions || []).length})
                  </div>
                </div>
                {(activeSibling.transactions || []).length === 0 ? (
                  <div className="p-4 text-center text-xs text-slate-400">
                    No fee receipts recorded for {activeSibling.name} in {session}.
                  </div>
                ) : (
                  <div className="overflow-x-auto max-h-48 overflow-y-auto">
                    <table className="w-full text-xs text-left">
                      <thead className="bg-slate-100/80 text-slate-600 border-b border-slate-200">
                        <tr>
                          <th className="py-2 px-3 font-bold">Receipt #</th>
                          <th className="py-2 px-3 font-bold">Date</th>
                          <th className="py-2 px-3 font-bold">Month</th>
                          <th className="py-2 px-3 font-bold">Method</th>
                          <th className="py-2 px-3 font-bold text-right">Amount Paid</th>
                          <th className="py-2 px-3 font-bold">Received By</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100">
                        {[...(activeSibling.transactions || [])].reverse().map((tx: any) => (
                          <tr key={tx.id || tx.invoice_id} className="hover:bg-slate-50">
                            <td className="py-1.5 px-3 font-mono font-bold text-indigo-700">
                              {tx.invoice_id}
                            </td>
                            <td className="py-1.5 px-3">{formatDateDisplay(tx.pay_date)}</td>
                            <td className="py-1.5 px-3">{tx.month_name || '-'}</td>
                            <td className="py-1.5 px-3">{tx.payment_method || 'Cash'}</td>
                            <td className="py-1.5 px-3 text-right font-mono font-bold text-emerald-700">
                              {formatMoney(tx.amount, currency)}
                            </td>
                            <td className="py-1.5 px-3 text-slate-500">{tx.received_by || 'Admin'}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>
            </>
          )}
        </div>
      </div>
    </div>
  );
};

import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { AlertTriangle, CheckCircle2, Layers, Loader2, Printer, RefreshCw, X } from 'lucide-react';
import { FeeBillDetailedRow, VoucherTemplateId } from '../types';
import { BillPrintType } from './FeeBillPrintView';
import { PrintPaperSize } from './PageSetupBar';
import { VOUCHER_TEMPLATES } from '../utils/voucherTemplates';
import { useEscapeHandler } from '../utils/shortcuts';
import { ACADEMIC_MONTHS, buildCombinedStudentVoucher } from '../utils/combinedVoucher';
import { compareAcademicClassNames, compareAcademicRows, compareSectionNames } from '../utils/academicSort';

const SUMMER_STORAGE_KEY = 'smp_bulk_print_summer_months';

function loadSavedSummerMonths(): string[] {
  try {
    const raw = localStorage.getItem(SUMMER_STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed) && parsed.length > 0) return parsed;
    }
  } catch {}
  return ['June', 'July', 'August'];
}

export interface BulkPrintLaunchPayload {
  printType: BillPrintType;
  rows: FeeBillDetailedRow[];
  monthLabel: string;
  paperSize: PrintPaperSize;
  template: VoucherTemplateId;
  preloadedHistory: Record<number, any[]>;
  autoAction?: 'preview' | 'print' | 'pdf';
  nextClassAction?: { label: string; onClick: () => void } | null;
}

interface ClassBatchPlan {
  key: string;
  className: string;
  section: string;
  label: string;
  studentCount: number;
  bills: FeeBillDetailedRow[];
  missingCount: number;
  missingDetails: string[];
  estimatedSheets: number;
  pageStart: number;
  pageEnd: number;
  prepStatus: 'pending' | 'preparing' | 'ready' | 'failed';
  error?: string;
}

interface BulkPrintDialogProps {
  currentMonth: string;
  currentSession: string;
  allMonths: string[];
  currentRows: FeeBillDetailedRow[];
  filteredRows: FeeBillDetailedRow[];
  selectedRow?: FeeBillDetailedRow | null;
  activeFiltersSummary: string;
  defaultTemplate?: VoucherTemplateId;
  defaultUnpaidOnly?: boolean;
  onLaunchPrint: (payload: BulkPrintLaunchPayload) => void;
  onClose: () => void;
}

export const BulkPrintDialog: React.FC<BulkPrintDialogProps> = ({
  currentMonth,
  currentSession,
  allMonths,
  currentRows,
  filteredRows,
  selectedRow = null,
  activeFiltersSummary,
  defaultTemplate = 'classic',
  defaultUnpaidOnly = false,
  onLaunchPrint,
  onClose,
}) => {
  const [session, setSession] = useState(currentSession);
  const [selectedMonths, setSelectedMonths] = useState<string[]>([currentMonth]);
  const [summerMonths, setSummerMonths] = useState<string[]>(loadSavedSummerMonths);
  const [editingSummer, setEditingSummer] = useState(false);
  const [multiMonthStyle, setMultiMonthStyle] = useState<'combined' | 'separate'>('combined');

  const [scope, setScope] = useState<'selected' | 'filtered' | 'classes' | 'whole_school'>(
    filteredRows.length < currentRows.length ? 'filtered' : 'whole_school'
  );
  const [selectedClassKeys, setSelectedClassKeys] = useState<string[]>([]);
  const [statusFilter, setStatusFilter] = useState<'All' | 'Unpaid' | 'Partial' | 'Paid'>(
    defaultUnpaidOnly ? 'Unpaid' : 'All'
  );

  const [copyMode, setCopyMode] = useState<BillPrintType>('bank3');
  const [paperSize, setPaperSize] = useState<PrintPaperSize>('A4 landscape');
  const [template, setTemplate] = useState<VoucherTemplateId>(defaultTemplate);
  const [outputMode, setOutputMode] = useState<'class_by_class' | 'separate_class_pdfs' | 'whole_school'>('class_by_class');

  const [loadingBills, setLoadingBills] = useState(false);
  const [loadError, setLoadError] = useState('');
  const [monthBillsMap, setMonthBillsMap] = useState<Record<string, FeeBillDetailedRow[]>>({});

  const [historyCache, setHistoryCache] = useState<Record<number, any[]>>({});
  const [prepByClass, setPrepByClass] = useState<Record<string, { status: 'pending' | 'preparing' | 'ready' | 'failed'; error?: string }>>({});
  const [activeClassIdx, setActiveClassIdx] = useState(0);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [timingMetrics, setTimingMetrics] = useState<{ loadMs?: number; firstReadyMs?: number; totalMs?: number }>({});

  const cancelRef = useRef(false);

  useEscapeHandler(() => {
    onClose();
    return true;
  });

  // Fallback pool of students derived from fetched months when currentMonth tab is empty
  const derivedPoolRows = useMemo(() => {
    if (currentRows.length > 0) return currentRows;
    const byAdm = new Map<number, FeeBillDetailedRow>();
    for (const list of Object.values(monthBillsMap)) {
      for (const b of list) {
        if (!byAdm.has(b.admission_no)) byAdm.set(b.admission_no, b);
      }
    }
    return Array.from(byAdm.values());
  }, [currentRows, monthBillsMap]);

  // Available classes from derivedPoolRows
  const availableClasses = useMemo(() => {
    const map = new Map<string, { key: string; className: string; section: string; label: string; count: number }>();
    for (const r of derivedPoolRows) {
      const cls = String(r.class_name || '').trim() || 'Unassigned';
      const sec = String(r.section || '').trim();
      const key = `${cls}__${sec}`;
      const label = sec ? `${cls} ${sec}` : cls;
      const prev = map.get(key);
      if (prev) prev.count += 1;
      else map.set(key, { key, className: cls, section: sec, label, count: 1 });
    }
    return Array.from(map.values()).sort((a, b) => {
      const c = compareAcademicClassNames(a.className, b.className);
      if (c !== 0) return c;
      return compareSectionNames(a.section, b.section);
    });
  }, [derivedPoolRows]);

  useEffect(() => {
    if (availableClasses.length > 0 && selectedClassKeys.length === 0) {
      setSelectedClassKeys([availableClasses[0].key]);
    }
  }, [availableClasses, selectedClassKeys.length]);

  const orderedMonths = useMemo(() => {
    const orderIdx = (m: string) => {
      const i = allMonths.indexOf(m);
      return i >= 0 ? i : ACADEMIC_MONTHS.indexOf(m);
    };
    return [...selectedMonths].sort((a, b) => orderIdx(a) - orderIdx(b));
  }, [selectedMonths, allMonths]);

  // Fetch existing bills once per selected month (never per student, never creating/altering bills)
  const fetchMonthBills = useCallback(async () => {
    if (orderedMonths.length === 0) {
      setMonthBillsMap({});
      return;
    }
    const t0 = performance.now();
    setLoadingBills(true);
    setLoadError('');
    cancelRef.current = false;
    try {
      const entries = await Promise.all(
        orderedMonths.map(async (m) => {
          const list = await window.api.listFeeBillsDetailed({
            month_name: m,
            session,
            include_left: false,
          });
          return [m, list] as [string, FeeBillDetailedRow[]];
        })
      );
      if (cancelRef.current) return;
      const map: Record<string, FeeBillDetailedRow[]> = {};
      for (const [m, list] of entries) map[m] = list;
      setMonthBillsMap(map);
      setTimingMetrics((prev) => ({ ...prev, loadMs: Math.round(performance.now() - t0) }));
    } catch (err: any) {
      if (!cancelRef.current) setLoadError(err?.message || 'Failed to load bills for selected months.');
    } finally {
      if (!cancelRef.current) setLoadingBills(false);
    }
  }, [orderedMonths, session]);

  useEffect(() => {
    fetchMonthBills();
    return () => {
      cancelRef.current = true;
    };
  }, [fetchMonthBills]);

  // Target students based on scope (never mutates bills)
  const targetStudents = useMemo(() => {
    let base: FeeBillDetailedRow[] = [];
    if (scope === 'selected') base = selectedRow ? [selectedRow] : [];
    else if (scope === 'filtered') base = filteredRows.length > 0 ? filteredRows : derivedPoolRows;
    else if (scope === 'classes') {
      const keySet = new Set(selectedClassKeys);
      base = derivedPoolRows.filter((r) => keySet.has(`${String(r.class_name || '').trim() || 'Unassigned'}__${String(r.section || '').trim()}`));
    } else {
      base = derivedPoolRows;
    }
    return [...base].sort(compareAcademicRows);
  }, [scope, selectedRow, filteredRows, derivedPoolRows, selectedClassKeys]);

  const useCombinedVoucher = orderedMonths.length > 1 && multiMonthStyle === 'combined' && copyMode !== 'empty_bill';

  // Build ordered class batches & strict sort: class -> section -> student -> academic month
  const classPlans = useMemo<ClassBatchPlan[]>(() => {
    const billLookupByMonth = new Map<string, Map<number, FeeBillDetailedRow>>();
    for (const m of orderedMonths) {
      billLookupByMonth.set(m, new Map((monthBillsMap[m] || []).map((b) => [b.admission_no, b])));
    }

    const byClass = new Map<string, { className: string; section: string; label: string; students: FeeBillDetailedRow[] }>();
    for (const st of targetStudents) {
      const cls = String(st.class_name || '').trim() || 'Unassigned';
      const sec = String(st.section || '').trim();
      const key = `${cls}__${sec}`;
      const label = sec ? `${cls} ${sec}` : cls;
      if (!byClass.has(key)) byClass.set(key, { className: cls, section: sec, label, students: [] });
      byClass.get(key)!.students.push(st);
    }

    const plans: ClassBatchPlan[] = [];
    let pageCursor = 1;

    const sortedEntries = Array.from(byClass.entries()).sort((a, b) => {
      const c = compareAcademicClassNames(a[1].className, b[1].className);
      if (c !== 0) return c;
      return compareSectionNames(a[1].section, b[1].section);
    });

    for (const [key, grp] of sortedEntries) {
      const bills: FeeBillDetailedRow[] = [];
      let missingCount = 0;
      const missingMonthCounts = new Map<string, number>();

      for (const st of grp.students) {
        const stuMonthBills: FeeBillDetailedRow[] = [];
        for (const m of orderedMonths) {
          const existing = billLookupByMonth.get(m)?.get(st.admission_no);
          if (!existing || !existing.bill_id) {
            missingCount++;
            missingMonthCounts.set(m, (missingMonthCounts.get(m) || 0) + 1);
            continue;
          }
          stuMonthBills.push({ ...existing, month_name: existing.month_name || m });
        }

        if (stuMonthBills.length === 0) continue;

        if (useCombinedVoucher) {
          const combined = buildCombinedStudentVoucher(stuMonthBills, { expectedMonths: orderedMonths });
          if (statusFilter !== 'All') {
            const pStat = String(combined.payment_status || 'Unpaid').toLowerCase();
            if (statusFilter === 'Unpaid' && pStat !== 'unpaid') continue;
            if (statusFilter === 'Partial' && pStat !== 'partial') continue;
            if (statusFilter === 'Paid' && pStat !== 'paid') continue;
          }
          bills.push(combined);
        } else {
          for (const existing of stuMonthBills) {
            if (statusFilter !== 'All') {
              const pStat = String(existing.payment_status || 'Unpaid').toLowerCase();
              if (statusFilter === 'Unpaid' && pStat !== 'unpaid') continue;
              if (statusFilter === 'Partial' && pStat !== 'partial') continue;
              if (statusFilter === 'Paid' && pStat !== 'paid') continue;
            }
            bills.push(existing);
          }
        }
      }

      const estimatedSheets = bills.length;
      const pageStart = estimatedSheets > 0 ? pageCursor : 0;
      const pageEnd = estimatedSheets > 0 ? pageCursor + estimatedSheets - 1 : 0;
      if (estimatedSheets > 0) pageCursor += estimatedSheets;

      const missingDetails = Array.from(missingMonthCounts.entries()).map(([m, c]) => `${m}: ${c}`);
      const pState = prepByClass[key];

      plans.push({
        key,
        className: grp.className,
        section: grp.section,
        label: grp.label,
        studentCount: grp.students.length,
        bills,
        missingCount,
        missingDetails,
        estimatedSheets,
        pageStart,
        pageEnd,
        prepStatus: pState?.status || 'pending',
        error: pState?.error,
      });
    }

    return plans;
  }, [targetStudents, orderedMonths, monthBillsMap, statusFilter, prepByClass, useCombinedVoucher]);

  // Pre-warm payment history class-by-class in batched IPC calls so ready classes can print immediately
  const prepareClasses = useCallback(async (onlyFailed = false) => {
    const t0 = performance.now();
    cancelRef.current = false;
    let firstRecorded = false;
    for (const plan of classPlans) {
      if (cancelRef.current) return;
      if (onlyFailed && prepByClass[plan.key]?.status !== 'failed') continue;
      if (plan.bills.length === 0) {
        setPrepByClass((prev) => ({ ...prev, [plan.key]: { status: 'ready' } }));
        continue;
      }
      setPrepByClass((prev) => ({ ...prev, [plan.key]: { status: 'preparing' } }));
      try {
        const adms = Array.from(new Set(plan.bills.map((b) => b.admission_no))).filter((a) => !historyCache[a]);
        if (adms.length > 0 && typeof window.api.getFeePaymentHistoryBatch === 'function') {
          const batch = await window.api.getFeePaymentHistoryBatch({ admission_nos: adms, session });
          if (cancelRef.current) return;
          setHistoryCache((prev) => ({ ...prev, ...batch }));
        }
        setPrepByClass((prev) => ({ ...prev, [plan.key]: { status: 'ready' } }));
        if (!firstRecorded) {
          firstRecorded = true;
          setTimingMetrics((prev) => ({ ...prev, firstReadyMs: Math.round(performance.now() - t0) }));
        }
        await new Promise((r) => window.setTimeout(r, 0));
      } catch (err: any) {
        setPrepByClass((prev) => ({
          ...prev,
          [plan.key]: { status: 'failed', error: err?.message || 'Batch prep failed' },
        }));
      }
    }
    if (!cancelRef.current) {
      setTimingMetrics((prev) => ({ ...prev, totalMs: Math.round(performance.now() - t0) }));
    }
  }, [classPlans, historyCache, prepByClass, session]);

  useEffect(() => {
    if (!loadingBills && classPlans.length > 0) {
      setPrepByClass({});
      prepareClasses(false);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [monthBillsMap, scope, selectedClassKeys.join(','), statusFilter]);

  const totals = useMemo(() => {
    let students = 0;
    let bills = 0;
    let missing = 0;
    let sheets = 0;
    let readyCount = 0;
    let failedCount = 0;
    for (const p of classPlans) {
      students += p.studentCount;
      bills += p.bills.length;
      missing += p.missingCount;
      sheets += p.estimatedSheets;
      if (p.prepStatus === 'ready') readyCount++;
      if (p.prepStatus === 'failed') failedCount++;
    }
    return { students, bills, missing, sheets, readyCount, failedCount };
  }, [classPlans]);

  const toggleMonth = (m: string) => {
    setSelectedMonths((prev) => {
      if (prev.includes(m)) return prev.length > 1 ? prev.filter((x) => x !== m) : prev;
      return [...prev, m];
    });
  };

  const toggleSummerEditMonth = (m: string) => {
    setSummerMonths((prev) => {
      const next = prev.includes(m)
        ? (prev.length > 1 ? prev.filter((x) => x !== m) : prev)
        : [...prev, m];
      try {
        localStorage.setItem(SUMMER_STORAGE_KEY, JSON.stringify(next));
      } catch {}
      return next;
    });
  };

  // Build pure recursive launch function that never mutates unmounted dialog state
  const dispatchPlanLaunch = (plansSnap: ClassBatchPlan[], planIdx: number, autoAction: 'preview' | 'print' | 'pdf') => {
    const plan = plansSnap[planIdx];
    if (!plan || plan.bills.length === 0) return;
    const nextPlan = plansSnap.find((p, i) => i > planIdx && p.bills.length > 0);
    const nextIdx = nextPlan ? plansSnap.indexOf(nextPlan) : -1;
    onLaunchPrint({
      printType: copyMode,
      rows: plan.bills,
      monthLabel: orderedMonths.join(' + '),
      paperSize,
      template,
      preloadedHistory: historyCache,
      autoAction,
      nextClassAction:
        nextIdx >= 0
          ? {
              label: `Next Class: ${plansSnap[nextIdx].label} →`,
              onClick: () => dispatchPlanLaunch(plansSnap, nextIdx, autoAction),
            }
          : null,
    });
  };

  const launchForPlan = (planIdx: number, autoAction: 'preview' | 'print' | 'pdf') => {
    if (isSubmitting) return;
    if (copyMode === 'empty_bill') {
      const stub: FeeBillDetailedRow = selectedRow || derivedPoolRows[0] || {
        bill_id: null, admission_no: 0, name: '', father_name: '', class_name: '', section: '', level: '',
        mobile: '', whatsapp_no: '', b_form_nic: '', family_no: '', student_status: 'Active',
        session, month_name: orderedMonths[0] || currentMonth,
        tuition_fee: 0, discount: 0, other_charges: 0, admission_fee: 0,
        annual_exam_charges: 0, annual_science_charges: 0, arrears: 0, late_fee_fine: 0,
        payable_before: 0, payable_after: 0, paid_amount: 0, balance: 0,
        issued_date: '', due_date: '', expiry_date: '', bill_no: '', fee_status: 'Full', payment_status: 'Unpaid',
      };
      onLaunchPrint({
        printType: 'empty_bill',
        rows: [stub],
        monthLabel: orderedMonths.join(' + ') || currentMonth,
        paperSize,
        template,
        preloadedHistory: {},
        autoAction,
        nextClassAction: null,
      });
      return;
    }
    const plan = classPlans[planIdx];
    if (!plan || plan.bills.length === 0) return;
    setIsSubmitting(true);
    try {
      dispatchPlanLaunch([...classPlans], planIdx, autoAction);
    } finally {
      setIsSubmitting(false);
    }
  };

  const launchWholeSchool = (autoAction: 'preview' | 'print' | 'pdf') => {
    if (isSubmitting) return;
    if (copyMode === 'empty_bill') {
      launchForPlan(0, autoAction);
      return;
    }
    const allBills = classPlans.flatMap((p) => p.bills);
    if (allBills.length === 0) return;
    setIsSubmitting(true);
    try {
      onLaunchPrint({
        printType: copyMode,
        rows: allBills,
        monthLabel: orderedMonths.join(' + '),
        paperSize,
        template,
        preloadedHistory: historyCache,
        autoAction,
        nextClassAction: null,
      });
    } finally {
      setIsSubmitting(false);
    }
  };

  const activePlan = classPlans[Math.min(activeClassIdx, Math.max(0, classPlans.length - 1))];

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="bulk-print-title"
      className="fixed inset-0 z-50 bg-slate-900/60 flex items-center justify-center p-3"
    >
      <div className="bg-white rounded-2xl border border-slate-300 shadow-2xl w-full max-w-5xl max-h-[92vh] flex flex-col overflow-hidden text-xs">
        {/* Header */}
        <div className="flex items-center justify-between px-4 py-3 bg-indigo-900 text-white shrink-0">
          <div className="flex items-center gap-2 font-extrabold text-sm">
            <Layers className="w-4 h-4 text-indigo-200" />
            <span id="bulk-print-title">Bulk Print Fee Vouchers</span>
            <span className="text-[11px] font-normal text-indigo-200">
              (Ordered by Class &rarr; Section &rarr; Student &rarr; Month &bull; Read-Only)
            </span>
          </div>
          <button
            type="button"
            onClick={() => {
              cancelRef.current = true;
              onClose();
            }}
            aria-label="Close Bulk Print dialog"
            className="p-1 rounded-lg hover:bg-white/15"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Body */}
        <div className="p-4 overflow-y-auto space-y-3 flex-1">
          {/* Active Scope Banner */}
          <div className="bg-indigo-50 border border-indigo-200 rounded-xl px-3 py-2 flex flex-wrap items-center justify-between gap-2">
            <div className="text-[11px] text-indigo-950">
              <strong>Active Scope:</strong>{' '}
              {scope === 'filtered'
                ? `Current Filtered Results (${activeFiltersSummary || `${filteredRows.length} students`})`
                : scope === 'classes'
                ? `${selectedClassKeys.length} Selected Class(es)`
                : `Whole School (${currentRows.length} active students)`}
              {' • '}
              <strong>Months:</strong> {orderedMonths.join(', ')} ({session})
              {' • '}
              <strong>Status:</strong> {statusFilter}
            </div>
            {timingMetrics.loadMs !== undefined && (
              <div className="text-[10px] font-mono text-indigo-700">
                Load: {timingMetrics.loadMs}ms
                {timingMetrics.firstReadyMs !== undefined ? ` • First Class: ${timingMetrics.firstReadyMs}ms` : ''}
                {timingMetrics.totalMs !== undefined ? ` • Total Prep: ${timingMetrics.totalMs}ms` : ''}
              </div>
            )}
          </div>

          {/* Row 1: Academic Year + Scope + Status */}
          <div className="grid grid-cols-1 md:grid-cols-4 gap-3 bg-slate-50 border border-slate-200 rounded-xl p-3">
            <div>
              <label className="block font-bold text-slate-700 mb-1">Academic Year</label>
              <select
                value={session}
                onChange={(e) => setSession(e.target.value)}
                className="w-full px-2.5 py-1.5 border border-slate-300 rounded-lg bg-white font-semibold"
              >
                <option value="2025-2026">2025-2026</option>
                <option value="2026-2027">2026-2027</option>
                <option value="2027-2028">2027-2028</option>
              </select>
            </div>
            <div className="md:col-span-2">
              <label className="block font-bold text-slate-700 mb-1">Student Scope</label>
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-1.5">
                <button
                  type="button"
                  disabled={!selectedRow}
                  onClick={() => setScope('selected')}
                  className={`py-1.5 px-2 rounded-lg border font-bold disabled:opacity-40 ${
                    scope === 'selected' ? 'bg-indigo-600 text-white border-indigo-700' : 'bg-white text-slate-700 border-slate-300'
                  }`}
                  title={selectedRow ? `${selectedRow.name} (#${selectedRow.admission_no})` : 'Select a student first'}
                >
                  Selected (1)
                </button>
                <button
                  type="button"
                  onClick={() => setScope('filtered')}
                  className={`py-1.5 px-2 rounded-lg border font-bold ${
                    scope === 'filtered' ? 'bg-indigo-600 text-white border-indigo-700' : 'bg-white text-slate-700 border-slate-300'
                  }`}
                >
                  Filtered ({filteredRows.length})
                </button>
                <button
                  type="button"
                  onClick={() => setScope('classes')}
                  className={`py-1.5 px-2 rounded-lg border font-bold ${
                    scope === 'classes' ? 'bg-indigo-600 text-white border-indigo-700' : 'bg-white text-slate-700 border-slate-300'
                  }`}
                >
                  Select Classes
                </button>
                <button
                  type="button"
                  onClick={() => setScope('whole_school')}
                  className={`py-1.5 px-2 rounded-lg border font-bold ${
                    scope === 'whole_school' ? 'bg-indigo-600 text-white border-indigo-700' : 'bg-white text-slate-700 border-slate-300'
                  }`}
                >
                  Whole School ({derivedPoolRows.length})
                </button>
              </div>
            </div>
            <div>
              <label className="block font-bold text-slate-700 mb-1">Fee Status Filter</label>
              <select
                value={statusFilter}
                onChange={(e) => setStatusFilter(e.target.value as any)}
                className="w-full px-2.5 py-1.5 border border-slate-300 rounded-lg bg-white font-semibold"
              >
                <option value="All">All Statuses</option>
                <option value="Unpaid">Unpaid Only</option>
                <option value="Partial">Partial Only</option>
                <option value="Paid">Paid Only</option>
              </select>
            </div>
          </div>

          {/* Class Multi-Select when scope === 'classes' */}
          {scope === 'classes' && (
            <div className="border border-slate-200 rounded-xl p-2.5 bg-white space-y-1.5">
              <div className="flex items-center justify-between">
                <span className="font-bold text-slate-700">Select Classes / Sections:</span>
                <div className="flex gap-2">
                  <button
                    type="button"
                    onClick={() => setSelectedClassKeys(availableClasses.map((c) => c.key))}
                    className="text-indigo-700 font-bold hover:underline"
                  >
                    Select All
                  </button>
                  <button
                    type="button"
                    onClick={() => setSelectedClassKeys([])}
                    className="text-slate-600 font-bold hover:underline"
                  >
                    Clear
                  </button>
                </div>
              </div>
              <div className="flex flex-wrap gap-1.5">
                {availableClasses.map((c) => {
                  const checked = selectedClassKeys.includes(c.key);
                  return (
                    <button
                      key={c.key}
                      type="button"
                      onClick={() =>
                        setSelectedClassKeys((prev) =>
                          prev.includes(c.key) ? prev.filter((x) => x !== c.key) : [...prev, c.key]
                        )
                      }
                      className={`px-2.5 py-1 rounded-lg border text-[11px] font-bold ${
                        checked ? 'bg-indigo-600 text-white border-indigo-700' : 'bg-slate-50 text-slate-700 border-slate-300'
                      }`}
                    >
                      {c.label} ({c.count})
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          {/* Month Multi-Select + Summer Holidays Shortcut */}
          <div className="border border-slate-200 rounded-xl p-3 bg-white space-y-2">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="font-bold text-slate-800">
                Select Month(s){' '}
                <span className="font-normal text-slate-500">
                  {useCombinedVoucher
                    ? '(prints ONE combined voucher per student — arrears added once, 1 late fee)'
                    : '(prints separate existing bills per month)'}
                </span>
              </span>
              <div className="flex flex-wrap items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => setSelectedMonths([currentMonth])}
                  className="px-2.5 py-1 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-800 font-bold"
                >
                  Current ({currentMonth})
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setSelectedMonths(summerMonths);
                    setMultiMonthStyle('combined');
                  }}
                  className="px-2.5 py-1 rounded-lg bg-amber-100 hover:bg-amber-200 border border-amber-300 text-amber-900 font-bold"
                >
                  Summer Holidays ({summerMonths.map((m) => m.slice(0, 3)).join('+')})
                </button>
                <button
                  type="button"
                  onClick={() => setEditingSummer((v) => !v)}
                  className="px-2 py-1 rounded-lg border border-slate-300 text-slate-600 hover:bg-slate-50 font-semibold"
                >
                  {editingSummer ? 'Done Editing Summer' : 'Edit Summer'}
                </button>
              </div>
            </div>
            {orderedMonths.length > 1 && (
              <div className="flex flex-wrap items-center justify-between gap-2 bg-amber-50/70 border border-amber-200 rounded-lg px-2.5 py-1.5">
                <span className="font-bold text-amber-950">Multi-Month Voucher Style:</span>
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => setMultiMonthStyle('combined')}
                    className={`px-2.5 py-1 rounded-lg border font-bold text-[11px] ${
                      multiMonthStyle === 'combined'
                        ? 'bg-amber-600 text-white border-amber-700'
                        : 'bg-white text-slate-700 border-slate-300 hover:bg-amber-50'
                    }`}
                  >
                    Combined Voucher + Monthly Arrears Breakdown (1 Sheet / Student)
                  </button>
                  <button
                    type="button"
                    onClick={() => setMultiMonthStyle('separate')}
                    className={`px-2.5 py-1 rounded-lg border font-bold text-[11px] ${
                      multiMonthStyle === 'separate'
                        ? 'bg-indigo-600 text-white border-indigo-700'
                        : 'bg-white text-slate-700 border-slate-300 hover:bg-indigo-50'
                    }`}
                  >
                    Separate Monthly Vouchers ({orderedMonths.length} Sheets / Student)
                  </button>
                </div>
              </div>
            )}
            <div className="grid grid-cols-4 sm:grid-cols-6 md:grid-cols-12 gap-1.5">
              {allMonths.map((m) => {
                const active = selectedMonths.includes(m);
                const isSum = summerMonths.includes(m);
                return (
                  <button
                    key={m}
                    type="button"
                    onClick={() => (editingSummer ? toggleSummerEditMonth(m) : toggleMonth(m))}
                    className={`py-1.5 px-1 rounded-lg border font-bold text-[11px] transition ${
                      editingSummer
                        ? isSum
                          ? 'bg-amber-500 text-white border-amber-600'
                          : 'bg-slate-50 text-slate-600 border-slate-300'
                        : active
                        ? 'bg-emerald-600 text-white border-emerald-700'
                        : 'bg-slate-50 hover:bg-slate-100 text-slate-700 border-slate-300'
                    }`}
                  >
                    {m.slice(0, 3)}
                  </button>
                );
              })}
            </div>
          </div>

          {/* Copy Count, Paper Size, Template & Output Mode */}
          <div className="grid grid-cols-1 md:grid-cols-4 gap-3 bg-slate-50 border border-slate-200 rounded-xl p-3">
            <div>
              <label className="block font-bold text-slate-700 mb-1">Copies / Voucher Type</label>
              <select
                value={copyMode}
                onChange={(e) => {
                  const v = e.target.value as BillPrintType;
                  setCopyMode(v);
                  if (v === 'single' || v === 'a4_single') setPaperSize('A4 portrait');
                  else setPaperSize('A4 landscape');
                }}
                className="w-full px-2.5 py-1.5 border border-slate-300 rounded-lg bg-white font-semibold"
              >
                <option value="bank3">3 Copies (Bank Challan)</option>
                <option value="bank4">4 Copies (Bank Challan)</option>
                <option value="two">2 Copies (School &amp; Student)</option>
                <option value="single">1 Copy (Single)</option>
                <option value="empty_bill">Empty Bill</option>
              </select>
            </div>
            <div>
              <label className="block font-bold text-slate-700 mb-1">Paper Size</label>
              <select
                value={paperSize}
                onChange={(e) => setPaperSize(e.target.value as PrintPaperSize)}
                className="w-full px-2.5 py-1.5 border border-slate-300 rounded-lg bg-white font-semibold"
              >
                <option value="A4 landscape">A4 landscape</option>
                <option value="A4 portrait">A4 portrait</option>
                <option value="legal landscape">Legal landscape</option>
                <option value="legal portrait">Legal portrait</option>
              </select>
            </div>
            <div>
              <label className="block font-bold text-slate-700 mb-1">Voucher Template</label>
              <select
                value={template}
                onChange={(e) => setTemplate(e.target.value as VoucherTemplateId)}
                className="w-full px-2.5 py-1.5 border border-slate-300 rounded-lg bg-white font-semibold"
              >
                {VOUCHER_TEMPLATES.map((t) => (
                  <option key={t.id} value={t.id}>
                    {t.name.replace(' (Current)', '')}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block font-bold text-slate-700 mb-1">Print Workflow</label>
              <select
                value={outputMode}
                onChange={(e) => setOutputMode(e.target.value as any)}
                className="w-full px-2.5 py-1.5 border border-slate-300 rounded-lg bg-white font-semibold"
              >
                <option value="class_by_class">Class-by-Class (with Next Class)</option>
                <option value="separate_class_pdfs">Separate Class PDFs (1 PDF / Class)</option>
                <option value="whole_school">Single Ordered PDF / Print (Page Ranges)</option>
              </select>
            </div>
          </div>

          {/* Summary & Progress */}
          <div className="flex flex-wrap items-center justify-between gap-2 bg-white border border-slate-200 rounded-xl px-3 py-2">
            <div className="flex flex-wrap items-center gap-3 font-semibold">
              <span>Students: <strong>{totals.students}</strong></span>
              <span>Existing Bills: <strong className="text-emerald-700">{totals.bills}</strong></span>
              {totals.missing > 0 && (
                <span className="inline-flex items-center gap-1 text-amber-800 bg-amber-50 border border-amber-300 px-2 py-0.5 rounded-full">
                  <AlertTriangle className="w-3.5 h-3.5" />
                  Missing Bills: <strong>{totals.missing}</strong> (flagged, not created)
                </span>
              )}
              <span>Estimated Sheets: <strong className="text-indigo-700">{totals.sheets}</strong></span>
              <span>Prepared: <strong>{totals.readyCount}/{classPlans.length}</strong> classes</span>
            </div>
            <div className="flex items-center gap-2">
              {totals.failedCount > 0 && (
                <button
                  type="button"
                  onClick={() => prepareClasses(true)}
                  className="px-2.5 py-1 rounded-lg bg-rose-600 text-white font-bold flex items-center gap-1"
                >
                  <RefreshCw className="w-3 h-3" /> Retry Failed ({totals.failedCount})
                </button>
              )}
              <button
                type="button"
                onClick={() => {
                  cancelRef.current = true;
                  setLoadingBills(false);
                }}
                className="px-2.5 py-1 rounded-lg border border-slate-300 text-slate-700 hover:bg-slate-50 font-bold"
              >
                Cancel Prep
              </button>
            </div>
          </div>

          {loadError && (
            <div className="p-2.5 rounded-xl bg-rose-50 border border-rose-300 text-rose-800 font-semibold">
              {loadError}
            </div>
          )}

          {/* Per-Class Table */}
          <div className="border border-slate-300 rounded-xl overflow-hidden">
            <table className="w-full border-collapse text-[11px]">
              <thead className="bg-slate-100 border-b border-slate-300 font-bold text-slate-800">
                <tr>
                  <th className="px-2.5 py-1.5 text-left border-r border-slate-200">Class / Section</th>
                  <th className="px-2.5 py-1.5 text-right border-r border-slate-200">Students</th>
                  <th className="px-2.5 py-1.5 text-right border-r border-slate-200">Bills</th>
                  <th className="px-2.5 py-1.5 text-left border-r border-slate-200">Missing Months</th>
                  <th className="px-2.5 py-1.5 text-right border-r border-slate-200">Sheets</th>
                  <th className="px-2.5 py-1.5 text-center border-r border-slate-200">Page Range</th>
                  <th className="px-2.5 py-1.5 text-center border-r border-slate-200">Status</th>
                  <th className="px-2.5 py-1.5 text-center">Actions</th>
                </tr>
              </thead>
              <tbody>
                {loadingBills ? (
                  <tr>
                    <td colSpan={8} className="px-3 py-6 text-center text-slate-500">
                      <Loader2 className="w-4 h-4 animate-spin inline mr-1.5" /> Loading existing bills across {orderedMonths.length} month(s)...
                    </td>
                  </tr>
                ) : classPlans.length === 0 ? (
                  <tr>
                    <td colSpan={8} className="px-3 py-6 text-center text-slate-500">
                      No students match the selected scope.
                    </td>
                  </tr>
                ) : (
                  classPlans.map((p, idx) => (
                    <tr
                      key={p.key}
                      onClick={() => setActiveClassIdx(idx)}
                      className={`border-b border-slate-200 last:border-b-0 cursor-pointer ${
                        idx === activeClassIdx ? 'bg-indigo-50/80' : 'hover:bg-slate-50'
                      }`}
                    >
                      <td className="px-2.5 py-1.5 font-bold border-r border-slate-200">{p.label}</td>
                      <td className="px-2.5 py-1.5 text-right font-mono border-r border-slate-200">{p.studentCount}</td>
                      <td className="px-2.5 py-1.5 text-right font-mono font-bold text-emerald-700 border-r border-slate-200">{p.bills.length}</td>
                      <td className="px-2.5 py-1.5 border-r border-slate-200 text-amber-800">
                        {p.missingCount > 0 ? p.missingDetails.join(', ') : <span className="text-slate-400">None</span>}
                      </td>
                      <td className="px-2.5 py-1.5 text-right font-mono border-r border-slate-200">{p.estimatedSheets}</td>
                      <td className="px-2.5 py-1.5 text-center font-mono border-r border-slate-200">
                        {p.estimatedSheets > 0 ? `${p.pageStart}–${p.pageEnd}` : '—'}
                      </td>
                      <td className="px-2.5 py-1.5 text-center border-r border-slate-200">
                        {p.prepStatus === 'ready' ? (
                          <span className="inline-flex items-center gap-1 text-emerald-700 font-bold">
                            <CheckCircle2 className="w-3.5 h-3.5" /> Ready
                          </span>
                        ) : p.prepStatus === 'preparing' ? (
                          <span className="inline-flex items-center gap-1 text-indigo-700 font-bold">
                            <Loader2 className="w-3 h-3 animate-spin" /> Prep...
                          </span>
                        ) : p.prepStatus === 'failed' ? (
                          <span className="text-rose-700 font-bold" title={p.error}>Failed</span>
                        ) : (
                          <span className="text-slate-400">Pending</span>
                        )}
                      </td>
                      <td className="px-2 py-1 text-center">
                        <button
                          type="button"
                          disabled={p.bills.length === 0 || isSubmitting}
                          onClick={(e) => {
                            e.stopPropagation();
                            setActiveClassIdx(idx);
                            launchForPlan(idx, 'preview');
                          }}
                          className="px-2 py-0.5 rounded bg-indigo-600 hover:bg-indigo-700 disabled:opacity-40 text-white font-bold"
                        >
                          Preview
                        </button>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>

        {/* Footer Actions */}
        <div className="px-4 py-3 bg-slate-100 border-t border-slate-300 flex flex-wrap items-center justify-between gap-2 shrink-0">
          <div className="text-[11px] text-slate-600 font-semibold">
            {outputMode === 'class_by_class' && activePlan
              ? `Selected Class: ${activePlan.label} (${activePlan.bills.length} bills)`
              : outputMode === 'separate_class_pdfs'
              ? `Separate Class PDFs: ${classPlans.filter((p) => p.bills.length > 0).length} class file(s) in academic order (${totals.sheets} sheets)`
              : `Single Ordered PDF / Print: ${totals.bills} bills (${totals.sheets} sheets across ${classPlans.filter((p) => p.bills.length > 0).length} classes)`}
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              disabled={isSubmitting || (copyMode !== 'empty_bill' && (outputMode === 'class_by_class' ? !activePlan || activePlan.bills.length === 0 : totals.bills === 0))}
              onClick={() =>
                outputMode === 'class_by_class' || outputMode === 'separate_class_pdfs'
                  ? launchForPlan(outputMode === 'separate_class_pdfs' ? Math.max(0, classPlans.findIndex((p) => p.bills.length > 0)) : activeClassIdx, 'preview')
                  : launchWholeSchool('preview')
              }
              className="px-3.5 py-2 rounded-xl bg-white hover:bg-slate-50 border border-slate-300 text-slate-800 font-bold flex items-center gap-1.5 disabled:opacity-40"
            >
              Preview
            </button>
            <button
              type="button"
              disabled={isSubmitting || (copyMode !== 'empty_bill' && (outputMode === 'class_by_class' ? !activePlan || activePlan.bills.length === 0 : totals.bills === 0))}
              onClick={() =>
                outputMode === 'class_by_class'
                  ? launchForPlan(activeClassIdx, 'pdf')
                  : outputMode === 'separate_class_pdfs'
                  ? launchForPlan(Math.max(0, classPlans.findIndex((p) => p.bills.length > 0)), 'pdf')
                  : launchWholeSchool('pdf')
              }
              className="px-3.5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-bold flex items-center gap-1.5 disabled:opacity-40"
            >
              {outputMode === 'separate_class_pdfs' ? 'Save Separate Class PDFs' : 'Save PDF'}
            </button>
            <button
              type="button"
              disabled={isSubmitting || (copyMode !== 'empty_bill' && (outputMode === 'class_by_class' ? !activePlan || activePlan.bills.length === 0 : totals.bills === 0))}
              onClick={() =>
                outputMode === 'class_by_class' || outputMode === 'separate_class_pdfs'
                  ? launchForPlan(outputMode === 'separate_class_pdfs' ? Math.max(0, classPlans.findIndex((p) => p.bills.length > 0)) : activeClassIdx, 'print')
                  : launchWholeSchool('print')
              }
              className="px-4 py-2 rounded-xl bg-blue-600 hover:bg-blue-700 text-white font-extrabold flex items-center gap-1.5 disabled:opacity-40"
            >
              <Printer className="w-4 h-4" /> Print
            </button>
            <button
              type="button"
              onClick={() => {
                cancelRef.current = true;
                onClose();
              }}
              className="px-3.5 py-2 rounded-xl bg-slate-200 hover:bg-slate-300 text-slate-800 font-bold"
            >
              Close
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};

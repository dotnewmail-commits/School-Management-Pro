import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowLeft,
  CheckCircle2,
  Copy,
  FileSpreadsheet,
  History,
  Lock,
  PieChart,
  Printer,
  Save,
  Search,
  Sparkles,
  Unlock,
  X,
} from 'lucide-react';
import {
  CHART_OF_ACCOUNTS,
  JournalEntryLine,
  LedgerAccountDef,
  buildDoubleEntryLedger,
} from '../utils/accountingEngine';
import { PageSetupBar, PrintPaperSize } from '../components/PageSetupBar';
import { OfficialSignature, useSchoolBranding } from '../components/OfficialSignature';
import { showToast } from '../utils/toast';

export type BudgetingMode = 'budget-input' | 'budget-vs-actual';

interface Props {
  initialMode: BudgetingMode;
  onBack: () => void;
  onOpenLedger?: () => void;
}

const BUDGET_STORE_KEY = 'budgeting_db';
const FISCAL_MONTHS = ['Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec', 'Jan', 'Feb', 'Mar'] as const;
const MONTH_INDEX_MAP: Record<string, number> = {
  Apr: 4, May: 5, Jun: 6, Jul: 7, Aug: 8, Sep: 9,
  Oct: 10, Nov: 11, Dec: 12, Jan: 1, Feb: 2, Mar: 3,
};
const DEPARTMENTS = ['All School', 'Admin', 'Academics', 'Science Lab', 'Sports', 'IT', 'Maintenance'];

type BudgetStatus = 'Draft' | 'Approved' | 'Locked';

interface BudgetPlan {
  id: string; // `${session}__${campus}__${department}`
  session: string;
  campus: string;
  department: string;
  status: BudgetStatus;
  // accountCode -> 12 monthly integer targets (Apr..Mar)
  allocations: Record<string, number[]>;
  updatedBy: string;
  updatedAt: string;
}

interface BudgetRevisionLog {
  id: string;
  planId: string;
  at: string;
  user: string;
  reason: string;
  summary: string;
}

interface BudgetStore {
  plans: Record<string, BudgetPlan>;
  revisions: BudgetRevisionLog[];
}

function emptyMonths(): number[] {
  return [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0];
}

function splitEqually(annualInt: number): number[] {
  const total = Math.round(Number(annualInt) || 0);
  const base = Math.floor(total / 12);
  const rem = total - base * 12;
  const arr = Array(12).fill(base);
  if (rem !== 0) arr[11] += rem; // zero rounding loss
  return arr;
}

function sumMonths(arr?: number[]): number {
  if (!Array.isArray(arr)) return 0;
  return arr.reduce((s, n) => s + Math.round(Number(n) || 0), 0);
}

export const BudgetingSuite: React.FC<Props> = ({ initialMode, onBack, onOpenLedger }) => {
  const branding = useSchoolBranding();
  const currentUser = branding?.admin_name || 'Admin';
  const defaultSession = branding?.session || '2026-2027';

  const [mode, setMode] = useState<BudgetingMode>(initialMode);
  useEffect(() => setMode(initialMode), [initialMode]);

  const [store, setStore] = useState<BudgetStore>({ plans: {}, revisions: [] });
  const [ledgerEntries, setLedgerEntries] = useState<JournalEntryLine[]>([]);
  const [accounts] = useState<LedgerAccountDef[]>(() =>
    CHART_OF_ACCOUNTS.filter((a) => a.group === 'Income' || a.group === 'Expenses')
  );

  // Scope filters
  const [session, setSession] = useState(defaultSession);
  const [campus, setCampus] = useState('Main Campus');
  const [department, setDepartment] = useState('All School');
  const [inputLayout, setInputLayout] = useState<'annual' | 'monthly'>('annual');

  // VS Actual filters
  const [periodView, setPeriodView] = useState<'full' | 'month' | 'quarter' | 'ytd' | 'custom'>('full');
  const [selectedMonth, setSelectedMonth] = useState<string>('Dec');
  const [selectedQuarter, setSelectedQuarter] = useState<'Q1' | 'Q2' | 'Q3' | 'Q4'>('Q3');
  const [customFrom, setCustomFrom] = useState('');
  const [customTo, setCustomTo] = useState(new Date().toISOString().slice(0, 10));
  const [typeFilter, setTypeFilter] = useState<'all' | 'Income' | 'Expenses'>('all');
  const [hideZeroActivity, setHideZeroActivity] = useState(false);
  const [search, setSearch] = useState('');

  // Modals & Print
  const [cloneModalOpen, setCloneModalOpen] = useState(false);
  const [cloneSource, setCloneSource] = useState<'actuals' | string>('actuals');
  const [clonePct, setClonePct] = useState('10');
  const [revisionModalOpen, setRevisionModalOpen] = useState(false);
  const [revisionReason, setRevisionReason] = useState('');
  const [showRevisionsDrawer, setShowRevisionsDrawer] = useState(false);
  const [drillAccount, setDrillAccount] = useState<LedgerAccountDef | null>(null);
  const [printOpen, setPrintOpen] = useState(false);
  const [paperSize, setPaperSize] = useState<PrintPaperSize>('A4 portrait');

  useEffect(() => {
    Promise.all([
      window.api.getModuleStore?.(BUDGET_STORE_KEY).catch(() => null),
      buildDoubleEntryLedger().catch(() => ({ accounts: CHART_OF_ACCOUNTS, entries: [] })),
    ]).then(([raw, led]) => {
      if (raw && raw.plans) {
        setStore({ plans: raw.plans || {}, revisions: Array.isArray(raw.revisions) ? raw.revisions : [] });
      }
      setLedgerEntries(led.entries || []);
    });
  }, []);

  const planId = `${session}__${campus}__${department}`;
  const currentPlan: BudgetPlan = store.plans[planId] || {
    id: planId,
    session,
    campus,
    department,
    status: 'Draft',
    allocations: {},
    updatedBy: currentUser,
    updatedAt: new Date().toISOString(),
  };

  const persistStore = async (next: BudgetStore) => {
    setStore(next);
    await window.api.setModuleStore?.({ key: BUDGET_STORE_KEY, data: next });
  };

  const updateAccountMonths = (code: string, months: number[]) => {
    if (currentPlan.status === 'Locked') return;
    const nextPlan: BudgetPlan = {
      ...currentPlan,
      allocations: { ...currentPlan.allocations, [code]: months.map((n) => Math.max(0, Math.round(Number(n) || 0))) },
      updatedBy: currentUser,
      updatedAt: new Date().toISOString(),
    };
    persistStore({ ...store, plans: { ...store.plans, [planId]: nextPlan } });
  };

  const setStatus = async (nextStatus: BudgetStatus, reason?: string) => {
    const now = new Date().toISOString();
    const nextPlan: BudgetPlan = {
      ...currentPlan,
      status: nextStatus,
      updatedBy: currentUser,
      updatedAt: now,
    };
    const rev: BudgetRevisionLog = {
      id: `brev_${Date.now()}`,
      planId,
      at: now,
      user: currentUser,
      reason: reason || `Status changed to ${nextStatus}`,
      summary: `${currentPlan.status} → ${nextStatus} (${session} • ${campus} • ${department})`,
    };
    await persistStore({
      plans: { ...store.plans, [planId]: nextPlan },
      revisions: [rev, ...store.revisions],
    });
    showToast(`Budget marked as ${nextStatus}!`, 'success');
  };

  const handleCreateRevision = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!revisionReason.trim()) {
      showToast('Please enter a reason for unlocking this budget revision.', 'error');
      return;
    }
    await setStatus('Draft', `Revision unlocked: ${revisionReason.trim()}`);
    setRevisionReason('');
    setRevisionModalOpen(false);
  };

  // --- BUDGET SUMMARY TOTALS ---
  const incomeAccounts = useMemo(() => accounts.filter((a) => a.group === 'Income'), [accounts]);
  const expenseAccounts = useMemo(() => accounts.filter((a) => a.group === 'Expenses'), [accounts]);

  const budgetTotals = useMemo(() => {
    let inc = 0;
    let exp = 0;
    for (const a of incomeAccounts) inc += sumMonths(currentPlan.allocations[a.code]);
    for (const a of expenseAccounts) exp += sumMonths(currentPlan.allocations[a.code]);
    return { inc, exp, net: inc - exp };
  }, [incomeAccounts, expenseAccounts, currentPlan.allocations]);

  // --- DATE RANGE FOR BUDGET VS ACTUAL ---
  const fyStartYear = Number(session.slice(0, 4)) || 2026;
  const activePeriod = useMemo(() => {
    const startYear = fyStartYear;
    const endYear = startYear + 1;
    const monthBounds = (mShort: string): { from: string; to: string; idx: number } => {
      const mNum = MONTH_INDEX_MAP[mShort] || 12;
      const yr = mNum >= 4 ? startYear : endYear;
      const mm = String(mNum).padStart(2, '0');
      const lastDay = new Date(yr, mNum, 0).getDate();
      const idx = FISCAL_MONTHS.indexOf(mShort as any);
      return { from: `${yr}-${mm}-01`, to: `${yr}-${mm}-${String(lastDay).padStart(2, '0')}`, idx };
    };

    if (periodView === 'full') {
      return { from: `${startYear}-04-01`, to: `${endYear}-03-31`, monthIndices: [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11], label: `Full FY ${session}` };
    }
    if (periodView === 'month') {
      const b = monthBounds(selectedMonth);
      return { from: b.from, to: b.to, monthIndices: [b.idx >= 0 ? b.idx : 0], label: `${selectedMonth} (${session})` };
    }
    if (periodView === 'quarter') {
      const qMap: Record<'Q1' | 'Q2' | 'Q3' | 'Q4', number[]> = { Q1: [0, 1, 2], Q2: [3, 4, 5], Q3: [6, 7, 8], Q4: [9, 10, 11] };
      const idxs = qMap[selectedQuarter];
      const b1 = monthBounds(FISCAL_MONTHS[idxs[0]]);
      const b2 = monthBounds(FISCAL_MONTHS[idxs[2]]);
      return { from: b1.from, to: b2.to, monthIndices: idxs, label: `${selectedQuarter} (${FISCAL_MONTHS[idxs[0]]}–${FISCAL_MONTHS[idxs[2]]} ${session})` };
    }
    if (periodView === 'ytd') {
      const todayIso = new Date().toISOString().slice(0, 10);
      const curM = Number(todayIso.slice(5, 7));
      const curIdx = FISCAL_MONTHS.findIndex((m) => MONTH_INDEX_MAP[m] === curM);
      const maxIdx = curIdx >= 0 ? curIdx : 11;
      return { from: `${startYear}-04-01`, to: todayIso, monthIndices: Array.from({ length: maxIdx + 1 }, (_, i) => i), label: `YTD up to ${todayIso}` };
    }
    return { from: customFrom || `${startYear}-04-01`, to: customTo || `${endYear}-03-31`, monthIndices: [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11], label: `${customFrom || 'Start'} to ${customTo || 'End'}` };
  }, [periodView, selectedMonth, selectedQuarter, customFrom, customTo, fyStartYear, session]);

  // --- VARIANCE ANALYSIS ---
  const varianceRows = useMemo(() => {
    const q = search.trim().toLowerCase();
    const list = accounts
      .filter((a) => (typeFilter === 'all' ? true : a.group === typeFilter))
      .filter((a) => (!q ? true : `${a.code} ${a.name}`.toLowerCase().includes(q)))
      .map((a) => {
        const arr = currentPlan.allocations[a.code] || emptyMonths();
        const budgeted = activePeriod.monthIndices.reduce((s, i) => s + (Number(arr[i]) || 0), 0);

        let actual = 0;
        for (const e of ledgerEntries) {
          if (e.date < activePeriod.from || e.date > activePeriod.to) continue;
          if (a.group === 'Income') {
            if (e.creditCode === a.code) actual += e.amount;
            if (e.debitCode === a.code) actual -= e.amount;
          } else {
            if (e.debitCode === a.code) actual += e.amount;
            if (e.creditCode === a.code) actual -= e.amount;
          }
        }
        actual = Math.max(0, Math.round(actual));

        const variance = a.group === 'Income' ? actual - budgeted : budgeted - actual;
        const pct = budgeted > 0 ? Math.round((actual / budgeted) * 100) : actual > 0 ? 100 : 0;

        let statusLabel: 'On Track' | 'Under Budget' | 'Warning >85%' | 'Over Budget' = 'On Track';
        if (a.group === 'Expenses') {
          if (budgeted > 0 && actual > budgeted) statusLabel = 'Over Budget';
          else if (budgeted === 0 && actual > 0) statusLabel = 'Over Budget';
          else if (pct >= 85) statusLabel = 'Warning >85%';
          else if (pct < 50 && budgeted > 0) statusLabel = 'Under Budget';
          else statusLabel = 'On Track';
        } else {
          if (actual >= budgeted) statusLabel = 'On Track';
          else if (pct >= 85) statusLabel = 'Warning >85%';
          else statusLabel = 'Under Budget';
        }

        return { account: a, budgeted, actual, variance, pct, statusLabel };
      })
      .filter((r) => (!hideZeroActivity ? true : r.budgeted !== 0 || r.actual !== 0));

    return list;
  }, [accounts, typeFilter, search, currentPlan.allocations, activePeriod, ledgerEntries, hideZeroActivity]);

  const vsTotals = useMemo(() => {
    let bInc = 0, aInc = 0, bExp = 0, aExp = 0, overCount = 0;
    for (const r of varianceRows) {
      if (r.account.group === 'Income') {
        bInc += r.budgeted;
        aInc += r.actual;
      } else {
        bExp += r.budgeted;
        aExp += r.actual;
        if (r.statusLabel === 'Over Budget') overCount++;
      }
    }
    return {
      bInc,
      aInc,
      bExp,
      aExp,
      bNet: bInc - bExp,
      aNet: aInc - aExp,
      incPct: bInc > 0 ? Math.round((aInc / bInc) * 100) : 0,
      expPct: bExp > 0 ? Math.round((aExp / bExp) * 100) : 0,
      overCount,
    };
  }, [varianceRows]);

  const handleCloneBudget = async (e: React.FormEvent) => {
    e.preventDefault();
    if (currentPlan.status === 'Locked') {
      showToast('Unlock a Budget Revision before cloning into a Locked budget.', 'error');
      return;
    }
    const factor = 1 + (Number(clonePct) || 0) / 100;
    const nextAlloc: Record<string, number[]> = {};
    if (cloneSource === 'actuals') {
      for (const a of accounts) {
        let tot = 0;
        for (const le of ledgerEntries) {
          if (a.group === 'Income' && le.creditCode === a.code) tot += le.amount;
          if (a.group === 'Expenses' && le.debitCode === a.code) tot += le.amount;
        }
        nextAlloc[a.code] = splitEqually(Math.round(tot * factor));
      }
    } else {
      const src = store.plans[cloneSource];
      if (!src) return;
      for (const a of accounts) {
        const arr = src.allocations[a.code] || emptyMonths();
        nextAlloc[a.code] = arr.map((v) => Math.max(0, Math.round(v * factor)));
      }
    }
    await persistStore({
      ...store,
      plans: {
        ...store.plans,
        [planId]: { ...currentPlan, allocations: nextAlloc, updatedBy: currentUser, updatedAt: new Date().toISOString() },
      },
    });
    setCloneModalOpen(false);
    showToast(`Budget cloned with ${Number(clonePct) >= 0 ? '+' : ''}${clonePct}% adjustment!`, 'success');
  };

  const exportCsv = () => {
    const lines: string[] = [];
    if (mode === 'budget-input') {
      lines.push(['Code', 'Account', 'Type', ...FISCAL_MONTHS, 'Annual Total'].join(','));
      for (const a of accounts) {
        const arr = currentPlan.allocations[a.code] || emptyMonths();
        lines.push([a.code, a.name, a.group, ...arr, sumMonths(arr)].map((v) => `"${v}"`).join(','));
      }
    } else {
      lines.push('Code,Account Name,Group,Budgeted,Actual,Variance,Utilization %,Status');
      for (const r of varianceRows) {
        lines.push(
          [r.account.code, r.account.name, r.account.group, r.budgeted, r.actual, r.variance, `${r.pct}%`, r.statusLabel]
            .map((v) => `"${v}"`)
            .join(',')
        );
      }
    }
    const blob = new Blob([lines.join('\n')], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${mode}-${session}.csv`;
    a.click();
    URL.revokeObjectURL(url);
    showToast('Exported to Excel/CSV!', 'success');
  };

  const drillTransactions = useMemo(() => {
    if (!drillAccount) return [];
    return ledgerEntries.filter(
      (e) =>
        e.date >= activePeriod.from &&
        e.date <= activePeriod.to &&
        (e.debitCode === drillAccount.code || e.creditCode === drillAccount.code)
    );
  }, [drillAccount, ledgerEntries, activePeriod]);

  // --- PRINT / PROFESSIONAL INSTITUTIONAL PDF ---
  if (printOpen) {
    const reportTitle =
      mode === 'budget-input'
        ? `Annual Budget Plan (${inputLayout === 'monthly' ? 'Monthly Breakdown' : 'Annual Summary'})`
        : `Budget VS Actual Variance Report (${activePeriod.label})`;

    return (
      <div className="space-y-3 p-3 bg-slate-100 h-full overflow-y-auto print:h-auto print:overflow-visible print:p-0 print:bg-white">
        <PageSetupBar
          title={reportTitle}
          documentTitle={`${reportTitle} - ${session} - ${campus}`}
          defaultSize={paperSize}
          onSizeChange={setPaperSize}
          onClose={() => setPrintOpen(false)}
        />
        <div
          className="print-sheet bg-white mx-auto p-5 border border-slate-300 shadow-sm text-black text-[10px]"
          style={{ maxWidth: mode === 'budget-input' && inputLayout === 'monthly' ? '1050px' : '820px' }}
        >
          <div className="flex items-center justify-between border-b-2 border-black pb-2 mb-3 gap-3">
            <img src="/api/asset/mono.jpg" alt="" className="w-12 h-12 object-contain shrink-0" onError={(e) => { (e.target as HTMLImageElement).style.display = 'none'; }} />
            <div className="flex-1 text-center">
              <div className="text-base font-extrabold">{branding?.school_name || 'School Management Pro'}</div>
              <div className="text-[11px] font-semibold">{branding?.address}</div>
              {branding?.phone && <div className="text-[10px]">Ph: {branding.phone}</div>}
              <div className="text-xs font-extrabold uppercase underline mt-0.5">{reportTitle}</div>
            </div>
            <div className="text-right text-[9.5px] font-mono">
              <div><strong>FY / Session:</strong> {session}</div>
              <div><strong>Campus:</strong> {campus}</div>
              <div><strong>Dept:</strong> {department}</div>
              {mode === 'budget-input' && <div><strong>Status:</strong> {currentPlan.status}</div>}
            </div>
          </div>

          {mode === 'budget-input' ? (
            <>
              <div className="grid grid-cols-3 gap-2 mb-3 border border-black p-2 bg-slate-50 text-[10px]">
                <div><strong>Total Budgeted Income:</strong> Rs. {budgetTotals.inc.toLocaleString()}</div>
                <div><strong>Total Budgeted Expenses:</strong> Rs. {budgetTotals.exp.toLocaleString()}</div>
                <div><strong>Projected Surplus/Deficit:</strong> Rs. {budgetTotals.net.toLocaleString()}</div>
              </div>
              <table className="w-full border-collapse border border-black text-[9px]">
                <thead className="bg-slate-200 font-bold">
                  <tr>
                    <th className="border border-black p-1 text-left">Account</th>
                    {inputLayout === 'monthly' && FISCAL_MONTHS.map((m) => (
                      <th key={m} className="border border-black p-1 text-right">{m}</th>
                    ))}
                    <th className="border border-black p-1 text-right">Annual Target</th>
                  </tr>
                </thead>
                <tbody>
                  {[{ lbl: 'Expected Income', list: incomeAccounts }, { lbl: 'Planned Expenses', list: expenseAccounts }].map((sec) => (
                    <React.Fragment key={sec.lbl}>
                      <tr className="bg-slate-100 font-bold">
                        <td colSpan={inputLayout === 'monthly' ? 14 : 2} className="border border-black p-1 uppercase">{sec.lbl}</td>
                      </tr>
                      {sec.list.map((a, idx) => {
                        const arr = currentPlan.allocations[a.code] || emptyMonths();
                        return (
                          <tr key={a.code} className={idx % 2 === 1 ? 'bg-slate-50' : ''}>
                            <td className="border border-black p-1">{a.code} — {a.name}</td>
                            {inputLayout === 'monthly' && arr.map((v, i) => (
                              <td key={i} className="border border-black p-1 text-right font-mono">{v ? v.toLocaleString() : ''}</td>
                            ))}
                            <td className="border border-black p-1 text-right font-mono font-bold">Rs. {sumMonths(arr).toLocaleString()}</td>
                          </tr>
                        );
                      })}
                    </React.Fragment>
                  ))}
                  <tr className="bg-slate-200 font-extrabold">
                    <td colSpan={inputLayout === 'monthly' ? 13 : 1} className="border border-black p-1 text-center">Projected Net Surplus / (Deficit)</td>
                    <td className="border border-black p-1 text-right font-mono">Rs. {budgetTotals.net.toLocaleString()}</td>
                  </tr>
                </tbody>
              </table>
            </>
          ) : (
            <>
              <div className="grid grid-cols-4 gap-2 mb-3 border border-black p-2 bg-slate-50 text-[9.5px]">
                <div><strong>Income (Act/Bud):</strong> Rs. {vsTotals.aInc.toLocaleString()} / {vsTotals.bInc.toLocaleString()} ({vsTotals.incPct}%)</div>
                <div><strong>Expense (Act/Bud):</strong> Rs. {vsTotals.aExp.toLocaleString()} / {vsTotals.bExp.toLocaleString()} ({vsTotals.expPct}%)</div>
                <div><strong>Actual Surplus:</strong> Rs. {vsTotals.aNet.toLocaleString()}</div>
                <div><strong>Over-Budget Heads:</strong> {vsTotals.overCount}</div>
              </div>
              <table className="w-full border-collapse border border-black text-[9.5px]">
                <thead className="bg-slate-200 font-bold">
                  <tr>
                    <th className="border border-black p-1 text-left">Account</th>
                    <th className="border border-black p-1 text-right">Budgeted</th>
                    <th className="border border-black p-1 text-right">Actual</th>
                    <th className="border border-black p-1 text-right">Variance</th>
                    <th className="border border-black p-1 text-center">% Used / Ach.</th>
                    <th className="border border-black p-1 text-center">Status</th>
                  </tr>
                </thead>
                <tbody>
                  {varianceRows.map((r, idx) => (
                    <tr key={r.account.code} className={idx % 2 === 1 ? 'bg-slate-50' : ''}>
                      <td className="border border-black p-1 font-semibold">{r.account.code} — {r.account.name}</td>
                      <td className="border border-black p-1 text-right font-mono">{r.budgeted.toLocaleString()}</td>
                      <td className="border border-black p-1 text-right font-mono font-bold">{r.actual.toLocaleString()}</td>
                      <td className={`border border-black p-1 text-right font-mono font-bold ${r.variance >= 0 ? 'text-emerald-700' : 'text-red-700'}`}>
                        {r.variance >= 0 ? `+${r.variance.toLocaleString()}` : r.variance.toLocaleString()}
                      </td>
                      <td className="border border-black p-1 text-center font-mono">{r.pct}%</td>
                      <td className="border border-black p-1 text-center font-semibold">{r.statusLabel}</td>
                    </tr>
                  ))}
                  <tr className="bg-slate-200 font-extrabold">
                    <td className="border border-black p-1 text-center">Net Operating Result</td>
                    <td className="border border-black p-1 text-right font-mono">Rs. {vsTotals.bNet.toLocaleString()}</td>
                    <td className="border border-black p-1 text-right font-mono">Rs. {vsTotals.aNet.toLocaleString()}</td>
                    <td className="border border-black p-1 text-right font-mono">{(vsTotals.aNet - vsTotals.bNet).toLocaleString()}</td>
                    <td colSpan={2} className="border border-black p-1" />
                  </tr>
                </tbody>
              </table>
            </>
          )}

          <div className="mt-8 pt-4 border-t border-slate-300 grid grid-cols-3 gap-4 text-[10px] items-end">
            <div className="text-center"><div className="border-t border-black pt-1 font-bold">Prepared By ({currentUser})</div></div>
            <div className="text-center"><div className="border-t border-black pt-1 font-bold">Accountant</div></div>
            <div className="flex justify-center"><OfficialSignature role="principal" label={branding?.principal_name || currentUser} showStamp compact /></div>
          </div>
          <div className="text-[9px] text-slate-500 flex justify-between mt-3">
            <span>Generated by {currentUser} • {new Date().toLocaleString()}</span>
            <span>Page 1 of 1</span>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-4">
      {/* Header Card */}
      <div className="bg-white rounded-2xl border border-slate-200 shadow-sm p-4 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <button type="button" onClick={onBack} className="px-3.5 py-2 border border-slate-300 rounded-xl text-xs font-semibold flex items-center gap-1.5 hover:bg-slate-50">
            <ArrowLeft className="w-4 h-4" /> Back
          </button>
          <div className="w-10 h-10 rounded-xl bg-blue-50 border border-blue-200 flex items-center justify-center text-blue-700">
            <PieChart className="w-5 h-5" />
          </div>
          <div>
            <div className="flex items-center gap-2">
              <h1 className="text-base font-extrabold text-slate-900">
                {mode === 'budget-input' ? 'Budget Input' : 'Budget VS Actual'}
              </h1>
              <span
                className={`px-2 py-0.5 rounded-full text-[10px] font-extrabold border ${
                  currentPlan.status === 'Locked'
                    ? 'bg-red-50 text-red-700 border-red-200'
                    : currentPlan.status === 'Approved'
                      ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                      : 'bg-amber-50 text-amber-800 border-amber-200'
                }`}
              >
                {currentPlan.status}
              </span>
            </div>
            <p className="text-xs text-slate-500">
              {mode === 'budget-input'
                ? 'Plan, auto-allocate, approve & lock annual or monthly Income & Expense targets.'
                : 'Real-time variance analysis comparing planned Budget targets against posted Ledger Book actuals.'}
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {mode === 'budget-input' && (
            <>
              <button
                type="button"
                onClick={() => setCloneModalOpen(true)}
                className="px-3 py-2 bg-slate-100 hover:bg-slate-200 text-slate-800 border border-slate-300 rounded-xl text-xs font-bold flex items-center gap-1.5"
              >
                <Copy className="w-3.5 h-3.5" /> Clone Budget / Actuals
              </button>
              <button
                type="button"
                onClick={() => setShowRevisionsDrawer((v) => !v)}
                className="px-3 py-2 bg-slate-100 hover:bg-slate-200 text-slate-800 border border-slate-300 rounded-xl text-xs font-bold flex items-center gap-1.5"
              >
                <History className="w-3.5 h-3.5" /> Revisions ({store.revisions.length})
              </button>
              {currentPlan.status === 'Locked' ? (
                <button
                  type="button"
                  onClick={() => setRevisionModalOpen(true)}
                  className="px-3.5 py-2 bg-amber-600 hover:bg-amber-700 text-white rounded-xl text-xs font-bold flex items-center gap-1.5"
                >
                  <Unlock className="w-3.5 h-3.5" /> Create Revision
                </button>
              ) : (
                <>
                  <button
                    type="button"
                    onClick={() => setStatus('Approved')}
                    className="px-3.5 py-2 bg-emerald-600 hover:bg-emerald-700 text-white rounded-xl text-xs font-bold flex items-center gap-1.5"
                  >
                    <CheckCircle2 className="w-3.5 h-3.5" /> Approve
                  </button>
                  <button
                    type="button"
                    onClick={() => setStatus('Locked')}
                    className="px-3.5 py-2 bg-slate-900 hover:bg-slate-800 text-white rounded-xl text-xs font-bold flex items-center gap-1.5"
                  >
                    <Lock className="w-3.5 h-3.5" /> Lock Budget
                  </button>
                </>
              )}
            </>
          )}
          <button
            type="button"
            onClick={exportCsv}
            className="px-3.5 py-2 bg-emerald-600 hover:bg-emerald-700 text-white rounded-xl text-xs font-bold flex items-center gap-1.5"
          >
            <FileSpreadsheet className="w-3.5 h-3.5" /> Excel/CSV
          </button>
          <button
            type="button"
            onClick={() => setPrintOpen(true)}
            className="px-3.5 py-2 bg-blue-600 hover:bg-blue-700 text-white rounded-xl text-xs font-bold flex items-center gap-1.5"
          >
            <Printer className="w-3.5 h-3.5" /> PDF &amp; Print
          </button>
        </div>
      </div>

      {/* Mode Tabs */}
      <div className="flex flex-wrap gap-2">
        {[
          { id: 'budget-input', label: 'Module 1: Budget Input' },
          { id: 'budget-vs-actual', label: 'Module 2: Budget VS Actual' },
        ].map((t) => (
          <button
            key={t.id}
            type="button"
            onClick={() => setMode(t.id as BudgetingMode)}
            className={`px-4 py-2 rounded-xl text-xs font-bold border transition ${
              mode === t.id
                ? 'bg-slate-900 text-white border-slate-900 shadow-sm'
                : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-50'
            }`}
          >
            {t.label}
          </button>
        ))}
      </div>

      {/* Scope & Filters Bar */}
      <div className="bg-white rounded-2xl border border-slate-200 shadow-sm p-4 flex flex-wrap items-end gap-3 text-xs">
        <div>
          <label className="block font-bold text-slate-600 mb-1">Fiscal Year / Session</label>
          <select value={session} onChange={(e) => setSession(e.target.value)} className="px-3 py-1.5 border border-slate-300 rounded-lg bg-white font-bold">
            <option value="2025-2026">2025-2026</option>
            <option value="2026-2027">2026-2027</option>
            <option value="2027-2028">2027-2028</option>
          </select>
        </div>
        <div>
          <label className="block font-bold text-slate-600 mb-1">Campus / Branch</label>
          <select value={campus} onChange={(e) => setCampus(e.target.value)} className="px-3 py-1.5 border border-slate-300 rounded-lg bg-white font-semibold">
            <option value="Main Campus">Main Campus</option>
            <option value="Branch 2">Branch 2</option>
          </select>
        </div>
        <div>
          <label className="block font-bold text-slate-600 mb-1">Department</label>
          <select value={department} onChange={(e) => setDepartment(e.target.value)} className="px-3 py-1.5 border border-slate-300 rounded-lg bg-white font-semibold">
            {DEPARTMENTS.map((d) => <option key={d} value={d}>{d}</option>)}
          </select>
        </div>

        {mode === 'budget-input' ? (
          <div className="flex items-center gap-1 bg-slate-100 p-1 rounded-xl border border-slate-200">
            <button
              type="button"
              onClick={() => setInputLayout('annual')}
              className={`px-3 py-1 rounded-lg font-bold ${inputLayout === 'annual' ? 'bg-white shadow-xs text-slate-900' : 'text-slate-600'}`}
            >
              Annual Entry
            </button>
            <button
              type="button"
              onClick={() => setInputLayout('monthly')}
              className={`px-3 py-1 rounded-lg font-bold ${inputLayout === 'monthly' ? 'bg-white shadow-xs text-slate-900' : 'text-slate-600'}`}
            >
              12-Month Grid
            </button>
          </div>
        ) : (
          <>
            <div>
              <label className="block font-bold text-slate-600 mb-1">Period View</label>
              <select value={periodView} onChange={(e) => setPeriodView(e.target.value as any)} className="px-3 py-1.5 border border-slate-300 rounded-lg bg-white font-semibold">
                <option value="full">Full Fiscal Year</option>
                <option value="month">Specific Month</option>
                <option value="quarter">Quarter (Q1–Q4)</option>
                <option value="ytd">Year-to-Date (YTD)</option>
                <option value="custom">Custom Dates</option>
              </select>
            </div>
            {periodView === 'month' && (
              <div>
                <label className="block font-bold text-slate-600 mb-1">Month</label>
                <select value={selectedMonth} onChange={(e) => setSelectedMonth(e.target.value)} className="px-3 py-1.5 border border-slate-300 rounded-lg bg-white font-bold">
                  {FISCAL_MONTHS.map((m) => <option key={m} value={m}>{m}</option>)}
                </select>
              </div>
            )}
            {periodView === 'quarter' && (
              <div>
                <label className="block font-bold text-slate-600 mb-1">Quarter</label>
                <select value={selectedQuarter} onChange={(e) => setSelectedQuarter(e.target.value as any)} className="px-3 py-1.5 border border-slate-300 rounded-lg bg-white font-bold">
                  <option value="Q1">Q1 (Apr–Jun)</option>
                  <option value="Q2">Q2 (Jul–Sep)</option>
                  <option value="Q3">Q3 (Oct–Dec)</option>
                  <option value="Q4">Q4 (Jan–Mar)</option>
                </select>
              </div>
            )}
            {periodView === 'custom' && (
              <>
                <div>
                  <label className="block font-bold text-slate-600 mb-1">From</label>
                  <input type="date" value={customFrom} onChange={(e) => setCustomFrom(e.target.value)} className="px-2.5 py-1.5 border border-slate-300 rounded-lg" />
                </div>
                <div>
                  <label className="block font-bold text-slate-600 mb-1">To</label>
                  <input type="date" value={customTo} onChange={(e) => setCustomTo(e.target.value)} className="px-2.5 py-1.5 border border-slate-300 rounded-lg" />
                </div>
              </>
            )}
            <div>
              <label className="block font-bold text-slate-600 mb-1">Account Type</label>
              <select value={typeFilter} onChange={(e) => setTypeFilter(e.target.value as any)} className="px-3 py-1.5 border border-slate-300 rounded-lg bg-white">
                <option value="all">All (Income &amp; Expense)</option>
                <option value="Income">Income Only</option>
                <option value="Expenses">Expenses Only</option>
              </select>
            </div>
            <div className="flex-1 min-w-[180px]">
              <label className="block font-bold text-slate-600 mb-1">Search Account</label>
              <div className="relative">
                <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-2" />
                <input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Search account..." className="w-full pl-8 pr-3 py-1.5 border border-slate-300 rounded-lg" />
              </div>
            </div>
            <label className="flex items-center gap-1.5 font-semibold text-slate-700 pb-1.5 cursor-pointer">
              <input type="checkbox" checked={hideZeroActivity} onChange={(e) => setHideZeroActivity(e.target.checked)} className="rounded border-slate-300" />
              Hide Zero-Activity
            </label>
          </>
        )}
      </div>

      {/* REVISION AUDIT DRAWER */}
      {showRevisionsDrawer && (
        <div className="bg-white rounded-2xl border border-slate-200 shadow-sm p-4 space-y-2 text-xs">
          <div className="flex items-center justify-between font-extrabold text-slate-800">
            <span>Budget Revision &amp; Approval Log</span>
            <button type="button" onClick={() => setShowRevisionsDrawer(false)} className="text-slate-400 hover:text-slate-700"><X className="w-4 h-4" /></button>
          </div>
          {store.revisions.length === 0 ? (
            <div className="text-slate-400 py-2">No revisions recorded yet.</div>
          ) : (
            store.revisions.map((r) => (
              <div key={r.id} className="flex flex-wrap justify-between gap-2 px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl">
                <span><strong>{r.summary}:</strong> {r.reason}</span>
                <span className="font-mono text-[11px] text-slate-500">{r.user} • {new Date(r.at).toLocaleString()}</span>
              </div>
            ))
          )}
        </div>
      )}

      {/* MODULE 1: BUDGET INPUT */}
      {mode === 'budget-input' ? (
        <>
          <div className="grid grid-cols-1 md:grid-cols-3 gap-3 text-xs">
            <div className="bg-white rounded-2xl border border-emerald-200 p-4 shadow-sm">
              <div className="text-emerald-700 font-semibold">Total Budgeted Income</div>
              <div className="text-lg font-extrabold font-mono text-emerald-800 mt-0.5">Rs. {budgetTotals.inc.toLocaleString()}</div>
            </div>
            <div className="bg-white rounded-2xl border border-red-200 p-4 shadow-sm">
              <div className="text-red-700 font-semibold">Total Budgeted Expenses</div>
              <div className="text-lg font-extrabold font-mono text-red-800 mt-0.5">Rs. {budgetTotals.exp.toLocaleString()}</div>
            </div>
            <div className={`rounded-2xl border p-4 shadow-sm ${budgetTotals.net >= 0 ? 'bg-blue-50 border-blue-200 text-blue-900' : 'bg-amber-50 border-amber-200 text-amber-900'}`}>
              <div className="font-semibold">Projected Net Surplus / (Deficit)</div>
              <div className="text-lg font-extrabold font-mono mt-0.5">Rs. {budgetTotals.net.toLocaleString()}</div>
            </div>
          </div>

          <div className="bg-white rounded-2xl border border-slate-200 shadow-sm overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-xs">
                <thead className="bg-slate-50 border-b border-slate-200 text-slate-700 uppercase text-[11px]">
                  <tr>
                    <th className="px-3 py-2.5 text-left">Account Code &amp; Name</th>
                    {inputLayout === 'annual' ? (
                      <>
                        <th className="px-3 py-2.5 text-right">Annual Target (Rs.)</th>
                        <th className="px-3 py-2.5 text-center">Smart Auto-Distribute</th>
                      </>
                    ) : (
                      <>
                        {FISCAL_MONTHS.map((m) => (
                          <th key={m} className="px-2 py-2.5 text-right">{m}</th>
                        ))}
                        <th className="px-3 py-2.5 text-right">Annual Total</th>
                      </>
                    )}
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {[
                    { title: 'Expected Income', list: incomeAccounts, badge: 'bg-emerald-50 text-emerald-800' },
                    { title: 'Planned Expenses', list: expenseAccounts, badge: 'bg-red-50 text-red-800' },
                  ].map((sec) => (
                    <React.Fragment key={sec.title}>
                      <tr className={`${sec.badge} font-extrabold text-[11px] uppercase`}>
                        <td colSpan={inputLayout === 'annual' ? 3 : 14} className="px-3 py-2">{sec.title}</td>
                      </tr>
                      {sec.list.map((a) => {
                        const arr = currentPlan.allocations[a.code] || emptyMonths();
                        const annualTotal = sumMonths(arr);
                        const locked = currentPlan.status === 'Locked';
                        return (
                          <tr key={a.code} className="hover:bg-slate-50">
                            <td className="px-3 py-2 font-semibold text-slate-900 whitespace-nowrap">
                              <span className="font-mono text-slate-400 mr-2">{a.code}</span>
                              {a.name}
                            </td>
                            {inputLayout === 'annual' ? (
                              <>
                                <td className="px-3 py-2 text-right">
                                  <input
                                    type="number"
                                    min="0"
                                    disabled={locked}
                                    value={annualTotal || ''}
                                    placeholder="0"
                                    onChange={(e) => updateAccountMonths(a.code, splitEqually(Number(e.target.value) || 0))}
                                    className="w-40 px-3 py-1 border border-slate-300 rounded-lg text-right font-mono font-bold disabled:bg-slate-100"
                                  />
                                </td>
                                <td className="px-3 py-2 text-center">
                                  <button
                                    type="button"
                                    disabled={locked || annualTotal <= 0}
                                    onClick={() => {
                                      updateAccountMonths(a.code, splitEqually(annualTotal));
                                      showToast(`Split Rs. ${annualTotal.toLocaleString()} equally across 12 months.`, 'info');
                                    }}
                                    className="px-2.5 py-1 bg-blue-50 hover:bg-blue-100 disabled:opacity-40 text-blue-700 rounded-lg font-bold inline-flex items-center gap-1"
                                  >
                                    <Sparkles className="w-3 h-3" /> Split ÷ 12 (Rs. {Math.floor(annualTotal / 12).toLocaleString()}/mo)
                                  </button>
                                </td>
                              </>
                            ) : (
                              <>
                                {arr.map((v, idx) => (
                                  <td key={idx} className="px-1 py-1.5 text-right">
                                    <input
                                      type="number"
                                      min="0"
                                      disabled={locked}
                                      value={v || ''}
                                      placeholder="0"
                                      onChange={(e) => {
                                        const next = [...arr];
                                        next[idx] = Math.max(0, Math.round(Number(e.target.value) || 0));
                                        updateAccountMonths(a.code, next);
                                      }}
                                      className="w-16 px-1.5 py-1 border border-slate-200 rounded text-right font-mono disabled:bg-slate-100"
                                    />
                                  </td>
                                ))}
                                <td className="px-3 py-2 text-right font-mono font-extrabold text-slate-900">
                                  Rs. {annualTotal.toLocaleString()}
                                </td>
                              </>
                            )}
                          </tr>
                        );
                      })}
                    </React.Fragment>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </>
      ) : (
        /* MODULE 2: BUDGET VS ACTUAL */
        <>
          <div className="grid grid-cols-2 md:grid-cols-4 gap-3 text-xs">
            <div className="bg-white rounded-2xl border border-emerald-200 p-3.5 shadow-sm">
              <div className="text-emerald-700 font-semibold">Income (Actual vs Budget)</div>
              <div className="text-sm font-extrabold font-mono text-slate-900 mt-0.5">
                Rs. {vsTotals.aInc.toLocaleString()} <span className="text-slate-400">/ {vsTotals.bInc.toLocaleString()}</span>
              </div>
              <div className="text-[11px] font-bold text-emerald-700 mt-0.5">{vsTotals.incPct}% achieved</div>
            </div>
            <div className="bg-white rounded-2xl border border-blue-200 p-3.5 shadow-sm">
              <div className="text-blue-700 font-semibold">Expense (Actual vs Budget)</div>
              <div className="text-sm font-extrabold font-mono text-slate-900 mt-0.5">
                Rs. {vsTotals.aExp.toLocaleString()} <span className="text-slate-400">/ {vsTotals.bExp.toLocaleString()}</span>
              </div>
              <div className="text-[11px] font-bold text-blue-700 mt-0.5">{vsTotals.expPct}% utilized</div>
            </div>
            <div className="bg-white rounded-2xl border border-slate-200 p-3.5 shadow-sm">
              <div className="text-slate-600 font-semibold">Actual vs Projected Net</div>
              <div className="text-sm font-extrabold font-mono text-slate-900 mt-0.5">
                Rs. {vsTotals.aNet.toLocaleString()} <span className="text-slate-400">/ {vsTotals.bNet.toLocaleString()}</span>
              </div>
              <div className="text-[11px] text-slate-500 mt-0.5">{activePeriod.label}</div>
            </div>
            <div className={`rounded-2xl border p-3.5 shadow-sm ${vsTotals.overCount > 0 ? 'bg-red-50 border-red-200 text-red-900' : 'bg-emerald-50 border-emerald-200 text-emerald-900'}`}>
              <div className="font-semibold">Over-Budget Alerts</div>
              <div className="text-lg font-extrabold font-mono mt-0.5">{vsTotals.overCount}</div>
              <div className="text-[11px]">{vsTotals.overCount > 0 ? 'Expense heads exceeded 100%' : 'All expenses within budget'}</div>
            </div>
          </div>

          <div className="bg-white rounded-2xl border border-slate-200 shadow-sm overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-xs">
                <thead className="bg-slate-50 border-b border-slate-200 text-slate-700 uppercase text-[11px]">
                  <tr>
                    <th className="px-3 py-2.5 text-left">Account Code &amp; Name</th>
                    <th className="px-3 py-2.5 text-right">Budgeted</th>
                    <th className="px-3 py-2.5 text-right">Actual (Ledger)</th>
                    <th className="px-3 py-2.5 text-right">Variance</th>
                    <th className="px-3 py-2.5 text-center w-44">Utilization / Ach. %</th>
                    <th className="px-3 py-2.5 text-center">Status</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {(['Income', 'Expenses'] as const).map((grp) => {
                    const sub = varianceRows.filter((r) => r.account.group === grp);
                    if (sub.length === 0) return null;
                    return (
                      <React.Fragment key={grp}>
                        <tr className="bg-slate-100 font-extrabold text-[11px] uppercase text-slate-800">
                          <td colSpan={6} className="px-3 py-1.5">{grp}</td>
                        </tr>
                        {sub.map((r) => {
                          const fav = r.variance >= 0;
                          const badgeCls =
                            r.statusLabel === 'Over Budget'
                              ? 'bg-red-100 text-red-800 border-red-200'
                              : r.statusLabel === 'Warning >85%'
                                ? 'bg-amber-100 text-amber-800 border-amber-200'
                                : r.statusLabel === 'Under Budget'
                                  ? 'bg-blue-50 text-blue-800 border-blue-200'
                                  : 'bg-emerald-50 text-emerald-800 border-emerald-200';
                          return (
                            <tr
                              key={r.account.code}
                              onClick={() => setDrillAccount(r.account)}
                              className="hover:bg-blue-50/50 cursor-pointer"
                              title="Click to inspect underlying Ledger Book transactions"
                            >
                              <td className="px-3 py-2.5 font-semibold text-slate-900">
                                <span className="font-mono text-slate-400 mr-2">{r.account.code}</span>
                                {r.account.name}
                              </td>
                              <td className="px-3 py-2.5 text-right font-mono">Rs. {r.budgeted.toLocaleString()}</td>
                              <td className="px-3 py-2.5 text-right font-mono font-bold text-slate-900">Rs. {r.actual.toLocaleString()}</td>
                              <td className={`px-3 py-2.5 text-right font-mono font-extrabold ${fav ? 'text-emerald-700' : 'text-red-700'}`}>
                                {fav ? `+Rs. ${r.variance.toLocaleString()}` : `-Rs. ${Math.abs(r.variance).toLocaleString()}`}
                              </td>
                              <td className="px-3 py-2.5">
                                <div className="flex items-center gap-2">
                                  <div className="flex-1 h-2 bg-slate-100 rounded-full overflow-hidden border border-slate-200">
                                    <div
                                      className={`h-full ${r.statusLabel === 'Over Budget' ? 'bg-red-600' : r.statusLabel === 'Warning >85%' ? 'bg-amber-500' : 'bg-emerald-600'}`}
                                      style={{ width: `${Math.min(100, Math.max(0, r.pct))}%` }}
                                    />
                                  </div>
                                  <span className="font-mono font-bold text-[11px] w-10 text-right">{r.pct}%</span>
                                </div>
                              </td>
                              <td className="px-3 py-2.5 text-center">
                                <span className={`px-2 py-0.5 rounded-full text-[10px] font-bold border ${badgeCls}`}>
                                  {r.statusLabel}
                                </span>
                              </td>
                            </tr>
                          );
                        })}
                      </React.Fragment>
                    );
                  })}
                </tbody>
                <tfoot className="bg-slate-900 text-white font-extrabold">
                  <tr>
                    <td className="px-3 py-2.5">Net Operating Result (Income − Expenses)</td>
                    <td className="px-3 py-2.5 text-right font-mono">Rs. {vsTotals.bNet.toLocaleString()}</td>
                    <td className="px-3 py-2.5 text-right font-mono">Rs. {vsTotals.aNet.toLocaleString()}</td>
                    <td className="px-3 py-2.5 text-right font-mono">
                      {(vsTotals.aNet - vsTotals.bNet) >= 0 ? `+Rs. ${(vsTotals.aNet - vsTotals.bNet).toLocaleString()}` : `-Rs. ${Math.abs(vsTotals.aNet - vsTotals.bNet).toLocaleString()}`}
                    </td>
                    <td colSpan={2} className="px-3 py-2.5 text-center text-[11px] font-normal">Click any row to view underlying Ledger Book transactions</td>
                  </tr>
                </tfoot>
              </table>
            </div>
          </div>
        </>
      )}

      {/* CLONE BUDGET MODAL */}
      {cloneModalOpen && (
        <div className="fixed inset-0 bg-slate-900/50 flex items-center justify-center z-50 p-4">
          <form onSubmit={handleCloneBudget} className="bg-white rounded-2xl border border-slate-200 shadow-2xl w-full max-w-md p-5 space-y-3 text-xs">
            <div className="flex items-center justify-between border-b border-slate-200 pb-2">
              <h3 className="font-extrabold text-sm text-slate-900">Clone Budget / Actuals</h3>
              <button type="button" onClick={() => setCloneModalOpen(false)} className="text-slate-400 hover:text-slate-700"><X className="w-4 h-4" /></button>
            </div>
            <div>
              <label className="block font-bold text-slate-700 mb-1">Source</label>
              <select value={cloneSource} onChange={(e) => setCloneSource(e.target.value)} className="w-full px-3 py-1.5 border border-slate-300 rounded-lg bg-white font-semibold">
                <option value="actuals">Posted Ledger Actuals (All History)</option>
                {Object.values(store.plans).filter((p) => p.id !== planId).map((p) => (
                  <option key={p.id} value={p.id}>Budget: {p.session} • {p.campus} • {p.department}</option>
                ))}
              </select>
            </div>
            <div>
              <label className="block font-bold text-slate-700 mb-1">Global Percentage Adjustment (%)</label>
              <input type="number" value={clonePct} onChange={(e) => setClonePct(e.target.value)} placeholder="e.g. 10 or -5" className="w-full px-3 py-1.5 border border-slate-300 rounded-lg font-mono font-bold" />
            </div>
            <div className="flex justify-end gap-2 pt-2 border-t border-slate-200">
              <button type="button" onClick={() => setCloneModalOpen(false)} className="px-4 py-1.5 border border-slate-300 rounded-xl font-bold">Cancel</button>
              <button type="submit" className="px-5 py-1.5 bg-blue-600 hover:bg-blue-700 text-white rounded-xl font-bold">Clone &amp; Apply</button>
            </div>
          </form>
        </div>
      )}

      {/* BUDGET REVISION UNLOCK MODAL */}
      {revisionModalOpen && (
        <div className="fixed inset-0 bg-slate-900/50 flex items-center justify-center z-50 p-4">
          <form onSubmit={handleCreateRevision} className="bg-white rounded-2xl border border-slate-200 shadow-2xl w-full max-w-md p-5 space-y-3 text-xs">
            <div className="flex items-center justify-between border-b border-slate-200 pb-2">
              <h3 className="font-extrabold text-sm text-slate-900">Create Budget Revision</h3>
              <button type="button" onClick={() => setRevisionModalOpen(false)} className="text-slate-400 hover:text-slate-700"><X className="w-4 h-4" /></button>
            </div>
            <p className="text-slate-600">This budget is currently <strong>Locked</strong>. Creating a revision logs your username, timestamp, and reason in the permanent audit trail.</p>
            <div>
              <label className="block font-bold text-slate-700 mb-1">Revision Reason *</label>
              <input required value={revisionReason} onChange={(e) => setRevisionReason(e.target.value)} placeholder="e.g. Mid-year salary increment adjustment" className="w-full px-3 py-1.5 border border-slate-300 rounded-lg" />
            </div>
            <div className="flex justify-end gap-2 pt-2 border-t border-slate-200">
              <button type="button" onClick={() => setRevisionModalOpen(false)} className="px-4 py-1.5 border border-slate-300 rounded-xl font-bold">Cancel</button>
              <button type="submit" className="px-5 py-1.5 bg-amber-600 hover:bg-amber-700 text-white rounded-xl font-bold">Unlock Revision</button>
            </div>
          </form>
        </div>
      )}

      {/* DRILL-DOWN TRANSACTIONS MODAL */}
      {drillAccount && (
        <div className="fixed inset-0 bg-slate-900/50 flex items-center justify-center z-50 p-4">
          <div className="bg-white rounded-2xl border border-slate-200 shadow-2xl w-full max-w-2xl max-h-[85vh] flex flex-col overflow-hidden text-xs">
            <div className="px-5 py-3 bg-slate-900 text-white flex items-center justify-between">
              <div>
                <h3 className="font-extrabold text-sm">{drillAccount.code} — {drillAccount.name}</h3>
                <div className="text-[11px] text-slate-300">Underlying Ledger Transactions ({activePeriod.label})</div>
              </div>
              <button type="button" onClick={() => setDrillAccount(null)} className="text-slate-300 hover:text-white"><X className="w-4 h-4" /></button>
            </div>
            <div className="p-4 overflow-y-auto flex-1">
              {drillTransactions.length === 0 ? (
                <div className="text-center text-slate-400 py-8">No posted transactions found in this period.</div>
              ) : (
                <table className="w-full text-xs border-collapse">
                  <thead className="bg-slate-50 border-b border-slate-200">
                    <tr>
                      <th className="px-2 py-1.5 text-left">Date</th>
                      <th className="px-2 py-1.5 text-left">Voucher #</th>
                      <th className="px-2 py-1.5 text-left">Narration</th>
                      <th className="px-2 py-1.5 text-right">Amount (Rs.)</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {drillTransactions.map((t) => (
                      <tr key={t.id}>
                        <td className="px-2 py-1.5 font-mono">{t.date}</td>
                        <td className="px-2 py-1.5 font-mono font-semibold text-blue-700">{t.voucherNo}</td>
                        <td className="px-2 py-1.5">{t.narration}</td>
                        <td className="px-2 py-1.5 text-right font-mono font-bold">Rs. {t.amount.toLocaleString()}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              )}
            </div>
            <div className="px-5 py-3 border-t border-slate-200 flex justify-between items-center bg-slate-50">
              {onOpenLedger && (
                <button
                  type="button"
                  onClick={() => {
                    setDrillAccount(null);
                    onOpenLedger();
                  }}
                  className="px-4 py-1.5 bg-blue-600 hover:bg-blue-700 text-white rounded-xl font-bold"
                >
                  Open Full Ledger Book →
                </button>
              )}
              <button type="button" onClick={() => setDrillAccount(null)} className="px-4 py-1.5 bg-slate-900 text-white rounded-xl font-bold ml-auto">Close</button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

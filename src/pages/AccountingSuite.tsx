import React, { useEffect, useMemo, useState } from 'react';
import {
  ArrowLeft,
  BookOpen,
  CheckCircle2,
  FileSpreadsheet,
  Plus,
  Printer,
  RotateCcw,
  Scale,
  Search,
  X,
  AlertTriangle,
} from 'lucide-react';
import {
  AccountGroup,
  CHART_OF_ACCOUNTS,
  JournalEntryLine,
  LedgerAccountDef,
  ManualJournalRecord,
  buildDoubleEntryLedger,
  loadManualJournals,
  saveManualJournals,
} from '../utils/accountingEngine';
import { PageSetupBar, PrintPaperSize } from '../components/PageSetupBar';
import { OfficialSignature, useSchoolBranding } from '../components/OfficialSignature';
import { showToast } from '../utils/toast';

export type AccountingModuleMode = 'ledger-book' | 'trial-balance' | 'simple-trial-balance';

interface Props {
  initialMode: AccountingModuleMode;
  onBack: () => void;
}

const GROUPS: AccountGroup[] = ['Assets', 'Liabilities', 'Equity', 'Income', 'Expenses'];

function fmtDrCr(netDrMinusCr: number): string {
  const abs = Math.abs(Math.round(netDrMinusCr));
  return `Rs. ${abs.toLocaleString()} ${netDrMinusCr >= 0 ? 'Dr' : 'Cr'}`;
}

export const AccountingSuite: React.FC<Props> = ({ initialMode, onBack }) => {
  const branding = useSchoolBranding();
  const currentUser = branding?.admin_name || 'Admin';

  const [mode, setMode] = useState<AccountingModuleMode>(initialMode);
  useEffect(() => setMode(initialMode), [initialMode]);

  const [accounts, setAccounts] = useState<LedgerAccountDef[]>(CHART_OF_ACCOUNTS);
  const [entries, setEntries] = useState<JournalEntryLine[]>([]);
  const [loading, setLoading] = useState(true);

  // Filters
  const [groupFilter, setGroupFilter] = useState<string>('All');
  const [selectedCode, setSelectedCode] = useState<string>('1001');
  const [datePreset, setDatePreset] = useState<'all' | 'today' | 'month' | 'fy' | 'custom'>('all');
  const [dateFrom, setDateFrom] = useState('');
  const [dateTo, setDateTo] = useState(new Date().toISOString().slice(0, 10));
  const [txTypeFilter, setTxTypeFilter] = useState<string>('All');
  const [search, setSearch] = useState('');
  const [hideZero, setHideZero] = useState(true);
  const [groupByCategory, setGroupByCategory] = useState(true);

  // Modals & Print
  const [voucherModal, setVoucherModal] = useState<JournalEntryLine | null>(null);
  const [newJournalModal, setNewJournalModal] = useState<{
    date: string;
    debitCode: string;
    creditCode: string;
    amount: string;
    narration: string;
  } | null>(null);
  const [printOpen, setPrintOpen] = useState(false);
  const [paperSize, setPaperSize] = useState<PrintPaperSize>('A4 portrait');
  const [healthModalOpen, setHealthModalOpen] = useState(false);
  const [healthLoading, setHealthLoading] = useState(false);
  const [healthReport, setHealthReport] = useState<Awaited<ReturnType<typeof window.api.runFinancialHealthCheck>> | null>(null);

  const runHealthCheck = async () => {
    setHealthModalOpen(true);
    setHealthLoading(true);
    try {
      const res = await window.api.runFinancialHealthCheck({});
      setHealthReport(res);
    } catch (err: any) {
      showToast(err?.message || 'Failed to run Financial Health Check.', 'error');
    } finally {
      setHealthLoading(false);
    }
  };

  const exportHealthAuditCsv = () => {
    if (!healthReport) return;
    const rows = [
      'Severity,Module,Record Reference,Expected,Actual,Difference,Reason,Recommended Action',
      ...healthReport.issues.map((i) =>
        [i.severity, i.module, i.recordRef, i.expectedAmount, i.actualAmount, i.difference, i.reason, i.recommendedAction]
          .map((v) => `"${String(v).replace(/"/g, '""')}"`)
          .join(',')
      ),
    ];
    const blob = new Blob([rows.join('\n')], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `financial-health-audit-${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
    URL.revokeObjectURL(url);
    showToast('Exported Financial Health Audit Report.', 'success');
  };

  const reload = async () => {
    setLoading(true);
    try {
      const res = await buildDoubleEntryLedger();
      setAccounts(res.accounts);
      setEntries(res.entries);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    reload();
  }, []);

  const applyPreset = (p: typeof datePreset) => {
    setDatePreset(p);
    const today = new Date().toISOString().slice(0, 10);
    if (p === 'today') {
      setDateFrom(today);
      setDateTo(today);
    } else if (p === 'month') {
      setDateFrom(`${today.slice(0, 7)}-01`);
      setDateTo(today);
    } else if (p === 'fy') {
      const yr = Number(today.slice(0, 4));
      const fyStart = Number(today.slice(5, 7)) >= 4 ? `${yr}-04-01` : `${yr - 1}-04-01`;
      setDateFrom(fyStart);
      setDateTo(today);
    } else if (p === 'all') {
      setDateFrom('');
      setDateTo(today);
    }
  };

  const accMap = useMemo(() => new Map(accounts.map((a) => [a.code, a])), [accounts]);

  // --- MODULE 1: LEDGER BOOK COMPUTATIONS ---
  const ledgerFilteredAccounts = useMemo(
    () => (groupFilter === 'All' ? accounts : accounts.filter((a) => a.group === groupFilter)),
    [accounts, groupFilter]
  );

  const ledgerData = useMemo(() => {
    const q = search.trim().toLowerCase();
    let openingNet = 0; // Dr - Cr
    let periodDebits = 0;
    let periodCredits = 0;
    const rows: Array<JournalEntryLine & { side: 'Dr' | 'Cr'; counterName: string; runningNet: number }> = [];

    for (const e of entries) {
      const isDr = e.debitCode === selectedCode;
      const isCr = e.creditCode === selectedCode;
      if (!isDr && !isCr) continue;
      const signed = isDr ? e.amount : -e.amount;

      if (dateFrom && e.date < dateFrom) {
        openingNet += signed;
        continue;
      }
      if (dateTo && e.date > dateTo) continue;

      if (txTypeFilter !== 'All' && e.txType !== txTypeFilter) continue;
      if (q && !`${e.voucherNo} ${e.narration} ${e.amount}`.toLowerCase().includes(q)) continue;

      if (isDr) periodDebits += e.amount;
      else periodCredits += e.amount;

      const counterCode = isDr ? e.creditCode : e.debitCode;
      const counterName = accMap.get(counterCode)?.name || counterCode;
      const runningNet = (rows.length > 0 ? rows[rows.length - 1].runningNet : openingNet) + signed;
      rows.push({
        ...e,
        side: isDr ? 'Dr' : 'Cr',
        counterName,
        runningNet,
      });
    }

    const closingNet = openingNet + periodDebits - periodCredits;
    return { openingNet, periodDebits, periodCredits, closingNet, rows };
  }, [entries, selectedCode, dateFrom, dateTo, txTypeFilter, search, accMap]);

  // --- MODULE 2 & 3: TRIAL BALANCE COMPUTATIONS ---
  const trialRows = useMemo(() => {
    const q = search.trim().toLowerCase();
    const map = new Map<
      string,
      {
        account: LedgerAccountDef;
        openDr: number;
        openCr: number;
        movDr: number;
        movCr: number;
        closeDr: number;
        closeCr: number;
      }
    >();

    for (const a of accounts) {
      map.set(a.code, { account: a, openDr: 0, openCr: 0, movDr: 0, movCr: 0, closeDr: 0, closeCr: 0 });
    }

    for (const e of entries) {
      if (dateTo && e.date > dateTo) continue;
      const drRow = map.get(e.debitCode);
      const crRow = map.get(e.creditCode);
      if (dateFrom && e.date < dateFrom) {
        if (drRow) drRow.openDr += e.amount;
        if (crRow) crRow.openCr += e.amount;
      } else {
        if (drRow) drRow.movDr += e.amount;
        if (crRow) crRow.movCr += e.amount;
      }
    }

    const list = Array.from(map.values()).map((r) => {
      const openNet = r.openDr - r.openCr;
      const closeNet = openNet + r.movDr - r.movCr;
      return {
        ...r,
        openDr: openNet > 0 ? openNet : 0,
        openCr: openNet < 0 ? Math.abs(openNet) : 0,
        closeDr: closeNet > 0 ? closeNet : 0,
        closeCr: closeNet < 0 ? Math.abs(closeNet) : 0,
      };
    });

    return list.filter((r) => {
      if (hideZero && r.openDr === 0 && r.openCr === 0 && r.movDr === 0 && r.movCr === 0 && r.closeDr === 0 && r.closeCr === 0) {
        return false;
      }
      if (q && !`${r.account.code} ${r.account.name} ${r.account.group}`.toLowerCase().includes(q)) {
        return false;
      }
      return true;
    });
  }, [accounts, entries, dateFrom, dateTo, hideZero, search]);

  const trialTotals = useMemo(
    () =>
      trialRows.reduce(
        (acc, r) => ({
          openDr: acc.openDr + r.openDr,
          openCr: acc.openCr + r.openCr,
          movDr: acc.movDr + r.movDr,
          movCr: acc.movCr + r.movCr,
          closeDr: acc.closeDr + r.closeDr,
          closeCr: acc.closeCr + r.closeCr,
        }),
        { openDr: 0, openCr: 0, movDr: 0, movCr: 0, closeDr: 0, closeCr: 0 }
      ),
    [trialRows]
  );

  const isBalanced = trialTotals.closeDr === trialTotals.closeCr;
  const diffAmount = Math.abs(trialTotals.closeDr - trialTotals.closeCr);

  const drillToLedger = (code: string) => {
    setSelectedCode(code);
    setGroupFilter('All');
    setMode('ledger-book');
  };

  const handleCreateJournal = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newJournalModal) return;
    const amt = Math.round(Number(newJournalModal.amount) || 0);
    if (!amt || amt <= 0) {
      showToast('Enter a valid amount greater than 0.', 'error');
      return;
    }
    if (newJournalModal.debitCode === newJournalModal.creditCode) {
      showToast('Debit and Credit accounts must be different.', 'error');
      return;
    }
    const existing = await loadManualJournals();
    const rec: ManualJournalRecord = {
      id: `mj_${Date.now()}`,
      date: newJournalModal.date,
      voucherNo: `JV-${String(existing.length + 1).padStart(4, '0')}`,
      txType: 'Journal',
      debitCode: newJournalModal.debitCode,
      creditCode: newJournalModal.creditCode,
      amount: amt,
      narration: newJournalModal.narration.trim() || 'Manual Journal Entry',
      actor: currentUser,
      createdAt: new Date().toISOString(),
    };
    await saveManualJournals([...existing, rec]);
    setNewJournalModal(null);
    await reload();
    showToast(`Journal Voucher ${rec.voucherNo} posted!`, 'success');
  };

  const handleReverseJournal = async (entry: JournalEntryLine) => {
    if (entry.txType !== 'Journal' || entry.reversed) return;
    if (!confirm(`Post an audit-logged reversal for ${entry.voucherNo} (Rs. ${entry.amount.toLocaleString()})?`)) return;
    const existing = await loadManualJournals();
    const updated = existing.map((m) => (m.id === entry.id ? { ...m, reversed: true } : m));
    updated.push({
      id: `mj_rev_${Date.now()}`,
      date: new Date().toISOString().slice(0, 10),
      voucherNo: `REV-${entry.voucherNo}`,
      txType: 'Journal',
      debitCode: entry.creditCode,
      creditCode: entry.debitCode,
      amount: entry.amount,
      narration: `Reversal of ${entry.voucherNo}: ${entry.narration}`,
      actor: currentUser,
      createdAt: new Date().toISOString(),
    });
    await saveManualJournals(updated);
    setVoucherModal(null);
    await reload();
    showToast(`Reversal posted for ${entry.voucherNo}.`, 'success');
  };

  const exportCsv = () => {
    const lines: string[] = [];
    if (mode === 'ledger-book') {
      lines.push('Date,Voucher/Ref,Type,Narration,Counter-Account,Debit,Credit,Running Balance');
      for (const r of ledgerData.rows) {
        lines.push(
          [
            r.date,
            r.voucherNo,
            r.txType,
            r.narration,
            r.counterName,
            r.side === 'Dr' ? r.amount : 0,
            r.side === 'Cr' ? r.amount : 0,
            fmtDrCr(r.runningNet),
          ]
            .map((v) => `"${String(v).replace(/"/g, '""')}"`)
            .join(',')
        );
      }
    } else if (mode === 'trial-balance') {
      lines.push('Code,Account Name,Group,Opening Dr,Opening Cr,Movement Dr,Movement Cr,Closing Dr,Closing Cr');
      for (const r of trialRows) {
        lines.push(
          [r.account.code, r.account.name, r.account.group, r.openDr, r.openCr, r.movDr, r.movCr, r.closeDr, r.closeCr]
            .map((v) => `"${String(v).replace(/"/g, '""')}"`)
            .join(',')
        );
      }
    } else {
      lines.push('Account Name,Net Debit,Net Credit');
      for (const r of trialRows) {
        lines.push([r.account.name, r.closeDr, r.closeCr].map((v) => `"${String(v).replace(/"/g, '""')}"`).join(','));
      }
    }
    const blob = new Blob([lines.join('\n')], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${mode}-${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
    URL.revokeObjectURL(url);
    showToast('Exported to Excel/CSV!', 'success');
  };

  const titleMap: Record<AccountingModuleMode, string> = {
    'ledger-book': 'General Ledger Book',
    'trial-balance': 'Trial Balance (Detailed)',
    'simple-trial-balance': 'Simple Trial Balance',
  };

  // --- PRINT / PROFESSIONAL INSTITUTIONAL PDF VIEW ---
  if (printOpen) {
    const selAcc = accMap.get(selectedCode);
    const reportTitle =
      mode === 'ledger-book'
        ? `Ledger Statement — ${selAcc ? `${selAcc.code} ${selAcc.name}` : selectedCode}`
        : mode === 'trial-balance'
          ? 'Trial Balance (Audit-Ready Detailed)'
          : 'Executive Simple Trial Balance';

    return (
      <div className="space-y-3 p-3 bg-slate-100 h-full overflow-y-auto print:h-auto print:overflow-visible print:p-0 print:bg-white">
        <PageSetupBar
          title={reportTitle}
          documentTitle={`${reportTitle} - ${dateTo || new Date().toISOString().slice(0, 10)}`}
          defaultSize={paperSize}
          onSizeChange={setPaperSize}
          onClose={() => setPrintOpen(false)}
        />
        <div
          className="print-sheet bg-white mx-auto p-6 border border-slate-300 shadow-sm text-black text-[10.5px]"
          style={{ maxWidth: paperSize.includes('landscape') ? '1050px' : '800px' }}
        >
          {/* Unified Institutional PDF Header */}
          <div className="flex items-center justify-between border-b-2 border-black pb-2.5 mb-3 gap-3">
            <img
              src="/api/asset/mono.jpg"
              alt=""
              className="w-14 h-14 object-contain shrink-0"
              onError={(e) => { (e.target as HTMLImageElement).style.display = 'none'; }}
            />
            <div className="flex-1 text-center leading-tight">
              <div className="text-lg font-extrabold">{branding?.school_name || 'School Management Pro'}</div>
              <div className="text-[11px] font-semibold">{branding?.address}</div>
              {branding?.phone && <div className="text-[10px]">Ph: {branding.phone}</div>}
              <div className="text-xs font-extrabold uppercase underline mt-1">{reportTitle}</div>
            </div>
            <div className="text-right text-[9.5px] font-mono shrink-0">
              <div><strong>Period:</strong> {dateFrom || 'Start'} to {dateTo || 'Today'}</div>
              <div><strong>Session:</strong> {branding?.session || '2026-2027'}</div>
              <div><strong>Generated:</strong> {new Date().toLocaleDateString()}</div>
            </div>
          </div>

          {mode === 'ledger-book' ? (
            <>
              <div className="grid grid-cols-4 gap-2 mb-3 text-[10px] border border-black p-2 bg-slate-50">
                <div><strong>Opening:</strong> {fmtDrCr(ledgerData.openingNet)}</div>
                <div><strong>Total Debits:</strong> Rs. {ledgerData.periodDebits.toLocaleString()}</div>
                <div><strong>Total Credits:</strong> Rs. {ledgerData.periodCredits.toLocaleString()}</div>
                <div><strong>Closing:</strong> {fmtDrCr(ledgerData.closingNet)}</div>
              </div>
              <table className="w-full border-collapse border border-black text-[9.5px]">
                <thead className="bg-slate-200 font-bold">
                  <tr>
                    <th className="border border-black p-1 text-center">Date</th>
                    <th className="border border-black p-1 text-left">Voucher #</th>
                    <th className="border border-black p-1 text-left">Narration</th>
                    <th className="border border-black p-1 text-left">Counter-Account</th>
                    <th className="border border-black p-1 text-right">Debit</th>
                    <th className="border border-black p-1 text-right">Credit</th>
                    <th className="border border-black p-1 text-right">Balance</th>
                  </tr>
                </thead>
                <tbody>
                  {ledgerData.rows.map((r, idx) => (
                    <tr key={r.id} className={idx % 2 === 1 ? 'bg-slate-50' : ''}>
                      <td className="border border-black p-1 text-center font-mono">{r.date}</td>
                      <td className="border border-black p-1 font-mono">{r.voucherNo}</td>
                      <td className="border border-black p-1">{r.narration}</td>
                      <td className="border border-black p-1">{r.counterName}</td>
                      <td className="border border-black p-1 text-right font-mono">{r.side === 'Dr' ? r.amount.toLocaleString() : ''}</td>
                      <td className="border border-black p-1 text-right font-mono">{r.side === 'Cr' ? r.amount.toLocaleString() : ''}</td>
                      <td className="border border-black p-1 text-right font-mono font-bold">{fmtDrCr(r.runningNet)}</td>
                    </tr>
                  ))}
                  <tr className="bg-slate-200 font-extrabold">
                    <td colSpan={4} className="border border-black p-1 text-center">Totals</td>
                    <td className="border border-black p-1 text-right font-mono">Rs. {ledgerData.periodDebits.toLocaleString()}</td>
                    <td className="border border-black p-1 text-right font-mono">Rs. {ledgerData.periodCredits.toLocaleString()}</td>
                    <td className="border border-black p-1 text-right font-mono">{fmtDrCr(ledgerData.closingNet)}</td>
                  </tr>
                </tbody>
              </table>
            </>
          ) : mode === 'trial-balance' ? (
            <table className="w-full border-collapse border border-black text-[9.5px]">
              <thead className="bg-slate-200 font-bold">
                <tr>
                  <th rowSpan={2} className="border border-black p-1 text-left">Account</th>
                  <th colSpan={2} className="border border-black p-1 text-center">Opening Balance</th>
                  <th colSpan={2} className="border border-black p-1 text-center">Period Movement</th>
                  <th colSpan={2} className="border border-black p-1 text-center">Closing Balance</th>
                </tr>
                <tr>
                  <th className="border border-black p-1 text-right">Debit</th>
                  <th className="border border-black p-1 text-right">Credit</th>
                  <th className="border border-black p-1 text-right">Debit</th>
                  <th className="border border-black p-1 text-right">Credit</th>
                  <th className="border border-black p-1 text-right">Debit</th>
                  <th className="border border-black p-1 text-right">Credit</th>
                </tr>
              </thead>
              <tbody>
                {trialRows.map((r, idx) => (
                  <tr key={r.account.code} className={idx % 2 === 1 ? 'bg-slate-50' : ''}>
                    <td className="border border-black p-1 font-semibold">{r.account.code} — {r.account.name}</td>
                    <td className="border border-black p-1 text-right font-mono">{r.openDr ? r.openDr.toLocaleString() : ''}</td>
                    <td className="border border-black p-1 text-right font-mono">{r.openCr ? r.openCr.toLocaleString() : ''}</td>
                    <td className="border border-black p-1 text-right font-mono">{r.movDr ? r.movDr.toLocaleString() : ''}</td>
                    <td className="border border-black p-1 text-right font-mono">{r.movCr ? r.movCr.toLocaleString() : ''}</td>
                    <td className="border border-black p-1 text-right font-mono font-bold">{r.closeDr ? r.closeDr.toLocaleString() : ''}</td>
                    <td className="border border-black p-1 text-right font-mono font-bold">{r.closeCr ? r.closeCr.toLocaleString() : ''}</td>
                  </tr>
                ))}
                <tr className="bg-slate-200 font-extrabold">
                  <td className="border border-black p-1 text-center">Grand Totals</td>
                  <td className="border border-black p-1 text-right font-mono">{trialTotals.openDr.toLocaleString()}</td>
                  <td className="border border-black p-1 text-right font-mono">{trialTotals.openCr.toLocaleString()}</td>
                  <td className="border border-black p-1 text-right font-mono">{trialTotals.movDr.toLocaleString()}</td>
                  <td className="border border-black p-1 text-right font-mono">{trialTotals.movCr.toLocaleString()}</td>
                  <td className="border border-black p-1 text-right font-mono">{trialTotals.closeDr.toLocaleString()}</td>
                  <td className="border border-black p-1 text-right font-mono">{trialTotals.closeCr.toLocaleString()}</td>
                </tr>
              </tbody>
            </table>
          ) : (
            <table className="w-full border-collapse border border-black text-[10px]">
              <thead className="bg-slate-200 font-bold">
                <tr>
                  <th className="border border-black p-1.5 text-left">Account Name</th>
                  <th className="border border-black p-1.5 text-right">Net Debit (Rs.)</th>
                  <th className="border border-black p-1.5 text-right">Net Credit (Rs.)</th>
                </tr>
              </thead>
              <tbody>
                {trialRows.map((r, idx) => (
                  <tr key={r.account.code} className={idx % 2 === 1 ? 'bg-slate-50' : ''}>
                    <td className="border border-black p-1.5 font-semibold">{r.account.name}</td>
                    <td className="border border-black p-1.5 text-right font-mono">{r.closeDr ? r.closeDr.toLocaleString() : ''}</td>
                    <td className="border border-black p-1.5 text-right font-mono">{r.closeCr ? r.closeCr.toLocaleString() : ''}</td>
                  </tr>
                ))}
                <tr className="bg-slate-200 font-extrabold">
                  <td className="border border-black p-1.5 text-center">Totals ({isBalanced ? 'Balanced' : `Diff: ${diffAmount}`})</td>
                  <td className="border border-black p-1.5 text-right font-mono">Rs. {trialTotals.closeDr.toLocaleString()}</td>
                  <td className="border border-black p-1.5 text-right font-mono">Rs. {trialTotals.closeCr.toLocaleString()}</td>
                </tr>
              </tbody>
            </table>
          )}

          {/* Institutional Footer & Authorized Signatures */}
          <div className="mt-8 pt-4 border-t border-slate-300 grid grid-cols-3 gap-4 text-[10px] items-end">
            <div className="text-center">
              <div className="border-t border-black pt-1 font-bold">Prepared By ({currentUser})</div>
            </div>
            <div className="text-center">
              <div className="border-t border-black pt-1 font-bold">Accountant</div>
            </div>
            <div className="flex justify-center">
              <OfficialSignature role="principal" label={branding?.principal_name || currentUser} showStamp compact />
            </div>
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
      {/* Top Card Header (matches present UI theme) */}
      <div className="bg-white rounded-2xl border border-slate-200 shadow-sm p-4 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <button
            type="button"
            onClick={onBack}
            className="px-3.5 py-2 border border-slate-300 rounded-xl text-xs font-semibold flex items-center gap-1.5 hover:bg-slate-50"
          >
            <ArrowLeft className="w-4 h-4" /> Back
          </button>
          <div className="w-10 h-10 rounded-xl bg-blue-50 border border-blue-200 flex items-center justify-center text-blue-700">
            {mode === 'ledger-book' ? <BookOpen className="w-5 h-5" /> : <Scale className="w-5 h-5" />}
          </div>
          <div>
            <h1 className="text-base font-extrabold text-slate-900">{titleMap[mode]}</h1>
            <p className="text-xs text-slate-500">
              Double-entry school accounting synced with Fees, Bank Accounts, Payroll &amp; Journals.
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() =>
              setNewJournalModal({
                date: new Date().toISOString().slice(0, 10),
                debitCode: '5002',
                creditCode: '1001',
                amount: '',
                narration: '',
              })
            }
            className="px-3.5 py-2 bg-indigo-600 hover:bg-indigo-700 text-white rounded-xl text-xs font-bold flex items-center gap-1.5"
          >
            <Plus className="w-3.5 h-3.5" /> New Journal Voucher
          </button>
          <button
            type="button"
            onClick={runHealthCheck}
            className="px-3.5 py-2 bg-amber-600 hover:bg-amber-700 text-white rounded-xl text-xs font-bold flex items-center gap-1.5"
            title="Read-only Financial Reconciliation & Integrity Check"
          >
            <Scale className="w-3.5 h-3.5" /> Financial Health Check
          </button>
          <button
            type="button"
            onClick={exportCsv}
            className="px-3.5 py-2 bg-emerald-600 hover:bg-emerald-700 text-white rounded-xl text-xs font-bold flex items-center gap-1.5"
          >
            <FileSpreadsheet className="w-3.5 h-3.5" /> Export Excel/CSV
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

      {/* Mode Switcher */}
      <div className="flex flex-wrap gap-2">
        {[
          { id: 'ledger-book', label: 'Module 1: Ledger Book' },
          { id: 'trial-balance', label: 'Module 2: Trial Balance (Detailed)' },
          { id: 'simple-trial-balance', label: 'Module 3: Simple Trial Balance' },
        ].map((m) => (
          <button
            key={m.id}
            type="button"
            onClick={() => setMode(m.id as AccountingModuleMode)}
            className={`px-4 py-2 rounded-xl text-xs font-bold border transition ${
              mode === m.id
                ? 'bg-slate-900 text-white border-slate-900 shadow-sm'
                : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-50'
            }`}
          >
            {m.label}
          </button>
        ))}
      </div>

      {/* Filter Toolbar */}
      <div className="bg-white rounded-2xl border border-slate-200 shadow-sm p-4 flex flex-wrap items-end gap-3 text-xs">
        {mode === 'ledger-book' && (
          <>
            <div>
              <label className="block font-bold text-slate-600 mb-1">Account Group</label>
              <select
                value={groupFilter}
                onChange={(e) => {
                  const g = e.target.value;
                  setGroupFilter(g);
                  const first = g === 'All' ? accounts[0] : accounts.find((a) => a.group === g);
                  if (first) setSelectedCode(first.code);
                }}
                className="px-3 py-1.5 border border-slate-300 rounded-lg bg-white font-semibold"
              >
                <option value="All">All Groups</option>
                {GROUPS.map((g) => (
                  <option key={g} value={g}>{g}</option>
                ))}
              </select>
            </div>
            <div>
              <label className="block font-bold text-slate-600 mb-1">Account</label>
              <select
                value={selectedCode}
                onChange={(e) => setSelectedCode(e.target.value)}
                className="px-3 py-1.5 border border-slate-300 rounded-lg bg-white font-bold min-w-[220px]"
              >
                {ledgerFilteredAccounts.map((a) => (
                  <option key={a.code} value={a.code}>{a.code} — {a.name}</option>
                ))}
              </select>
            </div>
            <div>
              <label className="block font-bold text-slate-600 mb-1">Type</label>
              <select value={txTypeFilter} onChange={(e) => setTxTypeFilter(e.target.value)} className="px-3 py-1.5 border border-slate-300 rounded-lg bg-white">
                <option value="All">All Types</option>
                <option value="Fee">Fee Billed</option>
                <option value="Receipt">Fee Receipt</option>
                <option value="Bank">Bank</option>
                <option value="Payroll">Payroll</option>
                <option value="POS">Book POS</option>
                <option value="Journal">Journal</option>
              </select>
            </div>
          </>
        )}

        <div>
          <label className="block font-bold text-slate-600 mb-1">Period Preset</label>
          <select value={datePreset} onChange={(e) => applyPreset(e.target.value as any)} className="px-3 py-1.5 border border-slate-300 rounded-lg bg-white">
            <option value="all">All Time</option>
            <option value="today">Today</option>
            <option value="month">This Month</option>
            <option value="fy">Fiscal Year</option>
            <option value="custom">Custom</option>
          </select>
        </div>
        {mode !== 'simple-trial-balance' && (
          <div>
            <label className="block font-bold text-slate-600 mb-1">From Date</label>
            <input type="date" value={dateFrom} onChange={(e) => { setDatePreset('custom'); setDateFrom(e.target.value); }} className="px-2.5 py-1.5 border border-slate-300 rounded-lg" />
          </div>
        )}
        <div>
          <label className="block font-bold text-slate-600 mb-1">{mode === 'simple-trial-balance' ? 'As of Date' : 'To Date'}</label>
          <input type="date" value={dateTo} onChange={(e) => { setDatePreset('custom'); setDateTo(e.target.value); }} className="px-2.5 py-1.5 border border-slate-300 rounded-lg" />
        </div>

        <div className="flex-1 min-w-[200px]">
          <label className="block font-bold text-slate-600 mb-1">Search</label>
          <div className="relative">
            <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-2" />
            <input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder={mode === 'ledger-book' ? 'Voucher #, narration, amount...' : 'Filter account name or code...'}
              className="w-full pl-8 pr-3 py-1.5 border border-slate-300 rounded-lg"
            />
          </div>
        </div>

        {mode !== 'ledger-book' && (
          <div className="flex items-center gap-3 pb-1">
            <label className="flex items-center gap-1.5 font-semibold text-slate-700 cursor-pointer">
              <input type="checkbox" checked={hideZero} onChange={(e) => setHideZero(e.target.checked)} className="rounded border-slate-300" />
              Hide Zero Balances
            </label>
            {mode === 'trial-balance' && (
              <label className="flex items-center gap-1.5 font-semibold text-slate-700 cursor-pointer">
                <input type="checkbox" checked={groupByCategory} onChange={(e) => setGroupByCategory(e.target.checked)} className="rounded border-slate-300" />
                Group by Category
              </label>
            )}
          </div>
        )}
      </div>

      {loading ? (
        <div className="bg-white rounded-2xl border border-slate-200 p-8 text-center text-xs text-slate-500">
          Compiling double-entry ledger from school.db...
        </div>
      ) : mode === 'ledger-book' ? (
        <>
          {/* LEDGER BOOK SUMMARY CARDS */}
          <div className="grid grid-cols-2 md:grid-cols-4 gap-3 text-xs">
            <div className="bg-white rounded-2xl border border-slate-200 p-3.5 shadow-sm">
              <div className="text-slate-500 font-semibold">Opening Balance</div>
              <div className="text-base font-extrabold font-mono text-slate-900 mt-0.5">{fmtDrCr(ledgerData.openingNet)}</div>
            </div>
            <div className="bg-white rounded-2xl border border-emerald-200 p-3.5 shadow-sm">
              <div className="text-emerald-700 font-semibold">Total Debits</div>
              <div className="text-base font-extrabold font-mono text-emerald-800 mt-0.5">Rs. {ledgerData.periodDebits.toLocaleString()}</div>
            </div>
            <div className="bg-white rounded-2xl border border-red-200 p-3.5 shadow-sm">
              <div className="text-red-700 font-semibold">Total Credits</div>
              <div className="text-base font-extrabold font-mono text-red-800 mt-0.5">Rs. {ledgerData.periodCredits.toLocaleString()}</div>
            </div>
            <div className="bg-white rounded-2xl border border-blue-200 p-3.5 shadow-sm">
              <div className="text-blue-700 font-semibold">Closing Balance</div>
              <div className="text-base font-extrabold font-mono text-blue-900 mt-0.5">{fmtDrCr(ledgerData.closingNet)}</div>
            </div>
          </div>

          <div className="bg-white rounded-2xl border border-slate-200 shadow-sm overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-xs">
                <thead className="bg-slate-50 border-b border-slate-200 text-slate-600 uppercase text-[11px]">
                  <tr>
                    <th className="px-3 py-2.5 text-left">Date</th>
                    <th className="px-3 py-2.5 text-left">Voucher / Ref #</th>
                    <th className="px-3 py-2.5 text-left">Description / Narration</th>
                    <th className="px-3 py-2.5 text-left">Counter-Account</th>
                    <th className="px-3 py-2.5 text-right">Debit (Rs.)</th>
                    <th className="px-3 py-2.5 text-right">Credit (Rs.)</th>
                    <th className="px-3 py-2.5 text-right">Running Balance</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {ledgerData.rows.length === 0 ? (
                    <tr><td colSpan={7} className="px-4 py-8 text-center text-slate-400">No ledger transactions found for this account &amp; filter.</td></tr>
                  ) : (
                    ledgerData.rows.map((r) => (
                      <tr key={r.id} onClick={() => setVoucherModal(r)} className="hover:bg-blue-50/50 cursor-pointer">
                        <td className="px-3 py-2 font-mono whitespace-nowrap">{r.date}</td>
                        <td className="px-3 py-2 font-mono font-semibold text-blue-700">{r.voucherNo}</td>
                        <td className="px-3 py-2 text-slate-800">{r.narration}</td>
                        <td className="px-3 py-2 text-slate-600">{r.counterName}</td>
                        <td className="px-3 py-2 text-right font-mono font-bold text-emerald-700">{r.side === 'Dr' ? r.amount.toLocaleString() : ''}</td>
                        <td className="px-3 py-2 text-right font-mono font-bold text-red-700">{r.side === 'Cr' ? r.amount.toLocaleString() : ''}</td>
                        <td className="px-3 py-2 text-right font-mono font-extrabold text-slate-900">{fmtDrCr(r.runningNet)}</td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </>
      ) : mode === 'trial-balance' ? (
        <>
          {/* BALANCE VERIFICATION BANNER */}
          <div className={`rounded-2xl border px-4 py-3 flex items-center justify-between text-xs font-bold ${isBalanced ? 'bg-emerald-50 border-emerald-200 text-emerald-900' : 'bg-red-50 border-red-200 text-red-900'}`}>
            <div className="flex items-center gap-2">
              {isBalanced ? <CheckCircle2 className="w-4 h-4 text-emerald-600" /> : <AlertTriangle className="w-4 h-4 text-red-600" />}
              <span>
                {isBalanced
                  ? `Balanced (Total Debits = Total Credits: Rs. ${trialTotals.closeDr.toLocaleString()})`
                  : `Out of Balance — Difference: Rs. ${diffAmount.toLocaleString()}`}
              </span>
            </div>
            <span className="text-[11px] font-normal">Click any row to drill down into its Ledger Book</span>
          </div>

          <div className="bg-white rounded-2xl border border-slate-200 shadow-sm overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-xs">
                <thead className="bg-slate-50 border-b border-slate-200 text-slate-700 uppercase text-[11px]">
                  <tr>
                    <th rowSpan={2} className="px-3 py-2 text-left border-r border-slate-200">Code &amp; Account Name</th>
                    <th colSpan={2} className="px-3 py-1.5 text-center border-r border-slate-200">Opening Balance</th>
                    <th colSpan={2} className="px-3 py-1.5 text-center border-r border-slate-200">Period Activity</th>
                    <th colSpan={2} className="px-3 py-1.5 text-center">Closing Balance</th>
                  </tr>
                  <tr className="border-t border-slate-200">
                    <th className="px-3 py-1.5 text-right border-r border-slate-100">Debit</th>
                    <th className="px-3 py-1.5 text-right border-r border-slate-200">Credit</th>
                    <th className="px-3 py-1.5 text-right border-r border-slate-100">Debit</th>
                    <th className="px-3 py-1.5 text-right border-r border-slate-200">Credit</th>
                    <th className="px-3 py-1.5 text-right border-r border-slate-100">Debit</th>
                    <th className="px-3 py-1.5 text-right">Credit</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {(groupByCategory ? GROUPS : ['All' as const]).map((grp) => {
                    const sub = grp === 'All' ? trialRows : trialRows.filter((r) => r.account.group === grp);
                    if (sub.length === 0) return null;
                    return (
                      <React.Fragment key={grp}>
                        {grp !== 'All' && (
                          <tr className="bg-slate-100/80 font-extrabold text-slate-800 text-[11px] uppercase">
                            <td colSpan={7} className="px-3 py-1.5">{grp}</td>
                          </tr>
                        )}
                        {sub.map((r) => (
                          <tr key={r.account.code} onClick={() => drillToLedger(r.account.code)} className="hover:bg-blue-50/50 cursor-pointer">
                            <td className="px-3 py-2 font-semibold text-slate-900 border-r border-slate-100">
                              <span className="font-mono text-slate-500 mr-2">{r.account.code}</span>
                              {r.account.name}
                            </td>
                            <td className="px-3 py-2 text-right font-mono">{r.openDr ? r.openDr.toLocaleString() : '—'}</td>
                            <td className="px-3 py-2 text-right font-mono border-r border-slate-100">{r.openCr ? r.openCr.toLocaleString() : '—'}</td>
                            <td className="px-3 py-2 text-right font-mono text-emerald-700">{r.movDr ? r.movDr.toLocaleString() : '—'}</td>
                            <td className="px-3 py-2 text-right font-mono text-red-700 border-r border-slate-100">{r.movCr ? r.movCr.toLocaleString() : '—'}</td>
                            <td className="px-3 py-2 text-right font-mono font-bold text-slate-900">{r.closeDr ? r.closeDr.toLocaleString() : '—'}</td>
                            <td className="px-3 py-2 text-right font-mono font-bold text-slate-900">{r.closeCr ? r.closeCr.toLocaleString() : '—'}</td>
                          </tr>
                        ))}
                      </React.Fragment>
                    );
                  })}
                </tbody>
                <tfoot className="bg-slate-900 text-white font-extrabold">
                  <tr>
                    <td className="px-3 py-2.5">Grand Totals</td>
                    <td className="px-3 py-2.5 text-right font-mono">{trialTotals.openDr.toLocaleString()}</td>
                    <td className="px-3 py-2.5 text-right font-mono">{trialTotals.openCr.toLocaleString()}</td>
                    <td className="px-3 py-2.5 text-right font-mono">{trialTotals.movDr.toLocaleString()}</td>
                    <td className="px-3 py-2.5 text-right font-mono">{trialTotals.movCr.toLocaleString()}</td>
                    <td className="px-3 py-2.5 text-right font-mono">{trialTotals.closeDr.toLocaleString()}</td>
                    <td className="px-3 py-2.5 text-right font-mono">{trialTotals.closeCr.toLocaleString()}</td>
                  </tr>
                </tfoot>
              </table>
            </div>
          </div>
        </>
      ) : (
        /* MODULE 3: SIMPLE TRIAL BALANCE */
        <>
          <div className="grid grid-cols-2 md:grid-cols-4 gap-3 text-xs">
            <div className="bg-white rounded-2xl border border-slate-200 p-3.5 shadow-sm">
              <div className="text-slate-500 font-semibold">Active Accounts</div>
              <div className="text-base font-extrabold font-mono text-slate-900 mt-0.5">{trialRows.length}</div>
            </div>
            <div className="bg-white rounded-2xl border border-emerald-200 p-3.5 shadow-sm">
              <div className="text-emerald-700 font-semibold">Total Debits</div>
              <div className="text-base font-extrabold font-mono text-emerald-800 mt-0.5">Rs. {trialTotals.closeDr.toLocaleString()}</div>
            </div>
            <div className="bg-white rounded-2xl border border-blue-200 p-3.5 shadow-sm">
              <div className="text-blue-700 font-semibold">Total Credits</div>
              <div className="text-base font-extrabold font-mono text-blue-900 mt-0.5">Rs. {trialTotals.closeCr.toLocaleString()}</div>
            </div>
            <div className={`rounded-2xl border p-3.5 shadow-sm ${isBalanced ? 'bg-emerald-50 border-emerald-200 text-emerald-800' : 'bg-red-50 border-red-200 text-red-800'}`}>
              <div className="font-semibold">Balance Match</div>
              <div className="text-base font-extrabold mt-0.5">{isBalanced ? 'Balanced (Dr = Cr)' : `Diff: Rs. ${diffAmount.toLocaleString()}`}</div>
            </div>
          </div>

          <div className="bg-white rounded-2xl border border-slate-200 shadow-sm overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-xs">
                <thead className="bg-slate-50 border-b border-slate-200 text-slate-700 uppercase text-[11px]">
                  <tr>
                    <th className="px-4 py-3 text-left">Account Name</th>
                    <th className="px-4 py-3 text-right">Net Debit (Rs.)</th>
                    <th className="px-4 py-3 text-right">Net Credit (Rs.)</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {trialRows.map((r) => (
                    <tr key={r.account.code} onClick={() => drillToLedger(r.account.code)} className="hover:bg-blue-50/50 cursor-pointer">
                      <td className="px-4 py-2.5 font-semibold text-slate-900">
                        <span className="font-mono text-slate-400 mr-2">{r.account.code}</span>
                        {r.account.name}
                      </td>
                      <td className="px-4 py-2.5 text-right font-mono font-bold text-emerald-700">{r.closeDr ? `Rs. ${r.closeDr.toLocaleString()}` : '—'}</td>
                      <td className="px-4 py-2.5 text-right font-mono font-bold text-blue-800">{r.closeCr ? `Rs. ${r.closeCr.toLocaleString()}` : '—'}</td>
                    </tr>
                  ))}
                </tbody>
                <tfoot className="bg-slate-900 text-white font-extrabold">
                  <tr>
                    <td className="px-4 py-3">Grand Totals</td>
                    <td className="px-4 py-3 text-right font-mono">Rs. {trialTotals.closeDr.toLocaleString()}</td>
                    <td className="px-4 py-3 text-right font-mono">Rs. {trialTotals.closeCr.toLocaleString()}</td>
                  </tr>
                </tfoot>
              </table>
            </div>
          </div>
        </>
      )}

      {/* VOUCHER DETAILS MODAL */}
      {voucherModal && (
        <div className="fixed inset-0 bg-slate-900/50 flex items-center justify-center z-50 p-4">
          <div className="bg-white rounded-2xl border border-slate-200 shadow-2xl w-full max-w-md p-5 space-y-3 text-xs">
            <div className="flex items-center justify-between border-b border-slate-200 pb-2">
              <h3 className="font-extrabold text-sm text-slate-900">Voucher Details — {voucherModal.voucherNo}</h3>
              <button type="button" onClick={() => setVoucherModal(null)} className="text-slate-400 hover:text-slate-700"><X className="w-4 h-4" /></button>
            </div>
            <div className="space-y-1.5 bg-slate-50 border border-slate-200 rounded-xl p-3">
              <div><strong>Date:</strong> <span className="font-mono">{voucherModal.date}</span></div>
              <div><strong>Type:</strong> {voucherModal.txType}</div>
              <div><strong>Debit Account:</strong> {accMap.get(voucherModal.debitCode)?.name || voucherModal.debitCode}</div>
              <div><strong>Credit Account:</strong> {accMap.get(voucherModal.creditCode)?.name || voucherModal.creditCode}</div>
              <div><strong>Amount:</strong> <span className="font-mono font-bold text-emerald-700">Rs. {voucherModal.amount.toLocaleString()}</span></div>
              <div><strong>Narration:</strong> {voucherModal.narration}</div>
              <div><strong>Posted By:</strong> {voucherModal.actor}</div>
            </div>
            <div className="flex justify-end gap-2 pt-2 border-t border-slate-200">
              {voucherModal.txType === 'Journal' && !voucherModal.reversed && (
                <button
                  type="button"
                  onClick={() => handleReverseJournal(voucherModal)}
                  className="px-3.5 py-1.5 bg-amber-600 hover:bg-amber-700 text-white rounded-xl font-bold flex items-center gap-1"
                >
                  <RotateCcw className="w-3.5 h-3.5" /> Reverse Voucher
                </button>
              )}
              <button type="button" onClick={() => setVoucherModal(null)} className="px-4 py-1.5 bg-slate-900 text-white rounded-xl font-bold">Close</button>
            </div>
          </div>
        </div>
      )}

      {/* NEW MANUAL JOURNAL VOUCHER MODAL */}
      {newJournalModal && (
        <div className="fixed inset-0 bg-slate-900/50 flex items-center justify-center z-50 p-4">
          <form onSubmit={handleCreateJournal} className="bg-white rounded-2xl border border-slate-200 shadow-2xl w-full max-w-md p-5 space-y-3 text-xs">
            <div className="flex items-center justify-between border-b border-slate-200 pb-2">
              <h3 className="font-extrabold text-sm text-slate-900">New Double-Entry Journal Voucher</h3>
              <button type="button" onClick={() => setNewJournalModal(null)} className="text-slate-400 hover:text-slate-700"><X className="w-4 h-4" /></button>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block font-bold text-slate-700 mb-1">Date</label>
                <input type="date" value={newJournalModal.date} onChange={(e) => setNewJournalModal({ ...newJournalModal, date: e.target.value })} className="w-full px-3 py-1.5 border border-slate-300 rounded-lg" />
              </div>
              <div>
                <label className="block font-bold text-slate-700 mb-1">Amount (Rs.) *</label>
                <input required type="number" min="1" value={newJournalModal.amount} onChange={(e) => setNewJournalModal({ ...newJournalModal, amount: e.target.value })} className="w-full px-3 py-1.5 border border-slate-300 rounded-lg font-mono font-bold" />
              </div>
              <div className="col-span-2">
                <label className="block font-bold text-slate-700 mb-1">Debit Account (Dr)</label>
                <select value={newJournalModal.debitCode} onChange={(e) => setNewJournalModal({ ...newJournalModal, debitCode: e.target.value })} className="w-full px-3 py-1.5 border border-slate-300 rounded-lg bg-white font-semibold">
                  {accounts.map((a) => <option key={a.code} value={a.code}>{a.code} — {a.name}</option>)}
                </select>
              </div>
              <div className="col-span-2">
                <label className="block font-bold text-slate-700 mb-1">Credit Account (Cr)</label>
                <select value={newJournalModal.creditCode} onChange={(e) => setNewJournalModal({ ...newJournalModal, creditCode: e.target.value })} className="w-full px-3 py-1.5 border border-slate-300 rounded-lg bg-white font-semibold">
                  {accounts.map((a) => <option key={a.code} value={a.code}>{a.code} — {a.name}</option>)}
                </select>
              </div>
              <div className="col-span-2">
                <label className="block font-bold text-slate-700 mb-1">Narration / Purpose *</label>
                <input required value={newJournalModal.narration} onChange={(e) => setNewJournalModal({ ...newJournalModal, narration: e.target.value })} placeholder="e.g. Electricity Bill Paid / Stationery Purchase" className="w-full px-3 py-1.5 border border-slate-300 rounded-lg" />
              </div>
            </div>
            <div className="flex justify-end gap-2 pt-2 border-t border-slate-200">
              <button type="button" onClick={() => setNewJournalModal(null)} className="px-4 py-1.5 border border-slate-300 rounded-xl font-bold">Cancel</button>
              <button type="submit" className="px-5 py-1.5 bg-indigo-600 hover:bg-indigo-700 text-white rounded-xl font-bold">Post Voucher</button>
            </div>
          </form>
        </div>
      )}

      {healthModalOpen && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl border border-slate-300 shadow-2xl w-full max-w-4xl max-h-[88vh] flex flex-col overflow-hidden">
            <div className="px-5 py-3 bg-slate-900 text-white flex items-center justify-between">
              <div>
                <h3 className="text-sm font-bold flex items-center gap-2">
                  <Scale className="w-4 h-4 text-amber-400" /> Financial Health Check (Read-Only Reconciliation)
                </h3>
                <p className="text-[11px] text-slate-300">Audits bills, receipts, balances, carry-forwards &amp; payroll without modifying records</p>
              </div>
              <button onClick={() => setHealthModalOpen(false)} className="p-1 hover:bg-slate-700 rounded-lg"><X className="w-4 h-4" /></button>
            </div>
            <div className="flex-1 overflow-y-auto p-5 space-y-4 text-xs">
              {healthLoading ? (
                <div className="py-10 text-center text-slate-500 font-bold">Running reconciliation checks...</div>
              ) : healthReport ? (
                <>
                  <div className={`p-3 rounded-xl border flex flex-wrap items-center justify-between gap-2 ${
                    healthReport.overallStatus === 'GREEN' ? 'bg-emerald-50 border-emerald-300 text-emerald-900' :
                    healthReport.overallStatus === 'AMBER' ? 'bg-amber-50 border-amber-300 text-amber-900' :
                    'bg-rose-50 border-rose-300 text-rose-900'
                  }`}>
                    <div className="font-extrabold text-sm">
                      Status: {healthReport.overallStatus} — {
                        healthReport.overallStatus === 'GREEN' ? 'Verified and reconciled (0 issues).' :
                        healthReport.overallStatus === 'AMBER' ? `${healthReport.amberCount} item(s) require review.` :
                        `${healthReport.redCount} financial discrepancy(ies) detected!`
                      }
                    </div>
                    <div className="flex gap-2">
                      <button type="button" onClick={runHealthCheck} className="px-3 py-1 bg-white border border-slate-300 rounded-lg font-bold">Re-run</button>
                      <button type="button" onClick={exportHealthAuditCsv} className="px-3 py-1 bg-slate-800 text-white rounded-lg font-bold">Export Audit Report</button>
                    </div>
                  </div>
                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                    <div className="bg-slate-50 border border-slate-200 rounded-lg p-2.5">
                      <div className="text-[10px] text-slate-500">Active Bills</div>
                      <div className="text-base font-extrabold">{healthReport.summary.totalActiveBills.toLocaleString()}</div>
                    </div>
                    <div className="bg-slate-50 border border-slate-200 rounded-lg p-2.5">
                      <div className="text-[10px] text-slate-500">Total Billed</div>
                      <div className="text-base font-extrabold font-mono">Rs. {healthReport.summary.totalBilled.toLocaleString()}</div>
                    </div>
                    <div className="bg-emerald-50 border border-emerald-200 rounded-lg p-2.5">
                      <div className="text-[10px] text-emerald-700">Total Collected (Tx)</div>
                      <div className="text-base font-extrabold font-mono text-emerald-800">Rs. {healthReport.summary.totalCollectedTx.toLocaleString()}</div>
                    </div>
                    <div className="bg-rose-50 border border-rose-200 rounded-lg p-2.5">
                      <div className="text-[10px] text-rose-700">Total Outstanding</div>
                      <div className="text-base font-extrabold font-mono text-rose-800">Rs. {healthReport.summary.totalOutstanding.toLocaleString()}</div>
                    </div>
                  </div>
                  {healthReport.issues.length > 0 && (
                    <div className="border border-slate-300 rounded-xl overflow-hidden">
                      <table className="w-full text-left border-collapse text-[11px]">
                        <thead className="bg-slate-100 border-b border-slate-300">
                          <tr>
                            <th className="px-2 py-1.5">Severity</th>
                            <th className="px-2 py-1.5">Module</th>
                            <th className="px-2 py-1.5">Record</th>
                            <th className="px-2 py-1.5 text-right">Expected</th>
                            <th className="px-2 py-1.5 text-right">Actual</th>
                            <th className="px-2 py-1.5 text-right">Diff</th>
                            <th className="px-2 py-1.5">Reason &amp; Action</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-200">
                          {healthReport.issues.map((iss, idx) => (
                            <tr key={idx}>
                              <td className={`px-2 py-1 font-extrabold ${iss.severity === 'RED' ? 'text-rose-700' : 'text-amber-700'}`}>{iss.severity}</td>
                              <td className="px-2 py-1 font-semibold">{iss.module}</td>
                              <td className="px-2 py-1">{iss.recordRef}</td>
                              <td className="px-2 py-1 text-right font-mono">{iss.expectedAmount.toLocaleString()}</td>
                              <td className="px-2 py-1 text-right font-mono">{iss.actualAmount.toLocaleString()}</td>
                              <td className="px-2 py-1 text-right font-mono font-bold">{iss.difference.toLocaleString()}</td>
                              <td className="px-2 py-1">{iss.reason} — <span className="text-slate-500">{iss.recommendedAction}</span></td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  )}
                </>
              ) : null}
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

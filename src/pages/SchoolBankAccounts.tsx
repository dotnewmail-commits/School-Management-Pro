import React, { useEffect, useMemo, useState } from 'react';
import {
  ArrowDownLeft,
  ArrowLeft,
  ArrowUpRight,
  CheckCircle2,
  Edit3,
  Eye,
  EyeOff,
  History,
  Landmark,
  Plus,
  Printer,
  RotateCcw,
  Scale,
  ShieldCheck,
  X,
} from 'lucide-react';
import {
  BankTransaction,
  SchoolBankAccount,
  SchoolBankStore,
  computeAccountBalance,
  loadBankStore,
  maskAccountNumber,
  saveBankStore,
} from '../utils/bankAccountsStore';
import { PageSetupBar, PrintPaperSize } from '../components/PageSetupBar';
import { OfficialSignature, useSchoolBranding } from '../components/OfficialSignature';
import { showToast } from '../utils/toast';

interface Props {
  onBack: () => void;
}

type TabId = 'accounts' | 'history' | 'reconcile' | 'audit';

export const SchoolBankAccounts: React.FC<Props> = ({ onBack }) => {
  const branding = useSchoolBranding();
  const currentUser = branding?.admin_name || 'Admin';

  const [store, setStore] = useState<SchoolBankStore>({ accounts: [], transactions: [], audit: [] });
  const [loading, setLoading] = useState(true);
  const [tab, setTab] = useState<TabId>('accounts');
  const [revealIds, setRevealIds] = useState<Record<string, boolean>>({});
  const [printMode, setPrintMode] = useState(false);
  const [paperSize, setPaperSize] = useState<PrintPaperSize>('A4 portrait');

  // Add / Edit Account modal
  const [accountModal, setAccountModal] = useState<Partial<SchoolBankAccount> | null>(null);

  // Manual Transaction modal
  const [txModal, setTxModal] = useState<{
    accountId: string;
    date: string;
    type: 'IN' | 'OUT';
    amount: string;
    category: BankTransaction['category'];
    reference: string;
    description: string;
  } | null>(null);

  // History filters
  const [histAccId, setHistAccId] = useState('ALL');
  const [histFrom, setHistFrom] = useState('');
  const [histTo, setHistTo] = useState('');
  const [histType, setHistType] = useState<'ALL' | 'IN' | 'OUT'>('ALL');
  const [histSearch, setHistSearch] = useState('');

  // Reconciliation state
  const [recAccId, setRecAccId] = useState('');
  const [recDate, setRecDate] = useState(new Date().toISOString().slice(0, 10));
  const [recStmtBalance, setRecStmtBalance] = useState('');

  const reload = async () => {
    setLoading(true);
    try {
      const s = await loadBankStore();
      setStore(s);
      if (!recAccId && s.accounts[0]?.id) {
        setRecAccId(s.accounts[0].id);
      }
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    reload();
  }, []);

  const persist = async (next: SchoolBankStore) => {
    setStore(next);
    await saveBankStore(next);
  };

  const totalSchoolBankBalance = useMemo(
    () => store.accounts.reduce((sum, a) => sum + computeAccountBalance(a, store.transactions), 0),
    [store]
  );

  // Sorted transactions + running balance (oldest -> newest)
  const historyRows = useMemo(() => {
    const sorted = [...store.transactions].sort(
      (a, b) => a.date.localeCompare(b.date) || a.createdAt.localeCompare(b.createdAt)
    );
    const runningByAcc: Record<string, number> = {};
    for (const a of store.accounts) runningByAcc[a.id] = Number(a.openingBalance) || 0;

    const withBal = sorted.map((t) => {
      const prev = runningByAcc[t.accountId] ?? 0;
      const next = prev + (t.type === 'IN' ? Number(t.amount) || 0 : -(Number(t.amount) || 0));
      runningByAcc[t.accountId] = next;
      return { ...t, runningBalance: next };
    });

    const q = histSearch.trim().toLowerCase();
    return withBal
      .filter((t) => {
        if (histAccId !== 'ALL' && t.accountId !== histAccId) return false;
        if (histType !== 'ALL' && t.type !== histType) return false;
        if (histFrom && t.date < histFrom) return false;
        if (histTo && t.date > histTo) return false;
        if (q) {
          const hay = `${t.reference} ${t.description} ${t.category} ${t.amount} ${t.sourceRef}`.toLowerCase();
          if (!hay.includes(q)) return false;
        }
        return true;
      })
      .reverse();
  }, [store, histAccId, histType, histFrom, histTo, histSearch]);

  const handleSaveAccount = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!accountModal) return;
    const nickname = String(accountModal.nickname || '').trim();
    const accountTitle = String(accountModal.accountTitle || '').trim();
    const bankName = String(accountModal.bankName || '').trim();
    const accountNumber = String(accountModal.accountNumber || '').trim();
    if (!nickname || !accountTitle || !bankName || !accountNumber) {
      showToast('Nickname, Account Title, Bank Name, and Account No./IBAN are required.', 'error');
      return;
    }

    const now = new Date().toISOString();
    const isEdit = Boolean(accountModal.id);
    const nextAcc: SchoolBankAccount = {
      id: accountModal.id || `acc_${Date.now()}`,
      nickname,
      accountTitle,
      bankName,
      branch: String(accountModal.branch || '').trim(),
      accountNumber,
      iban: String(accountModal.iban || '').trim(),
      openingBalance: Number(accountModal.openingBalance) || 0,
      openingDate: accountModal.openingDate || now.slice(0, 10),
      linkedLedger: String(accountModal.linkedLedger || 'Cash & Bank').trim(),
      lastReconciledDate: accountModal.lastReconciledDate || '',
      lastReconciledBalance: Number(accountModal.lastReconciledBalance) || 0,
      updatedBy: currentUser,
      updatedAt: now,
    };

    const nextAccounts = isEdit
      ? store.accounts.map((a) => (a.id === nextAcc.id ? nextAcc : a))
      : [...store.accounts, nextAcc];

    await persist({
      ...store,
      accounts: nextAccounts,
      audit: [
        {
          id: `aud_${Date.now()}`,
          at: now,
          user: currentUser,
          action: `${isEdit ? 'Updated' : 'Added'} school bank account "${nickname}" (${bankName})`,
        },
        ...store.audit,
      ],
    });
    if (!recAccId) setRecAccId(nextAcc.id);
    setAccountModal(null);
    showToast(`Bank account "${nickname}" saved!`, 'success');
  };

  const handleSaveManualTx = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!txModal) return;
    const amt = Number(txModal.amount);
    if (!amt || amt <= 0) {
      showToast('Enter a valid amount greater than 0.', 'error');
      return;
    }
    const acc = store.accounts.find((a) => a.id === txModal.accountId);
    const now = new Date().toISOString();
    const tx: BankTransaction = {
      id: `btx_${Date.now()}`,
      accountId: txModal.accountId,
      date: txModal.date || now.slice(0, 10),
      type: txModal.type,
      amount: amt,
      category: txModal.category,
      reference: txModal.reference.trim() || `MAN-${Date.now().toString().slice(-5)}`,
      description: txModal.description.trim() || `${txModal.category}`,
      sourceType: 'manual',
      sourceRef: 'Manual Entry',
      reconciled: false,
      createdBy: currentUser,
      createdAt: now,
    };
    await persist({
      ...store,
      transactions: [...store.transactions, tx],
      audit: [
        {
          id: `aud_${Date.now()}`,
          at: now,
          user: currentUser,
          action: `Recorded ${tx.type === 'IN' ? 'Deposit' : 'Withdrawal'} of Rs. ${amt.toLocaleString()} in ${acc?.nickname || 'Account'} (Ref: ${tx.reference})`,
        },
        ...store.audit,
      ],
    });
    setTxModal(null);
    showToast('Bank transaction recorded!', 'success');
  };

  const handleReverseTx = async (tx: BankTransaction) => {
    if (tx.reversed) return;
    if (!confirm(`Reverse this ${tx.type === 'IN' ? 'Deposit' : 'Withdrawal'} of Rs. ${tx.amount.toLocaleString()} (Ref: ${tx.reference})?`)) return;
    const now = new Date().toISOString();
    const revTx: BankTransaction = {
      id: `btx_rev_${Date.now()}`,
      accountId: tx.accountId,
      date: now.slice(0, 10),
      type: tx.type === 'IN' ? 'OUT' : 'IN',
      amount: tx.amount,
      category: 'Reversal',
      reference: `REV-${tx.reference}`,
      description: `Reversal of ${tx.description}`,
      sourceType: 'manual',
      sourceRef: `Reversed ${tx.reference}`,
      reconciled: false,
      createdBy: currentUser,
      createdAt: now,
    };
    const nextTxs = store.transactions.map((t) => (t.id === tx.id ? { ...t, reversed: true } : t));
    nextTxs.push(revTx);
    await persist({
      ...store,
      transactions: nextTxs,
      audit: [
        {
          id: `aud_${Date.now()}`,
          at: now,
          user: currentUser,
          action: `Reversed transaction Ref "${tx.reference}" (Rs. ${tx.amount.toLocaleString()})`,
        },
        ...store.audit,
      ],
    });
    showToast('Reversal entry posted & logged in audit history.', 'success');
  };

  const recAccount = store.accounts.find((a) => a.id === recAccId) || store.accounts[0];
  const recTxs = useMemo(
    () =>
      store.transactions
        .filter((t) => recAccount && t.accountId === recAccount.id && (!recDate || t.date <= recDate))
        .sort((a, b) => a.date.localeCompare(b.date)),
    [store.transactions, recAccount, recDate]
  );

  const toggleReconcileTx = async (txId: string) => {
    const nextTxs = store.transactions.map((t) =>
      t.id === txId
        ? { ...t, reconciled: !t.reconciled, reconciledDate: !t.reconciled ? recDate : '' }
        : t
    );
    await persist({ ...store, transactions: nextTxs });
  };

  const recMetrics = useMemo(() => {
    if (!recAccount) return { bookBal: 0, clearedBal: 0, outstandingIn: 0, outstandingOut: 0, diff: 0 };
    const opening = Number(recAccount.openingBalance) || 0;
    let bookBal = opening;
    let clearedBal = opening;
    let outstandingIn = 0;
    let outstandingOut = 0;
    for (const t of recTxs) {
      const amt = Number(t.amount) || 0;
      bookBal += t.type === 'IN' ? amt : -amt;
      if (t.reconciled) {
        clearedBal += t.type === 'IN' ? amt : -amt;
      } else if (t.type === 'IN') {
        outstandingIn += amt;
      } else {
        outstandingOut += amt;
      }
    }
    const stmt = Number(recStmtBalance) || 0;
    const diff = stmt - clearedBal;
    return { bookBal, clearedBal, outstandingIn, outstandingOut, diff };
  }, [recAccount, recTxs, recStmtBalance]);

  const handleSaveReconciliation = async () => {
    if (!recAccount) return;
    const stmt = Number(recStmtBalance);
    if (Number.isNaN(stmt)) {
      showToast('Enter the closing balance from your bank statement.', 'error');
      return;
    }
    const now = new Date().toISOString();
    const nextAccounts = store.accounts.map((a) =>
      a.id === recAccount.id
        ? { ...a, lastReconciledDate: recDate, lastReconciledBalance: stmt, updatedBy: currentUser, updatedAt: now }
        : a
    );
    await persist({
      ...store,
      accounts: nextAccounts,
      audit: [
        {
          id: `aud_${Date.now()}`,
          at: now,
          user: currentUser,
          action: `Reconciled "${recAccount.nickname}" as of ${recDate} (Statement: Rs. ${stmt.toLocaleString()}, Diff: Rs. ${recMetrics.diff.toLocaleString()})`,
        },
        ...store.audit,
      ],
    });
    showToast(`Reconciliation saved for ${recAccount.nickname}!`, 'success');
  };

  if (printMode) {
    const accMap = new Map(store.accounts.map((a) => [a.id, a]));
    return (
      <div className="space-y-3 p-3 bg-slate-100 h-full overflow-y-auto print:h-auto print:overflow-visible print:p-0 print:bg-white">
        <PageSetupBar
          title="School Bank Accounts Ledger"
          documentTitle={`School Bank Accounts Ledger - ${new Date().toISOString().slice(0, 10)}`}
          defaultSize={paperSize}
          onSizeChange={setPaperSize}
          onClose={() => setPrintMode(false)}
        />
        <div className="print-sheet bg-white mx-auto p-6 border border-slate-300 shadow-sm text-black text-[11px]" style={{ maxWidth: '820px' }}>
          <div className="text-center border-b-2 border-black pb-2 mb-3">
            <div className="text-lg font-extrabold">{branding?.school_name || 'School Management Pro'}</div>
            <div className="text-xs font-semibold">{branding?.address}</div>
            <div className="text-xs font-bold uppercase mt-1">School Bank Accounts &amp; Ledger Statement</div>
          </div>
          <table className="w-full border-collapse border border-black mb-4 text-[10px]">
            <thead>
              <tr className="bg-slate-100 font-bold">
                <th className="border border-black p-1 text-left">Account Nickname</th>
                <th className="border border-black p-1 text-left">Bank &amp; Branch</th>
                <th className="border border-black p-1 text-center">Account No.</th>
                <th className="border border-black p-1 text-right">Ledger Balance</th>
                <th className="border border-black p-1 text-center">Last Reconciled</th>
              </tr>
            </thead>
            <tbody>
              {store.accounts.map((a) => (
                <tr key={a.id}>
                  <td className="border border-black p-1 font-bold">{a.nickname}</td>
                  <td className="border border-black p-1">{a.bankName}{a.branch ? ` (${a.branch})` : ''}</td>
                  <td className="border border-black p-1 text-center font-mono">{maskAccountNumber(a.accountNumber)}</td>
                  <td className="border border-black p-1 text-right font-mono font-bold">Rs. {computeAccountBalance(a, store.transactions).toLocaleString()}</td>
                  <td className="border border-black p-1 text-center font-mono">{a.lastReconciledDate || '—'}</td>
                </tr>
              ))}
            </tbody>
          </table>
          <table className="w-full border-collapse border border-black text-[9.5px]">
            <thead>
              <tr className="bg-slate-100 font-bold">
                <th className="border border-black p-1 text-center">Date</th>
                <th className="border border-black p-1 text-left">Account</th>
                <th className="border border-black p-1 text-left">Reference</th>
                <th className="border border-black p-1 text-left">Description</th>
                <th className="border border-black p-1 text-right">Money In</th>
                <th className="border border-black p-1 text-right">Money Out</th>
                <th className="border border-black p-1 text-right">Running Bal</th>
              </tr>
            </thead>
            <tbody>
              {historyRows.map((t) => (
                <tr key={t.id}>
                  <td className="border border-black p-1 text-center font-mono">{t.date}</td>
                  <td className="border border-black p-1">{accMap.get(t.accountId)?.nickname || '—'}</td>
                  <td className="border border-black p-1 font-mono">{t.reference}</td>
                  <td className="border border-black p-1">{t.description}</td>
                  <td className="border border-black p-1 text-right font-mono text-emerald-700">{t.type === 'IN' ? t.amount.toLocaleString() : ''}</td>
                  <td className="border border-black p-1 text-right font-mono text-red-700">{t.type === 'OUT' ? t.amount.toLocaleString() : ''}</td>
                  <td className="border border-black p-1 text-right font-mono font-bold">{t.runningBalance.toLocaleString()}</td>
                </tr>
              ))}
            </tbody>
          </table>
          <div className="flex justify-end mt-6">
            <OfficialSignature role="accountant" label={currentUser} showStamp />
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-4">
      {/* Header */}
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
            <Landmark className="w-5 h-5" />
          </div>
          <div>
            <h1 className="text-base font-extrabold text-slate-900">School Bank Accounts</h1>
            <p className="text-xs text-slate-500">
              Manage school bank ledgers, track money in/out, reconcile statements &amp; auto-post fee transfers.
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="px-3 py-1.5 rounded-xl bg-emerald-50 border border-emerald-200 text-xs">
            <span className="text-emerald-700 font-semibold">Total Bank Balance: </span>
            <strong className="font-mono text-emerald-900">Rs. {totalSchoolBankBalance.toLocaleString()}</strong>
          </div>
          <button
            type="button"
            onClick={() => setPrintMode(true)}
            className="px-3.5 py-2 bg-slate-100 hover:bg-slate-200 text-slate-800 border border-slate-300 rounded-xl text-xs font-bold flex items-center gap-1.5"
          >
            <Printer className="w-3.5 h-3.5" /> Print / PDF Ledger
          </button>
          <button
            type="button"
            onClick={() =>
              setTxModal({
                accountId: store.accounts[0]?.id || '',
                date: new Date().toISOString().slice(0, 10),
                type: 'IN',
                amount: '',
                category: 'Manual Deposit',
                reference: '',
                description: '',
              })
            }
            disabled={store.accounts.length === 0}
            className="px-3.5 py-2 bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 text-white rounded-xl text-xs font-bold flex items-center gap-1.5"
          >
            <Plus className="w-3.5 h-3.5" /> Record Transaction
          </button>
          <button
            type="button"
            onClick={() =>
              setAccountModal({
                nickname: '',
                accountTitle: branding?.school_name || '',
                bankName: '',
                branch: '',
                accountNumber: '',
                iban: '',
                openingBalance: 0,
                openingDate: new Date().toISOString().slice(0, 10),
                linkedLedger: 'Tuition & Fee Collection',
              })
            }
            className="px-3.5 py-2 bg-blue-600 hover:bg-blue-700 text-white rounded-xl text-xs font-bold flex items-center gap-1.5"
          >
            <Plus className="w-3.5 h-3.5" /> Add Bank Account
          </button>
        </div>
      </div>

      {/* Sub-navigation tabs */}
      <div className="flex flex-wrap gap-2">
        {[
          { id: 'accounts', label: `Account List (${store.accounts.length})`, icon: Landmark },
          { id: 'history', label: `Transaction History (${store.transactions.length})`, icon: History },
          { id: 'reconcile', label: 'Bank Reconciliation', icon: Scale },
          { id: 'audit', label: `Access & Audit Log (${store.audit.length})`, icon: ShieldCheck },
        ].map((t) => {
          const Icon = t.icon;
          const active = tab === t.id;
          return (
            <button
              key={t.id}
              type="button"
              onClick={() => setTab(t.id as TabId)}
              className={`px-4 py-2 rounded-xl text-xs font-bold flex items-center gap-1.5 border transition ${
                active
                  ? 'bg-slate-900 text-white border-slate-900 shadow-sm'
                  : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-50'
              }`}
            >
              <Icon className="w-3.5 h-3.5" /> {t.label}
            </button>
          );
        })}
      </div>

      {loading ? (
        <div className="bg-white rounded-2xl border border-slate-200 p-8 text-center text-xs text-slate-500">
          Loading school bank accounts...
        </div>
      ) : (
        <>
          {/* TAB 1: ACCOUNT LIST */}
          {tab === 'accounts' && (
            <div className="bg-white rounded-2xl border border-slate-200 shadow-sm overflow-hidden">
              <div className="overflow-x-auto">
                <table className="w-full text-xs">
                  <thead className="bg-slate-50 border-b border-slate-200 text-slate-600 uppercase text-[11px]">
                    <tr>
                      <th className="px-4 py-3 text-left">Nickname</th>
                      <th className="px-4 py-3 text-left">Account Title &amp; Bank</th>
                      <th className="px-4 py-3 text-left">Account / IBAN</th>
                      <th className="px-4 py-3 text-left">Linked Ledger</th>
                      <th className="px-4 py-3 text-right">Ledger Balance</th>
                      <th className="px-4 py-3 text-center">Last Reconciled</th>
                      <th className="px-4 py-3 text-right">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {store.accounts.map((acc) => {
                      const bal = computeAccountBalance(acc, store.transactions);
                      const revealed = !!revealIds[acc.id];
                      return (
                        <tr key={acc.id} className="hover:bg-slate-50">
                          <td className="px-4 py-3 font-extrabold text-slate-900">{acc.nickname}</td>
                          <td className="px-4 py-3">
                            <div className="font-semibold text-slate-800">{acc.accountTitle}</div>
                            <div className="text-[11px] text-slate-500">
                              {acc.bankName}{acc.branch ? ` • ${acc.branch}` : ''}
                            </div>
                          </td>
                          <td className="px-4 py-3 font-mono">
                            <div className="flex items-center gap-1.5">
                              <span>{revealed ? acc.accountNumber : maskAccountNumber(acc.accountNumber)}</span>
                              <button
                                type="button"
                                onClick={() => setRevealIds((r) => ({ ...r, [acc.id]: !r[acc.id] }))}
                                className="text-slate-400 hover:text-slate-700"
                                title={revealed ? 'Mask account number' : 'Reveal account number'}
                              >
                                {revealed ? <EyeOff className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
                              </button>
                            </div>
                            {acc.iban && (
                              <div className="text-[10px] text-slate-400">
                                IBAN: {revealed ? acc.iban : maskAccountNumber(acc.iban)}
                              </div>
                            )}
                          </td>
                          <td className="px-4 py-3 text-slate-600">{acc.linkedLedger}</td>
                          <td className="px-4 py-3 text-right font-mono font-extrabold text-emerald-700">
                            Rs. {bal.toLocaleString()}
                          </td>
                          <td className="px-4 py-3 text-center font-mono text-slate-600">
                            {acc.lastReconciledDate ? (
                              <span className="px-2 py-0.5 rounded-full bg-emerald-50 text-emerald-700 border border-emerald-200 text-[11px]">
                                {acc.lastReconciledDate}
                              </span>
                            ) : (
                              <span className="text-slate-400">Not reconciled</span>
                            )}
                          </td>
                          <td className="px-4 py-3 text-right">
                            <div className="inline-flex items-center gap-1.5">
                              <button
                                type="button"
                                onClick={() => {
                                  setHistAccId(acc.id);
                                  setTab('history');
                                }}
                                className="px-2.5 py-1 bg-slate-100 hover:bg-slate-200 rounded-lg font-semibold text-slate-700"
                              >
                                Ledger
                              </button>
                              <button
                                type="button"
                                onClick={() => setAccountModal({ ...acc })}
                                className="px-2.5 py-1 bg-blue-50 hover:bg-blue-100 text-blue-700 rounded-lg font-semibold flex items-center gap-1"
                              >
                                <Edit3 className="w-3 h-3" /> Edit
                              </button>
                            </div>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          {/* TAB 2: TRANSACTION HISTORY */}
          {tab === 'history' && (
            <div className="bg-white rounded-2xl border border-slate-200 shadow-sm p-4 space-y-3">
              <div className="flex flex-wrap items-end gap-2 text-xs">
                <div>
                  <label className="block font-bold text-slate-600 mb-1">Account</label>
                  <select value={histAccId} onChange={(e) => setHistAccId(e.target.value)} className="px-2.5 py-1.5 border border-slate-300 rounded-lg bg-white">
                    <option value="ALL">All Accounts</option>
                    {store.accounts.map((a) => (
                      <option key={a.id} value={a.id}>{a.nickname}</option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block font-bold text-slate-600 mb-1">Type</label>
                  <select value={histType} onChange={(e) => setHistType(e.target.value as any)} className="px-2.5 py-1.5 border border-slate-300 rounded-lg bg-white">
                    <option value="ALL">All (In &amp; Out)</option>
                    <option value="IN">Money In</option>
                    <option value="OUT">Money Out</option>
                  </select>
                </div>
                <div>
                  <label className="block font-bold text-slate-600 mb-1">From</label>
                  <input type="date" value={histFrom} onChange={(e) => setHistFrom(e.target.value)} className="px-2.5 py-1.5 border border-slate-300 rounded-lg" />
                </div>
                <div>
                  <label className="block font-bold text-slate-600 mb-1">To</label>
                  <input type="date" value={histTo} onChange={(e) => setHistTo(e.target.value)} className="px-2.5 py-1.5 border border-slate-300 rounded-lg" />
                </div>
                <div className="flex-1 min-w-[200px]">
                  <label className="block font-bold text-slate-600 mb-1">Search Reference / Amount / Details</label>
                  <input
                    value={histSearch}
                    onChange={(e) => setHistSearch(e.target.value)}
                    placeholder="Ref #, student name, amount..."
                    className="w-full px-3 py-1.5 border border-slate-300 rounded-lg"
                  />
                </div>
              </div>

              <div className="overflow-x-auto border border-slate-200 rounded-xl">
                <table className="w-full text-xs">
                  <thead className="bg-slate-50 border-b border-slate-200 text-slate-600 uppercase text-[11px]">
                    <tr>
                      <th className="px-3 py-2 text-left">Date</th>
                      <th className="px-3 py-2 text-left">Account</th>
                      <th className="px-3 py-2 text-left">Category &amp; Source</th>
                      <th className="px-3 py-2 text-left">Reference</th>
                      <th className="px-3 py-2 text-left">Description</th>
                      <th className="px-3 py-2 text-right">Money In</th>
                      <th className="px-3 py-2 text-right">Money Out</th>
                      <th className="px-3 py-2 text-right">Running Bal</th>
                      <th className="px-3 py-2 text-center">Status</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {historyRows.length === 0 ? (
                      <tr>
                        <td colSpan={9} className="px-4 py-8 text-center text-slate-400">
                          No bank transactions recorded yet. Bank transfers collected in Fee Collection appear here automatically.
                        </td>
                      </tr>
                    ) : (
                      historyRows.map((t) => {
                        const acc = store.accounts.find((a) => a.id === t.accountId);
                        return (
                          <tr key={t.id} className={`hover:bg-slate-50 ${t.reversed ? 'opacity-60' : ''}`}>
                            <td className="px-3 py-2 font-mono whitespace-nowrap">{t.date}</td>
                            <td className="px-3 py-2 font-semibold">{acc?.nickname || '—'}</td>
                            <td className="px-3 py-2">
                              <span className="px-2 py-0.5 rounded bg-slate-100 text-slate-700 font-semibold">{t.category}</span>
                              {t.sourceRef && <div className="text-[10px] text-slate-500 mt-0.5">{t.sourceRef}</div>}
                            </td>
                            <td className="px-3 py-2 font-mono text-slate-700">{t.reference}</td>
                            <td className="px-3 py-2 text-slate-800">{t.description}</td>
                            <td className="px-3 py-2 text-right font-mono font-bold text-emerald-700">
                              {t.type === 'IN' ? (
                                <span className="inline-flex items-center gap-0.5"><ArrowDownLeft className="w-3 h-3" /> {t.amount.toLocaleString()}</span>
                              ) : ''}
                            </td>
                            <td className="px-3 py-2 text-right font-mono font-bold text-red-700">
                              {t.type === 'OUT' ? (
                                <span className="inline-flex items-center gap-0.5"><ArrowUpRight className="w-3 h-3" /> {t.amount.toLocaleString()}</span>
                              ) : ''}
                            </td>
                            <td className="px-3 py-2 text-right font-mono font-extrabold text-slate-900">
                              Rs. {t.runningBalance.toLocaleString()}
                            </td>
                            <td className="px-3 py-2 text-center">
                              {t.reconciled ? (
                                <span className="px-2 py-0.5 rounded-full bg-emerald-50 text-emerald-700 border border-emerald-200 text-[10px] font-bold">
                                  Reconciled
                                </span>
                              ) : !t.reversed && t.category !== 'Reversal' ? (
                                <button
                                  type="button"
                                  onClick={() => handleReverseTx(t)}
                                  className="px-2 py-0.5 rounded bg-amber-50 hover:bg-amber-100 text-amber-800 border border-amber-200 text-[10px] font-bold inline-flex items-center gap-1"
                                  title="Post audit-logged reversal"
                                >
                                  <RotateCcw className="w-2.5 h-2.5" /> Reverse
                                </button>
                              ) : (
                                <span className="text-[10px] text-slate-400">Reversed</span>
                              )}
                            </td>
                          </tr>
                        );
                      })
                    )}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          {/* TAB 3: BANK RECONCILIATION */}
          {tab === 'reconcile' && (
            <div className="bg-white rounded-2xl border border-slate-200 shadow-sm p-4 space-y-4">
              <div className="grid grid-cols-1 md:grid-cols-4 gap-3 text-xs items-end">
                <div>
                  <label className="block font-bold text-slate-700 mb-1">Bank Account</label>
                  <select value={recAccId} onChange={(e) => setRecAccId(e.target.value)} className="w-full px-3 py-1.5 border border-slate-300 rounded-lg bg-white font-semibold">
                    {store.accounts.map((a) => (
                      <option key={a.id} value={a.id}>{a.nickname}</option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block font-bold text-slate-700 mb-1">Statement Closing Date</label>
                  <input type="date" value={recDate} onChange={(e) => setRecDate(e.target.value)} className="w-full px-3 py-1.5 border border-slate-300 rounded-lg" />
                </div>
                <div>
                  <label className="block font-bold text-slate-700 mb-1">Statement Closing Balance (Rs.)</label>
                  <input
                    type="number"
                    value={recStmtBalance}
                    onChange={(e) => setRecStmtBalance(e.target.value)}
                    placeholder="Enter bank statement total"
                    className="w-full px-3 py-1.5 border border-slate-300 rounded-lg font-mono font-bold"
                  />
                </div>
                <button
                  type="button"
                  onClick={handleSaveReconciliation}
                  className="px-4 py-2 bg-emerald-600 hover:bg-emerald-700 text-white rounded-xl font-bold flex items-center justify-center gap-1.5"
                >
                  <CheckCircle2 className="w-4 h-4" /> Save Reconciliation
                </button>
              </div>

              <div className="grid grid-cols-2 md:grid-cols-4 gap-3 text-xs">
                <div className="p-3 rounded-xl bg-slate-50 border border-slate-200">
                  <div className="text-slate-500 font-semibold">Cleared Ledger Balance</div>
                  <div className="text-base font-extrabold font-mono text-slate-900">Rs. {recMetrics.clearedBal.toLocaleString()}</div>
                </div>
                <div className="p-3 rounded-xl bg-emerald-50 border border-emerald-200">
                  <div className="text-emerald-700 font-semibold">Outstanding Deposits</div>
                  <div className="text-base font-extrabold font-mono text-emerald-900">Rs. {recMetrics.outstandingIn.toLocaleString()}</div>
                </div>
                <div className="p-3 rounded-xl bg-amber-50 border border-amber-200">
                  <div className="text-amber-700 font-semibold">Outstanding Payments</div>
                  <div className="text-base font-extrabold font-mono text-amber-900">Rs. {recMetrics.outstandingOut.toLocaleString()}</div>
                </div>
                <div className={`p-3 rounded-xl border ${recMetrics.diff === 0 ? 'bg-emerald-50 border-emerald-300' : 'bg-red-50 border-red-200'}`}>
                  <div className="font-semibold text-slate-700">Difference vs Statement</div>
                  <div className={`text-base font-extrabold font-mono ${recMetrics.diff === 0 ? 'text-emerald-700' : 'text-red-700'}`}>
                    Rs. {recMetrics.diff.toLocaleString()}
                  </div>
                </div>
              </div>

              <div className="overflow-x-auto border border-slate-200 rounded-xl">
                <table className="w-full text-xs">
                  <thead className="bg-slate-50 border-b border-slate-200 text-slate-600 uppercase text-[11px]">
                    <tr>
                      <th className="px-3 py-2 text-center w-16">Match</th>
                      <th className="px-3 py-2 text-left">Date</th>
                      <th className="px-3 py-2 text-left">Reference</th>
                      <th className="px-3 py-2 text-left">Description</th>
                      <th className="px-3 py-2 text-right">Money In</th>
                      <th className="px-3 py-2 text-right">Money Out</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {recTxs.length === 0 ? (
                      <tr><td colSpan={6} className="px-4 py-6 text-center text-slate-400">No transactions up to {recDate} for this account.</td></tr>
                    ) : (
                      recTxs.map((t) => (
                        <tr key={t.id} onClick={() => toggleReconcileTx(t.id)} className="hover:bg-slate-50 cursor-pointer">
                          <td className="px-3 py-2 text-center">
                            <input type="checkbox" checked={!!t.reconciled} onChange={() => {}} className="rounded border-slate-300" />
                          </td>
                          <td className="px-3 py-2 font-mono">{t.date}</td>
                          <td className="px-3 py-2 font-mono">{t.reference}</td>
                          <td className="px-3 py-2">{t.description}</td>
                          <td className="px-3 py-2 text-right font-mono font-bold text-emerald-700">{t.type === 'IN' ? t.amount.toLocaleString() : ''}</td>
                          <td className="px-3 py-2 text-right font-mono font-bold text-red-700">{t.type === 'OUT' ? t.amount.toLocaleString() : ''}</td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          {/* TAB 4: AUDIT LOG */}
          {tab === 'audit' && (
            <div className="bg-white rounded-2xl border border-slate-200 shadow-sm p-4 space-y-2">
              {store.audit.length === 0 ? (
                <div className="text-center text-xs text-slate-400 py-6">No audit entries yet.</div>
              ) : (
                store.audit.map((a) => (
                  <div key={a.id} className="flex flex-wrap items-center justify-between gap-2 px-3 py-2 rounded-xl bg-slate-50 border border-slate-200 text-xs">
                    <span className="text-slate-800 font-medium">{a.action}</span>
                    <span className="text-[11px] font-mono text-slate-500">
                      {a.user} • {new Date(a.at).toLocaleString()}
                    </span>
                  </div>
                ))
              )}
            </div>
          )}
        </>
      )}

      {/* ADD / EDIT ACCOUNT MODAL */}
      {accountModal && (
        <div className="fixed inset-0 bg-slate-900/50 flex items-center justify-center z-50 p-4">
          <form onSubmit={handleSaveAccount} className="bg-white rounded-2xl border border-slate-200 shadow-2xl w-full max-w-lg p-5 space-y-3 text-xs">
            <div className="flex items-center justify-between border-b border-slate-200 pb-2">
              <h2 className="font-extrabold text-sm text-slate-900">{accountModal.id ? 'Edit Bank Account' : 'Add School Bank Account'}</h2>
              <button type="button" onClick={() => setAccountModal(null)} className="text-slate-400 hover:text-slate-700"><X className="w-4 h-4" /></button>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block font-bold text-slate-700 mb-1">Account Nickname *</label>
                <input required value={accountModal.nickname || ''} onChange={(e) => setAccountModal({ ...accountModal, nickname: e.target.value })} placeholder="e.g. Main Fee Account" className="w-full px-3 py-1.5 border border-slate-300 rounded-lg" />
              </div>
              <div>
                <label className="block font-bold text-slate-700 mb-1">Account Title (on Statement) *</label>
                <input required value={accountModal.accountTitle || ''} onChange={(e) => setAccountModal({ ...accountModal, accountTitle: e.target.value })} placeholder="School Name" className="w-full px-3 py-1.5 border border-slate-300 rounded-lg" />
              </div>
              <div>
                <label className="block font-bold text-slate-700 mb-1">Bank Name *</label>
                <input required value={accountModal.bankName || ''} onChange={(e) => setAccountModal({ ...accountModal, bankName: e.target.value })} placeholder="e.g. Bank AL Habib" className="w-full px-3 py-1.5 border border-slate-300 rounded-lg" />
              </div>
              <div>
                <label className="block font-bold text-slate-700 mb-1">Branch</label>
                <input value={accountModal.branch || ''} onChange={(e) => setAccountModal({ ...accountModal, branch: e.target.value })} placeholder="e.g. Township Branch" className="w-full px-3 py-1.5 border border-slate-300 rounded-lg" />
              </div>
              <div>
                <label className="block font-bold text-slate-700 mb-1">Account Number *</label>
                <input required value={accountModal.accountNumber || ''} onChange={(e) => setAccountModal({ ...accountModal, accountNumber: e.target.value })} className="w-full px-3 py-1.5 border border-slate-300 rounded-lg font-mono" />
              </div>
              <div>
                <label className="block font-bold text-slate-700 mb-1">IBAN</label>
                <input value={accountModal.iban || ''} onChange={(e) => setAccountModal({ ...accountModal, iban: e.target.value })} placeholder="PK..." className="w-full px-3 py-1.5 border border-slate-300 rounded-lg font-mono" />
              </div>
              <div>
                <label className="block font-bold text-slate-700 mb-1">Opening Balance (Rs.)</label>
                <input type="number" value={accountModal.openingBalance ?? 0} onChange={(e) => setAccountModal({ ...accountModal, openingBalance: Number(e.target.value) })} className="w-full px-3 py-1.5 border border-slate-300 rounded-lg font-mono" />
              </div>
              <div>
                <label className="block font-bold text-slate-700 mb-1">Opening Date</label>
                <input type="date" value={accountModal.openingDate || ''} onChange={(e) => setAccountModal({ ...accountModal, openingDate: e.target.value })} className="w-full px-3 py-1.5 border border-slate-300 rounded-lg" />
              </div>
              <div className="col-span-2">
                <label className="block font-bold text-slate-700 mb-1">Linked Ledger Account</label>
                <input value={accountModal.linkedLedger || ''} onChange={(e) => setAccountModal({ ...accountModal, linkedLedger: e.target.value })} placeholder="Tuition & Fee Collection / Payroll" className="w-full px-3 py-1.5 border border-slate-300 rounded-lg" />
              </div>
            </div>
            <div className="flex justify-end gap-2 pt-2 border-t border-slate-200">
              <button type="button" onClick={() => setAccountModal(null)} className="px-4 py-1.5 border border-slate-300 rounded-xl font-bold">Cancel</button>
              <button type="submit" className="px-5 py-1.5 bg-blue-600 hover:bg-blue-700 text-white rounded-xl font-bold">Save Account</button>
            </div>
          </form>
        </div>
      )}

      {/* RECORD MANUAL TRANSACTION MODAL */}
      {txModal && (
        <div className="fixed inset-0 bg-slate-900/50 flex items-center justify-center z-50 p-4">
          <form onSubmit={handleSaveManualTx} className="bg-white rounded-2xl border border-slate-200 shadow-2xl w-full max-w-md p-5 space-y-3 text-xs">
            <div className="flex items-center justify-between border-b border-slate-200 pb-2">
              <h2 className="font-extrabold text-sm text-slate-900">Record Bank Transaction</h2>
              <button type="button" onClick={() => setTxModal(null)} className="text-slate-400 hover:text-slate-700"><X className="w-4 h-4" /></button>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div className="col-span-2">
                <label className="block font-bold text-slate-700 mb-1">Bank Account</label>
                <select value={txModal.accountId} onChange={(e) => setTxModal({ ...txModal, accountId: e.target.value })} className="w-full px-3 py-1.5 border border-slate-300 rounded-lg bg-white font-semibold">
                  {store.accounts.map((a) => (
                    <option key={a.id} value={a.id}>{a.nickname}</option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block font-bold text-slate-700 mb-1">Type</label>
                <select value={txModal.type} onChange={(e) => setTxModal({ ...txModal, type: e.target.value as any })} className="w-full px-3 py-1.5 border border-slate-300 rounded-lg bg-white font-bold">
                  <option value="IN">Money In (Deposit)</option>
                  <option value="OUT">Money Out (Withdrawal)</option>
                </select>
              </div>
              <div>
                <label className="block font-bold text-slate-700 mb-1">Date</label>
                <input type="date" value={txModal.date} onChange={(e) => setTxModal({ ...txModal, date: e.target.value })} className="w-full px-3 py-1.5 border border-slate-300 rounded-lg" />
              </div>
              <div>
                <label className="block font-bold text-slate-700 mb-1">Amount (Rs.) *</label>
                <input required type="number" min="1" value={txModal.amount} onChange={(e) => setTxModal({ ...txModal, amount: e.target.value })} className="w-full px-3 py-1.5 border border-slate-300 rounded-lg font-mono font-bold" />
              </div>
              <div>
                <label className="block font-bold text-slate-700 mb-1">Category</label>
                <select value={txModal.category} onChange={(e) => setTxModal({ ...txModal, category: e.target.value as any })} className="w-full px-3 py-1.5 border border-slate-300 rounded-lg bg-white">
                  <option value="Manual Deposit">Manual Deposit</option>
                  <option value="Manual Withdrawal">Manual Withdrawal</option>
                  <option value="Payroll">Payroll</option>
                  <option value="Expense">Expense</option>
                </select>
              </div>
              <div className="col-span-2">
                <label className="block font-bold text-slate-700 mb-1">Bank Reference #</label>
                <input value={txModal.reference} onChange={(e) => setTxModal({ ...txModal, reference: e.target.value })} placeholder="Cheque / IBFT / Slip Ref" className="w-full px-3 py-1.5 border border-slate-300 rounded-lg font-mono" />
              </div>
              <div className="col-span-2">
                <label className="block font-bold text-slate-700 mb-1">Description / Purpose</label>
                <input value={txModal.description} onChange={(e) => setTxModal({ ...txModal, description: e.target.value })} placeholder="What was this money for?" className="w-full px-3 py-1.5 border border-slate-300 rounded-lg" />
              </div>
            </div>
            <div className="flex justify-end gap-2 pt-2 border-t border-slate-200">
              <button type="button" onClick={() => setTxModal(null)} className="px-4 py-1.5 border border-slate-300 rounded-xl font-bold">Cancel</button>
              <button type="submit" className="px-5 py-1.5 bg-emerald-600 hover:bg-emerald-700 text-white rounded-xl font-bold">Save Entry</button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
};

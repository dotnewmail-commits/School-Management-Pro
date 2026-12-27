import React, { useEffect, useMemo, useState } from 'react';
import {
  ArrowLeft,
  ChevronRight,
  Plus,
  Printer,
  Receipt,
  RotateCcw,
  Save,
  Search,
} from 'lucide-react';
import { PageSetupBar, PrintPaperSize } from '../components/PageSetupBar';
import { OfficialSignature, useSchoolBranding } from '../components/OfficialSignature';
import { loadManualJournals, ManualJournalRecord, saveManualJournals } from '../utils/accountingEngine';
import { loadBankStore, saveBankStore, SchoolBankAccount } from '../utils/bankAccountsStore';
import { showToast } from '../utils/toast';

interface Props {
  onBack: () => void;
}

interface SubCatNode {
  name: string;
  code: string;
  group: string;
}

interface CatNode {
  name: string;
  subs: SubCatNode[];
}

interface MainCatNode {
  name: string;
  cats: CatNode[];
}

interface HeadingNode {
  name: string;
  mainCats: MainCatNode[];
}

interface VoucherRow {
  id: string;
  voucherNo: string;
  date: string;
  accountGroup: string;
  accountName: string;
  accountCode: string;
  description: string;
  paymentMethod: 'Cash' | 'Bank';
  bankAccountId?: string;
  payee: string;
  debit: number; // Expenditure
  credit: number; // Income
  reversed?: boolean;
  createdBy: string;
  createdAt: string;
}

interface VoucherStore {
  tree: HeadingNode[];
  vouchers: VoucherRow[];
}

const VOUCHER_STORE_KEY = 'voucher_input_db';

const DEFAULT_TREE: HeadingNode[] = [
  {
    name: 'Main',
    mainCats: [
      {
        name: 'Expenditure',
        cats: [
          {
            name: 'Utilities & Bills',
            subs: [
              { name: 'Electricity Bill', code: '5002', group: 'Expenses' },
              { name: 'Gas & Water Bill', code: '5002', group: 'Expenses' },
              { name: 'Internet & Telephone', code: '5002', group: 'Expenses' },
            ],
          },
          {
            name: 'Campus & Supplies',
            subs: [
              { name: 'Stationery & Printing', code: '5002', group: 'Expenses' },
              { name: 'Building Maintenance', code: '5002', group: 'Expenses' },
              { name: 'Generator & Fuel', code: '5002', group: 'Expenses' },
            ],
          },
          {
            name: 'Staff & Welfare',
            subs: [
              { name: 'Staff Salaries & Wages', code: '5001', group: 'Expenses' },
              { name: 'Staff Tea & Hospitality', code: '5002', group: 'Expenses' },
            ],
          },
        ],
      },
      {
        name: 'Income',
        cats: [
          {
            name: 'Other School Income',
            subs: [
              { name: 'Canteen / Rent Income', code: '4002', group: 'Income' },
              { name: 'Donations & Grants', code: '4002', group: 'Income' },
              { name: 'Miscellaneous Receipts', code: '4002', group: 'Income' },
            ],
          },
        ],
      },
      {
        name: 'Current Assets',
        cats: [
          {
            name: 'Cash & Bank Transfers',
            subs: [
              { name: 'Cash Deposit to Bank', code: '1002', group: 'Current Assets' },
              { name: 'Petty Cash Transfer', code: '1001', group: 'Current Assets' },
            ],
          },
        ],
      },
    ],
  },
];

function numberToWords(n: number): string {
  const num = Math.round(Math.abs(n));
  if (num === 0) return 'Zero Rupees';
  const ones = ['', 'One', 'Two', 'Three', 'Four', 'Five', 'Six', 'Seven', 'Eight', 'Nine', 'Ten',
    'Eleven', 'Twelve', 'Thirteen', 'Fourteen', 'Fifteen', 'Sixteen', 'Seventeen', 'Eighteen', 'Nineteen'];
  const tens = ['', '', 'Twenty', 'Thirty', 'Forty', 'Fifty', 'Sixty', 'Seventy', 'Eighty', 'Ninety'];
  const conv = (x: number): string => {
    if (x < 20) return ones[x];
    if (x < 100) return tens[Math.floor(x / 10)] + (x % 10 ? ' ' + ones[x % 10] : '');
    if (x < 1000) return ones[Math.floor(x / 100)] + ' Hundred' + (x % 100 ? ' ' + conv(x % 100) : '');
    if (x < 100000) return conv(Math.floor(x / 1000)) + ' Thousand' + (x % 1000 ? ' ' + conv(x % 1000) : '');
    if (x < 10000000) return conv(Math.floor(x / 100000)) + ' Lac' + (x % 100000 ? ' ' + conv(x % 100000) : '');
    return conv(Math.floor(x / 10000000)) + ' Crore' + (x % 10000000 ? ' ' + conv(x % 10000000) : '');
  };
  return `${conv(num).trim()} Rupees`;
}

export const VoucherInput: React.FC<Props> = ({ onBack }) => {
  const branding = useSchoolBranding();
  const currentUser = branding?.admin_name || 'Admin';
  const today = new Date().toISOString().slice(0, 10);

  const [store, setStore] = useState<VoucherStore>({ tree: DEFAULT_TREE, vouchers: [] });
  const [bankAccounts, setBankAccounts] = useState<SchoolBankAccount[]>([]);

  // Cascading 4-column category selection
  const [selHeading, setSelHeading] = useState('Main');
  const [selMainCat, setSelMainCat] = useState('Expenditure');
  const [selCat, setSelCat] = useState('Utilities & Bills');
  const [selSub, setSelSub] = useState('Electricity Bill');

  // Voucher form fields
  const [accountGroup, setAccountGroup] = useState('Current Assets');
  const [vDate, setVDate] = useState(today);
  const [voucherNo, setVoucherNo] = useState('CPV-Dec-1');
  const [accountName, setAccountName] = useState('Electricity Bill');
  const [accountCode, setAccountCode] = useState('5002');
  const [description, setDescription] = useState('');
  const [paymentMethod, setPaymentMethod] = useState<'Cash' | 'Bank'>('Cash');
  const [bankAccountId, setBankAccountId] = useState('');
  const [payee, setPayee] = useState('');
  const [debitInput, setDebitInput] = useState('');
  const [creditInput, setCreditInput] = useState('');

  // Bottom search & selection
  const [selectedRowId, setSelectedRowId] = useState<string | null>(null);
  const [searchVoucherNo, setSearchVoucherNo] = useState('');
  const [searchPayment, setSearchPayment] = useState<'All' | 'Cash' | 'Bank'>('All');
  const [searchFrom, setSearchFrom] = useState(today);
  const [searchTo, setSearchTo] = useState(today);
  const [showAllDates, setShowAllDates] = useState(true);

  const [printOpen, setPrintOpen] = useState(false);
  const [paperSize, setPaperSize] = useState<PrintPaperSize>('A4 portrait');

  const computeNextVoucherNo = (vList: VoucherRow[], pay: 'Cash' | 'Bank', isExp: boolean, dt: string) => {
    const monNames = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
    const mIdx = Math.max(0, Math.min(11, Number((dt || today).slice(5, 7)) - 1));
    const mon = monNames[mIdx];
    const prefix = pay === 'Cash' ? (isExp ? 'CPV' : 'CRV') : (isExp ? 'BPV' : 'BRV');
    return `${prefix}-${mon}-${vList.length + 1}`;
  };

  useEffect(() => {
    Promise.all([
      window.api.getModuleStore?.(VOUCHER_STORE_KEY).catch(() => null),
      loadBankStore().catch(() => null),
    ]).then(([raw, bs]) => {
      const loaded: VoucherStore = raw && Array.isArray(raw.vouchers)
        ? { tree: Array.isArray(raw.tree) && raw.tree.length > 0 ? raw.tree : DEFAULT_TREE, vouchers: raw.vouchers }
        : { tree: DEFAULT_TREE, vouchers: [] };
      setStore(loaded);
      setVoucherNo(computeNextVoucherNo(loaded.vouchers, 'Cash', true, today));
      if (bs?.accounts?.length) {
        setBankAccounts(bs.accounts);
        setBankAccountId(bs.accounts[0].id);
      }
    });
  }, []);

  const persistStore = async (next: VoucherStore) => {
    setStore(next);
    await window.api.setModuleStore?.({ key: VOUCHER_STORE_KEY, data: next });
  };

  // Cascading lists
  const headingObj = store.tree.find((h) => h.name === selHeading) || store.tree[0];
  const mainCatObj = headingObj?.mainCats.find((m) => m.name === selMainCat) || headingObj?.mainCats[0];
  const catObj = mainCatObj?.cats.find((c) => c.name === selCat) || mainCatObj?.cats[0];
  const subsList = catObj?.subs || [];

  const handleSelectSub = (sub: SubCatNode) => {
    setSelSub(sub.name);
    setAccountName(sub.name);
    setAccountCode(sub.code);
    setAccountGroup(sub.group);
  };

  const handleAddSubCategory = async () => {
    const name = prompt(`Add Sub Category under "${catObj?.name || 'Category'}":`);
    if (!name || !name.trim()) return;
    const isInc = selMainCat.toLowerCase().includes('income');
    const code = isInc ? '4002' : '5002';
    const grp = isInc ? 'Income' : 'Expenses';
    const nextTree = store.tree.map((h) =>
      h.name !== headingObj?.name
        ? h
        : {
            ...h,
            mainCats: h.mainCats.map((m) =>
              m.name !== mainCatObj?.name
                ? m
                : {
                    ...m,
                    cats: m.cats.map((c) =>
                      c.name !== catObj?.name
                        ? c
                        : { ...c, subs: [...c.subs, { name: name.trim(), code, group: grp }] }
                    ),
                  }
            ),
          }
    );
    await persistStore({ ...store, tree: nextTree });
    setSelSub(name.trim());
    setAccountName(name.trim());
    setAccountCode(code);
    setAccountGroup(grp);
    showToast(`Added "${name.trim()}"!`, 'success');
  };

  const filteredVouchers = useMemo(() => {
    return store.vouchers.filter((v) => {
      if (searchVoucherNo && v.voucherNo !== searchVoucherNo) return false;
      if (searchPayment !== 'All' && v.paymentMethod !== searchPayment) return false;
      if (!showAllDates) {
        if (searchFrom && v.date < searchFrom) return false;
        if (searchTo && v.date > searchTo) return false;
      }
      return true;
    });
  }, [store.vouchers, searchVoucherNo, searchPayment, searchFrom, searchTo, showAllDates]);

  const totals = useMemo(
    () =>
      filteredVouchers.reduce(
        (acc, v) => ({
          debit: acc.debit + (Number(v.debit) || 0),
          credit: acc.credit + (Number(v.credit) || 0),
        }),
        { debit: 0, credit: 0 }
      ),
    [filteredVouchers]
  );

  const handleSaveVoucher = async (e: React.FormEvent) => {
    e.preventDefault();
    const dr = Math.round(Number(debitInput) || 0);
    const cr = Math.round(Number(creditInput) || 0);
    if ((dr <= 0 && cr <= 0) || (dr > 0 && cr > 0)) {
      showToast('Enter either a Debit (Expenditure) OR a Credit (Income) amount.', 'error');
      return;
    }
    const amt = dr > 0 ? dr : cr;
    if (!accountName.trim()) {
      showToast('Select or enter an Account name.', 'error');
      return;
    }

    const now = new Date().toISOString();
    const vNo = voucherNo.trim() || computeNextVoucherNo(store.vouchers, paymentMethod, dr > 0, vDate);
    const row: VoucherRow = {
      id: `vch_${Date.now()}`,
      voucherNo: vNo,
      date: vDate || today,
      accountGroup,
      accountName: accountName.trim(),
      accountCode: accountCode || (dr > 0 ? '5002' : '4002'),
      description: description.trim() || `${accountName.trim()}${payee ? ` — ${payee.trim()}` : ''}`,
      paymentMethod,
      bankAccountId: paymentMethod === 'Bank' ? bankAccountId : undefined,
      payee: payee.trim(),
      debit: dr,
      credit: cr,
      createdBy: currentUser,
      createdAt: now,
    };

    const nextVouchers = [row, ...store.vouchers];
    await persistStore({ ...store, vouchers: nextVouchers });

    // 1. Post balanced Double-Entry Journal to Ledger Book & Trial Balance
    const cashOrBankCode = paymentMethod === 'Bank' ? '1002' : '1001';
    const targetAccCode = row.accountCode || (dr > 0 ? '5002' : '4002');
    const journalRec: ManualJournalRecord = {
      id: `mj_${row.id}`,
      date: row.date,
      voucherNo: row.voucherNo,
      txType: 'Journal',
      debitCode: dr > 0 ? targetAccCode : cashOrBankCode,
      creditCode: dr > 0 ? cashOrBankCode : targetAccCode,
      amount: amt,
      narration: `${row.accountName}: ${row.description}${row.payee ? ` (${row.payee})` : ''}`,
      actor: currentUser,
      createdAt: now,
    };
    const existingJournals = await loadManualJournals();
    await saveManualJournals([...existingJournals, journalRec]);

    // 2. If Payment = Bank, post to School Bank Accounts
    if (paymentMethod === 'Bank') {
      const bankStore = await loadBankStore();
      const targetAcc = bankStore.accounts.find((a) => a.id === bankAccountId) || bankStore.accounts[0];
      if (targetAcc) {
        bankStore.transactions.push({
          id: `btx_${row.id}`,
          accountId: targetAcc.id,
          date: row.date,
          type: dr > 0 ? 'OUT' : 'IN',
          amount: amt,
          category: dr > 0 ? 'Expense' : 'Manual Deposit',
          reference: row.voucherNo,
          description: `${row.accountName} — ${row.description}`,
          sourceType: 'expense',
          sourceRef: row.voucherNo,
          reconciled: false,
          createdBy: currentUser,
          createdAt: now,
        });
        bankStore.audit.unshift({
          id: `aud_${Date.now()}`,
          at: now,
          user: currentUser,
          action: `Voucher ${row.voucherNo}: ${dr > 0 ? 'Paid' : 'Received'} Rs. ${amt.toLocaleString()} via ${targetAcc.nickname}`,
        });
        await saveBankStore(bankStore);
      }
    }

    setDebitInput('');
    setCreditInput('');
    setDescription('');
    setPayee('');
    setVoucherNo(computeNextVoucherNo(nextVouchers, paymentMethod, true, vDate));
    showToast(`Voucher ${row.voucherNo} saved & posted to Ledger!`, 'success');
  };

  const handleReverseSelected = async () => {
    const sel = store.vouchers.find((v) => v.id === selectedRowId);
    if (!sel || sel.reversed) {
      showToast('Select an active voucher row first.', 'info');
      return;
    }
    if (!confirm(`Post reversal for Voucher ${sel.voucherNo} (Rs. ${(sel.debit || sel.credit).toLocaleString()})?`)) return;
    const now = new Date().toISOString();
    const revRow: VoucherRow = {
      ...sel,
      id: `vch_rev_${Date.now()}`,
      voucherNo: `REV-${sel.voucherNo}`,
      date: today,
      description: `Reversal of ${sel.voucherNo}: ${sel.description}`,
      debit: sel.credit,
      credit: sel.debit,
      reversed: true,
      createdBy: currentUser,
      createdAt: now,
    };
    const nextVouchers = [
      revRow,
      ...store.vouchers.map((v) => (v.id === sel.id ? { ...v, reversed: true } : v)),
    ];
    await persistStore({ ...store, vouchers: nextVouchers });

    const amt = sel.debit || sel.credit;
    const cashOrBankCode = sel.paymentMethod === 'Bank' ? '1002' : '1001';
    const existingJournals = await loadManualJournals();
    await saveManualJournals([
      ...existingJournals,
      {
        id: `mj_${revRow.id}`,
        date: today,
        voucherNo: revRow.voucherNo,
        txType: 'Journal',
        debitCode: sel.debit > 0 ? cashOrBankCode : sel.accountCode,
        creditCode: sel.debit > 0 ? sel.accountCode : cashOrBankCode,
        amount: amt,
        narration: revRow.description,
        actor: currentUser,
        createdAt: now,
      },
    ]);
    showToast(`Reversal ${revRow.voucherNo} posted!`, 'success');
  };

  if (printOpen) {
    return (
      <div className="space-y-3 p-3 bg-slate-100 h-full overflow-y-auto print:h-auto print:overflow-visible print:p-0 print:bg-white">
        <PageSetupBar
          title="Voucher Register"
          documentTitle={`Voucher Register - ${today}`}
          defaultSize={paperSize}
          onSizeChange={setPaperSize}
          onClose={() => setPrintOpen(false)}
        />
        <div className="print-sheet bg-white mx-auto p-6 border border-slate-300 shadow-sm text-black text-[10.5px]" style={{ maxWidth: '820px' }}>
          <div className="flex items-center justify-between border-b-2 border-black pb-2 mb-3 gap-3">
            <img src="/api/asset/mono.jpg" alt="" className="w-12 h-12 object-contain shrink-0" onError={(e) => { (e.target as HTMLImageElement).style.display = 'none'; }} />
            <div className="flex-1 text-center">
              <div className="text-base font-extrabold">{branding?.school_name || 'School Management Pro'}</div>
              <div className="text-[11px] font-semibold">{branding?.address}</div>
              <div className="text-xs font-extrabold uppercase underline mt-0.5">Cash &amp; Bank Voucher Register</div>
            </div>
            <div className="text-right text-[9.5px] font-mono">
              <div><strong>Date:</strong> {today}</div>
              <div><strong>By:</strong> {currentUser}</div>
            </div>
          </div>

          <table className="w-full border-collapse border border-black text-[9.5px]">
            <thead className="bg-slate-200 font-bold">
              <tr>
                <th className="border border-black p-1 text-center">Date</th>
                <th className="border border-black p-1 text-left">Voucher #</th>
                <th className="border border-black p-1 text-left">Account</th>
                <th className="border border-black p-1 text-left">Description &amp; Payee</th>
                <th className="border border-black p-1 text-center">Mode</th>
                <th className="border border-black p-1 text-right">Debit (Exp.)</th>
                <th className="border border-black p-1 text-right">Credit (Inc.)</th>
              </tr>
            </thead>
            <tbody>
              {filteredVouchers.map((v, idx) => (
                <tr key={v.id} className={idx % 2 === 1 ? 'bg-slate-50' : ''}>
                  <td className="border border-black p-1 text-center font-mono">{v.date}</td>
                  <td className="border border-black p-1 font-mono font-semibold">{v.voucherNo}</td>
                  <td className="border border-black p-1">{v.accountName}</td>
                  <td className="border border-black p-1">{v.description}{v.payee ? ` (${v.payee})` : ''}</td>
                  <td className="border border-black p-1 text-center">{v.paymentMethod}</td>
                  <td className="border border-black p-1 text-right font-mono">{v.debit ? v.debit.toLocaleString() : ''}</td>
                  <td className="border border-black p-1 text-right font-mono">{v.credit ? v.credit.toLocaleString() : ''}</td>
                </tr>
              ))}
              <tr className="bg-slate-200 font-extrabold">
                <td colSpan={5} className="border border-black p-1 text-center">Totals</td>
                <td className="border border-black p-1 text-right font-mono">Rs. {totals.debit.toLocaleString()}</td>
                <td className="border border-black p-1 text-right font-mono">Rs. {totals.credit.toLocaleString()}</td>
              </tr>
            </tbody>
          </table>

          <div className="mt-8 pt-4 grid grid-cols-3 gap-4 text-[10px] items-end">
            <div className="text-center"><div className="border-t border-black pt-1 font-bold">Prepared By</div></div>
            <div className="text-center"><div className="border-t border-black pt-1 font-bold">Accountant</div></div>
            <div className="flex justify-center"><OfficialSignature role="principal" label={branding?.principal_name || currentUser} showStamp compact /></div>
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
          <button type="button" onClick={onBack} className="px-3.5 py-2 border border-slate-300 rounded-xl text-xs font-semibold flex items-center gap-1.5 hover:bg-slate-50">
            <ArrowLeft className="w-4 h-4" /> Back
          </button>
          <div className="w-10 h-10 rounded-xl bg-blue-50 border border-blue-200 flex items-center justify-center text-blue-700">
            <Receipt className="w-5 h-5" />
          </div>
          <div>
            <h1 className="text-base font-extrabold text-slate-900">Voucher Input</h1>
            <p className="text-xs text-slate-500">
              Record Cash &amp; Bank payment/receipt vouchers — auto-posts to Ledger Book, Trial Balance &amp; Bank Accounts.
            </p>
          </div>
        </div>
        <div className="flex items-center gap-2">
          <button type="button" onClick={() => setPrintOpen(true)} className="px-3.5 py-2 bg-blue-600 hover:bg-blue-700 text-white rounded-xl text-xs font-bold flex items-center gap-1.5">
            <Printer className="w-3.5 h-3.5" /> Print / PDF Register
          </button>
        </div>
      </div>

      {/* 4-Column Cascading Category Tree (matches reference workflow in present theme) */}
      <div className="bg-white rounded-2xl border border-slate-200 shadow-sm p-4">
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 text-xs">
          {/* Col 1: Main Heading */}
          <div className="border border-slate-200 rounded-xl overflow-hidden flex flex-col">
            <div className="bg-slate-50 border-b border-slate-200 px-3 py-2 font-bold text-slate-700 flex items-center justify-between">
              <span>Main Heading</span>
              <ChevronRight className="w-3.5 h-3.5 text-slate-400" />
            </div>
            <div className="p-1.5 space-y-1 max-h-40 overflow-y-auto">
              {store.tree.map((h) => (
                <button
                  key={h.name}
                  type="button"
                  onClick={() => setSelHeading(h.name)}
                  className={`w-full text-left px-2.5 py-1.5 rounded-lg font-semibold ${
                    selHeading === h.name ? 'bg-blue-600 text-white' : 'hover:bg-slate-100 text-slate-700'
                  }`}
                >
                  {h.name}
                </button>
              ))}
            </div>
          </div>

          {/* Col 2: Main Categories */}
          <div className="border border-slate-200 rounded-xl overflow-hidden flex flex-col">
            <div className="bg-slate-50 border-b border-slate-200 px-3 py-2 font-bold text-slate-700 flex items-center justify-between">
              <span>Main Categories</span>
              <ChevronRight className="w-3.5 h-3.5 text-slate-400" />
            </div>
            <div className="p-1.5 space-y-1 max-h-40 overflow-y-auto">
              {(headingObj?.mainCats || []).map((mc) => (
                <button
                  key={mc.name}
                  type="button"
                  onClick={() => {
                    setSelMainCat(mc.name);
                    if (mc.cats[0]) {
                      setSelCat(mc.cats[0].name);
                      if (mc.cats[0].subs[0]) handleSelectSub(mc.cats[0].subs[0]);
                    }
                  }}
                  className={`w-full text-left px-2.5 py-1.5 rounded-lg font-semibold ${
                    selMainCat === mc.name ? 'bg-blue-600 text-white' : 'hover:bg-slate-100 text-slate-700'
                  }`}
                >
                  {mc.name}
                </button>
              ))}
            </div>
          </div>

          {/* Col 3: Categories */}
          <div className="border border-slate-200 rounded-xl overflow-hidden flex flex-col">
            <div className="bg-slate-50 border-b border-slate-200 px-3 py-2 font-bold text-slate-700 flex items-center justify-between">
              <span>Categories</span>
              <ChevronRight className="w-3.5 h-3.5 text-slate-400" />
            </div>
            <div className="p-1.5 space-y-1 max-h-40 overflow-y-auto">
              {(mainCatObj?.cats || []).map((c) => (
                <button
                  key={c.name}
                  type="button"
                  onClick={() => {
                    setSelCat(c.name);
                    if (c.subs[0]) handleSelectSub(c.subs[0]);
                  }}
                  className={`w-full text-left px-2.5 py-1.5 rounded-lg font-semibold ${
                    selCat === c.name ? 'bg-blue-600 text-white' : 'hover:bg-slate-100 text-slate-700'
                  }`}
                >
                  {c.name}
                </button>
              ))}
            </div>
          </div>

          {/* Col 4: Sub Categories */}
          <div className="border border-slate-200 rounded-xl overflow-hidden flex flex-col">
            <div className="bg-slate-50 border-b border-slate-200 px-3 py-2 font-bold text-slate-700 flex items-center justify-between">
              <span>Sub Categories</span>
              <button type="button" onClick={handleAddSubCategory} className="text-[11px] text-blue-600 hover:underline font-bold flex items-center gap-0.5">
                <Plus className="w-3 h-3" /> Add
              </button>
            </div>
            <div className="p-1.5 space-y-1 max-h-40 overflow-y-auto">
              {subsList.map((s) => (
                <button
                  key={s.name}
                  type="button"
                  onClick={() => handleSelectSub(s)}
                  className={`w-full text-left px-2.5 py-1.5 rounded-lg font-semibold flex items-center justify-between ${
                    selSub === s.name ? 'bg-emerald-600 text-white' : 'hover:bg-slate-100 text-slate-700'
                  }`}
                >
                  <span>{s.name}</span>
                  <span className="text-[10px] font-mono opacity-80">{s.code}</span>
                </button>
              ))}
            </div>
          </div>
        </div>
      </div>

      {/* Main Split: Voucher Detail Table (Left) + Entry Form (Right) */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
        {/* Left: Voucher Detail Table */}
        <div className="lg:col-span-7 bg-white rounded-2xl border border-slate-200 shadow-sm p-4 flex flex-col justify-between gap-3">
          <div>
            <div className="flex items-center justify-between mb-2">
              <h2 className="text-sm font-extrabold text-slate-900">Voucher Detail</h2>
              <span className="text-[11px] text-slate-500">{filteredVouchers.length} voucher(s)</span>
            </div>
            <div className="overflow-x-auto border border-slate-200 rounded-xl max-h-72 overflow-y-auto">
              <table className="w-full text-xs">
                <thead className="bg-slate-50 border-b border-slate-200 text-slate-700 font-bold sticky top-0">
                  <tr>
                    <th className="px-2.5 py-2 text-left">Date</th>
                    <th className="px-2.5 py-2 text-left">Voucher #</th>
                    <th className="px-2.5 py-2 text-left">Description</th>
                    <th className="px-2.5 py-2 text-right">Debit</th>
                    <th className="px-2.5 py-2 text-right">Credit</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {filteredVouchers.length === 0 ? (
                    <tr><td colSpan={5} className="px-4 py-8 text-center text-slate-400">No vouchers recorded yet. Use the form on the right to post a voucher.</td></tr>
                  ) : (
                    filteredVouchers.map((v) => (
                      <tr
                        key={v.id}
                        onClick={() => setSelectedRowId(v.id)}
                        className={`cursor-pointer ${selectedRowId === v.id ? 'bg-blue-50' : 'hover:bg-slate-50'} ${v.reversed ? 'opacity-60' : ''}`}
                      >
                        <td className="px-2.5 py-2 font-mono whitespace-nowrap">{v.date}</td>
                        <td className="px-2.5 py-2 font-mono font-semibold text-blue-700">{v.voucherNo}</td>
                        <td className="px-2.5 py-2 text-slate-800">{v.accountName} — {v.description}</td>
                        <td className="px-2.5 py-2 text-right font-mono font-bold text-red-700">{v.debit ? v.debit.toLocaleString() : ''}</td>
                        <td className="px-2.5 py-2 text-right font-mono font-bold text-emerald-700">{v.credit ? v.credit.toLocaleString() : ''}</td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-slate-200 text-xs">
            <div className="font-semibold text-slate-700 italic">
              {numberToWords(Number(debitInput) || Number(creditInput) || totals.debit || totals.credit)}
            </div>
            <div className="flex items-center gap-3 font-mono font-extrabold">
              <span className="text-red-700">Total Dr: Rs. {totals.debit.toLocaleString()}</span>
              <span className="text-emerald-700">Total Cr: Rs. {totals.credit.toLocaleString()}</span>
            </div>
          </div>
        </div>

        {/* Right: Voucher Entry Form */}
        <form onSubmit={handleSaveVoucher} className="lg:col-span-5 bg-white rounded-2xl border border-slate-200 shadow-sm p-4 space-y-3 text-xs">
          <div className="grid grid-cols-2 gap-3">
            <div className="col-span-2">
              <label className="block font-bold text-slate-700 mb-1">Account Group</label>
              <select value={accountGroup} onChange={(e) => setAccountGroup(e.target.value)} className="w-full px-3 py-1.5 border border-slate-300 rounded-lg bg-white font-semibold">
                <option value="Current Assets">Current Assets</option>
                <option value="Expenses">Expenses</option>
                <option value="Income">Income</option>
                <option value="Liabilities">Liabilities</option>
                <option value="Fixed Assets">Fixed Assets</option>
              </select>
            </div>
            <div>
              <label className="block font-bold text-slate-700 mb-1">Date</label>
              <input type="date" value={vDate} onChange={(e) => setVDate(e.target.value)} className="w-full px-2.5 py-1.5 border border-slate-300 rounded-lg font-mono" />
            </div>
            <div>
              <label className="block font-bold text-slate-700 mb-1">{paymentMethod} Voucher No.</label>
              <input value={voucherNo} onChange={(e) => setVoucherNo(e.target.value)} className="w-full px-2.5 py-1.5 border border-slate-300 rounded-lg font-mono font-bold" />
            </div>
            <div className="col-span-2 grid grid-cols-4 gap-2">
              <div className="col-span-3">
                <label className="block font-bold text-slate-700 mb-1">Account *</label>
                <input required value={accountName} onChange={(e) => setAccountName(e.target.value)} className="w-full px-3 py-1.5 border border-slate-300 rounded-lg font-semibold" />
              </div>
              <div>
                <label className="block font-bold text-slate-700 mb-1">Code</label>
                <input value={accountCode} onChange={(e) => setAccountCode(e.target.value)} className="w-full px-2.5 py-1.5 border border-slate-300 rounded-lg font-mono text-center" />
              </div>
            </div>
            <div className="col-span-2">
              <label className="block font-bold text-slate-700 mb-1">Description</label>
              <input value={description} onChange={(e) => setDescription(e.target.value)} placeholder="Purpose / Details..." className="w-full px-3 py-1.5 border border-slate-300 rounded-lg" />
            </div>
            <div>
              <label className="block font-bold text-red-700 mb-1">Payment</label>
              <select
                value={paymentMethod}
                onChange={(e) => {
                  const pm = e.target.value as 'Cash' | 'Bank';
                  setPaymentMethod(pm);
                  setVoucherNo(computeNextVoucherNo(store.vouchers, pm, !(Number(creditInput) > 0), vDate));
                }}
                className="w-full px-2.5 py-1.5 border border-slate-300 rounded-lg bg-white font-bold"
              >
                <option value="Cash">Cash</option>
                <option value="Bank">Bank</option>
              </select>
            </div>
            {paymentMethod === 'Bank' ? (
              <div>
                <label className="block font-bold text-blue-800 mb-1">School Bank Account</label>
                <select value={bankAccountId} onChange={(e) => setBankAccountId(e.target.value)} className="w-full px-2.5 py-1.5 border border-blue-300 rounded-lg bg-blue-50 font-semibold">
                  {bankAccounts.map((a) => <option key={a.id} value={a.id}>{a.nickname}</option>)}
                </select>
              </div>
            ) : (
              <div>
                <label className="block font-bold text-slate-700 mb-1">Payee / Payer</label>
                <input value={payee} onChange={(e) => setPayee(e.target.value)} placeholder="Person / Vendor" className="w-full px-2.5 py-1.5 border border-slate-300 rounded-lg" />
              </div>
            )}
            {paymentMethod === 'Bank' && (
              <div className="col-span-2">
                <label className="block font-bold text-slate-700 mb-1">Payee / Payer</label>
                <input value={payee} onChange={(e) => setPayee(e.target.value)} placeholder="Person / Vendor" className="w-full px-3 py-1.5 border border-slate-300 rounded-lg" />
              </div>
            )}
            <div>
              <label className="block font-extrabold text-red-600 mb-1">Debit (Expenditure)</label>
              <input
                type="number"
                min="0"
                value={debitInput}
                onChange={(e) => {
                  setDebitInput(e.target.value);
                  if (e.target.value) setCreditInput('');
                }}
                placeholder="0"
                className="w-full px-3 py-1.5 border border-red-300 rounded-lg font-mono font-bold text-right"
              />
            </div>
            <div>
              <label className="block font-extrabold text-emerald-700 mb-1">Credit (Income)</label>
              <input
                type="number"
                min="0"
                value={creditInput}
                onChange={(e) => {
                  setCreditInput(e.target.value);
                  if (e.target.value) setDebitInput('');
                }}
                placeholder="0"
                className="w-full px-3 py-1.5 border border-emerald-300 rounded-lg font-mono font-bold text-right"
              />
            </div>
          </div>

          <div className="flex items-center justify-end gap-2 pt-2 border-t border-slate-200">
            <button
              type="button"
              onClick={handleReverseSelected}
              className="px-3 py-2 bg-amber-50 hover:bg-amber-100 text-amber-800 border border-amber-200 rounded-xl font-bold flex items-center gap-1"
            >
              <RotateCcw className="w-3.5 h-3.5" /> Reverse Selected
            </button>
            <button type="submit" className="px-5 py-2 bg-blue-600 hover:bg-blue-700 text-white rounded-xl font-bold flex items-center gap-1.5">
              <Save className="w-3.5 h-3.5" /> Save Voucher
            </button>
          </div>
        </form>
      </div>

      {/* Bottom Search & Filter Strip */}
      <div className="bg-white rounded-2xl border border-slate-200 shadow-sm p-4 flex flex-wrap items-end gap-3 text-xs">
        <div>
          <label className="block font-bold text-slate-600 mb-1">Search by Voucher No.</label>
          <select value={searchVoucherNo} onChange={(e) => setSearchVoucherNo(e.target.value)} className="px-3 py-1.5 border border-slate-300 rounded-lg bg-white min-w-[160px] font-mono">
            <option value="">All Vouchers</option>
            {store.vouchers.map((v) => <option key={v.id} value={v.voucherNo}>{v.voucherNo}</option>)}
          </select>
        </div>
        <div>
          <label className="block font-bold text-slate-600 mb-1">Search Payment</label>
          <select value={searchPayment} onChange={(e) => setSearchPayment(e.target.value as any)} className="px-3 py-1.5 border border-slate-300 rounded-lg bg-white font-semibold">
            <option value="All">All (Cash &amp; Bank)</option>
            <option value="Cash">Cash</option>
            <option value="Bank">Bank</option>
          </select>
        </div>
        <div>
          <label className="block font-bold text-slate-600 mb-1">From</label>
          <input type="date" value={searchFrom} onChange={(e) => { setShowAllDates(false); setSearchFrom(e.target.value); }} className="px-2.5 py-1.5 border border-slate-300 rounded-lg" />
        </div>
        <div>
          <label className="block font-bold text-slate-600 mb-1">To</label>
          <input type="date" value={searchTo} onChange={(e) => { setShowAllDates(false); setSearchTo(e.target.value); }} className="px-2.5 py-1.5 border border-slate-300 rounded-lg" />
        </div>
        <button type="button" onClick={() => setShowAllDates((v) => !v)} className="px-3 py-1.5 border border-slate-300 rounded-lg font-semibold hover:bg-slate-50 flex items-center gap-1">
          <Search className="w-3.5 h-3.5" /> {showAllDates ? 'Showing All Dates' : 'Show All Dates'}
        </button>
      </div>
    </div>
  );
};

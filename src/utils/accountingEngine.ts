import { loadBankStore } from './bankAccountsStore';
import { getDefaultCurrentMonth } from './currentMonth';

export type AccountGroup = 'Assets' | 'Liabilities' | 'Equity' | 'Income' | 'Expenses';

export interface LedgerAccountDef {
  code: string;
  name: string;
  group: AccountGroup;
  normalSide: 'Dr' | 'Cr';
}

export interface JournalEntryLine {
  id: string;
  date: string; // YYYY-MM-DD
  voucherNo: string;
  txType: 'Fee' | 'Receipt' | 'Bank' | 'Payroll' | 'POS' | 'Journal';
  debitCode: string;
  creditCode: string;
  amount: number;
  narration: string;
  actor: string;
  reversed?: boolean;
  meta?: Record<string, any>;
}

export interface ManualJournalRecord {
  id: string;
  date: string;
  voucherNo: string;
  txType: 'Journal';
  debitCode: string;
  creditCode: string;
  amount: number;
  narration: string;
  actor: string;
  reversed?: boolean;
  createdAt: string;
}

export const CHART_OF_ACCOUNTS: LedgerAccountDef[] = [
  { code: '1001', name: 'Cash in Hand', group: 'Assets', normalSide: 'Dr' },
  { code: '1002', name: 'School Bank Accounts', group: 'Assets', normalSide: 'Dr' },
  { code: '1100', name: 'Student Fee Receivable', group: 'Assets', normalSide: 'Dr' },
  { code: '2001', name: 'Student Advance Credit', group: 'Liabilities', normalSide: 'Cr' },
  { code: '3001', name: 'School Capital & Surplus', group: 'Equity', normalSide: 'Cr' },
  { code: '4001', name: 'Tuition & Monthly Fee Income', group: 'Income', normalSide: 'Cr' },
  { code: '4002', name: 'Admission & Annual Charges Income', group: 'Income', normalSide: 'Cr' },
  { code: '4003', name: 'Book Selling POS Income', group: 'Income', normalSide: 'Cr' },
  { code: '5001', name: 'Staff Salary & Payroll Expense', group: 'Expenses', normalSide: 'Dr' },
  { code: '5002', name: 'General School Expenses', group: 'Expenses', normalSide: 'Dr' },
];

const JOURNALS_STORE_KEY = 'accounting_journals_db';

function toIso(raw?: string | null): string {
  const s = String(raw || '').trim();
  if (!s) return new Date().toISOString().slice(0, 10);
  const m1 = s.match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (m1) return `${m1[1]}-${m1[2]}-${m1[3]}`;
  const m2 = s.match(/^(\d{1,2})[/-](\d{1,2})[/-](\d{4})/);
  if (m2) return `${m2[3]}-${m2[2].padStart(2, '0')}-${m2[1].padStart(2, '0')}`;
  return new Date().toISOString().slice(0, 10);
}

export async function loadManualJournals(): Promise<ManualJournalRecord[]> {
  try {
    const raw = await window.api.getModuleStore?.(JOURNALS_STORE_KEY);
    return Array.isArray(raw) ? raw : [];
  } catch {
    return [];
  }
}

export async function saveManualJournals(rows: ManualJournalRecord[]): Promise<void> {
  await window.api.setModuleStore?.({ key: JOURNALS_STORE_KEY, data: rows });
}

export async function buildDoubleEntryLedger(): Promise<{
  accounts: LedgerAccountDef[];
  entries: JournalEntryLine[];
}> {
  const [settings, txs, bankStore, payrollRaw, posRaw, manualJournals] = await Promise.all([
    window.api.getSettings?.().catch(() => null),
    window.api.listTransactions?.({}).catch(() => []),
    loadBankStore().catch(() => ({ accounts: [], transactions: [], audit: [] })),
    window.api.getModuleStore?.('staff_payroll_db').catch(() => null),
    window.api.getModuleStore?.('kitabpos_db').catch(() => null),
    loadManualJournals(),
  ]);
  const activeSession = settings?.session || '2026-2027';
  const activeMonth = getDefaultCurrentMonth();
  const bills = await window.api.listFeeBillsDetailed?.({ month_name: activeMonth, session: activeSession, include_left: true }).catch(() => []);

  const entries: JournalEntryLine[] = [];

  // 1. Bank Opening Balances -> Dr School Bank Accounts / Cr School Capital
  for (const acc of bankStore.accounts || []) {
    const op = Math.round(Number(acc.openingBalance) || 0);
    if (op > 0) {
      entries.push({
        id: `op_${acc.id}`,
        date: toIso(acc.openingDate),
        voucherNo: `OB-${acc.nickname.slice(0, 4).toUpperCase()}`,
        txType: 'Bank',
        debitCode: '1002',
        creditCode: '3001',
        amount: op,
        narration: `Opening Balance — ${acc.nickname} (${acc.bankName})`,
        actor: acc.updatedBy || 'System',
      });
    }
  }

  // 2. Manual Bank Transactions (Deposits & Withdrawals not originating from Fee Receipts)
  for (const bt of bankStore.transactions || []) {
    if (bt.sourceType === 'fee') continue; // Fee transactions already handled below
    const amt = Math.round(Number(bt.amount) || 0);
    if (amt <= 0) continue;
    entries.push({
      id: bt.id,
      date: toIso(bt.date),
      voucherNo: bt.reference || bt.id,
      txType: 'Bank',
      debitCode: bt.type === 'IN' ? '1002' : (bt.category === 'Payroll' ? '5001' : '5002'),
      creditCode: bt.type === 'IN' ? '3001' : '1002',
      amount: amt,
      narration: bt.description || `${bt.category} (${bt.reference})`,
      actor: bt.createdBy || 'Admin',
      reversed: bt.reversed,
    });
  }

  // 3. Fee Bills Billed Summary (by month/session from current bills snapshot) -> Dr 1100 / Cr 4001 & 4002
  const session = settings?.session || '2026-2027';
  const sessionBills = (bills || []).length > 0 ? bills : [];
  let tuitionNet = 0;
  let otherCharges = 0;
  let billDate = `${session.slice(0, 4)}-04-01`;
  for (const b of sessionBills) {
    const tf = Math.max(0, (Number(b.tuition_fee) || 0) + (Number(b.discount) || 0));
    const oc =
      (Number(b.admission_fee) || 0) +
      (Number(b.annual_exam_charges) || 0) +
      (Number(b.annual_science_charges) || 0) +
      (Number(b.other_charges) || 0) +
      (Number(b.late_fee_fine) || 0);
    tuitionNet += Math.round(tf);
    otherCharges += Math.round(oc);
    if (b.issued_date) billDate = toIso(b.issued_date);
  }
  if (tuitionNet > 0) {
    entries.push({
      id: `bill_tuition_${session}`,
      date: billDate,
      voucherNo: `BILL-TUI-${session}`,
      txType: 'Fee',
      debitCode: '1100',
      creditCode: '4001',
      amount: tuitionNet,
      narration: `Tuition Fee Billed (Net of Subsidy) — ${session}`,
      actor: 'System',
    });
  }
  if (otherCharges > 0) {
    entries.push({
      id: `bill_other_${session}`,
      date: billDate,
      voucherNo: `BILL-ADM-${session}`,
      txType: 'Fee',
      debitCode: '1100',
      creditCode: '4002',
      amount: otherCharges,
      narration: `Admission, Exam & Science Charges Billed — ${session}`,
      actor: 'System',
    });
  }

  // 4. Fee Collections -> Dr Cash (1001) or Bank (1002) / Cr Student Fee Receivable (1100)
  for (const tx of txs || []) {
    if (Number((tx as any).is_reversed) === 1 || String((tx as any).entry_type || 'PAYMENT').toUpperCase() === 'REVERSAL') continue;
    const amt = Math.round(Number(tx.amount) || 0);
    if (amt <= 0) continue;
    const m = String(tx.payment_method || 'Cash').toLowerCase();
    const isBank = m.includes('bank') || m.includes('online') || m.includes('cheque');
    entries.push({
      id: `ftx_${tx.id}`,
      date: toIso(tx.pay_date),
      voucherNo: tx.invoice_id || `REC-${tx.id}`,
      txType: 'Receipt',
      debitCode: isBank ? '1002' : '1001',
      creditCode: '1100',
      amount: amt,
      narration: `Fee Receipt: ${tx.student_name || ''} (Adm #${tx.admission_no}) — ${tx.month_name || ''} [${tx.payment_method || 'Cash'}]`,
      actor: tx.received_by || 'Admin',
      meta: tx,
    });
  }

  // 5. Staff & Payroll Expense (from staff_payroll_db paid salaries)
  const payrollRuns = Array.isArray(payrollRaw?.payrollRuns) ? payrollRaw.payrollRuns : [];
  for (const pr of payrollRuns) {
    if (String(pr.status || '').toLowerCase() !== 'paid') continue;
    const amt = Math.round(Number(pr.netSalary || pr.netPay || pr.amount) || 0);
    if (amt <= 0) continue;
    entries.push({
      id: `pay_${pr.id || Math.random()}`,
      date: toIso(pr.paidDate || pr.month),
      voucherNo: `PAY-${pr.empId || pr.staffId || 'STAFF'}`,
      txType: 'Payroll',
      debitCode: '5001',
      creditCode: String(pr.paymentMethod || '').toLowerCase().includes('bank') ? '1002' : '1001',
      amount: amt,
      narration: `Salary Paid: ${pr.staffName || 'Staff'} (${pr.month || ''})`,
      actor: 'Payroll',
    });
  }

  // 6. Book Selling POS Sales (from kitabpos_db)
  const posSales = Array.isArray(posRaw?.sales) ? posRaw.sales : [];
  for (const s of posSales) {
    const amt = Math.round(Number(s.total || s.grandTotal) || 0);
    if (amt <= 0) continue;
    entries.push({
      id: `pos_${s.id || s.invoiceNo}`,
      date: toIso(s.date || s.createdAt),
      voucherNo: s.invoiceNo || `POS-${s.id}`,
      txType: 'POS',
      debitCode: String(s.paymentMethod || '').toLowerCase().includes('bank') ? '1002' : '1001',
      creditCode: '4003',
      amount: amt,
      narration: `Book POS Sale: ${s.customerName || 'Walk-in'}`,
      actor: 'POS',
    });
  }

  // 7. Manual Double-Entry Journal Vouchers
  for (const mj of manualJournals) {
    const amt = Math.round(Number(mj.amount) || 0);
    if (amt <= 0) continue;
    entries.push({
      id: mj.id,
      date: toIso(mj.date),
      voucherNo: mj.voucherNo,
      txType: 'Journal',
      debitCode: mj.debitCode,
      creditCode: mj.creditCode,
      amount: amt,
      narration: mj.narration,
      actor: mj.actor || 'Admin',
      reversed: mj.reversed,
    });
  }

  entries.sort((a, b) => a.date.localeCompare(b.date) || a.voucherNo.localeCompare(b.voucherNo));
  return { accounts: CHART_OF_ACCOUNTS, entries };
}

export interface SchoolBankAccount {
  id: string;
  nickname: string;
  accountTitle: string;
  bankName: string;
  branch: string;
  accountNumber: string;
  iban: string;
  openingBalance: number;
  openingDate: string;
  linkedLedger: string;
  lastReconciledDate: string;
  lastReconciledBalance: number;
  updatedBy: string;
  updatedAt: string;
}

export interface BankTransaction {
  id: string;
  accountId: string;
  date: string;
  type: 'IN' | 'OUT';
  amount: number;
  category: 'Fee Receipt' | 'Payroll' | 'Expense' | 'Manual Deposit' | 'Manual Withdrawal' | 'Reversal';
  reference: string;
  description: string;
  sourceType: 'fee' | 'payroll' | 'expense' | 'manual';
  sourceRef: string;
  reconciled: boolean;
  reconciledDate?: string;
  reversed?: boolean;
  createdBy: string;
  createdAt: string;
}

export interface BankAuditEntry {
  id: string;
  at: string;
  user: string;
  action: string;
}

export interface SchoolBankStore {
  accounts: SchoolBankAccount[];
  transactions: BankTransaction[];
  audit: BankAuditEntry[];
}

const STORE_KEY = 'school_bank_accounts_db';

export function maskAccountNumber(num: string): string {
  const s = String(num || '').trim();
  if (!s) return '—';
  if (s.length <= 4) return s;
  return `${'*'.repeat(Math.min(10, s.length - 4))}${s.slice(-4)}`;
}

export function computeAccountBalance(acc: SchoolBankAccount, txs: BankTransaction[]): number {
  let bal = Number(acc.openingBalance) || 0;
  for (const t of txs) {
    if (t.accountId !== acc.id) continue;
    const amt = Number(t.amount) || 0;
    bal += t.type === 'IN' ? amt : -amt;
  }
  return bal;
}

export async function loadBankStore(): Promise<SchoolBankStore> {
  try {
    const raw = await window.api.getModuleStore?.(STORE_KEY);
    if (raw && Array.isArray(raw.accounts)) {
      return {
        accounts: raw.accounts || [],
        transactions: raw.transactions || [],
        audit: raw.audit || [],
      };
    }
  } catch {}

  // Seed initial Main Fee Account from define_fee if available
  let seedBankText = 'Bank AL Habib A/C No. 01230981003275014';
  try {
    const df = await window.api.getDefineFee?.();
    if (df?.config?.bank_account_no) seedBankText = String(df.config.bank_account_no);
  } catch {}
  const acMatch = seedBankText.match(/([0-9]{6,})/);
  const today = new Date().toISOString().slice(0, 10);
  const seeded: SchoolBankStore = {
    accounts: [
      {
        id: 'acc_main_fee',
        nickname: 'Main Fee Account',
        accountTitle: 'Native Public High School',
        bankName: seedBankText.split('A/C')[0].trim() || 'Bank AL Habib',
        branch: 'Main Branch',
        accountNumber: acMatch ? acMatch[1] : '01230981003275014',
        iban: '',
        openingBalance: 0,
        openingDate: today,
        linkedLedger: 'Tuition & Fee Collection',
        lastReconciledDate: '',
        lastReconciledBalance: 0,
        updatedBy: 'System',
        updatedAt: new Date().toISOString(),
      },
    ],
    transactions: [],
    audit: [
      {
        id: `aud_${Date.now()}`,
        at: new Date().toISOString(),
        user: 'System',
        action: 'Initialized Main Fee Account from school fee settings',
      },
    ],
  };
  await saveBankStore(seeded);
  return seeded;
}

export async function saveBankStore(store: SchoolBankStore): Promise<void> {
  await window.api.setModuleStore?.({ key: STORE_KEY, data: store });
}

export async function postBankTransactionFromFee(params: {
  accountId?: string;
  amount: number;
  date: string;
  reference: string;
  studentName: string;
  admissionNo: number | string;
  monthName: string;
  paymentMethod: string;
  invoiceId?: string;
  receivedBy?: string;
}): Promise<boolean> {
  if (!params.amount || params.amount <= 0) return false;
  const store = await loadBankStore();
  const targetAcc =
    store.accounts.find((a) => a.id === params.accountId) ||
    store.accounts[0];
  if (!targetAcc) return false;

  const ref = (params.reference || params.invoiceId || '').trim() || `FEE-${params.admissionNo}`;
  const tx: BankTransaction = {
    id: `btx_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
    accountId: targetAcc.id,
    date: params.date || new Date().toISOString().slice(0, 10),
    type: 'IN',
    amount: Number(params.amount),
    category: 'Fee Receipt',
    reference: ref,
    description: `Fee Receipt (${params.paymentMethod}): ${params.studentName} (Adm #${params.admissionNo}) — ${params.monthName}`,
    sourceType: 'fee',
    sourceRef: `Adm #${params.admissionNo}${params.invoiceId ? ` • ${params.invoiceId}` : ''}`,
    reconciled: false,
    createdBy: params.receivedBy || 'Admin',
    createdAt: new Date().toISOString(),
  };

  store.transactions.push(tx);
  store.audit.unshift({
    id: `aud_${Date.now()}`,
    at: new Date().toISOString(),
    user: params.receivedBy || 'Admin',
    action: `Auto-posted Rs. ${tx.amount.toLocaleString()} to ${targetAcc.nickname} (Ref: ${ref})`,
  });
  await saveBankStore(store);
  return true;
}

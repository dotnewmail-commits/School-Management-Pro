import { FeeBillDetailedRow, FeeTransaction } from '../types';

export function toIntPkr(val: unknown): number {
  const n = Number(val);
  if (!Number.isFinite(n)) return 0;
  return Math.round(n);
}

export function formatPkr(val: unknown): string {
  return `Rs. ${toIntPkr(val).toLocaleString()}`;
}

export interface BillMetrics {
  tuition: number;
  discount: number;
  netTuition: number;
  other: number;
  admission: number;
  exam: number;
  science: number;
  arrears: number;
  lateFine: number;
  payableBefore: number;
  payableAfter: number;
  paid: number;
  transferred: number;
  balance: number;
}

export function computeBillMetrics(r: Partial<FeeBillDetailedRow>): BillMetrics {
  const tuition = toIntPkr(r.tuition_fee);
  const discount = Math.abs(toIntPkr(r.discount));
  const netTuition = Math.max(0, tuition - discount);
  const other = toIntPkr(r.other_charges);
  const admission = toIntPkr(r.admission_fee);
  const exam = toIntPkr(r.annual_exam_charges);
  const science = toIntPkr(r.annual_science_charges);
  const arrears = toIntPkr(r.arrears);
  const lateFine = toIntPkr(r.late_fee_fine);
  const payableBefore = Math.max(0, tuition - discount + other + admission + exam + science + arrears);
  const payableAfter = payableBefore + Math.max(0, lateFine);
  const paid = Math.max(0, toIntPkr(r.paid_amount));
  const transferred = Math.max(0, toIntPkr(r.arrears_transferred));
  const balance = Math.max(0, payableBefore - paid - transferred);

  return {
    tuition,
    discount,
    netTuition,
    other,
    admission,
    exam,
    science,
    arrears,
    lateFine,
    payableBefore,
    payableAfter,
    paid,
    transferred,
    balance,
  };
}

export interface FeeSummaryTotals extends BillMetrics {
  studentCount: number;
  fullyPaidCount: number;
  partialCount: number;
  unpaidCount: number;
}

export function summarizeFeeBills(rows: readonly Partial<FeeBillDetailedRow>[]): FeeSummaryTotals {
  const acc: FeeSummaryTotals = {
    studentCount: 0,
    fullyPaidCount: 0,
    partialCount: 0,
    unpaidCount: 0,
    tuition: 0,
    discount: 0,
    netTuition: 0,
    other: 0,
    admission: 0,
    exam: 0,
    science: 0,
    arrears: 0,
    lateFine: 0,
    payableBefore: 0,
    payableAfter: 0,
    paid: 0,
    transferred: 0,
    balance: 0,
  };
  for (const r of rows) {
    const m = computeBillMetrics(r);
    acc.studentCount++;
    acc.tuition += m.tuition;
    acc.discount += m.discount;
    acc.netTuition += m.netTuition;
    acc.other += m.other;
    acc.admission += m.admission;
    acc.exam += m.exam;
    acc.science += m.science;
    acc.arrears += m.arrears;
    acc.lateFine += m.lateFine;
    acc.payableBefore += m.payableBefore;
    acc.payableAfter += m.payableAfter;
    acc.paid += m.paid;
    acc.transferred += m.transferred;
    acc.balance += m.balance;

    if (m.balance === 0 && m.payableBefore > 0) acc.fullyPaidCount++;
    else if (m.paid > 0) acc.partialCount++;
    else acc.unpaidCount++;
  }
  return acc;
}

export interface TransactionSummaryTotals {
  receiptCount: number;
  uniqueStudentCount: number;
  totalReceived: number;
  cashReceived: number;
  bankReceived: number;
  onlineReceived: number;
  reversalCount: number;
  reversalAmount: number;
}

export function summarizeTransactions(txs: readonly FeeTransaction[]): TransactionSummaryTotals {
  const students = new Set<number>();
  const out: TransactionSummaryTotals = {
    receiptCount: 0,
    uniqueStudentCount: 0,
    totalReceived: 0,
    cashReceived: 0,
    bankReceived: 0,
    onlineReceived: 0,
    reversalCount: 0,
    reversalAmount: 0,
  };
  for (const t of txs) {
    const amt = toIntPkr(t.amount);
    if (Number((t as any).is_reversed) === 1 || String((t as any).entry_type || 'PAYMENT').toUpperCase() === 'REVERSAL') {
      out.reversalCount++;
      out.reversalAmount += Math.abs(amt);
      continue;
    }
    if (amt <= 0) continue;
    out.receiptCount++;
    students.add(Number(t.admission_no));
    out.totalReceived += amt;
    const method = String(t.payment_method || 'Cash').toLowerCase();
    if (method.includes('online') || method.includes('jazz') || method.includes('easy')) {
      out.onlineReceived += amt;
    } else if (method.includes('bank') || method.includes('cheque')) {
      out.bankReceived += amt;
    } else {
      out.cashReceived += amt;
    }
  }
  out.uniqueStudentCount = students.size;
  return out;
}

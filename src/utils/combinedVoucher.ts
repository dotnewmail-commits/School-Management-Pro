import { CombinedMonthBreakdownItem, CombinedReconciliationInfo, FeeBillDetailedRow } from '../types';

export const ACADEMIC_MONTHS = [
  'March', 'April', 'May', 'June', 'July', 'August',
  'September', 'October', 'November', 'December', 'January', 'February',
];

function formatCombinedBillNos(bills: FeeBillDetailedRow[]): string {
  const nos = bills.map((b) => String(b.bill_no || '').trim()).filter(Boolean);
  if (nos.length === 0) return '';
  if (nos.length === 1) return nos[0];
  const nums = nos.map((n) => (/^\d+$/.test(n) ? Number(n) : NaN));
  if (nums.every((n) => Number.isFinite(n))) {
    let contiguous = true;
    for (let i = 1; i < nums.length; i++) {
      if (nums[i] !== nums[i - 1] + 1) {
        contiguous = false;
        break;
      }
    }
    if (contiguous) return `${nums[0]}–${nums[nums.length - 1]}`;
  }
  return nos.join(', ');
}

export interface BuildCombinedOptions {
  expectedMonths?: string[];
  setRef?: string;
  batchRef?: string;
  reprintMode?: 'reprint' | 'statement' | null;
  snapshotVersion?: number;
}

/**
 * Combines 2+ existing monthly bills for the SAME student into ONE combined voucher row
 * with an informational per-month arrears breakdown and strict discrepancy reconciliation.
 * Read-only: NEVER writes bills, creates records, or mutates the ledger.
 */
export function buildCombinedStudentVoucher(
  studentBills: FeeBillDetailedRow[],
  options: BuildCombinedOptions = {}
): FeeBillDetailedRow {
  if (studentBills.length === 0) {
    throw new Error('Cannot build combined voucher from empty bill list.');
  }
  if (studentBills.length === 1) {
    const single = { ...studentBills[0] };
    if (options.expectedMonths && options.expectedMonths.length > 1) {
      const missing = options.expectedMonths.filter((m) => m !== single.month_name);
      if (missing.length > 0) {
        single.reconciliation = {
          reliable: false,
          issues: [`Missing bill(s) for: ${missing.join(', ')}`],
          blockUnsafeCollection: true,
          expected_months: options.expectedMonths,
          missing_months: missing,
        };
      }
    }
    return single;
  }

  const ordered = [...studentBills].sort((a, b) => {
    const ia = ACADEMIC_MONTHS.indexOf(a.month_name);
    const ib = ACADEMIC_MONTHS.indexOf(b.month_name);
    return (ia < 0 ? 99 : ia) - (ib < 0 ? 99 : ib);
  });

  const first = ordered[0];
  const last = ordered[ordered.length - 1];
  const issues: string[] = [];

  // Check expected months completeness if provided
  const presentSet = new Set(ordered.map((b) => b.month_name));
  const missingMonths = (options.expectedMonths || []).filter((m) => !presentSet.has(m));
  if (missingMonths.length > 0) {
    issues.push(`Missing bill(s) for: ${missingMonths.join(', ')}`);
  }

  // Check non-consecutive selection / gap months
  for (let i = 1; i < ordered.length; i++) {
    const prevIdx = ACADEMIC_MONTHS.indexOf(ordered[i - 1].month_name);
    const curIdx = ACADEMIC_MONTHS.indexOf(ordered[i].month_name);
    if (prevIdx >= 0 && curIdx >= 0 && curIdx !== prevIdx + 1) {
      issues.push(`Non-consecutive months (${ordered[i - 1].month_name} → ${ordered[i].month_name})`);
    }
  }

  const breakdown: CombinedMonthBreakdownItem[] = [];
  let totalTuition = 0;
  let totalDiscount = 0;
  let totalOther = 0;
  let totalAdm = 0;
  let totalExam = 0;
  let totalScience = 0;
  let totalOwnNet = 0;
  let totalPaid = 0;
  let adjustmentArrears = 0;
  let prevClosing = 0;
  let prevRawCarry = 0;

  for (let i = 0; i < ordered.length; i++) {
    const b = ordered[i];
    const tuition = Number(b.tuition_fee) || 0;
    const discount = Number(b.discount) || 0;
    const other = Number(b.other_charges) || 0;
    const admFee = Number(b.admission_fee) || 0;
    const exam = Number(b.annual_exam_charges) || 0;
    const science = Number(b.annual_science_charges) || 0;
    const extraCharges = other + admFee + exam + science;
    const ownNet = Math.max(0, tuition + discount + extraCharges);
    const paid = Math.max(0, Number(b.paid_amount) || 0);
    const transferred = Math.max(0, Number(b.arrears_transferred) || 0);
    const dbArrears = Math.max(0, Number(b.arrears) || 0);

    let openingArrears = dbArrears;
    let openingSource = i === 0
      ? (dbArrears > 0 ? (b.arrears_from_month || 'Manual / Prior') : '—')
      : (ordered[i - 1].month_name.slice(0, 3));

    if (i > 0) {
      const prev = ordered[i - 1];
      const prevIdx = ACADEMIC_MONTHS.indexOf(prev.month_name);
      const curIdx = ACADEMIC_MONTHS.indexOf(b.month_name);
      const isConsecutive = prevIdx >= 0 && curIdx >= 0 && curIdx === prevIdx + 1;

      if (isConsecutive) {
        if (dbArrears > 0) {
          openingArrears = dbArrears;
          if (dbArrears > prevRawCarry) {
            adjustmentArrears += dbArrears - prevRawCarry;
            openingSource = `${prev.month_name.slice(0, 3)}+Adj`;
          } else if (dbArrears < prevClosing) {
            issues.push(`${b.month_name} opening (${dbArrears}) < ${prev.month_name} unpaid closing (${prevClosing})`);
          }
        } else {
          openingArrears = prevClosing;
          if (prevClosing > 0) {
            issues.push(`Carry-forward disabled or unchained into ${b.month_name} (DB opening = 0, prior unpaid = ${prevClosing})`);
            openingSource = `${prev.month_name.slice(0, 3)}*`;
          } else {
            openingSource = '—';
          }
        }
      } else {
        openingArrears = Math.max(prevClosing, dbArrears);
        if (openingArrears > prevRawCarry) {
          adjustmentArrears += openingArrears - prevRawCarry;
        }
        openingSource = b.arrears_from_month || 'Gap';
      }
    }

    const closingBalance = Math.max(0, openingArrears + ownNet - paid - transferred);
    prevRawCarry = Math.max(0, openingArrears + ownNet - paid);
    prevClosing = closingBalance;

    totalTuition += tuition;
    totalDiscount += discount;
    totalOther += other;
    totalAdm += admFee;
    totalExam += exam;
    totalScience += science;
    totalOwnNet += ownNet;
    totalPaid += paid;

    breakdown.push({
      bill_id: b.bill_id,
      month_name: b.month_name,
      bill_no: String(b.bill_no || ''),
      tuition_fee: tuition,
      discount,
      other_charges: other,
      admission_fee: admFee,
      annual_exam_charges: exam,
      annual_science_charges: science,
      extra_charges: extraCharges,
      own_net: ownNet,
      opening_arrears: openingArrears,
      opening_source: openingSource,
      paid_amount: paid,
      credit_applied: 0,
      arrears_transferred: transferred,
      closing_balance: closingBalance,
    });
  }

  const priorArrears = Math.max(0, Number(first.arrears) || 0);
  const totalArrears = priorArrears + adjustmentArrears;
  const payableBefore = Math.max(0, totalOwnNet + totalArrears);
  const oneLateFine =
    Math.max(0, Number(first.late_fee_fine) || 0) ||
    Math.max(0, ...ordered.map((b) => Number(b.late_fee_fine) || 0));
  const lastTransferred = Math.max(0, Number(last.arrears_transferred) || 0);
  const balance = Math.max(0, payableBefore - totalPaid - lastTransferred);
  const payableAfter = Math.max(0, payableBefore + oneLateFine);

  const reconciliation: CombinedReconciliationInfo = {
    reliable: issues.length === 0,
    issues,
    blockUnsafeCollection: issues.length > 0,
    expected_months: options.expectedMonths || ordered.map((b) => b.month_name),
    missing_months: missingMonths,
  };

  const paymentStatus =
    balance === 0 && payableBefore > 0
      ? 'Paid'
      : totalPaid > 0 || lastTransferred > 0
      ? 'Partial'
      : 'Unpaid';

  const settlementState =
    balance === 0 && payableBefore > 0
      ? lastTransferred > 0 && totalPaid === 0
        ? 'SETTLED_LATER'
        : 'PAID_IN_FULL'
      : totalPaid > 0
      ? 'PARTIALLY_PAID'
      : priorArrears > 0
      ? 'CARRIED_FORWARD_IN'
      : 'UNPAID';

  const monthNames = ordered.map((b) => b.month_name);
  const combinedLabel = monthNames.join(' + ');

  return {
    ...first,
    month_name: combinedLabel,
    bill_no: formatCombinedBillNos(ordered),
    tuition_fee: totalTuition,
    discount: totalDiscount,
    other_charges: totalOther,
    admission_fee: totalAdm,
    annual_exam_charges: totalExam,
    annual_science_charges: totalScience,
    arrears: totalArrears,
    arrears_from_month: first.arrears_from_month || '',
    late_fee_fine: oneLateFine,
    payable_before: payableBefore,
    payable_after: payableAfter,
    paid_amount: totalPaid,
    arrears_transferred: lastTransferred,
    balance,
    issued_date: first.issued_date,
    due_date: first.due_date,
    expiry_date: last.expiry_date || first.expiry_date,
    payment_status: paymentStatus,
    fee_status: paymentStatus === 'Paid' ? 'Paid' : first.fee_status || 'Full',
    settlement_state: settlementState,
    transfer_note: !reconciliation.reliable
      ? `Discrepancy flagged: ${issues.join('; ')}. Verify or print separate monthly bills.`
      : priorArrears > 0 && first.arrears_from_month
      ? `Earlier rolling balances are informational. Prior unpaid arrears from ${first.arrears_from_month} (Rs. ${priorArrears.toLocaleString()}) added once.`
      : 'Earlier rolling balances are informational only (arrears never summed twice).',
    combined_months: breakdown,
    set_ref: options.setRef || first.set_ref || '',
    batch_ref: options.batchRef || first.batch_ref || '',
    reprint_mode: options.reprintMode || null,
    snapshot_version: options.snapshotVersion,
    reconciliation,
  };
}

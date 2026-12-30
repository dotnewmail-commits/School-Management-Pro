import React, { useEffect, useMemo, useRef, useState } from 'react';
import { printCacheManager } from '../utils/printCacheManager';
import { summarizeFeeBills, summarizeTransactions } from '../utils/financialCalculations';
import {
  AlertCircle,
  ArrowLeft,
  Check,
  CheckCircle2,
  Edit3,
  Layers,
  MessageCircle,
  Printer,
  RefreshCw,
  RotateCcw,
  Search,
  Trash2,
  Upload,
  Users,
  X,
} from 'lucide-react';
import { FeeBillDetailedRow, FeeBillSettings, FeeTransaction } from '../types';
import { PageSetupBar, PrintPaperSize } from '../components/PageSetupBar';
import { BillPrintType, FeeBillPrintView } from '../components/FeeBillPrintView';
import { loadBankStore, postBankTransactionFromFee, SchoolBankAccount } from '../utils/bankAccountsStore';
import { parseBarcodeToAdmNo, playScanBeep, useGlobalBarcodeWedge } from '../utils/useBarcodeScanner';
import { OfficialSignature, useSchoolBranding } from '../components/OfficialSignature';
import { StudentPaymentHistoryPrintView } from '../components/StudentPaymentHistoryPrintView';
import { FamilyFeeReportPrintView } from '../components/FamilyFeeReportPrintView';
import { FamilyVoucherPaymentModal } from '../components/FamilyVoucherPaymentModal';
import { CombinedSetPaymentModal } from '../components/CombinedSetPaymentModal';
import { FindSetReprintModal, SetReprintLaunch } from '../components/FindSetReprintModal';
import { SiblingLinkerModal } from '../components/SiblingLinkerModal';
import { buildStudentDocTitle } from '../utils/printTitle';
import { useEscapeHandler } from '../utils/shortcuts';
import { getDefaultCurrentMonth } from '../utils/currentMonth';

const DEFAULT_BILL_SETTINGS: FeeBillSettings = {
  bill_heading: 'Fee Bill',
  secondary_bank_text: '',
  bottom_note: '',
  print_new_voucher: false,
  print_picture: true,
  print_family_no: false,
  auto_save: true,
  upload_copies: 3,
  expiry_date: '2026-12-24',
  custom_months: [],
};

const MONTHS = [
  'March', 'April', 'May', 'June', 'July', 'August',
  'September', 'October', 'November', 'December', 'January', 'February',
];

function toLocalIso(d: Date): string {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

function todayLocalIso(): string {
  return toLocalIso(new Date());
}

function shiftLocalIso(daysAgo: number): string {
  const d = new Date();
  d.setDate(d.getDate() - daysAgo);
  return toLocalIso(d);
}

function fmtDate(iso?: string): string {
  if (!iso) return '';
  const m = String(iso).match(/^(\d{4})-(\d{2})-(\d{2})/);
  return m ? `${m[3]}/${m[2]}/${m[1]}` : iso;
}

// Exact same formula as electron/fee-bill-queries.cjs and MakeFeeBill.tsx (payable_before)
function calcTotalDue(r: FeeBillDetailedRow): number {
  return Math.max(
    0,
    (Number(r.tuition_fee) || 0) +
      (Number(r.discount) || 0) +
      (Number(r.other_charges) || 0) +
      (Number(r.admission_fee) || 0) +
      (Number(r.annual_exam_charges) || 0) +
      (Number(r.annual_science_charges) || 0) +
      (Number(r.arrears) || 0)
  );
}

function calcBalance(r: FeeBillDetailedRow): number {
  return Math.max(0, calcTotalDue(r) - (Number(r.paid_amount) || 0) - (Number(r.arrears_transferred) || 0));
}

type ReceiptData = {
  invoice_id: string;
  admission_no: number;
  student_name: string;
  father_name: string;
  class_name: string;
  section: string;
  mobile: string;
  month_name: string;
  session: string;
  pay_date: string;
  payment_method: string;
  total_due: number;
  amount_paid: number;
  balance_after: number;
  tuition_fee?: number;
  discount?: number;
  other_charges?: number;
  admission_fee?: number;
  annual_exam_charges?: number;
  annual_science_charges?: number;
  arrears?: number;
  late_fee_fine?: number;
  received_by?: string;
};

type PrintMode =
  | null
  | { kind: 'all_due' }
  | { kind: 'fee_card'; bill: FeeBillDetailedRow }
  | { kind: 'voucher'; printType: BillPrintType; row: FeeBillDetailedRow; month: string }
  | { kind: 'family_vouchers'; rows: FeeBillDetailedRow[]; month: string }
  | { kind: 'payment_history'; admission_no: number; studentInfo?: any }
  | { kind: 'family_report'; familyNo?: string; fatherNic?: string; admissionNo?: number }
  | { kind: 'received_report'; title: string; items: FeeTransaction[] };

type DatePreset = 'today' | 'yesterday' | '7d' | '15d' | '30d' | 'custom' | null;

interface Props {
  onBack?: () => void;
}

export const FeeCollection: React.FC<Props> = ({ onBack }) => {
  const branding = useSchoolBranding();
  const [activeTab, setActiveTab] = useState<'due' | 'received'>('due');
  const [month, setMonth] = useState(() => getDefaultCurrentMonth());
  const session = branding?.session || '2026-2027';
  const [schoolInfo, setSchoolInfo] = useState({
    school_name: 'Native School For Girls High School',
    address: '34-I A-2 Township Lahore.',
    phone: '04236303206',
  });
  const [bankAccountNo, setBankAccountNo] = useState('Bank AL Habib A/C No. 01230981003275014');
  const [billSettings, setBillSettings] = useState<FeeBillSettings>(DEFAULT_BILL_SETTINGS);

  // Top checkboxes
  const [autoSendSms, setAutoSendSms] = useState(false);
  const [barcodeMode, setBarcodeMode] = useState(false);

  // Data
  const [dueRows, setDueRows] = useState<FeeBillDetailedRow[]>([]);
  const [transactions, setTransactions] = useState<FeeTransaction[]>([]);
  const [loading, setLoading] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [toast, setToast] = useState<{ msg: string; type: 'ok' | 'err' } | null>(null);

  // Tab 1 (Fee Due) filters & form
  const [familyFilter, setFamilyFilter] = useState('');
  const [dueSearch, setDueSearch] = useState('');
  const [showPaid, setShowPaid] = useState(false);
  const [admInput, setAdmInput] = useState('');
  const [selectedAdm, setSelectedAdm] = useState<number | null>(null);
  const [amountDue, setAmountDue] = useState('');
  const [formError, setFormError] = useState('');
  const [payDate, setPayDate] = useState(todayLocalIso());
  const [payMethod, setPayMethod] = useState('Cash');
  const [bankAccounts, setBankAccounts] = useState<SchoolBankAccount[]>([]);
  const [selectedBankAccId, setSelectedBankAccId] = useState('');
  const [bankRefNo, setBankRefNo] = useState('');
  const [bottomDate, setBottomDate] = useState(todayLocalIso());
  const [lastReceipt, setLastReceipt] = useState<ReceiptData | null>(null);
  const [showSiblingModal, setShowSiblingModal] = useState(false);
  const [showFamilyPayModal, setShowFamilyPayModal] = useState(false);
  const [showCombinedSetModal, setShowCombinedSetModal] = useState(false);
  const [showFindSetModal, setShowFindSetModal] = useState(false);
  const [setReprintOverlay, setSetReprintOverlay] = useState<SetReprintLaunch | null>(null);
  const [combinedDueInfo, setCombinedDueInfo] = useState<{ label: string; amount: number; months: string[] } | null>(null);

  // Tab 2 (Fee Received detail) filters
  const [userFilterMode, setUserFilterMode] = useState<'all' | 'user'>('all');
  const [selectedOperator, setSelectedOperator] = useState('Admin');
  const [rxMonthFilter, setRxMonthFilter] = useState<string>('All');
  const [rxSearch, setRxSearch] = useState('');
  const [dateFrom, setDateFrom] = useState('');
  const [dateTo, setDateTo] = useState('');
  const [activePreset, setActivePreset] = useState<DatePreset>(null);
  const [selectedTxId, setSelectedTxId] = useState<number | null>(null);
  const [confirmDeleteTx, setConfirmDeleteTx] = useState<FeeTransaction | null>(null);
  const [editingTx, setEditingTx] = useState<FeeTransaction | null>(null);
  const [editTxForm, setEditTxForm] = useState({ amount: '', payment_method: 'Cash', pay_date: '', note: '', reason: '' });
  const [savingEditTx, setSavingEditTx] = useState(false);

  // Print preview
  const [printMode, setPrintMode] = useState<PrintMode>(null);
  const [paperSize, setPaperSize] = useState<PrintPaperSize>('A4 portrait');

  const admRef = useRef<HTMLInputElement>(null);

  useEscapeHandler(() => {
    if (printMode) { setPrintMode(null); return true; }
    if (editingTx) { setEditingTx(null); return true; }
    if (confirmDeleteTx) { setConfirmDeleteTx(null); return true; }
    if (lastReceipt) { setLastReceipt(null); return true; }
    return false;
  }, [printMode, editingTx, confirmDeleteTx, lastReceipt]);

  const openEditTx = (txOverride?: FeeTransaction) => {
    const target = txOverride || selectedTx;
    if (!target) { showToast('Select a receipt row first.', 'err'); return; }
    if (Number((target as any).is_reversed) === 1 || (target as any).entry_type === 'REVERSAL') {
      showToast('Reversed receipts cannot be edited.', 'err');
      return;
    }
    setSelectedTxId(target.id);
    setEditingTx(target);
    setEditTxForm({
      amount: String(target.amount ?? ''),
      payment_method: target.payment_method || 'Cash',
      pay_date: (target.pay_date || '').slice(0, 10),
      note: target.note || '',
      reason: '',
    });
  };

  const saveEditedTx = async () => {
    if (!editingTx) return;
    const amt = Math.round(Number(editTxForm.amount));
    if (!Number.isFinite(amt) || amt < 0) {
      showToast('Enter a valid non-negative amount.', 'err');
      return;
    }
    setSavingEditTx(true);
    try {
      await window.api.editReceipt({
        id: editingTx.id,
        amount: amt,
        payment_method: editTxForm.payment_method,
        pay_date: editTxForm.pay_date,
        note: editTxForm.note,
        reason: editTxForm.reason.trim() || 'Edited from Fee Collection',
        actor_id: 'Admin',
      });
      setEditingTx(null);
      printCacheManager.invalidateAll();
      await loadAll();
      showToast('Receipt updated and student bill balance recalculated.');
    } catch (err: any) {
      showToast(err?.message || 'Failed to update receipt.', 'err');
    } finally {
      setSavingEditTx(false);
    }
  };

  const showToast = (msg: string, type: 'ok' | 'err' = 'ok') => {
    setToast({ msg, type });
    setTimeout(() => setToast((prev) => (prev?.msg === msg ? null : prev)), 3500);
  };

  // Derive selectedDue dynamically from fresh dueRows â€” NEVER stale!
  const selectedDue = useMemo(() => {
    if (selectedAdm === null) return null;
    return dueRows.find((r) => r.admission_no === selectedAdm) || null;
  }, [dueRows, selectedAdm]);

  const applySelectionToForm = (r: FeeBillDetailedRow | null) => {
    setFormError('');
    if (!r) {
      setSelectedAdm(null);
      setAdmInput('');
      setAmountDue('');
      return;
    }
    setSelectedAdm(r.admission_no);
    setAdmInput(String(r.admission_no));
    const bal = calcBalance(r);
    setAmountDue(bal > 0 ? String(bal) : '');
  };

  const loadAll = async (keepAdmNo?: number | null) => {
    setLoading(true);
    try {
      const [bills, txs, sInfo, df, fbs, bankStore] = await Promise.all([
        window.api.listFeeBillsDetailed({ month_name: month, session, include_left: false }),
        window.api.listTransactions({}),
        window.api.getSettings(),
        window.api.getDefineFee(),
        window.api.getFeeBillSettings(),
        loadBankStore().catch(() => null),
      ]);
      if (bankStore?.accounts) {
        setBankAccounts(bankStore.accounts);
        setSelectedBankAccId((prev) => prev || bankStore.accounts[0]?.id || '');
      }
      setDueRows(bills);
      setTransactions(txs);
      if (sInfo) {
        setSchoolInfo({
          school_name: sInfo.school_name || 'Native School For Girls High School',
          address: sInfo.address || '34-I A-2 Township Lahore.',
          phone: sInfo.phone || '',
        });
      }
      if (df?.config?.bank_account_no) setBankAccountNo(df.config.bank_account_no);
      if (fbs) setBillSettings(fbs);

      let targetAdm = keepAdmNo !== undefined ? keepAdmNo : selectedAdm;
      if (keepAdmNo === null) {
        try {
          const raw = localStorage.getItem('smp_collect_fee_target');
          if (raw) {
            const parsed = JSON.parse(raw);
            if (parsed?.admission_no) targetAdm = Number(parsed.admission_no);
            localStorage.removeItem('smp_collect_fee_target');
          }
        } catch {}
      }
      if (targetAdm !== null) {
        const matched = bills.find((b) => b.admission_no === targetAdm);
        if (matched) {
          if (calcBalance(matched) <= 0) setShowPaid(true);
          applySelectionToForm(matched);
          return;
        }
      }
      // Prefer first unpaid student when auto-selecting
      const firstUnpaid = bills.find((b) => calcBalance(b) > 0) || bills[0] || null;
      applySelectionToForm(firstUnpaid);
    } catch (err: any) {
      showToast(err?.message || 'Failed to load fee data.', 'err');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadAll(null);
  }, [month]);

  useEffect(() => {
    let active = true;
    if (!selectedDue || calcBalance(selectedDue) <= 0) {
      setCombinedDueInfo(null);
      return;
    }
    window.api.getFeePaymentHistory({ admission_no: selectedDue.admission_no, session }).then((hist) => {
      if (!active || !Array.isArray(hist)) return;
      const startIdx = hist.findIndex((h) => h.month === month);
      if (startIdx < 0) {
        setCombinedDueInfo(null);
        return;
      }
      const consec: typeof hist = [];
      for (let i = startIdx; i < hist.length; i++) {
        const h = hist[i];
        if (h.status === '-' || (Number(h.balance) || 0) <= 0) break;
        consec.push(h);
      }
      if (consec.length < 2) {
        setCombinedDueInfo(null);
        return;
      }
      const priorArr = Math.max(0, Number(consec[0].arrears) || 0);
      const ownSum = consec.reduce((s, h) => s + Math.max(0, (Number(h.total) || 0) - (Number(h.arrears) || 0)), 0);
      const paidSum = consec.reduce((s, h) => s + Math.max(0, Number(h.paid) || 0), 0);
      const combinedAmt = Math.max(0, priorArr + ownSum - paidSum);
      if (combinedAmt > calcBalance(selectedDue)) {
        setCombinedDueInfo({
          label: consec.map((c) => c.short).join('+'),
          amount: combinedAmt,
          months: consec.map((c) => c.month),
        });
      } else {
        setCombinedDueInfo(null);
      }
    }).catch(() => {
      if (active) setCombinedDueInfo(null);
    });
    return () => { active = false; };
  }, [selectedDue?.admission_no, selectedDue?.balance, month, session]);

  useEffect(() => {
    const onTarget = (ev: any) => {
      const adm = Number(ev?.detail?.admission_no || 0);
      if (!adm) return;
      const matched = dueRows.find((b) => b.admission_no === adm);
      if (matched) {
        if (calcBalance(matched) <= 0) setShowPaid(true);
        applySelectionToForm(matched);
      } else {
        loadAll(adm);
      }
    };
    window.addEventListener('app:navigate-collect-fee', onTarget);
    return () => window.removeEventListener('app:navigate-collect-fee', onTarget);
  }, [dueRows]);

  const handleAdmChange = (val: string) => {
    setAdmInput(val);
    setFormError('');
    const trimmed = val.trim();
    if (!trimmed) {
      setSelectedAdm(null);
      setAmountDue('');
      return;
    }
    const parsedAdm = parseBarcodeToAdmNo(trimmed);
    const found = dueRows.find(
      (r) =>
        (parsedAdm !== null && Number(r.admission_no) === parsedAdm) ||
        String(r.admission_no) === trimmed ||
        (r.bill_no && String(r.bill_no).toLowerCase() === trimmed.toLowerCase())
    );
    if (found) {
      setSelectedAdm(found.admission_no);
      const bal = calcBalance(found);
      setAmountDue(bal > 0 ? String(bal) : '');
    } else {
      setSelectedAdm(null);
    }
  };

  const { scannerSeen: feeScannerSeen, markScannerSeen: markFeeScannerSeen } = useGlobalBarcodeWedge(
    barcodeMode,
    (code) => {
      handleAdmChange(code);
      const parsedAdm = parseBarcodeToAdmNo(code);
      const found = dueRows.find(
        (r) =>
          (parsedAdm !== null && Number(r.admission_no) === parsedAdm) ||
          String(r.admission_no) === code.trim() ||
          (r.bill_no && String(r.bill_no).toLowerCase() === code.trim().toLowerCase())
      );
      playScanBeep(Boolean(found));
      if (found) {
        setTimeout(() => handleSubmitFee(), 60);
      } else {
        showToast(`Barcode "${code}" did not match any student due in ${month}.`, 'err');
      }
    }
  );

  const filteredDue = useMemo(() => {
    const q = dueSearch.trim().toLowerCase();
    const qNorm = q.replace(/[\s-]/g, '');
    const fam = familyFilter.trim().toLowerCase();
    const famNorm = fam.replace(/[\s-]/g, '');
    return dueRows.filter((r) => {
      const bal = calcBalance(r);
      const hasSearch = Boolean(fam || q);
      if (!showPaid && !hasSearch && bal <= 0) return false;
      if (fam) {
        const rowFam = String(r.family_no || '').toLowerCase();
        const rowNic = String(r.father_nic || '').replace(/[\s-]/g, '').toLowerCase();
        if (rowFam !== fam && (!famNorm || !rowNic.includes(famNorm))) return false;
      }
      if (q) {
        const hay = `${r.admission_no} ${r.name} ${r.father_name} ${r.class_name} ${r.family_no} ${r.mobile} ${r.father_nic || ''} ${r.b_form_nic || ''}`.toLowerCase();
        const nicHay = `${r.father_nic || ''} ${r.b_form_nic || ''}`.replace(/[\s-]/g, '').toLowerCase();
        if (!hay.includes(q) && (!qNorm || !nicHay.includes(qNorm))) return false;
      }
      return true;
    });
  }, [dueRows, familyFilter, dueSearch, showPaid]);

  const selectedFamilySiblings = useMemo(() => {
    if (!selectedDue) return [] as FeeBillDetailedRow[];
    const fam = String(selectedDue.family_no || '').trim();
    const hasExplicitFam = fam !== '' && fam !== String(selectedDue.admission_no);
    const nic = String(selectedDue.father_nic || '').replace(/[\s-]/g, '').trim().toLowerCase();
    return dueRows.filter((r) => {
      if (hasExplicitFam && String(r.family_no || '').trim() === fam) return true;
      if (nic.length >= 9 && String(r.father_nic || '').replace(/[\s-]/g, '').trim().toLowerCase() === nic) return true;
      return r.admission_no === selectedDue.admission_no;
    });
  }, [dueRows, selectedDue]);

  const dueTotals = useMemo(() => {
    let totalDue = 0;
    let totalPaid = 0;
    let totalBal = 0;
    let unpaidCount = 0;
    for (const r of filteredDue) {
      const tot = calcTotalDue(r);
      const paid = Number(r.paid_amount) || 0;
      const bal = calcBalance(r);
      totalDue += tot;
      totalPaid += paid;
      totalBal += bal;
      if (bal > 0) unpaidCount += 1;
    }
    return { totalDue, totalPaid, totalBal, unpaidCount };
  }, [filteredDue]);

  const allUnpaidCount = useMemo(
    () => dueRows.filter((r) => calcBalance(r) > 0).length,
    [dueRows]
  );

  const allPaidCount = useMemo(
    () => dueRows.filter((r) => calcBalance(r) <= 0 && (Number(r.paid_amount) || 0) > 0).length,
    [dueRows]
  );

  const allZeroFeeCount = useMemo(
    () => dueRows.filter((r) => calcBalance(r) <= 0 && (Number(r.paid_amount) || 0) === 0).length,
    [dueRows]
  );

  const billToReceipt = (r: FeeBillDetailedRow, amountOverride?: number, invoiceId = 'PREVIEW'): ReceiptData => {
    const tot = calcTotalDue(r);
    const paid = amountOverride !== undefined ? amountOverride : (Number(r.paid_amount) || 0);
    const bal = calcBalance(r);
    return {
      invoice_id: invoiceId,
      admission_no: r.admission_no,
      student_name: r.name,
      father_name: r.father_name,
      class_name: r.class_name,
      section: r.section,
      mobile: r.mobile,
      month_name: r.month_name || month,
      session: r.session || session,
      pay_date: payDate,
      payment_method: payMethod,
      total_due: tot,
      amount_paid: paid,
      balance_after: bal,
      tuition_fee: r.tuition_fee,
      discount: r.discount,
      other_charges: r.other_charges,
      admission_fee: r.admission_fee,
      annual_exam_charges: r.annual_exam_charges,
      annual_science_charges: r.annual_science_charges,
      arrears: r.arrears,
      late_fee_fine: r.late_fee_fine,
      received_by: branding?.admin_name || 'Admin',
    };
  };

  // Open the EXACT same voucher design used by Set/Print Fee Bill (single / two / bank3 / bank4 copies)
  const openVoucher = async (admNo: number, monthName: string, type: BillPrintType, invoiceNo?: string) => {
    try {
      const list = await window.api.listFeeBillsDetailed({ month_name: monthName, session, include_left: true });
      const row = list.find((r) => r.admission_no === admNo);
      if (!row) {
        showToast('Fee bill for this student/month was not found.', 'err');
        return;
      }
      const rowWithReceiptNo = invoiceNo ? { ...row, receipt_no: invoiceNo } : row;
      setPrintMode({ kind: 'voucher', printType: type, row: rowWithReceiptNo, month: monthName });
    } catch (err: any) {
      showToast(err?.message || 'Could not open voucher.', 'err');
    }
  };

  const handleSubmitFee = async (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    if (isSubmitting) return;
    setFormError('');

    const target = selectedDue || dueRows.find((r) => String(r.admission_no) === admInput.trim());
    if (!target) {
      setFormError('Student not found. Check Admission No.');
      return;
    }

    const tot = calcTotalDue(target);
    const bal = calcBalance(target);
    if (tot <= 0) {
      setFormError('This student has Rs. 0 fee defined for this month.');
      return;
    }
    if (bal <= 0) {
      setFormError(`${target.name} has already paid ${month} in full.`);
      return;
    }

    const amt = Number(amountDue);
    if (!Number.isFinite(amt) || amt <= 0) {
      setFormError('Enter a valid payment amount greater than 0.');
      return;
    }

    setIsSubmitting(true);
    try {
      const idemKey = `pay:${target.admission_no}:${month}:${session}:${amt}:${Date.now()}`;
      const res: any = await window.api.collectFee({
        idempotency_key: idemKey,
        bill_id: target.bill_id || undefined,
        admission_no: target.admission_no,
        student_name: target.name,
        father_name: target.father_name,
        class_name: target.class_name,
        section: target.section,
        mobile: target.mobile,
        month_name: month,
        session,
        amount: amt,
        total: tot,
        payment_method: payMethod,
        pay_date: payDate || todayLocalIso(),
        received_by: branding?.admin_name || 'Admin',
        note:
          payMethod !== 'Cash' && bankRefNo.trim()
            ? `${month} ${session} fee collection (Ref: ${bankRefNo.trim()})`
            : `${month} ${session} fee collection`,
        strict_no_overpay: false,
        bill_snapshot: {
          student_name: target.name,
          father_name: target.father_name,
          class_name: target.class_name,
          section: target.section,
          tuition_fee: target.tuition_fee,
          discount: target.discount,
          other_charges: target.other_charges,
          admission_fee: target.admission_fee,
          annual_exam_charges: target.annual_exam_charges,
          annual_science_charges: target.annual_science_charges,
          arrears: target.arrears,
          late_fee_fine: target.late_fee_fine,
          issued_date: target.issued_date,
          due_date: target.due_date,
          expiry_date: target.expiry_date,
          bill_no: target.bill_no,
          family_no: target.family_no,
        },
      });

      const receiptObj: ReceiptData = {
        ...billToReceipt(target, amt, res.invoice_id),
        pay_date: res.pay_date || payDate,
        total_due: Number(res.total ?? tot),
        amount_paid: amt,
        balance_after: Number(res.balance ?? Math.max(0, bal - amt)),
      };

      setLastReceipt(receiptObj);
      if (payMethod === 'Bank' || payMethod === 'Online' || payMethod === 'Cheque') {
        await postBankTransactionFromFee({
          accountId: selectedBankAccId || bankAccounts[0]?.id,
          amount: amt,
          date: res.pay_date || payDate || todayLocalIso(),
          reference: bankRefNo.trim() || res.invoice_id || `FEE-${target.admission_no}`,
          studentName: target.name,
          admissionNo: target.admission_no,
          monthName: month,
          paymentMethod: payMethod,
          invoiceId: res.invoice_id,
          receivedBy: branding?.admin_name || 'Admin',
        }).catch(() => {});
        setBankRefNo('');
      }
      const settledList = Array.isArray(res.settled_months) && res.settled_months.length > 0
        ? ` | Auto-settled: ${res.settled_months.map((s: any) => `${s.month} (${s.amount})`).join(', ')}`
        : '';
      const creditExtra = Number(res.credit_remaining) > 0
        ? ` | Advance Credit: Rs. ${Number(res.credit_remaining).toLocaleString()}`
        : '';
      showToast(`Collected Rs. ${amt.toLocaleString()} (${res.invoice_id}). Balance: Rs. ${receiptObj.balance_after.toLocaleString()}${settledList}${creditExtra}`);

      if (autoSendSms && target.mobile) {
        sendWhatsAppReceipt(target.mobile, target.name, amt, receiptObj.pay_date, receiptObj.balance_after, month);
      }

      // Refresh data cleanly (keep current student if partial balance remains, else pick next unpaid)
      const keep = receiptObj.balance_after > 0 ? target.admission_no : null;
      await loadAll(keep);
      if (barcodeMode) {
        setTimeout(() => admRef.current?.focus(), 50);
      }
    } catch (err: any) {
      const msg = err?.message || 'Could not save fee payment.';
      setFormError(msg);
      showToast(msg, 'err');
    } finally {
      setIsSubmitting(false);
    }
  };

  const sendWhatsAppReceipt = (
    mobile: string,
    name: string,
    amt: number,
    dateStr: string,
    remainingBal?: number,
    billMonth?: string
  ) => {
    const clean = (mobile || '').replace(/\D/g, '');
    if (!clean) {
      showToast('No mobile number on file for this student.', 'err');
      return;
    }
    const intl = clean.startsWith('0') ? `92${clean.slice(1)}` : clean;
    const balLine = remainingBal !== undefined ? ` Remaining Balance: Rs. ${remainingBal.toLocaleString()}.` : '';
    const mLine = billMonth ? ` (${billMonth})` : '';
    const msg = encodeURIComponent(
      `${schoolInfo.school_name}: Fee of Rs. ${amt.toLocaleString()}${mLine} received for ${name} on ${fmtDate(dateStr)}.${balLine} Thank you.`
    );
    window.open(`https://wa.me/${intl}?text=${msg}`, '_blank');
  };

  // Tab 2: Fee Received detail filtering
  const operators = useMemo(() => {
    const set = new Set<string>(['Admin']);
    for (const t of transactions) {
      if (t.received_by) set.add(t.received_by);
    }
    return Array.from(set);
  }, [transactions]);

  const filteredTx = useMemo(() => {
    const q = rxSearch.trim().toLowerCase();
    return transactions.filter((t) => {
      if (userFilterMode === 'user' && (t.received_by || 'Admin') !== selectedOperator) return false;
      if (rxMonthFilter !== 'All') {
        const txMonth = t.month_name || '';
        const matchesMonth = txMonth.toLowerCase() === rxMonthFilter.toLowerCase()
          || (!txMonth && String(t.note || '').toLowerCase().startsWith(rxMonthFilter.toLowerCase()));
        if (!matchesMonth) return false;
      }
      if (dateFrom && (t.pay_date || '') < dateFrom) return false;
      if (dateTo && (t.pay_date || '') > dateTo) return false;
      if (q) {
        const hay = `${t.admission_no} ${t.student_name} ${t.father_name} ${t.class_name} ${t.invoice_id} ${t.bill_no || ''} ${t.set_ref || ''} ${t.payment_method} ${t.month_name || ''}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [transactions, userFilterMode, selectedOperator, rxMonthFilter, dateFrom, dateTo, rxSearch]);

  const selectedTx = useMemo(
    () => filteredTx.find((t) => t.id === selectedTxId) || null,
    [filteredTx, selectedTxId]
  );

  const rxTotal = useMemo(
    () => filteredTx.reduce((sum, t) => sum + (Number(t.amount) || 0), 0),
    [filteredTx]
  );

  const applyDatePreset = (preset: DatePreset, daysAgoStart: number, daysAgoEnd = 0) => {
    setActivePreset(preset);
    setDateFrom(shiftLocalIso(daysAgoStart));
    setDateTo(shiftLocalIso(daysAgoEnd));
  };

  const resetRxFilters = () => {
    setDateFrom('');
    setDateTo('');
    setRxSearch('');
    setRxMonthFilter('All');
    setUserFilterMode('all');
    setActivePreset(null);
  };

  const handleApplyRxSearch = async () => {
    if (dateFrom && dateTo && dateFrom > dateTo) {
      showToast('"From" date cannot be after "To" date.', 'err');
      return;
    }
    await loadAll(selectedAdm);
    showToast(`Showing ${filteredTx.length} matching receipt(s).`);
  };

  const printPresetReport = (title: string, daysAgoStart: number, daysAgoEnd = 0) => {
    const f = shiftLocalIso(daysAgoStart);
    const t = shiftLocalIso(daysAgoEnd);
    const items = transactions.filter((tx) => {
      if (userFilterMode === 'user' && (tx.received_by || 'Admin') !== selectedOperator) return false;
      const d = tx.pay_date || '';
      return d >= f && d <= t;
    });
    setPaperSize('A4 portrait');
    setPrintMode({
      kind: 'received_report',
      title: `${title} (${fmtDate(f)}${f !== t ? ` - ${fmtDate(t)}` : ''})`,
      items,
    });
  };

  const requestDeleteTx = () => {
    if (!selectedTx) {
      showToast('Select a transaction row first.', 'err');
      return;
    }
    setConfirmDeleteTx(selectedTx);
  };

  const confirmAndDeleteTx = async () => {
    if (!confirmDeleteTx) return;
    try {
      await window.api.deleteTransaction(confirmDeleteTx.id);
      printCacheManager.invalidateAll();
      setSelectedTxId(null);
      setConfirmDeleteTx(null);
      showToast(`Deleted receipt ${confirmDeleteTx.invoice_id} and restored balance.`);
      await loadAll(confirmDeleteTx.admission_no);
    } catch (err: any) {
      showToast(err?.message || 'Failed to delete transaction.', 'err');
    }
  };

  const handleExportPortal = () => {
    const blob = new Blob([JSON.stringify({ month, session, rows: filteredDue }, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `fee_due_${month}_${session}.json`;
    a.click();
    URL.revokeObjectURL(url);
    showToast('Fee detail JSON exported.');
  };

  // --- PRINT VIEWS ---
  if (setReprintOverlay) {
    return (
      <FeeBillPrintView
        printType={setReprintOverlay.printType}
        month={setReprintOverlay.monthLabel}
        session={session}
        schoolName={schoolInfo.school_name}
        schoolAddress={schoolInfo.address}
        schoolPhone={schoolInfo.phone}
        bankAccountNo={bankAccountNo}
        secondaryBankText={billSettings.secondary_bank_text}
        expiryDate={billSettings.expiry_date}
        settings={billSettings}
        rows={setReprintOverlay.rows}
        activeRow={setReprintOverlay.rows[0]}
        bulkRows={setReprintOverlay.rows}
        isReceipt={Boolean(setReprintOverlay.isReceipt)}
        onClose={() => setSetReprintOverlay(null)}
      />
    );
  }
  if (printMode && printMode.kind === 'voucher') {
    return (
      <FeeBillPrintView
        printType={printMode.printType}
        month={printMode.month}
        session={session}
        schoolName={schoolInfo.school_name}
        schoolAddress={schoolInfo.address}
        schoolPhone={schoolInfo.phone}
        bankAccountNo={bankAccountNo}
        secondaryBankText={billSettings.secondary_bank_text}
        expiryDate={billSettings.expiry_date}
        settings={{ ...billSettings, bill_heading: 'Received Voucher' }}
        rows={[printMode.row]}
        activeRow={printMode.row}
        isReceipt
        onClose={() => setPrintMode(null)}
      />
    );
  }

  if (printMode && printMode.kind === 'family_vouchers') {
    return (
      <FeeBillPrintView
        printType="single"
        month={printMode.month}
        session={session}
        schoolName={schoolInfo.school_name}
        schoolAddress={schoolInfo.address}
        schoolPhone={schoolInfo.phone}
        bankAccountNo={bankAccountNo}
        secondaryBankText={billSettings.secondary_bank_text}
        expiryDate={billSettings.expiry_date}
        settings={billSettings}
        rows={printMode.rows}
        activeRow={printMode.rows[0]}
        bulkRows={printMode.rows}
        onClose={() => setPrintMode(null)}
      />
    );
  }

  if (printMode && printMode.kind === 'payment_history') {
    return (
      <StudentPaymentHistoryPrintView
        admissionNo={printMode.admission_no}
        studentInfo={printMode.studentInfo}
        session={session}
        onBack={() => setPrintMode(null)}
      />
    );
  }

  if (printMode && printMode.kind === 'family_report') {
    return (
      <FamilyFeeReportPrintView
        familyNo={printMode.familyNo}
        fatherNic={printMode.fatherNic}
        admissionNo={printMode.admissionNo}
        session={session}
        onBack={() => setPrintMode(null)}
      />
    );
  }

  if (printMode) {
    return (
      <div className="space-y-3 p-3 bg-slate-100 h-full overflow-y-auto print:h-auto print:overflow-visible print:p-0 print:bg-white">
        <PageSetupBar
          title={
            printMode.kind === 'all_due' ? `Fee Due Detail â€” ${month} ${session}` :
            printMode.kind === 'fee_card' ? 'Fee Card (11x8 inches)' :
            printMode.title
          }
          documentTitle={
            printMode.kind === 'fee_card'
              ? buildStudentDocTitle(printMode.bill, 'Fee Card')
              : printMode.kind === 'all_due'
                ? `Fee Due Detail - ${month} ${session}`
                : printMode.title
          }
          defaultSize={paperSize}
          onSizeChange={setPaperSize}
          onClose={() => setPrintMode(null)}
        />

        {printMode.kind === 'all_due' && (() => {
          const grouped = new Map<string, FeeBillDetailedRow[]>();
          for (const r of filteredDue) {
            const key = `${r.class_name || ''} ${r.section || ''}`.trim() || 'Unassigned';
            if (!grouped.has(key)) grouped.set(key, []);
            grouped.get(key)!.push(r);
          }
          const entries = Array.from(grouped.entries())
            .sort((a, b) => a[0].localeCompare(b[0]))
            .map(([k, arr]) => [k, [...arr].sort((a, b) => Number(a.admission_no) - Number(b.admission_no))] as [string, any[]]);

          return (
            <div className="print-sheet bg-white mx-auto p-4 border border-slate-300 shadow-sm text-black text-[10px]" style={{ maxWidth: paperSize.includes('landscape') ? '1050px' : '780px' }}>
              <div className="flex items-start justify-between gap-3 mb-2">
                <img
                  src="/api/asset/mono.jpg"
                  alt=""
                  className="w-12 h-12 object-contain shrink-0"
                  onError={(e) => { (e.target as HTMLImageElement).style.display = 'none'; }}
                />
                <div className="flex-1 text-center leading-tight">
                  <div className="text-base font-bold">{schoolInfo.school_name}</div>
                  <div className="text-[11px] font-semibold">{schoolInfo.address}</div>
                  <div className="text-[11px] font-bold mt-0.5">Fee Due Detail â€” {month}, {session}</div>
                </div>
                <div className="text-[10px] font-bold shrink-0">Page 1</div>
              </div>

              <table className="w-full border-collapse border border-black text-[9.5px]">
                <thead>
                  <tr className="bg-white font-bold">
                    <th className="border border-black p-1 w-[5%]">S.#</th>
                    <th className="border border-black p-1 w-[10%]">Admission No.</th>
                    <th className="border border-black p-1 text-left w-[20%]">Student's Name</th>
                    <th className="border border-black p-1 text-left w-[20%]">Father's Name</th>
                    <th className="border border-black p-1 text-right w-[10%]">Total Due</th>
                    <th className="border border-black p-1 text-right w-[10%]">Total Paid</th>
                    <th className="border border-black p-1 text-right w-[10%]">Balance</th>
                    <th className="border border-black p-1 text-center w-[15%]">Mobile No.</th>
                  </tr>
                </thead>
                <tbody>
                  {entries.map(([clsLabel, list]) => {
                    let gDue = 0;
                    let gPaid = 0;
                    let gBal = 0;
                    return (
                      <React.Fragment key={clsLabel}>
                        {list.map((r, i) => {
                          const tot = calcTotalDue(r);
                          const paid = Number(r.paid_amount) || 0;
                          const bal = Math.max(0, tot - paid);
                          gDue += tot;
                          gPaid += paid;
                          gBal += bal;
                          return (
                            <tr key={r.admission_no}>
                              <td className="border border-black p-1 text-center">{i + 1}</td>
                              <td className="border border-black p-1 text-center font-mono">{r.admission_no}</td>
                              <td className="border border-black p-1 font-semibold uppercase">{r.name}</td>
                              <td className="border border-black p-1 uppercase">{r.father_name}</td>
                              <td className="border border-black p-1 text-right font-mono">{tot}</td>
                              <td className="border border-black p-1 text-right font-mono">{paid}</td>
                              <td className="border border-black p-1 text-right font-mono">{bal}</td>
                              <td className="border border-black p-1 text-center font-mono">{r.mobile || ''}</td>
                            </tr>
                          );
                        })}
                        <tr className="font-bold bg-slate-50">
                          <td colSpan={4} className="border border-black p-1 text-center">
                            Total Due of Class: {clsLabel}
                          </td>
                          <td className="border border-black p-1 text-right font-mono">{gDue}</td>
                          <td className="border border-black p-1 text-right font-mono">{gPaid}</td>
                          <td className="border border-black p-1 text-right font-mono">{gBal}</td>
                          <td className="border border-black p-1"></td>
                        </tr>
                      </React.Fragment>
                    );
                  })}
                  {entries.length === 0 && (
                    <tr>
                      <td colSpan={8} className="border border-black p-4 text-center">No unpaid fee records for {month}, {session}.</td>
                    </tr>
                  )}
                  <tr className="font-bold bg-slate-100">
                    <td colSpan={4} className="border border-black p-1 text-right">Grand Total ({dueTotals.unpaidCount} unpaid):</td>
                    <td className="border border-black p-1 text-right font-mono">{dueTotals.totalDue}</td>
                    <td className="border border-black p-1 text-right font-mono">{dueTotals.totalPaid}</td>
                    <td className="border border-black p-1 text-right font-mono">{dueTotals.totalBal}</td>
                    <td className="border border-black p-1"></td>
                  </tr>
                </tbody>
              </table>
            </div>
          );
        })()}

        {printMode.kind === 'fee_card' && (() => {
          let netTuition = 0, netDisc = 0, netExam = 0, netPaid = 0;
          const cardRows = MONTHS.map((m) => {
            const mTx = transactions.filter(
              (t) =>
                t.admission_no === printMode.bill.admission_no &&
                ((t.month_name || '').toLowerCase() === m.toLowerCase() ||
                  (!t.month_name && String(t.note || '').toLowerCase().startsWith(m.toLowerCase())))
            );
            const isCurrent = m === month;
            const paidSum = mTx.reduce((s, t) => s + (Number(t.amount) || 0), 0);
            const latestDate = mTx.length ? fmtDate(mTx[0].pay_date) : '/ /';
            const tFee = isCurrent ? Number(printMode.bill.tuition_fee) || 0 : (mTx.length ? Number(printMode.bill.tuition_fee) || 0 : 0);
            const disc = isCurrent ? Number(printMode.bill.discount) || 0 : (mTx.length ? Number(printMode.bill.discount) || 0 : 0);
            const adm = isCurrent ? Number(printMode.bill.admission_fee) || 0 : 0;
            const exam = isCurrent ? Number(printMode.bill.annual_exam_charges) || 0 : 0;
            const sci = isCurrent ? Number(printMode.bill.annual_science_charges) || 0 : 0;
            const arr = isCurrent ? Number(printMode.bill.arrears) || 0 : 0;
            const fine = isCurrent ? Number(printMode.bill.late_fee_fine) || 0 : 0;
            const tot = isCurrent ? calcTotalDue(printMode.bill) : (mTx.length ? Number(mTx[0].total) || paidSum : 0);
            const bal = Math.max(0, tot - paidSum);
            netTuition += tFee;
            netDisc += disc;
            netExam += exam;
            netPaid += paidSum;
            return { m, tFee, disc, adm, exam, sci, arr, fine, tot, paidSum, bal, latestDate };
          });
          const stamp = new Date().toLocaleString('en-US', {
            weekday: 'long', year: 'numeric', month: 'long', day: 'numeric',
            hour: 'numeric', minute: '2-digit', second: '2-digit',
          });
          return (
            <div className="print-sheet bg-white p-4 border border-black text-black text-[10px] mx-auto" style={{ maxWidth: '280mm' }}>
              <div className="flex items-start justify-between gap-3 mb-2">
                <img
                  src="/api/asset/mono.jpg"
                  alt=""
                  className="w-12 h-12 object-contain shrink-0"
                  onError={(e) => { (e.target as HTMLImageElement).style.display = 'none'; }}
                />
                <div className="flex-1 text-center leading-tight">
                  <div className="font-bold text-base">{schoolInfo.school_name}</div>
                  <div className="text-[11px] font-semibold">{schoolInfo.address}</div>
                  <div className="text-[10px] font-bold">{bankAccountNo}</div>
                  <div className="text-sm font-bold italic underline mt-0.5">Fee Card {session}</div>
                </div>
                <div className="w-12 shrink-0" />
              </div>

              <table className="w-full border-collapse border border-black text-[9.5px]">
                <thead>
                  <tr className="font-bold text-left border-b border-black">
                    <td colSpan={4} className="border border-black px-1.5 py-1">Students Name: {printMode.bill.name}</td>
                    <td colSpan={4} className="border border-black px-1.5 py-1">Father Name: {printMode.bill.father_name}</td>
                    <td colSpan={2} className="border border-black px-1.5 py-1">Admission No. &nbsp; {printMode.bill.admission_no}</td>
                    <td colSpan={2} className="border border-black px-1.5 py-1">Family No. &nbsp; {printMode.bill.family_no}</td>
                    <td colSpan={3} className="border border-black px-1.5 py-1">Class: {printMode.bill.class_name} {printMode.bill.section}</td>
                  </tr>
                  <tr className="bg-white font-bold text-center">
                    <th className="border border-black p-1">Months/<br />Installment</th>
                    <th className="border border-black p-1">Tuition<br />Fee</th>
                    <th className="border border-black p-1">Discount<br />/Subsidy</th>
                    <th className="border border-black p-1 w-4"></th>
                    <th className="border border-black p-1">Admission<br />Fee</th>
                    <th className="border border-black p-1">Annual<br />Exam</th>
                    <th className="border border-black p-1">Annual<br />Science</th>
                    <th className="border border-black p-1">Arrears</th>
                    <th className="border border-black p-1">Late Fee<br />Fine</th>
                    <th className="border border-black p-1">Total Due</th>
                    <th className="border border-black p-1">Paid before<br />due date</th>
                    <th className="border border-black p-1">Paid after<br />due date</th>
                    <th className="border border-black p-1">Total Paid</th>
                    <th className="border border-black p-1">Balance</th>
                    <th className="border border-black p-1">Received<br />Date</th>
                  </tr>
                </thead>
                <tbody>
                  {cardRows.map((c) => (
                    <tr key={c.m}>
                      <td className="border border-black px-1.5 py-1 font-bold">{c.m}</td>
                      <td className="border border-black px-1 py-1 text-right font-mono">{c.tFee || ''}</td>
                      <td className="border border-black px-1 py-1 text-right font-mono text-red-700">{c.disc ? Math.abs(c.disc) : ''}</td>
                      <td className="border border-black px-1 py-1"></td>
                      <td className="border border-black px-1 py-1 text-right font-mono">{c.adm || ''}</td>
                      <td className="border border-black px-1 py-1 text-right font-mono">{c.exam || ''}</td>
                      <td className="border border-black px-1 py-1 text-right font-mono">{c.sci || ''}</td>
                      <td className="border border-black px-1 py-1 text-right font-mono">{c.arr || ''}</td>
                      <td className="border border-black px-1 py-1 text-right font-mono">{c.fine || ''}</td>
                      <td className="border border-black px-1 py-1 text-right font-mono font-bold">{c.tot || ''}</td>
                      <td className="border border-black px-1 py-1 text-right font-mono">{c.paidSum || ''}</td>
                      <td className="border border-black px-1 py-1 text-right font-mono"></td>
                      <td className="border border-black px-1 py-1 text-right font-mono font-bold">{c.paidSum || ''}</td>
                      <td className="border border-black px-1 py-1 text-right font-mono">{c.tot > 0 ? c.bal : ''}</td>
                      <td className="border border-black px-1 py-1 text-center font-mono text-[8.5px]">{c.latestDate}</td>
                    </tr>
                  ))}
                  <tr className="font-bold bg-slate-50">
                    <td className="border border-black px-1.5 py-1 text-center">Net Total</td>
                    <td className="border border-black px-1 py-1 text-right font-mono">{netTuition}</td>
                    <td className="border border-black px-1 py-1 text-right font-mono text-red-700">{Math.abs(netDisc)}</td>
                    <td className="border border-black px-1 py-1"></td>
                    <td className="border border-black px-1 py-1"></td>
                    <td className="border border-black px-1 py-1 text-right font-mono">{netExam || ''}</td>
                    <td className="border border-black px-1 py-1"></td>
                    <td className="border border-black px-1 py-1"></td>
                    <td className="border border-black px-1 py-1"></td>
                    <td className="border border-black px-1 py-1"></td>
                    <td className="border border-black px-1 py-1"></td>
                    <td className="border border-black px-1 py-1"></td>
                    <td className="border border-black px-1 py-1 text-right font-mono">{netPaid}</td>
                    <td className="border border-black px-1 py-1"></td>
                    <td className="border border-black px-1 py-1"></td>
                  </tr>
                </tbody>
              </table>

              <div className="flex items-end justify-between mt-3 text-[9.5px]">
                <span>Issue Date &amp; time: &nbsp; {stamp}</span>
                <div className="pr-4">
                  <OfficialSignature role="accountant" label={branding?.admin_name || 'Admin'} showStamp compact />
                </div>
              </div>
            </div>
          );
        })()}

        {printMode.kind === 'received_report' && (() => {
          const byDate = new Map<string, FeeTransaction[]>();
          let cashSum = 0, bankSum = 0, onlineSum = 0;
          for (const tx of printMode.items) {
            const d = tx.pay_date || '';
            if (!byDate.has(d)) byDate.set(d, []);
            byDate.get(d)!.push(tx);
            const amt = Number(tx.amount) || 0;
            const m = String(tx.payment_method || 'Cash').toLowerCase();
            if (m.includes('bank') || m.includes('cheque')) bankSum += amt;
            else if (m.includes('online')) onlineSum += amt;
            else cashSum += amt;
          }
          const netTotal = cashSum + bankSum + onlineSum;

          return (
            <div className="print-sheet bg-white mx-auto p-4 border border-slate-300 shadow-sm text-black text-[10px]" style={{ maxWidth: paperSize.includes('landscape') ? '1050px' : '780px' }}>
              <div className="flex items-start justify-between gap-3 mb-2">
                <img
                  src="/api/asset/mono.jpg"
                  alt=""
                  className="w-12 h-12 object-contain shrink-0"
                  onError={(e) => { (e.target as HTMLImageElement).style.display = 'none'; }}
                />
                <div className="flex-1 text-center leading-tight">
                  <div className="text-base font-bold">{schoolInfo.school_name}</div>
                  <div className="text-[11px] font-semibold">{schoolInfo.address}</div>
                  <div className="text-[11px] font-bold mt-0.5">{printMode.title}</div>
                </div>
                <div className="text-[10px] font-bold shrink-0">Page 1</div>
              </div>

              <table className="w-full border-collapse border border-black text-[9.5px]">
                <thead>
                  <tr className="bg-white font-bold">
                    <th className="border border-black p-1">Sr.<br />No.</th>
                    <th className="border border-black p-1">Admission No.</th>
                    <th className="border border-black p-1 text-left">Student's Name</th>
                    <th className="border border-black p-1 text-left">Father's Name</th>
                    <th className="border border-black p-1">Class</th>
                    <th className="border border-black p-1 text-right">Amount</th>
                    <th className="border border-black p-1">Invoice<br />No.</th>
                    <th className="border border-black p-1">Received<br />by</th>
                    <th className="border border-black p-1">Received<br />method</th>
                  </tr>
                </thead>
                <tbody>
                  {Array.from(byDate.entries()).map(([dKey, list]) => {
                    const daySum = list.reduce((s, x) => s + (Number(x.amount) || 0), 0);
                    return (
                      <React.Fragment key={dKey}>
                        {list.map((tx, idx) => (
                          <tr key={tx.id}>
                            <td className="border border-black p-1 text-center">{idx + 1}</td>
                            <td className="border border-black p-1 text-right font-mono">{tx.admission_no}</td>
                            <td className="border border-black p-1 font-semibold">{tx.student_name}</td>
                            <td className="border border-black p-1">{tx.father_name}</td>
                            <td className="border border-black p-1">{tx.class_name} {tx.section}</td>
                            <td className="border border-black p-1 text-right font-mono">{Number(tx.amount)}</td>
                            <td className="border border-black p-1 text-center font-mono">{tx.invoice_id}</td>
                            <td className="border border-black p-1">{tx.received_by || 'Admin'}</td>
                            <td className="border border-black p-1">{tx.payment_method || 'Cash'}</td>
                          </tr>
                        ))}
                        <tr className="font-bold bg-slate-200/80">
                          <td colSpan={2} className="border-none"></td>
                          <td colSpan={3} className="border border-black p-1 text-center">
                            Total of {dKey ? fmtDate(dKey) : '/ /'}
                          </td>
                          <td className="border border-black p-1 text-right font-mono">{daySum}</td>
                          <td colSpan={3} className="border-none"></td>
                        </tr>
                      </React.Fragment>
                    );
                  })}
                  {printMode.items.length === 0 && (
                    <tr>
                      <td colSpan={9} className="border border-black p-4 text-center">No fee received records for this period.</td>
                    </tr>
                  )}
                </tbody>
              </table>

              <div className="flex justify-center mt-4">
                <table className="border-collapse border border-black text-[10px] w-64">
                  <tbody>
                    <tr>
                      <td className="border border-black px-2 py-0.5 font-bold">Received by Cash:</td>
                      <td className="border border-black px-2 py-0.5 text-right font-mono font-bold w-24">{cashSum || ''}</td>
                    </tr>
                    <tr>
                      <td className="border border-black px-2 py-0.5 font-bold">Received by Bank:</td>
                      <td className="border border-black px-2 py-0.5 text-right font-mono font-bold">{bankSum || ''}</td>
                    </tr>
                    <tr>
                      <td className="border border-black px-2 py-0.5 font-bold">Received by Online:</td>
                      <td className="border border-black px-2 py-0.5 text-right font-mono font-bold">{onlineSum || ''}</td>
                    </tr>
                    <tr className="bg-slate-300 font-extrabold">
                      <td className="border border-black px-2 py-1 text-center">Net Total</td>
                      <td className="border border-black px-2 py-1 text-right font-mono">{netTotal}</td>
                    </tr>
                  </tbody>
                </table>
              </div>

              <div className="flex justify-end mt-6 pr-6">
                <OfficialSignature role="accountant" label={branding?.admin_name || 'Admin'} showStamp />
              </div>
            </div>
          );
        })()}
      </div>
    );
  }

  const selectedBalance = selectedDue ? calcBalance(selectedDue) : 0;
  const selectedTotalDue = selectedDue ? calcTotalDue(selectedDue) : 0;
  const selectedAlreadyPaid = selectedDue ? (Number(selectedDue.paid_amount) || 0) : 0;

  return (
    <div className={`bg-[#f1f6bc] border border-[#b5be70] rounded-lg p-2 min-h-full lg:h-full lg:max-h-full overflow-y-auto lg:overflow-hidden flex flex-col gap-1.5 text-slate-900 relative ${showFamilyPayModal ? 'print:bg-transparent print:border-0 print:p-0 print:overflow-visible' : ''}`}>
      <div className={showFamilyPayModal ? 'print:hidden contents' : 'contents'}>
      {/* Top Header Bar */}
      <div className="bg-[#c9db4c] border border-[#9fb032] rounded px-3 py-1.5 flex flex-wrap items-center justify-between gap-2 shrink-0">
        <div className="flex items-center gap-3">
          <h1 className="text-base font-extrabold text-slate-900">Fee Collection</h1>
          {toast && (
            <span
              className={`px-2.5 py-0.5 text-white rounded-full text-[11px] font-bold flex items-center gap-1 shadow-sm ${
                toast.type === 'err' ? 'bg-red-700' : 'bg-emerald-700'
              }`}
            >
              {toast.type === 'err' ? <AlertCircle className="w-3 h-3" /> : <Check className="w-3 h-3" />}
              {toast.msg}
            </span>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-4 text-xs font-bold">
          <div className="flex items-center gap-1.5">
            <span className="text-emerald-900">Month</span>
            <select
              value={month}
              onChange={(e) => setMonth(e.target.value)}
              className="px-2 py-0.5 bg-white border border-slate-400 rounded text-emerald-900 font-bold"
            >
              {MONTHS.map((m) => <option key={m} value={m}>{m}</option>)}
            </select>
          </div>
          <span className="text-slate-700">Operator: <strong className="text-slate-900">{branding?.admin_name || 'Admin'}</strong></span>
        </div>

        <div className="flex flex-col text-[11px] font-semibold">
          <label className="flex items-center gap-1.5 cursor-pointer">
            <input type="checkbox" checked={autoSendSms} onChange={(e) => setAutoSendSms(e.target.checked)} />
            Auto send SMS for fee paid
          </label>
          <label className="flex items-center gap-1.5 cursor-pointer">
            <input type="checkbox" checked={barcodeMode} onChange={(e) => setBarcodeMode(e.target.checked)} />
            Fee collection through barcode
          </label>
        </div>
      </div>

      {/* Tabs */}
      <div className="flex items-center justify-between border-b border-slate-400 px-1 shrink-0">
        <div className="flex items-center gap-1">
          <button
            onClick={() => setActiveTab('due')}
            className={`px-3 py-1 text-xs font-extrabold border border-b-0 rounded-t flex items-center gap-1.5 ${
              activeTab === 'due'
                ? 'bg-white text-red-600 border-slate-500 -mb-px z-10'
                : 'bg-[#e3ea9d] text-slate-700 border-slate-400 hover:bg-[#edf3b5]'
            }`}
          >
            Fee Due
            <span className="px-1.5 py-0 rounded-full bg-red-100 text-red-700 text-[10px] font-bold">
              {allUnpaidCount}
            </span>
          </button>
          <button
            onClick={() => setActiveTab('received')}
            className={`px-3 py-1 text-xs font-extrabold border border-b-0 rounded-t flex items-center gap-1.5 ${
              activeTab === 'received'
                ? 'bg-white text-emerald-800 border-slate-500 -mb-px z-10'
                : 'bg-[#e3ea9d] text-slate-700 border-slate-400 hover:bg-[#edf3b5]'
            }`}
          >
            Fee Received detail
            <span className="px-1.5 py-0 rounded-full bg-emerald-100 text-emerald-800 text-[10px] font-bold">
              {transactions.length}
            </span>
          </button>
        </div>
        {loading && <span className="text-[11px] font-semibold text-slate-600 pr-2">Syncing...</span>}
      </div>

      {/* TAB 1: FEE DUE */}
      {activeTab === 'due' && (
        <div className="flex-1 min-h-0 flex flex-col lg:flex-row gap-2 overflow-hidden">
          {/* Left Table Section */}
          <div className="flex-1 min-w-0 min-h-0 bg-white border border-slate-400 rounded p-2 flex flex-col gap-1.5">
            <div className="flex flex-wrap items-center gap-2 text-xs shrink-0">
              <div className="flex items-center gap-1">
                <label className="font-bold">Family / CNIC:</label>
                <input
                  value={familyFilter}
                  onChange={(e) => setFamilyFilter(e.target.value)}
                  placeholder="FAM-# or Father CNIC"
                  className="w-32 px-2 py-0.5 bg-white border border-slate-400 rounded text-xs font-mono"
                />
              </div>
              <div className="flex items-center gap-1">
                <label className="font-bold">Search:</label>
                <input
                  value={dueSearch}
                  onChange={(e) => setDueSearch(e.target.value)}
                  placeholder="Adm No, Name, Father CNIC..."
                  className="w-44 px-2 py-0.5 bg-white border border-slate-400 rounded text-xs"
                />
              </div>
              <button
                type="button"
                onClick={() => setShowFamilyPayModal(true)}
                className="px-2.5 py-1 bg-emerald-600 hover:bg-emerald-700 text-white rounded font-bold flex items-center gap-1 text-[11px]"
                title="Open Family-Wise Fee Voucher & Single Payment"
              >
                <Users className="w-3.5 h-3.5" /> Family Voucher &amp; Pay
              </button>
              <button
                type="button"
                onClick={() => setShowCombinedSetModal(true)}
                className="px-2.5 py-1 bg-indigo-700 hover:bg-indigo-800 border border-indigo-800 text-white rounded font-bold flex items-center gap-1 text-[11px] shadow-xs"
                title="Search & Collect Combined / Summer Voucher Set (FIFO oldest-first)"
              >
                <Layers className="w-3.5 h-3.5" /> Combined / Summer Pay
              </button>
              <button
                type="button"
                onClick={() => setShowFindSetModal(true)}
                className="px-2.5 py-1 bg-amber-100 hover:bg-amber-200 border border-amber-400 text-amber-950 rounded font-bold flex items-center gap-1 text-[11px]"
                title="Find Saved Voucher Set / Reprint Snapshot or Current Statement"
              >
                <Printer className="w-3.5 h-3.5" /> Find Set / Reprint
              </button>
              {(familyFilter.trim() || selectedDue) && (
                <button
                  type="button"
                  onClick={() =>
                    setPrintMode({
                      kind: 'family_report',
                      familyNo: familyFilter.trim() || selectedDue?.family_no,
                      fatherNic: selectedDue?.father_nic,
                      admissionNo: selectedDue?.admission_no,
                    })
                  }
                  className="px-2.5 py-1 bg-indigo-50 hover:bg-indigo-100 border border-indigo-400 text-indigo-800 rounded font-bold flex items-center gap-1 text-[11px]"
                  title="Print Family Siblings Fee & Payment History Report PDF"
                >
                  <Users className="w-3.5 h-3.5" /> Family PDF
                </button>
              )}
              <button
                onClick={() => { setPaperSize('A4 portrait'); setPrintMode({ kind: 'all_due' }); }}
                className="px-2.5 py-1 bg-white hover:bg-blue-50 border border-slate-400 rounded font-bold flex items-center gap-1 text-[11px]"
              >
                <Printer className="w-3.5 h-3.5" /> Print All Due
              </button>
              <button
                onClick={() => { setFamilyFilter(''); setDueSearch(''); setShowPaid(false); }}
                className="px-2.5 py-1 bg-white hover:bg-slate-100 border border-slate-400 rounded font-bold text-[11px]"
              >
                All Due
              </button>
              <label className="flex items-center gap-1 text-[11px] font-bold text-slate-700 cursor-pointer ml-auto whitespace-nowrap">
                <input type="checkbox" checked={showPaid} onChange={(e) => setShowPaid(e.target.checked)} />
                {allZeroFeeCount > 0
                  ? `Show Paid (${allPaidCount}) / Free (${allZeroFeeCount})`
                  : `Show Paid (${allPaidCount})`}
              </label>
            </div>

            <div className="flex-1 min-h-0 overflow-auto border border-slate-400">
              <table className="w-full text-[11px] border-collapse">
                <thead className="bg-slate-100 sticky top-0 border-b border-slate-400 font-bold text-slate-900">
                  <tr>
                    <th className="border-r border-slate-300 px-2 py-1 text-center">Admission No.</th>
                    <th className="border-r border-slate-300 px-2 py-1 text-center">Bill No.</th>
                    <th className="border-r border-slate-300 px-2 py-1 text-left">Student's Name</th>
                    <th className="border-r border-slate-300 px-2 py-1 text-left">Class</th>
                    <th className="border-r border-slate-300 px-2 py-1 text-right">Total Due</th>
                    <th className="border-r border-slate-300 px-2 py-1 text-right">Total Paid</th>
                    <th className="border-r border-slate-300 px-2 py-1 text-right">Balance</th>
                    <th className="border-r border-slate-300 px-2 py-1 text-center">Status</th>
                    <th className="px-2 py-1 text-center">Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200">
                  {filteredDue.map((r) => {
                    const tot = calcTotalDue(r);
                    const paid = Number(r.paid_amount) || 0;
                    const bal = Math.max(0, tot - paid);
                    const isSel = selectedAdm === r.admission_no;
                    const st = bal === 0 && tot > 0 ? 'Paid' : paid > 0 ? 'Partial' : 'Unpaid';
                    return (
                      <tr
                        key={r.admission_no}
                        onClick={() => applySelectionToForm(r)}
                        className={`cursor-pointer ${isSel ? 'bg-blue-100/80' : 'hover:bg-slate-50'}`}
                      >
                        <td className="border-r border-slate-200 px-2 py-1 text-center font-mono font-bold">{r.admission_no}</td>
                        <td className="border-r border-slate-200 px-2 py-1 text-center font-mono text-[10.5px] text-slate-700">{r.bill_no || '-'}</td>
                        <td className="border-r border-slate-200 px-2 py-1 font-semibold">{r.name}</td>
                        <td className="border-r border-slate-200 px-2 py-1">{r.class_name} {r.section}</td>
                        <td className="border-r border-slate-200 px-2 py-1 text-right font-mono font-bold text-red-700">{tot.toLocaleString()}</td>
                        <td className="border-r border-slate-200 px-2 py-1 text-right font-mono font-bold text-emerald-700">{paid.toLocaleString()}</td>
                        <td className="border-r border-slate-200 px-2 py-1 text-right font-mono font-bold text-red-600">{bal.toLocaleString()}</td>
                        <td className="border-r border-slate-200 px-1.5 py-0.5 text-center">
                          <span className={`px-1.5 py-0.5 rounded-full text-[9.5px] font-bold ${
                            st === 'Paid' ? 'bg-emerald-100 text-emerald-800' :
                            st === 'Partial' ? 'bg-amber-100 text-amber-800' :
                            'bg-red-100 text-red-700'
                          }`}>{st}</span>
                        </td>
                        <td className="px-2 py-0.5 text-center">
                          <button
                            onClick={(e) => { e.stopPropagation(); applySelectionToForm(r); }}
                            className={`px-2.5 py-0.5 border rounded text-[10px] font-bold text-white whitespace-nowrap transition ${
                              isSel
                                ? 'bg-emerald-700 border-emerald-800 ring-2 ring-emerald-300'
                                : 'bg-emerald-600 hover:bg-emerald-700 border-emerald-700'
                            }`}
                          >
                            Pay now
                          </button>
                        </td>
                      </tr>
                    );
                  })}
                  {filteredDue.length === 0 && (
                    <tr>
                      <td colSpan={9} className="py-10 text-center text-slate-500">
                        {dueRows.length === 0
                          ? 'No active students found. Add a student first.'
                          : allUnpaidCount === 0
                            ? `All ${dueRows.length} student(s) are fully paid for ${month}! Check "Show Paid" to view them.`
                            : 'No due fee bills match your search filter.'}
                      </td>
                    </tr>
                  )}
                </tbody>
                <tfoot className="sticky bottom-0 z-10 bg-slate-200 border-t-2 border-slate-500 text-xs font-extrabold text-slate-900">
                  {(() => {
                    const s = summarizeFeeBills(filteredDue);
                    return (
                      <tr>
                        <td colSpan={4} className="border-r border-slate-400 px-2 py-1.5 text-right uppercase">
                          Grand Total ({s.studentCount} Students: {s.fullyPaidCount} Paid / {s.partialCount} Partial / {s.unpaidCount} Unpaid)
                        </td>
                        <td className="border-r border-slate-400 px-2 py-1.5 text-right font-mono">{s.payableBefore.toLocaleString()}</td>
                        <td className="border-r border-slate-400 px-2 py-1.5 text-right font-mono text-emerald-800">{s.paid.toLocaleString()}</td>
                        <td className="border-r border-slate-400 px-2 py-1.5 text-right font-mono text-red-700">{s.balance.toLocaleString()}</td>
                        <td colSpan={2} className="px-2 py-1.5 text-center text-[10px] text-slate-600">Reconciled</td>
                      </tr>
                    );
                  })()}
                </tfoot>
              </table>
            </div>

            {/* Bottom Summary Row */}
            <div className="flex flex-wrap items-center justify-between gap-2 pt-1 text-xs font-extrabold shrink-0">
              <span className="text-red-600">Total unpaid students.: {dueTotals.unpaidCount}</span>
              <div className="flex flex-wrap items-center gap-1.5">
                <span>Total</span>
                <span className="px-2 py-0.5 border border-slate-400 bg-white font-mono text-red-700 min-w-[78px] text-right" title="Total Due">
                  {dueTotals.totalDue.toLocaleString()}
                </span>
                <span className="px-2 py-0.5 border border-slate-400 bg-white font-mono text-emerald-700 min-w-[78px] text-right" title="Total Paid">
                  {dueTotals.totalPaid.toLocaleString()}
                </span>
                <span className="px-2 py-0.5 border border-slate-400 bg-white font-mono text-red-600 min-w-[78px] text-right" title="Total Balance">
                  {dueTotals.totalBal.toLocaleString()}
                </span>
              </div>
            </div>
          </div>

          {/* Right Form + Detail Section */}
          <div className="w-full lg:w-[345px] shrink-0 bg-white border border-slate-400 rounded p-2.5 flex flex-col gap-2 overflow-y-auto">
            <form onSubmit={handleSubmitFee} className="space-y-2">
              <div className="flex gap-2 items-start">
                <div className="flex-1 space-y-1.5 text-xs">
                  <div>
                    <label className="font-extrabold flex items-center justify-between text-slate-900">
                      <span>Admission No.</span>
                      {barcodeMode && (
                        <span
                          className={`inline-flex items-center gap-1 px-1.5 py-0.2 rounded text-[9.5px] font-bold border ${
                            feeScannerSeen
                              ? 'bg-emerald-50 text-emerald-800 border-emerald-300'
                              : 'bg-red-50 text-red-700 border-red-300'
                          }`}
                          title="Green = Scanner Connected | Red = Not Connected yet (scan any barcode)"
                        >
                          <span
                            className={`w-2 h-2 rounded-full ${
                              feeScannerSeen ? 'bg-emerald-500 shadow-[0_0_5px_#10b981]' : 'bg-red-500 shadow-[0_0_5px_#ef4444]'
                            }`}
                          />
                          {feeScannerSeen ? 'Connected' : 'Not Connected'}
                        </span>
                      )}
                    </label>
                    <input
                      ref={admRef}
                      data-barcode-input="true"
                      value={admInput}
                      onChange={(e) => handleAdmChange(e.target.value)}
                      onKeyDown={(e) => {
                        if ((e.key === 'Enter' || e.key === 'Tab') && barcodeMode && admInput.trim()) {
                          e.preventDefault();
                          markFeeScannerSeen(admInput.trim());
                          playScanBeep(Boolean(selectedDue));
                          handleSubmitFee();
                        }
                      }}
                      placeholder={barcodeMode ? 'Scan Voucher / ID Barcode...' : 'Enter Adm #'}
                      className="w-full px-2 py-1 border border-slate-400 rounded font-mono font-bold"
                    />
                  </div>
                  <div>
                    <label className="font-extrabold flex items-center justify-between text-red-600">
                      <span>Amount to collect*</span>
                      {selectedDue && selectedBalance > 0 && (
                        <span className="flex items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => setAmountDue(String(Math.ceil(selectedBalance / 2)))}
                            className="text-[10px] text-amber-700 hover:underline font-bold"
                          >
                            Half: {Math.ceil(selectedBalance / 2).toLocaleString()}
                          </button>
                          <button
                            type="button"
                            onClick={() => setAmountDue(String(selectedBalance))}
                            className="text-[10px] text-blue-700 hover:underline font-bold"
                          >
                            Full: {selectedBalance.toLocaleString()}
                          </button>
                          {combinedDueInfo && (
                            <button
                              type="button"
                              onClick={() => setAmountDue(String(combinedDueInfo.amount))}
                              className="text-[10px] px-1.5 py-0.5 rounded bg-indigo-100 hover:bg-indigo-200 text-indigo-800 font-extrabold"
                              title={`Collect combined voucher (${combinedDueInfo.months.join(' + ')}) — allocates oldest month first`}
                            >
                              {combinedDueInfo.label}: {combinedDueInfo.amount.toLocaleString()}
                            </button>
                          )}
                        </span>
                      )}
                    </label>
                    <input
                      type="number"
                      min={1}
                      value={amountDue}
                      onChange={(e) => { setAmountDue(e.target.value); setFormError(''); }}
                      className="w-full px-2 py-1 border border-slate-400 rounded font-mono font-bold"
                    />
                    {selectedDue && Number(amountDue) > 0 && (() => {
                      const typed = Number(amountDue);
                      if (typed < selectedBalance) {
                        return (
                          <div className="text-[10px] font-bold text-amber-700 mt-0.5">
                            Partial / Debit: Rs. {(selectedBalance - typed).toLocaleString()} carries to next month
                          </div>
                        );
                      }
                      if (typed > selectedBalance) {
                        return (
                          <div className="text-[10px] font-bold text-blue-700 mt-0.5">
                            Advance Credit: Rs. {(typed - selectedBalance).toLocaleString()} auto-settles next month(s)
                          </div>
                        );
                      }
                      return (
                        <div className="text-[10px] font-bold text-emerald-700 mt-0.5">
                          Full Settlement (Rs. 0 balance)
                        </div>
                      );
                    })()}
                  </div>
                  <div>
                    <label className="font-extrabold block text-red-600">Date*</label>
                    <input
                      type="date"
                      value={payDate}
                      onChange={(e) => setPayDate(e.target.value)}
                      className="w-full px-2 py-1 border border-slate-400 rounded font-mono font-bold"
                    />
                  </div>
                  <div>
                    <label className="font-extrabold block text-slate-900">Payment Method:</label>
                    <select
                      value={payMethod}
                      onChange={(e) => setPayMethod(e.target.value)}
                      className="w-full px-2 py-1 border border-slate-400 rounded font-bold bg-white"
                    >
                      <option value="Cash">Cash</option>
                      <option value="Bank">Bank</option>
                      <option value="Online">Online</option>
                      <option value="Cheque">Cheque</option>
                    </select>
                  </div>
                  {(payMethod === 'Bank' || payMethod === 'Online' || payMethod === 'Cheque') && (
                    <>
                      <div>
                        <label className="font-extrabold block text-blue-900">School Bank Account:</label>
                        <select
                          value={selectedBankAccId}
                          onChange={(e) => setSelectedBankAccId(e.target.value)}
                          className="w-full px-2 py-1 border border-blue-400 rounded font-bold bg-blue-50 text-blue-950"
                        >
                          {bankAccounts.map((acc) => (
                            <option key={acc.id} value={acc.id}>
                              {acc.nickname} ({acc.bankName})
                            </option>
                          ))}
                        </select>
                      </div>
                      <div>
                        <label className="font-extrabold block text-blue-900">Bank Reference #:</label>
                        <input
                          value={bankRefNo}
                          onChange={(e) => setBankRefNo(e.target.value)}
                          placeholder="IBFT / Slip / Cheque #"
                          className="w-full px-2 py-1 border border-blue-400 rounded font-mono bg-white"
                        />
                      </div>
                    </>
                  )}
                </div>

                {/* Photo box */}
                <div className="w-24 h-28 border border-slate-500 bg-slate-50 flex items-center justify-center overflow-hidden shrink-0">
                  {selectedDue ? (
                    <img
                      key={selectedDue.admission_no}
                      src={`/api/photo/${selectedDue.admission_no}`}
                      alt=""
                      className="w-full h-full object-cover"
                      onError={(e) => { (e.target as HTMLImageElement).style.display = 'none'; }}
                    />
                  ) : (
                    <span className="text-[10px] text-slate-400">No Pic</span>
                  )}
                </div>
              </div>

              {formError && (
                <div className="px-2 py-1 bg-red-50 border border-red-300 text-red-700 rounded text-[11px] font-bold flex items-center gap-1.5">
                  <AlertCircle className="w-3.5 h-3.5 shrink-0" />
                  <span>{formError}</span>
                </div>
              )}

              {selectedDue && selectedBalance <= 0 && selectedTotalDue > 0 ? (
                <div className="w-full py-1.5 bg-emerald-100 border border-emerald-400 text-emerald-900 font-extrabold text-xs rounded flex items-center justify-center gap-1.5">
                  <CheckCircle2 className="w-4 h-4 text-emerald-700" />
                  Paid in Full for {month}
                </div>
              ) : (
                <button
                  type="submit"
                  disabled={isSubmitting || !selectedDue}
                  className="w-full py-1.5 bg-[#0f8a1e] hover:bg-[#0b7018] disabled:opacity-50 text-white font-extrabold text-sm rounded shadow-sm"
                >
                  {isSubmitting ? 'Saving Payment...' : 'Submit Fee'}
                </button>
              )}
            </form>

            {/* Detail Box */}
            <div className="space-y-1 text-[11px]">
              <div className="font-extrabold text-red-800 flex items-center justify-between gap-1">
                <span>Detail ({month} {session}):</span>
                <div className="flex items-center gap-1.5">
                  {selectedDue && (
                    <button
                      type="button"
                      onClick={() => setPrintMode({ kind: 'payment_history', admission_no: selectedDue.admission_no, studentInfo: selectedDue })}
                      className="px-2 py-0.5 bg-white hover:bg-blue-50 border border-slate-400 rounded text-[10px] font-bold text-blue-700 flex items-center gap-1"
                      title="Print / Save Date-wise Student Payment History PDF"
                    >
                      <Printer className="w-3 h-3" /> History PDF
                    </button>
                  )}
                  {selectedDue && (
                    <span className={`text-[10px] px-1.5 py-0.5 rounded font-bold ${
                      selectedBalance === 0 && selectedTotalDue > 0 ? 'bg-emerald-100 text-emerald-800' :
                      selectedAlreadyPaid > 0 ? 'bg-amber-100 text-amber-800' :
                      'bg-red-100 text-red-700'
                    }`}>
                      Bal: Rs. {selectedBalance.toLocaleString()}
                    </span>
                  )}
                </div>
              </div>
              <div className="border border-slate-400 rounded divide-y divide-slate-200 bg-slate-50/70">
                <div className="grid grid-cols-2 divide-x divide-slate-200">
                  <div className="px-1.5 py-0.5 truncate"><strong>Name:</strong> {selectedDue?.name || '-'}</div>
                  <div className="px-1.5 py-0.5 truncate"><strong>Class:</strong> {selectedDue?.class_name || '-'}</div>
                </div>
                <div className="grid grid-cols-2 divide-x divide-slate-200">
                  <div className="px-1.5 py-0.5 truncate"><strong>F. Name:</strong> {selectedDue?.father_name || '-'}</div>
                  <div className="px-1.5 py-0.5 truncate"><strong>Section:</strong> {selectedDue?.section || '-'}</div>
                </div>
                <div className="grid grid-cols-2 divide-x divide-slate-200">
                  <div className="px-1.5 py-0.5 truncate"><strong>Mobile:</strong> {selectedDue?.mobile || '-'}</div>
                  <div className="px-1.5 py-0.5 truncate"><strong>Family #:</strong> {selectedDue?.family_no || '-'}</div>
                </div>
                <div className="grid grid-cols-2 divide-x divide-slate-200">
                  <div className="px-1.5 py-0.5 truncate"><strong>Bill No.:</strong> <span className="font-mono">{selectedDue?.bill_no || '-'}</span></div>
                  <div className="px-1.5 py-0.5 truncate"><strong>Due Date:</strong> <span className="font-mono">{selectedDue?.due_date || '-'}</span></div>
                </div>
              </div>

              <div className="border border-slate-400 rounded divide-y divide-slate-200 text-slate-700 bg-slate-50/70">
                <div className="grid grid-cols-2 divide-x divide-slate-200">
                  <div className="px-1.5 py-0.5">Tuition Fee: {selectedDue?.tuition_fee ?? 0}</div>
                  <div className="px-1.5 py-0.5">Discount/Subsidy: <span className="font-mono font-bold text-red-700">{Math.abs(Number(selectedDue?.discount ?? 0))}</span></div>
                </div>
                <div className="grid grid-cols-2 divide-x divide-slate-200">
                  <div className="px-1.5 py-0.5">Other Charges: {selectedDue?.other_charges ?? 0}</div>
                  <div className="px-1.5 py-0.5">Admission Fee: {selectedDue?.admission_fee ?? 0}</div>
                </div>
                <div className="grid grid-cols-2 divide-x divide-slate-200">
                  <div className="px-1.5 py-0.5">Exam Charges: {selectedDue?.annual_exam_charges ?? 0}</div>
                  <div className="px-1.5 py-0.5">Science Charges: {selectedDue?.annual_science_charges ?? 0}</div>
                </div>
                <div className="grid grid-cols-2 divide-x divide-slate-200">
                  <div className="px-1.5 py-0.5">Arrears: {selectedDue?.arrears ?? 0}</div>
                  <div className="px-1.5 py-0.5">Late Fee Fine: {selectedDue?.late_fee_fine ?? 0}</div>
                </div>
                <div className="grid grid-cols-3 divide-x divide-slate-200 font-bold bg-white">
                  <div className="px-1.5 py-0.5 text-slate-900">Due: {selectedTotalDue}</div>
                  <div className="px-1.5 py-0.5 text-emerald-700">Paid: {selectedAlreadyPaid}</div>
                  <div className="px-1.5 py-0.5 text-red-700">Bal: {selectedBalance}</div>
                </div>
              </div>

              {selectedDue && (
                <div className="border border-indigo-300 rounded bg-indigo-50/70 p-1.5 space-y-1.5">
                  <div className="flex flex-wrap items-center justify-between gap-1">
                    <span className="font-bold text-indigo-900 flex items-center gap-1">
                      <Users className="w-3 h-3" />
                      Siblings ({selectedFamilySiblings.length}) &bull; Family: {selectedDue.family_no}
                    </span>
                    <div className="flex items-center gap-1">
                      <button
                        type="button"
                        onClick={() => setShowSiblingModal(true)}
                        className="px-1.5 py-0.5 bg-white hover:bg-indigo-100 border border-indigo-300 rounded text-[10px] font-bold text-indigo-800"
                      >
                        Link
                      </button>
                      <button
                        type="button"
                        onClick={() =>
                          setPrintMode({
                            kind: 'family_vouchers',
                            rows: selectedFamilySiblings,
                            month,
                          })
                        }
                        className="px-1.5 py-0.5 bg-white hover:bg-indigo-100 border border-indigo-300 rounded text-[10px] font-bold text-indigo-800"
                        title="Print combined vouchers for all siblings in this family"
                      >
                        Family Vouchers
                      </button>
                      <button
                        type="button"
                        onClick={() =>
                          setPrintMode({
                            kind: 'family_report',
                            familyNo: selectedDue.family_no,
                            fatherNic: selectedDue.father_nic,
                            admissionNo: selectedDue.admission_no,
                          })
                        }
                        className="px-1.5 py-0.5 bg-indigo-600 hover:bg-indigo-700 text-white rounded text-[10px] font-bold"
                        title="Print Family Siblings Fee & Payment Report PDF"
                      >
                        Family PDF
                      </button>
                    </div>
                  </div>
                  {selectedFamilySiblings.length > 1 && (
                    <div className="flex flex-wrap gap-1">
                      {selectedFamilySiblings.map((sib) => {
                        const sibBal = calcBalance(sib);
                        const active = sib.admission_no === selectedDue.admission_no;
                        return (
                          <button
                            key={sib.admission_no}
                            type="button"
                            onClick={() => applySelectionToForm(sib)}
                            className={`px-1.5 py-0.5 rounded border text-[10px] font-semibold ${
                              active
                                ? 'bg-indigo-600 text-white border-indigo-700'
                                : 'bg-white hover:bg-indigo-100 text-slate-800 border-indigo-200'
                            }`}
                          >
                            #{sib.admission_no} {sib.name} ({sibBal > 0 ? `Rs.${sibBal}` : 'Paid'})
                          </button>
                        );
                      })}
                    </div>
                  )}
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* TAB 2: FEE RECEIVED DETAIL */}
      {activeTab === 'received' && (
        <div className="flex-1 min-h-0 flex flex-col lg:flex-row gap-2 overflow-hidden">
          {/* Left Received Table */}
          <div className="flex-1 min-w-0 min-h-0 bg-white border border-slate-400 rounded p-2 flex flex-col gap-1.5">
            <div className="flex flex-wrap items-center justify-between gap-2 text-xs shrink-0">
              <div className="flex items-center gap-3">
                <span className="font-bold text-emerald-700">Fee received detail</span>
                <div className="flex items-center gap-1">
                  <span className="text-slate-600 font-semibold">Month:</span>
                  <select
                    value={rxMonthFilter}
                    onChange={(e) => setRxMonthFilter(e.target.value)}
                    className="px-2 py-0.5 bg-white border border-slate-400 rounded text-xs font-bold"
                  >
                    <option value="All">All Months</option>
                    {MONTHS.map((m) => <option key={m} value={m}>{m}</option>)}
                  </select>
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-3 font-bold">
                <label className="flex items-center gap-1 cursor-pointer">
                  <input
                    type="radio"
                    name="rxUserMode"
                    checked={userFilterMode === 'all'}
                    onChange={() => setUserFilterMode('all')}
                  />
                  Search all
                </label>
                <label className="flex items-center gap-1 cursor-pointer">
                  <input
                    type="radio"
                    name="rxUserMode"
                    checked={userFilterMode === 'user'}
                    onChange={() => setUserFilterMode('user')}
                  />
                  Search by user
                </label>
                <select
                  value={selectedOperator}
                  onChange={(e) => { setSelectedOperator(e.target.value); setUserFilterMode('user'); }}
                  className="px-2 py-0.5 bg-white border border-slate-400 rounded text-xs"
                >
                  {operators.map((op) => <option key={op} value={op}>{op}</option>)}
                </select>
              </div>
            </div>

            <div className="flex-1 min-h-0 overflow-auto border border-slate-400">
              <table className="w-full text-[11px] border-collapse">
                <thead className="bg-slate-100 sticky top-0 border-b border-slate-400 font-bold text-slate-900">
                  <tr>
                    <th className="border-r border-slate-300 px-1.5 py-1 text-center">Sr.#</th>
                    <th className="border-r border-slate-300 px-1.5 py-1 text-center">Receipt #</th>
                    <th className="border-r border-slate-300 px-1.5 py-1 text-center">Bill No.</th>
                    <th className="border-r border-slate-300 px-1.5 py-1 text-right">Adm No.</th>
                    <th className="border-r border-slate-300 px-2 py-1 text-left">Student's Name</th>
                    <th className="border-r border-slate-300 px-2 py-1 text-left">Father's Name</th>
                    <th className="border-r border-slate-300 px-1.5 py-1 text-left">Class</th>
                    <th className="border-r border-slate-300 px-1.5 py-1 text-center">Month</th>
                    <th className="border-r border-slate-300 px-1.5 py-1 text-center">Method</th>
                    <th className="border-r border-slate-300 px-2 py-1 text-right">Amount</th>
                    <th className="border-r border-slate-300 px-2 py-1 text-right">Balance</th>
                    <th className="border-r border-slate-300 px-1.5 py-1 text-center">Received Date</th>
                    <th className="px-1.5 py-1 text-left">Received by</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200">
                  {filteredTx.map((tx, idx) => (
                    <tr
                      key={tx.id}
                      onClick={() => setSelectedTxId(tx.id)}
                      onDoubleClick={() => openEditTx(tx)}
                      title="Double-click to edit receipt amount, method, date, or note"
                      className={`cursor-pointer ${selectedTxId === tx.id ? 'bg-blue-100' : 'hover:bg-slate-50'}`}
                    >
                      <td className="border-r border-slate-200 px-1.5 py-1 text-center">{idx + 1}</td>
                      <td className="border-r border-slate-200 px-1.5 py-1 text-center font-mono text-[10px]">{tx.invoice_id}</td>
                      <td className="border-r border-slate-200 px-1.5 py-1 text-center font-mono text-[10px] text-indigo-800">{tx.bill_no || '-'}</td>
                      <td className="border-r border-slate-200 px-1.5 py-1 text-right font-mono">{tx.admission_no}</td>
                      <td className="border-r border-slate-200 px-2 py-1 font-semibold">{tx.student_name}</td>
                      <td className="border-r border-slate-200 px-2 py-1">{tx.father_name}</td>
                      <td className="border-r border-slate-200 px-1.5 py-1">{tx.class_name}</td>
                      <td className="border-r border-slate-200 px-1.5 py-1 text-center">{tx.month_name || '-'}</td>
                      <td className="border-r border-slate-200 px-1.5 py-1 text-center">{tx.payment_method}</td>
                      <td className="border-r border-slate-200 px-2 py-1 text-right font-mono font-bold text-emerald-700">{Number(tx.amount).toLocaleString()}</td>
                      <td className="border-r border-slate-200 px-2 py-1 text-right font-mono text-red-700">{Number(tx.balance || 0).toLocaleString()}</td>
                      <td className="border-r border-slate-200 px-1.5 py-1 text-center font-mono">{fmtDate(tx.pay_date)}</td>
                      <td className="px-1.5 py-1">{tx.received_by || 'Admin'}</td>
                    </tr>
                  ))}
                  {filteredTx.length === 0 && (
                    <tr>
                      <td colSpan={13} className="py-10 text-center text-slate-400">No received fee transactions match your filters.</td>
                    </tr>
                  )}
                </tbody>
                <tfoot className="sticky bottom-0 z-10 bg-slate-200 border-t-2 border-slate-500 text-xs font-extrabold text-slate-900">
                  {(() => {
                    const ts = summarizeTransactions(filteredTx);
                    return (
                      <tr>
                        <td colSpan={9} className="border-r border-slate-400 px-2 py-1.5 text-right uppercase">
                          Grand Total ({ts.receiptCount} Receipts &bull; {ts.uniqueStudentCount} Students &bull; Cash: Rs. {ts.cashReceived.toLocaleString()} | Bank/Online: Rs. {(ts.bankReceived + ts.onlineReceived).toLocaleString()})
                        </td>
                        <td className="border-r border-slate-400 px-2 py-1.5 text-right font-mono text-emerald-800">{ts.totalReceived.toLocaleString()}</td>
                        <td colSpan={3} className="px-2 py-1.5 text-left text-[10px] text-slate-600">
                          {ts.reversalCount > 0 ? `Reversals: ${ts.reversalCount} (Rs. ${ts.reversalAmount.toLocaleString()})` : 'Active Receipts Only'}
                        </td>
                      </tr>
                    );
                  })()}
                </tfoot>
              </table>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2 pt-1 text-xs font-bold shrink-0">
              <div className="flex items-center gap-1.5">
                <button
                  onClick={() => openEditTx()}
                  disabled={!selectedTx}
                  className="px-3 py-1 bg-white hover:bg-amber-50 disabled:opacity-40 border border-slate-400 rounded flex items-center gap-1 text-amber-800"
                >
                  <Edit3 className="w-3.5 h-3.5" /> Edit
                </button>
                <button
                  onClick={requestDeleteTx}
                  disabled={!selectedTx}
                  className="px-3 py-1 bg-white hover:bg-red-50 disabled:opacity-40 border border-slate-400 rounded flex items-center gap-1 text-red-700"
                >
                  <Trash2 className="w-3.5 h-3.5" /> Delete
                </button>
                <button
                  onClick={() => {
                    if (!selectedTx) { showToast('Select a receipt row first.', 'err'); return; }
                    openVoucher(selectedTx.admission_no, selectedTx.month_name || month, 'single', selectedTx.invoice_id);
                  }}
                  disabled={!selectedTx}
                  className="px-2.5 py-1 bg-white hover:bg-blue-50 disabled:opacity-40 border border-slate-400 rounded flex items-center gap-1"
                >
                  <Printer className="w-3.5 h-3.5" /> Single Copy
                </button>
                <button
                  onClick={() => {
                    if (!selectedTx) { showToast('Select a receipt row first.', 'err'); return; }
                    openVoucher(selectedTx.admission_no, selectedTx.month_name || month, 'two', selectedTx.invoice_id);
                  }}
                  disabled={!selectedTx}
                  className="px-2.5 py-1 bg-white hover:bg-blue-50 disabled:opacity-40 border border-slate-400 rounded flex items-center gap-1"
                >
                  <Printer className="w-3.5 h-3.5" /> 2 copies – side by side
                </button>
                <button
                  onClick={() => {
                    if (!selectedTx) { showToast('Select a receipt row first.', 'err'); return; }
                    openVoucher(selectedTx.admission_no, selectedTx.month_name || month, 'pos80_1', selectedTx.invoice_id);
                  }}
                  disabled={!selectedTx}
                  className="px-2.5 py-1 bg-white hover:bg-amber-50 disabled:opacity-40 border border-amber-500 rounded flex items-center gap-1 text-amber-900"
                  title="Print 80mm thermal POS receipt (1 copy)"
                >
                  <Printer className="w-3.5 h-3.5" /> POS 80mm (1)
                </button>
                <button
                  onClick={() => {
                    if (!selectedTx) { showToast('Select a receipt row first.', 'err'); return; }
                    openVoucher(selectedTx.admission_no, selectedTx.month_name || month, 'pos80_2', selectedTx.invoice_id);
                  }}
                  disabled={!selectedTx}
                  className="px-2.5 py-1 bg-white hover:bg-amber-50 disabled:opacity-40 border border-amber-500 rounded flex items-center gap-1 text-amber-900"
                  title="Print 80mm thermal POS receipt (2 copies: School + Student)"
                >
                  <Printer className="w-3.5 h-3.5" /> POS 80mm (2)
                </button>
                <button
                  onClick={() => {
                    if (!selectedTx) { showToast('Select a receipt row first.', 'err'); return; }
                    setPrintMode({ kind: 'payment_history', admission_no: selectedTx.admission_no });
                  }}
                  disabled={!selectedTx}
                  className="px-2.5 py-1 bg-white hover:bg-emerald-50 disabled:opacity-40 border border-slate-400 rounded flex items-center gap-1 text-emerald-800"
                >
                  <Printer className="w-3.5 h-3.5" /> Payment History PDF
                </button>
                <button
                  type="button"
                  onClick={() => setShowFindSetModal(true)}
                  className="px-2.5 py-1 bg-amber-50 hover:bg-amber-100 border border-amber-400 rounded flex items-center gap-1 text-amber-950"
                >
                  <Layers className="w-3.5 h-3.5" /> Find Set / Reprint
                </button>
              </div>
              <div className="flex items-center gap-2">
                <span className="text-slate-600">{filteredTx.length} receipt(s)</span>
                <span>Total</span>
                <div className="px-3 py-0.5 bg-white border border-slate-400 font-mono text-right min-w-[100px] text-emerald-800">
                  {rxTotal.toLocaleString()}
                </div>
              </div>
            </div>
          </div>

          {/* Right Filter & Print Panel */}
          <div className="w-full lg:w-[275px] shrink-0 bg-white border border-slate-400 rounded p-2.5 flex flex-col gap-3 text-xs overflow-y-auto">
            <div>
              <label className="font-bold block mb-1">Search:</label>
              <div className="flex gap-1.5">
                <input
                  value={rxSearch}
                  onChange={(e) => setRxSearch(e.target.value)}
                  placeholder="Name, Adm No, Receipt #..."
                  className="flex-1 min-w-0 px-2 py-1 border border-slate-400 rounded"
                />
                <button
                  onClick={() => {
                    setPaperSize('A4 portrait');
                    setPrintMode({ kind: 'received_report', title: 'Fee Received Detail', items: filteredTx });
                  }}
                  className="px-2.5 py-1 bg-white hover:bg-blue-50 border border-slate-400 rounded font-bold flex items-center gap-1 shrink-0"
                >
                  <Printer className="w-3.5 h-3.5" /> Print
                </button>
              </div>
            </div>

            {/* Quick Day Filter Buttons */}
            <div className="grid grid-cols-2 gap-1.5 font-bold">
              <button
                onClick={() => applyDatePreset('today', 0, 0)}
                className={`py-1.5 border rounded ${activePreset === 'today' ? 'bg-blue-600 text-white border-blue-700' : 'bg-white hover:bg-blue-50 border-slate-400'}`}
              >Today</button>
              <button
                onClick={() => applyDatePreset('yesterday', 1, 1)}
                className={`py-1.5 border rounded ${activePreset === 'yesterday' ? 'bg-blue-600 text-white border-blue-700' : 'bg-white hover:bg-blue-50 border-slate-400'}`}
              >Yesterday</button>
              <button
                onClick={() => applyDatePreset('7d', 6, 0)}
                className={`py-1.5 border rounded ${activePreset === '7d' ? 'bg-blue-600 text-white border-blue-700' : 'bg-white hover:bg-blue-50 border-slate-400'}`}
              >Last 7 days</button>
              <button
                onClick={() => applyDatePreset('15d', 14, 0)}
                className={`py-1.5 border rounded ${activePreset === '15d' ? 'bg-blue-600 text-white border-blue-700' : 'bg-white hover:bg-blue-50 border-slate-400'}`}
              >Last 15 days</button>
              <button
                onClick={() => applyDatePreset('30d', 29, 0)}
                className={`col-span-2 py-1.5 border rounded w-2/3 mx-auto ${activePreset === '30d' ? 'bg-blue-600 text-white border-blue-700' : 'bg-white hover:bg-blue-50 border-slate-400'}`}
              >Last 30 days</button>
            </div>

            {/* Custom From / To Range */}
            <div className="space-y-2 border-t border-slate-200 pt-2">
              <div className="grid grid-cols-2 gap-1.5">
                <div>
                  <label className="font-bold block mb-0.5">From</label>
                  <input
                    type="date"
                    value={dateFrom}
                    onChange={(e) => { setDateFrom(e.target.value); setActivePreset('custom'); }}
                    className="w-full px-1 py-0.5 border border-slate-400 rounded text-[11px]"
                  />
                </div>
                <div>
                  <label className="font-bold block mb-0.5">To</label>
                  <input
                    type="date"
                    value={dateTo}
                    onChange={(e) => { setDateTo(e.target.value); setActivePreset('custom'); }}
                    className="w-full px-1 py-0.5 border border-slate-400 rounded text-[11px]"
                  />
                </div>
              </div>
              <div className="grid grid-cols-3 gap-1 font-bold">
                <button
                  onClick={handleApplyRxSearch}
                  className="py-1 bg-blue-600 hover:bg-blue-700 text-white border border-blue-700 rounded flex items-center justify-center gap-1"
                >
                  <Search className="w-3 h-3" /> Search
                </button>
                <button
                  onClick={resetRxFilters}
                  className="py-1 bg-white hover:bg-slate-100 border border-slate-400 rounded flex items-center justify-center gap-1"
                >
                  <RotateCcw className="w-3 h-3" /> Reset
                </button>
                <button
                  onClick={() => {
                    setPaperSize('A4 portrait');
                    setPrintMode({
                      kind: 'received_report',
                      title: `Fee Received (${dateFrom ? fmtDate(dateFrom) : 'All'} - ${dateTo ? fmtDate(dateTo) : 'All'})`,
                      items: filteredTx,
                    });
                  }}
                  className="py-1 bg-white hover:bg-blue-50 border border-slate-400 rounded flex items-center justify-center gap-1"
                >
                  <Printer className="w-3 h-3" /> Print
                </button>
              </div>
            </div>

            {/* Quick Print Buttons */}
            <div className="grid grid-cols-2 gap-1.5 text-[10.5px] font-bold border-t border-slate-200 pt-2">
              <button onClick={() => printPresetReport('Today Fee Received', 0, 0)} className="p-1.5 bg-white hover:bg-blue-50 border border-slate-400 rounded flex items-center gap-1 text-left">
                <Printer className="w-3.5 h-3.5 shrink-0" /> Print today fee received
              </button>
              <button onClick={() => printPresetReport('Yesterday Fee Received', 1, 1)} className="p-1.5 bg-white hover:bg-blue-50 border border-slate-400 rounded flex items-center gap-1 text-left">
                <Printer className="w-3.5 h-3.5 shrink-0" /> Yesterday fee received
              </button>
              <button onClick={() => printPresetReport('Last 7 Days Fee Received', 6, 0)} className="p-1.5 bg-white hover:bg-blue-50 border border-slate-400 rounded flex items-center gap-1 text-left">
                <Printer className="w-3.5 h-3.5 shrink-0" /> Last 7 days fee received
              </button>
              <button onClick={() => printPresetReport('Last 15 Days Fee Received', 14, 0)} className="p-1.5 bg-white hover:bg-blue-50 border border-slate-400 rounded flex items-center gap-1 text-left">
                <Printer className="w-3.5 h-3.5 shrink-0" /> Last 15 days fee received
              </button>
              <button onClick={() => printPresetReport('Last 30 Days Fee Received', 29, 0)} className="col-span-2 w-2/3 mx-auto p-1.5 bg-white hover:bg-blue-50 border border-slate-400 rounded flex items-center justify-center gap-1">
                <Printer className="w-3.5 h-3.5 shrink-0" /> Last 30 days fee received
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Bottom Action Bar (big, clean, responsive wrapping) */}
      <div className="bg-[#cfd96b] border border-[#9ea846] rounded-lg px-2.5 py-2 flex flex-wrap items-center gap-2 text-xs font-bold shrink-0">
        <div className="flex items-center gap-1.5">
          <span>Select Date</span>
          <input
            type="date"
            value={bottomDate}
            onChange={(e) => setBottomDate(e.target.value)}
            className="px-2 py-1 bg-white border border-slate-400 rounded font-mono text-xs"
          />
        </div>
        <button
          onClick={() => {
            if (activeTab === 'received' && selectedTx) {
              sendWhatsAppReceipt(selectedTx.mobile, selectedTx.student_name, Number(selectedTx.amount), selectedTx.pay_date, Number(selectedTx.balance), selectedTx.month_name);
              return;
            }
            if (!selectedDue) { showToast('Select a student first.', 'err'); return; }
            sendWhatsAppReceipt(selectedDue.mobile, selectedDue.name, Number(amountDue) || calcTotalDue(selectedDue), bottomDate, selectedBalance, month);
          }}
          className="px-3 py-1.5 bg-[#d8ea85] hover:bg-[#c5dc64] border border-[#8fa433] rounded flex items-center gap-1.5 shadow-sm"
        >
          <MessageCircle className="w-4 h-4 text-emerald-700" /> Send SMS
        </button>

        {activeTab === 'due' && (
          <>
            <button onClick={() => loadAll(selectedAdm)} className="px-3 py-1.5 bg-white hover:bg-slate-50 border border-slate-400 rounded flex items-center gap-1.5 shadow-sm">
              <RefreshCw className="w-4 h-4 text-sky-600" /> Refresh
            </button>
            <button onClick={handleExportPortal} className="px-3 py-1.5 bg-white hover:bg-sky-50 border border-slate-400 rounded flex items-center gap-1.5 shadow-sm">
              <Upload className="w-4 h-4 text-sky-600" /> Fee detail upload to Web Portal
            </button>
            <button
              onClick={() => {
                if (!selectedDue) { showToast('Select a student first.', 'err'); return; }
                setPaperSize('A4 landscape');
                setPrintMode({ kind: 'fee_card', bill: selectedDue });
              }}
              className="px-3 py-1.5 bg-white hover:bg-blue-50 border border-slate-400 rounded flex items-center gap-1.5 shadow-sm"
            >
              <Printer className="w-4 h-4" /> Fee Card (11x8 inches)
            </button>
            <button
              onClick={() => {
                if (!selectedDue) { showToast('Select a student first.', 'err'); return; }
                openVoucher(selectedDue.admission_no, month, 'two');
              }}
              className="px-3 py-1.5 bg-white hover:bg-blue-50 border border-slate-400 rounded flex items-center gap-1.5 shadow-sm"
            >
              <Printer className="w-4 h-4" /> 2 copies – side by side
            </button>
            <button
              onClick={() => {
                if (!selectedDue) { showToast('Select a student first.', 'err'); return; }
                openVoucher(selectedDue.admission_no, month, 'single');
              }}
              className="px-3 py-1.5 bg-white hover:bg-blue-50 border border-slate-400 rounded flex items-center gap-1.5 shadow-sm"
            >
              <Printer className="w-4 h-4" /> Single Copy
            </button>
            <button
              onClick={() => {
                if (!selectedDue) { showToast('Select a student first.', 'err'); return; }
                openVoucher(selectedDue.admission_no, month, 'pos80_1');
              }}
              className="px-2.5 py-1.5 bg-white hover:bg-amber-50 border border-amber-500 text-amber-900 rounded flex items-center gap-1 shadow-sm"
              title="Print 80mm thermal POS receipt (1 copy)"
            >
              <Printer className="w-3.5 h-3.5" /> POS 80mm (1)
            </button>
            <button
              onClick={() => {
                if (!selectedDue) { showToast('Select a student first.', 'err'); return; }
                openVoucher(selectedDue.admission_no, month, 'pos80_2');
              }}
              className="px-2.5 py-1.5 bg-white hover:bg-amber-50 border border-amber-500 text-amber-900 rounded flex items-center gap-1 shadow-sm"
              title="Print 80mm thermal POS receipt (2 copies)"
            >
              <Printer className="w-3.5 h-3.5" /> POS 80mm (2)
            </button>
          </>
        )}

        {onBack && (
          <button
            onClick={onBack}
            className="ml-auto px-4 py-1.5 bg-white hover:bg-slate-100 border border-slate-400 rounded flex items-center gap-1.5 font-extrabold shadow-sm"
          >
            <ArrowLeft className="w-4 h-4 text-amber-600" /> Back
          </button>
        )}
      </div>

      {/* Payment Collected Receipt Modal */}
      {lastReceipt && (
        <div className="fixed inset-0 bg-slate-900/50 flex items-center justify-center z-50 p-4">
          <div className="bg-white rounded-xl border border-slate-300 shadow-2xl w-full max-w-sm p-4 space-y-3 text-xs">
            <div className="flex items-center justify-between border-b pb-2">
              <div className="flex items-center gap-2 text-emerald-700 font-extrabold text-sm">
                <CheckCircle2 className="w-5 h-5" /> Fee Collected
              </div>
              <button onClick={() => setLastReceipt(null)} className="text-slate-400 hover:text-slate-700">
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="space-y-1 bg-slate-50 border border-slate-200 rounded-lg p-2.5">
              <div className="flex justify-between"><span>Receipt #:</span><strong className="font-mono">{lastReceipt.invoice_id}</strong></div>
              <div className="flex justify-between"><span>Student:</span><strong>{lastReceipt.student_name} (Adm {lastReceipt.admission_no})</strong></div>
              <div className="flex justify-between"><span>Month / Method:</span><strong>{lastReceipt.month_name} &bull; {lastReceipt.payment_method}</strong></div>
              <div className="flex justify-between"><span>Date:</span><strong className="font-mono">{fmtDate(lastReceipt.pay_date)}</strong></div>
              <div className="flex justify-between border-t pt-1 mt-1 text-emerald-800"><span>Amount Paid:</span><strong className="font-mono text-sm">Rs. {lastReceipt.amount_paid.toLocaleString()}</strong></div>
              <div className="flex justify-between text-red-700"><span>Remaining Balance:</span><strong className="font-mono">Rs. {lastReceipt.balance_after.toLocaleString()}</strong></div>
            </div>
            <div className="grid grid-cols-2 gap-1.5 font-bold">
              <button
                onClick={() => {
                  const r = lastReceipt;
                  setLastReceipt(null);
                  openVoucher(r.admission_no, r.month_name, 'single', r.invoice_id);
                }}
                className="py-1.5 bg-blue-600 hover:bg-blue-700 text-white rounded flex items-center justify-center gap-1"
              >
                <Printer className="w-3.5 h-3.5" /> Received Voucher (Single Copy)
              </button>
              <button
                onClick={() => {
                  const r = lastReceipt;
                  setLastReceipt(null);
                  openVoucher(r.admission_no, r.month_name, 'two', r.invoice_id);
                }}
                className="py-1.5 bg-slate-800 hover:bg-slate-900 text-white rounded flex items-center justify-center gap-1"
              >
                <Printer className="w-3.5 h-3.5" /> 2 copies – side by side
              </button>
              <button
                onClick={() => {
                  const r = lastReceipt;
                  setLastReceipt(null);
                  openVoucher(r.admission_no, r.month_name, 'bank3', r.invoice_id);
                }}
                className="col-span-2 py-1.5 bg-indigo-600 hover:bg-indigo-700 text-white rounded flex items-center justify-center gap-1"
              >
                <Printer className="w-3.5 h-3.5" /> Received Voucher (3 Copy Bank)
              </button>
              <button
                onClick={() => {
                  const r = lastReceipt;
                  setLastReceipt(null);
                  openVoucher(r.admission_no, r.month_name, 'pos80_1', r.invoice_id);
                }}
                className="py-1.5 bg-amber-600 hover:bg-amber-700 text-white rounded flex items-center justify-center gap-1"
              >
                <Printer className="w-3.5 h-3.5" /> POS 80mm (1 Copy)
              </button>
              <button
                onClick={() => {
                  const r = lastReceipt;
                  setLastReceipt(null);
                  openVoucher(r.admission_no, r.month_name, 'pos80_2', r.invoice_id);
                }}
                className="py-1.5 bg-amber-700 hover:bg-amber-800 text-white rounded flex items-center justify-center gap-1"
              >
                <Printer className="w-3.5 h-3.5" /> POS 80mm (2 Copies)
              </button>
              <button
                onClick={() => sendWhatsAppReceipt(lastReceipt.mobile, lastReceipt.student_name, lastReceipt.amount_paid, lastReceipt.pay_date, lastReceipt.balance_after, lastReceipt.month_name)}
                className="py-1.5 bg-emerald-600 hover:bg-emerald-700 text-white rounded flex items-center justify-center gap-1"
              >
                <MessageCircle className="w-3.5 h-3.5" /> WhatsApp
              </button>
              <button
                onClick={() => setLastReceipt(null)}
                className="py-1.5 bg-white hover:bg-slate-100 border border-slate-300 rounded"
              >
                Done
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Edit Receipt Modal */}
      {editingTx && (
        <div className="fixed inset-0 bg-slate-900/50 flex items-center justify-center z-50 p-4">
          <div className="bg-white rounded-xl border border-amber-300 shadow-2xl w-full max-w-md p-4 space-y-3 text-xs">
            <div className="flex items-center justify-between border-b pb-2">
              <div className="flex items-center gap-2 text-amber-800 font-extrabold text-sm">
                <Edit3 className="w-4 h-4" /> Edit Fee Receipt ({editingTx.invoice_id})
              </div>
              <button onClick={() => setEditingTx(null)} className="p-1 hover:bg-slate-100 rounded">
                <X className="w-4 h-4 text-slate-500" />
              </button>
            </div>
            <div className="bg-slate-50 border border-slate-200 rounded p-2 text-slate-700">
              <div><strong>Student:</strong> {editingTx.student_name} (Adm #{editingTx.admission_no})</div>
              <div><strong>Month:</strong> {editingTx.month_name || '-'} &nbsp;|&nbsp; <strong>Previous Amount:</strong> Rs. {Number(editingTx.amount).toLocaleString()}</div>
            </div>
            <div className="grid grid-cols-2 gap-2.5">
              <div>
                <label className="block font-bold text-slate-700 mb-1">Amount (PKR)</label>
                <input
                  type="number"
                  min={0}
                  value={editTxForm.amount}
                  onChange={(e) => setEditTxForm((f) => ({ ...f, amount: e.target.value }))}
                  className="w-full px-2.5 py-1.5 border border-slate-300 rounded font-mono font-bold text-sm"
                />
              </div>
              <div>
                <label className="block font-bold text-slate-700 mb-1">Payment Method</label>
                <select
                  value={editTxForm.payment_method}
                  onChange={(e) => setEditTxForm((f) => ({ ...f, payment_method: e.target.value }))}
                  className="w-full px-2.5 py-1.5 border border-slate-300 rounded font-semibold"
                >
                  <option value="Cash">Cash</option>
                  <option value="Bank">Bank</option>
                  <option value="Cheque">Cheque</option>
                  <option value="Online">Online</option>
                  <option value="Easypaisa">Easypaisa</option>
                  <option value="JazzCash">JazzCash</option>
                </select>
              </div>
              <div>
                <label className="block font-bold text-slate-700 mb-1">Received Date</label>
                <input
                  type="date"
                  value={editTxForm.pay_date}
                  onChange={(e) => setEditTxForm((f) => ({ ...f, pay_date: e.target.value }))}
                  className="w-full px-2.5 py-1.5 border border-slate-300 rounded font-mono"
                />
              </div>
              <div>
                <label className="block font-bold text-slate-700 mb-1">Edit Reason</label>
                <input
                  type="text"
                  value={editTxForm.reason}
                  onChange={(e) => setEditTxForm((f) => ({ ...f, reason: e.target.value }))}
                  placeholder="e.g. Corrected amount"
                  className="w-full px-2.5 py-1.5 border border-slate-300 rounded"
                />
              </div>
              <div className="col-span-2">
                <label className="block font-bold text-slate-700 mb-1">Note / Remarks</label>
                <input
                  type="text"
                  value={editTxForm.note}
                  onChange={(e) => setEditTxForm((f) => ({ ...f, note: e.target.value }))}
                  className="w-full px-2.5 py-1.5 border border-slate-300 rounded"
                />
              </div>
            </div>
            <div className="flex justify-end gap-2 pt-2 border-t font-bold">
              <button
                onClick={() => setEditingTx(null)}
                className="px-3 py-1.5 bg-white hover:bg-slate-100 border border-slate-300 rounded"
              >
                Cancel
              </button>
              <button
                onClick={saveEditedTx}
                disabled={savingEditTx}
                className="px-4 py-1.5 bg-amber-600 hover:bg-amber-700 disabled:opacity-50 text-white rounded flex items-center gap-1"
              >
                <Check className="w-3.5 h-3.5" /> {savingEditTx ? 'Saving...' : 'Save Changes'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Delete Transaction Confirmation Modal */}
      {confirmDeleteTx && (
        <div className="fixed inset-0 bg-slate-900/50 flex items-center justify-center z-50 p-4">
          <div className="bg-white rounded-xl border border-red-200 shadow-2xl w-full max-w-sm p-4 space-y-3 text-xs">
            <div className="flex items-center gap-2 text-red-700 font-extrabold text-sm border-b pb-2">
              <AlertCircle className="w-5 h-5" /> Delete Fee Receipt?
            </div>
            <p className="text-slate-700 leading-relaxed">
              Delete receipt <strong className="font-mono">{confirmDeleteTx.invoice_id}</strong> for{' '}
              <strong>{confirmDeleteTx.student_name}</strong> (<strong>Rs. {Number(confirmDeleteTx.amount).toLocaleString()}</strong>)?
              The student's balance for <strong>{confirmDeleteTx.month_name || 'that month'}</strong> will be restored automatically.
            </p>
            <div className="flex justify-end gap-2 font-bold">
              <button
                onClick={() => setConfirmDeleteTx(null)}
                className="px-3 py-1.5 bg-white hover:bg-slate-100 border border-slate-300 rounded"
              >
                Cancel
              </button>
              <button
                onClick={confirmAndDeleteTx}
                className="px-3 py-1.5 bg-red-600 hover:bg-red-700 text-white rounded flex items-center gap-1"
              >
                <Trash2 className="w-3.5 h-3.5" /> Delete &amp; Restore Balance
              </button>
            </div>
          </div>
        </div>
      )}
      <SiblingLinkerModal
        isOpen={showSiblingModal && Boolean(selectedDue)}
        onClose={() => setShowSiblingModal(false)}
        targetStudent={
          selectedDue
            ? {
                admission_no: selectedDue.admission_no,
                name: selectedDue.name,
                class_name: selectedDue.class_name,
                section: selectedDue.section,
                father_name: selectedDue.father_name,
                father_nic: selectedDue.father_nic,
                b_form_nic: selectedDue.b_form_nic,
                mobile: selectedDue.mobile,
                family_no: selectedDue.family_no,
              }
            : null
        }
        onLinked={() => {
          loadAll();
        }}
      />
      </div>
      {showFamilyPayModal && (
        <FamilyVoucherPaymentModal
          initialFamilyNo={familyFilter.trim() || selectedDue?.family_no || ''}
          initialFatherNic={selectedDue?.father_nic || ''}
          initialAdmissionNo={selectedDue?.admission_no}
          month={month}
          session={session}
          onPaymentCompleted={() => {
            loadAll();
            showToast('Family fee payment recorded!', 'ok');
          }}
          onClose={() => setShowFamilyPayModal(false)}
        />
      )}
      {showCombinedSetModal && (
        <CombinedSetPaymentModal
          session={session}
          initialQuery={selectedDue ? String(selectedDue.admission_no) : ''}
          receivedBy={branding?.admin_name || 'Admin'}
          onPaymentComplete={() => {
            loadAll(selectedAdm);
            showToast('Combined voucher set payment recorded!', 'ok');
          }}
          onOpenReprint={(_setDetail, _mode, _asReceipt) => {
            setShowCombinedSetModal(false);
            setShowFindSetModal(true);
          }}
          onClose={() => setShowCombinedSetModal(false)}
        />
      )}
      {showFindSetModal && (
        <FindSetReprintModal
          session={session}
          initialAdmissionNo={selectedDue?.admission_no || selectedTx?.admission_no}
          onLaunchReprint={(payload) => {
            setShowFindSetModal(false);
            setSetReprintOverlay(payload);
          }}
          onClose={() => setShowFindSetModal(false)}
        />
      )}
    </div>
  );
};

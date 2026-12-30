import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowLeft,
  Calculator,
  Check,
  Download,
  Edit3,
  FileSpreadsheet,
  Globe,
  HelpCircle,
  History,
  Layers,
  MessageCircle,
  MessageSquare,
  Printer,
  Redo2,
  Save,
  Sparkles,
  Trash2,
  Undo2,
  Upload,
  UserPlus,
  Users,
  Wallet,
  Link2,
  X,
} from 'lucide-react';
import { ClassSection, FeeBillDetailedRow, FeeBillSettings, VoucherTemplateId } from '../types';
import { BillPrintType, FeeBillPrintView } from '../components/FeeBillPrintView';
import { BulkPrintDialog, BulkPrintLaunchPayload } from '../components/BulkPrintDialog';
import { SortableHeader } from '../components/SortableHeader';
import { ManageFeeBillsDialog, ManageFeeBillsTab } from '../components/ManageFeeBillsDialog';
import { WhatsAppManagerModal } from '../components/WhatsAppManagerModal';
import { printCacheManager } from '../utils/printCacheManager';
import { compareStudentsDefault, nextSortSpecs, sortRecords, type SortColumnDef } from '../utils/sorting/sortRecords';
import { getModuleSortState, saveModuleSortState, type SortSpecItem } from '../utils/sorting/sortingPreferences';
import { FindSetReprintModal, SetReprintLaunch } from '../components/FindSetReprintModal';
import { compareAcademicRows } from '../utils/academicSort';
import { PrintPaperSize } from '../components/PageSetupBar';
import { StudentPaymentHistoryPrintView } from '../components/StudentPaymentHistoryPrintView';
import { FamilyFeeReportPrintView } from '../components/FamilyFeeReportPrintView';
import { useEscapeHandler } from '../utils/shortcuts';
import { useSchoolBranding } from '../components/OfficialSignature';
import { getDefaultCurrentMonth } from '../utils/currentMonth';

interface Props {
  onBack: () => void;
}

const DEFAULT_MONTHS = [
  'March', 'April', 'May', 'June', 'July', 'August',
  'September', 'October', 'November', 'December', 'January', 'February',
];

const FEE_STATUS_OPTIONS = ['Full', 'Free', 'Half', 'Discounted', 'Scholarship', 'Unpaid', 'Partial', 'Paid'];

function normText(v?: string): string {
  return String(v || '').trim().toLowerCase().replace(/\s+/g, ' ');
}

function normPhone(v?: string): string {
  const digits = String(v || '').replace(/\D/g, '');
  return digits.length >= 7 ? digits.slice(-10) : '';
}

function normNic(v?: string): string {
  const s = String(v || '').replace(/[\s-]/g, '').trim().toLowerCase();
  return s.length >= 9 ? s : '';
}

function hasExplicitFamily(r: FeeBillDetailedRow): boolean {
  const f = String(r.family_no || '').trim();
  return f !== '' && f !== String(r.admission_no);
}

function isSiblingMatch(a: FeeBillDetailedRow, b: FeeBillDetailedRow): boolean {
  if (a.admission_no === b.admission_no) return true;
  if (hasExplicitFamily(a) && hasExplicitFamily(b) && String(a.family_no).trim() === String(b.family_no).trim()) {
    return true;
  }
  const nicA = normNic(a.father_nic || a.b_form_nic);
  const nicB = normNic(b.father_nic || b.b_form_nic);
  if (nicA && nicB && nicA === nicB) return true;

  const fathA = normText(a.father_name);
  const fathB = normText(b.father_name);
  const phA = normPhone(a.mobile || a.whatsapp_no);
  const phB = normPhone(b.mobile || b.whatsapp_no);
  if (fathA && fathB && fathA === fathB && phA && phB && phA === phB) return true;

  return false;
}

function amountToWords(num: number): string {
  const n = Math.max(0, Math.round(Number(num) || 0));
  if (n === 0) return 'Zero Rs.';
  const ones = ['', 'One', 'Two', 'Three', 'Four', 'Five', 'Six', 'Seven', 'Eight', 'Nine',
    'Ten', 'Eleven', 'Twelve', 'Thirteen', 'Fourteen', 'Fifteen', 'Sixteen', 'Seventeen', 'Eighteen', 'Nineteen'];
  const tens = ['', '', 'Twenty', 'Thirty', 'Forty', 'Fifty', 'Sixty', 'Seventy', 'Eighty', 'Ninety'];

  const under1000 = (x: number): string => {
    let out = '';
    if (x >= 100) {
      out += `${ones[Math.floor(x / 100)]} Hundred`;
      x %= 100;
      if (x > 0) out += ' ';
    }
    if (x >= 20) {
      out += tens[Math.floor(x / 10)];
      if (x % 10 > 0) out += ` ${ones[x % 10]}`;
    } else if (x > 0) {
      out += ones[x];
    }
    return out;
  };

  const parts: string[] = [];
  let rem = n;
  if (rem >= 10000000) {
    parts.push(`${under1000(Math.floor(rem / 10000000))} Crore`);
    rem %= 10000000;
  }
  if (rem >= 100000) {
    parts.push(`${under1000(Math.floor(rem / 100000))} Lac`);
    rem %= 100000;
  }
  if (rem >= 1000) {
    parts.push(`${under1000(Math.floor(rem / 1000))} Thousand`);
    rem %= 1000;
  }
  if (rem > 0) parts.push(under1000(rem));
  return `${parts.join(' ')} Rs.`;
}

function calcRow(r: FeeBillDetailedRow): FeeBillDetailedRow {
  const before = Math.max(
    0,
    (Number(r.tuition_fee) || 0) +
      (Number(r.discount) || 0) +
      (Number(r.other_charges) || 0) +
      (Number(r.admission_fee) || 0) +
      (Number(r.annual_exam_charges) || 0) +
      (Number(r.annual_science_charges) || 0) +
      (Number(r.arrears) || 0)
  );
  const after = Math.max(0, before + (Number(r.late_fee_fine) || 0));
  const bal = Math.max(0, before - (Number(r.paid_amount) || 0) - (Number(r.arrears_transferred) || 0));
  return { ...r, payable_before: before, payable_after: after, balance: bal };
}

function normalizeClassKey(name: string): string {
  const s = String(name || '').toLowerCase().trim();
  if (s.includes('play')) return 'playgroup';
  if (s.includes('nur')) return 'nursery';
  if (s.includes('prep')) return 'prep';
  if (s === 'one' || s === 'i' || s === '1' || s.startsWith('1st')) return 'i';
  if (s === 'two' || s === 'ii' || s === '2' || s.startsWith('2nd')) return 'ii';
  if (s === 'three' || s === 'iii' || s === '3' || s.startsWith('3rd')) return 'iii';
  if (s === 'four' || s === 'iv' || s === '4' || s.startsWith('4th')) return 'iv';
  if (s === 'five' || s === 'v' || s === '5' || s.startsWith('5th')) return 'v';
  if (s === 'six' || s === 'vi' || s === '6' || s.startsWith('6th')) return 'vi';
  if (s === 'seven' || s === 'vii' || s === '7' || s.startsWith('7th')) return 'vii';
  if (s === 'eight' || s === 'viii' || s === '8' || s.startsWith('8th')) return 'viii';
  if (s === 'nine' || s === 'ix' || s === '9' || s.startsWith('9th')) return 'ix';
  if (s === 'ten' || s === 'x' || s === '10' || s.startsWith('10th')) return 'x';
  return s;
}

const DEFAULT_BOTTOM_TERMS_EN = [
  '1. Fee paid after the due date is subjected to a fine of Rs. 200/- till the expiry of the voucher.',
  '2. If you did not receive a Fee voucher kindly contact the School Accountant on the 5th.',
  '3. Any error in the fee will be adjusted in the next fee bill.',
  '4. Rs.50/- will be charged for re-issuance of challan form.',
  '5. Please keep this receipt securely with you for future Correspondence.',
].join('\n');

const DEFAULT_BOTTOM_TERMS_UR = [
  '1۔ مقررہ تاریخ کے بعد فیس جمع کرانے پر واؤچر کی میعاد ختم ہونے تک 200 روپے جرمانہ عائد ہوگا۔',
  '2۔ اگر آپ کو فیس واؤچر موصول نہ ہو تو براہ کرم 5 تاریخ کو اسکول اکاؤنٹنٹ سے رابطہ کریں۔',
  '3۔ فیس میں کسی بھی غلطی کی تصحیح اگلے فیس بل میں کر دی جائے گی۔',
  '4۔ ڈپلیکیٹ چالان فارم کے اجرا پر 50 روپے چارج کیے جائیں گے۔',
  '5۔ براہ کرم یہ رسید آئندہ خط و کتابت کے لیے محفوظ رکھیں۔',
].join('\n');

const DEFAULT_RIGHT_HEADING = '1. Any of the following method can be adopted for payment of fee:-';
const DEFAULT_RIGHT_ONLINE = 'Fee may be deposited through any mobile / internet banking app, Jazzcash, Easypasia, or other available banking channels using bank account number.';
const DEFAULT_RIGHT_BRANCH = 'Fee may also be deposited at any branch of the designated bank across Pakistan.';
const DEFAULT_RIGHT_BANK = 'For the convenience of students, bank representatives are available at the main reception from 1st - 15th of each month.';
const DEFAULT_RIGHT_CAMPUS = 'After payment, students must submit the original bank receipt or proof of online payment to the Accounts Office or share on WhatsApp number for verification.';

type HoverTipData = { x: number; y: number; row: FeeBillDetailedRow } | null;

const StudentHoverTooltip: React.FC<{
  hidden: boolean;
  rowsRef: React.MutableRefObject<FeeBillDetailedRow[]>;
  bindSetter: (fn: (tip: HoverTipData) => void) => void;
}> = React.memo(({ hidden, rowsRef, bindSetter }) => {
  const [tip, setTip] = useState<HoverTipData>(null);
  useEffect(() => {
    bindSetter(setTip);
  }, [bindSetter]);

  if (!tip || hidden) return null;
  const hr = tip.row;
  const sibs = rowsRef.current.filter((x) => isSiblingMatch(x, hr));
  const famBal = sibs.reduce((s, x) => s + (Number(x.balance) || 0), 0);
  return (
    <div
      style={{ left: tip.x, top: tip.y }}
      className="pointer-events-none fixed z-50 w-72 bg-slate-900 text-white border border-slate-700 rounded-xl shadow-2xl p-3 text-[11px] space-y-2"
    >
      <div className="flex items-start justify-between gap-2 border-b border-slate-700 pb-1.5">
        <div>
          <div className="font-bold text-xs text-white">#{hr.admission_no} {hr.name}</div>
          <div className="text-[10px] text-slate-300">{hr.class_name} {hr.section} &bull; Father: {hr.father_name || '--'}</div>
          {hr.adm_date && (
            <div className="text-[10px] text-emerald-300 font-medium">Admission Date: {hr.adm_date}</div>
          )}
        </div>
        {hasExplicitFamily(hr) && (
          <span className="px-1.5 py-0.5 rounded bg-indigo-500/30 border border-indigo-400/50 text-indigo-200 font-mono text-[10px] font-bold shrink-0">
            {hr.family_no}
          </span>
        )}
      </div>
      <div className="grid grid-cols-3 gap-1.5 text-center bg-slate-800/80 rounded-lg p-1.5">
        <div>
          <div className="text-[9px] text-slate-400 uppercase">Total Due</div>
          <div className="font-mono font-bold text-slate-100">Rs. {Number(hr.payable_before || 0).toLocaleString()}</div>
        </div>
        <div>
          <div className="text-[9px] text-slate-400 uppercase">Paid</div>
          <div className="font-mono font-bold text-emerald-400">Rs. {Number(hr.paid_amount || 0).toLocaleString()}</div>
        </div>
        <div>
          <div className="text-[9px] text-slate-400 uppercase">Balance</div>
          <div className="font-mono font-bold text-amber-300">Rs. {Number(hr.balance || 0).toLocaleString()}</div>
        </div>
      </div>
      {sibs.length > 1 ? (
        <div className="space-y-1 pt-0.5">
          <div className="flex items-center justify-between text-[10px] font-bold text-indigo-300">
            <span>Linked Siblings ({sibs.length})</span>
            <span className="font-mono text-amber-300">Family Bal: Rs. {famBal.toLocaleString()}</span>
          </div>
          <div className="space-y-0.5">
            {sibs.map((s) => (
              <div key={s.admission_no} className="flex items-center justify-between text-[10px] text-slate-200">
                <span className="truncate">#{s.admission_no} {s.name} ({s.class_name})</span>
                <span className="font-mono font-semibold text-amber-200 shrink-0 ml-2">Rs. {Number(s.balance || 0).toLocaleString()}</span>
              </div>
            ))}
          </div>
        </div>
      ) : (
        <div className="text-[10px] text-slate-400 italic">No linked siblings</div>
      )}
    </div>
  );
});

export const MakeFeeBill: React.FC<Props> = ({ onBack }) => {
  const branding = useSchoolBranding();
  const [month, setMonth] = useState(() => getDefaultCurrentMonth());
  const [session, setSession] = useState('2026-2027');
  useEffect(() => {
    if (branding?.session) setSession(branding.session);
  }, [branding?.session]);
  const [schoolInfo, setSchoolInfo] = useState({
    school_name: 'Native School For Girls High School',
    address: '34-I A-2 Township Lahore.',
    phone: '04236303206',
  });
  const [bankAccountNo, setBankAccountNo] = useState('Bank AL Habib A/C No. 01230981003275014');
  const [defineFeeRows, setDefineFeeRows] = useState<any[]>([]);
  const [classes, setClasses] = useState<ClassSection[]>([]);

  const [billSettings, setBillSettings] = useState<FeeBillSettings>({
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
  });

  const [rows, setRows] = useState<FeeBillDetailedRow[]>([]);
  const [allRowsWithLeft, setAllRowsWithLeft] = useState<FeeBillDetailedRow[] | null>(null);
  const [isEditing, setIsEditing] = useState(false);
  const [selectedAdm, setSelectedAdm] = useState<number | null>(null);
  const [activeCellCol, setActiveCellCol] = useState<string>('amount_words');
  const [toast, setToast] = useState('');

  // Filters matching screenshot 1:1
  const [familyFilter, setFamilyFilter] = useState('');
  const [nicFilter, setNicFilter] = useState('');
  const [siblingsOnly, setSiblingsOnly] = useState(false);
  const [fatherFilter, setFatherFilter] = useState('');
  const [nameOrMobileFilter, setNameOrMobileFilter] = useState('');
  const [admFilter, setAdmFilter] = useState('');
  const [classFilter, setClassFilter] = useState('All');
  const [sectionFilter, setSectionFilter] = useState('All');
  const [challanFilter, setChallanFilter] = useState('');
  const [feeStatusFilter, setFeeStatusFilter] = useState('All');
  const [levelFilter, setLevelFilter] = useState('All');
  const [printListStatus, setPrintListStatus] = useState('All');

  // Print & Modals
  const [printType, setPrintType] = useState<BillPrintType | null>(null);
  const [showBulkPrintDialog, setShowBulkPrintDialog] = useState(false);
  const [showFindSetModal, setShowFindSetModal] = useState(false);
  const [findSetInitAdm, setFindSetInitAdm] = useState<number | undefined>(undefined);
  const [setStartMonth, setSetStartMonth] = useState('June');
  const [setEndMonth, setSetEndMonth] = useState('August');
  const [setPreviewData, setSetPreviewData] = useState<any>(null);
  const [setPreviewLoading, setSetPreviewLoading] = useState(false);
  const [bulkLaunchMeta, setBulkLaunchMeta] = useState<{
    paperSize?: PrintPaperSize;
    template?: VoucherTemplateId;
    preloadedHistory?: Record<number, any[]>;
    nextClassAction?: { label: string; onClick: () => void } | null;
  } | null>(null);
  const [bulkPrintRows, setBulkPrintRows] = useState<FeeBillDetailedRow[] | null>(null);
  const [bulkMonthFees, setBulkMonthFees] = useState<Record<number, Record<string, number>> | null>(null);
  const [bulkPrintMonthLabel, setBulkPrintMonthLabel] = useState<string>('');
  const [activeModal, setActiveModal] = useState<'note' | 'heading' | 'new_month' | 'calc' | 'sms' | 'whatsapp' | 'help' | 'siblings' | 'edit_bill' | null>(null);
  const [editBill, setEditBill] = useState<FeeBillDetailedRow | null>(null);
  const [editPrintBill, setEditPrintBill] = useState<'Yes' | 'No'>('Yes');
  const [applyClassFields, setApplyClassFields] = useState<Record<string, boolean>>({});
  const [editSaving, setEditSaving] = useState(false);
  const [siblingFamilyNo, setSiblingFamilyNo] = useState('');
  const [siblingMembers, setSiblingMembers] = useState<number[]>([]);
  const [siblingSearch, setSiblingSearch] = useState('');
  const [siblingSaving, setSiblingSaving] = useState(false);
  const [siblingDiscAmt, setSiblingDiscAmt] = useState('500');

  // Modal inputs
  const [tmpNote, setTmpNote] = useState('');
  const [tmpNoteUrdu, setTmpNoteUrdu] = useState(false);
  const [tmpRightHeading, setTmpRightHeading] = useState('');
  const [tmpRightOnline, setTmpRightOnline] = useState('');
  const [tmpRightBranch, setTmpRightBranch] = useState('');
  const [tmpRightBank, setTmpRightBank] = useState('');
  const [tmpRightCampus, setTmpRightCampus] = useState('');
  const [tmpHeading, setTmpHeading] = useState('Fee Bill');
  const [tmpSecondaryBank, setTmpSecondaryBank] = useState('');
  const [newMonthName, setNewMonthName] = useState('January');
  const [newMonthIssueDate, setNewMonthIssueDate] = useState(() => new Date().toISOString().slice(0, 10));
  const [newMonthDueDate, setNewMonthDueDate] = useState(() => new Date(Date.now() + 10 * 86400000).toISOString().slice(0, 10));
  const [newMonthExpiryDate, setNewMonthExpiryDate] = useState('');
  const [newMonthCarryArrears, setNewMonthCarryArrears] = useState(true);
  const [newMonthUseDefineFee, setNewMonthUseDefineFee] = useState(false);
  const [newMonthCopyFrom, setNewMonthCopyFrom] = useState(() => getDefaultCurrentMonth());
  const [newMonthMode, setNewMonthMode] = useState<'single' | 'bulk_advance'>('single');
  const [isRedoMonth, setIsRedoMonth] = useState(false);
  const [bulkAdvanceCount, setBulkAdvanceCount] = useState<2 | 3>(3);
  const [bulkConfirmShorter, setBulkConfirmShorter] = useState(false);
  const [bulkGenLoading, setBulkGenLoading] = useState(false);
  const [smsText, setSmsText] = useState('');
  const [calcLateFine, setCalcLateFine] = useState('200');
  const [calcPrevMonth, setCalcPrevMonth] = useState('November');
  const [contextMenu, setContextMenu] = useState<{ x: number; y: number; row: FeeBillDetailedRow } | null>(null);
  const [historyPrintRow, setHistoryPrintRow] = useState<FeeBillDetailedRow | null>(null);
  const [familyPdfRow, setFamilyPdfRow] = useState<FeeBillDetailedRow | null>(null);
  const hoverTipSetterRef = useRef<((tip: HoverTipData) => void) | null>(null);
  const hoverTimerRef = useRef<number | null>(null);
  const rowsRef = useRef<FeeBillDetailedRow[]>([]);

  const portalFileRef = useRef<HTMLInputElement>(null);
  const autoSaveTimer = useRef<any>(null);
  const undoStackRef = useRef<FeeBillDetailedRow[][]>([]);
  const redoStackRef = useRef<FeeBillDetailedRow[][]>([]);
  const lastUndoCellRef = useRef<{ key: string; ts: number }>({ key: '', ts: 0 });
  const [histTick, setHistTick] = useState(0);

  const pushUndoSnapshot = (snapshot: FeeBillDetailedRow[], cellKey?: string) => {
    const now = Date.now();
    if (cellKey && lastUndoCellRef.current.key === cellKey && now - lastUndoCellRef.current.ts < 800) {
      lastUndoCellRef.current.ts = now;
      return;
    }
    if (cellKey) lastUndoCellRef.current = { key: cellKey, ts: now };
    undoStackRef.current = [...undoStackRef.current.slice(-29), snapshot.slice()];
    redoStackRef.current = [];
    setHistTick((t) => t + 1);
  };

  const handleUndo = () => {
    if (undoStackRef.current.length === 0) return;
    const prevSnap = undoStackRef.current[undoStackRef.current.length - 1];
    undoStackRef.current = undoStackRef.current.slice(0, -1);
    const cur = rowsRef.current;
    redoStackRef.current = [...redoStackRef.current.slice(-29), cur.map((x) => ({ ...x }))];
    const changed = prevSnap.filter((pRow) => {
      const cRow = cur.find((x) => x.admission_no === pRow.admission_no);
      return !cRow || JSON.stringify(cRow) !== JSON.stringify(pRow);
    });
    setRows(prevSnap);
    if (changed.length > 0) scheduleAutoSave(changed);
    setHistTick((t) => t + 1);
    showToast('Undo applied (Ctrl+Z).');
  };

  const handleRedo = () => {
    if (redoStackRef.current.length === 0) return;
    const nextSnap = redoStackRef.current[redoStackRef.current.length - 1];
    redoStackRef.current = redoStackRef.current.slice(0, -1);
    const cur = rowsRef.current;
    undoStackRef.current = [...undoStackRef.current.slice(-29), cur.map((x) => ({ ...x }))];
    const changed = nextSnap.filter((nRow) => {
      const cRow = cur.find((x) => x.admission_no === nRow.admission_no);
      return !cRow || JSON.stringify(cRow) !== JSON.stringify(nRow);
    });
    setRows(nextSnap);
    if (changed.length > 0) scheduleAutoSave(changed);
    setHistTick((t) => t + 1);
    showToast('Redo applied (Ctrl+Y).');
  };

  const handleRevertMonth = async () => {
    const target = (newMonthName || month).trim();
    if (!target) return;
    try {
      const res = await window.api.revertMonthTerm({ month_name: target, session });
      if (!res?.ok) {
        showToast((res as any)?.error || `Cannot clear "${target}" because fees have already been paid.`);
        return;
      }
      const idx = allMonths.indexOf(target);
      const prevMonth = idx > 0 ? allMonths[idx - 1] : month;
      setActiveModal(null);
      setIsRedoMonth(false);
      setMonth(prevMonth);
      await loadMonthBills(prevMonth, session);
      showToast(
        `Cleared ${res.deletedUnpaid} unpaid bill(s) for ${res.month_name} and returned to ${prevMonth}${res.preservedPaid ? ` (${res.preservedPaid} paid preserved)` : ''}.`
      );
    } catch (err: any) {
      showToast(err?.message || 'Failed to revert month.');
    }
  };

  const openRedoMonthModal = () => {
    const idx = allMonths.indexOf(month);
    setIsRedoMonth(true);
    setNewMonthMode('single');
    setNewMonthName(month);
    if (idx > 0) setNewMonthCopyFrom(allMonths[idx - 1]);
    setBulkConfirmShorter(false);
    setActiveModal('new_month');
  };

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (!(e.ctrlKey || e.metaKey) || e.altKey) return;
      const k = e.key.toLowerCase();
      if (k === 'z' && !e.shiftKey) {
        if (undoStackRef.current.length > 0) {
          e.preventDefault();
          handleUndo();
        }
      } else if (k === 'y' && e.shiftKey) {
        e.preventDefault();
        openRedoMonthModal();
      } else if (k === 'y' || (k === 'z' && e.shiftKey)) {
        if (redoStackRef.current.length > 0) {
          e.preventDefault();
          handleRedo();
        }
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [month, session, billSettings.auto_save]);

  useEscapeHandler(() => {
    if (contextMenu) { setContextMenu(null); return true; }
    if (historyPrintRow) { setHistoryPrintRow(null); return true; }
    if (familyPdfRow) { setFamilyPdfRow(null); return true; }
    if (printType) { setPrintType(null); return true; }
    if (activeModal) { setActiveModal(null); return true; }
    if (isEditing) { setIsEditing(false); showToast('Exited Edit Mode (press Esc again to close)'); return true; }
    return false;
  }, [contextMenu, historyPrintRow, familyPdfRow, printType, activeModal, isEditing]);

  useEffect(() => {
    if (!contextMenu) return;
    const closeMenu = () => setContextMenu(null);
    window.addEventListener('click', closeMenu);
    return () => window.removeEventListener('click', closeMenu);
  }, [contextMenu]);

  useEffect(() => {
    const onSave = () => { handleSaveAll(); };
    window.addEventListener('app:save', onSave);
    return () => window.removeEventListener('app:save', onSave);
  });

  const showToast = (msg: string) => {
    setToast(msg);
    setTimeout(() => setToast(''), 3200);
  };

  const allMonths = useMemo(
    () => [...DEFAULT_MONTHS, ...(billSettings.custom_months || []).filter((m) => !DEFAULT_MONTHS.includes(m))],
    [billSettings.custom_months]
  );

  // Load initial school metadata + settings + define_fee + classes
  useEffect(() => {
    Promise.all([
      window.api.getSettings(),
      window.api.getDefineFee(),
      window.api.listClasses(),
      window.api.getFeeBillSettings(),
    ]).then(([st, df, cls, fbs]) => {
      if (st) {
        setSchoolInfo({
          school_name: st.school_name || 'Native School For Girls High School',
          address: st.address || '34-I A-2 Township Lahore.',
          phone: st.phone || '04236303206',
        });
      }
      if (df?.config?.bank_account_no) setBankAccountNo(df.config.bank_account_no);
      if (df?.rows) setDefineFeeRows(df.rows);
      setClasses(cls || []);
      if (fbs) setBillSettings(fbs);
    });
  }, []);

  // Load detailed fee bill rows for active month + session
  const loadMonthBills = async (m = month, sess = session) => {
    const data = await window.api.listFeeBillsDetailed({ month_name: m, session: sess, include_left: false });
    const computed = data.map(calcRow);
    setRows(computed);
    setAllRowsWithLeft(null);
    if (computed.length > 0 && (!selectedAdm || !computed.some((r) => r.admission_no === selectedAdm))) {
      setSelectedAdm(computed[0].admission_no);
    }
  };

  useEffect(() => {
    loadMonthBills(month, session);
    const idx = DEFAULT_MONTHS.indexOf(month);
    if (idx > 0) setCalcPrevMonth(DEFAULT_MONTHS[idx - 1]);
    else setCalcPrevMonth('February');
    setNewMonthCopyFrom(month);
  }, [month, session]);

  const updateSettings = async (patch: Partial<FeeBillSettings>) => {
    const next = { ...billSettings, ...patch };
    setBillSettings(next);
    await window.api.saveFeeBillSettings(next);
  };

  const uniqueClasses = useMemo(
    () => Array.from(new Set([...classes.map((c) => c.class_name), ...rows.map((r) => r.class_name)].filter(Boolean))).sort(),
    [classes, rows]
  );

  const selectedRow = useMemo(
    () => rows.find((r) => r.admission_no === selectedAdm) || rows[0] || null,
    [rows, selectedAdm]
  );

  const selectedSiblings = useMemo(() => {
    if (!selectedRow) return [];
    return rows.filter((r) => isSiblingMatch(r, selectedRow));
  }, [rows, selectedRow]);

  const familyTotals = useMemo(() => {
    return selectedSiblings.reduce(
      (acc, r) => ({
        count: acc.count + 1,
        before: acc.before + (Number(r.payable_before) || 0),
        after: acc.after + (Number(r.payable_after) || 0),
        discount: acc.discount + (Number(r.discount) || 0),
      }),
      { count: 0, before: 0, after: 0, discount: 0 }
    );
  }, [selectedSiblings]);

  const openSiblingsModal = () => {
    if (!selectedRow) {
      showToast('Select a student row first to manage siblings.');
      return;
    }
    const matched = rows.filter((r) => isSiblingMatch(r, selectedRow));
    const existingFam = matched.find((m) => hasExplicitFamily(m))?.family_no;
    const minAdm = Math.min(...matched.map((m) => m.admission_no));
    setSiblingFamilyNo(existingFam || `FAM-${minAdm}`);
    setSiblingMembers(matched.map((m) => m.admission_no));
    setSiblingSearch('');
    setActiveModal('siblings');
  };

  const handleSaveSiblingLinks = async () => {
    const famNo = siblingFamilyNo.trim();
    if (!famNo) {
      showToast('Please enter a Family No. (e.g., FAM-101).');
      return;
    }
    setSiblingSaving(true);
    try {
      const previouslyMatched = selectedSiblings.map((s) => s.admission_no);
      const unlinkIds = previouslyMatched.filter((id) => !siblingMembers.includes(id));
      await window.api.linkFamilySiblings({
        family_no: famNo,
        admission_nos: siblingMembers,
        unlink_admission_nos: unlinkIds,
      });
      setRows((prev) =>
        prev.map((r) => {
          if (siblingMembers.includes(r.admission_no)) return { ...r, family_no: famNo };
          if (unlinkIds.includes(r.admission_no)) return { ...r, family_no: String(r.admission_no) };
          return r;
        })
      );
      showToast(`Linked ${siblingMembers.length} student(s) to Family ${famNo}.`);
      setActiveModal(null);
    } catch (err: any) {
      showToast(err?.message || 'Failed to save sibling links.');
    } finally {
      setSiblingSaving(false);
    }
  };

  const handleAutoDetectAllSiblings = async () => {
    setSiblingSaving(true);
    try {
      const res = await window.api.autoLinkSiblings();
      showToast(`Auto-linked ${res.groupsLinked} sibling group(s) (${res.studentsUpdated} students).`);
      await loadMonthBills(month, session);
      setActiveModal(null);
    } catch (err: any) {
      showToast(err?.message || 'Auto-detect siblings failed.');
    } finally {
      setSiblingSaving(false);
    }
  };

  const handleApplySiblingDiscount = async () => {
    const disc = Math.abs(Number(siblingDiscAmt) || 0);
    if (!disc || siblingMembers.length < 2) {
      showToast('Need at least 2 siblings and a positive discount amount.');
      return;
    }
    const sortedIds = [...siblingMembers].sort((a, b) => a - b);
    const targetIds = new Set(sortedIds.slice(1));
    const updatedRows = rows.map((r) => {
      if (!targetIds.has(r.admission_no)) return r;
      return calcRow({ ...r, discount: -disc, fee_status: r.fee_status === 'Full' ? 'Discounted' : r.fee_status });
    });
    setRows(updatedRows);
    const toSave = updatedRows.filter((r) => targetIds.has(r.admission_no));
    await window.api.saveFeeBillsBatch({ month_name: month, session, rows: toSave });
    showToast(`Applied Rs. ${disc} sibling discount to ${targetIds.size} sibling(s).`);
  };

  const [sortSpecs, setSortSpecs] = useState<SortSpecItem[]>(() => getModuleSortState('make_fee_bill') || []);
  const handleTableSort = (key: string, shiftKey: boolean) => {
    setSortSpecs((prev) => {
      const next = nextSortSpecs(prev, key, shiftKey);
      saveModuleSortState('make_fee_bill', next);
      return next;
    });
  };

  const [manageBillsOpen, setManageBillsOpen] = useState(false);
  const [waManagerOpen, setWaManagerOpen] = useState(false);
  const [manageBillsTab, setManageBillsTab] = useState<ManageFeeBillsTab>('undo');
  const [generatingSingleMonth, setGeneratingSingleMonth] = useState(false);
  const [monthStatusMap, setMonthStatusMap] = useState<Record<string, { status: string; color: string; generated_at: string; students: number; paid: number; partial: number; unpaid: number; missing: number; paused: boolean }>>({});

  const refreshMonthStatuses = async (targetSession = session) => {
    try {
      if (typeof window.api.getMonthStatuses === 'function') {
        const list = await window.api.getMonthStatuses({ session: targetSession });
        const map: Record<string, any> = {};
        for (const item of list || []) map[item.month_name] = item;
        setMonthStatusMap(map);
      }
    } catch {}
  };

  useEffect(() => {
    refreshMonthStatuses(session);
  }, [session, rows.length]);
  const filtered = useMemo(() => {
    const matched = rows.filter((r) => {
      if (siblingsOnly && selectedRow) {
        if (!isSiblingMatch(r, selectedRow)) return false;
      }
      if (familyFilter.trim() && !r.family_no.toLowerCase().includes(familyFilter.trim().toLowerCase())) return false;
      if (nicFilter.trim()) {
        const qNic = nicFilter.replace(/[\s-]/g, '').trim().toLowerCase();
        const rowNic = `${r.father_nic || ''}|${r.b_form_nic || ''}`.replace(/[\s-]/g, '').toLowerCase();
        if (!rowNic.includes(qNic)) return false;
      }
      if (fatherFilter.trim() && !r.father_name.toLowerCase().includes(fatherFilter.trim().toLowerCase())) return false;
      if (nameOrMobileFilter.trim()) {
        const q = nameOrMobileFilter.trim().toLowerCase();
        if (!r.name.toLowerCase().includes(q) && !r.mobile.toLowerCase().includes(q) && !r.whatsapp_no.toLowerCase().includes(q)) return false;
      }
      if (admFilter.trim() && admFilter.trim() !== '0' && String(r.admission_no) !== admFilter.trim()) return false;
      if (classFilter !== 'All' && r.class_name !== classFilter) return false;
      if (sectionFilter !== 'All' && r.section !== sectionFilter) return false;
      if (challanFilter.trim() && !String(r.bill_no).toLowerCase().includes(challanFilter.trim().toLowerCase())) return false;
      if (feeStatusFilter !== 'All' && r.fee_status.toLowerCase() !== feeStatusFilter.toLowerCase() && r.payment_status.toLowerCase() !== feeStatusFilter.toLowerCase()) return false;
      if (levelFilter !== 'All' && (r.level || '').toLowerCase() !== levelFilter.toLowerCase()) return false;
      return true;
    });
    const cols: Record<string, SortColumnDef<FeeBillDetailedRow>> = {
      admission_no: { key: 'admission_no', type: 'natural', accessor: (r) => r.admission_no },
      name: { key: 'name', type: 'text', accessor: (r) => r.name },
      class_name: { key: 'class_name', type: 'academic_class', accessor: (r) => r.class_name },
      tuition_fee: { key: 'tuition_fee', type: 'numeric', accessor: (r) => r.tuition_fee },
      discount: { key: 'discount', type: 'numeric', accessor: (r) => Math.abs(Number(r.discount) || 0) },
      other_charges: { key: 'other_charges', type: 'numeric', accessor: (r) => r.other_charges },
      admission_fee: { key: 'admission_fee', type: 'numeric', accessor: (r) => r.admission_fee },
      annual_exam_charges: { key: 'annual_exam_charges', type: 'numeric', accessor: (r) => r.annual_exam_charges },
      annual_science_charges: { key: 'annual_science_charges', type: 'numeric', accessor: (r) => r.annual_science_charges },
      arrears: { key: 'arrears', type: 'numeric', accessor: (r) => r.arrears },
      late_fee_fine: { key: 'late_fee_fine', type: 'numeric', accessor: (r) => r.late_fee_fine },
      payable_before: { key: 'payable_before', type: 'numeric', accessor: (r) => r.payable_before },
      payable_after: { key: 'payable_after', type: 'numeric', accessor: (r) => r.payable_after },
      issued_date: { key: 'issued_date', type: 'date', accessor: (r) => r.issued_date },
      due_date: { key: 'due_date', type: 'date', accessor: (r) => r.due_date },
      bill_no: { key: 'bill_no', type: 'numeric', accessor: (r) => r.bill_no },
      fee_status: { key: 'fee_status', type: 'text', accessor: (r) => r.fee_status },
      family_no: { key: 'family_no', type: 'numeric', accessor: (r) => r.family_no },
      father_name: { key: 'father_name', type: 'text', accessor: (r) => r.father_name },
    };
    return sortRecords(matched, sortSpecs, cols, compareStudentsDefault);
  }, [rows, siblingsOnly, selectedRow, familyFilter, nicFilter, fatherFilter, nameOrMobileFilter, admFilter, classFilter, sectionFilter, challanFilter, feeStatusFilter, levelFilter, sortSpecs]);

  const netTotals = useMemo(() => {
    return filtered.reduce(
      (acc, r) => ({
        tuition: acc.tuition + (Number(r.tuition_fee) || 0),
        discount: acc.discount + (Number(r.discount) || 0),
        other: acc.other + (Number(r.other_charges) || 0),
        adm: acc.adm + (Number(r.admission_fee) || 0),
        exam: acc.exam + (Number(r.annual_exam_charges) || 0),
        sci: acc.sci + (Number(r.annual_science_charges) || 0),
        arrears: acc.arrears + (Number(r.arrears) || 0),
        fine: acc.fine + (Number(r.late_fee_fine) || 0),
        before: acc.before + (Number(r.payable_before) || 0),
        after: acc.after + (Number(r.payable_after) || 0),
      }),
      { tuition: 0, discount: 0, other: 0, adm: 0, exam: 0, sci: 0, arrears: 0, fine: 0, before: 0, after: 0 }
    );
  }, [filtered]);

  const scheduleAutoSave = (updatedRows: FeeBillDetailedRow | FeeBillDetailedRow[]) => {
    if (!billSettings.auto_save) return;
    const batch = Array.isArray(updatedRows) ? updatedRows : [updatedRows];
    if (batch.length === 0) return;
    if (autoSaveTimer.current) clearTimeout(autoSaveTimer.current);
    autoSaveTimer.current = setTimeout(async () => {
      await window.api.saveFeeBillsBatch({ month_name: month, session, rows: batch });
    }, 500);
  };

  const BATCH_TOP_ROW_FIELDS: (keyof FeeBillDetailedRow)[] = ['late_fee_fine'];

  const updateCell = (admNo: number, field: keyof FeeBillDetailedRow, rawVal: any) => {
    const normalizedVal =
      field === 'discount'
        ? (Number(rawVal) === 0 || Number.isNaN(Number(rawVal)) ? 0 : -Math.abs(Number(rawVal)))
        : rawVal;
    const applyAllVisible =
      BATCH_TOP_ROW_FIELDS.includes(field) && filtered.length > 0 && filtered[0].admission_no === admNo;
    const visibleSet = applyAllVisible ? new Set(filtered.map((x) => x.admission_no)) : null;

    pushUndoSnapshot(rows, `${admNo}:${String(field)}`);
    setRows((prev) => {
      const changed: FeeBillDetailedRow[] = [];
      const nextRows = prev.map((r) => {
        const shouldUpdate = visibleSet ? visibleSet.has(r.admission_no) : r.admission_no === admNo;
        if (!shouldUpdate) return r;
        const next = calcRow({ ...r, [field]: normalizedVal });
        changed.push(next);
        return next;
      });
      if (changed.length > 0) scheduleAutoSave(changed);
      return nextRows;
    });
  };

  const openEditBillModal = (rowOverride?: FeeBillDetailedRow) => {
    const target = rowOverride || selectedRow;
    if (!target) {
      showToast('Select a student row first to edit.');
      return;
    }
    setSelectedAdm(target.admission_no);
    setEditBill({ ...target });
    setEditPrintBill('No');
    setApplyClassFields({});
    setActiveModal('edit_bill');
  };

  const handleSaveEditBill = async () => {
    if (!editBill) return;
    setEditSaving(true);
    try {
      const classFieldsToCopy: (keyof FeeBillDetailedRow)[] = [
        'tuition_fee',
        'discount',
        'other_charges',
        'admission_fee',
        'annual_exam_charges',
        'annual_science_charges',
        'arrears',
        'late_fee_fine',
      ].filter((k) => applyClassFields[k]) as (keyof FeeBillDetailedRow)[];

      const changedRows: FeeBillDetailedRow[] = [];
      const nextRows = rows.map((r) => {
        if (r.admission_no === editBill.admission_no) {
          const updated = calcRow(editBill);
          changedRows.push(updated);
          return updated;
        }
        if (classFieldsToCopy.length > 0 && r.class_name === editBill.class_name) {
          const patch: Partial<FeeBillDetailedRow> = {};
          for (const f of classFieldsToCopy) {
            (patch as any)[f] = editBill[f];
          }
          const updated = calcRow({ ...r, ...patch });
          changedRows.push(updated);
          return updated;
        }
        return r;
      });

      setRows(nextRows);
      await window.api.saveFeeBillsBatch({ month_name: month, session, rows: changedRows });
      await loadMonthBills(month, session);
      showToast(
        classFieldsToCopy.length > 0
          ? `Saved ${editBill.name} & updated ${changedRows.length} student(s) in ${editBill.class_name}.`
          : `Saved fee bill for ${editBill.name}.`
      );
      const shouldPrintAfter = editPrintBill === 'Yes';
      setActiveModal(null);
      if (shouldPrintAfter) {
        setSelectedAdm(editBill.admission_no);
        openPrint('single');
      }
    } catch (err: any) {
      showToast(err?.message || 'Failed to save fee bill.');
    } finally {
      setEditSaving(false);
    }
  };

  const handleSaveAll = async () => {
    const res = await window.api.saveFeeBillsBatch({ month_name: month, session, rows: filtered });
    await loadMonthBills(month, session);
    setIsEditing(false);
    showToast(`Saved ${res.saved} fee bill(s) for ${month}, ${session}.`);
  };

  const handleLaunchBulkPrint = (payload: BulkPrintLaunchPayload) => {
    setShowBulkPrintDialog(false);
    setBulkPrintRows(payload.rows);
    setBulkMonthFees(null);
    setBulkPrintMonthLabel(payload.monthLabel);
    setAllRowsWithLeft(null);
    setBulkLaunchMeta({
      paperSize: payload.paperSize,
      template: payload.template,
      preloadedHistory: payload.preloadedHistory,
      nextClassAction: payload.nextClassAction || null,
    });
    setPrintType(payload.printType);
  };

  const openPrint = async (type: BillPrintType) => {
    const individualTypes: BillPrintType[] = ['single', 'two', 'bank3', 'bank4', 'a4_single', 'empty_bill'];
    if (individualTypes.includes(type) && !selectedRow) {
      showToast('Please select a student in the fee table first.');
      return;
    }
    setBulkLaunchMeta(null);
    setBulkPrintRows(null);
    setBulkMonthFees(null);
    setBulkPrintMonthLabel('');
    if (type === 'master_left') {
      const all = await window.api.listFeeBillsDetailed({ month_name: month, session, include_left: true });
      setAllRowsWithLeft(all.map(calcRow));
    } else {
      setAllRowsWithLeft(null);
    }
    setPrintType(type);
  };

  const exportCsv = (filenamePrefix = 'fee_bill', sourceRows = filtered) => {
    const headers = [
      'Admission No.', "Student's Name", "Father's Name", 'Class', 'Section', 'Family No.',
      'Tuition Fee', 'Discount/Subsidy', 'Other Charges', 'Admission Fee', 'Annual Exam Charges',
      'Annual Science Charges', 'Arrears', 'Late Fee Fine', 'Payable before Due Date',
      'Payable after Due Date', 'Issued Date', 'Due Date', 'Bill No.', 'Fee Status', 'Paid', 'Balance',
    ];
    const data = sourceRows.map((r) => [
      r.admission_no, r.name, r.father_name, r.class_name, r.section, r.family_no,
      r.tuition_fee, Math.abs(Number(r.discount) || 0), r.other_charges, r.admission_fee, r.annual_exam_charges,
      r.annual_science_charges, r.arrears, r.late_fee_fine, r.payable_before,
      r.payable_after, r.issued_date, r.due_date, r.bill_no, r.fee_status, r.paid_amount, r.balance,
    ]);
    const csv = [headers, ...data]
      .map((row) => row.map((cell) => `"${String(cell ?? '').replace(/"/g, '""')}"`).join(','))
      .join('\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${filenamePrefix}_${month}_${session}.csv`;
    a.click();
    URL.revokeObjectURL(url);
    showToast(`Exported ${sourceRows.length} rows to Excel (CSV).`);
  };

  const exportPortalJson = (kind: 'voucher' | 'detail') => {
    const payload = {
      type: kind,
      school: schoolInfo.school_name,
      bank_account: bankAccountNo,
      session,
      month,
      copies: billSettings.upload_copies,
      expiry_date: billSettings.expiry_date,
      exported_at: new Date().toISOString(),
      records: filtered,
    };
    const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `web_portal_${kind}_${month}_${billSettings.upload_copies}copies.json`;
    a.click();
    URL.revokeObjectURL(url);
    showToast(`Prepared Web Portal ${kind} upload (${billSettings.upload_copies} copies).`);
  };

  const handlePortalImport = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = async () => {
      try {
        const parsed = JSON.parse(String(reader.result || '{}'));
        const recs = Array.isArray(parsed) ? parsed : (parsed.records || []);
        if (!Array.isArray(recs) || recs.length === 0) {
          showToast('No records found in selected portal file.');
          return;
        }
        const res = await window.api.saveFeeBillsBatch({ month_name: month, session, rows: recs });
        await loadMonthBills(month, session);
        showToast(`Imported ${res.saved} record(s) from Web Portal file.`);
      } catch {
        showToast('Invalid JSON portal file.');
      }
    };
    reader.readAsText(file);
    e.target.value = '';
  };

  const formatFeeMessage = (r: FeeBillDetailedRow) =>
    `${schoolInfo.school_name}\nFee Bill - ${month} ${session}\nStudent: ${r.name} (Adm #${r.admission_no}, ${r.class_name} ${r.section})\nBill #: ${r.bill_no}\nPayable Before Due (${r.due_date}): Rs. ${r.payable_before.toLocaleString()}\nPayable After Due: Rs. ${r.payable_after.toLocaleString()}\n${bankAccountNo}`;

  const openWhatsApp = (r: FeeBillDetailedRow | null, customText?: string) => {
    if (!r) { showToast('Please select a student row first.'); return; }
    const digits = (r.whatsapp_no || r.mobile || '').replace(/\D/g, '');
    const text = encodeURIComponent(customText || formatFeeMessage(r));
    window.open(`https://wa.me/${digits}?text=${text}`, '_blank');
  };

  // Calculation actions
  const applyDefineFeeToVisible = () => {
    const dfMap = new Map(defineFeeRows.map((df) => [normalizeClassKey(df.class_name), df]));
    pushUndoSnapshot(rows, 'calc:define_fee');
    const changed: FeeBillDetailedRow[] = [];
    const nextRows = rows.map((r) => {
      const df = dfMap.get(normalizeClassKey(r.class_name));
      if (!df) return r;
      const updated = calcRow({
        ...r,
        tuition_fee: Number(df.tuition_fee) || r.tuition_fee,
        late_fee_fine: Number(df.late_fee_fine) || r.late_fee_fine,
      });
      changed.push(updated);
      return updated;
    });
    setRows(nextRows);
    if (changed.length > 0) scheduleAutoSave(changed);
    setActiveModal(null);
    showToast(`Applied Define Fee rates to ${changed.length} student(s).${billSettings.auto_save ? ' Auto-saving...' : ' Click Save to persist.'}`);
  };

  const carryForwardArrears = async () => {
    const balMap = await window.api.getPrevMonthBalances({ prev_month: calcPrevMonth, session });
    pushUndoSnapshot(rows, 'calc:carry_arrears');
    let count = 0;
    const changed: FeeBillDetailedRow[] = [];
    const nextRows = rows.map((r) => {
      const prevBal = Number(balMap[r.admission_no]) || 0;
      if (prevBal > 0) count++;
      const updated = calcRow({ ...r, arrears: prevBal });
      if (updated.arrears !== r.arrears) changed.push(updated);
      return updated;
    });
    setRows(nextRows);
    if (changed.length > 0) scheduleAutoSave(changed);
    setActiveModal(null);
    showToast(`Carried forward arrears from ${calcPrevMonth} for ${count} student(s).${billSettings.auto_save ? ' Auto-saving...' : ' Click Save to persist.'}`);
  };

  const applyLateFineToUnpaid = () => {
    const fine = Math.max(0, Number(calcLateFine) || 0);
    const changed: FeeBillDetailedRow[] = [];
    const nextRows = rows.map((r) => {
      if (r.payment_status === 'Paid') return r;
      const updated = calcRow({ ...r, late_fee_fine: fine });
      changed.push(updated);
      return updated;
    });
    setRows(nextRows);
    if (changed.length > 0) scheduleAutoSave(changed);
    setActiveModal(null);
    showToast(`Applied Rs. ${fine} late fee fine to ${changed.length} unpaid bill(s).`);
  };

  const bulkRefIdx = DEFAULT_MONTHS.indexOf(newMonthCopyFrom);
  const bulkAvailableMonths = bulkRefIdx >= 0 ? DEFAULT_MONTHS.slice(bulkRefIdx + 1) : [];
  const bulkTargetMonths = bulkAvailableMonths.slice(0, bulkAdvanceCount);
  const bulkIsTruncated = bulkAvailableMonths.length > 0 && bulkAvailableMonths.length < bulkAdvanceCount;

  const handleMakeNewMonth = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newMonthIssueDate || !newMonthDueDate) {
      showToast('Please enter both Issued Date and Due Date.');
      return;
    }
    if (newMonthDueDate < newMonthIssueDate) {
      showToast('Due Date cannot be earlier than Issued Date.');
      return;
    }

    if (newMonthMode === 'bulk_advance') {
      const sIdx = DEFAULT_MONTHS.indexOf(setStartMonth);
      const eIdx = DEFAULT_MONTHS.indexOf(setEndMonth);
      if (sIdx < 0 || eIdx <= sIdx) {
        showToast('Choose a valid consecutive range where End Month comes after Start Month (e.g. June → August or December → January).');
        return;
      }
      setBulkGenLoading(true);
      try {
        const res = await window.api.generateSetFeeBill({
          start_month: setStartMonth,
          end_month: setEndMonth,
          session,
          issue_date: newMonthIssueDate,
          due_date: newMonthDueDate,
          expiry_date: newMonthExpiryDate || billSettings.expiry_date,
          carry_arrears: newMonthCarryArrears,
          use_define_fee: newMonthUseDefineFee,
        });
        const updatedCfg = await window.api.getFeeBillSettings();
        setBillSettings(updatedCfg);
        // Auto-open the FINAL month after generation (Phase 2 requirement)
        if (res.final_month) {
          setMonth(res.final_month);
          await loadMonthBills(res.final_month, session);
        } else if (res.generated_months?.length > 0) {
          const lastM = res.generated_months[res.generated_months.length - 1];
          setMonth(lastM);
          await loadMonthBills(lastM, session);
        }
        setActiveModal(null);
        setSetPreviewData(null);
        const detail = (res.per_month || [])
          .map((p: any) => `${p.month_name}: +${p.created}${p.skipped ? ` (${p.skipped} skipped)` : ''}`)
          .join(', ');
        showToast(`Set Fee Bill generated (${detail}) • Opened ${res.final_month}. ${res.sets_created || 0} set(s) saved.`);
      } catch (err: any) {
        showToast(err?.message || 'Failed to generate Set Fee Bill.');
      } finally {
        setBulkGenLoading(false);
      }
      return;
    }

    const target = newMonthName.trim();
    if (!target || generatingSingleMonth) return;
    setGeneratingSingleMonth(true);
    try {
      if (isRedoMonth) {
        const res: any = await window.api.redoMonthTerm({
          month_name: target,
          session,
          issue_date: newMonthIssueDate,
          due_date: newMonthDueDate,
          expiry_date: newMonthExpiryDate || billSettings.expiry_date,
          copy_from_month: newMonthCopyFrom,
          carry_arrears: newMonthCarryArrears,
          use_define_fee: newMonthUseDefineFee,
        });
        if (res?.blocked || res?.ok === false) {
          showToast(res?.error || `Cannot recreate "${target}" because fees have already been paid.`);
          return;
        }
        printCacheManager.invalidateAll();
        const updatedCfg = await window.api.getFeeBillSettings();
        setBillSettings(updatedCfg);
        setMonth(res.month_name);
        setActiveModal(null);
        setIsRedoMonth(false);
        await loadMonthBills(res.month_name, session);
        await refreshMonthStatuses(session);
        showToast(
          `Recreated ${res.created} fee bill(s) for ${res.month_name} (replaced ${res.deletedUnpaid || 0} unpaid${res.preservedPaid ? `, preserved ${res.preservedPaid} paid` : ''}).`
        );
        return;
      }
      const res = await window.api.makeNewMonthTerm({
        month_name: target,
        session,
        issue_date: newMonthIssueDate,
        due_date: newMonthDueDate,
        expiry_date: newMonthExpiryDate || billSettings.expiry_date,
        copy_from_month: newMonthCopyFrom,
        carry_arrears: newMonthCarryArrears,
        use_define_fee: newMonthUseDefineFee,
      });
      printCacheManager.invalidateAll();
      const updatedCfg = await window.api.getFeeBillSettings();
      setBillSettings(updatedCfg);
      setMonth(res.month_name);
      setActiveModal(null);
      await loadMonthBills(res.month_name, session);
      await refreshMonthStatuses(session);
      showToast(`Created ${res.created} fee bill(s) for ${res.month_name}${res.skipped ? ` (${res.skipped} existing skipped)` : ''}.`);
    } finally {
      setGeneratingSingleMonth(false);
    }
  };

  const familyHeadMap = useMemo(() => {
    const map = new Map<string, FeeBillDetailedRow>();
    for (const r of rows) {
      const famKey = hasExplicitFamily(r) ? String(r.family_no).trim() : String(r.admission_no);
      const existing = map.get(famKey);
      if (!existing || r.admission_no < existing.admission_no) {
        map.set(famKey, r);
      }
    }
    return map;
  }, [rows]);

  const hasPrintOverlay = Boolean(historyPrintRow || familyPdfRow || printType);

  const renderPrintOverlay = () => {
    if (historyPrintRow) {
      return (
        <StudentPaymentHistoryPrintView
          admissionNo={historyPrintRow.admission_no}
          studentInfo={historyPrintRow}
          session={session}
          onBack={() => setHistoryPrintRow(null)}
        />
      );
    }
    if (familyPdfRow) {
      return (
        <FamilyFeeReportPrintView
          familyNo={familyPdfRow.family_no}
          fatherNic={familyPdfRow.father_nic}
          admissionNo={familyPdfRow.admission_no}
          session={session}
          onBack={() => setFamilyPdfRow(null)}
        />
      );
    }
    if (printType) {
      let rowsToPrint = filtered;
      if (printType === 'master_left' && allRowsWithLeft) {
        rowsToPrint = allRowsWithLeft;
      } else if (printType === 'list_of_status' && printListStatus !== 'All') {
        rowsToPrint = filtered.filter(
          (r) =>
            r.fee_status.toLowerCase() === printListStatus.toLowerCase() ||
            r.payment_status.toLowerCase() === printListStatus.toLowerCase()
        );
      }

      return (
        <FeeBillPrintView
          printType={printType}
          month={bulkPrintMonthLabel || month}
          session={session}
          schoolName={schoolInfo.school_name}
          schoolAddress={schoolInfo.address}
          schoolPhone={schoolInfo.phone}
          bankAccountNo={bankAccountNo}
          secondaryBankText={billSettings.secondary_bank_text}
          expiryDate={billSettings.expiry_date}
          settings={billSettings}
          rows={rowsToPrint}
          activeRow={selectedRow}
          bulkRows={bulkPrintRows}
          bulkMonthFees={bulkMonthFees}
          statusFilterLabel={printListStatus}
          initialPaperSize={bulkLaunchMeta?.paperSize}
          initialTemplate={bulkLaunchMeta?.template}
          preloadedHistory={bulkLaunchMeta?.preloadedHistory}
          nextClassAction={bulkLaunchMeta?.nextClassAction}
          onClose={() => {
            setPrintType(null);
            setBulkPrintRows(null);
            setBulkMonthFees(null);
            setBulkPrintMonthLabel('');
            setBulkLaunchMeta(null);
          }}
        />
      );
    }
    return null;
  };

  const numInput = (r: FeeBillDetailedRow, field: keyof FeeBillDetailedRow, val: number, cls = '') => {
    const displayVal = field === 'discount' ? Math.abs(Number(val) || 0) : val;
    const isCellActive = selectedAdm === r.admission_no && activeCellCol === String(field);
    if (isEditing) {
      return (
        <input
          type="number"
          value={displayVal}
          onFocus={(e) => e.target.select()}
          onChange={(e) => updateCell(r.admission_no, field, Number(e.target.value))}
          className={`w-[68px] px-1 py-0.5 rounded-none text-right font-mono text-[11px] bg-white text-slate-900 focus:outline-none ${
            isCellActive ? 'border-2 border-[#ff8000]' : 'border border-blue-400'
          } ${cls}`}
        />
      );
    }
    return <span className={`font-mono ${cls}`}>{displayVal}</span>;
  };

  return (
    <>
    {renderPrintOverlay()}
    <div
      style={hasPrintOverlay ? { display: 'none' } : undefined}
      className="bg-[#f1f6bc] border border-[#b5be70] rounded-lg p-1.5 min-h-full lg:h-full lg:max-h-full overflow-y-auto lg:overflow-hidden flex flex-col gap-1 text-slate-900"
    >
      <input ref={portalFileRef} type="file" accept=".json" className="hidden" onChange={handlePortalImport} />

      {/* Title Strip */}
      <div className="flex items-center justify-between px-1 shrink-0">
        <div className="flex items-center gap-2">
          <FileSpreadsheet className="w-3.5 h-3.5 text-blue-800" />
          <span className="text-[11px] font-extrabold tracking-wide uppercase text-slate-800">MAKE FEE BILL</span>
          {toast && (
            <span className="ml-2 px-2 py-0.5 bg-emerald-600 text-white rounded-full text-[10px] font-semibold flex items-center gap-1 shadow-sm">
              <Check className="w-3 h-3" /> {toast}
            </span>
          )}
        </div>
        <div className="flex items-center gap-2">
          <span className="text-[10px] text-slate-600 font-medium hidden sm:inline">
            {isEditing ? 'Edit Mode Active' : 'Read Mode — click Edit'}
          </span>
          {!window.location.search.includes('mode=feebill') && (
            <button
              onClick={() => window.api.openFeeBillWindow()}
              className="px-2 py-0.5 bg-blue-700 hover:bg-blue-800 text-white rounded text-[10px] font-bold"
              title="Open Make Fee Bill in its own full window"
            >
              ↗ Open Separate Window
            </button>
          )}
        </div>
      </div>

      {/* Top Header Zone (responsive, readable) */}
      <div className="flex flex-wrap items-center gap-2.5 px-1 shrink-0">
        {/* Students oval + Family No */}
        <div className="flex items-center gap-2 shrink-0">
          <div className="bg-[#a8d82a] border border-[#7ea81c] rounded-full px-3 py-1 text-center leading-tight shadow-inner">
            <div className="text-[11px] font-extrabold text-red-700">Students</div>
            <div className="text-xs font-extrabold text-red-700">({filtered.length})</div>
          </div>
          <div className="flex flex-col">
            <label className="text-xs font-extrabold text-slate-900">Family No.</label>
            <input
              value={familyFilter}
              onChange={(e) => setFamilyFilter(e.target.value)}
              placeholder="Search Family #"
              className="w-28 px-2 py-1 bg-white border border-slate-400 rounded text-xs font-mono focus:outline-none focus:border-blue-600"
            />
          </div>
        </div>

        {/* Save / Edit icon buttons */}
        <div className="flex items-center gap-1.5 shrink-0">
          <button
            onClick={handleSaveAll}
            className="flex flex-col items-center justify-center px-2.5 py-1 bg-white hover:bg-emerald-50 border border-slate-400 rounded text-xs font-bold shadow-sm min-w-[52px]"
          >
            <Save className="w-4 h-4 text-emerald-700" />
            Save
          </button>
          <button
            onClick={() => openEditBillModal()}
            className="flex flex-col items-center justify-center px-2.5 py-1 bg-white hover:bg-blue-50 border border-slate-400 rounded text-xs font-bold shadow-sm min-w-[52px]"
            title="Open Edit Fee Bill dialog for selected student (or double-click any row)"
          >
            <Edit3 className="w-4 h-4 text-blue-700" />
            Edit
          </button>
          <button
            type="button"
            disabled={undoStackRef.current.length === 0 && histTick >= 0}
            onClick={handleUndo}
            className="flex flex-col items-center justify-center px-2 py-1 bg-white hover:bg-amber-50 disabled:opacity-40 border border-slate-400 rounded text-xs font-bold shadow-sm min-w-[46px]"
            title="Undo last change (Ctrl+Z)"
          >
            <Undo2 className="w-4 h-4 text-amber-700" />
            Undo
          </button>
          <button
            type="button"
            disabled={redoStackRef.current.length === 0 && histTick >= 0}
            onClick={handleRedo}
            className="flex flex-col items-center justify-center px-2 py-1 bg-white hover:bg-indigo-50 disabled:opacity-40 border border-slate-400 rounded text-xs font-bold shadow-sm min-w-[46px]"
            title="Redo change (Ctrl+Y)"
          >
            <Redo2 className="w-4 h-4 text-indigo-700" />
            Redo
          </button>
          <button
            onClick={() => setIsEditing((v) => !v)}
            className={`px-2 py-1 border rounded text-[11px] font-bold shadow-sm ${
              isEditing ? 'bg-amber-400 border-amber-600 text-slate-900' : 'bg-white hover:bg-slate-50 border-slate-400 text-slate-700'
            }`}
            title="Toggle inline spreadsheet cell editing"
          >
            {isEditing ? 'Grid: ON' : 'Grid Edit'}
          </button>
        </div>

        {/* Center School Name / Address / Bank A/C */}
        <div className="flex-1 min-w-[260px] flex flex-col gap-1">
          <div className="flex gap-1.5">
            <div className="flex-1 bg-[#f3f3f3] border border-slate-400 rounded text-center text-xs sm:text-[13px] font-bold py-1 px-2.5 truncate">
              {schoolInfo.school_name}
            </div>
            <div className="flex-1 bg-[#f3f3f3] border border-slate-400 rounded text-center text-xs font-semibold py-1 px-2.5 truncate hidden md:block">
              {schoolInfo.address}
            </div>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5">
            <input
              value={bankAccountNo}
              onChange={(e) => setBankAccountNo(e.target.value)}
              onBlur={async () => {
                try {
                  const cur = await window.api.getDefineFee();
                  await window.api.saveDefineFee({
                    config: { ...(cur?.config || { vat_reg_no: '' }), bank_account_no: bankAccountNo },
                    rows: cur?.rows || defineFeeRows,
                  });
                } catch {}
              }}
              className="bg-white border border-slate-400 rounded text-xs font-bold px-2 py-1"
              title="Bank Account No. (auto-saved on blur)"
            />
            <input
              value={billSettings.secondary_bank_text}
              onChange={(e) => updateSettings({ secondary_bank_text: e.target.value })}
              placeholder="Optional 2nd bank / subtitle..."
              className="bg-white border border-slate-400 rounded text-xs px-2 py-1"
            />
          </div>
        </div>

        {/* Checkboxes (2x2 readable grid) */}
        <div className="grid grid-cols-2 gap-x-3 gap-y-1 text-xs font-bold shrink-0">
          <label className="flex items-center gap-1.5 cursor-pointer" title="When checked, Bulk Print defaults to Unpaid bills only (new fee vouchers)">
            <input type="checkbox" checked={billSettings.print_new_voucher} onChange={(e) => updateSettings({ print_new_voucher: e.target.checked })} />
            Print new fee voucher
          </label>
          <label className="flex items-center gap-1.5 cursor-pointer">
            <input type="checkbox" checked={billSettings.print_family_no} onChange={(e) => updateSettings({ print_family_no: e.target.checked })} />
            Print Bill/Family No.
          </label>
          <label className="flex items-center gap-1.5 cursor-pointer">
            <input type="checkbox" checked={billSettings.print_picture} onChange={(e) => updateSettings({ print_picture: e.target.checked })} />
            Print picture on fee bill
          </label>
          <label className="flex items-center gap-1.5 cursor-pointer">
            <input type="checkbox" checked={billSettings.auto_save} onChange={(e) => updateSettings({ auto_save: e.target.checked })} />
            Auto Save
          </label>
        </div>

        {/* Need Help + Photo Box */}
        <div className="flex items-center gap-2 shrink-0">
          <button
            onClick={() => setActiveModal('help')}
            className="flex flex-col items-center justify-center px-2 py-1 bg-white hover:bg-blue-50 border border-slate-400 rounded text-[11px] font-bold text-blue-700"
          >
            <HelpCircle className="w-4 h-4 text-blue-600" />
            HELP?
          </button>
          <div className="w-12 h-12 border border-slate-600 bg-white rounded flex items-center justify-center overflow-hidden">
            {selectedRow ? (
              <img
                key={selectedRow.admission_no}
                src={`/api/photo/${selectedRow.admission_no}`}
                alt=""
                className="w-full h-full object-cover"
                onError={(e) => { (e.target as HTMLImageElement).style.display = 'none'; }}
              />
            ) : (
              <span className="text-[10px] text-slate-400">No Pic</span>
            )}
          </div>
        </div>
      </div>

      {/* 12 Month Tabs (+ custom months) */}
      <div className="flex flex-wrap gap-1 border-b border-slate-500 shrink-0">
        {allMonths.map((m) => {
          const isCustom = !DEFAULT_MONTHS.includes(m);
          const st = monthStatusMap[m];
          const dotColor =
            st?.color === 'green' ? 'bg-emerald-500' :
            st?.color === 'blue' ? 'bg-blue-500' :
            st?.color === 'orange' ? 'bg-orange-500' :
            st?.color === 'yellow' ? 'bg-yellow-400' :
            st?.color === 'red' ? 'bg-rose-500' :
            'bg-slate-400';
          const tip = st
            ? `${m} (${session})\nStatus: ${st.status}\nGenerated: ${st.generated_at || '—'}\nStudents: ${st.students} | Paid: ${st.paid} | Partial: ${st.partial} | Unpaid: ${st.unpaid} | Missing: ${st.missing}`
            : m;
          return (
            <div key={m} className="flex-1 min-w-[76px] flex items-stretch">
              <button
                onClick={() => setMonth(m)}
                title={tip}
                className={`flex-1 px-2 py-1.5 text-xs sm:text-[13px] font-bold border border-b-0 flex items-center justify-center gap-1.5 ${isCustom ? 'rounded-tl' : 'rounded-t'} transition ${
                  month === m
                    ? 'bg-white text-red-700 border-slate-600 border-dashed -mb-px z-10'
                    : 'bg-[#e3ea9d] hover:bg-[#edf3b5] text-slate-800 border-slate-400'
                }`}
              >
                <span className={`w-2 h-2 rounded-full shrink-0 ${dotColor}`} />
                <span>{m}</span>
              </button>
              {isCustom && (
                <button
                  type="button"
                  title={`Remove custom month "${m}"`}
                  onClick={async (e) => {
                    e.stopPropagation();
                    if (!confirm(`Remove custom month tab "${m}"?`)) return;
                    const nextCustom = (billSettings.custom_months || []).filter((x) => x !== m);
                    await updateSettings({ custom_months: nextCustom });
                    if (month === m) setMonth('December');
                    showToast(`Removed custom month "${m}".`);
                  }}
                  className="px-1.5 bg-red-100 hover:bg-red-200 text-red-700 border border-l-0 border-b-0 border-slate-400 rounded-tr text-xs font-extrabold"
                >
                  ×
                </button>
              )}
            </div>
          );
        })}
      </div>

      {/* Filter Row */}
      <div className="bg-[#f4f8c9] border border-slate-400 rounded px-2.5 py-2 flex flex-wrap items-end gap-2 text-xs shrink-0">
        <div className="flex flex-col">
          <label className="font-bold text-slate-800 leading-tight mb-0.5">Father's NIC</label>
          <input
            value={nicFilter}
            onChange={(e) => setNicFilter(e.target.value)}
            placeholder="Search CNIC..."
            title="Filter students by Father's NIC or Student B-Form"
            className="w-36 px-2 py-1 bg-white border border-slate-400 rounded text-xs font-mono"
          />
        </div>
        <button
          onClick={() => setSiblingsOnly((v) => !v)}
          className={`px-2.5 py-1 border rounded text-xs font-bold h-[28px] flex items-center gap-1.5 ${
            siblingsOnly ? 'bg-blue-600 text-white border-blue-700' : 'bg-white border-slate-400 text-slate-800 hover:bg-blue-50'
          }`}
          title="Filter grid to show siblings of the selected student"
        >
          <Users className="w-3.5 h-3.5" />
          Siblings {selectedRow && selectedSiblings.length > 1 ? `(${selectedSiblings.length})` : ''}
        </button>
        <button
          type="button"
          onClick={openSiblingsModal}
          className="px-2.5 py-1 border border-indigo-400 bg-indigo-50 hover:bg-indigo-100 text-indigo-800 rounded text-xs font-bold h-[28px] flex items-center gap-1"
          title="Link, manage, or auto-detect siblings for Family Fee Bills"
        >
          <Link2 className="w-3.5 h-3.5" /> Link Siblings
        </button>
        <div className="flex flex-col">
          <label className="font-bold text-slate-800 leading-tight mb-0.5">Father's Name</label>
          <input value={fatherFilter} onChange={(e) => setFatherFilter(e.target.value)} className="w-28 px-2 py-1 bg-white border border-slate-400 rounded text-xs" />
        </div>
        <span className="font-bold text-[11px] pb-1.5 text-slate-600">OR</span>
        <div className="flex flex-col">
          <label className="font-bold text-slate-800 leading-tight mb-0.5">Name or Mobile</label>
          <input value={nameOrMobileFilter} onChange={(e) => setNameOrMobileFilter(e.target.value)} className="w-32 px-2 py-1 bg-white border border-slate-400 rounded text-xs" />
        </div>
        <span className="font-bold text-[11px] pb-1.5 text-slate-600">OR</span>
        <div className="flex flex-col">
          <label className="font-bold text-slate-800 leading-tight mb-0.5">Adm No.</label>
          <input value={admFilter} onChange={(e) => setAdmFilter(e.target.value)} placeholder="0" className="w-16 px-2 py-1 bg-white border border-slate-400 rounded text-right font-mono text-xs" />
        </div>
        <span className="font-bold text-[11px] pb-1.5 text-slate-600">OR</span>
        <div className="flex flex-col">
          <label className="font-bold text-slate-800 leading-tight mb-0.5">Class</label>
          <select value={classFilter} onChange={(e) => setClassFilter(e.target.value)} className="w-28 px-2 py-1 bg-white border border-slate-400 rounded text-xs">
            <option value="All">All</option>
            {uniqueClasses.map((c) => <option key={c} value={c}>{c}</option>)}
          </select>
        </div>
        <div className="flex flex-col">
          <label className="font-bold text-slate-800 leading-tight mb-0.5">Sec</label>
          <select value={sectionFilter} onChange={(e) => setSectionFilter(e.target.value)} className="w-16 px-1.5 py-1 bg-white border border-slate-400 rounded text-xs">
            <option value="All">All</option>
            <option value="A">A</option>
            <option value="B">B</option>
            <option value="C">C</option>
          </select>
        </div>
        <div className="flex flex-col">
          <label className="font-bold text-slate-800 leading-tight mb-0.5">Year</label>
          <select value={session} onChange={(e) => setSession(e.target.value)} className="w-24 px-1.5 py-1 bg-white border border-slate-400 rounded font-semibold text-xs">
            <option value="2026-2027">2026-2027</option>
            <option value="2025-2026">2025-2026</option>
            <option value="2027-2028">2027-2028</option>
          </select>
        </div>
        <div className="flex flex-col">
          <label className="font-bold text-slate-800 leading-tight mb-0.5">Challan No.</label>
          <input value={challanFilter} onChange={(e) => setChallanFilter(e.target.value)} className="w-20 px-2 py-1 bg-white border border-slate-400 rounded font-mono text-right text-xs" />
        </div>
        <div className="flex flex-col">
          <label className="font-bold text-slate-800 leading-tight mb-0.5">Fee Status</label>
          <select value={feeStatusFilter} onChange={(e) => setFeeStatusFilter(e.target.value)} className="w-24 px-1.5 py-1 bg-white border border-slate-400 rounded text-xs">
            <option value="All">All</option>
            {FEE_STATUS_OPTIONS.map((s) => <option key={s} value={s}>{s}</option>)}
          </select>
        </div>
        <div className="flex items-end gap-1.5">
          <button
            type="button"
            onClick={() => setShowBulkPrintDialog(true)}
            className="px-3.5 py-1 h-[28px] bg-indigo-600 hover:bg-indigo-700 text-white border border-indigo-700 rounded text-xs font-extrabold flex items-center gap-1.5 shadow-xs"
            title="Open Bulk Print dialog for selected class, multiple classes, whole school, or multiple months"
          >
            <Printer className="w-3.5 h-3.5" />
            Bulk Print
          </button>
          <button
            type="button"
            onClick={() => {
              setFindSetInitAdm(selectedRow?.admission_no);
              setShowFindSetModal(true);
            }}
            className="px-2.5 py-1 h-[28px] bg-amber-100 hover:bg-amber-200 text-amber-950 border border-amber-400 rounded text-xs font-bold flex items-center gap-1 shadow-xs"
            title="View Set breakdown for selected student or Find/Reprint any saved set"
          >
            <Layers className="w-3.5 h-3.5" />
            {selectedRow ? 'View Set' : 'Find Set / Reprint'}
          </button>
          {selectedRow && (
            <button
              type="button"
              onClick={() => {
                setFindSetInitAdm(undefined);
                setShowFindSetModal(true);
              }}
              className="px-2.5 py-1 h-[28px] bg-white hover:bg-slate-100 text-slate-800 border border-slate-400 rounded text-xs font-bold shadow-xs"
              title="Search and reprint any saved voucher set, class, or batch"
            >
              Find Set / Reprint
            </button>
          )}
        </div>
      </div>

      {/* Sibling / Family Summary Bar when Siblings mode is active or family has 2+ members */}
      {selectedRow && (siblingsOnly || selectedSiblings.length > 1) && (
        <div className="bg-indigo-50 border border-indigo-300 rounded-lg px-3 py-1.5 flex flex-wrap items-center justify-between gap-2 text-xs shrink-0">
          <div className="flex flex-wrap items-center gap-3">
            <span className="inline-flex items-center gap-1.5 font-extrabold text-indigo-900">
              <Users className="w-4 h-4 text-indigo-600" />
              Family: {selectedRow.family_no || selectedRow.admission_no}
            </span>
            <span className="text-slate-700">
              Father: <strong>{selectedRow.father_name || '—'}</strong>
            </span>
            <span className="px-2 py-0.5 rounded-full bg-indigo-100 text-indigo-800 font-bold">
              {familyTotals.count} {familyTotals.count === 1 ? 'Student' : 'Siblings'}
            </span>
            <span className="text-slate-700">
              Combined Before Due: <strong className="font-mono text-blue-800">Rs. {familyTotals.before.toLocaleString()}</strong>
            </span>
            <span className="text-slate-700">
              After Due: <strong className="font-mono text-emerald-800">Rs. {familyTotals.after.toLocaleString()}</strong>
            </span>
          </div>
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={openSiblingsModal}
              className="px-2.5 py-1 bg-white hover:bg-indigo-100 border border-indigo-300 rounded font-bold text-indigo-800 flex items-center gap-1"
            >
              <Link2 className="w-3.5 h-3.5" /> Manage Family
            </button>
            <button
              type="button"
              onClick={() => {
                setSiblingsOnly(true);
                openPrint('family_detail');
              }}
              className="px-2.5 py-1 bg-indigo-600 hover:bg-indigo-700 text-white rounded font-bold flex items-center gap-1"
            >
              <Printer className="w-3.5 h-3.5" /> Print Family Bill
            </button>
          </div>
        </div>
      )}

      {/* Main Editable Spreadsheet Grid (only THIS area scrolls!) */}
      <div className="flex-1 min-h-0 bg-white border-2 border-slate-500 overflow-auto">
        <table className="w-full min-h-full text-[13px] text-left border-collapse whitespace-nowrap">
          <thead className="bg-[#f0f0f0] text-slate-900 font-bold sticky top-0 z-10 border-b border-slate-400 text-xs">
            <tr>
              <th className="border-r border-slate-300 px-1 py-1.5 w-6 text-center"></th>
              <SortableHeader label="Adm No." sortKey="admission_no" sortSpecs={sortSpecs} onSort={handleTableSort} align="center" className="border-r border-slate-300 px-2 py-1.5" />
              <SortableHeader label="Student's Name" sortKey="name" sortSpecs={sortSpecs} onSort={handleTableSort} className="border-r border-slate-300 px-2 py-1.5" />
              <SortableHeader label="Class" sortKey="class_name" sortSpecs={sortSpecs} onSort={handleTableSort} className="border-r border-slate-300 px-2 py-1.5" />
              <SortableHeader label="Tuition Fee" sortKey="tuition_fee" sortSpecs={sortSpecs} onSort={handleTableSort} align="right" className="border-r border-slate-300 px-2 py-1.5" />
              <SortableHeader label="Discount" sortKey="discount" sortSpecs={sortSpecs} onSort={handleTableSort} align="right" className="border-r border-slate-300 px-2 py-1.5" />
              <SortableHeader label="Other" sortKey="other_charges" sortSpecs={sortSpecs} onSort={handleTableSort} align="right" className="border-r border-slate-300 px-2 py-1.5" />
              <SortableHeader label="Adm Fee" sortKey="admission_fee" sortSpecs={sortSpecs} onSort={handleTableSort} align="right" className="border-r border-slate-300 px-2 py-1.5" />
              <SortableHeader label="Exam" sortKey="annual_exam_charges" sortSpecs={sortSpecs} onSort={handleTableSort} align="right" className="border-r border-slate-300 px-2 py-1.5" />
              <SortableHeader label="Science" sortKey="annual_science_charges" sortSpecs={sortSpecs} onSort={handleTableSort} align="right" className="border-r border-slate-300 px-2 py-1.5" />
              <SortableHeader label="Arrears" sortKey="arrears" sortSpecs={sortSpecs} onSort={handleTableSort} align="right" className="border-r border-slate-300 px-2 py-1.5" />
              <SortableHeader label="Late Fine" sortKey="late_fee_fine" sortSpecs={sortSpecs} onSort={handleTableSort} align="right" className="border-r border-slate-300 px-2 py-1.5" />
              <SortableHeader label="Before Due" sortKey="payable_before" sortSpecs={sortSpecs} onSort={handleTableSort} align="right" className="border-r border-slate-300 px-2 py-1.5 bg-blue-50" />
              <SortableHeader label="After Due" sortKey="payable_after" sortSpecs={sortSpecs} onSort={handleTableSort} align="right" className="border-r border-slate-300 px-2 py-1.5 bg-emerald-50" />
              <SortableHeader label="Issued Date" sortKey="issued_date" sortSpecs={sortSpecs} onSort={handleTableSort} align="center" className="border-r border-slate-300 px-2 py-1.5" />
              <SortableHeader label="Due Date" sortKey="due_date" sortSpecs={sortSpecs} onSort={handleTableSort} align="center" className="border-r border-slate-300 px-2 py-1.5" />
              <SortableHeader label="Bill No." sortKey="bill_no" sortSpecs={sortSpecs} onSort={handleTableSort} align="right" className="border-r border-slate-300 px-2 py-1.5" />
              <SortableHeader label="Fee Status" sortKey="fee_status" sortSpecs={sortSpecs} onSort={handleTableSort} className="border-r border-slate-300 px-2 py-1.5" />
              <th className="border-r border-slate-300 px-2 py-1.5">Student's Name</th>
              <SortableHeader label="Family No." sortKey="family_no" sortSpecs={sortSpecs} onSort={handleTableSort} className="border-r border-slate-300 px-2 py-1.5" />
              <th className="border-r border-slate-300 px-2 py-1.5">Head Student's Name</th>
              <th className="border-r border-slate-300 px-2 py-1.5">Head's<br />Student Class</th>
              <th className="border-r border-slate-300 px-2 py-1.5 text-center">Print Bill</th>
              <th className="border-r border-slate-300 px-2 py-1.5">Mobile No.</th>
              <th className="border-r border-slate-300 px-2 py-1.5">Fee Months</th>
              <SortableHeader label="Father's Name" sortKey="father_name" sortSpecs={sortSpecs} onSort={handleTableSort} className="border-r border-slate-300 px-2 py-1.5" />
              <th className="border-r border-slate-300 px-2 py-1.5">Amount in Words</th>
              <th className="border-r border-slate-300 px-2 py-1.5 text-right">Fee for one<br />Month</th>
              <th className="border-r border-slate-300 px-2 py-1.5 text-center">Session</th>
              <th className="border-r border-slate-300 px-2 py-1.5">Bank Account No.</th>
              <th className="border-r border-slate-300 px-2 py-1.5 text-right">Sr .No.</th>
              <th className="border-r border-slate-300 px-2 py-1.5 text-right">Add. 15%<br />VAT</th>
              <th className="border-r border-slate-300 px-2 py-1.5 text-right">Total<br />Payable</th>
              <th className="px-2 py-1.5">Kuickpay ID</th>
            </tr>
          </thead>
          <tbody>
            {filtered.map((r, idx) => {
              const isSel = selectedAdm === r.admission_no;
              const famKey = hasExplicitFamily(r) ? String(r.family_no).trim() : String(r.admission_no);
              const headStudent = familyHeadMap.get(famKey) || r;
              const cellCls = (col: string, extra = '') =>
                `border-r border-slate-200 px-2 py-1 ${
                  isSel && activeCellCol === col
                    ? 'bg-white text-slate-900 outline outline-2 -outline-offset-2 outline-[#ff8000] font-semibold'
                    : isSel
                    ? 'bg-[#0000e6] text-white'
                    : ''
                } ${extra}`;
              return (
                <tr
                  key={r.admission_no}
                  onClick={() => setSelectedAdm(r.admission_no)}
                  onDoubleClick={() => openEditBillModal(r)}
                  onContextMenu={(e) => {
                    e.preventDefault();
                    setSelectedAdm(r.admission_no);
                    const maxX = Math.max(8, window.innerWidth - 235);
                    const maxY = Math.max(8, window.innerHeight - 200);
                    setContextMenu({
                      x: Math.min(e.clientX, maxX),
                      y: Math.min(e.clientY, maxY),
                      row: r,
                    });
                  }}
                  className={`border-b border-slate-200 cursor-pointer ${isSel ? 'bg-[#0000e6] text-white' : 'hover:bg-slate-50'}`}
                >
                  <td className="border-r border-slate-300 bg-[#f0f0f0] text-center text-[9px] text-slate-700 font-bold">
                    {isSel ? '▶' : ''}
                  </td>
                  <td onClick={() => setActiveCellCol('admission_no')} className={cellCls('admission_no', 'text-right font-mono font-bold')}>{r.admission_no}</td>
                  <td
                    onClick={() => setActiveCellCol('name')}
                    onMouseEnter={(e) => {
                      const x = Math.min(e.clientX + 14, Math.max(8, window.innerWidth - 290));
                      const y = Math.min(e.clientY + 14, Math.max(8, window.innerHeight - 210));
                      if (hoverTimerRef.current) window.clearTimeout(hoverTimerRef.current);
                      hoverTimerRef.current = window.setTimeout(() => {
                        hoverTipSetterRef.current?.({ x, y, row: r });
                      }, 90);
                    }}
                    onMouseLeave={() => {
                      if (hoverTimerRef.current) {
                        window.clearTimeout(hoverTimerRef.current);
                        hoverTimerRef.current = null;
                      }
                      hoverTipSetterRef.current?.(null);
                    }}
                    className={cellCls('name', 'font-semibold')}
                  >
                    {r.name}
                  </td>
                  <td onClick={() => setActiveCellCol('class_name')} className={cellCls('class_name')}>{r.class_name}</td>
                  <td onClick={() => setActiveCellCol('tuition_fee')} className={cellCls('tuition_fee', 'text-right px-1.5 py-0.5')}>{numInput(r, 'tuition_fee', r.tuition_fee)}</td>
                  <td onClick={() => setActiveCellCol('discount')} className={cellCls('discount', 'text-right px-1.5 py-0.5')}>{numInput(r, 'discount', r.discount, isSel && activeCellCol !== 'discount' ? 'text-amber-200' : 'text-red-700')}</td>
                  <td onClick={() => setActiveCellCol('other_charges')} className={cellCls('other_charges', 'text-right px-1.5 py-0.5')}>{numInput(r, 'other_charges', r.other_charges)}</td>
                  <td onClick={() => setActiveCellCol('admission_fee')} className={cellCls('admission_fee', 'text-right px-1.5 py-0.5')}>{numInput(r, 'admission_fee', r.admission_fee)}</td>
                  <td onClick={() => setActiveCellCol('annual_exam_charges')} className={cellCls('annual_exam_charges', 'text-right px-1.5 py-0.5')}>{numInput(r, 'annual_exam_charges', r.annual_exam_charges)}</td>
                  <td onClick={() => setActiveCellCol('annual_science_charges')} className={cellCls('annual_science_charges', 'text-right px-1.5 py-0.5')}>{numInput(r, 'annual_science_charges', r.annual_science_charges)}</td>
                  <td onClick={() => setActiveCellCol('arrears')} className={cellCls('arrears', 'text-right px-1.5 py-0.5')}>{numInput(r, 'arrears', r.arrears)}</td>
                  <td
                    onClick={() => setActiveCellCol('late_fee_fine')}
                    title={filtered[0]?.admission_no === r.admission_no ? 'Top student: editing Late Fee Fine here applies to all visible students' : undefined}
                    className={cellCls('late_fee_fine', 'text-right px-1.5 py-0.5')}
                  >
                    {numInput(r, 'late_fee_fine', r.late_fee_fine)}
                  </td>
                  <td onClick={() => setActiveCellCol('payable_before')} onDoubleClick={() => openEditBillModal(r)} title="Double-click to edit fee breakdown" className={cellCls('payable_before', `text-right font-mono font-bold ${isSel ? '' : 'text-blue-900 bg-blue-50/60'}`)}>{r.payable_before}</td>
                  <td onClick={() => setActiveCellCol('payable_after')} onDoubleClick={() => openEditBillModal(r)} title="Double-click to edit fee breakdown" className={cellCls('payable_after', `text-right font-mono font-bold ${isSel ? '' : 'text-emerald-900 bg-emerald-50/60'}`)}>{r.payable_after}</td>
                  <td onClick={() => setActiveCellCol('issued_date')} className={cellCls('issued_date', 'text-center px-1.5 py-0.5')}>
                    {isEditing ? (
                      <input onFocus={(e) => e.target.select()} value={r.issued_date} onChange={(e) => updateCell(r.admission_no, 'issued_date', e.target.value)} className="w-20 px-1 border rounded text-center font-mono text-[10px] text-slate-900 bg-white focus:outline-none" />
                    ) : r.issued_date}
                  </td>
                  <td onClick={() => setActiveCellCol('due_date')} className={cellCls('due_date', 'text-center px-1.5 py-0.5')}>
                    {isEditing ? (
                      <input onFocus={(e) => e.target.select()} value={r.due_date} onChange={(e) => updateCell(r.admission_no, 'due_date', e.target.value)} className="w-20 px-1 border rounded text-center font-mono text-[10px] text-slate-900 bg-white focus:outline-none" />
                    ) : r.due_date}
                  </td>
                  <td onClick={() => setActiveCellCol('bill_no')} className={cellCls('bill_no', 'text-right font-mono px-1.5 py-0.5')}>
                    {isEditing ? (
                      <input onFocus={(e) => e.target.select()} value={r.bill_no} onChange={(e) => updateCell(r.admission_no, 'bill_no', e.target.value)} className="w-16 px-1 border rounded text-right font-mono text-[10px] text-slate-900 bg-white focus:outline-none" />
                    ) : r.bill_no}
                  </td>
                  <td onClick={() => setActiveCellCol('fee_status')} className={cellCls('fee_status', 'px-1.5 py-0.5')}>
                    {isEditing ? (
                      <select value={r.fee_status} onChange={(e) => updateCell(r.admission_no, 'fee_status', e.target.value)} className="border rounded text-[10px] bg-white text-slate-900 focus:outline-none">
                        {FEE_STATUS_OPTIONS.map((opt) => <option key={opt} value={opt}>{opt}</option>)}
                      </select>
                    ) : r.fee_status}
                  </td>
                  <td onClick={() => setActiveCellCol('name_ref')} className={cellCls('name_ref')}>{r.name}</td>
                  <td onClick={() => setActiveCellCol('family_no')} className={cellCls('family_no', 'font-mono text-xs px-1.5 py-0.5')}>
                    {isEditing ? (
                      <input onFocus={(e) => e.target.select()} value={r.family_no} onChange={(e) => updateCell(r.admission_no, 'family_no', e.target.value)} className="w-20 px-1 border rounded font-mono text-[10px] text-slate-900 bg-white focus:outline-none" />
                    ) : (
                      <span className={isSel ? 'text-white font-bold' : hasExplicitFamily(r) ? 'text-indigo-700 font-bold' : 'text-slate-400'}>{r.family_no}</span>
                    )}
                  </td>
                  <td onClick={() => setActiveCellCol('head_name')} className={cellCls('head_name')}>{headStudent.name}</td>
                  <td onClick={() => setActiveCellCol('head_class')} className={cellCls('head_class')}>{headStudent.class_name}</td>
                  <td onClick={() => setActiveCellCol('print_bill')} className={cellCls('print_bill', 'text-center')}>
                    {r.bill_id && Number(r.balance) <= 0 ? (
                      <span className={isSel ? 'text-emerald-200 font-bold' : 'text-emerald-700 font-bold'}>No (Paid)</span>
                    ) : 'Yes'}
                  </td>
                  <td onClick={() => setActiveCellCol('mobile')} className={cellCls('mobile', 'font-mono')}>{r.mobile}</td>
                  <td onClick={() => setActiveCellCol('fee_months')} className={cellCls('fee_months')}>{r.month_name || month}</td>
                  <td onClick={() => setActiveCellCol('father_name')} className={cellCls('father_name', isSel ? '' : 'text-slate-600')}>{r.father_name}</td>
                  <td onClick={() => setActiveCellCol('amount_words')} className={cellCls('amount_words')}>{amountToWords(r.payable_before)}</td>
                  <td onClick={() => setActiveCellCol('one_month_fee')} className={cellCls('one_month_fee', 'text-right font-mono')}>{r.tuition_fee}</td>
                  <td onClick={() => setActiveCellCol('session')} className={cellCls('session', 'text-center font-mono')}>{r.session || session}</td>
                  <td onClick={() => setActiveCellCol('bank_ac')} className={cellCls('bank_ac')}>{bankAccountNo}</td>
                  <td onClick={() => setActiveCellCol('sr_no')} className={cellCls('sr_no', 'text-right font-mono')}>
                    {r.bill_id ? r.bill_id : <span className={isSel ? 'text-amber-200' : 'text-slate-400'} title="Synthesized preview (not generated yet)">~{idx + 1}</span>}
                  </td>
                  <td onClick={() => setActiveCellCol('vat')} className={cellCls('vat', 'text-right font-mono')}>0</td>
                  <td onClick={() => setActiveCellCol('total_payable')} className={cellCls('total_payable', 'text-right font-mono font-bold')}>{Number(r.payable_before || 0).toFixed(2)}</td>
                  <td onClick={() => setActiveCellCol('kuickpay')} className={cellCls('kuickpay', 'font-mono')}>{r.bill_no ? `KP-${r.bill_no}` : ''}</td>
                </tr>
              );
            })}
            {filtered.length === 0 && (
              <tr className="h-full">
                <td colSpan={34} className="py-12 text-center text-slate-500 text-xs align-middle">
                  {nicFilter.trim()
                    ? `No students have Father's NIC / B-Form matching "${nicFilter}". Make sure Father's NIC is saved in Student's Record, or clear this filter.`
                    : 'No fee bills match your current filters.'}
                </td>
              </tr>
            )}
            {filtered.length > 0 && (
              <tr className="h-full pointer-events-none" aria-hidden="true">
                <td colSpan={34} className="p-0 border-0" />
              </tr>
            )}
          </tbody>
          <tfoot className="sticky bottom-0 z-10 bg-slate-200 border-t-2 border-slate-500 text-[11px] font-extrabold text-slate-900 shadow-[0_-1px_0_rgba(100,116,139,0.5)]">
            <tr>
              <td colSpan={4} className="border-r border-slate-400 px-2 py-1.5 text-right uppercase tracking-wide">
                Net Total
              </td>
              <td className="border-r border-slate-400 px-1.5 py-1.5 text-right font-mono bg-white">{netTotals.tuition.toLocaleString()}</td>
              <td className="border-r border-slate-400 px-1.5 py-1.5 text-right font-mono bg-white text-red-700">{Math.abs(netTotals.discount).toLocaleString()}</td>
              <td className="border-r border-slate-400 px-1.5 py-1.5 text-right font-mono bg-white">{netTotals.other.toLocaleString()}</td>
              <td className="border-r border-slate-400 px-1.5 py-1.5 text-right font-mono bg-white">{netTotals.adm.toLocaleString()}</td>
              <td className="border-r border-slate-400 px-1.5 py-1.5 text-right font-mono bg-white">{netTotals.exam.toLocaleString()}</td>
              <td className="border-r border-slate-400 px-1.5 py-1.5 text-right font-mono bg-white">{netTotals.sci.toLocaleString()}</td>
              <td className="border-r border-slate-400 px-1.5 py-1.5 text-right font-mono bg-white">{netTotals.arrears.toLocaleString()}</td>
              <td className="border-r border-slate-400 px-1.5 py-1.5 text-right font-mono bg-white">{netTotals.fine.toLocaleString()}</td>
              <td className="border-r border-slate-400 px-1.5 py-1.5 text-right font-mono bg-blue-50 text-blue-900">{netTotals.before.toLocaleString()}</td>
              <td className="border-r border-slate-400 px-1.5 py-1.5 text-right font-mono bg-emerald-50 text-emerald-900">{netTotals.after.toLocaleString()}</td>
              <td colSpan={20} className="px-2 py-1.5 text-left text-[10px] font-semibold text-slate-600">
                {filtered.length} Student{filtered.length === 1 ? '' : 's'}
              </td>
            </tr>
          </tfoot>
        </table>
      </div>

      {/* Expiry Date Row */}
      <div className="flex flex-wrap items-center justify-end gap-1.5 px-1 text-xs font-bold shrink-0">
        <span className="font-extrabold">Expiry Date</span>
        <input
          type="date"
          value={billSettings.expiry_date}
          onChange={(e) => updateSettings({ expiry_date: e.target.value })}
          className="bg-white border border-slate-400 rounded px-2 py-1 font-mono text-xs"
        />
      </div>

      {/* Middle + Bottom Button Dock (individual quick-print, reports & month controls) */}
      <div className="bg-[#e8eeaa] border border-[#a9b35e] rounded-lg p-2 shrink-0">
        <div className="flex flex-wrap items-center gap-1.5 text-xs font-semibold">
          <button
            type="button"
            disabled={!selectedRow}
            onClick={() => openPrint('single')}
            title={selectedRow ? `Single Copy — Student copy (${selectedRow.name})` : 'Select a student in the fee table first'}
            aria-label="Single Copy — Student copy"
            className="px-2.5 py-1.5 bg-white hover:bg-blue-50 disabled:opacity-50 disabled:cursor-not-allowed disabled:hover:bg-white border border-slate-400 rounded shadow-xs"
          >
            Single Copy
          </button>
          <button
            type="button"
            disabled={!selectedRow}
            onClick={() => openPrint('two')}
            title={selectedRow ? `Two Copies — School and Student (${selectedRow.name})` : 'Select a student in the fee table first'}
            aria-label="Two Copies — School and Student"
            className="px-2.5 py-1.5 bg-white hover:bg-blue-50 disabled:opacity-50 disabled:cursor-not-allowed disabled:hover:bg-white border border-slate-400 rounded shadow-xs"
          >
            Two Copies
          </button>
          <button
            type="button"
            disabled={!selectedRow}
            onClick={() => openPrint('bank3')}
            title={selectedRow ? `Bank 3 Copies — School, Bank and Student (${selectedRow.name})` : 'Select a student in the fee table first'}
            aria-label="Bank 3 Copies — School, Bank and Student"
            className="px-2.5 py-1.5 bg-white hover:bg-blue-50 disabled:opacity-50 disabled:cursor-not-allowed disabled:hover:bg-white border border-slate-400 rounded shadow-xs"
          >
            Bank 3 Copies
          </button>
          <button
            type="button"
            disabled={!selectedRow}
            onClick={() => openPrint('bank4')}
            title={selectedRow ? `Bank 4 Copies — School, Bank, Student and Office (${selectedRow.name})` : 'Select a student in the fee table first'}
            aria-label="Bank 4 Copies — School, Bank, Student and Office"
            className="px-2.5 py-1.5 bg-white hover:bg-blue-50 disabled:opacity-50 disabled:cursor-not-allowed disabled:hover:bg-white border border-slate-400 rounded shadow-xs"
          >
            Bank 4 Copies
          </button>
          <button
            type="button"
            disabled={!selectedRow}
            onClick={() => openPrint('a4_single')}
            title={selectedRow ? `Bill on A4 (${selectedRow.name})` : 'Select a student in the fee table first'}
            aria-label="Bill on A4"
            className="px-2.5 py-1.5 bg-white hover:bg-blue-50 disabled:opacity-50 disabled:cursor-not-allowed disabled:hover:bg-white border border-slate-400 rounded shadow-xs"
          >
            Bill on A4
          </button>
          <button
            type="button"
            disabled={!selectedRow}
            onClick={() => openPrint('empty_bill')}
            title={selectedRow ? 'Empty Bill — Blank 3-copy voucher template' : 'Select a student in the fee table first'}
            aria-label="Empty Bill"
            className="px-2.5 py-1.5 bg-white hover:bg-blue-50 disabled:opacity-50 disabled:cursor-not-allowed disabled:hover:bg-white border border-slate-400 rounded shadow-xs"
          >
            Empty Bill
          </button>
          <button onClick={() => openPrint('master_all')} className="px-2.5 py-1.5 bg-white hover:bg-blue-50 border border-slate-400 rounded shadow-xs">Master Fee Bill</button>
          <button onClick={() => openPrint('master_left')} className="px-2.5 py-1.5 bg-white hover:bg-blue-50 border border-slate-400 rounded shadow-xs">Master w/ Left</button>
          <button onClick={() => openPrint('master_family')} className="px-2.5 py-1.5 bg-white hover:bg-blue-50 border border-slate-400 rounded shadow-xs">Master Family</button>
          <button onClick={() => openPrint('family_detail')} className="px-2.5 py-1.5 bg-white hover:bg-blue-50 border border-slate-400 rounded shadow-xs">Family Wise</button>
          <button onClick={() => openPrint('family_portrait')} className="px-2.5 py-1.5 bg-white hover:bg-blue-50 border border-slate-400 rounded shadow-xs">Family Portrait</button>
          <button onClick={() => openPrint('class_detail')} className="px-2.5 py-1.5 bg-white hover:bg-blue-50 border border-slate-400 rounded shadow-xs">Class Wise</button>
          <button onClick={() => openPrint('status_wise')} className="px-2.5 py-1.5 bg-white hover:bg-blue-50 border border-slate-400 rounded shadow-xs">Status Wise</button>
          <button onClick={() => openPrint('list_of_status')} className="px-2.5 py-1.5 bg-white hover:bg-blue-50 border border-slate-400 rounded font-bold shadow-xs">List of:</button>
          <select value={printListStatus} onChange={(e) => setPrintListStatus(e.target.value)} className="px-2 py-1.5 bg-white border border-slate-400 rounded text-xs font-semibold">
            <option value="All">All</option>
            {FEE_STATUS_OPTIONS.map((opt) => <option key={opt} value={opt}>{opt}</option>)}
          </select>
          <button
            onClick={() => {
              setTmpNote(billSettings.bottom_note || DEFAULT_BOTTOM_TERMS_EN);
              setTmpNoteUrdu(/[\u0600-\u06FF]/.test(billSettings.bottom_note || ''));
              setTmpRightHeading(billSettings.right_note_heading || DEFAULT_RIGHT_HEADING);
              setTmpRightOnline(billSettings.right_note_online || DEFAULT_RIGHT_ONLINE);
              setTmpRightBranch(billSettings.right_note_branch || DEFAULT_RIGHT_BRANCH);
              setTmpRightBank(billSettings.right_note_bank || DEFAULT_RIGHT_BANK);
              setTmpRightCampus(billSettings.right_note_campus || DEFAULT_RIGHT_CAMPUS);
              setActiveModal('note');
            }}
            className="px-2.5 py-1.5 bg-white hover:bg-blue-50 border border-slate-400 rounded shadow-xs"
          >
            Bottom Note
          </button>
          <button onClick={() => { setTmpHeading(billSettings.bill_heading || 'Fee Bill'); setTmpSecondaryBank(billSettings.secondary_bank_text || ''); setActiveModal('heading'); }} className="px-2.5 py-1.5 bg-white hover:bg-blue-50 border border-slate-400 rounded shadow-xs">Bill Heading</button>
          <button onClick={() => { setIsRedoMonth(false); setNewMonthName(''); setNewMonthMode('single'); setBulkConfirmShorter(false); setActiveModal('new_month'); }} className="px-2.5 py-1.5 bg-white hover:bg-emerald-50 border border-slate-400 rounded shadow-xs">New Month/Term...</button>
          <button
            type="button"
            onClick={() => { setManageBillsTab('undo'); setManageBillsOpen(true); }}
            className="px-2.5 py-1.5 bg-indigo-50 hover:bg-indigo-100 text-indigo-900 border border-indigo-400 rounded shadow-xs"
            title="Manage Fee Bills: Undo Generation, Rebuild Fee Bills, Recalculate Arrears, Generate Missing Bills, Generation History & Restore"
          >
            Manage Fee Bills...
          </button>
          <button
            onClick={openRedoMonthModal}
            className="px-2.5 py-1.5 bg-amber-50 hover:bg-amber-100 text-amber-900 border border-amber-500 rounded shadow-xs"
            title="Redo / Recreate Month (Ctrl+Shift+Y) — deletes unpaid bills for this month and regenerates them fresh"
          >
            Redo Month (Ctrl+Shift+Y)
          </button>
        </div>
      </div>

      {/* Bottom Action Bar (compact single-row layout with Back aligned right) */}
      <div className="bg-[#cfd96b] border border-[#9ea846] rounded-lg px-1.5 py-1 shrink-0">
        <div className="flex flex-wrap items-center gap-1 text-[11px] font-bold">
          <button onClick={() => exportCsv('fee_bill')} className="px-2 py-1 bg-white hover:bg-emerald-50 border border-slate-400 rounded flex items-center gap-1 whitespace-nowrap">
            <Download className="w-3 h-3 text-emerald-700" /> Excel
          </button>
          <button onClick={() => exportPortalJson('voucher')} className="px-2 py-1 bg-white hover:bg-sky-50 border border-slate-400 rounded flex items-center gap-1 whitespace-nowrap">
            <Upload className="w-3 h-3 text-sky-600" /> Upload Voucher
          </button>
          <button onClick={() => exportPortalJson('detail')} className="px-2 py-1 bg-white hover:bg-sky-50 border border-slate-400 rounded flex items-center gap-1 whitespace-nowrap">
            <Globe className="w-3 h-3 text-sky-600" /> Upload Detail
          </button>
          <button onClick={() => portalFileRef.current?.click()} className="px-2 py-1 bg-white hover:bg-emerald-50 border border-slate-400 rounded flex items-center gap-1 whitespace-nowrap">
            <Download className="w-3 h-3 text-emerald-600" /> Portal
          </button>
          <button onClick={() => { setSmsText(selectedRow ? formatFeeMessage(selectedRow) : ''); setActiveModal('sms'); }} className="px-2 py-1 bg-white hover:bg-amber-50 border border-slate-400 rounded flex items-center gap-1 whitespace-nowrap">
            <MessageSquare className="w-3 h-3 text-red-600" /> SMS
          </button>
          <button onClick={() => openWhatsApp(selectedRow)} className="px-2 py-1 bg-white hover:bg-green-50 border border-slate-400 rounded flex items-center gap-1 whitespace-nowrap">
            <MessageCircle className="w-3 h-3 text-green-600" /> WA Voucher
          </button>
          <button
            type="button"
            onClick={() => setWaManagerOpen(true)}
            className="px-2 py-1 bg-emerald-50 hover:bg-emerald-100 text-emerald-900 border border-emerald-400 rounded flex items-center gap-1 whitespace-nowrap"
            title="Bulk WhatsApp Sending, Persistent Queue & History"
          >
            <MessageCircle className="w-3 h-3 text-emerald-700" /> WA Bulk/Queue
          </button>
          <button onClick={() => { setSmsText(selectedRow ? formatFeeMessage(selectedRow) : ''); setActiveModal('whatsapp'); }} className="px-2 py-1 bg-white hover:bg-green-50 border border-slate-400 rounded flex items-center gap-1 whitespace-nowrap">
            <MessageCircle className="w-3 h-3 text-green-600" /> WA SMS
          </button>
          <button onClick={() => setActiveModal('calc')} className="px-2 py-1 bg-white hover:bg-amber-50 border border-slate-400 rounded flex items-center gap-1 whitespace-nowrap">
            <Calculator className="w-3 h-3 text-amber-700" /> Calc...
          </button>
          <button onClick={handleSaveAll} className="px-2 py-1 bg-white hover:bg-emerald-50 border border-slate-400 rounded flex items-center gap-1 whitespace-nowrap">
            <Save className="w-3 h-3 text-emerald-700" /> Save
          </button>
          <button onClick={() => setIsEditing((v) => !v)} className={`px-2 py-1 border border-slate-400 rounded flex items-center gap-1 whitespace-nowrap ${isEditing ? 'bg-amber-400' : 'bg-white hover:bg-blue-50'}`}>
            <Edit3 className="w-3 h-3 text-blue-700" /> Edit
          </button>
          <select value={levelFilter} onChange={(e) => setLevelFilter(e.target.value)} className="px-1.5 py-1 bg-white border border-slate-400 rounded text-[11px]" title="Level">
            <option value="All">Level</option>
            <option value="Montessori">Montessori</option>
            <option value="Primary">Primary</option>
            <option value="Elementary">Elementary</option>
            <option value="Secondary">Secondary</option>
          </select>
          <div className="flex items-center gap-1.5 px-1.5 py-1 bg-[#e8eeaa] border border-[#b4be6a] rounded text-[11px] shrink-0">
            {[1, 2, 3].map((n) => (
              <label key={n} className="flex items-center gap-0.5 cursor-pointer whitespace-nowrap">
                <input type="radio" name="uploadCopies" checked={billSettings.upload_copies === n} onChange={() => updateSettings({ upload_copies: n })} />
                {n} {n === 1 ? 'Copy' : 'Copies'}
              </label>
            ))}
          </div>
          <button onClick={onBack} className="ml-auto px-3 py-1 bg-white hover:bg-slate-100 border border-slate-400 rounded flex items-center gap-1 font-extrabold text-[11px] whitespace-nowrap">
            <ArrowLeft className="w-3.5 h-3.5 text-amber-600" /> Back
          </button>
        </div>
      </div>

      {/* MODALS */}
      {activeModal && (
        <div className="fixed inset-0 bg-slate-900/50 flex items-center justify-center z-50 p-4">
          <div className={`${activeModal === 'note' ? 'bg-[#f1f6bc] border-[#b5be70] max-w-4xl' : activeModal === 'edit_bill' ? 'bg-[#f1f6bc] border-[#b5be70] max-w-2xl' : activeModal === 'siblings' ? 'bg-white border-slate-200 max-w-2xl' : 'bg-white border-slate-200 max-w-md'} rounded-2xl shadow-xl border w-full p-5 space-y-4 text-xs`}>
            <div className="flex items-center justify-between border-b border-slate-300/80 pb-2">
              <h3 className="font-bold text-sm text-slate-900 flex-1 text-center">
                {activeModal === 'note' && 'Show note on fee bill'}
                {activeModal === 'heading' && 'Change Fee Bill Heading'}
                {activeModal === 'new_month' && (isRedoMonth ? `Redo / Recreate ${newMonthName || month}` : 'Make New Month / Term')}
                {activeModal === 'calc' && 'Fee Bill Calculation Tools'}
                {activeModal === 'sms' && 'Send SIM or App SMS'}
                {activeModal === 'whatsapp' && 'WhatsApp Text SMS'}
                {activeModal === 'siblings' && 'Sibling & Family Fee Grouping'}
                {activeModal === 'edit_bill' && 'Edit Fee Bill'}
                {activeModal === 'help' && 'Make Fee Bill — Help & Formulas'}
              </h3>
              <button onClick={() => setActiveModal(null)} className="text-slate-500 hover:text-slate-800"><X className="w-4 h-4" /></button>
            </div>

            {activeModal === 'note' && (
              <div className="space-y-4">
                <div className="grid grid-cols-1 md:grid-cols-3 gap-4 items-start">
                  {/* Left Column: Bottom of Fee Bill */}
                  <div className="space-y-2">
                    <label className="font-bold text-slate-900 block">Show note on bottom of fee bill</label>
                    <textarea
                      rows={11}
                      dir={tmpNoteUrdu ? 'rtl' : 'ltr'}
                      value={tmpNote}
                      onChange={(e) => setTmpNote(e.target.value)}
                      placeholder="Enter payment terms printed at bottom of every fee bill..."
                      className={`w-full p-2.5 bg-white border border-slate-400 rounded font-semibold text-xs leading-relaxed focus:outline-none focus:border-blue-600 ${tmpNoteUrdu ? 'text-right' : 'text-left'}`}
                    />
                    <div className="flex items-center justify-center gap-2 pt-1">
                      <button
                        type="button"
                        onClick={() => {
                          setTmpNoteUrdu(false);
                          if (!tmpNote.trim() || /[\u0600-\u06FF]/.test(tmpNote)) {
                            setTmpNote(DEFAULT_BOTTOM_TERMS_EN);
                          }
                        }}
                        className={`px-2.5 py-1.5 border rounded text-[11px] font-bold leading-tight text-center shadow-sm ${!tmpNoteUrdu ? 'bg-blue-50 border-blue-500 text-blue-900' : 'bg-white border-slate-400 text-slate-800 hover:bg-slate-50'}`}
                      >
                        Write<br />message<br />in English
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setTmpNoteUrdu(true);
                          if (!tmpNote.trim() || !/[\u0600-\u06FF]/.test(tmpNote)) {
                            setTmpNote(DEFAULT_BOTTOM_TERMS_UR);
                          }
                        }}
                        className={`px-2.5 py-1.5 border rounded text-[11px] font-bold leading-tight text-center shadow-sm ${tmpNoteUrdu ? 'bg-blue-50 border-blue-500 text-blue-900' : 'bg-white border-slate-400 text-slate-800 hover:bg-slate-50'}`}
                      >
                        Show<br />message<br />in Urdu
                      </button>
                    </div>
                  </div>

                  {/* Middle Column: Right Side Note + Online Payment */}
                  <div className="space-y-3">
                    <div>
                      <label className="font-bold text-slate-900 block mb-1">Show note on right side of fee bill</label>
                      <textarea
                        rows={3}
                        value={tmpRightHeading}
                        onChange={(e) => setTmpRightHeading(e.target.value)}
                        className="w-full p-2 bg-white border border-slate-400 rounded font-semibold text-xs focus:outline-none focus:border-blue-600"
                      />
                    </div>
                    <div>
                      <label className="font-bold text-slate-900 block mb-1">a. Online Payment</label>
                      <textarea
                        rows={4}
                        value={tmpRightOnline}
                        onChange={(e) => setTmpRightOnline(e.target.value)}
                        className="w-full p-2 bg-white border border-slate-400 rounded font-semibold text-xs focus:outline-none focus:border-blue-600"
                      />
                    </div>
                    <div>
                      <label className="font-bold text-slate-900 block mb-1">Method For Online Payment</label>
                      <textarea
                        rows={6}
                        value={tmpRightBranch}
                        onChange={(e) => setTmpRightBranch(e.target.value)}
                        className="w-full p-2 bg-white border border-slate-400 rounded font-semibold text-xs focus:outline-none focus:border-blue-600"
                      />
                    </div>
                  </div>

                  {/* Right Column: Bank Payment + On-Campus Facility */}
                  <div className="space-y-3">
                    <div>
                      <label className="font-bold text-slate-900 block mb-1">b. Bank Payment</label>
                      <textarea
                        rows={5}
                        value={tmpRightBank}
                        onChange={(e) => setTmpRightBank(e.target.value)}
                        className="w-full p-2 bg-white border border-slate-400 rounded font-semibold text-xs focus:outline-none focus:border-blue-600"
                      />
                    </div>
                    <div>
                      <label className="font-bold text-slate-900 block mb-1">c. On-Campus Facility</label>
                      <textarea
                        rows={8}
                        value={tmpRightCampus}
                        onChange={(e) => setTmpRightCampus(e.target.value)}
                        className="w-full p-2 bg-white border border-slate-400 rounded font-semibold text-xs focus:outline-none focus:border-blue-600"
                      />
                    </div>
                  </div>
                </div>

                <div className="flex justify-center pt-1">
                  <button
                    onClick={async () => {
                      await updateSettings({
                        bottom_note: tmpNote,
                        right_note_heading: tmpRightHeading,
                        right_note_online: tmpRightOnline,
                        right_note_branch: tmpRightBranch,
                        right_note_bank: tmpRightBank,
                        right_note_campus: tmpRightCampus,
                      });
                      setActiveModal(null);
                      showToast('Fee bill notes saved.');
                    }}
                    className="px-6 py-2 bg-white hover:bg-blue-50 text-slate-900 border border-slate-400 rounded shadow-sm font-bold flex items-center gap-1.5"
                  >
                    <Save className="w-3.5 h-3.5 text-blue-700" /> Save
                  </button>
                </div>
              </div>
            )}

            {activeModal === 'heading' && (
              <div className="space-y-3">
                <div>
                  <label className="font-semibold block mb-1">Fee Bill Heading</label>
                  <input value={tmpHeading} onChange={(e) => setTmpHeading(e.target.value)} className="w-full px-3 py-2 border rounded-xl" />
                </div>
                <div>
                  <label className="font-semibold block mb-1">Secondary Bank / Subtitle</label>
                  <input value={tmpSecondaryBank} onChange={(e) => setTmpSecondaryBank(e.target.value)} className="w-full px-3 py-2 border rounded-xl" />
                </div>
                <button
                  onClick={async () => {
                    await updateSettings({ bill_heading: tmpHeading, secondary_bank_text: tmpSecondaryBank });
                    setActiveModal(null);
                    showToast('Fee bill heading updated.');
                  }}
                  className="w-full py-2 bg-blue-600 text-white rounded-xl font-bold"
                >Save Heading</button>
              </div>
            )}

            {activeModal === 'new_month' && (
              <form onSubmit={handleMakeNewMonth} className="space-y-3">
                {isRedoMonth && (
                  <div className="p-2.5 rounded-xl bg-amber-50 border border-amber-300 text-amber-950 text-xs font-semibold">
                    Revert / Redo Mode: Clear all <strong>unpaid</strong> fee bills for <strong>{newMonthName || month}</strong> and return to the previous month (so auto-generate or <strong>New Month/Term...</strong> can create them later). Any bills with collected payments are preserved.
                  </div>
                )}
                {/* Mode Switcher: Single vs Bulk Advance (Next 2 or 3 Months) */}
                {!isRedoMonth && (
                <div className="grid grid-cols-2 gap-1.5 p-1 bg-slate-100 rounded-xl border border-slate-200 text-xs">
                  <button
                    type="button"
                    onClick={() => setNewMonthMode('single')}
                    className={`py-1.5 px-2 rounded-lg font-bold transition ${newMonthMode === 'single' ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600 hover:text-slate-900'}`}
                  >
                    Single Month / Term
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setNewMonthMode('bulk_advance');
                      setBulkConfirmShorter(false);
                      setSetPreviewData(null);
                    }}
                    className={`py-1.5 px-2 rounded-lg font-bold transition ${newMonthMode === 'bulk_advance' ? 'bg-emerald-600 text-white shadow-xs' : 'text-slate-600 hover:text-slate-900'}`}
                  >
                    Set Fee Bill (2–3 Mos / Range)
                  </button>
                </div>
                )}

                {newMonthMode === 'single' ? (
                  <>
                    <div className="grid grid-cols-2 gap-3">
                      <div>
                        <label className="font-semibold block mb-1">Previous Month</label>
                        <select
                          value={newMonthCopyFrom}
                          onChange={(e) => setNewMonthCopyFrom(e.target.value)}
                          className="w-full px-3 py-2 border rounded-xl bg-white"
                        >
                          {allMonths.map((m) => <option key={m} value={m}>{m}</option>)}
                        </select>
                      </div>
                      <div>
                        <label className="font-semibold block mb-1">New Month / Term *</label>
                        <select
                          value={allMonths.includes(newMonthName) ? newMonthName : '__custom__'}
                          onChange={(e) => {
                            const val = e.target.value;
                            if (val !== '__custom__') {
                              setNewMonthName(val);
                              const idx = allMonths.indexOf(val);
                              if (idx > 0) setNewMonthCopyFrom(allMonths[idx - 1]);
                            } else {
                              setNewMonthName('');
                            }
                          }}
                          className="w-full px-3 py-2 border rounded-xl bg-white"
                        >
                          {allMonths.map((m) => <option key={m} value={m}>{m}</option>)}
                          <option value="__custom__">+ Custom Term Name...</option>
                        </select>
                      </div>
                    </div>
                    {!allMonths.includes(newMonthName) && (
                      <div>
                        <label className="font-semibold block mb-1">Custom Month / Term Name *</label>
                        <input
                          required
                          value={newMonthName}
                          onChange={(e) => setNewMonthName(e.target.value)}
                          placeholder="e.g. Summer Term or April-2027"
                          className="w-full px-3 py-2 border rounded-xl"
                        />
                      </div>
                    )}
                  </>
                ) : (
                  <div className="space-y-2.5">
                    <div className="flex flex-wrap gap-1.5">
                      <button
                        type="button"
                        onClick={() => {
                          const idx = Math.max(0, DEFAULT_MONTHS.indexOf(month));
                          const s = DEFAULT_MONTHS[Math.min(idx + 1, DEFAULT_MONTHS.length - 2)];
                          const e = DEFAULT_MONTHS[Math.min(idx + 2, DEFAULT_MONTHS.length - 1)];
                          setSetStartMonth(s);
                          setSetEndMonth(e);
                          setBulkAdvanceCount(2);
                          setSetPreviewData(null);
                        }}
                        className="px-2.5 py-1 rounded-lg border border-slate-300 bg-white hover:bg-emerald-50 font-bold text-[11px]"
                      >
                        Next 2 Months
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setSetStartMonth('June');
                          setSetEndMonth('August');
                          setBulkAdvanceCount(3);
                          setSetPreviewData(null);
                        }}
                        className="px-2.5 py-1 rounded-lg border border-amber-300 bg-amber-50 hover:bg-amber-100 text-amber-950 font-bold text-[11px]"
                      >
                        Summer (Jun → Aug)
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setSetStartMonth('December');
                          setSetEndMonth('January');
                          setBulkAdvanceCount(2);
                          setSetPreviewData(null);
                        }}
                        className="px-2.5 py-1 rounded-lg border border-indigo-300 bg-indigo-50 hover:bg-indigo-100 text-indigo-950 font-bold text-[11px]"
                      >
                        Cross-Year (Dec → Jan)
                      </button>
                    </div>
                    <div className="grid grid-cols-2 gap-3">
                      <div>
                        <label className="font-semibold block mb-1">Start Month</label>
                        <select
                          value={setStartMonth}
                          onChange={(e) => {
                            const nextStart = e.target.value;
                            setSetStartMonth(nextStart);
                            const si = DEFAULT_MONTHS.indexOf(nextStart);
                            const ei = DEFAULT_MONTHS.indexOf(setEndMonth);
                            if (ei <= si) setSetEndMonth(DEFAULT_MONTHS[Math.min(si + 1, DEFAULT_MONTHS.length - 1)]);
                            setSetPreviewData(null);
                          }}
                          className="w-full px-3 py-2 border rounded-xl bg-white"
                        >
                          {DEFAULT_MONTHS.slice(0, -1).map((m) => <option key={m} value={m}>{m}</option>)}
                        </select>
                      </div>
                      <div>
                        <label className="font-semibold block mb-1">Final Month (Auto-Opens After Generation)</label>
                        <select
                          value={setEndMonth}
                          onChange={(e) => {
                            setSetEndMonth(e.target.value);
                            setSetPreviewData(null);
                          }}
                          className="w-full px-3 py-2 border rounded-xl bg-white"
                        >
                          {DEFAULT_MONTHS.filter((_, i) => i > DEFAULT_MONTHS.indexOf(setStartMonth)).map((m) => (
                            <option key={m} value={m}>{m}</option>
                          ))}
                        </select>
                      </div>
                    </div>

                    <div className="flex items-center justify-between gap-2 p-2.5 rounded-xl bg-emerald-50 border border-emerald-200 text-xs text-emerald-950">
                      <div>
                        <strong>Consecutive Range:</strong>{' '}
                        {DEFAULT_MONTHS.slice(DEFAULT_MONTHS.indexOf(setStartMonth), DEFAULT_MONTHS.indexOf(setEndMonth) + 1).join(' → ')} ({session})
                      </div>
                      <button
                        type="button"
                        disabled={setPreviewLoading}
                        onClick={async () => {
                          setSetPreviewLoading(true);
                          try {
                            const prev = await window.api.previewSetFeeBill({
                              start_month: setStartMonth,
                              end_month: setEndMonth,
                              session,
                              carry_arrears: newMonthCarryArrears,
                              use_define_fee: newMonthUseDefineFee,
                            });
                            setSetPreviewData(prev);
                          } catch (err: any) {
                            showToast(err?.message || 'Preview failed.');
                          } finally {
                            setSetPreviewLoading(false);
                          }
                        }}
                        className="px-3 py-1 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white font-bold shrink-0"
                      >
                        {setPreviewLoading ? 'Previewing...' : 'Preview Set (Read-Only)'}
                      </button>
                    </div>

                    {setPreviewData && (
                      <div className="p-2.5 rounded-xl bg-slate-50 border border-slate-300 space-y-1.5 text-[11px] max-h-40 overflow-y-auto">
                        <div className="flex flex-wrap justify-between font-bold text-slate-900">
                          <span>Read-Only Preview ({setPreviewData.total_students} students)</span>
                          <span className="text-emerald-700">Create: {setPreviewData.to_create_total} • Existing: {setPreviewData.existing_total} (Paid preserved: {setPreviewData.paid_preserved_total})</span>
                        </div>
                        <div className="text-indigo-900 font-bold">
                          Grand Final Balance (counted once per student in {setPreviewData.last_month}): Rs. {Number(setPreviewData.grand_final_balance || 0).toLocaleString()}
                        </div>
                        <div className="flex flex-wrap gap-1.5">
                          {(setPreviewData.per_month || []).map((pm: any) => (
                            <span key={pm.month_name} className="px-2 py-0.5 bg-white border border-slate-200 rounded font-mono text-[10px]">
                              {pm.month_name}: +{pm.to_create} new / {pm.existing_unpaid + pm.existing_paid} existing
                            </span>
                          ))}
                        </div>
                      </div>
                    )}
                  </div>
                )}
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                  <div>
                    <label className="font-semibold block mb-1">Issued Date *</label>
                    <input
                      type="date"
                      required
                      value={newMonthIssueDate}
                      onChange={(e) => setNewMonthIssueDate(e.target.value)}
                      className="w-full px-2.5 py-2 border rounded-xl bg-white"
                    />
                  </div>
                  <div>
                    <label className="font-semibold block mb-1">Due Date *</label>
                    <input
                      type="date"
                      required
                      value={newMonthDueDate}
                      onChange={(e) => setNewMonthDueDate(e.target.value)}
                      className="w-full px-2.5 py-2 border rounded-xl bg-white"
                    />
                  </div>
                  <div>
                    <label className="font-semibold block mb-1">Expiry Date</label>
                    <input
                      type="date"
                      value={newMonthExpiryDate}
                      onChange={(e) => setNewMonthExpiryDate(e.target.value)}
                      className="w-full px-2.5 py-2 border rounded-xl bg-white"
                    />
                  </div>
                </div>
                <label className="flex items-center gap-2 font-medium"><input type="checkbox" checked={newMonthUseDefineFee} onChange={(e) => setNewMonthUseDefineFee(e.target.checked)} /> Use Define Fee rates for tuition</label>
                <label className="flex items-center gap-2 font-medium"><input type="checkbox" checked={newMonthCarryArrears} onChange={(e) => setNewMonthCarryArrears(e.target.checked)} /> Carry forward unpaid arrears &amp; balance from Previous Month</label>

                <div className="p-3 rounded-xl bg-indigo-50/70 border border-indigo-200 space-y-2">
                  <label className="flex items-center gap-2 font-bold text-indigo-900 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={!!billSettings.auto_generate_enabled}
                      onChange={(e) => updateSettings({ auto_generate_enabled: e.target.checked })}
                      className="accent-indigo-600"
                    />
                    Auto-Generate New Month Vouchers Automatically Every Month
                  </label>
                  <div className="grid grid-cols-2 gap-2 text-[11px]">
                    <div>
                      <label className="font-semibold text-indigo-800 block mb-0.5">Issue / Generate Day (1–31)</label>
                      <input
                        type="number"
                        min={1}
                        max={31}
                        value={billSettings.auto_generate_day || 1}
                        onChange={(e) => updateSettings({ auto_generate_day: Math.min(31, Math.max(1, Number(e.target.value) || 1)) })}
                        className="w-full px-2.5 py-1.5 border border-indigo-200 rounded-lg bg-white"
                      />
                    </div>
                    <div>
                      <label className="font-semibold text-indigo-800 block mb-0.5">Default Due Day (1–31)</label>
                      <input
                        type="number"
                        min={1}
                        max={31}
                        value={billSettings.auto_due_day || 10}
                        onChange={(e) => updateSettings({ auto_due_day: Math.min(31, Math.max(1, Number(e.target.value) || 10)) })}
                        className="w-full px-2.5 py-1.5 border border-indigo-200 rounded-lg bg-white"
                      />
                    </div>
                  </div>
                  <p className="text-[10px] text-indigo-700 leading-snug">
                    Tip: If Issue Day &gt; Due Day (e.g. Issue <strong>30</strong>, Due <strong>10</strong>), it auto-generates next month&apos;s vouchers on the 30th with Due Date on the 10th. You can still generate manually anytime before that date.
                  </p>
                </div>

                <div className="flex gap-2 pt-1">
                  {isRedoMonth ? (
                    <>
                      <button
                        type="button"
                        onClick={handleRevertMonth}
                        className="flex-1 py-2 bg-rose-600 hover:bg-rose-700 text-white rounded-xl font-bold"
                      >
                        Delete Unpaid &amp; Revert to Previous Month
                      </button>
                      <button
                        type="submit"
                        disabled={bulkGenLoading}
                        className="px-3 py-2 bg-amber-600 hover:bg-amber-700 disabled:opacity-50 text-white rounded-xl font-bold"
                      >
                        {bulkGenLoading ? 'Recreating...' : 'Recreate Now'}
                      </button>
                    </>
                  ) : (
                    <button
                      type="submit"
                      disabled={bulkGenLoading || (newMonthMode === 'bulk_advance' && (bulkAvailableMonths.length === 0 || (bulkIsTruncated && !bulkConfirmShorter)))}
                      className="flex-1 py-2 bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 text-white rounded-xl font-bold"
                    >
                      {bulkGenLoading
                        ? 'Generating...'
                        : newMonthMode === 'bulk_advance'
                        ? `Generate ${bulkTargetMonths.length} Advance Month(s)`
                        : 'Save & Generate Vouchers'}
                    </button>
                  )}
                  <button type="button" onClick={() => setActiveModal(null)} className="px-4 py-2 bg-slate-100 hover:bg-slate-200 text-slate-700 rounded-xl font-bold">
                    Back
                  </button>
                </div>
              </form>
            )}

            {activeModal === 'calc' && (
              <div className="space-y-3">
                <button onClick={applyDefineFeeToVisible} className="w-full py-2 bg-blue-600 hover:bg-blue-700 text-white rounded-xl font-bold">
                  1. Apply Define Fee Rates to All Students
                </button>
                <div className="p-3 bg-slate-50 rounded-xl border space-y-2">
                  <div className="font-semibold">2. Carry Forward Unpaid Arrears</div>
                  <div className="flex gap-2">
                    <select value={calcPrevMonth} onChange={(e) => setCalcPrevMonth(e.target.value)} className="flex-1 px-2 py-1.5 border rounded-lg bg-white">
                      {allMonths.map((m) => <option key={m} value={m}>{m}</option>)}
                    </select>
                    <button onClick={carryForwardArrears} className="px-3 py-1.5 bg-amber-600 text-white rounded-lg font-bold">Apply Arrears</button>
                  </div>
                </div>
                <div className="p-3 bg-slate-50 rounded-xl border space-y-2">
                  <div className="font-semibold">3. Apply Late Fee Fine to Unpaid Bills</div>
                  <div className="flex gap-2">
                    <input type="number" value={calcLateFine} onChange={(e) => setCalcLateFine(e.target.value)} className="flex-1 px-2 py-1.5 border rounded-lg" />
                    <button onClick={applyLateFineToUnpaid} className="px-3 py-1.5 bg-slate-900 text-white rounded-lg font-bold">Apply Fine</button>
                  </div>
                </div>
              </div>
            )}

            {(activeModal === 'sms' || activeModal === 'whatsapp') && (
              <div className="space-y-3">
                <div className="text-slate-600">
                  Selected: <strong>{selectedRow ? `${selectedRow.name} (${selectedRow.whatsapp_no || selectedRow.mobile || 'No phone'})` : 'None'}</strong>
                </div>
                <textarea rows={6} value={smsText} onChange={(e) => setSmsText(e.target.value)} className="w-full p-2.5 border rounded-xl font-mono text-[11px]" />
                <div className="flex gap-2">
                  <button
                    onClick={() => { navigator.clipboard?.writeText(smsText); showToast('SMS text copied to clipboard.'); }}
                    className="flex-1 py-2 border border-slate-300 rounded-xl font-bold"
                  >Copy Text</button>
                  {activeModal === 'whatsapp' && (
                    <button
                      onClick={() => { openWhatsApp(selectedRow, smsText); setActiveModal(null); }}
                      className="flex-1 py-2 bg-green-600 text-white rounded-xl font-bold"
                    >Send on WhatsApp</button>
                  )}
                </div>
              </div>
            )}

            {activeModal === 'siblings' && (
              <div className="space-y-3.5 max-h-[75vh] overflow-y-auto pr-1">
                <div className="flex flex-wrap items-end justify-between gap-2 bg-slate-50 p-3 rounded-xl border border-slate-200">
                  <div>
                    <label className="block font-bold text-slate-700 mb-1">Shared Family No.</label>
                    <input
                      value={siblingFamilyNo}
                      onChange={(e) => setSiblingFamilyNo(e.target.value)}
                      placeholder="e.g. FAM-101"
                      className="w-40 px-2.5 py-1.5 bg-white border border-slate-300 rounded-lg font-mono font-bold text-xs"
                    />
                  </div>
                  <button
                    type="button"
                    onClick={handleAutoDetectAllSiblings}
                    disabled={siblingSaving}
                    className="px-3 py-1.5 bg-amber-50 hover:bg-amber-100 border border-amber-300 text-amber-900 rounded-lg font-bold flex items-center gap-1.5 transition"
                    title="Scan all active students and group siblings by Father's NIC or Father's Name + Mobile"
                  >
                    <Sparkles className="w-3.5 h-3.5 text-amber-600" />
                    Auto-Detect All Siblings (School-Wide)
                  </button>
                </div>

                <div>
                  <div className="font-bold text-slate-800 mb-1.5">
                    Linked Siblings ({siblingMembers.length})
                  </div>
                  <div className="border border-slate-200 rounded-xl overflow-hidden max-h-48 overflow-y-auto">
                    <table className="w-full text-left border-collapse text-xs">
                      <thead className="bg-slate-100 text-slate-600 border-b border-slate-200">
                        <tr>
                          <th className="py-1.5 px-2.5">Adm #</th>
                          <th className="py-1.5 px-2.5">Student Name</th>
                          <th className="py-1.5 px-2.5">Class</th>
                          <th className="py-1.5 px-2.5">Father's Name</th>
                          <th className="py-1.5 px-2.5 text-right">Payable</th>
                          <th className="py-1.5 px-2.5 w-10"></th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100">
                        {siblingMembers.map((admNo) => {
                          const st = rows.find((r) => r.admission_no === admNo);
                          if (!st) return null;
                          return (
                            <tr key={admNo} className="hover:bg-slate-50">
                              <td className="py-1.5 px-2.5 font-mono font-bold">{st.admission_no}</td>
                              <td className="py-1.5 px-2.5 font-semibold">{st.name}</td>
                              <td className="py-1.5 px-2.5">{st.class_name}</td>
                              <td className="py-1.5 px-2.5 text-slate-500">{st.father_name}</td>
                              <td className="py-1.5 px-2.5 text-right font-mono font-bold">Rs. {st.payable_before.toLocaleString()}</td>
                              <td className="py-1.5 px-2.5 text-right">
                                {siblingMembers.length > 1 && (
                                  <button
                                    type="button"
                                    onClick={() => setSiblingMembers((prev) => prev.filter((id) => id !== admNo))}
                                    className="p-1 text-rose-500 hover:bg-rose-50 rounded"
                                    title="Remove from family"
                                  >
                                    <Trash2 className="w-3.5 h-3.5" />
                                  </button>
                                )}
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>
                </div>

                <div className="space-y-1.5">
                  <label className="block font-bold text-slate-700">Add Another Sibling to This Family</label>
                  <input
                    value={siblingSearch}
                    onChange={(e) => setSiblingSearch(e.target.value)}
                    placeholder="Search by Name, Adm #, Father's Name, or Mobile..."
                    className="w-full px-3 py-1.5 border border-slate-300 rounded-lg text-xs"
                  />
                  {siblingSearch.trim() && (
                    <div className="border border-slate-200 rounded-xl max-h-36 overflow-y-auto divide-y divide-slate-100">
                      {rows
                        .filter((r) => {
                          if (siblingMembers.includes(r.admission_no)) return false;
                          const q = siblingSearch.trim().toLowerCase();
                          return (
                            r.name.toLowerCase().includes(q) ||
                            String(r.admission_no).includes(q) ||
                            r.father_name.toLowerCase().includes(q) ||
                            r.mobile.toLowerCase().includes(q)
                          );
                        })
                        .slice(0, 8)
                        .map((cand) => (
                          <button
                            key={cand.admission_no}
                            type="button"
                            onClick={() => {
                              setSiblingMembers((prev) => [...prev, cand.admission_no]);
                              setSiblingSearch('');
                            }}
                            className="w-full flex items-center justify-between px-3 py-1.5 hover:bg-indigo-50 text-left"
                          >
                            <span>
                              <strong className="font-mono">#{cand.admission_no}</strong> {cand.name} ({cand.class_name}) &bull; <span className="text-slate-500">{cand.father_name}</span>
                            </span>
                            <span className="inline-flex items-center gap-1 text-indigo-700 font-bold">
                              <UserPlus className="w-3.5 h-3.5" /> Add
                            </span>
                          </button>
                        ))}
                    </div>
                  )}
                </div>

                {siblingMembers.length >= 2 && (
                  <div className="flex flex-wrap items-center justify-between gap-2 bg-emerald-50 border border-emerald-200 rounded-xl p-2.5">
                    <div className="text-emerald-900">
                      <strong>Sibling Discount:</strong> Keep 1st sibling full, apply discount to {siblingMembers.length - 1} other sibling(s)
                    </div>
                    <div className="flex items-center gap-1.5">
                      <input
                        type="number"
                        value={siblingDiscAmt}
                        onChange={(e) => setSiblingDiscAmt(e.target.value)}
                        className="w-20 px-2 py-1 bg-white border border-emerald-300 rounded font-mono text-right font-bold"
                      />
                      <button
                        type="button"
                        onClick={handleApplySiblingDiscount}
                        className="px-2.5 py-1 bg-emerald-600 hover:bg-emerald-700 text-white rounded font-bold"
                      >
                        Apply Discount
                      </button>
                    </div>
                  </div>
                )}

                <div className="flex items-center justify-end gap-2 pt-2 border-t border-slate-200">
                  <button
                    type="button"
                    onClick={() => setActiveModal(null)}
                    className="px-3.5 py-1.5 border border-slate-300 rounded-lg font-bold text-slate-700 hover:bg-slate-50"
                  >
                    Cancel
                  </button>
                  <button
                    type="button"
                    onClick={handleSaveSiblingLinks}
                    disabled={siblingSaving}
                    className="px-4 py-1.5 bg-indigo-600 hover:bg-indigo-700 disabled:opacity-50 text-white rounded-lg font-bold flex items-center gap-1.5"
                  >
                    <Save className="w-3.5 h-3.5" />
                    {siblingSaving ? 'Saving...' : 'Save Family Link'}
                  </button>
                </div>
              </div>
            )}

            {activeModal === 'edit_bill' && editBill && (() => {
              const computed = calcRow(editBill);
              const feeFields: { key: keyof FeeBillDetailedRow; label: string; red?: boolean }[] = [
                { key: 'tuition_fee', label: 'Tuition Fee' },
                { key: 'discount', label: 'Discount/Subsidy', red: true },
                { key: 'other_charges', label: 'Other Charges' },
                { key: 'admission_fee', label: 'Admission Fee' },
                { key: 'annual_exam_charges', label: 'Annual Exam Charges' },
                { key: 'annual_science_charges', label: 'Annual Science Charges' },
                { key: 'arrears', label: 'Arrears' },
                { key: 'late_fee_fine', label: 'Late Fee Fine', red: true },
              ];
              return (
                <div className="space-y-3 text-xs">
                  {/* Top Student Metadata */}
                  <div className="grid grid-cols-[120px_1fr_70px_1fr] gap-y-1.5 gap-x-2 items-center">
                    <span className="font-bold text-slate-900">Fee month</span>
                    <input readOnly value={month} className="col-span-3 px-2 py-1 bg-white border border-slate-400 font-semibold text-slate-900" />

                    <span className="font-bold text-slate-900">Student's Name</span>
                    <input readOnly value={editBill.name} className="col-span-3 px-2 py-1 bg-white border border-slate-400 font-semibold text-slate-900" />

                    <span className="font-bold text-slate-900">Father's Name</span>
                    <input readOnly value={editBill.father_name} className="col-span-3 px-2 py-1 bg-white border border-slate-400 font-semibold text-slate-900" />

                    <span className="font-bold text-slate-900">Admission No.</span>
                    <input readOnly value={editBill.admission_no} className="col-span-3 px-2 py-1 bg-white border border-slate-400 font-semibold text-slate-900" />

                    <span className="font-bold text-slate-900">Class</span>
                    <input readOnly value={editBill.class_name} className="px-2 py-1 bg-white border border-slate-400 font-semibold text-slate-900" />
                    <span className="font-bold text-slate-900 text-right">Section</span>
                    <input readOnly value={editBill.section} className="px-2 py-1 bg-white border border-slate-400 font-semibold text-slate-900" />

                    <span className="font-bold text-slate-900">Fee Status</span>
                    <select
                      value={editBill.fee_status}
                      onChange={(e) => setEditBill({ ...editBill, fee_status: e.target.value })}
                      className="px-2 py-1 bg-white border border-slate-400 font-semibold text-slate-900"
                    >
                      {FEE_STATUS_OPTIONS.map((opt) => (
                        <option key={opt} value={opt}>{opt}</option>
                      ))}
                    </select>
                    <span className="font-bold text-slate-900 text-right">Print Bill</span>
                    <select
                      value={editPrintBill}
                      onChange={(e) => setEditPrintBill(e.target.value as 'Yes' | 'No')}
                      className="px-2 py-1 bg-white border border-slate-400 font-semibold text-slate-900"
                    >
                      <option value="Yes">Yes</option>
                      <option value="No">No</option>
                    </select>

                    <span className="font-bold text-slate-900">Issued Date</span>
                    <input
                      value={editBill.issued_date}
                      onChange={(e) => setEditBill({ ...editBill, issued_date: e.target.value })}
                      className="px-2 py-1 bg-white border border-slate-400 font-semibold font-mono text-slate-900"
                    />
                    <span className="font-bold text-slate-900 text-right">Due Date</span>
                    <input
                      value={editBill.due_date}
                      onChange={(e) => setEditBill({ ...editBill, due_date: e.target.value })}
                      className="px-2 py-1 bg-white border border-slate-400 font-semibold font-mono text-slate-900"
                    />
                  </div>

                  {/* Fee Breakdown + Class-wide Checkboxes */}
                  <div className="space-y-1 pt-1">
                    {feeFields.map((f) => (
                      <div key={String(f.key)} className="grid grid-cols-[175px_120px_1fr] gap-2 items-center">
                        <div className={`px-2 py-1 bg-white border border-slate-400 font-bold ${f.red ? 'text-red-600' : 'text-slate-900'}`}>
                          {f.label}
                        </div>
                        <input
                          type="number"
                          value={f.key === 'discount' ? Math.abs(Number(editBill[f.key] ?? 0)) : Number(editBill[f.key] ?? 0)}
                          onFocus={(e) => e.target.select()}
                          onChange={(e) => {
                            const raw = Number(e.target.value) || 0;
                            const nextVal = f.key === 'discount' ? (raw === 0 ? 0 : -Math.abs(raw)) : raw;
                            setEditBill({
                              ...editBill,
                              [f.key]: nextVal,
                            });
                          }}
                          className={`px-2 py-1 bg-white border border-slate-400 text-right font-mono font-semibold ${f.red ? 'text-red-600' : 'text-slate-900'}`}
                        />
                        <label className="flex items-center gap-1.5 font-bold text-slate-900 cursor-pointer select-none">
                          <input
                            type="checkbox"
                            checked={!!applyClassFields[String(f.key)]}
                            onChange={(e) =>
                              setApplyClassFields((prev) => ({
                                ...prev,
                                [String(f.key)]: e.target.checked,
                              }))
                            }
                          />
                          Set for all students of {editBill.class_name}
                        </label>
                      </div>
                    ))}

                    <div className="grid grid-cols-[175px_120px_1fr] gap-2 items-center pt-0.5">
                      <div className="px-2 py-1 bg-white border border-slate-400 font-bold text-slate-900">
                        Payable before Due Date
                      </div>
                      <div className="px-2 py-1 bg-white border border-slate-400 font-mono font-extrabold text-slate-900">
                        {computed.payable_before}
                      </div>
                      <div />
                    </div>
                    <div className="grid grid-cols-[175px_120px_1fr] gap-2 items-center">
                      <div className="px-2 py-1 bg-white border border-slate-400 font-bold text-slate-900">
                        Payable after Due Date
                      </div>
                      <div className="px-2 py-1 bg-white border border-slate-400 font-mono font-extrabold text-slate-900">
                        {computed.payable_after}
                      </div>
                      <div />
                    </div>
                  </div>

                  {/* Amount in Words */}
                  <div className="text-center text-sm sm:text-base font-extrabold text-green-700 pt-1">
                    {amountToWords(computed.payable_before)}
                  </div>

                  {/* Save / Back */}
                  <div className="flex items-center justify-center gap-3 pt-1">
                    <button
                      type="button"
                      onClick={handleSaveEditBill}
                      disabled={editSaving}
                      className="px-5 py-1.5 bg-white hover:bg-emerald-50 border border-slate-400 rounded shadow-sm font-bold text-slate-900 flex items-center gap-1.5 disabled:opacity-50"
                    >
                      <Save className="w-4 h-4 text-indigo-700" />
                      {editSaving ? 'Saving...' : 'Save'}
                    </button>
                    <button
                      type="button"
                      onClick={() => setActiveModal(null)}
                      className="px-5 py-1.5 bg-white hover:bg-slate-100 border border-slate-400 rounded shadow-sm font-bold text-slate-900 flex items-center gap-1.5"
                    >
                      <ArrowLeft className="w-4 h-4 text-amber-600" />
                      Back
                    </button>
                  </div>
                </div>
              );
            })()}

            {activeModal === 'help' && (
              <div className="space-y-2 leading-relaxed text-slate-700">
                <p><strong>Payable before Due Date</strong> = Tuition Fee + Discount/Subsidy (negative for discount, e.g. <code>-3200</code>) + Other + Admission Fee + Annual Exam + Annual Science + Arrears.</p>
                <p><strong>Payable after Due Date</strong> = Payable before Due Date + Late Fee Fine.</p>
                <p><strong>Auto Save</strong> saves edited cells automatically to SQLite (`fee_bills`). Click <strong>Save</strong> anytime to persist all visible rows immediately.</p>
                <p><strong>Siblings</strong> filters all students sharing the currently selected student's Family No. or Father's CNIC.</p>
              </div>
            )}
          </div>
        </div>
      )}

      {/* Student Name Hover Tooltip (Isolated from table state to prevent re-render lag) */}
      {(rowsRef.current = rows) && null}
      <StudentHoverTooltip
        hidden={Boolean(contextMenu)}
        rowsRef={rowsRef}
        bindSetter={(fn) => { hoverTipSetterRef.current = fn; }}
      />

      {/* Right-Click Cell Context Menu */}
      {contextMenu && (() => {
        const targetRow = contextMenu.row;
        const sibCount = rows.filter((x) => isSiblingMatch(x, targetRow)).length;
        const hasSiblings = sibCount > 1;
        return (
          <div
            onClick={(e) => e.stopPropagation()}
            style={{ left: contextMenu.x, top: contextMenu.y }}
            className="fixed z-50 w-56 bg-white border border-slate-300 rounded-xl shadow-2xl py-1.5 text-xs text-slate-800"
          >
            <div className="px-3 py-1.5 border-b border-slate-200 bg-slate-50">
              <div className="font-bold text-slate-900 truncate">#{targetRow.admission_no} {targetRow.name}</div>
              <div className="text-[10px] text-slate-500">{targetRow.class_name} {targetRow.section} &bull; Bal: Rs. {targetRow.balance.toLocaleString()}</div>
            </div>
            <button
              type="button"
              onClick={() => {
                setContextMenu(null);
                try {
                  localStorage.setItem('smp_collect_fee_target', JSON.stringify({ admission_no: targetRow.admission_no, month }));
                } catch {}
                window.dispatchEvent(new CustomEvent('app:navigate-collect-fee', { detail: { admission_no: targetRow.admission_no, month } }));
                if (window.location.search.includes('mode=feebill')) {
                  window.api.openModuleWindow({ mode: 'feecollection', title: 'Fee Collection' });
                }
              }}
              className="w-full px-3 py-2 text-left hover:bg-emerald-50 text-emerald-800 font-bold flex items-center gap-2"
            >
              <Wallet className="w-3.5 h-3.5 text-emerald-600" /> Pay Fee (Collect Fee)
            </button>
            <button
              type="button"
              onClick={() => {
                setContextMenu(null);
                setHistoryPrintRow(targetRow);
              }}
              className="w-full px-3 py-2 text-left hover:bg-blue-50 text-blue-800 font-semibold flex items-center gap-2"
            >
              <History className="w-3.5 h-3.5 text-blue-600" /> Single History PDF
            </button>
            {hasSiblings && (
              <button
                type="button"
                onClick={() => {
                  setContextMenu(null);
                  setFamilyPdfRow(targetRow);
                }}
                className="w-full px-3 py-2 text-left hover:bg-indigo-50 text-indigo-800 font-semibold flex items-center gap-2"
              >
                <Users className="w-3.5 h-3.5 text-indigo-600" /> Family Siblings PDF ({sibCount})
              </button>
            )}
            <div className="my-1 border-t border-slate-100" />
            <button
              type="button"
              onClick={() => {
                setContextMenu(null);
                setSelectedAdm(targetRow.admission_no);
                openPrint('single');
              }}
              className="w-full px-3 py-1.5 text-left hover:bg-slate-100 text-slate-700 font-medium flex items-center gap-2"
            >
              <Printer className="w-3.5 h-3.5 text-slate-500" /> Print Single Voucher
            </button>
          </div>
        );
      })()}
      {showBulkPrintDialog && (
        <BulkPrintDialog
          currentMonth={month}
          currentSession={session}
          allMonths={allMonths}
          currentRows={rows}
          filteredRows={filtered}
          selectedRow={selectedRow}
          activeFiltersSummary={[
            classFilter !== 'All' ? `Class: ${classFilter}` : null,
            sectionFilter !== 'All' ? `Sec: ${sectionFilter}` : null,
            feeStatusFilter !== 'All' ? `Status: ${feeStatusFilter}` : null,
            `${filtered.length} students`,
          ].filter(Boolean).join(' • ')}
          defaultTemplate={(billSettings.voucher_template as VoucherTemplateId) || 'classic'}
          defaultUnpaidOnly={!!billSettings.print_new_voucher}
          onLaunchPrint={handleLaunchBulkPrint}
          onClose={() => setShowBulkPrintDialog(false)}
        />
      )}
      {showFindSetModal && (
        <FindSetReprintModal
          session={session}
          initialAdmissionNo={findSetInitAdm}
          initialTitle={findSetInitAdm ? `View Saved Set — Student #${findSetInitAdm}` : 'Find Saved Voucher Set / Reprint'}
          onLaunchReprint={(payload: SetReprintLaunch) => {
            setShowFindSetModal(false);
            setBulkPrintRows(payload.rows);
            setBulkPrintMonthLabel(payload.monthLabel);
            setBulkLaunchMeta({
              paperSize: payload.printType === 'single' ? 'A4 portrait' : 'A4 landscape',
              template: (billSettings.voucher_template as VoucherTemplateId) || 'classic',
            });
            setPrintType(payload.printType);
          }}
          onClose={() => setShowFindSetModal(false)}
        />
      )}
      <ManageFeeBillsDialog
        open={manageBillsOpen}
        initialTab={manageBillsTab}
        month={month}
        session={session}
        selectedRow={selectedRow}
        classes={uniqueClasses}
        onClose={() => setManageBillsOpen(false)}
        onChanged={async () => {
          await loadMonthBills(month, session);
          await refreshMonthStatuses(session);
        }}
      />
      <WhatsAppManagerModal
        open={waManagerOpen}
        month={month}
        session={session}
        schoolName={schoolInfo.school_name}
        rows={filtered}
        selectedRow={selectedRow}
        onClose={() => setWaManagerOpen(false)}
      />
    </div>
    </>
  );
};

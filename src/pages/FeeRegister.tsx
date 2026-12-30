import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowLeft,
  Edit3,
  FileSpreadsheet,
  Globe,
  MessageCircle,
  MessageSquare,
  Printer,
  Redo2,
  Save,
  Undo2,
  Upload,
  X,
} from 'lucide-react';
import { FeeBillDetailedRow, FeeBillSettings, FeeTransaction } from '../types';
import { PageSetupBar, PrintPaperSize } from '../components/PageSetupBar';
import { BillPrintType, FeeBillPrintView } from '../components/FeeBillPrintView';
import { OfficialSignature, useSchoolBranding } from '../components/OfficialSignature';
import { showToast } from '../utils/toast';
import { buildStudentDocTitle } from '../utils/printTitle';
import { compareAcademicClassNames } from '../utils/academicSort';
import { getDefaultCurrentMonth } from '../utils/currentMonth';

const MONTHS = [
  'March', 'April', 'May', 'June', 'July', 'August',
  'September', 'October', 'November', 'December', 'January', 'February',
];

function todayLocalIso() {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

function toIsoDate(raw?: string | null): string {
  const s = String(raw || '').trim();
  if (!s) return '';
  const iso = s.match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (iso) return `${iso[1]}-${iso[2]}-${iso[3]}`;
  const dmy = s.match(/^(\d{1,2})[\/-](\d{1,2})[\/-](\d{4})/);
  if (dmy) return `${dmy[3]}-${dmy[2].padStart(2, '0')}-${dmy[1].padStart(2, '0')}`;
  return s.slice(0, 10);
}

function fmtShortDate(iso?: string) {
  if (!iso) return '';
  const m = String(iso).match(/^(\d{4})-(\d{2})-(\d{2})/);
  return m ? `${m[3]}/${m[2]}/${m[1].slice(2)}` : iso;
}

function fmtLongDate(iso?: string) {
  if (!iso) return '';
  const d = new Date(`${iso}T00:00:00`);
  if (isNaN(d.getTime())) return iso;
  return d.toLocaleDateString('en-US', { weekday: 'long', year: 'numeric', month: 'long', day: 'numeric' });
}

function calcBefore(r: FeeBillDetailedRow) {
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

function calcAfter(r: FeeBillDetailedRow) {
  return Math.max(0, calcBefore(r) + (Number(r.late_fee_fine) || 0));
}

function amountToWords(num: number): string {
  const n = Math.max(0, Math.round(Number(num) || 0));
  if (n === 0) return 'No Rs.';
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
  if (rem >= 10000000) { parts.push(`${under1000(Math.floor(rem / 10000000))} Crore`); rem %= 10000000; }
  if (rem >= 100000) { parts.push(`${under1000(Math.floor(rem / 100000))} Lac`); rem %= 100000; }
  if (rem >= 1000) { parts.push(`${under1000(Math.floor(rem / 1000))} Thousand`); rem %= 1000; }
  if (rem > 0) parts.push(under1000(rem));
  return `${parts.join(' ')} Rs.`;
}

function hasExplicitFamily(r: FeeBillDetailedRow): boolean {
  const f = String(r.family_no || '').trim();
  return f !== '' && f !== '0' && !f.toUpperCase().startsWith('ADM-');
}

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

type RegisterPrintKind =
  | null
  | { kind: 'voucher'; copyType: BillPrintType }
  | { kind: 'daywise' }
  | { kind: 'register_full' }
  | { kind: 'fee_card' }
  | { kind: 'head_wise' }
  | { kind: 'family_wise' }
  | { kind: 'income_report' }
  | { kind: 'monthly_fee_detail' }
  | { kind: 'classwise_summary'; allMonths?: boolean }
  | { kind: 'monthly_fee_compact' }
  | { kind: 'fee_card' };

interface Props {
  onBack: () => void;
}

export const FeeRegister: React.FC<Props> = ({ onBack }) => {
  const branding = useSchoolBranding();
  const [month, setMonth] = useState<string>(() => getDefaultCurrentMonth());
  const [session, setSession] = useState('2026-2027');
  useEffect(() => {
    if (branding?.session) setSession(branding.session);
  }, [branding?.session]);
  const [schoolInfo, setSchoolInfo] = useState({
    school_name: 'Native School For Girls High School',
    address: '34-I A-2 Township Lahore.',
    phone: '',
  });
  const [bankAccountNo, setBankAccountNo] = useState('Bank AL Habib A/C No. 01230981003275014');
  const [billSettings, setBillSettings] = useState<FeeBillSettings>(DEFAULT_BILL_SETTINGS);

  const [rows, setRows] = useState<FeeBillDetailedRow[]>([]);
  const [transactions, setTransactions] = useState<FeeTransaction[]>([]);
  const [selectedAdm, setSelectedAdm] = useState<number | null>(null);
  const [sortCol, setSortCol] = useState<string>('admission_no');
  const [sortDir, setSortDir] = useState<'asc' | 'desc'>('asc');
  const toggleSort = (col: string) => {
    if (sortCol === col) {
      setSortDir((d) => (d === 'asc' ? 'desc' : 'asc'));
    } else {
      setSortCol(col);
      setSortDir('asc');
    }
  };
  const sortIcon = (col: string) => (sortCol === col ? (sortDir === 'asc' ? ' ▲' : ' ▼') : '');
  const [isEditingCells, setIsEditingCells] = useState(false);
  const [editedAdms, setEditedAdms] = useState<Record<number, boolean>>({});
  const [savingEdits, setSavingEdits] = useState(false);
  const [activeCell, setActiveCell] = useState<{ adm: number; col: string } | null>(null);
  const [freeOnly, setFreeOnly] = useState(false);
  const isFullSubsidy = (r: FeeBillDetailedRow) => {
    const t = Number(r.tuition_fee) || 0;
    const d = Math.abs(Number(r.discount) || 0);
    return (t > 0 && d >= t) || String(r.fee_status || '').toLowerCase() === 'free';
  };
  const cellEditing = (_adm: number, _col: string) => isEditingCells;
  const hasEdits = Object.keys(editedAdms).length > 0;
  const filteredRef = useRef<FeeBillDetailedRow[]>([]);
  const undoStackRef = useRef<{ rows: FeeBillDetailedRow[]; edited: Record<number, boolean> }[]>([]);
  const redoStackRef = useRef<{ rows: FeeBillDetailedRow[]; edited: Record<number, boolean> }[]>([]);
  const lastUndoCellRef = useRef<{ key: string; ts: number }>({ key: '', ts: 0 });
  const [histTick, setHistTick] = useState(0);

  const pushUndoSnapshot = (cellKey?: string) => {
    const now = Date.now();
    if (cellKey && lastUndoCellRef.current.key === cellKey && now - lastUndoCellRef.current.ts < 800) {
      lastUndoCellRef.current.ts = now;
      return;
    }
    if (cellKey) lastUndoCellRef.current = { key: cellKey, ts: now };
    undoStackRef.current = [
      ...undoStackRef.current.slice(-29),
      { rows: rows.slice(), edited: { ...editedAdms } },
    ];
    redoStackRef.current = [];
    setHistTick((t) => t + 1);
  };

  const handleUndo = () => {
    if (undoStackRef.current.length === 0) return;
    const prevSnap = undoStackRef.current[undoStackRef.current.length - 1];
    undoStackRef.current = undoStackRef.current.slice(0, -1);
    redoStackRef.current = [
      ...redoStackRef.current.slice(-29),
      { rows: rows.slice(), edited: { ...editedAdms } },
    ];
    setRows(prevSnap.rows);
    setEditedAdms(prevSnap.edited);
    setHistTick((t) => t + 1);
    showToast('Undo applied (Ctrl+Z).', 'info');
  };

  const handleRedo = () => {
    if (redoStackRef.current.length === 0) return;
    const nextSnap = redoStackRef.current[redoStackRef.current.length - 1];
    redoStackRef.current = redoStackRef.current.slice(0, -1);
    undoStackRef.current = [
      ...undoStackRef.current.slice(-29),
      { rows: rows.slice(), edited: { ...editedAdms } },
    ];
    setRows(nextSnap.rows);
    setEditedAdms(nextSnap.edited);
    setHistTick((t) => t + 1);
    showToast('Redo applied (Ctrl+Y).', 'info');
  };

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (!(e.ctrlKey || e.metaKey) || e.altKey) return;
      const key = e.key.toLowerCase();
      if (key === 'z' && !e.shiftKey) {
        if (undoStackRef.current.length > 0) {
          e.preventDefault();
          handleUndo();
        }
      } else if (key === 'y' || (key === 'z' && e.shiftKey)) {
        if (redoStackRef.current.length > 0) {
          e.preventDefault();
          handleRedo();
        }
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  });

  const updateRegCell = (admNo: number, field: keyof FeeBillDetailedRow, rawVal: any) => {
    const normalizedVal =
      field === 'discount'
        ? (Number(rawVal) === 0 || Number.isNaN(Number(rawVal)) ? 0 : -Math.abs(Number(rawVal)))
        : rawVal;
    const vis = filteredRef.current;
    const applyAllVisible =
      field === 'late_fee_fine' && vis.length > 0 && vis[0].admission_no === admNo;
    const visibleSet = applyAllVisible ? new Set(vis.map((x) => x.admission_no)) : null;

    pushUndoSnapshot(`${admNo}:${String(field)}`);
    setRows((prev) =>
      prev.map((r) => {
        const shouldUpdate = visibleSet ? visibleSet.has(r.admission_no) : r.admission_no === admNo;
        if (!shouldUpdate) return r;
        const next: FeeBillDetailedRow = { ...r, [field]: normalizedVal };
        const before = calcBefore(next);
        const after = Math.max(0, before + (Number(next.late_fee_fine) || 0));
        const bal = Math.max(0, before - (Number(next.paid_amount) || 0) - (Number(next.arrears_transferred) || 0));
        return { ...next, payable_before: before, payable_after: after, balance: bal };
      })
    );
    if (visibleSet) {
      setEditedAdms((prev) => {
        const next = { ...prev };
        visibleSet.forEach((id) => { next[id] = true; });
        return next;
      });
    } else {
      setEditedAdms((prev) => (prev[admNo] ? prev : { ...prev, [admNo]: true }));
    }
  };

  const handleSaveRegEdits = async () => {
    const changed = rows.filter((r) => editedAdms[r.admission_no]);
    if (changed.length === 0) {
      setIsEditingCells(false);
      return;
    }
    setSavingEdits(true);
    try {
      const targetM = month === 'Summary' ? 'December' : month;
      await window.api.saveFeeBillsBatch({ month_name: targetM, session, rows: changed });
      setEditedAdms({});
      setIsEditingCells(false);
      showToast(`Saved ${changed.length} updated row(s) in Fee Register.`, 'success');
    } catch (err: any) {
      showToast(err?.message || 'Failed to save cell edits.', 'error');
    } finally {
      setSavingEdits(false);
    }
  };

  const handleCancelRegEdits = () => {
    setEditedAdms({});
    setIsEditingCells(false);
    const targetM = month === 'Summary' ? 'December' : month;
    window.api.listFeeBillsDetailed({ month_name: targetM, session, include_left: false }).then((list) => {
      setRows(list);
    });
  };

  // Filters matching FEE REGISTER screenshot
  const [activeFilter, setActiveFilter] = useState<'active' | 'inactive' | 'all'>('active');
  const [nicFamilyFilter, setNicFamilyFilter] = useState('');
  const [fatherFilter, setFatherFilter] = useState('');
  const [nameMobileFilter, setNameMobileFilter] = useState('');
  const [admFilter, setAdmFilter] = useState('');
  const [classFilter, setClassFilter] = useState('All');
  const [sectionFilter, setSectionFilter] = useState('All');
  const [feeStatusFilter, setFeeStatusFilter] = useState('All');
  const [receivedByFilter, setReceivedByFilter] = useState('All');
  const [levelFilter, setLevelFilter] = useState('All');

  // Date range & Copy option
  const [dateFrom, setDateFrom] = useState(todayLocalIso());
  const [dateTo, setDateTo] = useState(todayLocalIso());
  const [rangeFromMonth, setRangeFromMonth] = useState<string>(() => getDefaultCurrentMonth());
  const [rangeToMonth, setRangeToMonth] = useState<string>(() => getDefaultCurrentMonth());
  const [feeCardAllData, setFeeCardAllData] = useState<Record<string, FeeBillDetailedRow[]> | null>(null);
  const [feeCardLoading, setFeeCardLoading] = useState(false);
  const [feeCardBulk, setFeeCardBulk] = useState(false);
  const [copyChoice, setCopyChoice] = useState<1 | 2 | 3 | 4>(1);

  const [printKind, setPrintKind] = useState<RegisterPrintKind>(null);
  const [paperSize, setPaperSize] = useState<PrintPaperSize>('A4 landscape');

  useEffect(() => {
    Promise.all([
      window.api.getSettings(),
      window.api.getDefineFee(),
      window.api.getFeeBillSettings(),
      window.api.listTransactions({}),
    ]).then(([st, df, fbs, txs]) => {
      if (st) {
        setSchoolInfo({
          school_name: st.school_name || 'Native School For Girls High School',
          address: st.address || '34-I A-2 Township Lahore.',
          phone: st.phone || '',
        });
      }
      if (df?.config?.bank_account_no) setBankAccountNo(df.config.bank_account_no);
      if (fbs) setBillSettings(fbs);
      setTransactions(txs || []);
    });
  }, []);

  useEffect(() => {
    const allM = [...MONTHS, ...(billSettings.custom_months || [])];
    const targetMonth = month === 'Summary' ? 'December' : month;
    const i1 = allM.indexOf(rangeFromMonth);
    const i2 = allM.indexOf(rangeToMonth);
    const spanMonths =
      i1 !== -1 && i2 !== -1 && i1 <= i2 && rangeFromMonth !== rangeToMonth
        ? allM.slice(i1, i2 + 1)
        : [targetMonth];

    if (spanMonths.length === 1) {
      window.api.listFeeBillsDetailed({ month_name: spanMonths[0], session, include_left: false }).then((list) => {
        setRows(list);
        if (list.length > 0 && selectedAdm === null) setSelectedAdm(list[0].admission_no);
      });
    } else {
      Promise.all(
        spanMonths.map((mName) => window.api.listFeeBillsDetailed({ month_name: mName, session, include_left: false }))
      ).then((lists) => {
        const mergedMap = new Map<number, FeeBillDetailedRow>();
        for (const list of lists) {
          for (const r of list) {
            const prev = mergedMap.get(r.admission_no);
            if (!prev) {
              mergedMap.set(r.admission_no, { ...r });
            } else {
              mergedMap.set(r.admission_no, {
                ...prev,
                tuition_fee: (Number(prev.tuition_fee) || 0) + (Number(r.tuition_fee) || 0),
                discount: (Number(prev.discount) || 0) + (Number(r.discount) || 0),
                other_charges: (Number(prev.other_charges) || 0) + (Number(r.other_charges) || 0),
                admission_fee: (Number(prev.admission_fee) || 0) + (Number(r.admission_fee) || 0),
                annual_exam_charges: (Number(prev.annual_exam_charges) || 0) + (Number(r.annual_exam_charges) || 0),
                annual_science_charges: (Number(prev.annual_science_charges) || 0) + (Number(r.annual_science_charges) || 0),
                arrears: Math.max(Number(prev.arrears) || 0, Number(r.arrears) || 0),
                late_fee_fine: (Number(prev.late_fee_fine) || 0) + (Number(r.late_fee_fine) || 0),
                paid_amount: (Number(prev.paid_amount) || 0) + (Number(r.paid_amount) || 0),
                balance: Math.max(0, (Number(prev.balance) || 0) + (Number(r.balance) || 0)),
              });
            }
          }
        }
        const merged = Array.from(mergedMap.values());
        setRows(merged);
        if (merged.length > 0 && selectedAdm === null) setSelectedAdm(merged[0].admission_no);
      });
    }
  }, [month, rangeFromMonth, rangeToMonth, session, billSettings.custom_months]);

  const uniqueClasses = useMemo(
    () => Array.from(new Set(rows.map((r) => r.class_name).filter(Boolean))).sort(),
    [rows]
  );

  const operators = useMemo(() => {
    const set = new Set<string>(['Admin']);
    for (const t of transactions) if (t.received_by) set.add(t.received_by);
    return Array.from(set);
  }, [transactions]);

  const freeCount = useMemo(() => rows.filter(isFullSubsidy).length, [rows]);

  const filtered = useMemo(() => {
    const nf = nicFamilyFilter.trim().toLowerCase();
    const fath = fatherFilter.trim().toLowerCase();
    const nm = nameMobileFilter.trim().toLowerCase();
    const adm = admFilter.trim();

    return rows.filter((r) => {
      const stLower = String(r.student_status || 'Active').toLowerCase();
      if (activeFilter === 'active' && stLower !== 'active') return false;
      if (activeFilter === 'inactive' && stLower === 'active') return false;
      if (nf && !(`${r.b_form_nic} ${r.family_no}`.toLowerCase().includes(nf))) return false;
      if (fath && !r.father_name.toLowerCase().includes(fath)) return false;
      if (nm && !(`${r.name} ${r.mobile} ${r.whatsapp_no}`.toLowerCase().includes(nm))) return false;
      if (adm && adm !== '0' && String(r.admission_no) !== adm) return false;
      if (classFilter !== 'All' && r.class_name !== classFilter) return false;
      if (sectionFilter !== 'All' && r.section !== sectionFilter) return false;
      if (feeStatusFilter !== 'All' && r.fee_status !== feeStatusFilter) return false;
      if (levelFilter !== 'All' && r.level !== levelFilter) return false;
      if (freeOnly && !isFullSubsidy(r)) return false;
      if (receivedByFilter !== 'All') {
        const hasOp = transactions.some((t) => t.admission_no === r.admission_no && (t.received_by || 'Admin') === receivedByFilter);
        if (!hasOp) return false;
      }
      return true;
    }).sort((a, b) => {
      const mul = sortDir === 'asc' ? 1 : -1;
      const getNum = (r: FeeBillDetailedRow, col: string) => {
        if (col === 'admission_no') return Number(r.admission_no) || 0;
        if (col === 'tuition_fee') return Number(r.tuition_fee) || 0;
        if (col === 'discount') return Math.abs(Number(r.discount) || 0);
        if (col === 'admission_fee') return Number(r.admission_fee) || 0;
        if (col === 'annual_exam_charges') return Number(r.annual_exam_charges) || 0;
        if (col === 'annual_science_charges') return Number(r.annual_science_charges) || 0;
        if (col === 'arrears') return Number(r.arrears) || 0;
        if (col === 'late_fee_fine') return Number(r.late_fee_fine) || 0;
        if (col === 'paid_amount') return Number(r.paid_amount) || 0;
        if (col === 'balance') return Math.max(0, calcBefore(r) - (Number(r.paid_amount) || 0) - (Number(r.arrears_transferred) || 0));
        return NaN;
      };
      const na = getNum(a, sortCol);
      const nb = getNum(b, sortCol);
      if (!Number.isNaN(na) && !Number.isNaN(nb)) {
        return (na - nb) * mul || (Number(a.admission_no) - Number(b.admission_no));
      }
      const getStr = (r: FeeBillDetailedRow, col: string) => {
        if (col === 'name') return String(r.name || '');
        if (col === 'class_name') return `${r.class_name || ''} ${r.section || ''}`.trim();
        if (col === 'fee_status') return String(r.fee_status || '');
        if (col === 'family_no') return String(r.family_no || '');
        if (col === 'mobile') return String(r.mobile || r.whatsapp_no || '');
        if (col === 'student_status') return String(r.student_status || 'Active');
        return String(r.admission_no || '');
      };
      const cmp = getStr(a, sortCol).localeCompare(getStr(b, sortCol), undefined, { numeric: true, sensitivity: 'base' });
      return cmp * mul || (Number(a.admission_no) - Number(b.admission_no));
    });
  }, [rows, activeFilter, nicFamilyFilter, fatherFilter, nameMobileFilter, admFilter, classFilter, sectionFilter, feeStatusFilter, levelFilter, freeOnly, receivedByFilter, transactions, sortCol, sortDir]);

  const netTotals = useMemo(
    () =>
      filtered.reduce(
        (acc, r) => {
          const b = calcBefore(r);
          const p = Number(r.paid_amount) || 0;
          const bal = Math.max(0, b - p - (Number(r.arrears_transferred) || 0));
          return {
            tuition: acc.tuition + (Number(r.tuition_fee) || 0),
            discount: acc.discount + (Number(r.discount) || 0),
            other: acc.other + (Number(r.other_charges) || 0),
            adm: acc.adm + (Number(r.admission_fee) || 0),
            exam: acc.exam + (Number(r.annual_exam_charges) || 0),
            sci: acc.sci + (Number(r.annual_science_charges) || 0),
            arrears: acc.arrears + (Number(r.arrears) || 0),
            fine: acc.fine + (Number(r.late_fee_fine) || 0),
            before: acc.before + b,
            after: acc.after + calcAfter(r),
            paid: acc.paid + p,
            bal: acc.bal + bal,
          };
        },
        { tuition: 0, discount: 0, other: 0, adm: 0, exam: 0, sci: 0, arrears: 0, fine: 0, before: 0, after: 0, paid: 0, bal: 0 }
      ),
    [filtered]
  );

  filteredRef.current = filtered;
  const recoveryPct = netTotals.before > 0 ? ((netTotals.paid / netTotals.before) * 100).toFixed(2) : '0.00';

  const selectedRow = useMemo(
    () => filtered.find((r) => r.admission_no === selectedAdm) || filtered[0] || null,
    [filtered, selectedAdm]
  );

  const dateFilteredTx = useMemo(() => {
    const allM = [...MONTHS, ...(billSettings.custom_months || [])];
    const i1 = allM.indexOf(rangeFromMonth);
    const i2 = allM.indexOf(rangeToMonth);
    const spanSet =
      i1 !== -1 && i2 !== -1 && i1 <= i2 && rangeFromMonth !== rangeToMonth
        ? new Set(allM.slice(i1, i2 + 1))
        : null;
    const adm = admFilter.trim();
    const fath = fatherFilter.trim().toLowerCase();
    const nm = nameMobileFilter.trim().toLowerCase();

    return transactions.filter((t) => {
      const iso = toIsoDate(t.pay_date);
      if (dateFrom && iso && iso < dateFrom) return false;
      if (dateTo && iso && iso > dateTo) return false;
      if (spanSet && t.month_name && !spanSet.has(t.month_name)) return false;
      if (classFilter !== 'All' && t.class_name !== classFilter) return false;
      if (sectionFilter !== 'All' && (t.section || 'A') !== sectionFilter) return false;
      if (receivedByFilter !== 'All' && (t.received_by || 'Admin') !== receivedByFilter) return false;
      if (adm && adm !== '0' && String(t.admission_no) !== adm) return false;
      if (fath && !String(t.father_name || '').toLowerCase().includes(fath)) return false;
      if (nm && !`${t.student_name || ''} ${t.mobile || ''}`.toLowerCase().includes(nm)) return false;
      return true;
    });
  }, [transactions, dateFrom, dateTo, rangeFromMonth, rangeToMonth, billSettings.custom_months, classFilter, sectionFilter, receivedByFilter, admFilter, fatherFilter, nameMobileFilter]);

  const txByAdmMonth = useMemo(() => {
    const map = new Map<string, FeeTransaction[]>();
    for (const tx of transactions) {
      const key = `${tx.admission_no}__${tx.month_name}`;
      let list = map.get(key);
      if (!list) {
        list = [];
        map.set(key, list);
      }
      list.push(tx);
    }
    return map;
  }, [transactions]);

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

  const exportExcel = () => {
    const headers = [
      'Sr.#', 'Admission No.', 'Student Name', 'Class', 'Tuition Fee', 'Discount',
      'Other', 'Admission Fee', 'Annual Exam', 'Annual Science', 'Arrears', 'Late Fine',
      'Total Received', 'Balance', 'Fee Status', 'Family No.',
    ];
    const lines = [headers.join(',')];
    filtered.forEach((r, idx) => {
      const b = calcBefore(r);
      const p = Number(r.paid_amount) || 0;
      const bal = Math.max(0, b - p - (Number(r.arrears_transferred) || 0));
      lines.push([
        idx + 1, r.admission_no, r.name, `${r.class_name} ${r.section}`,
        r.tuition_fee, Math.abs(Number(r.discount) || 0), r.other_charges, r.admission_fee,
        r.annual_exam_charges, r.annual_science_charges, r.arrears, r.late_fee_fine,
        p, bal, r.fee_status, r.family_no,
      ].map((v) => `"${String(v ?? '').replace(/"/g, '""')}"`).join(','));
    });
    const blob = new Blob([lines.join('\n')], { type: 'application/vnd.ms-excel' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `fee_register_${month}_${session}.xls`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const openFeeCard11x8 = async () => {
    setFeeCardLoading(true);
    setPaperSize('A4 landscape');
    setPrintKind({ kind: 'fee_card' });
    try {
      const lists = await Promise.all(
        MONTHS.map((mName) => window.api.listFeeBillsDetailed({ month_name: mName, session, include_left: false }))
      );
      const map: Record<string, FeeBillDetailedRow[]> = {};
      MONTHS.forEach((mName, idx) => {
        map[mName] = lists[idx] || [];
      });
      setFeeCardAllData(map);
    } finally {
      setFeeCardLoading(false);
    }
  };

  // Delegate Voucher directly to FeeBillPrintView
  if (printKind && printKind.kind === 'voucher') {
    const pType: BillPrintType = printKind.copyType;
    return (
      <FeeBillPrintView
        printType={pType}
        month={month === 'Summary' ? 'December' : month}
        session={session}
        schoolName={schoolInfo.school_name}
        schoolAddress={schoolInfo.address}
        schoolPhone={schoolInfo.phone}
        bankAccountNo={bankAccountNo}
        secondaryBankText={billSettings.secondary_bank_text}
        expiryDate={billSettings.expiry_date}
        settings={billSettings}
        rows={filtered}
        activeRow={selectedRow}
        bulkRows={printKind.kind === 'voucher' ? filtered : undefined}
        onClose={() => setPrintKind(null)}
      />
    );
  }

  if (printKind) {
    const activeMonth = month === 'Summary' ? 'December' : month;
    const kindLabels: Record<string, string> = {
      family_wise: 'Family-Wise Fee Report',
      head_wise: 'Head-Wise Fee Register',
      fee_card: 'Fee Card',
      daywise: 'Day-Wise Fee Collection',
      register_full: 'Fee Register',
      income_report: 'Income Report',
      monthly_fee_detail: 'Monthly Fee Detail',
      classwise_summary: 'Class-Wise Fee Summary',
      monthly_fee_compact: 'Compact Fee Register',
    };
    const kindLabel = kindLabels[printKind.kind] || 'Fee Register';
    const classLabel =
      classFilter && classFilter !== 'All'
        ? `${classFilter}${sectionFilter && sectionFilter !== 'All' ? ` ${sectionFilter}` : ''}`
        : 'All Classes';
    const pdfDocTitle =
      printKind.kind === 'fee_card' && selectedRow
        ? buildStudentDocTitle(selectedRow, `${kindLabel} (${activeMonth} ${session})`)
        : filtered.length === 1
          ? buildStudentDocTitle(filtered[0], `${kindLabel} (${activeMonth} ${session})`)
          : `${classLabel} - ${kindLabel} (${activeMonth} ${session})`;
    return (
      <div className="space-y-3 p-3 bg-slate-100 h-full overflow-y-auto print:h-auto print:overflow-visible print:p-0 print:bg-white">
        <PageSetupBar
          title={`${kindLabel} — ${classLabel} — ${activeMonth} ${session}`}
          documentTitle={pdfDocTitle}
          defaultSize={paperSize}
          onSizeChange={setPaperSize}
          onClose={() => setPrintKind(null)}
        />

        {/* Print Family No. (Grouped by Family with Father Name, Family No., Mobile & Family Total) */}
        {printKind.kind === 'family_wise' && (() => {
          const byFamily = new Map<string, FeeBillDetailedRow[]>();
          for (const r of filtered) {
            const fk = String(r.family_no || '').trim() || String(r.admission_no);
            if (!byFamily.has(fk)) byFamily.set(fk, []);
            byFamily.get(fk)!.push(r);
          }
          const famGroups = Array.from(byFamily.entries())
            .sort((a, b) => a[0].localeCompare(b[0], undefined, { numeric: true }))
            .map(([k, arr]) => [k, [...arr].sort((a, b) => Number(a.admission_no) - Number(b.admission_no))] as [string, FeeBillDetailedRow[]]);
          const issuedStr = new Date().toLocaleString('en-US', {
            weekday: 'long', year: 'numeric', month: 'long', day: 'numeric',
            hour: 'numeric', minute: '2-digit', second: '2-digit', hour12: true,
          });
          const monthLabel = rangeFromMonth === rangeToMonth ? activeMonth : `${rangeFromMonth} to ${rangeToMonth}`;
          let srCounter = 0;

          return (
            <div className="print-sheet bg-white mx-auto p-4 border border-slate-300 shadow-sm text-black text-[10px]" style={{ maxWidth: '1080px' }}>
              <div className="flex items-start justify-between gap-3 mb-2">
                <img src="/api/asset/mono.jpg" alt="" className="w-12 h-12 object-contain shrink-0" onError={(e) => { (e.target as HTMLImageElement).style.display = 'none'; }} />
                <div className="flex-1 text-center leading-tight">
                  <div className="text-base font-bold">{schoolInfo.school_name}</div>
                  <div className="text-[11px] font-semibold">{schoolInfo.address}</div>
                  <div className="text-[10px] font-bold">{bankAccountNo}</div>
                </div>
                <div className="text-[10px] font-bold shrink-0">Page 1</div>
              </div>

              <div className="flex items-center justify-between mb-1">
                <span className="inline-block bg-black text-white font-bold px-2 py-0.5 text-[10px]">
                  Month/Term: {monthLabel}
                </span>
                <span className="text-[9px] font-semibold">
                  Issued Date &amp; time: {issuedStr}
                </span>
              </div>

              <table className="w-full border-collapse border border-black text-[8.5px]">
                <thead>
                  <tr className="bg-white font-bold">
                    <th className="border border-black p-1">Sr.<br />No.</th>
                    <th className="border border-black p-1">Admiss<br />ion No.</th>
                    <th className="border border-black p-1 text-left">Student's Name</th>
                    <th className="border border-black p-1">Class</th>
                    <th className="border border-black p-1 text-right">Tuition<br />Fee</th>
                    <th className="border border-black p-1 text-right">Discount/<br />Subs</th>
                    <th className="border border-black p-1"></th>
                    <th className="border border-black p-1 text-right">Admiss<br />ion Fee</th>
                    <th className="border border-black p-1 text-right">Annual<br />Exam</th>
                    <th className="border border-black p-1 text-right">Annual<br />Science</th>
                    <th className="border border-black p-1 text-right">Arrears</th>
                    <th className="border border-black p-1 text-right">Late Fee Fine</th>
                    <th className="border border-black p-1 text-right">Total</th>
                    <th className="border border-black p-1 text-right">Add.<br />15% VAT</th>
                    <th className="border border-black p-1 text-right">Total<br />Payable</th>
                    <th className="border border-black p-1 text-right">Total<br />Received</th>
                    <th className="border border-black p-1 text-right">Balance</th>
                    <th className="border border-black p-1">Slip No.</th>
                    <th className="border border-black p-1 text-center">Paid<br />Date</th>
                  </tr>
                </thead>
                <tbody>
                  {famGroups.map(([famNo, list]) => {
                    const head = list[0];
                    let ft = 0, fd = 0, fo = 0, fa = 0, fe = 0, fs = 0, farr = 0, ff = 0, ftot = 0, frec = 0, fbal = 0;
                    return (
                      <React.Fragment key={famNo}>
                        <tr>
                          <td colSpan={19} className="border border-black p-0.5 bg-white">
                            <span className="inline-block bg-black text-white font-bold px-2 py-0.5 text-[9.5px]">
                              Father's Name: {head.father_name || 'N/A'} &nbsp; Family No. {famNo} &nbsp; Mobile No. {head.mobile || head.whatsapp_no || ''}
                            </span>
                          </td>
                        </tr>
                        {list.map((r) => {
                          srCounter++;
                          const t = Number(r.tuition_fee) || 0;
                          const d = Number(r.discount) || 0;
                          const o = Number(r.other_charges) || 0;
                          const a = Number(r.admission_fee) || 0;
                          const ex = Number(r.annual_exam_charges) || 0;
                          const sc = Number(r.annual_science_charges) || 0;
                          const arr = Number(r.arrears) || 0;
                          const f = Number(r.late_fee_fine) || 0;
                          const tot = calcBefore(r);
                          const rec = Number(r.paid_amount) || 0;
                          const bal = Math.max(0, tot - rec);
                          ft += t; fd += d; fo += o; fa += a; fe += ex; fs += sc; farr += arr; ff += f; ftot += tot; frec += rec; fbal += bal;

                          const stuTxs = txByAdmMonth.get(`${r.admission_no}__${activeMonth}`) || [];
                          const lastTx = stuTxs.length > 0 ? stuTxs[stuTxs.length - 1] : null;
                          const slipNo = lastTx?.invoice_id || '';
                          const pDate = lastTx?.pay_date ? (() => {
                            const iso = toIsoDate(lastTx.pay_date);
                            const pts = iso.split('-');
                            if (pts.length === 3) {
                              const dt = new Date(Number(pts[0]), Number(pts[1]) - 1, Number(pts[2]));
                              return dt.toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: '2-digit' }).replace(/ /g, '-');
                            }
                            return lastTx.pay_date;
                          })() : '';

                          return (
                            <tr key={r.admission_no}>
                              <td className="border border-black p-1 text-center font-bold">{srCounter}</td>
                              <td className="border border-black p-1 text-right font-mono">{r.admission_no}</td>
                              <td className="border border-black p-1 font-semibold">{r.name}</td>
                              <td className="border border-black p-1">{r.class_name} {r.section}</td>
                              <td className="border border-black p-1 text-right font-mono">{t || ''}</td>
                              <td className="border border-black p-1 text-right font-mono text-red-700">{d ? Math.abs(d) : ''}</td>
                              <td className="border border-black p-1 text-right font-mono">{o || ''}</td>
                              <td className="border border-black p-1 text-right font-mono">{a || ''}</td>
                              <td className="border border-black p-1 text-right font-mono">{ex || ''}</td>
                              <td className="border border-black p-1 text-right font-mono">{sc || ''}</td>
                              <td className="border border-black p-1 text-right font-mono">{arr || ''}</td>
                              <td className="border border-black p-1 text-right font-mono">{f || ''}</td>
                              <td className="border border-black p-1 text-right font-mono">{tot}</td>
                              <td className="border border-black p-1 text-right font-mono">0.00</td>
                              <td className="border border-black p-1 text-right font-mono">{tot.toFixed(2)}</td>
                              <td className="border border-black p-1 text-right font-mono">{rec.toFixed(2)}</td>
                              <td className="border border-black p-1 text-right font-mono">{bal.toFixed(2)}</td>
                              <td className="border border-black p-1 font-mono text-[8px]">{slipNo}</td>
                              <td className="border border-black p-1 text-center font-mono text-[8px]">{pDate}</td>
                            </tr>
                          );
                        })}
                        <tr className="font-bold bg-slate-200">
                          <td colSpan={4} className="border border-black p-1 text-center">Total</td>
                          <td className="border border-black p-1 text-right font-mono">{ft || ''}</td>
                          <td className="border border-black p-1 text-right font-mono text-red-700">{fd ? Math.abs(fd) : ''}</td>
                          <td className="border border-black p-1 text-right font-mono">{fo || ''}</td>
                          <td className="border border-black p-1 text-right font-mono">{fa || ''}</td>
                          <td className="border border-black p-1 text-right font-mono">{fe || ''}</td>
                          <td className="border border-black p-1 text-right font-mono">{fs || ''}</td>
                          <td className="border border-black p-1 text-right font-mono">{farr || ''}</td>
                          <td className="border border-black p-1 text-right font-mono">{ff || ''}</td>
                          <td className="border border-black p-1 text-right font-mono">{ftot}</td>
                          <td className="border border-black p-1 text-right font-mono">0.00</td>
                          <td className="border border-black p-1 text-right font-mono">{ftot.toFixed(2)}</td>
                          <td className="border border-black p-1 text-right font-mono">{frec.toFixed(2)}</td>
                          <td className="border border-black p-1 text-right font-mono">{fbal.toFixed(2)}</td>
                          <td colSpan={2} className="border border-black p-1"></td>
                        </tr>
                      </React.Fragment>
                    );
                  })}
                  <tr className="font-extrabold bg-slate-300 text-black text-[10px]">
                    <td colSpan={4} className="border-2 border-black p-1.5 text-center uppercase">
                      Grand Total / Net Total (All {filtered.length} Students)
                    </td>
                    <td className="border-2 border-black p-1.5 text-right font-mono">{netTotals.tuition.toLocaleString()}</td>
                    <td className="border-2 border-black p-1.5 text-right font-mono text-red-800">{Math.abs(netTotals.discount).toLocaleString()}</td>
                    <td className="border-2 border-black p-1.5 text-right font-mono">{netTotals.other ? netTotals.other.toLocaleString() : ''}</td>
                    <td className="border-2 border-black p-1.5 text-right font-mono">{netTotals.adm ? netTotals.adm.toLocaleString() : ''}</td>
                    <td className="border-2 border-black p-1.5 text-right font-mono">{netTotals.exam ? netTotals.exam.toLocaleString() : ''}</td>
                    <td className="border-2 border-black p-1.5 text-right font-mono">{netTotals.sci ? netTotals.sci.toLocaleString() : ''}</td>
                    <td className="border-2 border-black p-1.5 text-right font-mono">{netTotals.arrears ? netTotals.arrears.toLocaleString() : ''}</td>
                    <td className="border-2 border-black p-1.5 text-right font-mono">{netTotals.fine ? netTotals.fine.toLocaleString() : ''}</td>
                    <td className="border-2 border-black p-1.5 text-right font-mono">{netTotals.before.toLocaleString()}</td>
                    <td className="border-2 border-black p-1.5 text-right font-mono">0.00</td>
                    <td className="border-2 border-black p-1.5 text-right font-mono">{netTotals.before.toFixed(2)}</td>
                    <td className="border-2 border-black p-1.5 text-right font-mono">{netTotals.paid.toFixed(2)}</td>
                    <td className="border-2 border-black p-1.5 text-right font-mono">{netTotals.bal.toFixed(2)}</td>
                    <td colSpan={2} className="border-2 border-black p-1.5"></td>
                  </tr>
                </tbody>
              </table>
              <div className="flex justify-end mt-6 pr-6">
                <OfficialSignature role="principal" label="Principal's Signature" showStamp />
              </div>
            </div>
          );
        })()}

        {/* Print Head Wise (Fee detail of Month, Session — grouped by Class) */}
        {printKind.kind === 'head_wise' && (() => {
          const byClass = new Map<string, FeeBillDetailedRow[]>();
          for (const r of filtered) {
            const k = `${r.class_name} ${r.section}`.trim() || 'Unassigned';
            if (!byClass.has(k)) byClass.set(k, []);
            byClass.get(k)!.push(r);
          }
          const classGroups = Array.from(byClass.entries())
            .sort((a, b) => compareAcademicClassNames(a[0], b[0]))
            .map(([k, arr]) => [k, [...arr].sort((a, b) => Number(a.admission_no) - Number(b.admission_no))] as [string, FeeBillDetailedRow[]]);
          const issuedStr = new Date().toLocaleString('en-US', {
            weekday: 'long', year: 'numeric', month: 'long', day: 'numeric',
            hour: 'numeric', minute: '2-digit', second: '2-digit', hour12: true,
          });
          const monthLabel = rangeFromMonth === rangeToMonth ? activeMonth : `${rangeFromMonth} to ${rangeToMonth}`;

          return (
            <div className="print-sheet bg-white mx-auto p-4 border border-slate-300 shadow-sm text-black text-[10px]" style={{ maxWidth: '1050px' }}>
              <div className="flex items-start justify-between gap-3 mb-2">
                <img src="/api/asset/mono.jpg" alt="" className="w-12 h-12 object-contain shrink-0" onError={(e) => { (e.target as HTMLImageElement).style.display = 'none'; }} />
                <div className="flex-1 text-center leading-tight">
                  <div className="text-base font-bold">{schoolInfo.school_name}</div>
                  <div className="text-[11px] font-semibold">{schoolInfo.address}</div>
                  <div className="text-[11px] font-bold mt-0.5">Fee detail of {monthLabel}, {session}</div>
                </div>
                <div className="text-[10px] font-bold shrink-0">Page 1</div>
              </div>

              <div className="space-y-3">
                {classGroups.map(([clsName, list], clsIdx) => {
                  const isLastClass = clsIdx === classGroups.length - 1;
                  let st = 0, sd = 0, so = 0, sa = 0, se = 0, ss = 0, sarr = 0, sf = 0, sb = 0, saft = 0, sp = 0;
                  return (
                    <div key={clsName}>
                      <div className="flex items-center justify-between mb-0.5">
                        <span className="inline-block bg-black text-white font-bold px-2 py-0.5 text-[10px]">
                          Class: {clsName}
                        </span>
                        <span className="text-[9px] font-semibold">
                          Issued Date &amp; time: {issuedStr}
                        </span>
                      </div>
                      <table className="w-full border-collapse border border-black text-[8.5px]">
                        <thead>
                          <tr className="bg-white font-bold">
                            <th className="border border-black p-1">Sr.<br />No.</th>
                            <th className="border border-black p-1">Admiss<br />ion No.</th>
                            <th className="border border-black p-1 text-left">Student's Name</th>
                            <th className="border border-black p-1 text-right">Tuition<br />Fee</th>
                            <th className="border border-black p-1 text-right">Discount/<br />Subsidy</th>
                            <th className="border border-black p-1 text-right"></th>
                            <th className="border border-black p-1 text-right">Admission<br />Fee</th>
                            <th className="border border-black p-1 text-right">Annual<br />Exam</th>
                            <th className="border border-black p-1 text-right">Annual<br />Science</th>
                            <th className="border border-black p-1 text-right">Arrears</th>
                            <th className="border border-black p-1 text-right">Late Fee<br />Fine</th>
                            <th className="border border-black p-1 text-right">Payable before<br />Due Date</th>
                            <th className="border border-black p-1 text-right">Payable after<br />Due Date</th>
                            <th className="border border-black p-1 text-right">Total Paid</th>
                            <th className="border border-black p-1 text-center">Paid<br />Date</th>
                            <th className="border border-black p-1">Category</th>
                          </tr>
                        </thead>
                        <tbody>
                          {list.map((r, idx) => {
                            const t = Number(r.tuition_fee) || 0;
                            const d = Number(r.discount) || 0;
                            const o = Number(r.other_charges) || 0;
                            const a = Number(r.admission_fee) || 0;
                            const ex = Number(r.annual_exam_charges) || 0;
                            const sc = Number(r.annual_science_charges) || 0;
                            const arr = Number(r.arrears) || 0;
                            const f = Number(r.late_fee_fine) || 0;
                            const bef = calcBefore(r);
                            const aft = calcAfter(r);
                            const p = Number(r.paid_amount) || 0;
                            st += t; sd += d; so += o; sa += a; se += ex; ss += sc; sarr += arr; sf += f; sb += bef; saft += aft; sp += p;

                            const stuTxs = txByAdmMonth.get(`${r.admission_no}__${activeMonth}`) || [];
                            const lastTx = stuTxs.length > 0 ? stuTxs[stuTxs.length - 1] : null;
                            const pDate = lastTx?.pay_date ? (() => {
                              const iso = toIsoDate(lastTx.pay_date);
                              const pts = iso.split('-');
                              return pts.length === 3 ? `${pts[2]}/${pts[1]}/${pts[0].slice(2)}` : lastTx.pay_date;
                            })() : '';

                            return (
                              <tr key={r.admission_no}>
                                <td className="border border-black p-1 text-center">{idx + 1}</td>
                                <td className="border border-black p-1 text-right font-mono">{r.admission_no}</td>
                                <td className="border border-black p-1 font-semibold uppercase">
                                  {r.name} {r.father_name ? `S/D/O ${r.father_name}` : ''}
                                </td>
                                <td className="border border-black p-1 text-right font-mono">{t || ''}</td>
                                <td className="border border-black p-1 text-right font-mono text-red-700">{d ? Math.abs(d) : ''}</td>
                                <td className="border border-black p-1 text-right font-mono">{o || ''}</td>
                                <td className="border border-black p-1 text-right font-mono">{a || ''}</td>
                                <td className="border border-black p-1 text-right font-mono">{ex || ''}</td>
                                <td className="border border-black p-1 text-right font-mono">{sc || ''}</td>
                                <td className="border border-black p-1 text-right font-mono">{arr || ''}</td>
                                <td className="border border-black p-1 text-right font-mono">{f || ''}</td>
                                <td className="border border-black p-1 text-right font-mono">{bef || ''}</td>
                                <td className="border border-black p-1 text-right font-mono">{aft || ''}</td>
                                <td className="border border-black p-1 text-right font-mono font-bold">{p || ''}</td>
                                <td className="border border-black p-1 text-center font-mono">{pDate}</td>
                                <td className="border border-black p-1">{r.fee_status || 'Full'}</td>
                              </tr>
                            );
                          })}
                          <tr className="font-bold bg-slate-200">
                            <td colSpan={3} className="border border-black p-1 text-center">Total</td>
                            <td className="border border-black p-1 text-right font-mono">{st || ''}</td>
                            <td className="border border-black p-1 text-right font-mono text-red-700">{sd ? Math.abs(sd) : ''}</td>
                            <td className="border border-black p-1 text-right font-mono">{so || ''}</td>
                            <td className="border border-black p-1 text-right font-mono">{sa || ''}</td>
                            <td className="border border-black p-1 text-right font-mono">{se || ''}</td>
                            <td className="border border-black p-1 text-right font-mono">{ss || ''}</td>
                            <td className="border border-black p-1 text-right font-mono">{sarr || ''}</td>
                            <td className="border border-black p-1 text-right font-mono">{sf || ''}</td>
                            <td className="border border-black p-1 text-right font-mono">{sb || ''}</td>
                            <td className="border border-black p-1 text-right font-mono">{saft || ''}</td>
                            <td className="border border-black p-1 text-right font-mono">{sp || ''}</td>
                            <td colSpan={2} className="border border-black p-1"></td>
                          </tr>
                          {isLastClass && (
                            <tr className="font-extrabold bg-slate-300 text-black text-[9.5px]">
                              <td colSpan={3} className="border-2 border-black p-1.5 text-center uppercase">
                                Grand Total / Net Total (All {filtered.length} Students)
                              </td>
                              <td className="border-2 border-black p-1.5 text-right font-mono">{netTotals.tuition.toLocaleString()}</td>
                              <td className="border-2 border-black p-1.5 text-right font-mono text-red-800">{Math.abs(netTotals.discount).toLocaleString()}</td>
                              <td className="border-2 border-black p-1.5 text-right font-mono">{netTotals.other ? netTotals.other.toLocaleString() : ''}</td>
                              <td className="border-2 border-black p-1.5 text-right font-mono">{netTotals.adm ? netTotals.adm.toLocaleString() : ''}</td>
                              <td className="border-2 border-black p-1.5 text-right font-mono">{netTotals.exam ? netTotals.exam.toLocaleString() : ''}</td>
                              <td className="border-2 border-black p-1.5 text-right font-mono">{netTotals.sci ? netTotals.sci.toLocaleString() : ''}</td>
                              <td className="border-2 border-black p-1.5 text-right font-mono">{netTotals.arrears ? netTotals.arrears.toLocaleString() : ''}</td>
                              <td className="border-2 border-black p-1.5 text-right font-mono">{netTotals.fine ? netTotals.fine.toLocaleString() : ''}</td>
                              <td className="border-2 border-black p-1.5 text-right font-mono">{netTotals.before.toLocaleString()}</td>
                              <td className="border-2 border-black p-1.5 text-right font-mono">{netTotals.after.toLocaleString()}</td>
                              <td className="border-2 border-black p-1.5 text-right font-mono">{netTotals.paid.toLocaleString()}</td>
                              <td colSpan={2} className="border-2 border-black p-1.5"></td>
                            </tr>
                          )}
                        </tbody>
                      </table>
                    </div>
                  );
                })}
              </div>
              <div className="flex justify-end mt-6 pr-6">
                <OfficialSignature role="principal" label="Principal's Signature" showStamp />
              </div>
            </div>
          );
        })()}

        {/* Print Fee Card (11x8 inches — 12-Month Student Ledger Card) */}
        {printKind.kind === 'fee_card' && (() => {
          const targets = feeCardBulk ? filtered : (selectedRow ? [selectedRow] : filtered.slice(0, 1));
          const nowStr = new Date().toLocaleString('en-US', {
            weekday: 'long', year: 'numeric', month: 'long', day: 'numeric',
            hour: 'numeric', minute: '2-digit', second: '2-digit', hour12: true,
          });
          return (
            <div className="space-y-4">
              <div className="max-w-[1050px] mx-auto bg-white border border-slate-300 rounded-xl px-4 py-2 flex flex-wrap items-center justify-between gap-2 text-xs no-print">
                <span className="font-bold text-slate-700">
                  {feeCardLoading ? 'Loading 12-month fee card data...' : `Showing ${targets.length} Fee Card(s) (11 × 8 inches Landscape)`}
                </span>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setFeeCardBulk(false)}
                    className={`px-3 py-1 rounded-lg font-bold border ${!feeCardBulk ? 'bg-indigo-600 text-white border-indigo-600' : 'bg-white text-slate-700 border-slate-300'}`}
                  >
                    Selected Student Only
                  </button>
                  <button
                    type="button"
                    onClick={() => setFeeCardBulk(true)}
                    className={`px-3 py-1 rounded-lg font-bold border ${feeCardBulk ? 'bg-indigo-600 text-white border-indigo-600' : 'bg-white text-slate-700 border-slate-300'}`}
                  >
                    All Filtered ({filtered.length})
                  </button>
                </div>
              </div>

              {targets.map((stu, sIdx) => {
                let sumTuition = 0, sumDisc = 0, sumOther = 0, sumAdm = 0, sumExam = 0, sumSci = 0, sumPaid = 0;
                const monthRows = MONTHS.map((mName) => {
                  const row = feeCardAllData?.[mName]?.find((r) => r.admission_no === stu.admission_no);
                  const t = row ? Number(row.tuition_fee) || 0 : 0;
                  const d = row ? Number(row.discount) || 0 : 0;
                  const o = row ? Number(row.other_charges) || 0 : 0;
                  const a = row ? Number(row.admission_fee) || 0 : 0;
                  const ex = row ? Number(row.annual_exam_charges) || 0 : 0;
                  const sc = row ? Number(row.annual_science_charges) || 0 : 0;
                  const arr = row ? Number(row.arrears) || 0 : 0;
                  const fine = row ? Number(row.late_fee_fine) || 0 : 0;
                  const due = row ? Math.max(0, t + d + o + a + ex + sc + arr) : 0;
                  const paid = row ? Number(row.paid_amount) || 0 : 0;
                  const bal = row ? Math.max(0, due - paid) : 0;
                  const stuTxs = txByAdmMonth.get(`${stu.admission_no}__${mName}`) || [];
                  const lastTx = stuTxs.length > 0 ? stuTxs[stuTxs.length - 1] : null;
                  const recDate = lastTx?.pay_date ? (() => {
                    const iso = toIsoDate(lastTx.pay_date);
                    const p = iso.split('-');
                    return p.length === 3 ? `${p[2]}/${p[1]}/${p[0].slice(2)}` : lastTx.pay_date;
                  })() : '/  /';

                  sumTuition += t;
                  sumDisc += d;
                  sumOther += o;
                  sumAdm += a;
                  sumExam += ex;
                  sumSci += sc;
                  sumPaid += paid;

                  return { mName, hasRow: !!row, t, d, o, a, ex, sc, arr, fine, due, paid, bal, recDate };
                });

                return (
                  <div
                    key={stu.admission_no}
                    className="print-sheet bg-white mx-auto p-5 border border-slate-300 shadow-sm text-black text-[10px] relative overflow-hidden"
                    style={{
                      maxWidth: '1050px',
                      pageBreakAfter: sIdx < targets.length - 1 ? 'always' : 'auto',
                    }}
                  >
                    {/* Header */}
                    <div className="flex items-start justify-between gap-3 mb-2">
                      <img src="/api/asset/mono.jpg" alt="" className="w-12 h-12 object-contain shrink-0" onError={(e) => { (e.target as HTMLImageElement).style.display = 'none'; }} />
                      <div className="flex-1 text-center leading-tight">
                        <div className="text-base font-bold">{schoolInfo.school_name}</div>
                        <div className="text-[11px] font-semibold">{schoolInfo.address}</div>
                        <div className="text-[10px] font-bold">{bankAccountNo}</div>
                        <div className="text-xs font-extrabold italic underline mt-0.5">Fee Card {session}</div>
                      </div>
                      <div className="w-12 shrink-0" />
                    </div>

                    {/* Student Info Strip */}
                    <div className="grid grid-cols-12 border border-black text-[10px] font-bold bg-white mb-0">
                      <div className="col-span-4 border-r border-black px-2 py-1">
                        Students Name: <span className="font-extrabold">{stu.name}</span>
                      </div>
                      <div className="col-span-3 border-r border-black px-2 py-1">
                        Father Name: <span className="font-extrabold">{stu.father_name}</span>
                      </div>
                      <div className="col-span-2 border-r border-black px-2 py-1">
                        Admission No. <span className="font-mono font-extrabold">{stu.admission_no}</span>
                      </div>
                      <div className="col-span-1 border-r border-black px-2 py-1 text-center">
                        Family No.<br /><span className="font-mono">{stu.family_no || stu.admission_no}</span>
                      </div>
                      <div className="col-span-2 px-2 py-1">
                        Class: <span className="font-extrabold">{stu.class_name} {stu.section}</span>
                      </div>
                    </div>

                    {/* 12-Month Table with subtle center watermark */}
                    <div className="relative">
                      <img
                        src="/api/asset/mono.jpg"
                        alt=""
                        className="pointer-events-none select-none absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 w-32 h-32 object-contain opacity-10"
                        onError={(e) => { (e.target as HTMLImageElement).style.display = 'none'; }}
                      />
                      <table className="w-full border-collapse border border-black text-[9.5px] relative z-10">
                        <thead>
                          <tr className="bg-white font-bold">
                            <th className="border border-black p-1 text-left">Months/<br />Installment</th>
                            <th className="border border-black p-1 text-right">Tuition<br />Fee</th>
                            <th className="border border-black p-1 text-right">Discount/<br />Subsidy</th>
                            <th className="border border-black p-1 text-right">Other</th>
                            <th className="border border-black p-1 text-right">Admission<br />Fee</th>
                            <th className="border border-black p-1 text-right">Annual<br />Exam</th>
                            <th className="border border-black p-1 text-right">Annual<br />Science</th>
                            <th className="border border-black p-1 text-right">Arrears</th>
                            <th className="border border-black p-1 text-right">Late Fee<br />Fine</th>
                            <th className="border border-black p-1 text-right">Total Due</th>
                            <th className="border border-black p-1 text-right">Paid before<br />due date</th>
                            <th className="border border-black p-1 text-right">Paid after<br />due date</th>
                            <th className="border border-black p-1 text-right">Total Paid</th>
                            <th className="border border-black p-1 text-right">Balance</th>
                            <th className="border border-black p-1 text-center">Received<br />Date</th>
                          </tr>
                        </thead>
                        <tbody>
                          {monthRows.map((mr) => (
                            <tr key={mr.mName}>
                              <td className="border border-black p-1 font-bold">{mr.mName}</td>
                              <td className="border border-black p-1 text-right font-mono">{mr.t || ''}</td>
                              <td className="border border-black p-1 text-right font-mono text-red-700">{mr.d ? Math.abs(mr.d) : ''}</td>
                              <td className="border border-black p-1 text-right font-mono">{mr.o || ''}</td>
                              <td className="border border-black p-1 text-right font-mono">{mr.a || ''}</td>
                              <td className="border border-black p-1 text-right font-mono">{mr.ex || ''}</td>
                              <td className="border border-black p-1 text-right font-mono">{mr.sc || ''}</td>
                              <td className="border border-black p-1 text-right font-mono">{mr.arr || ''}</td>
                              <td className="border border-black p-1 text-right font-mono">{mr.fine || ''}</td>
                              <td className="border border-black p-1 text-right font-mono font-bold">{mr.due || ''}</td>
                              <td className="border border-black p-1 text-right font-mono">{mr.paid || ''}</td>
                              <td className="border border-black p-1 text-right font-mono"></td>
                              <td className="border border-black p-1 text-right font-mono font-bold">{mr.paid || ''}</td>
                              <td className="border border-black p-1 text-right font-mono font-bold">{mr.bal || ''}</td>
                              <td className="border border-black p-1 text-center font-mono text-[8.5px]">{mr.recDate}</td>
                            </tr>
                          ))}
                          <tr className="font-extrabold bg-slate-100">
                            <td className="border border-black p-1 text-center">Net Total</td>
                            <td className="border border-black p-1 text-right font-mono">{sumTuition || ''}</td>
                            <td className="border border-black p-1 text-right font-mono text-red-700">{sumDisc ? Math.abs(sumDisc) : ''}</td>
                            <td className="border border-black p-1 text-right font-mono">{sumOther || ''}</td>
                            <td className="border border-black p-1 text-right font-mono">{sumAdm || ''}</td>
                            <td className="border border-black p-1 text-right font-mono">{sumExam || ''}</td>
                            <td className="border border-black p-1 text-right font-mono">{sumSci || ''}</td>
                            <td className="border border-black p-1" colSpan={5}></td>
                            <td className="border border-black p-1 text-right font-mono">{sumPaid || ''}</td>
                            <td className="border border-black p-1" colSpan={2}></td>
                          </tr>
                        </tbody>
                      </table>
                    </div>

                    {/* Footer */}
                    <div className="flex items-end justify-between mt-3 text-[9.5px]">
                      <div>
                        <span className="font-bold">Issue Date &amp; time:</span>{' '}
                        <span className="font-mono">{nowStr}</span>
                      </div>
                      <OfficialSignature role="accountant" />
                    </div>
                  </div>
                );
              })}
            </div>
          );
        })()}

        {/* Print daywise (frame_296: Fee Recovery of Month Session) */}
        {printKind.kind === 'daywise' && (() => {
          const byDate = new Map<string, FeeTransaction[]>();
          for (const t of dateFilteredTx) {
            if (!byDate.has(t.pay_date)) byDate.set(t.pay_date, []);
            byDate.get(t.pay_date)!.push(t);
          }
          const billMap = new Map(rows.map((r) => [r.admission_no, r]));
          let netArr = 0, netBefore = 0, netAfter = 0, netRec = 0, netBal = 0;

          return (
            <div className="print-sheet bg-white mx-auto p-4 border border-slate-300 shadow-sm text-black text-[10px]" style={{ maxWidth: paperSize.includes('landscape') ? '1050px' : '780px' }}>
              <div className="flex items-start justify-between gap-3 mb-2">
                <img src="/api/asset/mono.jpg" alt="" className="w-12 h-12 object-contain shrink-0" onError={(e) => { (e.target as HTMLImageElement).style.display = 'none'; }} />
                <div className="flex-1 text-center leading-tight">
                  <div className="text-base font-bold">{schoolInfo.school_name}</div>
                  <div className="text-[11px] font-semibold">{schoolInfo.address}</div>
                  <div className="text-[10px] font-bold">{bankAccountNo}</div>
                  <div className="text-[11px] font-bold mt-0.5">Fee Recovery of {activeMonth} {session}</div>
                </div>
                <div className="text-[10px] font-bold shrink-0">Page 1</div>
              </div>

              <table className="w-full border-collapse border border-black text-[9.5px]">
                <thead>
                  <tr className="bg-white font-bold">
                    <th className="border border-black p-1">Sr.<br />No.</th>
                    <th className="border border-black p-1">Admission</th>
                    <th className="border border-black p-1 text-left">Student's Name</th>
                    <th className="border border-black p-1">Class</th>
                    <th className="border border-black p-1 text-right">Arrears</th>
                    <th className="border border-black p-1 text-right">Late Fee<br />Fine</th>
                    <th className="border border-black p-1 text-right">Payable<br />before</th>
                    <th className="border border-black p-1 text-right">Payable<br />after</th>
                    <th className="border border-black p-1 text-right">Total<br />Received</th>
                    <th className="border border-black p-1 text-right">Balance</th>
                    <th className="border border-black p-1">Challan<br />No.</th>
                    <th className="border border-black p-1">Received<br />by</th>
                  </tr>
                </thead>
                <tbody>
                  {Array.from(byDate.entries()).map(([dKey, list]) => {
                    let dArr = 0, dBefore = 0, dAfter = 0, dRec = 0, dBal = 0;
                    return (
                      <React.Fragment key={dKey}>
                        {list.map((t, i) => {
                          const b = billMap.get(t.admission_no);
                          const arr = b ? Number(b.arrears) || 0 : 0;
                          const fine = b ? Number(b.late_fee_fine) || 0 : 0;
                          const bef = b ? calcBefore(b) : Number(t.total) || Number(t.amount);
                          const aft = bef + fine;
                          const rec = Number(t.amount) || 0;
                          const bal = Number(t.balance) || 0;
                          dArr += arr; dBefore += bef; dAfter += aft; dRec += rec; dBal += bal;
                          netArr += arr; netBefore += bef; netAfter += aft; netRec += rec; netBal += bal;
                          return (
                            <tr key={t.id}>
                              <td className="border border-black p-1 text-center">{i + 1}</td>
                              <td className="border border-black p-1 text-right font-mono">{t.admission_no}</td>
                              <td className="border border-black p-1 font-semibold">{t.student_name}</td>
                              <td className="border border-black p-1">{t.class_name} {t.section}</td>
                              <td className="border border-black p-1 text-right font-mono">{arr || ''}</td>
                              <td className="border border-black p-1 text-right font-mono">{fine || ''}</td>
                              <td className="border border-black p-1 text-right font-mono">{bef}</td>
                              <td className="border border-black p-1 text-right font-mono">{aft}</td>
                              <td className="border border-black p-1 text-right font-mono font-bold">{rec}</td>
                              <td className="border border-black p-1 text-right font-mono">{bal || ''}</td>
                              <td className="border border-black p-1 text-center font-mono text-[8px]">{t.invoice_id}</td>
                              <td className="border border-black p-1">{t.received_by || 'Admin'}</td>
                            </tr>
                          );
                        })}
                        <tr className="font-bold bg-slate-200">
                          <td colSpan={4} className="border border-black p-1 text-center">Total of {fmtShortDate(dKey)}</td>
                          <td className="border border-black p-1 text-right font-mono">{dArr}</td>
                          <td className="border border-black p-1"></td>
                          <td className="border border-black p-1 text-right font-mono">{dBefore}</td>
                          <td className="border border-black p-1 text-right font-mono">{dAfter}</td>
                          <td className="border border-black p-1 text-right font-mono">{dRec}</td>
                          <td className="border border-black p-1 text-right font-mono">{dBal}</td>
                          <td colSpan={2} className="border border-black p-1"></td>
                        </tr>
                      </React.Fragment>
                    );
                  })}
                  <tr className="font-extrabold bg-slate-400 text-black">
                    <td colSpan={4} className="border border-black p-1">Net Total</td>
                    <td className="border border-black p-1 text-right font-mono">{netArr}</td>
                    <td className="border border-black p-1"></td>
                    <td className="border border-black p-1 text-right font-mono">{netBefore}</td>
                    <td className="border border-black p-1 text-right font-mono">{netAfter}</td>
                    <td className="border border-black p-1 text-right font-mono">{netRec}</td>
                    <td className="border border-black p-1 text-right font-mono">{netBal}</td>
                    <td colSpan={2} className="border border-black p-1"></td>
                  </tr>
                </tbody>
              </table>
              <div className="flex justify-end mt-6 pr-6"><OfficialSignature role="principal" showStamp /></div>
            </div>
          );
        })()}

        {/* Print Fee Register (frame_309: class-grouped with Remarks) */}
        {printKind.kind === 'register_full' && (() => {
          const grouped = new Map<string, FeeBillDetailedRow[]>();
          for (const r of filtered) {
            const k = `${r.class_name} ${r.section}`.trim() || 'Unassigned';
            if (!grouped.has(k)) grouped.set(k, []);
            grouped.get(k)!.push(r);
          }
          const entries = Array.from(grouped.entries())
            .sort((a, b) => compareAcademicClassNames(a[0], b[0]))
            .map(([k, arr]) => [k, [...arr].sort((a, b) => Number(a.admission_no) - Number(b.admission_no))] as [string, FeeBillDetailedRow[]]);

          return (
            <div className="print-sheet bg-white mx-auto p-4 border border-slate-300 shadow-sm text-black text-[10px]" style={{ maxWidth: '1050px' }}>
              <div className="flex items-start justify-between gap-3 mb-2">
                <img src="/api/asset/mono.jpg" alt="" className="w-12 h-12 object-contain shrink-0" onError={(e) => { (e.target as HTMLImageElement).style.display = 'none'; }} />
                <div className="flex-1 text-center leading-tight">
                  <div className="text-base font-bold">{schoolInfo.school_name}</div>
                  <div className="text-[11px] font-semibold">{schoolInfo.address}</div>
                  <div className="text-[11px] font-bold mt-0.5">Fee Register of {activeMonth} {session}</div>
                </div>
                <div className="text-[10px] font-bold shrink-0">Page 1</div>
              </div>

              <div className="space-y-3">
                {entries.map(([cls, list]) => {
                  let st = 0, sd = 0, sa = 0, se = 0, ss = 0, sar = 0, sf = 0, sp = 0, sb = 0;
                  return (
                    <div key={cls} className="break-inside-avoid">
                      <div className="inline-block bg-black text-white font-bold px-2 py-0.5 text-[10px] mb-0.5">Class: {cls}</div>
                      <table className="w-full border-collapse border border-black text-[9px]">
                        <thead>
                          <tr className="bg-white font-bold">
                            <th className="border border-black p-1">Sr.<br />No.</th>
                            <th className="border border-black p-1">Admission</th>
                            <th className="border border-black p-1 text-left">Student's Name</th>
                            <th className="border border-black p-1 text-right">Tuition<br />Fee</th>
                            <th className="border border-black p-1 text-right">Discount/<br />Subsidy</th>
                            <th className="border border-black p-1 text-right">Admission<br />Fee</th>
                            <th className="border border-black p-1 text-right">Annual<br />Exam</th>
                            <th className="border border-black p-1 text-right">Annual<br />Science</th>
                            <th className="border border-black p-1 text-right">Arrears</th>
                            <th className="border border-black p-1 text-right">Late<br />Fee</th>
                            <th className="border border-black p-1 text-right">Total<br />Received</th>
                            <th className="border border-black p-1 text-right">Balance</th>
                            <th className="border border-black p-1 text-center">Date</th>
                            <th className="border border-black p-1 text-left">Remarks</th>
                          </tr>
                        </thead>
                        <tbody>
                          {list.map((r, i) => {
                            const b = calcBefore(r);
                            const p = Number(r.paid_amount) || 0;
                            const bal = Math.max(0, b - p - (Number(r.arrears_transferred) || 0));
                            st += Number(r.tuition_fee) || 0; sd += Number(r.discount) || 0;
                            sa += Number(r.admission_fee) || 0; se += Number(r.annual_exam_charges) || 0;
                            ss += Number(r.annual_science_charges) || 0; sar += Number(r.arrears) || 0;
                            sf += Number(r.late_fee_fine) || 0; sp += p; sb += bal;
                            const stuTxs = txByAdmMonth.get(`${r.admission_no}__${activeMonth}`) || [];
                            const lastTx = stuTxs.length > 0 ? stuTxs[stuTxs.length - 1] : null;
                            const pDate = lastTx?.pay_date ? (() => {
                              const iso = toIsoDate(lastTx.pay_date);
                              const pts = iso.split('-');
                              return pts.length === 3 ? `${pts[2]}/${pts[1]}/${pts[0]}` : lastTx.pay_date;
                            })() : '';
                            const remarkText =
                              b === 0
                                ? 'Free'
                                : p > 0 && bal === 0
                                  ? 'Paid'
                                  : p > 0 && bal > 0
                                    ? 'Partial'
                                    : '';
                            return (
                              <tr key={r.admission_no}>
                                <td className="border border-black p-1 text-center">{i + 1}</td>
                                <td className="border border-black p-1 text-right font-mono">{r.admission_no}</td>
                                <td className="border border-black p-1 font-semibold uppercase">{r.name}</td>
                                <td className="border border-black p-1 text-right font-mono">{r.tuition_fee || ''}</td>
                                <td className="border border-black p-1 text-right font-mono text-red-700">{r.discount ? Math.abs(Number(r.discount)) : ''}</td>
                                <td className="border border-black p-1 text-right font-mono">{r.admission_fee || ''}</td>
                                <td className="border border-black p-1 text-right font-mono">{r.annual_exam_charges || ''}</td>
                                <td className="border border-black p-1 text-right font-mono">{r.annual_science_charges || ''}</td>
                                <td className="border border-black p-1 text-right font-mono">{r.arrears || ''}</td>
                                <td className="border border-black p-1 text-right font-mono">{r.late_fee_fine || ''}</td>
                                <td className="border border-black p-1 text-right font-mono font-bold">{p || ''}</td>
                                <td className="border border-black p-1 text-right font-mono">{bal || ''}</td>
                                <td className="border border-black p-1 text-center font-mono whitespace-nowrap">{pDate}</td>
                                <td className={`border border-black p-1 text-left ${remarkText === 'Free' ? 'text-blue-700 font-semibold' : remarkText === 'Paid' ? 'text-emerald-700 font-semibold' : remarkText === 'Partial' ? 'text-amber-700 font-semibold' : ''}`}>{remarkText}</td>
                              </tr>
                            );
                          })}
                          <tr className="font-bold bg-slate-200">
                            <td colSpan={3} className="border border-black p-1 text-center">Total</td>
                            <td className="border border-black p-1 text-right font-mono">{st}</td>
                            <td className="border border-black p-1 text-right font-mono text-red-700">{Math.abs(sd)}</td>
                            <td className="border border-black p-1 text-right font-mono">{sa || ''}</td>
                            <td className="border border-black p-1 text-right font-mono">{se || ''}</td>
                            <td className="border border-black p-1 text-right font-mono">{ss || ''}</td>
                            <td className="border border-black p-1 text-right font-mono">{sar || ''}</td>
                            <td className="border border-black p-1 text-right font-mono">{sf || ''}</td>
                            <td className="border border-black p-1 text-right font-mono">{sp}</td>
                            <td className="border border-black p-1 text-right font-mono">{sb}</td>
                            <td colSpan={2} className="border border-black p-1"></td>
                          </tr>
                        </tbody>
                      </table>
                    </div>
                  );
                })}
                <table className="w-full border-collapse border border-black text-[9.5px] font-extrabold bg-slate-400">
                  <tbody>
                    <tr>
                      <td className="border border-black p-1 w-[26%] text-center">Net Total</td>
                      <td className="border border-black p-1 text-right font-mono">{netTotals.tuition}</td>
                      <td className="border border-black p-1 text-right font-mono text-red-700">{Math.abs(netTotals.discount)}</td>
                      <td className="border border-black p-1 text-right font-mono">{netTotals.adm || ''}</td>
                      <td className="border border-black p-1 text-right font-mono">{netTotals.exam || ''}</td>
                      <td className="border border-black p-1 text-right font-mono">{netTotals.sci || ''}</td>
                      <td className="border border-black p-1 text-right font-mono">{netTotals.arrears}</td>
                      <td className="border border-black p-1 text-right font-mono">{netTotals.fine || ''}</td>
                      <td className="border border-black p-1 text-right font-mono">{netTotals.paid}</td>
                      <td className="border border-black p-1 text-right font-mono">{netTotals.bal}</td>
                    </tr>
                  </tbody>
                </table>
              </div>
              <div className="flex justify-end mt-6 pr-6"><OfficialSignature role="principal" showStamp /></div>
            </div>
          );
        })()}

        {/* Income Report / Monthly Fee Detail (exact 1:1 match with attached Monthly Fee Detail PDF) */}
        {(printKind.kind === 'income_report' || printKind.kind === 'monthly_fee_detail') && (() => {
          const isMonthlyDetail = printKind.kind === 'monthly_fee_detail';
          const sourceTx = isMonthlyDetail
            ? transactions.filter((t) => {
                if (t.month_name && t.month_name !== activeMonth) return false;
                if (classFilter !== 'All' && t.class_name !== classFilter) return false;
                if (sectionFilter !== 'All' && (t.section || 'A') !== sectionFilter) return false;
                if (receivedByFilter !== 'All' && (t.received_by || 'Admin') !== receivedByFilter) return false;
                return true;
              })
            : dateFilteredTx;
          const byDate = new Map<string, FeeTransaction[]>();
          for (const t of sourceTx) {
            const dKey = toIsoDate(t.pay_date) || t.pay_date;
            if (!byDate.has(dKey)) byDate.set(dKey, []);
            byDate.get(dKey)!.push(t);
          }
          const billMap = new Map(rows.map((r) => [r.admission_no, r]));
          const yearNum = (session || '2026-2027').split('-')[0] || '2026';
          let nt = 0, nd = 0, na = 0, ne = 0, ns = 0, narr = 0, nf = 0, nr = 0, nb = 0;

          return (
            <div className="print-sheet bg-white mx-auto p-4 border border-slate-300 shadow-sm text-black text-[10px]" style={{ maxWidth: paperSize.includes('landscape') ? '1050px' : '780px' }}>
              <div className="flex items-start justify-between gap-3 mb-2">
                <img src="/api/asset/mono.jpg" alt="" className="w-12 h-12 object-contain shrink-0" onError={(e) => { (e.target as HTMLImageElement).style.display = 'none'; }} />
                <div className="flex-1 text-center leading-tight">
                  <div className="text-base font-extrabold uppercase tracking-wide">{schoolInfo.school_name}</div>
                  <div className="text-[10.5px] font-bold">{schoolInfo.address}</div>
                  {schoolInfo.phone && <div className="text-[9.5px] font-semibold">Phone: {schoolInfo.phone}</div>}
                  <div className="text-[11px] font-extrabold mt-0.5">
                    {isMonthlyDetail
                      ? `Monthly Fee Detail of ${activeMonth}, ${yearNum}`
                      : `Income Report (${dateFrom || 'Start'} to ${dateTo || 'End'}) — ${rangeFromMonth === rangeToMonth ? activeMonth : `${rangeFromMonth} to ${rangeToMonth}`} ${session}`}
                  </div>
                </div>
                <div className="text-[10px] font-bold shrink-0 self-end">Page 1</div>
              </div>

              <table className="w-full border-collapse border border-black text-[9.5px]">
                <thead>
                  <tr className="bg-white font-bold">
                    <th className="border border-black p-1 text-center">DATE</th>
                    <th className="border border-black p-1 text-center leading-tight">Monthly<br />Tuition</th>
                    <th className="border border-black p-1 text-center leading-tight">Discount<br />/Subsidy</th>
                    <th className="border border-black p-1 text-center leading-tight">Admission<br />Fee</th>
                    <th className="border border-black p-1 text-center leading-tight">Annual<br />Exam</th>
                    <th className="border border-black p-1 text-center leading-tight">Annual<br />Science</th>
                    <th className="border border-black p-1 text-center">Arrears</th>
                    <th className="border border-black p-1 text-center leading-tight">Late Fee<br />Fine</th>
                    <th className="border border-black p-1 text-center">Total Received</th>
                    <th className="border border-black p-1 text-center">Balance</th>
                  </tr>
                </thead>
                <tbody>
                  {Array.from(byDate.entries()).sort((a, b) => a[0].localeCompare(b[0])).map(([dKey, list]) => {
                    let dt = 0, dd = 0, da = 0, de = 0, ds = 0, darr = 0, df = 0, dr = 0, db = 0;
                    for (const t of list) {
                      const b = billMap.get(t.admission_no);
                      dt += b ? Number(b.tuition_fee) || 0 : 0;
                      dd += b ? Number(b.discount) || 0 : 0;
                      da += b ? Number(b.admission_fee) || 0 : 0;
                      de += b ? Number(b.annual_exam_charges) || 0 : 0;
                      ds += b ? Number(b.annual_science_charges) || 0 : 0;
                      darr += b ? Number(b.arrears) || 0 : 0;
                      df += b ? Number(b.late_fee_fine) || 0 : 0;
                      dr += Number(t.amount) || 0;
                      db += Number(t.balance) || 0;
                    }
                    nt += dt; nd += dd; na += da; ne += de; ns += ds; narr += darr; nf += df; nr += dr; nb += db;
                    return (
                      <tr key={dKey}>
                        <td className="border border-black p-1 font-semibold whitespace-nowrap">{fmtLongDate(dKey)}</td>
                        <td className="border border-black p-1 text-right font-mono">{dt || ''}</td>
                        <td className="border border-black p-1 text-right font-mono text-red-700">{dd ? Math.abs(dd) : ''}</td>
                        <td className="border border-black p-1 text-right font-mono">{da || ''}</td>
                        <td className="border border-black p-1 text-right font-mono">{de || ''}</td>
                        <td className="border border-black p-1 text-right font-mono">{ds || ''}</td>
                        <td className="border border-black p-1 text-right font-mono">{darr || ''}</td>
                        <td className="border border-black p-1 text-right font-mono">{df || ''}</td>
                        <td className="border border-black p-1 text-right font-mono font-bold">{dr || ''}</td>
                        <td className="border border-black p-1 text-right font-mono">{db || ''}</td>
                      </tr>
                    );
                  })}
                  <tr className="font-extrabold bg-slate-300">
                    <td className="border border-black p-1 text-center">Net Total</td>
                    <td className="border border-black p-1 text-right font-mono">{nt}</td>
                    <td className="border border-black p-1 text-right font-mono text-red-700">{Math.abs(nd)}</td>
                    <td className="border border-black p-1 text-right font-mono">{na || ''}</td>
                    <td className="border border-black p-1 text-right font-mono">{ne || ''}</td>
                    <td className="border border-black p-1 text-right font-mono">{ns || ''}</td>
                    <td className="border border-black p-1 text-right font-mono">{narr}</td>
                    <td className="border border-black p-1 text-right font-mono">{nf || ''}</td>
                    <td className="border border-black p-1 text-right font-mono">{nr}</td>
                    <td className="border border-black p-1 text-right font-mono">{nb}</td>
                  </tr>
                </tbody>
              </table>
              <div className="flex justify-end mt-6 pr-6"><OfficialSignature role="principal" showStamp /></div>
            </div>
          );
        })()}

        {/* Class wise fee Summary & Fee Summary All (exact 1:1 match with attached PDF) */}
        {printKind.kind === 'classwise_summary' && (() => {
          const isAllSummary = !!printKind.allMonths;
          const map = new Map<string, { t: number; d: number; a: number; e: number; s: number; arr: number; f: number; b: number; aft: number; rec: number; bal: number }>();
          for (const r of filtered) {
            const k = `${r.class_name} ${r.section}`.trim() || 'Unassigned';
            const cur = map.get(k) || { t: 0, d: 0, a: 0, e: 0, s: 0, arr: 0, f: 0, b: 0, aft: 0, rec: 0, bal: 0 };
            const bef = calcBefore(r);
            const aft = calcAfter(r);
            const rec = Number(r.paid_amount) || 0;
            const bal = Math.max(0, bef - rec);
            cur.t += Number(r.tuition_fee) || 0;
            cur.d += Number(r.discount) || 0;
            cur.a += Number(r.admission_fee) || 0;
            cur.e += Number(r.annual_exam_charges) || 0;
            cur.s += Number(r.annual_science_charges) || 0;
            cur.arr += Number(r.arrears) || 0;
            cur.f += Number(r.late_fee_fine) || 0;
            cur.b += bef; cur.aft += aft; cur.rec += rec; cur.bal += bal;
            map.set(k, cur);
          }
          const list = Array.from(map.entries()).sort((a, b) => a[0].localeCompare(b[0]));

          return (
            <div className="print-sheet bg-white mx-auto p-4 border border-slate-300 shadow-sm text-black text-[10px]" style={{ maxWidth: '1050px' }}>
              <div className="flex items-start justify-between gap-3 mb-2">
                <img src="/api/asset/mono.jpg" alt="" className="w-12 h-12 object-contain shrink-0" onError={(e) => { (e.target as HTMLImageElement).style.display = 'none'; }} />
                <div className="flex-1 text-center leading-tight">
                  <div className="text-base font-extrabold uppercase tracking-wide">{schoolInfo.school_name}</div>
                  <div className="text-[10.5px] font-bold">{schoolInfo.address}</div>
                  {schoolInfo.phone && <div className="text-[9.5px] font-semibold">Phone: {schoolInfo.phone}</div>}
                  <div className="text-[11px] font-extrabold mt-0.5">
                    Class wise fee Summary of {rangeFromMonth === rangeToMonth ? activeMonth : `${rangeFromMonth} to ${rangeToMonth}`} {session}
                  </div>
                </div>
                <div className="text-[10px] font-bold shrink-0 self-end">Page 1</div>
              </div>

              <table className="w-full border-collapse border border-black text-[9.5px]">
                <thead>
                  <tr className="bg-slate-200 font-bold">
                    <th className="border border-black p-1 text-left">Name of class</th>
                    <th className="border border-black p-1 text-center leading-tight">Monthly<br />Tuition Fee</th>
                    <th className="border border-black p-1 text-center leading-tight">Discount/<br />Subsidy</th>
                    <th className="border border-black p-1 text-center leading-tight">Admission<br />Fee</th>
                    <th className="border border-black p-1 text-center leading-tight">Annual<br />Exam</th>
                    <th className="border border-black p-1 text-center leading-tight">Annual<br />Science</th>
                    <th className="border border-black p-1 text-center">Arrears</th>
                    <th className="border border-black p-1 text-center leading-tight">Late<br />Fee</th>
                    <th className="border border-black p-1 text-center leading-tight">Payable before<br />Due Date</th>
                    <th className="border border-black p-1 text-center leading-tight">Payable after<br />Due Date</th>
                    {!isAllSummary && (
                      <>
                        <th className="border border-black p-1 text-center leading-tight">Total<br />Received</th>
                        <th className="border border-black p-1 text-center">Balance</th>
                      </>
                    )}
                  </tr>
                </thead>
                <tbody>
                  {list.map(([cls, c]) => (
                    <tr key={cls}>
                      <td className="border border-black p-1 font-bold bg-slate-100 whitespace-nowrap">{cls}</td>
                      <td className="border border-black p-1 text-right font-mono">{c.t || ''}</td>
                      <td className="border border-black p-1 text-right font-mono text-red-700">{c.d ? Math.abs(c.d) : ''}</td>
                      <td className="border border-black p-1 text-right font-mono">{c.a || ''}</td>
                      <td className="border border-black p-1 text-right font-mono">{c.e || ''}</td>
                      <td className="border border-black p-1 text-right font-mono">{c.s || ''}</td>
                      <td className="border border-black p-1 text-right font-mono">{c.arr || ''}</td>
                      <td className="border border-black p-1 text-right font-mono">{c.f || ''}</td>
                      <td className="border border-black p-1 text-right font-mono font-bold">{c.b || ''}</td>
                      <td className="border border-black p-1 text-right font-mono font-bold">{c.aft || ''}</td>
                      {!isAllSummary && (
                        <>
                          <td className="border border-black p-1 text-right font-mono font-bold bg-[#008000] text-white">{c.rec}</td>
                          <td className="border border-black p-1 text-right font-mono font-bold bg-[#dc2626] text-white">{c.bal}</td>
                        </>
                      )}
                    </tr>
                  ))}
                  <tr className="font-extrabold bg-[#7f1d1d] text-white">
                    <td className="border border-black p-1 text-center">Net Total</td>
                    <td className="border border-black p-1 text-right font-mono">{netTotals.tuition}</td>
                    <td className="border border-black p-1 text-right font-mono text-red-200">{Math.abs(netTotals.discount)}</td>
                    <td className="border border-black p-1 text-right font-mono">{netTotals.adm || ''}</td>
                    <td className="border border-black p-1 text-right font-mono">{netTotals.exam || ''}</td>
                    <td className="border border-black p-1 text-right font-mono">{netTotals.sci || ''}</td>
                    <td className="border border-black p-1 text-right font-mono">{netTotals.arrears || ''}</td>
                    <td className="border border-black p-1 text-right font-mono">{netTotals.fine || ''}</td>
                    <td className="border border-black p-1 text-right font-mono">{netTotals.before}</td>
                    <td className="border border-black p-1 text-right font-mono">{netTotals.after}</td>
                    {!isAllSummary && (
                      <>
                        <td className="border border-black p-1 text-right font-mono">{netTotals.paid}</td>
                        <td className="border border-black p-1 text-right font-mono">{netTotals.bal}</td>
                      </>
                    )}
                  </tr>
                </tbody>
              </table>
              <div className="flex justify-end mt-6 pr-6"><OfficialSignature role="principal" showStamp /></div>
            </div>
          );
        })()}

        {/* Compact Fee Register (frame_457: Total Fee | Discount | Payable + Grand Total across all students) */}
        {printKind.kind === 'monthly_fee_compact' && (() => {
          const grouped = new Map<string, FeeBillDetailedRow[]>();
          for (const r of filtered) {
            const k = `${r.class_name} ${r.section}`.trim() || 'Unassigned';
            if (!grouped.has(k)) grouped.set(k, []);
            grouped.get(k)!.push(r);
          }
          const sortedGroups = Array.from(grouped.entries()).sort((a, b) => compareAcademicClassNames(a[0], b[0]));
          let grandFee = 0;
          let grandDisc = 0;
          let grandPayable = 0;
          let grandStudents = 0;
          for (const r of filtered) {
            const tf = Number(r.tuition_fee) || 0;
            const dc = Number(r.discount) || 0;
            const pay = Math.max(0, tf + dc);
            grandFee += tf;
            grandDisc += dc;
            grandPayable += pay;
            grandStudents += 1;
          }
          return (
            <div className="print-sheet bg-white mx-auto p-4 border border-slate-300 shadow-sm text-black text-[10px]" style={{ maxWidth: '780px' }}>
              <div className="flex items-start justify-between gap-3 mb-2">
                <img src="/api/asset/mono.jpg" alt="" className="w-12 h-12 object-contain shrink-0" onError={(e) => { (e.target as HTMLImageElement).style.display = 'none'; }} />
                <div className="flex-1 text-center leading-tight">
                  <div className="text-base font-bold">{schoolInfo.school_name}</div>
                  <div className="text-[11px] font-semibold">{schoolInfo.address}</div>
                  {schoolInfo.phone && <div className="text-[9.5px] font-semibold">Phone: {schoolInfo.phone}</div>}
                  <div className="text-[11px] font-bold mt-0.5">Fee Register of {activeMonth}, {session}</div>
                </div>
                <div className="text-[10px] font-bold shrink-0">Total Students: {grandStudents}</div>
              </div>
              <div className="space-y-3">
                {sortedGroups.map(([cls, rawList], grpIdx) => {
                  const list = [...rawList].sort((a, b) => Number(a.admission_no) - Number(b.admission_no));
                  const isLastGroup = grpIdx === sortedGroups.length - 1;
                  let st = 0, sd = 0, sp = 0;
                  return (
                    <div key={cls}>
                      <div className="inline-block bg-black text-white font-bold px-2 py-0.5 text-[10px] mb-0.5">Class: {cls}</div>
                      <table className="w-full border-collapse border border-black text-[9.5px]">
                        <thead>
                          <tr className="bg-white font-bold">
                            <th className="border border-black p-1 w-10">Sr.<br />No.</th>
                            <th className="border border-black p-1 w-20">Admission No.</th>
                            <th className="border border-black p-1 text-left">Student's Name</th>
                            <th className="border border-black p-1 text-left">Father's Name</th>
                            <th className="border border-black p-1 text-right w-20">Total Fee</th>
                            <th className="border border-black p-1 text-right w-20">Discount</th>
                            <th className="border border-black p-1 text-right w-20">Payable</th>
                          </tr>
                        </thead>
                        <tbody>
                          {list.map((r, i) => {
                            const tf = Number(r.tuition_fee) || 0;
                            const dc = Number(r.discount) || 0;
                            const pay = Math.max(0, tf + dc);
                            st += tf; sd += dc; sp += pay;
                            return (
                              <tr key={r.admission_no}>
                                <td className="border border-black p-1 text-center">{i + 1}</td>
                                <td className="border border-black p-1 text-center font-mono">{r.admission_no}</td>
                                <td className="border border-black p-1 font-semibold uppercase">{r.name}</td>
                                <td className="border border-black p-1 uppercase">{r.father_name}</td>
                                <td className="border border-black p-1 text-right font-mono">{tf}</td>
                                <td className="border border-black p-1 text-right font-mono text-red-700">{dc ? -Math.abs(dc) : ''}</td>
                                <td className="border border-black p-1 text-right font-mono font-bold">{pay}</td>
                              </tr>
                            );
                          })}
                          <tr className="font-bold bg-slate-200">
                            <td colSpan={4} className="border border-black p-1 text-center">Total ({cls} — {list.length} Students)</td>
                            <td className="border border-black p-1 text-right font-mono">{st.toLocaleString()}</td>
                            <td className="border border-black p-1 text-right font-mono text-red-700">{sd ? (-Math.abs(sd)).toLocaleString() : '0'}</td>
                            <td className="border border-black p-1 text-right font-mono">{sp.toLocaleString()}</td>
                          </tr>
                          {isLastGroup && (
                            <tr className="font-extrabold bg-slate-300 text-black text-[10px]">
                              <td colSpan={4} className="border-2 border-black p-1.5 text-center uppercase">
                                Grand Total / Net Total (All {grandStudents} Students)
                              </td>
                              <td className="border-2 border-black p-1.5 text-right font-mono">{grandFee.toLocaleString()}</td>
                              <td className="border-2 border-black p-1.5 text-right font-mono text-red-800">{grandDisc ? (-Math.abs(grandDisc)).toLocaleString() : '0'}</td>
                              <td className="border-2 border-black p-1.5 text-right font-mono">{grandPayable.toLocaleString()}</td>
                            </tr>
                          )}
                        </tbody>
                      </table>
                    </div>
                  );
                })}
              </div>
              <div className="flex justify-end mt-6 pr-6">
                <OfficialSignature role="principal" label="Principal's Signature" showStamp />
              </div>
            </div>
          );
        })()}
      </div>
    );
  }

  return (
    <div className="bg-[#f1f6bc] border border-[#b5be70] rounded-lg p-2 min-h-full lg:h-full lg:max-h-full overflow-y-auto lg:overflow-hidden flex flex-col gap-1.5 text-slate-900">
      {/* Top Bar */}
      <div className="flex flex-wrap items-center justify-between gap-3 px-2 py-1 shrink-0">
        <div className="flex items-center gap-2">
          <h1 className="text-lg font-extrabold text-slate-900">FEE REGISTER</h1>
          <div className="flex flex-col text-xs">
            <label className="font-bold">NIC/Family</label>
            <input value={nicFamilyFilter} onChange={(e) => setNicFamilyFilter(e.target.value)} className="w-28 px-2 py-0.5 bg-white border border-slate-400 rounded" />
          </div>
        </div>

        <div className="bg-white/90 border border-slate-400 rounded px-4 py-1 text-center flex-1 min-w-[220px] max-w-lg">
          <div className="text-sm font-extrabold">{schoolInfo.school_name}</div>
          <div className="text-xs font-semibold text-slate-700">{schoolInfo.address}</div>
        </div>

        <div className="flex items-center gap-3 text-xs font-bold">
          <div className="flex flex-col gap-0.5">
            {[
              ['active', 'Active students'],
              ['inactive', 'Inactive students'],
              ['all', 'All'],
            ].map(([k, lbl]) => (
              <label key={k} className="flex items-center gap-1 cursor-pointer">
                <input type="radio" name="regActiveMode" checked={activeFilter === k} onChange={() => setActiveFilter(k as any)} />
                {lbl}
              </label>
            ))}
          </div>
          <div className="flex items-center gap-1">
            <button
              type="button"
              disabled={histTick < 0 || undoStackRef.current.length === 0}
              onClick={handleUndo}
              className="px-2 py-1.5 bg-white hover:bg-slate-100 disabled:opacity-40 border border-slate-400 rounded font-bold flex items-center gap-1 shadow-sm"
              title="Undo last edit (Ctrl+Z)"
            >
              <Undo2 className="w-3.5 h-3.5 text-slate-700" /> Undo
            </button>
            <button
              type="button"
              disabled={histTick < 0 || redoStackRef.current.length === 0}
              onClick={handleRedo}
              className="px-2 py-1.5 bg-white hover:bg-slate-100 disabled:opacity-40 border border-slate-400 rounded font-bold flex items-center gap-1 shadow-sm"
              title="Redo edit (Ctrl+Y)"
            >
              <Redo2 className="w-3.5 h-3.5 text-slate-700" /> Redo
            </button>
          </div>
          {!isEditingCells && !hasEdits ? (
            <button
              type="button"
              onClick={() => { setEditedAdms({}); setIsEditingCells(true); }}
              className="px-3 py-1.5 bg-white hover:bg-amber-50 border border-amber-500 text-amber-900 rounded font-bold flex items-center gap-1 shadow-sm"
              title="Enable manual inline editing for all cells in Fee Register"
            >
              <Edit3 className="w-4 h-4" /> Edit
            </button>
          ) : (
            <div className="flex items-center gap-1">
              <button
                type="button"
                disabled={savingEdits}
                onClick={handleSaveRegEdits}
                className="px-3 py-1.5 bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 text-white rounded font-bold flex items-center gap-1 shadow-sm"
              >
                <Save className="w-4 h-4" /> {savingEdits ? 'Saving...' : `Save (${Object.keys(editedAdms).length})`}
              </button>
              <button
                type="button"
                onClick={handleCancelRegEdits}
                className="px-2.5 py-1.5 bg-white hover:bg-slate-100 border border-slate-400 rounded font-bold flex items-center gap-1 shadow-sm"
              >
                <X className="w-4 h-4" /> Cancel
              </button>
            </div>
          )}
          <button onClick={exportExcel} className="px-3 py-1.5 bg-white hover:bg-emerald-50 border border-slate-400 rounded font-bold flex items-center gap-1 shadow-sm">
            <FileSpreadsheet className="w-4 h-4 text-emerald-700" /> Export to Excel
          </button>
          <div className="w-12 h-12 border border-slate-500 bg-white flex items-center justify-center overflow-hidden shrink-0">
            {selectedRow ? (
              <img key={selectedRow.admission_no} src={`/api/photo/${selectedRow.admission_no}`} alt="" className="w-full h-full object-cover" onError={(e) => { (e.target as HTMLImageElement).style.display = 'none'; }} />
            ) : (
              <span className="text-[10px] text-slate-400">No Pic</span>
            )}
          </div>
        </div>
      </div>

      {/* 12 Month Tabs + Summary */}
      <div className="flex flex-wrap gap-0.5 border-b border-slate-500 shrink-0">
        {[...MONTHS, 'Summary'].map((m) => (
          <button
            key={m}
            onClick={() => {
              setMonth(m);
              if (m === 'Summary') {
                setPaperSize('A4 landscape');
                setPrintKind({ kind: 'classwise_summary' });
              }
            }}
            className={`flex-1 min-w-[68px] px-1.5 py-1 text-xs font-bold border border-b-0 rounded-t transition ${
              month === m ? 'bg-white text-red-700 border-slate-600 -mb-px z-10' : 'bg-[#e3ea9d] hover:bg-[#edf3b5] text-slate-800 border-slate-400'
            }`}
          >
            {m}
          </button>
        ))}
      </div>

      {/* Filters */}
      <div className="bg-[#f4f8c9] border border-slate-400 px-2 py-1.5 flex flex-wrap items-end gap-2 text-xs shrink-0">
        <div>
          <label className="font-bold block">Father's Name</label>
          <input value={fatherFilter} onChange={(e) => setFatherFilter(e.target.value)} className="w-28 px-2 py-1 bg-white border border-slate-400 rounded" />
        </div>
        <div>
          <label className="font-bold block">Name or Mobile No.</label>
          <input value={nameMobileFilter} onChange={(e) => setNameMobileFilter(e.target.value)} className="w-32 px-2 py-1 bg-white border border-slate-400 rounded" />
        </div>
        <div>
          <label className="font-bold block">Admission No.</label>
          <input value={admFilter} onChange={(e) => setAdmFilter(e.target.value)} placeholder="0" className="w-20 px-2 py-1 bg-white border border-slate-400 rounded font-mono text-right" />
        </div>
        <div>
          <label className="font-bold block">Select Class</label>
          <select value={classFilter} onChange={(e) => setClassFilter(e.target.value)} className="w-28 px-2 py-1 bg-white border border-slate-400 rounded">
            <option value="All">All</option>
            {uniqueClasses.map((c) => <option key={c} value={c}>{c}</option>)}
          </select>
        </div>
        <div>
          <label className="font-bold block">Section</label>
          <select value={sectionFilter} onChange={(e) => setSectionFilter(e.target.value)} className="w-16 px-1 py-1 bg-white border border-slate-400 rounded">
            <option value="All">All</option>
            <option value="A">A</option>
            <option value="B">B</option>
            <option value="C">C</option>
          </select>
        </div>
        <div>
          <label className="font-bold block">Year</label>
          <select value={session} onChange={(e) => setSession(e.target.value)} className="w-24 px-1 py-1 bg-white border border-slate-400 rounded">
            <option value="2026-2027">2026-2027</option>
            <option value="2025-2026">2025-2026</option>
          </select>
        </div>
        <div>
          <label className="font-bold block">Fee Status</label>
          <select value={feeStatusFilter} onChange={(e) => setFeeStatusFilter(e.target.value)} className="w-20 px-1 py-1 bg-white border border-slate-400 rounded">
            <option value="All">All</option>
            <option value="Full">Full</option>
            <option value="Half">Half</option>
            <option value="Free">Free</option>
            <option value="Paid">Paid</option>
          </select>
        </div>
        <div>
          <label className="font-bold block">Received By</label>
          <select value={receivedByFilter} onChange={(e) => setReceivedByFilter(e.target.value)} className="w-24 px-1 py-1 bg-white border border-slate-400 rounded">
            <option value="All">All</option>
            {operators.map((op) => <option key={op} value={op}>{op}</option>)}
          </select>
        </div>
        <div>
          <label className="font-bold block">Level</label>
          <select value={levelFilter} onChange={(e) => setLevelFilter(e.target.value)} className="w-24 px-1 py-1 bg-white border border-slate-400 rounded">
            <option value="All">All</option>
            <option value="Montessori">Montessori</option>
            <option value="Primary">Primary</option>
            <option value="Elementary">Elementary</option>
            <option value="Secondary">Secondary</option>
          </select>
        </div>
        <button
          type="button"
          onClick={() => setFreeOnly((v) => !v)}
          className={`px-3 py-1 rounded border font-bold text-xs flex items-center gap-1.5 shadow-sm transition self-end ${
            freeOnly
              ? 'bg-red-600 text-white border-red-700 ring-2 ring-red-200'
              : 'bg-white hover:bg-red-50 text-red-700 border-red-400'
          }`}
          title="Filter only Free / 100% Full Subsidy students"
        >
          Free Studies / Full Subsidy ({freeCount})
        </button>
      </div>

      {/* Main Grid */}
      <div className="flex-1 min-h-0 bg-white border border-slate-500 rounded overflow-auto">
        <table className="w-full min-h-full text-xs border-collapse whitespace-nowrap">
          <thead className="bg-slate-100 sticky top-0 border-b border-slate-400 font-bold text-slate-900">
            <tr>
              <th className="border-r border-slate-300 px-2 py-1.5 text-center">Sr. #</th>
              <th onClick={() => toggleSort('admission_no')} className="border-r border-slate-300 px-2 py-1.5 text-center cursor-pointer hover:bg-slate-200 select-none" title="Click to sort">Admission No.{sortIcon('admission_no')}</th>
              <th onClick={() => toggleSort('name')} className="border-r border-slate-300 px-2 py-1.5 text-left cursor-pointer hover:bg-slate-200 select-none" title="Click to sort">Student's Name{sortIcon('name')}</th>
              <th onClick={() => toggleSort('class_name')} className="border-r border-slate-300 px-2 py-1.5 text-left cursor-pointer hover:bg-slate-200 select-none" title="Click to sort">Class{sortIcon('class_name')}</th>
              <th onClick={() => toggleSort('tuition_fee')} className="border-r border-slate-300 px-2 py-1.5 text-right cursor-pointer hover:bg-slate-200 select-none" title="Click to sort">Tuition Fee{sortIcon('tuition_fee')}</th>
              <th onClick={() => toggleSort('discount')} className="border-r border-slate-300 px-2 py-1.5 text-right cursor-pointer hover:bg-slate-200 select-none" title="Click to sort">Discount/Subsidy{sortIcon('discount')}</th>
              <th onClick={() => toggleSort('admission_fee')} className="border-r border-slate-300 px-2 py-1.5 text-right cursor-pointer hover:bg-slate-200 select-none" title="Click to sort">Admission Fee{sortIcon('admission_fee')}</th>
              <th onClick={() => toggleSort('annual_exam_charges')} className="border-r border-slate-300 px-2 py-1.5 text-right cursor-pointer hover:bg-slate-200 select-none" title="Click to sort">Annual Exam{sortIcon('annual_exam_charges')}</th>
              <th onClick={() => toggleSort('annual_science_charges')} className="border-r border-slate-300 px-2 py-1.5 text-right cursor-pointer hover:bg-slate-200 select-none" title="Click to sort">Annual Science{sortIcon('annual_science_charges')}</th>
              <th onClick={() => toggleSort('arrears')} className="border-r border-slate-300 px-2 py-1.5 text-right cursor-pointer hover:bg-slate-200 select-none" title="Click to sort">Arrears{sortIcon('arrears')}</th>
              <th onClick={() => toggleSort('late_fee_fine')} className="border-r border-slate-300 px-2 py-1.5 text-right cursor-pointer hover:bg-slate-200 select-none" title="Click to sort">Late Fine{sortIcon('late_fee_fine')}</th>
              <th onClick={() => toggleSort('paid_amount')} className="border-r border-slate-300 px-2 py-1.5 text-right cursor-pointer hover:bg-slate-200 select-none" title="Click to sort">Total Received{sortIcon('paid_amount')}</th>
              <th onClick={() => toggleSort('balance')} className="border-r border-slate-300 px-2 py-1.5 text-right cursor-pointer hover:bg-slate-200 select-none" title="Click to sort">Balance{sortIcon('balance')}</th>
              <th onClick={() => toggleSort('fee_status')} className="border-r border-slate-300 px-2 py-1.5 text-center cursor-pointer hover:bg-slate-200 select-none" title="Click to sort">Fee Status{sortIcon('fee_status')}</th>
              <th onClick={() => toggleSort('family_no')} className="border-r border-slate-300 px-2 py-1.5 text-center cursor-pointer hover:bg-slate-200 select-none" title="Click to sort">Family No.{sortIcon('family_no')}</th>
              <th className="border-r border-slate-300 px-2 py-1.5 text-left">Head Student's Name</th>
              <th className="border-r border-slate-300 px-2 py-1.5 text-left">Head's Student Class</th>
              <th onClick={() => toggleSort('mobile')} className="border-r border-slate-300 px-2 py-1.5 text-center cursor-pointer hover:bg-slate-200 select-none" title="Click to sort">Mobile No.{sortIcon('mobile')}</th>
              <th className="border-r border-slate-300 px-2 py-1.5 text-left">Fee Months</th>
              <th onClick={() => toggleSort('student_status')} className="border-r border-slate-300 px-2 py-1.5 text-center cursor-pointer hover:bg-slate-200 select-none" title="Click to sort">Active/Inactive{sortIcon('student_status')}</th>
              <th className="border-r border-slate-300 px-2 py-1.5 text-left">Amount in Words</th>
              <th className="border-r border-slate-300 px-2 py-1.5 text-right">Fee for one Month</th>
              <th className="border-r border-slate-300 px-2 py-1.5 text-center">Session</th>
              <th className="px-2 py-1.5 text-left">Fee Received By</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-200">
            {filtered.map((r, idx) => {
              const b = calcBefore(r);
              const p = Number(r.paid_amount) || 0;
              const bal = Math.max(0, b - p - (Number(r.arrears_transferred) || 0));
              const isSel = selectedRow?.admission_no === r.admission_no;
              const famKey = hasExplicitFamily(r) ? String(r.family_no).trim() : String(r.admission_no);
              const headStu = familyHeadMap.get(famKey) || r;
              const mName = r.month_name || (month === 'Summary' ? 'December' : month);
              const stuTxs = txByAdmMonth.get(`${r.admission_no}__${mName}`) || [];
              const lastTx = stuTxs.length > 0 ? stuTxs[stuTxs.length - 1] : null;
              return (
                <tr key={r.admission_no} onClick={() => setSelectedAdm(r.admission_no)} className={`cursor-pointer ${isSel ? 'bg-blue-100' : 'hover:bg-slate-50'}`}>
                  <td className="border-r border-slate-200 px-2 py-1 text-center">{idx + 1}</td>
                  <td className="border-r border-slate-200 px-2 py-1 text-center font-mono font-bold">{r.admission_no}</td>
                  <td className="border-r border-slate-200 px-2 py-1 font-semibold">{r.name}</td>
                  <td className="border-r border-slate-200 px-2 py-1">{r.class_name} {r.section}</td>
                  <td onClick={() => setActiveCell({ adm: r.admission_no, col: 'tuition_fee' })} className="border-r border-slate-200 px-2 py-1 text-right font-mono cursor-text">
                    {cellEditing(r.admission_no, 'tuition_fee') ? (
                      <input type="number" autoFocus={!isEditingCells} onFocus={(e) => e.target.select()} onBlur={() => { if (!isEditingCells) setActiveCell(null); }} onKeyDown={(e) => { if (e.key === 'Enter' || e.key === 'Escape') setActiveCell(null); }} value={r.tuition_fee} onChange={(e) => updateRegCell(r.admission_no, 'tuition_fee', Number(e.target.value))} className="w-16 px-1 py-0.5 border border-amber-400 rounded text-right font-mono text-[11px] bg-white" />
                    ) : r.tuition_fee}
                  </td>
                  <td onClick={() => setActiveCell({ adm: r.admission_no, col: 'discount' })} className="border-r border-slate-200 px-2 py-1 text-right font-mono text-red-700 font-semibold cursor-text">
                    {cellEditing(r.admission_no, 'discount') ? (
                      <input type="number" autoFocus={!isEditingCells} onFocus={(e) => e.target.select()} onBlur={() => { if (!isEditingCells) setActiveCell(null); }} onKeyDown={(e) => { if (e.key === 'Enter' || e.key === 'Escape') setActiveCell(null); }} value={Math.abs(Number(r.discount) || 0)} onChange={(e) => updateRegCell(r.admission_no, 'discount', Number(e.target.value))} className="w-16 px-1 py-0.5 border border-amber-400 rounded text-right font-mono text-[11px] bg-white text-red-700" />
                    ) : Math.abs(Number(r.discount) || 0)}
                  </td>
                  <td onClick={() => setActiveCell({ adm: r.admission_no, col: 'admission_fee' })} className="border-r border-slate-200 px-2 py-1 text-right font-mono cursor-text">
                    {cellEditing(r.admission_no, 'admission_fee') ? (
                      <input type="number" autoFocus={!isEditingCells} onFocus={(e) => e.target.select()} onBlur={() => { if (!isEditingCells) setActiveCell(null); }} onKeyDown={(e) => { if (e.key === 'Enter' || e.key === 'Escape') setActiveCell(null); }} value={r.admission_fee} onChange={(e) => updateRegCell(r.admission_no, 'admission_fee', Number(e.target.value))} className="w-16 px-1 py-0.5 border border-amber-400 rounded text-right font-mono text-[11px] bg-white" />
                    ) : r.admission_fee}
                  </td>
                  <td onClick={() => setActiveCell({ adm: r.admission_no, col: 'annual_exam_charges' })} className="border-r border-slate-200 px-2 py-1 text-right font-mono cursor-text">
                    {cellEditing(r.admission_no, 'annual_exam_charges') ? (
                      <input type="number" autoFocus={!isEditingCells} onFocus={(e) => e.target.select()} onBlur={() => { if (!isEditingCells) setActiveCell(null); }} onKeyDown={(e) => { if (e.key === 'Enter' || e.key === 'Escape') setActiveCell(null); }} value={r.annual_exam_charges} onChange={(e) => updateRegCell(r.admission_no, 'annual_exam_charges', Number(e.target.value))} className="w-16 px-1 py-0.5 border border-amber-400 rounded text-right font-mono text-[11px] bg-white" />
                    ) : r.annual_exam_charges}
                  </td>
                  <td onClick={() => setActiveCell({ adm: r.admission_no, col: 'annual_science_charges' })} className="border-r border-slate-200 px-2 py-1 text-right font-mono cursor-text">
                    {cellEditing(r.admission_no, 'annual_science_charges') ? (
                      <input type="number" autoFocus={!isEditingCells} onFocus={(e) => e.target.select()} onBlur={() => { if (!isEditingCells) setActiveCell(null); }} onKeyDown={(e) => { if (e.key === 'Enter' || e.key === 'Escape') setActiveCell(null); }} value={r.annual_science_charges} onChange={(e) => updateRegCell(r.admission_no, 'annual_science_charges', Number(e.target.value))} className="w-16 px-1 py-0.5 border border-amber-400 rounded text-right font-mono text-[11px] bg-white" />
                    ) : r.annual_science_charges}
                  </td>
                  <td onClick={() => setActiveCell({ adm: r.admission_no, col: 'arrears' })} className="border-r border-slate-200 px-2 py-1 text-right font-mono cursor-text">
                    {cellEditing(r.admission_no, 'arrears') ? (
                      <input type="number" autoFocus={!isEditingCells} onFocus={(e) => e.target.select()} onBlur={() => { if (!isEditingCells) setActiveCell(null); }} onKeyDown={(e) => { if (e.key === 'Enter' || e.key === 'Escape') setActiveCell(null); }} value={r.arrears} onChange={(e) => updateRegCell(r.admission_no, 'arrears', Number(e.target.value))} className="w-16 px-1 py-0.5 border border-amber-400 rounded text-right font-mono text-[11px] bg-white" />
                    ) : r.arrears}
                  </td>
                  <td
                    onClick={() => setActiveCell({ adm: r.admission_no, col: 'late_fee_fine' })}
                    title={filtered[0]?.admission_no === r.admission_no ? 'Top student: editing Late Fine here applies to all visible students' : undefined}
                    className="border-r border-slate-200 px-2 py-1 text-right font-mono cursor-text"
                  >
                    {cellEditing(r.admission_no, 'late_fee_fine') ? (
                      <input type="number" autoFocus={!isEditingCells} onFocus={(e) => e.target.select()} onBlur={() => { if (!isEditingCells) setActiveCell(null); }} onKeyDown={(e) => { if (e.key === 'Enter' || e.key === 'Escape') setActiveCell(null); }} value={r.late_fee_fine} onChange={(e) => updateRegCell(r.admission_no, 'late_fee_fine', Number(e.target.value))} className="w-16 px-1 py-0.5 border border-amber-400 rounded text-right font-mono text-[11px] bg-white" />
                    ) : r.late_fee_fine}
                  </td>
                  <td className="border-r border-slate-200 px-2 py-1 text-right font-mono font-bold text-emerald-700">{p}</td>
                  <td className="border-r border-slate-200 px-2 py-1 text-right font-mono font-bold text-red-700">{bal}</td>
                  <td onClick={() => setActiveCell({ adm: r.admission_no, col: 'fee_status' })} className="border-r border-slate-200 px-2 py-1 text-center cursor-pointer">
                    {cellEditing(r.admission_no, 'fee_status') ? (
                      <select autoFocus={!isEditingCells} onBlur={() => { if (!isEditingCells) setActiveCell(null); }} onKeyDown={(e) => { if (e.key === 'Enter' || e.key === 'Escape') setActiveCell(null); }} value={r.fee_status} onChange={(e) => updateRegCell(r.admission_no, 'fee_status', e.target.value)} className="px-1 py-0.5 border border-amber-400 rounded text-[10.5px] bg-white">
                        {['Full', 'Paid', 'Partial', 'Free', 'Scholar', 'Staff Child', 'Half'].map((opt) => (
                          <option key={opt} value={opt}>{opt}</option>
                        ))}
                      </select>
                    ) : r.fee_status}
                  </td>
                  <td onClick={() => setActiveCell({ adm: r.admission_no, col: 'family_no' })} className="border-r border-slate-200 px-2 py-1 text-center font-mono cursor-text">
                    {cellEditing(r.admission_no, 'family_no') ? (
                      <input autoFocus={!isEditingCells} onFocus={(e) => e.target.select()} onBlur={() => { if (!isEditingCells) setActiveCell(null); }} onKeyDown={(e) => { if (e.key === 'Enter' || e.key === 'Escape') setActiveCell(null); }} value={r.family_no} onChange={(e) => updateRegCell(r.admission_no, 'family_no', e.target.value)} className="w-20 px-1 py-0.5 border border-amber-400 rounded text-center font-mono text-[11px] bg-white" />
                    ) : r.family_no}
                  </td>
                  <td className="border-r border-slate-200 px-2 py-1">{headStu.name}</td>
                  <td className="border-r border-slate-200 px-2 py-1">{headStu.class_name}</td>
                  <td className="border-r border-slate-200 px-2 py-1 text-center font-mono">{r.mobile || ''}</td>
                  <td className="border-r border-slate-200 px-2 py-1">{mName}</td>
                  <td className="border-r border-slate-200 px-2 py-1 text-center">{r.student_status || 'Active'}</td>
                  <td className="border-r border-slate-200 px-2 py-1">{amountToWords(b)}</td>
                  <td className="border-r border-slate-200 px-2 py-1 text-right font-mono">{r.tuition_fee}</td>
                  <td className="border-r border-slate-200 px-2 py-1 text-center font-mono">{r.session || session}</td>
                  <td className="px-2 py-1">{lastTx?.received_by || ''}</td>
                </tr>
              );
            })}
            {filtered.length === 0 && (
              <tr className="h-full">
                <td colSpan={24} className="py-10 text-center text-slate-400 align-middle">No students match the selected Fee Register filter.</td>
              </tr>
            )}
            {filtered.length > 0 && (
              <tr className="h-full pointer-events-none" aria-hidden="true">
                <td colSpan={24} className="p-0 border-0" />
              </tr>
            )}
          </tbody>
          <tfoot className="sticky bottom-0 z-10 bg-slate-200 border-t-2 border-slate-500 text-[11px] font-extrabold text-slate-900 shadow-[0_-1px_0_rgba(100,116,139,0.5)]">
            <tr>
              <td colSpan={4} className="border-r border-slate-400 px-2 py-1.5 text-right uppercase tracking-wide">
                Net Total
              </td>
              <td className="border-r border-slate-400 px-2 py-1.5 text-right font-mono bg-white">{netTotals.tuition.toLocaleString()}</td>
              <td className="border-r border-slate-400 px-2 py-1.5 text-right font-mono bg-white text-red-700">{Math.abs(netTotals.discount).toLocaleString()}</td>
              <td className="border-r border-slate-400 px-2 py-1.5 text-right font-mono bg-white">{netTotals.adm.toLocaleString()}</td>
              <td className="border-r border-slate-400 px-2 py-1.5 text-right font-mono bg-white">{netTotals.exam.toLocaleString()}</td>
              <td className="border-r border-slate-400 px-2 py-1.5 text-right font-mono bg-white">{netTotals.sci.toLocaleString()}</td>
              <td className="border-r border-slate-400 px-2 py-1.5 text-right font-mono bg-white">{netTotals.arrears.toLocaleString()}</td>
              <td className="border-r border-slate-400 px-2 py-1.5 text-right font-mono bg-white">{netTotals.fine.toLocaleString()}</td>
              <td className="border-r border-slate-400 px-2 py-1.5 text-right font-mono bg-white text-emerald-700">{netTotals.paid.toLocaleString()}</td>
              <td className="border-r border-slate-400 px-2 py-1.5 text-right font-mono bg-white text-red-700">{netTotals.bal.toLocaleString()}</td>
              <td colSpan={11} className="px-2 py-1.5 text-left whitespace-nowrap">
                <span className="mr-1">Fee Received:</span>
                <span className="bg-white border border-slate-400 px-1.5 py-0.5 font-mono text-emerald-800">{recoveryPct} %</span>
              </td>
            </tr>
          </tfoot>
        </table>
      </div>

      {/* Bottom Action Bar Row 1: Date Range, Custom Month Range & Reports */}
      <div className="bg-[#e8eeaa] border border-[#a9b35e] rounded-lg p-2 flex flex-wrap items-center gap-1.5 text-xs font-bold shrink-0">
        <span>Months</span>
        <select
          value={rangeFromMonth}
          onChange={(e) => {
            setRangeFromMonth(e.target.value);
            setMonth(e.target.value);
          }}
          className="px-2 py-1 bg-white border border-slate-400 rounded font-semibold"
          title="From Month (e.g. December)"
        >
          {[...MONTHS, ...(billSettings.custom_months || [])].map((m) => <option key={m} value={m}>{m}</option>)}
        </select>
        <span>to</span>
        <select
          value={rangeToMonth}
          onChange={(e) => setRangeToMonth(e.target.value)}
          className="px-2 py-1 bg-white border border-slate-400 rounded font-semibold"
          title="To Month (e.g. February)"
        >
          {[...MONTHS, ...(billSettings.custom_months || [])].map((m) => <option key={m} value={m}>{m}</option>)}
        </select>
        <span className="ml-1">Search from</span>
        <input type="date" value={dateFrom} onChange={(e) => setDateFrom(e.target.value)} className="px-2 py-1 bg-white border border-slate-400 rounded font-mono" />
        <span>To</span>
        <input type="date" value={dateTo} onChange={(e) => setDateTo(e.target.value)} className="px-2 py-1 bg-white border border-slate-400 rounded font-mono" />
        <button onClick={() => { setPaperSize('A4 portrait'); setPrintKind({ kind: 'daywise' }); }} className="px-3 py-1.5 bg-white hover:bg-blue-50 border border-slate-400 rounded flex items-center gap-1">
          <Printer className="w-3.5 h-3.5" /> Print daywise
        </button>
        <button onClick={() => { setPaperSize('A4 landscape'); setPrintKind({ kind: 'register_full' }); }} className="px-3 py-1.5 bg-white hover:bg-blue-50 border border-slate-400 rounded flex items-center gap-1">
          <Printer className="w-3.5 h-3.5" /> Print Fee Register
        </button>
        <button onClick={openFeeCard11x8} className="px-3 py-1.5 bg-white hover:bg-blue-50 border border-slate-400 rounded flex items-center gap-1">
          <Printer className="w-3.5 h-3.5 text-indigo-700" /> Print Fee Card (11x8 inches)
        </button>
        <button onClick={() => { setPaperSize('A4 landscape'); setPrintKind({ kind: 'head_wise' }); }} className="px-3 py-1.5 bg-white hover:bg-blue-50 border border-slate-400 rounded flex items-center gap-1">
          <Printer className="w-3.5 h-3.5" /> Print Head Wise
        </button>
        <button onClick={() => { setPaperSize('A4 landscape'); setPrintKind({ kind: 'family_wise' }); }} className="px-3 py-1.5 bg-white hover:bg-blue-50 border border-slate-400 rounded flex items-center gap-1">
          <Printer className="w-3.5 h-3.5" /> Print Family No.
        </button>
        <button onClick={() => { setPaperSize('A4 portrait'); setPrintKind({ kind: 'income_report' }); }} className="px-3 py-1.5 bg-white hover:bg-blue-50 border border-slate-400 rounded">
          Summary datewise
        </button>
        <button onClick={() => { setPaperSize('A4 landscape'); setPrintKind({ kind: 'classwise_summary' }); }} className="px-3 py-1.5 bg-white hover:bg-blue-50 border border-slate-400 rounded">
          Summary classwise received
        </button>
        <button onClick={() => { setPaperSize('A4 landscape'); setPrintKind({ kind: 'classwise_summary', allMonths: true }); }} className="px-3 py-1.5 bg-white hover:bg-blue-50 border border-slate-400 rounded">
          Fee Summary All
        </button>
      </div>

      {/* Bottom Action Bar Row 2: Vouchers, Portal, Monthly Detail, Back */}
      <div className="bg-[#cfd96b] border border-[#9ea846] rounded-lg px-1.5 py-1 flex flex-wrap items-center gap-1 text-[11px] font-bold shrink-0">
        <div className="flex items-center gap-1.5 bg-[#e8eeaa] border border-[#b4be6a] rounded px-1.5 py-1 shrink-0">
          {[
            [1, '1 Copy'],
            [2, '2 Copies'],
            [3, '3 Copies'],
            [4, '4 Copies'],
          ].map(([n, lbl]) => (
            <label key={n} className="flex items-center gap-0.5 cursor-pointer whitespace-nowrap">
              <input type="radio" name="regCopyChoice" checked={copyChoice === n} onChange={() => setCopyChoice(n as 1 | 2 | 3 | 4)} />
              {lbl}
            </label>
          ))}
        </div>
        <button
          onClick={() => {
            const typeMap: Record<number, BillPrintType> = { 1: 'single', 2: 'two', 3: 'bank3', 4: 'bank4' };
            setPrintKind({ kind: 'voucher', copyType: typeMap[copyChoice] });
          }}
          className="px-2 py-1 bg-white hover:bg-blue-50 border border-slate-400 rounded flex items-center gap-1 whitespace-nowrap"
        >
          <Printer className="w-3 h-3" /> Print Fee Bill
        </button>
        <button onClick={exportExcel} className="px-2 py-1 bg-white hover:bg-sky-50 border border-slate-400 rounded flex items-center gap-1 whitespace-nowrap">
          <Upload className="w-3 h-3 text-sky-600" /> Voucher Upload
        </button>
        <button
          onClick={() => {
            if (!selectedRow?.mobile) return;
            const clean = selectedRow.mobile.replace(/\D/g, '');
            const intl = clean.startsWith('0') ? `92${clean.slice(1)}` : clean;
            window.open(`https://wa.me/${intl}?text=${encodeURIComponent(`${schoolInfo.school_name}: Fee Bill for ${month} ${session} — Total Due: Rs. ${calcBefore(selectedRow)}`)}`, '_blank');
          }}
          className="px-2 py-1 bg-white hover:bg-green-50 border border-slate-400 rounded flex items-center gap-1 whitespace-nowrap"
        >
          <MessageCircle className="w-3 h-3 text-emerald-700" /> WhatsApp
        </button>
        <button onClick={() => alert('SIM/App SMS queue prepared for filtered students.')} className="px-2 py-1 bg-white hover:bg-amber-50 border border-slate-400 rounded flex items-center gap-1 whitespace-nowrap">
          <MessageSquare className="w-3 h-3 text-red-600" /> App SMS
        </button>
        <button onClick={() => { setPaperSize('A4 portrait'); setPrintKind({ kind: 'monthly_fee_compact' }); }} className="px-2 py-1 bg-white hover:bg-blue-50 border border-slate-400 rounded flex items-center gap-1 whitespace-nowrap">
          <Printer className="w-3 h-3" /> Monthly Fee
        </button>
        <button onClick={() => { setPaperSize('A4 portrait'); setPrintKind({ kind: 'monthly_fee_detail' }); }} className="px-2 py-1 bg-white hover:bg-blue-50 border border-slate-400 rounded flex items-center gap-1 whitespace-nowrap">
          <Printer className="w-3 h-3" /> Print Fee Monthly Detail
        </button>
        <button onClick={exportExcel} className="px-2 py-1 bg-white hover:bg-sky-50 border border-slate-400 rounded flex items-center gap-1 whitespace-nowrap">
          <Globe className="w-3 h-3 text-sky-600" /> Upload Cards
        </button>
        <button onClick={onBack} className="ml-auto px-3 py-1 bg-white hover:bg-slate-100 border border-slate-400 rounded flex items-center gap-1 font-extrabold whitespace-nowrap">
          <ArrowLeft className="w-3.5 h-3.5 text-amber-600" /> Back
        </button>
      </div>
    </div>
  );
};

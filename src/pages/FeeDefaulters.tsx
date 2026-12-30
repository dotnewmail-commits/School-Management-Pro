import React, { useEffect, useMemo, useState } from 'react';
import { compareAcademicClasses, compareSections } from '../utils/sorting/academicOrder';
import { compareStudentsDefault } from '../utils/sorting/sortRecords';
import {
  ArrowLeft,
  Download,
  Edit3,
  FileSpreadsheet,
  MessageCircle,
  Printer,
  Save,
  X,
} from 'lucide-react';
import { FeeBillDetailedRow, FeeBillSettings, FeeTransaction } from '../types';
import { PageSetupBar, PrintPaperSize } from '../components/PageSetupBar';
import { showToast } from '../utils/toast';
import { FeeBillPrintView } from '../components/FeeBillPrintView';
import { useSchoolBranding } from '../components/OfficialSignature';
import { getDefaultCurrentMonth } from '../utils/currentMonth';

const MONTHS = [
  'March', 'April', 'May', 'June', 'July', 'August',
  'September', 'October', 'November', 'December', 'January', 'February',
];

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

type DefaulterFilterMode = 'paid' | 'not_paid' | 'part_paid' | 'all' | 'not_and_part';

type PrintKind =
  | null
  | { kind: 'defaulter_list'; withDailyFine: boolean }
  | { kind: 'family_wise' }
  | { kind: 'reminder_one' }
  | { kind: 'reminder_two' }
  | { kind: 'reminder_bank' };

interface Props {
  onBack: () => void;
}

export const FeeDefaulters: React.FC<Props> = ({ onBack }) => {
  const branding = useSchoolBranding();
  const [month, setMonth] = useState(() => getDefaultCurrentMonth());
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
    if (sortCol === col) setSortDir((d) => (d === 'asc' ? 'desc' : 'asc'));
    else { setSortCol(col); setSortDir('asc'); }
  };
  const sortIcon = (col: string) => (sortCol === col ? (sortDir === 'asc' ? ' ▲' : ' ▼') : '');

  // Filters matching original FEE DEFAULTERS screen
  const [filterMode, setFilterMode] = useState<DefaulterFilterMode>('not_paid');
  const [familyFilter, setFamilyFilter] = useState('');
  const [fatherFilter, setFatherFilter] = useState('');
  const [nameMobileFilter, setNameMobileFilter] = useState('');
  const [admFilter, setAdmFilter] = useState('');
  const [classFilter, setClassFilter] = useState('All');
  const [sectionFilter, setSectionFilter] = useState('All');
  const [statusFilter, setStatusFilter] = useState('All');
  const [balanceGreater, setBalanceGreater] = useState('0');
  const [dailyFineRate, setDailyFineRate] = useState('20');

  const [printKind, setPrintKind] = useState<PrintKind>(null);
  const [paperSize, setPaperSize] = useState<PrintPaperSize>('A4 portrait');
  const [isEditing, setIsEditing] = useState(false);
  const [editedAdms, setEditedAdms] = useState<Record<number, boolean>>({});
  const [savingEdits, setSavingEdits] = useState(false);
  const hasEdits = Object.keys(editedAdms).length > 0;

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

  const formatPaidDate = (adm: number, mName: string): string => {
    const stuTxs = txByAdmMonth.get(`${adm}__${mName}`) || [];
    const lastTx = stuTxs.length > 0 ? stuTxs[stuTxs.length - 1] : null;
    if (!lastTx?.pay_date) return '';
    const s = String(lastTx.pay_date).trim();
    const iso = s.match(/^(\d{4})-(\d{2})-(\d{2})/);
    if (iso) return `${iso[3]}/${iso[2]}/${iso[1]}`;
    const dmy = s.match(/^(\d{1,2})[/-](\d{1,2})[/-](\d{4})/);
    if (dmy) return `${dmy[1].padStart(2, '0')}/${dmy[2].padStart(2, '0')}/${dmy[3]}`;
    return s;
  };

  useEffect(() => {
    setIsEditing(false);
    setEditedAdms({});
    window.api.listFeeBillsDetailed({ month_name: month, session, include_left: false }).then((list) => {
      setRows(list);
      if (list.length > 0 && selectedAdm === null) setSelectedAdm(list[0].admission_no);
    });
  }, [month, session]);

  const updateDefCell = (admNo: number, field: keyof FeeBillDetailedRow, rawVal: any) => {
    const applyAllVisible =
      field === 'late_fee_fine' && filtered.length > 0 && filtered[0].admission_no === admNo;
    const visibleSet = applyAllVisible ? new Set(filtered.map((x) => x.admission_no)) : null;

    setRows((prev) =>
      prev.map((r) => {
        const shouldUpdate = visibleSet ? visibleSet.has(r.admission_no) : r.admission_no === admNo;
        if (!shouldUpdate) return r;
        const next: FeeBillDetailedRow = { ...r, [field]: rawVal };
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

  const handleSaveDefEdits = async () => {
    const changedRows = rows.filter((r) => editedAdms[r.admission_no]);
    if (changedRows.length === 0) {
      setIsEditing(false);
      return;
    }
    setSavingEdits(true);
    try {
      await window.api.saveFeeBillsBatch({ month_name: month, session, rows: changedRows });
      setEditedAdms({});
      setIsEditing(false);
      const list = await window.api.listFeeBillsDetailed({ month_name: month, session, include_left: false });
      setRows(list);
      showToast(`Saved ${changedRows.length} defaulter bill(s) for ${month}.`);
    } catch (e: any) {
      showToast(e?.message || 'Failed to save edits', 'error');
    } finally {
      setSavingEdits(false);
    }
  };

  const handleCancelDefEdits = async () => {
    setIsEditing(false);
    setEditedAdms({});
    const list = await window.api.listFeeBillsDetailed({ month_name: month, session, include_left: false });
    setRows(list);
    showToast('Edits discarded.', 'info');
  };

  const uniqueClasses = useMemo(
    () => Array.from(new Set(rows.map((r) => r.class_name).filter(Boolean))).sort(),
    [rows]
  );

  const filtered = useMemo(() => {
    const fam = familyFilter.trim().toLowerCase();
    const fath = fatherFilter.trim().toLowerCase();
    const nm = nameMobileFilter.trim().toLowerCase();
    const adm = admFilter.trim();
    const minBal = Number(balanceGreater) || 0;

    return rows.filter((r) => {
      const before = calcBefore(r);
      const paid = Number(r.paid_amount) || 0;
      const bal = Math.max(0, before - paid - (Number(r.arrears_transferred) || 0));

      if (filterMode === 'paid' && !(bal === 0 && before > 0)) return false;
      if (filterMode === 'not_paid' && !(paid === 0 && bal > 0)) return false;
      if (filterMode === 'part_paid' && !(paid > 0 && bal > 0)) return false;
      if (filterMode === 'not_and_part' && !(bal > 0)) return false;

      if (minBal > 0 && bal <= minBal) return false;
      if (fam && String(r.family_no || '').toLowerCase() !== fam) return false;
      if (fath && !r.father_name.toLowerCase().includes(fath)) return false;
      if (nm && !(`${r.name} ${r.mobile} ${r.whatsapp_no}`.toLowerCase().includes(nm))) return false;
      if (adm && adm !== '0' && String(r.admission_no) !== adm) return false;
      if (classFilter !== 'All' && r.class_name !== classFilter) return false;
      if (sectionFilter !== 'All' && r.section !== sectionFilter) return false;
      if (statusFilter !== 'All' && r.fee_status !== statusFilter) return false;

      return true;
    }).sort((a, b) => {
      const mul = sortDir === 'asc' ? 1 : -1;
      if (sortCol === 'class_name') {
        const cmp = compareAcademicClasses(a.class_name, b.class_name, sortDir) || compareSections(a.section, b.section, sortDir);
        return cmp || compareStudentsDefault(a, b);
      }
      const getNum = (r: FeeBillDetailedRow, col: string) => {
        if (col === 'admission_no') return Number(r.admission_no) || 0;
        if (col === 'arrears') return Number(r.arrears) || 0;
        if (col === 'late_fee_fine') return Number(r.late_fee_fine) || 0;
        if (col === 'before') return calcBefore(r);
        if (col === 'after') return calcAfter(r);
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
        return String(r.admission_no || '');
      };
      const cmp = getStr(a, sortCol).localeCompare(getStr(b, sortCol), undefined, { numeric: true, sensitivity: 'base' });
      return cmp * mul || (Number(a.admission_no) - Number(b.admission_no));
    });
  }, [rows, filterMode, familyFilter, fatherFilter, nameMobileFilter, admFilter, classFilter, sectionFilter, statusFilter, balanceGreater, sortCol, sortDir]);

  const netTotals = useMemo(
    () =>
      filtered.reduce(
        (acc, r) => {
          const b = calcBefore(r);
          const a = calcAfter(r);
          const p = Number(r.paid_amount) || 0;
          const bal = Math.max(0, b - p - (Number(r.arrears_transferred) || 0));
          return {
            arrears: acc.arrears + (Number(r.arrears) || 0),
            fine: acc.fine + (Number(r.late_fee_fine) || 0),
            before: acc.before + b,
            after: acc.after + a,
            paid: acc.paid + p,
            bal: acc.bal + bal,
          };
        },
        { arrears: 0, fine: 0, before: 0, after: 0, paid: 0, bal: 0 }
      ),
    [filtered]
  );

  const selectedRow = useMemo(
    () => filtered.find((r) => r.admission_no === selectedAdm) || filtered[0] || null,
    [filtered, selectedAdm]
  );

  const exportFile = (allHeads: boolean, ext: 'xls' | 'csv') => {
    const headers = allHeads
      ? ['Adm No.', 'Name', 'Father Name', 'Class', 'Section', 'Tuition', 'Discount', 'Adm Fee', 'Exam', 'Science', 'Arrears', 'Late Fine', 'Payable Before', 'Payable After', 'Paid', 'Balance', 'Mobile', 'Family No.']
      : ['Adm No.', 'Name', 'Father Name', 'Class', 'Arrears', 'Late Fine', 'Payable Before', 'Payable After', 'Paid', 'Balance', 'Mobile', 'Family No.'];
    const lines = [headers.join(',')];
    for (const r of filtered) {
      const b = calcBefore(r);
      const a = calcAfter(r);
      const p = Number(r.paid_amount) || 0;
      const bal = Math.max(0, b - p - (Number(r.arrears_transferred) || 0));
      const rowVals = allHeads
        ? [r.admission_no, r.name, r.father_name, r.class_name, r.section, r.tuition_fee, Math.abs(Number(r.discount) || 0), r.admission_fee, r.annual_exam_charges, r.annual_science_charges, r.arrears, r.late_fee_fine, b, a, p, bal, r.mobile, r.family_no]
        : [r.admission_no, r.name, r.father_name, `${r.class_name} ${r.section}`, r.arrears, r.late_fee_fine, b, a, p, bal, r.mobile, r.family_no];
      lines.push(rowVals.map((v) => `"${String(v ?? '').replace(/"/g, '""')}"`).join(','));
    }
    const blob = new Blob([lines.join('\n')], { type: ext === 'csv' ? 'text/csv' : 'application/vnd.ms-excel' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `fee_defaulters_${month}_${session}.${ext}`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const sendSmsReminder = () => {
    if (!selectedRow) return;
    const clean = (selectedRow.mobile || '').replace(/\D/g, '');
    if (!clean) {
      showToast('No mobile number on file for selected student.', 'warning');
      return;
    }
    const intl = clean.startsWith('0') ? `92${clean.slice(1)}` : clean;
    const bal = Math.max(0, calcBefore(selectedRow) - (Number(selectedRow.paid_amount) || 0) - (Number(selectedRow.arrears_transferred) || 0));
    const msg = encodeURIComponent(
      `Fee Reminder (${schoolInfo.school_name}): Dear Parent, fee of Rs. ${bal.toLocaleString()} is due for ${selectedRow.name} (${month} ${session}). Kindly clear dues at your earliest.`
    );
    window.open(`https://wa.me/${intl}?text=${msg}`, '_blank');
  };

  // Voucher reminders reuse the exact FeeBillPrintView format
  if (printKind && (printKind.kind === 'reminder_one' || printKind.kind === 'reminder_two' || printKind.kind === 'reminder_bank' || printKind.kind === 'family_wise')) {
    const type =
      printKind.kind === 'reminder_one' ? 'single' :
      printKind.kind === 'reminder_two' ? 'two' :
      printKind.kind === 'reminder_bank' ? 'bank3' : 'family_detail';
    return (
      <FeeBillPrintView
        printType={type}
        month={month}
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
        bulkRows={printKind.kind !== 'family_wise' ? filtered : undefined}
        reminderTag={printKind.kind !== 'family_wise' ? 'Fee Reminder' : undefined}
        onClose={() => setPrintKind(null)}
      />
    );
  }

  if (printKind && printKind.kind === 'defaulter_list') {
    const grouped = new Map<string, FeeBillDetailedRow[]>();
    for (const r of filtered) {
      const k = `${r.class_name} ${r.section}`.trim() || 'Unassigned';
      if (!grouped.has(k)) grouped.set(k, []);
      grouped.get(k)!.push(r);
    }
    const entries = Array.from(grouped.entries())
      .sort((a, b) => a[0].localeCompare(b[0]))
      .map(([k, arr]) => [k, [...arr].sort((a, b) => Number(a.admission_no) - Number(b.admission_no))] as [string, FeeBillDetailedRow[]]);
    const perDay = Number(dailyFineRate) || 0;

    return (
      <div className="space-y-3 p-3 bg-slate-100 h-full overflow-y-auto print:h-auto print:overflow-visible print:p-0 print:bg-white">
        <PageSetupBar
          title={`List of all defaulter students of ${month}, ${session}`}
          documentTitle={`Fee Defaulters - ${classFilter || 'All'} - ${month} ${session}`}
          defaultSize={paperSize}
          onSizeChange={setPaperSize}
          onClose={() => setPrintKind(null)}
        />
        <div className="print-sheet bg-white mx-auto p-4 border border-slate-300 shadow-sm text-black text-[10px]" style={{ maxWidth: paperSize.includes('landscape') ? '1050px' : '780px' }}>
          <div className="flex items-start justify-between gap-3 mb-2">
            <img src="/api/asset/mono.jpg" alt="" className="w-12 h-12 object-contain shrink-0" onError={(e) => { (e.target as HTMLImageElement).style.display = 'none'; }} />
            <div className="flex-1 text-center leading-tight">
              <div className="text-base font-bold">{schoolInfo.school_name}</div>
              <div className="text-[11px] font-semibold">{schoolInfo.address}</div>
              <div className="text-[10px] font-bold">{bankAccountNo}</div>
              <div className="text-[11px] font-bold mt-0.5">
                List of all defaulter students of {month}, {session}
              </div>
            </div>
            <div className="text-[10px] font-bold shrink-0">Page 1</div>
          </div>

          <div className="space-y-3">
            {entries.map(([clsName, list]) => {
              let subBefore = 0, subAfter = 0, subPaid = 0, subBal = 0;
              return (
                <div key={clsName} className="break-inside-avoid">
                  <div className="inline-block bg-black text-white font-bold px-2 py-0.5 text-[10px] mb-0.5">
                    Class: {clsName}
                  </div>
                  <table className="w-full border-collapse border border-black text-[9.5px]">
                    <thead>
                      <tr className="bg-white font-bold">
                        <th className="border border-black p-1">Sr.<br />No.</th>
                        <th className="border border-black p-1">Admission<br />No.</th>
                        <th className="border border-black p-1 text-left">Student's Name</th>
                        <th className="border border-black p-1 text-left">Father's Name</th>
                        <th className="border border-black p-1 text-right">Payable<br />before Due</th>
                        {printKind.withDailyFine ? (
                          <>
                            <th className="border border-black p-1 text-right">Fine Per<br />day</th>
                            <th className="border border-black p-1 text-right">Total<br />Fine</th>
                            <th className="border border-black p-1 text-right">Payable<br />Amount</th>
                          </>
                        ) : (
                          <>
                            <th className="border border-black p-1 text-right">Payable<br />after Due</th>
                            <th className="border border-black p-1 text-right">Total Paid</th>
                            <th className="border border-black p-1 text-right">Balance</th>
                            <th className="border border-black p-1 text-center">Paid Date</th>
                          </>
                        )}
                        <th className="border border-black p-1 text-center">Contact #</th>
                      </tr>
                    </thead>
                    <tbody>
                      {list.map((r, i) => {
                        const b = calcBefore(r);
                        const a = calcAfter(r);
                        const p = Number(r.paid_amount) || 0;
                        const bal = Math.max(0, b - p - (Number(r.arrears_transferred) || 0));
                        subBefore += b;
                        subAfter += a;
                        subPaid += p;
                        subBal += bal;
                        return (
                          <tr key={r.admission_no}>
                            <td className="border border-black p-1 text-center">{i + 1}</td>
                            <td className="border border-black p-1 text-center font-mono">{r.admission_no}</td>
                            <td className="border border-black p-1 font-semibold uppercase">{r.name}</td>
                            <td className="border border-black p-1 uppercase">{r.father_name}</td>
                            <td className="border border-black p-1 text-right font-mono">{b}</td>
                            {printKind.withDailyFine ? (
                              <>
                                <td className="border border-black p-1 text-right font-mono">{perDay || ''}</td>
                                <td className="border border-black p-1 text-right font-mono">{Number(r.late_fee_fine) || ''}</td>
                                <td className="border border-black p-1 text-right font-mono font-bold">{a}</td>
                              </>
                            ) : (
                              <>
                                <td className="border border-black p-1 text-right font-mono">{a}</td>
                                <td className="border border-black p-1 text-right font-mono">{p || ''}</td>
                                <td className="border border-black p-1 text-right font-mono font-bold">{bal}</td>
                                <td className="border border-black p-1 text-center font-mono whitespace-nowrap">{formatPaidDate(r.admission_no, month)}</td>
                              </>
                            )}
                            <td className="border border-black p-1 text-center font-mono">{r.mobile || ''}</td>
                          </tr>
                        );
                      })}
                      <tr className="font-bold bg-slate-200">
                        <td colSpan={4} className="border border-black p-1 text-center">Sub Total of Class: {clsName}</td>
                        <td className="border border-black p-1 text-right font-mono">{subBefore}</td>
                        {printKind.withDailyFine ? (
                          <>
                            <td className="border border-black p-1 text-right font-mono">0</td>
                            <td className="border border-black p-1 text-right font-mono">0</td>
                            <td className="border border-black p-1 text-right font-mono">{subAfter}</td>
                          </>
                        ) : (
                          <>
                            <td className="border border-black p-1 text-right font-mono">{subAfter}</td>
                            <td className="border border-black p-1 text-right font-mono">{subPaid || ''}</td>
                            <td className="border border-black p-1 text-right font-mono">{subBal}</td>
                            <td className="border border-black p-1"></td>
                          </>
                        )}
                        <td className="border border-black p-1"></td>
                      </tr>
                    </tbody>
                  </table>
                </div>
              );
            })}
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="bg-[#f1f6bc] border border-[#b5be70] rounded-lg p-2 min-h-full lg:h-full lg:max-h-full overflow-y-auto lg:overflow-hidden flex flex-col gap-1.5 text-slate-900">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-3 px-2 py-1 shrink-0">
        <div className="flex items-center gap-3">
          <h1 className="text-lg font-extrabold tracking-tight text-slate-900 leading-tight">FEE DEFAULTERS</h1>
          <span className="bg-[#a8d82a] border border-[#7ea81c] rounded-full px-3 py-0.5 text-xs font-extrabold text-red-700">
            Students ({filtered.length})
          </span>
        </div>

        <div className="bg-white/90 border border-slate-400 rounded px-4 py-1 text-center flex-1 min-w-[240px] max-w-xl">
          <div className="text-sm font-extrabold">{schoolInfo.school_name}</div>
          <div className="text-xs font-semibold text-slate-700">{schoolInfo.address}</div>
          <div className="text-[11px] font-bold text-slate-600">{bankAccountNo}</div>
        </div>

        {/* Radio Modes */}
        <div className="grid grid-cols-2 gap-x-3 gap-y-1 text-xs font-bold">
          {[
            ['paid', 'Paid Students'],
            ['not_paid', 'Not Paid Students'],
            ['part_paid', 'Part Paid Students'],
            ['all', 'All Students'],
            ['not_and_part', 'Not and Part Paid'],
          ].map(([k, lbl]) => (
            <label key={k} className="flex items-center gap-1 cursor-pointer">
              <input type="radio" name="defFilterMode" checked={filterMode === k} onChange={() => setFilterMode(k as DefaulterFilterMode)} />
              {lbl}
            </label>
          ))}
        </div>

        <div className="w-14 h-14 border border-slate-500 bg-white flex items-center justify-center overflow-hidden shrink-0">
          {selectedRow ? (
            <img key={selectedRow.admission_no} src={`/api/photo/${selectedRow.admission_no}`} alt="" className="w-full h-full object-cover" onError={(e) => { (e.target as HTMLImageElement).style.display = 'none'; }} />
          ) : (
            <span className="text-[10px] text-slate-400">No Pic</span>
          )}
        </div>
      </div>

      {/* 12 Month Tabs */}
      <div className="flex flex-wrap gap-0.5 border-b border-slate-500 shrink-0">
        {MONTHS.map((m) => (
          <button
            key={m}
            onClick={() => setMonth(m)}
            className={`flex-1 min-w-[70px] px-2 py-1 text-xs font-bold border border-b-0 rounded-t transition ${
              month === m ? 'bg-white text-red-700 border-slate-600 -mb-px z-10' : 'bg-[#e3ea9d] hover:bg-[#edf3b5] text-slate-800 border-slate-400'
            }`}
          >
            {m}
          </button>
        ))}
      </div>

      {/* Filter Row */}
      <div className="bg-[#f4f8c9] border border-slate-400 px-2 py-1.5 flex flex-wrap items-end gap-2 text-xs shrink-0">
        <div>
          <label className="font-bold block">Family No.</label>
          <input value={familyFilter} onChange={(e) => setFamilyFilter(e.target.value)} className="w-20 px-2 py-1 bg-white border border-slate-400 rounded" />
        </div>
        <div>
          <label className="font-bold block">Father's Name</label>
          <input value={fatherFilter} onChange={(e) => setFatherFilter(e.target.value)} className="w-28 px-2 py-1 bg-white border border-slate-400 rounded" />
        </div>
        <div>
          <label className="font-bold block">Name or Mobile No.</label>
          <input value={nameMobileFilter} onChange={(e) => setNameMobileFilter(e.target.value)} className="w-32 px-2 py-1 bg-white border border-slate-400 rounded" />
        </div>
        <div>
          <label className="font-bold block">Admission No</label>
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
          <label className="font-bold block">Select year</label>
          <select value={session} onChange={(e) => setSession(e.target.value)} className="w-24 px-1 py-1 bg-white border border-slate-400 rounded">
            <option value="2026-2027">2026-2027</option>
            <option value="2025-2026">2025-2026</option>
          </select>
        </div>
        <div>
          <label className="font-bold block">Status</label>
          <select value={statusFilter} onChange={(e) => setStatusFilter(e.target.value)} className="w-20 px-1 py-1 bg-white border border-slate-400 rounded">
            <option value="All">All</option>
            <option value="Full">Full</option>
            <option value="Half">Half</option>
            <option value="Free">Free</option>
          </select>
        </div>
        <div>
          <label className="font-bold block">Balance Greater</label>
          <input type="number" value={balanceGreater} onChange={(e) => setBalanceGreater(e.target.value)} className="w-20 px-2 py-1 bg-white border border-slate-400 rounded font-mono text-right" />
        </div>
      </div>

      {/* Table */}
      <div className="flex-1 min-h-0 bg-white border border-slate-500 rounded overflow-auto">
        <table className="w-full min-h-full text-xs border-collapse whitespace-nowrap">
          <thead className="bg-slate-100 sticky top-0 border-b border-slate-400 font-bold text-slate-900">
            <tr>
              <th onClick={() => toggleSort('admission_no')} className="border-r border-slate-300 px-2 py-1.5 text-center cursor-pointer hover:bg-slate-200 select-none" title="Click to sort">Admission No.{sortIcon('admission_no')}</th>
              <th onClick={() => toggleSort('name')} className="border-r border-slate-300 px-2 py-1.5 text-left cursor-pointer hover:bg-slate-200 select-none" title="Click to sort">Student's Name{sortIcon('name')}</th>
              <th onClick={() => toggleSort('arrears')} className="border-r border-slate-300 px-2 py-1.5 text-right cursor-pointer hover:bg-slate-200 select-none" title="Click to sort">Arrears{sortIcon('arrears')}</th>
              <th onClick={() => toggleSort('late_fee_fine')} className="border-r border-slate-300 px-2 py-1.5 text-right cursor-pointer hover:bg-slate-200 select-none" title="Click to sort">Late Fee Fine{sortIcon('late_fee_fine')}</th>
              <th onClick={() => toggleSort('before')} className="border-r border-slate-300 px-2 py-1.5 text-right cursor-pointer hover:bg-slate-200 select-none" title="Click to sort">Payable before Due{sortIcon('before')}</th>
              <th onClick={() => toggleSort('after')} className="border-r border-slate-300 px-2 py-1.5 text-right cursor-pointer hover:bg-slate-200 select-none" title="Click to sort">Payable after Due{sortIcon('after')}</th>
              <th onClick={() => toggleSort('paid_amount')} className="border-r border-slate-300 px-2 py-1.5 text-right cursor-pointer hover:bg-slate-200 select-none" title="Click to sort">Total Paid{sortIcon('paid_amount')}</th>
              <th onClick={() => toggleSort('balance')} className="border-r border-slate-300 px-2 py-1.5 text-right cursor-pointer hover:bg-slate-200 select-none" title="Click to sort">Balance{sortIcon('balance')}</th>
              <th onClick={() => toggleSort('class_name')} className="border-r border-slate-300 px-2 py-1.5 text-left cursor-pointer hover:bg-slate-200 select-none" title="Click to sort">Class{sortIcon('class_name')}</th>
              <th className="border-r border-slate-300 px-2 py-1.5 text-center">Fee Month</th>
              <th onClick={() => toggleSort('fee_status')} className="border-r border-slate-300 px-2 py-1.5 text-center cursor-pointer hover:bg-slate-200 select-none" title="Click to sort">Fee Status{sortIcon('fee_status')}</th>
              <th onClick={() => toggleSort('family_no')} className="px-2 py-1.5 text-center cursor-pointer hover:bg-slate-200 select-none" title="Click to sort">Family No.{sortIcon('family_no')}</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-200">
            {filtered.map((r) => {
              const b = calcBefore(r);
              const a = calcAfter(r);
              const p = Number(r.paid_amount) || 0;
              const bal = Math.max(0, b - p - (Number(r.arrears_transferred) || 0));
              const isSel = selectedRow?.admission_no === r.admission_no;
              return (
                <tr key={r.admission_no} onClick={() => setSelectedAdm(r.admission_no)} className={`cursor-pointer ${isSel ? 'bg-blue-100' : 'hover:bg-slate-50'}`}>
                  <td className="border-r border-slate-200 px-2 py-1 text-center font-mono font-bold">{r.admission_no}</td>
                  <td className="border-r border-slate-200 px-2 py-1 font-semibold">{r.name}</td>
                  <td className="border-r border-slate-200 px-2 py-1 text-right font-mono">
                    {isEditing ? (
                      <input type="number" onFocus={(e) => e.target.select()} value={r.arrears} onChange={(e) => updateDefCell(r.admission_no, 'arrears', Number(e.target.value))} className="w-16 px-1 py-0.5 border border-amber-400 rounded text-right font-mono text-[11px] bg-white" />
                    ) : r.arrears}
                  </td>
                  <td
                    title={isEditing && filtered[0]?.admission_no === r.admission_no ? 'Top student: editing Late Fee Fine here applies to all visible students' : undefined}
                    className={`border-r border-slate-200 px-2 py-1 text-right font-mono ${isEditing && filtered[0]?.admission_no === r.admission_no ? 'bg-amber-50' : ''}`}
                  >
                    {isEditing ? (
                      <input type="number" onFocus={(e) => e.target.select()} value={r.late_fee_fine} onChange={(e) => updateDefCell(r.admission_no, 'late_fee_fine', Number(e.target.value))} className="w-16 px-1 py-0.5 border border-amber-400 rounded text-right font-mono text-[11px] bg-white" />
                    ) : r.late_fee_fine}
                  </td>
                  <td className="border-r border-slate-200 px-2 py-1 text-right font-mono font-bold">{b}</td>
                  <td className="border-r border-slate-200 px-2 py-1 text-right font-mono font-bold">{a}</td>
                  <td className="border-r border-slate-200 px-2 py-1 text-right font-mono text-emerald-700 font-bold">{p}</td>
                  <td className="border-r border-slate-200 px-2 py-1 text-right font-mono text-red-700 font-bold">{bal}</td>
                  <td className="border-r border-slate-200 px-2 py-1">{r.class_name} {r.section}</td>
                  <td className="border-r border-slate-200 px-2 py-1 text-center">{month}</td>
                  <td className="border-r border-slate-200 px-2 py-1 text-center">
                    {isEditing ? (
                      <select value={r.fee_status} onChange={(e) => updateDefCell(r.admission_no, 'fee_status', e.target.value)} className="px-1 py-0.5 border border-amber-400 rounded text-[10.5px] bg-white">
                        <option value="Full">Full</option>
                        <option value="Half">Half</option>
                        <option value="Free">Free</option>
                      </select>
                    ) : r.fee_status}
                  </td>
                  <td className="px-2 py-1 text-center font-mono">
                    {isEditing ? (
                      <input onFocus={(e) => e.target.select()} value={r.family_no} onChange={(e) => updateDefCell(r.admission_no, 'family_no', e.target.value)} className="w-20 px-1 py-0.5 border border-amber-400 rounded text-center font-mono text-[11px] bg-white" />
                    ) : r.family_no}
                  </td>
                </tr>
              );
            })}
            {filtered.length === 0 && (
              <tr className="h-full">
                <td colSpan={12} className="py-10 text-center text-slate-400 align-middle">No students match the selected defaulter filter.</td>
              </tr>
            )}
            {filtered.length > 0 && (
              <tr className="h-full pointer-events-none" aria-hidden="true">
                <td colSpan={12} className="p-0 border-0" />
              </tr>
            )}
          </tbody>
          <tfoot className="sticky bottom-0 z-10 bg-slate-200 border-t-2 border-slate-500 text-[11px] font-extrabold text-slate-900 shadow-[0_-1px_0_rgba(100,116,139,0.5)]">
            <tr>
              <td colSpan={2} className="border-r border-slate-400 px-2 py-1.5 text-right uppercase tracking-wide">
                Net Total
              </td>
              <td className="border-r border-slate-400 px-2 py-1.5 text-right font-mono bg-white">{netTotals.arrears.toLocaleString()}</td>
              <td className="border-r border-slate-400 px-2 py-1.5 text-right font-mono bg-white">{netTotals.fine.toLocaleString()}</td>
              <td className="border-r border-slate-400 px-2 py-1.5 text-right font-mono bg-white">{netTotals.before.toLocaleString()}</td>
              <td className="border-r border-slate-400 px-2 py-1.5 text-right font-mono bg-white">{netTotals.after.toLocaleString()}</td>
              <td className="border-r border-slate-400 px-2 py-1.5 text-right font-mono bg-white text-emerald-700">{netTotals.paid.toLocaleString()}</td>
              <td className="border-r border-slate-400 px-2 py-1.5 text-right font-mono bg-white text-red-700">{netTotals.bal.toLocaleString()}</td>
              <td colSpan={4} className="px-2 py-1.5 text-center text-[10.5px] font-semibold text-slate-700">
                {filtered.length} Defaulter{filtered.length === 1 ? '' : 's'}
              </td>
            </tr>
          </tfoot>
        </table>
      </div>

      {/* Bottom Action Bar (compact layout with Back aligned right) */}
      <div className="bg-[#cfd96b] border border-[#9ea846] rounded-lg px-1.5 py-1 flex flex-wrap items-center gap-1 text-[11px] font-bold shrink-0">
        <button onClick={() => exportFile(false, 'xls')} className="px-2 py-1 bg-white hover:bg-emerald-50 border border-slate-400 rounded flex items-center gap-1 whitespace-nowrap">
          <FileSpreadsheet className="w-3 h-3 text-emerald-700" /> Excel
        </button>
        <button onClick={() => exportFile(true, 'xls')} className="px-2 py-1 bg-white hover:bg-emerald-50 border border-slate-400 rounded whitespace-nowrap">
          Excel All Heads
        </button>
        <button
          onClick={() => exportFile(false, 'csv')}
          title={`Export to CSV ${
            filterMode === 'paid' ? 'Paid Students' :
            filterMode === 'part_paid' ? 'Part Paid Students' :
            filterMode === 'not_and_part' ? 'Not and Part Paid' :
            filterMode === 'all' ? 'All Students' :
            'Not Paid Students'
          }`}
          className="px-2 py-1 bg-white hover:bg-blue-50 border border-slate-400 rounded whitespace-nowrap"
        >
          {filterMode === 'paid' ? 'Paid Students' :
           filterMode === 'part_paid' ? 'Part Paid' :
           filterMode === 'not_and_part' ? 'Not/Part Paid' :
           filterMode === 'all' ? 'All Students' :
           'Not Paid'}
        </button>
        <button onClick={() => setPrintKind({ kind: 'reminder_one' })} className="px-2 py-1 bg-white hover:bg-blue-50 border border-slate-400 rounded whitespace-nowrap">
          1 Copy Rem.
        </button>
        <button onClick={() => setPrintKind({ kind: 'reminder_two' })} className="px-2 py-1 bg-white hover:bg-blue-50 border border-slate-400 rounded whitespace-nowrap">
          2 Copy Rem.
        </button>
        <button onClick={() => setPrintKind({ kind: 'reminder_bank' })} className="px-2 py-1 bg-white hover:bg-blue-50 border border-slate-400 rounded whitespace-nowrap">
          Bank Rem.
        </button>
        <button onClick={() => setPrintKind({ kind: 'family_wise' })} className="px-2 py-1 bg-white hover:bg-blue-50 border border-slate-400 rounded whitespace-nowrap">
          Family Wise
        </button>
        <button onClick={() => { setPaperSize('A4 portrait'); setPrintKind({ kind: 'defaulter_list', withDailyFine: false }); }} className="px-2 py-1 bg-white hover:bg-blue-50 border border-slate-400 rounded flex items-center gap-1 whitespace-nowrap">
          <Printer className="w-3 h-3" /> Print
        </button>
        <div className="flex items-center gap-1 bg-white border border-slate-400 rounded px-1.5 py-0.5 shrink-0">
          <span className="text-[10.5px]">Fine/d:</span>
          <input type="number" value={dailyFineRate} onChange={(e) => setDailyFineRate(e.target.value)} className="w-10 text-right font-mono border-b border-slate-300 focus:outline-none text-[10.5px]" />
          <button onClick={() => { setPaperSize('A4 portrait'); setPrintKind({ kind: 'defaulter_list', withDailyFine: true }); }} className="px-1.5 py-0.5 bg-blue-50 hover:bg-blue-100 rounded flex items-center gap-1 whitespace-nowrap">
            <Printer className="w-3 h-3" /> Daily Fine
          </button>
        </div>
        <button onClick={sendSmsReminder} className="px-2 py-1 bg-white hover:bg-green-50 border border-slate-400 rounded flex items-center gap-1 whitespace-nowrap">
          <MessageCircle className="w-3 h-3 text-emerald-700" /> SMS
        </button>
        <button onClick={() => exportFile(true, 'csv')} className="px-2 py-1 bg-white hover:bg-emerald-50 border border-slate-400 rounded flex items-center gap-1 whitespace-nowrap">
          <Download className="w-3 h-3 text-emerald-700" /> CSV
        </button>
        {!isEditing && !hasEdits ? (
          <button
            type="button"
            onClick={() => { setEditedAdms({}); setIsEditing(true); }}
            className="px-2 py-1 bg-white hover:bg-amber-50 border border-amber-500 text-amber-900 rounded flex items-center gap-1 whitespace-nowrap"
            title="Enable inline editing for rows and columns"
          >
            <Edit3 className="w-3 h-3" /> Edit
          </button>
        ) : (
          <div className="flex items-center gap-1">
            <button
              type="button"
              disabled={savingEdits}
              onClick={handleSaveDefEdits}
              className="px-2 py-1 bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 text-white rounded flex items-center gap-1 whitespace-nowrap"
            >
              <Save className="w-3 h-3" /> {savingEdits ? 'Saving...' : `Save (${Object.keys(editedAdms).length})`}
            </button>
            <button
              type="button"
              onClick={handleCancelDefEdits}
              className="px-2 py-1 bg-white hover:bg-slate-100 border border-slate-400 rounded flex items-center gap-1 whitespace-nowrap"
            >
              <X className="w-3 h-3" /> Cancel
            </button>
          </div>
        )}
        <button onClick={onBack} className="ml-auto px-3 py-1 bg-white hover:bg-slate-100 border border-slate-400 rounded flex items-center gap-1 font-extrabold whitespace-nowrap">
          <ArrowLeft className="w-3.5 h-3.5 text-amber-600" /> Back
        </button>
      </div>
    </div>
  );
};

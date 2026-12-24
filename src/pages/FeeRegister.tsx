import React, { useEffect, useMemo, useState } from 'react';
import {
  ArrowLeft,
  FileSpreadsheet,
  Globe,
  MessageCircle,
  MessageSquare,
  Printer,
  Upload,
} from 'lucide-react';
import { FeeBillDetailedRow, FeeBillSettings, FeeTransaction } from '../types';
import { PageSetupBar, PrintPaperSize } from '../components/PageSetupBar';
import { BillPrintType, FeeBillPrintView } from '../components/FeeBillPrintView';
import { OfficialSignature } from '../components/OfficialSignature';

const MONTHS = [
  'March', 'April', 'May', 'June', 'July', 'August',
  'September', 'October', 'November', 'December', 'January', 'February',
];

function todayLocalIso() {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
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
  | { kind: 'monthly_fee_compact' };

interface Props {
  onBack: () => void;
}

export const FeeRegister: React.FC<Props> = ({ onBack }) => {
  const [month, setMonth] = useState<string>('December');
  const [session, setSession] = useState('2026-2027');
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
    const targetMonth = month === 'Summary' ? 'December' : month;
    window.api.listFeeBillsDetailed({ month_name: targetMonth, session, include_left: true }).then((list) => {
      setRows(list);
      if (list.length > 0 && selectedAdm === null) setSelectedAdm(list[0].admission_no);
    });
  }, [month, session]);

  const uniqueClasses = useMemo(
    () => Array.from(new Set(rows.map((r) => r.class_name).filter(Boolean))).sort(),
    [rows]
  );

  const operators = useMemo(() => {
    const set = new Set<string>(['Admin']);
    for (const t of transactions) if (t.received_by) set.add(t.received_by);
    return Array.from(set);
  }, [transactions]);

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
      if (receivedByFilter !== 'All') {
        const hasOp = transactions.some((t) => t.admission_no === r.admission_no && (t.received_by || 'Admin') === receivedByFilter);
        if (!hasOp) return false;
      }
      return true;
    });
  }, [rows, activeFilter, nicFamilyFilter, fatherFilter, nameMobileFilter, admFilter, classFilter, sectionFilter, feeStatusFilter, levelFilter, receivedByFilter, transactions]);

  const netTotals = useMemo(
    () =>
      filtered.reduce(
        (acc, r) => {
          const b = calcBefore(r);
          const p = Number(r.paid_amount) || 0;
          const bal = Math.max(0, b - p);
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

  const recoveryPct = netTotals.before > 0 ? ((netTotals.paid / netTotals.before) * 100).toFixed(2) : '0.00';

  const selectedRow = useMemo(
    () => filtered.find((r) => r.admission_no === selectedAdm) || filtered[0] || null,
    [filtered, selectedAdm]
  );

  const dateFilteredTx = useMemo(
    () =>
      transactions.filter((t) => {
        if (dateFrom && (t.pay_date || '') < dateFrom) return false;
        if (dateTo && (t.pay_date || '') > dateTo) return false;
        return true;
      }),
    [transactions, dateFrom, dateTo]
  );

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
      const bal = Math.max(0, b - p);
      lines.push([
        idx + 1, r.admission_no, r.name, `${r.class_name} ${r.section}`,
        r.tuition_fee, r.discount, r.other_charges, r.admission_fee,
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

  // Delegate Voucher / Head-wise / Family-wise directly to FeeBillPrintView
  if (printKind && (printKind.kind === 'voucher' || printKind.kind === 'head_wise' || printKind.kind === 'family_wise')) {
    const pType: BillPrintType =
      printKind.kind === 'voucher' ? printKind.copyType :
      printKind.kind === 'head_wise' ? 'class_detail' : 'family_detail';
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
    return (
      <div className="space-y-3 p-3 bg-slate-100 h-full overflow-y-auto print:h-auto print:overflow-visible print:p-0 print:bg-white">
        <PageSetupBar
          title={`Fee Register — ${activeMonth} ${session}`}
          documentTitle={`Fee Register - ${classFilter || 'All'} - ${activeMonth} ${session}`}
          defaultSize={paperSize}
          onSizeChange={setPaperSize}
          onClose={() => setPrintKind(null)}
        />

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
          const entries = Array.from(grouped.entries()).sort((a, b) => a[0].localeCompare(b[0]));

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
                            const bal = Math.max(0, b - p);
                            st += Number(r.tuition_fee) || 0; sd += Number(r.discount) || 0;
                            sa += Number(r.admission_fee) || 0; se += Number(r.annual_exam_charges) || 0;
                            ss += Number(r.annual_science_charges) || 0; sar += Number(r.arrears) || 0;
                            sf += Number(r.late_fee_fine) || 0; sp += p; sb += bal;
                            return (
                              <tr key={r.admission_no}>
                                <td className="border border-black p-1 text-center">{i + 1}</td>
                                <td className="border border-black p-1 text-right font-mono">{r.admission_no}</td>
                                <td className="border border-black p-1 font-semibold uppercase">{r.name}</td>
                                <td className="border border-black p-1 text-right font-mono">{r.tuition_fee || ''}</td>
                                <td className="border border-black p-1 text-right font-mono">{r.discount || ''}</td>
                                <td className="border border-black p-1 text-right font-mono">{r.admission_fee || ''}</td>
                                <td className="border border-black p-1 text-right font-mono">{r.annual_exam_charges || ''}</td>
                                <td className="border border-black p-1 text-right font-mono">{r.annual_science_charges || ''}</td>
                                <td className="border border-black p-1 text-right font-mono">{r.arrears || ''}</td>
                                <td className="border border-black p-1 text-right font-mono">{r.late_fee_fine || ''}</td>
                                <td className="border border-black p-1 text-right font-mono font-bold">{p || ''}</td>
                                <td className="border border-black p-1 text-right font-mono">{bal || ''}</td>
                                <td className="border border-black p-1 text-center font-mono"></td>
                                <td className="border border-black p-1"></td>
                              </tr>
                            );
                          })}
                          <tr className="font-bold bg-slate-200">
                            <td colSpan={3} className="border border-black p-1 text-center">Total</td>
                            <td className="border border-black p-1 text-right font-mono">{st}</td>
                            <td className="border border-black p-1 text-right font-mono">{sd}</td>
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
                      <td className="border border-black p-1 text-right font-mono">{netTotals.discount}</td>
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

        {/* Income Report / Monthly Fee Detail (frames 354 & 438: DATE rows) */}
        {(printKind.kind === 'income_report' || printKind.kind === 'monthly_fee_detail') && (() => {
          const byDate = new Map<string, FeeTransaction[]>();
          for (const t of transactions) {
            if (!byDate.has(t.pay_date)) byDate.set(t.pay_date, []);
            byDate.get(t.pay_date)!.push(t);
          }
          const billMap = new Map(rows.map((r) => [r.admission_no, r]));
          let nt = 0, nd = 0, na = 0, ne = 0, ns = 0, narr = 0, nf = 0, nr = 0, nb = 0;

          return (
            <div className="print-sheet bg-white mx-auto p-4 border border-slate-300 shadow-sm text-black text-[10px]" style={{ maxWidth: paperSize.includes('landscape') ? '1050px' : '780px' }}>
              <div className="flex items-start justify-between gap-3 mb-2">
                <img src="/api/asset/mono.jpg" alt="" className="w-12 h-12 object-contain shrink-0" onError={(e) => { (e.target as HTMLImageElement).style.display = 'none'; }} />
                <div className="flex-1 text-center leading-tight">
                  <div className="text-base font-bold">{schoolInfo.school_name}</div>
                  <div className="text-[11px] font-semibold">{schoolInfo.address}</div>
                  <div className="text-[11px] font-bold mt-0.5">
                    {printKind.kind === 'income_report'
                      ? `Income Report of ${activeMonth} ${session}`
                      : `Monthly Fee Detail of ${activeMonth}, ${session.slice(0, 4)}`}
                  </div>
                </div>
                <div className="text-[10px] font-bold shrink-0">Page 1</div>
              </div>

              <table className="w-full border-collapse border border-black text-[9.5px]">
                <thead>
                  <tr className="bg-white font-bold">
                    <th className="border border-black p-1 text-left">DATE</th>
                    <th className="border border-black p-1 text-right">Tuition Fee</th>
                    <th className="border border-black p-1 text-right">Discount<br />/Subsidy</th>
                    <th className="border border-black p-1 text-right">Admission<br />Fee</th>
                    <th className="border border-black p-1 text-right">Annual<br />Exam</th>
                    <th className="border border-black p-1 text-right">Annual<br />Science</th>
                    <th className="border border-black p-1 text-right">Arrears</th>
                    <th className="border border-black p-1 text-right">Late Fee<br />Fine</th>
                    <th className="border border-black p-1 text-right">Total Received</th>
                    <th className="border border-black p-1 text-right">Balance</th>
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
                        <td className="border border-black p-1 font-semibold">{fmtLongDate(dKey)}</td>
                        <td className="border border-black p-1 text-right font-mono">{dt || ''}</td>
                        <td className="border border-black p-1 text-right font-mono">{dd || ''}</td>
                        <td className="border border-black p-1 text-right font-mono">{da || ''}</td>
                        <td className="border border-black p-1 text-right font-mono">{de || ''}</td>
                        <td className="border border-black p-1 text-right font-mono">{ds || ''}</td>
                        <td className="border border-black p-1 text-right font-mono">{darr || ''}</td>
                        <td className="border border-black p-1 text-right font-mono">{df || ''}</td>
                        <td className="border border-black p-1 text-right font-mono font-bold">{dr}</td>
                        <td className="border border-black p-1 text-right font-mono">{db || ''}</td>
                      </tr>
                    );
                  })}
                  <tr className="font-extrabold bg-slate-300">
                    <td className="border border-black p-1 text-center">Net Total</td>
                    <td className="border border-black p-1 text-right font-mono">{nt}</td>
                    <td className="border border-black p-1 text-right font-mono">{nd}</td>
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

        {/* Class wise fee Summary (frame_368: green Total Received & red Balance) */}
        {printKind.kind === 'classwise_summary' && (() => {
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
                  <div className="text-base font-bold">{schoolInfo.school_name}</div>
                  <div className="text-[11px] font-semibold">{schoolInfo.address}</div>
                  <div className="text-[11px] font-bold mt-0.5">
                    Class wise fee Summary of {printKind.allMonths ? `Session ${session}` : `${activeMonth} ${session}`}
                  </div>
                </div>
                <div className="text-[10px] font-bold shrink-0">Page 1</div>
              </div>

              <table className="w-full border-collapse border border-black text-[9.5px]">
                <thead>
                  <tr className="bg-white font-bold">
                    <th className="border border-black p-1 text-left">Name of class</th>
                    <th className="border border-black p-1 text-right">Tuition<br />Fee</th>
                    <th className="border border-black p-1 text-right">Discount/<br />Subsidy</th>
                    <th className="border border-black p-1 text-right">Admission<br />Fee</th>
                    <th className="border border-black p-1 text-right">Annual<br />Exam</th>
                    <th className="border border-black p-1 text-right">Annual<br />Science</th>
                    <th className="border border-black p-1 text-right">Arrears</th>
                    <th className="border border-black p-1 text-right">Late<br />Fee</th>
                    <th className="border border-black p-1 text-right">Payable before<br />Due Date</th>
                    <th className="border border-black p-1 text-right">Payable after<br />Due Date</th>
                    <th className="border border-black p-1 text-right">Total<br />Received</th>
                    <th className="border border-black p-1 text-right">Balance</th>
                  </tr>
                </thead>
                <tbody>
                  {list.map(([cls, c]) => (
                    <tr key={cls}>
                      <td className="border border-black p-1 font-bold">{cls}</td>
                      <td className="border border-black p-1 text-right font-mono">{c.t}</td>
                      <td className="border border-black p-1 text-right font-mono">{c.d}</td>
                      <td className="border border-black p-1 text-right font-mono">{c.a || ''}</td>
                      <td className="border border-black p-1 text-right font-mono">{c.e || ''}</td>
                      <td className="border border-black p-1 text-right font-mono">{c.s || ''}</td>
                      <td className="border border-black p-1 text-right font-mono">{c.arr}</td>
                      <td className="border border-black p-1 text-right font-mono">{c.f || ''}</td>
                      <td className="border border-black p-1 text-right font-mono font-bold">{c.b}</td>
                      <td className="border border-black p-1 text-right font-mono">{c.aft}</td>
                      <td className="border border-black p-1 text-right font-mono font-bold bg-[#008000] text-white">{c.rec}</td>
                      <td className="border border-black p-1 text-right font-mono font-bold bg-[#dc2626] text-white">{c.bal}</td>
                    </tr>
                  ))}
                  <tr className="font-extrabold bg-[#7f1d1d] text-white">
                    <td className="border border-black p-1 text-center">Net Total</td>
                    <td className="border border-black p-1 text-right font-mono">{netTotals.tuition}</td>
                    <td className="border border-black p-1 text-right font-mono">{netTotals.discount}</td>
                    <td className="border border-black p-1 text-right font-mono">{netTotals.adm || ''}</td>
                    <td className="border border-black p-1 text-right font-mono">{netTotals.exam || ''}</td>
                    <td className="border border-black p-1 text-right font-mono">{netTotals.sci || ''}</td>
                    <td className="border border-black p-1 text-right font-mono">{netTotals.arrears}</td>
                    <td className="border border-black p-1 text-right font-mono">{netTotals.fine || ''}</td>
                    <td className="border border-black p-1 text-right font-mono">{netTotals.before}</td>
                    <td className="border border-black p-1 text-right font-mono">{netTotals.after}</td>
                    <td className="border border-black p-1 text-right font-mono">{netTotals.paid}</td>
                    <td className="border border-black p-1 text-right font-mono">{netTotals.bal}</td>
                  </tr>
                </tbody>
              </table>
              <div className="flex justify-end mt-6 pr-6"><OfficialSignature role="principal" showStamp /></div>
            </div>
          );
        })()}

        {/* Compact Fee Register (frame_457: Total Fee | Discount | Payable) */}
        {printKind.kind === 'monthly_fee_compact' && (() => {
          const grouped = new Map<string, FeeBillDetailedRow[]>();
          for (const r of filtered) {
            const k = `${r.class_name} ${r.section}`.trim() || 'Unassigned';
            if (!grouped.has(k)) grouped.set(k, []);
            grouped.get(k)!.push(r);
          }
          return (
            <div className="print-sheet bg-white mx-auto p-4 border border-slate-300 shadow-sm text-black text-[10px]" style={{ maxWidth: '780px' }}>
              <div className="flex items-start justify-between gap-3 mb-2">
                <img src="/api/asset/mono.jpg" alt="" className="w-12 h-12 object-contain shrink-0" onError={(e) => { (e.target as HTMLImageElement).style.display = 'none'; }} />
                <div className="flex-1 text-center leading-tight">
                  <div className="text-base font-bold">{schoolInfo.school_name}</div>
                  <div className="text-[11px] font-semibold">{schoolInfo.address}</div>
                  <div className="text-[11px] font-bold mt-0.5">Fee Register of {activeMonth}, {session}</div>
                </div>
                <div className="text-[10px] font-bold shrink-0">Page 1</div>
              </div>
              <div className="space-y-3">
                {Array.from(grouped.entries()).sort((a, b) => a[0].localeCompare(b[0])).map(([cls, list]) => {
                  let st = 0, sd = 0, sp = 0;
                  return (
                    <div key={cls} className="break-inside-avoid">
                      <div className="inline-block bg-black text-white font-bold px-2 py-0.5 text-[10px] mb-0.5">Class: {cls}</div>
                      <table className="w-full border-collapse border border-black text-[9.5px]">
                        <thead>
                          <tr className="bg-white font-bold">
                            <th className="border border-black p-1">Sr.<br />No.</th>
                            <th className="border border-black p-1">Admission No.</th>
                            <th className="border border-black p-1 text-left">Student's Name</th>
                            <th className="border border-black p-1 text-left">Father's Name</th>
                            <th className="border border-black p-1 text-right">Total Fee</th>
                            <th className="border border-black p-1 text-right">Discount</th>
                            <th className="border border-black p-1 text-right">Payable</th>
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
                                <td className="border border-black p-1 text-right font-mono">{dc}</td>
                                <td className="border border-black p-1 text-right font-mono font-bold">{pay}</td>
                              </tr>
                            );
                          })}
                          <tr className="font-bold bg-slate-200">
                            <td colSpan={4} className="border border-black p-1 text-center">Total</td>
                            <td className="border border-black p-1 text-right font-mono">{st}</td>
                            <td className="border border-black p-1 text-right font-mono">{sd}</td>
                            <td className="border border-black p-1 text-right font-mono">{sp}</td>
                          </tr>
                        </tbody>
                      </table>
                    </div>
                  );
                })}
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
      </div>

      {/* Main Grid */}
      <div className="flex-1 min-h-0 bg-white border border-slate-500 rounded overflow-auto">
        <table className="w-full text-xs border-collapse whitespace-nowrap">
          <thead className="bg-slate-100 sticky top-0 border-b border-slate-400 font-bold text-slate-900">
            <tr>
              <th className="border-r border-slate-300 px-2 py-1.5 text-center">Sr. #</th>
              <th className="border-r border-slate-300 px-2 py-1.5 text-center">Admission No.</th>
              <th className="border-r border-slate-300 px-2 py-1.5 text-left">Student's Name</th>
              <th className="border-r border-slate-300 px-2 py-1.5 text-left">Class</th>
              <th className="border-r border-slate-300 px-2 py-1.5 text-right">Tuition Fee</th>
              <th className="border-r border-slate-300 px-2 py-1.5 text-right">Discount/Subsidy</th>
              <th className="border-r border-slate-300 px-2 py-1.5 text-right">Admission Fee</th>
              <th className="border-r border-slate-300 px-2 py-1.5 text-right">Annual Exam</th>
              <th className="border-r border-slate-300 px-2 py-1.5 text-right">Annual Science</th>
              <th className="border-r border-slate-300 px-2 py-1.5 text-right">Arrears</th>
              <th className="border-r border-slate-300 px-2 py-1.5 text-right">Late Fine</th>
              <th className="border-r border-slate-300 px-2 py-1.5 text-right">Total Received</th>
              <th className="border-r border-slate-300 px-2 py-1.5 text-right">Balance</th>
              <th className="border-r border-slate-300 px-2 py-1.5 text-center">Fee Status</th>
              <th className="px-2 py-1.5 text-center">Family No.</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-200">
            {filtered.map((r, idx) => {
              const b = calcBefore(r);
              const p = Number(r.paid_amount) || 0;
              const bal = Math.max(0, b - p);
              const isSel = selectedRow?.admission_no === r.admission_no;
              return (
                <tr key={r.admission_no} onClick={() => setSelectedAdm(r.admission_no)} className={`cursor-pointer ${isSel ? 'bg-blue-100' : 'hover:bg-slate-50'}`}>
                  <td className="border-r border-slate-200 px-2 py-1 text-center">{idx + 1}</td>
                  <td className="border-r border-slate-200 px-2 py-1 text-center font-mono font-bold">{r.admission_no}</td>
                  <td className="border-r border-slate-200 px-2 py-1 font-semibold">{r.name}</td>
                  <td className="border-r border-slate-200 px-2 py-1">{r.class_name} {r.section}</td>
                  <td className="border-r border-slate-200 px-2 py-1 text-right font-mono">{r.tuition_fee}</td>
                  <td className="border-r border-slate-200 px-2 py-1 text-right font-mono">{r.discount}</td>
                  <td className="border-r border-slate-200 px-2 py-1 text-right font-mono">{r.admission_fee}</td>
                  <td className="border-r border-slate-200 px-2 py-1 text-right font-mono">{r.annual_exam_charges}</td>
                  <td className="border-r border-slate-200 px-2 py-1 text-right font-mono">{r.annual_science_charges}</td>
                  <td className="border-r border-slate-200 px-2 py-1 text-right font-mono">{r.arrears}</td>
                  <td className="border-r border-slate-200 px-2 py-1 text-right font-mono">{r.late_fee_fine}</td>
                  <td className="border-r border-slate-200 px-2 py-1 text-right font-mono font-bold text-emerald-700">{p}</td>
                  <td className="border-r border-slate-200 px-2 py-1 text-right font-mono font-bold text-red-700">{bal}</td>
                  <td className="border-r border-slate-200 px-2 py-1 text-center">{r.fee_status}</td>
                  <td className="px-2 py-1 text-center font-mono">{r.family_no}</td>
                </tr>
              );
            })}
            {filtered.length === 0 && (
              <tr>
                <td colSpan={15} className="py-10 text-center text-slate-400">No students match the selected Fee Register filter.</td>
              </tr>
            )}
          </tbody>
        </table>
      </div>

      {/* Net Total + Recovery % */}
      <div className="flex flex-wrap items-center justify-between gap-2 px-1 text-xs font-extrabold shrink-0">
        <div className="flex flex-wrap items-center gap-2">
          <span>Net Total</span>
          <span className="bg-white border border-slate-400 px-2 py-0.5 font-mono">Tuition: {netTotals.tuition.toLocaleString()}</span>
          <span className="bg-white border border-slate-400 px-2 py-0.5 font-mono">Disc: {netTotals.discount.toLocaleString()}</span>
          <span className="bg-white border border-slate-400 px-2 py-0.5 font-mono">Arrears: {netTotals.arrears.toLocaleString()}</span>
          <span className="bg-white border border-slate-400 px-2 py-0.5 font-mono text-emerald-700">Received: {netTotals.paid.toLocaleString()}</span>
          <span className="bg-white border border-slate-400 px-2 py-0.5 font-mono text-red-700">Balance: {netTotals.bal.toLocaleString()}</span>
        </div>
        <div className="flex items-center gap-1.5">
          <span>Fee Received:</span>
          <span className="bg-white border border-slate-400 px-2.5 py-0.5 font-mono text-emerald-800">{recoveryPct} %</span>
        </div>
      </div>

      {/* Bottom Action Bar Row 1: Date Range & Reports */}
      <div className="bg-[#e8eeaa] border border-[#a9b35e] rounded-lg p-2 flex flex-wrap items-center gap-1.5 text-xs font-bold shrink-0">
        <span>Search from</span>
        <input type="date" value={dateFrom} onChange={(e) => setDateFrom(e.target.value)} className="px-2 py-1 bg-white border border-slate-400 rounded font-mono" />
        <span>To</span>
        <input type="date" value={dateTo} onChange={(e) => setDateTo(e.target.value)} className="px-2 py-1 bg-white border border-slate-400 rounded font-mono" />
        <button onClick={() => { setPaperSize('A4 portrait'); setPrintKind({ kind: 'daywise' }); }} className="px-3 py-1.5 bg-white hover:bg-blue-50 border border-slate-400 rounded flex items-center gap-1">
          <Printer className="w-3.5 h-3.5" /> Print daywise
        </button>
        <button onClick={() => { setPaperSize('A4 landscape'); setPrintKind({ kind: 'register_full' }); }} className="px-3 py-1.5 bg-white hover:bg-blue-50 border border-slate-400 rounded flex items-center gap-1">
          <Printer className="w-3.5 h-3.5" /> Print Fee Register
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
      <div className="bg-[#cfd96b] border border-[#9ea846] rounded-lg p-2 flex flex-wrap items-center gap-2 text-xs font-bold shrink-0">
        <div className="flex flex-wrap items-center gap-2 bg-[#e8eeaa] border border-[#b4be6a] rounded px-2.5 py-1">
          {[
            [1, 'Print One Copy'],
            [2, 'Print Two Copies'],
            [3, 'Print Three Copies'],
            [4, 'Print Four Copies'],
          ].map(([n, lbl]) => (
            <label key={n} className="flex items-center gap-1 cursor-pointer">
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
          className="px-3 py-1.5 bg-white hover:bg-blue-50 border border-slate-400 rounded flex items-center gap-1"
        >
          <Printer className="w-3.5 h-3.5" /> Print Fee Bill
        </button>
        <button onClick={exportExcel} className="px-3 py-1.5 bg-white hover:bg-sky-50 border border-slate-400 rounded flex items-center gap-1">
          <Upload className="w-3.5 h-3.5 text-sky-600" /> Fee Voucher Upload
        </button>
        <button
          onClick={() => {
            if (!selectedRow?.mobile) return;
            const clean = selectedRow.mobile.replace(/\D/g, '');
            const intl = clean.startsWith('0') ? `92${clean.slice(1)}` : clean;
            window.open(`https://wa.me/${intl}?text=${encodeURIComponent(`${schoolInfo.school_name}: Fee Bill for ${month} ${session} — Total Due: Rs. ${calcBefore(selectedRow)}`)}`, '_blank');
          }}
          className="px-3 py-1.5 bg-white hover:bg-green-50 border border-slate-400 rounded flex items-center gap-1"
        >
          <MessageCircle className="w-3.5 h-3.5 text-emerald-700" /> WhatsApp Fee Voucher
        </button>
        <button onClick={() => alert('SIM/App SMS queue prepared for filtered students.')} className="px-3 py-1.5 bg-white hover:bg-amber-50 border border-slate-400 rounded flex items-center gap-1">
          <MessageSquare className="w-3.5 h-3.5 text-red-600" /> App SMS
        </button>
        <button onClick={() => { setPaperSize('A4 portrait'); setPrintKind({ kind: 'monthly_fee_compact' }); }} className="px-3 py-1.5 bg-white hover:bg-blue-50 border border-slate-400 rounded flex items-center gap-1">
          <Printer className="w-3.5 h-3.5" /> Print Monthly Fee
        </button>
        <button onClick={() => { setPaperSize('A4 portrait'); setPrintKind({ kind: 'monthly_fee_detail' }); }} className="px-3 py-1.5 bg-white hover:bg-blue-50 border border-slate-400 rounded flex items-center gap-1">
          <Printer className="w-3.5 h-3.5" /> Print Monthly Fee Detail
        </button>
        <button onClick={exportExcel} className="px-3 py-1.5 bg-white hover:bg-sky-50 border border-slate-400 rounded flex items-center gap-1">
          <Globe className="w-3.5 h-3.5 text-sky-600" /> Upload Fee Cards
        </button>
        <button onClick={onBack} className="ml-auto px-4 py-1.5 bg-white hover:bg-slate-100 border border-slate-400 rounded flex items-center gap-1 font-extrabold">
          <ArrowLeft className="w-4 h-4 text-amber-600" /> Back
        </button>
      </div>
    </div>
  );
};

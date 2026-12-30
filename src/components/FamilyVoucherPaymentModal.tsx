import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Calculator, CheckCircle2, Printer, Search, Users, Wallet, X } from 'lucide-react';
import { PageSetupBar, PrintPaperSize } from './PageSetupBar';
import { OfficialSignature, useSchoolBranding } from './OfficialSignature';
import { printWithTitle } from '../utils/printTitle';

interface ChildDueRow {
  admission_no: number;
  name: string;
  father_name: string;
  class_name: string;
  section: string;
  bill_id: number | null;
  bill_no: string;
  tuition_fee: number;
  discount: number;
  arrears: number;
  late_fee_fine: number;
  total_amount: number;
  paid_amount: number;
  due_amount: number;
  status: string;
  issued_date: string;
  due_date: string;
}

interface FamilyDuesData {
  found: boolean;
  family_no: string;
  father_name: string;
  father_nic: string;
  mobile: string;
  month_name: string;
  session: string;
  children: ChildDueRow[];
  family_total_due: number;
  family_total_billed: number;
  family_total_paid: number;
}

interface Props {
  initialFamilyNo?: string;
  initialFatherNic?: string;
  initialAdmissionNo?: number;
  month: string;
  session: string;
  onPaymentCompleted: () => void;
  onClose: () => void;
}

function computeProportionalAllocations(children: ChildDueRow[], totalPayment: number): Record<number, number> {
  const pay = Math.max(0, Math.round(Number(totalPayment) || 0));
  const totalDue = children.reduce((s, c) => s + Math.max(0, c.due_amount), 0);
  const map: Record<number, number> = {};
  for (const c of children) map[c.admission_no] = 0;
  if (pay <= 0 || totalDue <= 0) return map;

  const target = Math.min(pay, totalDue);
  const shares = children.map((c) => {
    const due = Math.max(0, c.due_amount);
    if (due <= 0) return { adm: c.admission_no, due: 0, floorVal: 0, rem: 0 };
    const exact = (target * due) / totalDue;
    const floorVal = Math.min(due, Math.floor(exact));
    return { adm: c.admission_no, due, floorVal, rem: exact - floorVal };
  });

  let allocated = 0;
  for (const s of shares) {
    map[s.adm] = s.floorVal;
    allocated += s.floorVal;
  }
  let leftover = target - allocated;
  const byRem = [...shares].sort((a, b) => b.rem - a.rem || a.adm - b.adm);
  for (const s of byRem) {
    if (leftover <= 0) break;
    if (map[s.adm] < s.due) {
      map[s.adm] += 1;
      leftover--;
    }
  }
  return map;
}

export const FamilyVoucherPaymentModal: React.FC<Props> = ({
  initialFamilyNo = '',
  initialFatherNic = '',
  initialAdmissionNo,
  month,
  session,
  onPaymentCompleted,
  onClose,
}) => {
  const branding = useSchoolBranding();
  const [query, setQuery] = useState(initialFamilyNo || initialFatherNic || (initialAdmissionNo ? String(initialAdmissionNo) : ''));
  const [loading, setLoading] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');
  const [familyData, setFamilyData] = useState<FamilyDuesData | null>(null);

  const [paymentAmount, setPaymentAmount] = useState<string>('');
  const [payDate, setPayDate] = useState<string>(() => new Date().toISOString().slice(0, 10));
  const [payMethod, setPayMethod] = useState<string>('Cash');
  const [payNote, setPayNote] = useState<string>('');
  const [allocMap, setAllocMap] = useState<Record<number, number>>({});
  const [manualOverride, setManualOverride] = useState(false);

  const [viewMode, setViewMode] = useState<'form' | 'voucher_pdf' | 'receipt_pdf'>('form');
  const [receiptCopyMode, setReceiptCopyMode] = useState<'single' | 'two'>('two');
  const [receiptData, setReceiptData] = useState<any>(null);
  const [paperSize, setPaperSize] = useState<PrintPaperSize>('A4 portrait');

  const runLookup = useCallback(async (opts?: { family_no?: string; father_nic?: string; admission_no?: number }) => {
    setLoading(true);
    setErrorMsg('');
    try {
      const q = (opts?.family_no ?? opts?.father_nic ?? query).trim();
      const isNicLike = q.replace(/[\s-]/g, '').length >= 9 && /^\d+$/.test(q.replace(/[\s-]/g, ''));
      const res = await window.api.lookupFamilyDues({
        family_no: opts?.family_no ?? (!isNicLike ? q : ''),
        father_nic: opts?.father_nic ?? (isNicLike ? q : ''),
        admission_no: opts?.admission_no ?? (!q ? initialAdmissionNo : undefined),
        month_name: month,
        session,
      });
      setFamilyData(res);
      if (!res.found) {
        setErrorMsg('No active linked siblings found for that Family No. or Father CNIC.');
        setPaymentAmount('');
        setAllocMap({});
      } else {
        const defPay = res.family_total_due;
        setPaymentAmount(String(defPay));
        setAllocMap(computeProportionalAllocations(res.children, defPay));
        setManualOverride(false);
      }
    } catch (err: any) {
      setErrorMsg(err?.message || 'Failed to look up family dues.');
    } finally {
      setLoading(false);
    }
  }, [query, initialAdmissionNo, month, session]);

  useEffect(() => {
    if (initialFamilyNo || initialFatherNic || initialAdmissionNo) {
      runLookup({
        family_no: initialFamilyNo || undefined,
        father_nic: initialFatherNic || undefined,
        admission_no: initialAdmissionNo,
      });
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const numericPay = Math.max(0, Math.round(Number(paymentAmount) || 0));

  const handlePaymentAmountChange = (val: string) => {
    setPaymentAmount(val);
    const num = Math.max(0, Math.round(Number(val) || 0));
    if (familyData && !manualOverride) {
      setAllocMap(computeProportionalAllocations(familyData.children, num));
    }
  };

  const resetProportional = () => {
    if (!familyData) return;
    setManualOverride(false);
    setAllocMap(computeProportionalAllocations(familyData.children, numericPay));
  };

  const totalAllocated = useMemo(() => {
    if (!familyData) return 0;
    return familyData.children.reduce((s, c) => s + Math.max(0, Math.round(Number(allocMap[c.admission_no]) || 0)), 0);
  }, [familyData, allocMap]);

  const remainingFamilyBalance = useMemo(() => {
    if (!familyData) return 0;
    return Math.max(0, familyData.family_total_due - numericPay);
  }, [familyData, numericPay]);

  const allocationError = useMemo(() => {
    if (!familyData || !familyData.found) return '';
    if (familyData.family_total_due <= 0) return 'All children in this family have 0 due for this month.';
    if (numericPay <= 0) return 'Enter a payment amount greater than 0.';
    if (numericPay > familyData.family_total_due) {
      return `Payment Rs. ${numericPay.toLocaleString()} exceeds total family due Rs. ${familyData.family_total_due.toLocaleString()}.`;
    }
    for (const c of familyData.children) {
      const a = Math.max(0, Math.round(Number(allocMap[c.admission_no]) || 0));
      if (a > c.due_amount) {
        return `Allocation for ${c.name} (Rs. ${a.toLocaleString()}) exceeds their due (Rs. ${c.due_amount.toLocaleString()}).`;
      }
    }
    if (totalAllocated !== numericPay) {
      return `Allocated sum (Rs. ${totalAllocated.toLocaleString()}) must equal payment (Rs. ${numericPay.toLocaleString()}).`;
    }
    return '';
  }, [familyData, numericPay, allocMap, totalAllocated]);

  const handleSubmitPayment = async () => {
    if (!familyData || allocationError) return;
    setSubmitting(true);
    setErrorMsg('');
    try {
      const idem = `fam-${familyData.family_no}-${month}-${Date.now()}`;
      const allocations = familyData.children.map((c) => ({
        admission_no: c.admission_no,
        amount: Math.max(0, Math.round(Number(allocMap[c.admission_no]) || 0)),
      }));
      const res = await window.api.collectFamilyPayment({
        family_no: familyData.family_no,
        father_nic: familyData.father_nic,
        month_name: month,
        session,
        amount: numericPay,
        pay_date: payDate,
        payment_method: payMethod,
        note: payNote,
        idempotency_key: idem,
        allocations,
      });
      setReceiptData(res.receipt);
      setViewMode('receipt_pdf');
      onPaymentCompleted();
    } catch (err: any) {
      setErrorMsg(err?.message || 'Failed to record family payment.');
    } finally {
      setSubmitting(false);
    }
  };

  if (viewMode === 'voucher_pdf' && familyData) {
    return (
      <div className="fixed inset-0 z-50 bg-slate-100 overflow-y-auto print:static print:bg-white print:overflow-visible">
        <PageSetupBar
          title={`Family Voucher — ${familyData.family_no} (${month})`}
          documentTitle={`Family Voucher - ${familyData.family_no} - ${month}`}
          defaultSize={paperSize}
          onSizeChange={setPaperSize}
          onClose={() => setViewMode('form')}
        />
        <div className="print-sheet max-w-[195mm] mx-auto my-4 bg-white border border-black p-5 text-black text-xs space-y-4 print:my-0 print:border-0">
          <div className="flex items-center justify-between border-b-2 border-black pb-3">
            <div className="flex items-center gap-3">
              <img src="/api/asset/mono.jpg" alt="" className="w-12 h-12 object-contain" onError={(e) => { (e.target as HTMLImageElement).style.display = 'none'; }} />
              <div>
                <h1 className="text-base font-extrabold uppercase">{branding?.school_name || 'School Management Pro'}</h1>
                {branding?.address && <div className="text-[11px]">{branding.address}</div>}
                {branding?.phone && <div className="text-[11px]">Tel: {branding.phone}</div>}
              </div>
            </div>
            <div className="text-right">
              <div className="inline-block bg-black text-white px-3 py-1 font-bold text-xs uppercase rounded-sm">
                Family-Wise Fee Voucher
              </div>
              <div className="text-[11px] font-bold mt-1">{month} {session}</div>
            </div>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 border border-black p-2.5 bg-slate-50 text-[11px]">
            <div><strong>Family No.:</strong> <span className="font-mono font-bold">{familyData.family_no}</span></div>
            <div><strong>Father:</strong> {familyData.father_name || '--'}</div>
            <div><strong>CNIC:</strong> <span className="font-mono">{familyData.father_nic || '--'}</span></div>
            <div><strong>Mobile:</strong> <span className="font-mono">{familyData.mobile || '--'}</span></div>
          </div>

          <table className="w-full border-collapse border border-black text-[11px]">
            <thead>
              <tr className="bg-slate-100 border-b border-black font-bold">
                <th className="border-r border-black px-2 py-1.5 text-center">Adm #</th>
                <th className="border-r border-black px-2 py-1.5 text-left">Student Name</th>
                <th className="border-r border-black px-2 py-1.5 text-left">Class</th>
                <th className="border-r border-black px-2 py-1.5 text-center">Bill #</th>
                <th className="border-r border-black px-2 py-1.5 text-right">Billed</th>
                <th className="border-r border-black px-2 py-1.5 text-right">Paid</th>
                <th className="px-2 py-1.5 text-right">Current Due</th>
              </tr>
            </thead>
            <tbody>
              {familyData.children.map((c) => (
                <tr key={c.admission_no} className="border-b border-black">
                  <td className="border-r border-black px-2 py-1.5 text-center font-mono font-bold">{c.admission_no}</td>
                  <td className="border-r border-black px-2 py-1.5 font-semibold">{c.name}</td>
                  <td className="border-r border-black px-2 py-1.5">{c.class_name} {c.section}</td>
                  <td className="border-r border-black px-2 py-1.5 text-center font-mono">{c.bill_no || '-'}</td>
                  <td className="border-r border-black px-2 py-1.5 text-right font-mono">{c.total_amount.toLocaleString()}</td>
                  <td className="border-r border-black px-2 py-1.5 text-right font-mono">{c.paid_amount.toLocaleString()}</td>
                  <td className="px-2 py-1.5 text-right font-mono font-bold">{c.due_amount.toLocaleString()}</td>
                </tr>
              ))}
              <tr className="bg-slate-100 font-extrabold text-xs">
                <td colSpan={4} className="border-r border-black px-2 py-2 text-right uppercase">Family Total Payable</td>
                <td className="border-r border-black px-2 py-2 text-right font-mono">{familyData.family_total_billed.toLocaleString()}</td>
                <td className="border-r border-black px-2 py-2 text-right font-mono">{familyData.family_total_paid.toLocaleString()}</td>
                <td className="px-2 py-2 text-right font-mono text-sm">Rs. {familyData.family_total_due.toLocaleString()}</td>
              </tr>
            </tbody>
          </table>

          <div className="flex items-end justify-between pt-6 text-[11px]">
            <div>Printed: {new Date().toLocaleString()}</div>
            <OfficialSignature role="accountant" label="Accounts Officer" showStamp compact />
          </div>
        </div>
      </div>
    );
  }

  if (viewMode === 'receipt_pdf' && receiptData) {
    const breakdown: any[] = receiptData.breakdown || [];
    const renderReceiptCopy = (copyLabel: string) => (
      <div className="relative border border-black p-3 bg-white text-black text-[10px] space-y-2.5 flex flex-col justify-between min-w-0">
        <div
          aria-hidden="true"
          className="pointer-events-none select-none absolute inset-0 flex items-center justify-center z-0"
        >
          <span
            style={{
              transform: 'rotate(-24deg)',
              fontSize: '34px',
              fontWeight: 900,
              letterSpacing: '0.18em',
              color: 'rgba(5, 150, 105, 0.16)',
              border: '3px solid rgba(5, 150, 105, 0.18)',
              padding: '3px 14px',
              borderRadius: '6px',
              lineHeight: 1.1,
            }}
          >
            PAID
          </span>
        </div>
        <div className="relative z-10 space-y-2.5">
          <div className="flex items-center justify-between border-b border-black pb-1.5">
            <span className="font-bold underline text-[10.5px] uppercase">{copyLabel}</span>
            <span className="font-mono font-bold text-[10px]">Receipt #: {receiptData.receipt_no}</span>
          </div>
          <div className="flex items-center justify-between border-b-2 border-black pb-2 gap-2">
            <div className="flex items-center gap-2 min-w-0">
              <img src="/api/asset/mono.jpg" alt="" className="w-9 h-9 object-contain shrink-0" onError={(e) => { (e.target as HTMLImageElement).style.display = 'none'; }} />
              <div className="min-w-0">
                <h1 className="text-xs font-extrabold uppercase truncate">{branding?.school_name || 'School Management Pro'}</h1>
                {branding?.address && <div className="text-[9.5px] truncate">{branding.address}</div>}
                {branding?.phone && <div className="text-[9.5px]">Tel: {branding.phone}</div>}
              </div>
            </div>
            <div className="text-right shrink-0">
              <div className="inline-block bg-emerald-700 text-white px-2 py-0.5 font-bold text-[9.5px] uppercase rounded-sm print:bg-black">
                Family Fee Receipt
              </div>
            </div>
          </div>

          <div className="grid grid-cols-2 gap-x-2 gap-y-1 border border-black p-1.5 bg-slate-50 text-[9.5px]">
            <div><strong>Family No.:</strong> <span className="font-mono font-bold">{receiptData.family_no}</span></div>
            <div><strong>Father:</strong> {receiptData.father_name || '--'}</div>
            <div><strong>Month / Session:</strong> {receiptData.month_name} {receiptData.session}</div>
            <div><strong>Payment Date:</strong> <span className="font-mono font-bold">{receiptData.pay_date}</span></div>
            <div><strong>Method:</strong> {receiptData.payment_method}</div>
            <div><strong>Received By:</strong> {receiptData.received_by || 'Admin'}</div>
          </div>

          <div className="grid grid-cols-3 gap-1.5 text-center">
            <div className="border border-black p-1.5">
              <div className="text-[8.5px] uppercase font-bold text-slate-600">Total Family Due</div>
              <div className="font-mono font-extrabold text-[11px]">Rs. {Number(receiptData.total_due_before || 0).toLocaleString()}</div>
            </div>
            <div className="border border-black p-1.5 bg-emerald-50 print:bg-white">
              <div className="text-[8.5px] uppercase font-bold text-emerald-800 print:text-black">Amount Received</div>
              <div className="font-mono font-extrabold text-[11px] text-emerald-800 print:text-black">Rs. {Number(receiptData.amount_received || 0).toLocaleString()}</div>
            </div>
            <div className="border border-black p-1.5 bg-amber-50 print:bg-white">
              <div className="text-[8.5px] uppercase font-bold text-amber-900 print:text-black">Remaining Balance</div>
              <div className="font-mono font-extrabold text-[11px] text-rose-700 print:text-black">Rs. {Number(receiptData.remaining_balance || 0).toLocaleString()}</div>
            </div>
          </div>

          <table className="w-full border-collapse border border-black text-[9.5px]">
            <thead>
              <tr className="bg-slate-100 border-b border-black font-bold">
                <th className="border-r border-black px-1 py-1 text-center">Adm #</th>
                <th className="border-r border-black px-1 py-1 text-center">Bill No.</th>
                <th className="border-r border-black px-1 py-1 text-left">Child Name</th>
                <th className="border-r border-black px-1 py-1 text-left">Class</th>
                <th className="border-r border-black px-1 py-1 text-right">Due</th>
                <th className="border-r border-black px-1 py-1 text-right">Paid</th>
                <th className="border-r border-black px-1 py-1 text-right">Rem.</th>
                <th className="px-1 py-1 text-center">Status</th>
              </tr>
            </thead>
            <tbody>
              {breakdown.map((b) => (
                <tr key={b.admission_no} className="border-b border-black">
                  <td className="border-r border-black px-1 py-1 text-center font-mono font-bold">{b.admission_no}</td>
                  <td className="border-r border-black px-1 py-1 text-center font-mono">{b.bill_no || '-'}</td>
                  <td className="border-r border-black px-1 py-1 font-semibold">{b.name}</td>
                  <td className="border-r border-black px-1 py-1">{b.class_name} {b.section}</td>
                  <td className="border-r border-black px-1 py-1 text-right font-mono">{Number(b.due_before || 0).toLocaleString()}</td>
                  <td className="border-r border-black px-1 py-1 text-right font-mono font-bold text-emerald-700 print:text-black">{Number(b.paid_now || 0).toLocaleString()}</td>
                  <td className="border-r border-black px-1 py-1 text-right font-mono font-bold">{Number(b.remaining_after || 0).toLocaleString()}</td>
                  <td className="px-1 py-1 text-center font-bold">{b.status_after}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        <div className="flex items-end justify-between pt-3 text-[9px] border-t border-slate-300">
          <div>Printed: {new Date().toLocaleDateString('en-GB')} {new Date().toLocaleTimeString('en-US', { hour: '2-digit', minute: '2-digit' })}</div>
          <OfficialSignature role="accountant" label="Cashier / Accountant" showStamp compact />
        </div>
      </div>
    );

    return (
      <div className="fixed inset-0 z-50 bg-slate-100 overflow-y-auto print:static print:bg-white print:overflow-visible">
        <PageSetupBar
          title={`Family Receipt — ${receiptData.receipt_no}`}
          documentTitle={`Family Receipt - ${receiptData.receipt_no} - ${receiptData.family_no}`}
          defaultSize="A4 landscape"
          noPageMargin
          onSizeChange={setPaperSize}
          extraPrintActions={(
            <button
              type="button"
              onClick={() => {
                setReceiptCopyMode('two');
                setPaperSize('A4 landscape');
                setTimeout(() => {
                  printWithTitle(`Family Receipt - ${receiptData.receipt_no} - ${receiptData.family_no}`);
                }, 80);
              }}
              className="px-3 py-1 bg-indigo-600 hover:bg-indigo-700 text-white rounded-lg font-bold flex items-center gap-1.5"
              title="Print School's Copy and Parent's Copy side by side on ONE A4 landscape sheet"
            >
              <Printer className="w-3.5 h-3.5" /> Print Side by Side (A4)
            </button>
          )}
          whatsappPhone={familyData?.mobile || undefined}
          onClose={onClose}
        />
        <div className="no-print max-w-[297mm] mx-auto mt-2 px-3 flex items-center justify-end gap-2 text-xs">
          <span className="font-bold text-slate-700">Receipt Layout:</span>
          <button
            type="button"
            onClick={() => setReceiptCopyMode('single')}
            className={`px-3 py-1 rounded-lg font-bold border transition ${
              receiptCopyMode === 'single'
                ? 'bg-indigo-600 text-white border-indigo-700'
                : 'bg-white hover:bg-slate-50 text-slate-700 border-slate-300'
            }`}
          >
            Single Copy
          </button>
          <button
            type="button"
            onClick={() => setReceiptCopyMode('two')}
            className={`px-3 py-1 rounded-lg font-bold border transition ${
              receiptCopyMode === 'two'
                ? 'bg-indigo-600 text-white border-indigo-700'
                : 'bg-white hover:bg-slate-50 text-slate-700 border-slate-300'
            }`}
          >
            2 copies – side by side
          </button>
        </div>
        <div
          className="print-sheet voucher-print-sheet mx-auto my-3 bg-white shadow-sm border border-slate-300 text-black box-border print:my-0 print:border-0 print:shadow-none print:min-h-0"
          style={{ width: '297mm', minHeight: '208mm', padding: '7.62mm' }}
        >
          <div className="grid grid-cols-2 gap-4 items-stretch">
            <div className="pr-2 border-r border-dashed border-slate-500 min-w-0">
              {renderReceiptCopy(receiptCopyMode === 'single' ? "Parent's Copy" : "School's Copy")}
            </div>
            {receiptCopyMode === 'two' && (
              <div className="pl-2 min-w-0">
                {renderReceiptCopy("Parent's Copy")}
              </div>
            )}
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-3">
      <div className="bg-white rounded-2xl border border-slate-300 shadow-2xl w-full max-w-4xl max-h-[92vh] flex flex-col overflow-hidden text-xs">
        <div className="flex items-center justify-between px-4 py-3 bg-indigo-900 text-white shrink-0">
          <div className="flex items-center gap-2 font-bold text-sm">
            <Users className="w-4 h-4 text-indigo-200" />
            Family-Wise Fee Voucher &amp; Single Payment ({month} {session})
          </div>
          <button type="button" onClick={onClose} className="p-1 rounded-lg hover:bg-white/15">
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-4 overflow-y-auto space-y-3 flex-1">
          {/* Lookup Bar */}
          <div className="flex flex-wrap items-end gap-2 bg-slate-50 border border-slate-200 rounded-xl p-3">
            <div className="flex-1 min-w-[220px]">
              <label className="block font-bold text-slate-700 mb-1">Family No. or Father CNIC</label>
              <input
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                onKeyDown={(e) => { if (e.key === 'Enter') runLookup(); }}
                placeholder="Enter Family No. (e.g. 101) or Father CNIC..."
                className="w-full px-3 py-1.5 border border-slate-300 rounded-lg bg-white font-mono"
              />
            </div>
            <button
              type="button"
              disabled={loading}
              onClick={() => runLookup()}
              className="px-4 py-1.5 bg-indigo-600 hover:bg-indigo-700 disabled:opacity-50 text-white rounded-lg font-bold flex items-center gap-1.5"
            >
              <Search className="w-3.5 h-3.5" /> {loading ? 'Searching...' : 'Lookup Family'}
            </button>
            {familyData?.found && (
              <button
                type="button"
                onClick={() => setViewMode('voucher_pdf')}
                className="px-3.5 py-1.5 bg-slate-900 hover:bg-slate-800 text-white rounded-lg font-bold flex items-center gap-1.5"
              >
                <Printer className="w-3.5 h-3.5" /> Print Family Voucher
              </button>
            )}
          </div>

          {errorMsg && (
            <div className="p-2.5 rounded-xl bg-rose-50 border border-rose-200 text-rose-800 font-semibold">
              {errorMsg}
            </div>
          )}

          {familyData?.found && (
            <>
              {/* Family Summary Header */}
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 bg-indigo-50/70 border border-indigo-200 rounded-xl p-3">
                <div><span className="text-slate-500">Family No.:</span> <strong className="font-mono">{familyData.family_no}</strong></div>
                <div><span className="text-slate-500">Father:</span> <strong>{familyData.father_name || '--'}</strong></div>
                <div><span className="text-slate-500">Children:</span> <strong>{familyData.children.length}</strong></div>
                <div><span className="text-slate-500">Total Due:</span> <strong className="text-indigo-900 font-mono">Rs. {familyData.family_total_due.toLocaleString()}</strong></div>
              </div>

              {/* Children Breakdown + Allocation Preview / Override */}
              <div className="border border-slate-300 rounded-xl overflow-hidden">
                <table className="w-full border-collapse text-[11px]">
                  <thead className="bg-slate-100 border-b border-slate-300 font-bold text-slate-800">
                    <tr>
                      <th className="px-2 py-1.5 text-center border-r border-slate-200">Adm #</th>
                      <th className="px-2 py-1.5 text-left border-r border-slate-200">Student</th>
                      <th className="px-2 py-1.5 text-left border-r border-slate-200">Class</th>
                      <th className="px-2 py-1.5 text-right border-r border-slate-200">Billed</th>
                      <th className="px-2 py-1.5 text-right border-r border-slate-200">Paid</th>
                      <th className="px-2 py-1.5 text-right border-r border-slate-200">Due</th>
                      <th className="px-2 py-1.5 text-right border-r border-slate-200">Allocate Pay</th>
                      <th className="px-2 py-1.5 text-right">Remaining</th>
                    </tr>
                  </thead>
                  <tbody>
                    {familyData.children.map((c) => {
                      const alloc = Math.max(0, Math.round(Number(allocMap[c.admission_no]) || 0));
                      const rem = Math.max(0, c.due_amount - alloc);
                      return (
                        <tr key={c.admission_no} className="border-b border-slate-200 last:border-b-0">
                          <td className="px-2 py-1.5 text-center font-mono font-bold border-r border-slate-200">{c.admission_no}</td>
                          <td className="px-2 py-1.5 font-semibold border-r border-slate-200">{c.name}</td>
                          <td className="px-2 py-1.5 border-r border-slate-200">{c.class_name} {c.section}</td>
                          <td className="px-2 py-1.5 text-right font-mono border-r border-slate-200">{c.total_amount.toLocaleString()}</td>
                          <td className="px-2 py-1.5 text-right font-mono border-r border-slate-200 text-emerald-700">{c.paid_amount.toLocaleString()}</td>
                          <td className="px-2 py-1.5 text-right font-mono font-bold border-r border-slate-200">{c.due_amount.toLocaleString()}</td>
                          <td className="px-2 py-1 text-right border-r border-slate-200">
                            <input
                              type="number"
                              min={0}
                              max={c.due_amount}
                              value={alloc}
                              onChange={(e) => {
                                setManualOverride(true);
                                const val = Math.max(0, Math.round(Number(e.target.value) || 0));
                                setAllocMap((prev) => ({ ...prev, [c.admission_no]: val }));
                              }}
                              className="w-24 px-2 py-0.5 border border-slate-300 rounded text-right font-mono font-bold bg-white"
                            />
                          </td>
                          <td className="px-2 py-1.5 text-right font-mono font-bold text-rose-700">{rem.toLocaleString()}</td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>

              {/* Payment Inputs */}
              <div className="grid grid-cols-1 sm:grid-cols-4 gap-2.5 bg-emerald-50/70 border border-emerald-200 rounded-xl p-3">
                <div>
                  <label className="block font-bold text-emerald-950 mb-1">Single Payment Amount (Rs.)</label>
                  <input
                    type="number"
                    min={1}
                    max={familyData.family_total_due}
                    value={paymentAmount}
                    onChange={(e) => handlePaymentAmountChange(e.target.value)}
                    className="w-full px-2.5 py-1.5 border border-emerald-300 rounded-lg bg-white font-mono font-bold text-sm"
                  />
                </div>
                <div>
                  <label className="block font-bold text-emerald-950 mb-1">Payment Date</label>
                  <input
                    type="date"
                    value={payDate}
                    onChange={(e) => setPayDate(e.target.value)}
                    className="w-full px-2.5 py-1.5 border border-slate-300 rounded-lg bg-white font-semibold"
                  />
                </div>
                <div>
                  <label className="block font-bold text-emerald-950 mb-1">Payment Method</label>
                  <select
                    value={payMethod}
                    onChange={(e) => setPayMethod(e.target.value)}
                    className="w-full px-2.5 py-1.5 border border-slate-300 rounded-lg bg-white font-semibold"
                  >
                    <option value="Cash">Cash</option>
                    <option value="Bank">Bank Transfer</option>
                    <option value="JazzCash">JazzCash</option>
                    <option value="Easypaisa">Easypaisa</option>
                    <option value="Cheque">Cheque</option>
                  </select>
                </div>
                <div>
                  <label className="block font-bold text-emerald-950 mb-1">Note / Reference</label>
                  <input
                    value={payNote}
                    onChange={(e) => setPayNote(e.target.value)}
                    placeholder="Optional receipt note..."
                    className="w-full px-2.5 py-1.5 border border-slate-300 rounded-lg bg-white"
                  />
                </div>
              </div>

              <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                <div className="flex items-center gap-3">
                  <button
                    type="button"
                    onClick={resetProportional}
                    className="px-2.5 py-1 bg-slate-100 hover:bg-slate-200 border border-slate-300 rounded-lg font-bold flex items-center gap-1"
                  >
                    <Calculator className="w-3.5 h-3.5 text-indigo-600" /> Auto Proportional Split
                  </button>
                  <span className="font-mono">
                    Allocated: <strong>Rs. {totalAllocated.toLocaleString()}</strong> &bull; Remaining Family Balance:{' '}
                    <strong className="text-rose-700">Rs. {remainingFamilyBalance.toLocaleString()}</strong>
                  </span>
                </div>
                {allocationError && <span className="text-rose-700 font-bold">{allocationError}</span>}
              </div>
            </>
          )}
        </div>

        <div className="px-4 py-3 bg-slate-50 border-t border-slate-200 flex items-center justify-end gap-2 shrink-0">
          <button type="button" onClick={onClose} className="px-4 py-2 rounded-xl bg-slate-200 hover:bg-slate-300 font-bold text-slate-800">
            Close
          </button>
          {familyData?.found && (
            <button
              type="button"
              disabled={submitting || Boolean(allocationError)}
              onClick={handleSubmitPayment}
              className="px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 text-white font-bold flex items-center gap-1.5"
            >
              <Wallet className="w-4 h-4" />
              {submitting ? 'Saving Payment...' : 'Collect Family Payment & Print Receipt'}
              <CheckCircle2 className="w-3.5 h-3.5" />
            </button>
          )}
        </div>
      </div>
    </div>
  );
};

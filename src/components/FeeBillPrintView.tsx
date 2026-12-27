import React, { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { FeeBillDetailedRow, FeeBillSettings, VoucherTemplateId } from '../types';
import { getVoucherTemplate, VOUCHER_TEMPLATES } from '../utils/voucherTemplates';
import { AdmissionBarcode } from './AdmissionBarcode';
import { PageSetupBar, PrintPaperSize } from './PageSetupBar';
import { OfficialSignature } from './OfficialSignature';
import { buildStudentDocTitle } from '../utils/printTitle';

export type BillPrintType =
  | 'bank3'
  | 'bank4'
  | 'single'
  | 'two'
  | 'pos80_1'
  | 'pos80_2'
  | 'a4_single'
  | 'empty_bill'
  | 'master_all'
  | 'master_left'
  | 'master_family'
  | 'class_detail'
  | 'family_detail'
  | 'family_portrait'
  | 'status_wise'
  | 'list_of_status';

interface Props {
  printType: BillPrintType;
  month: string;
  session: string;
  schoolName: string;
  schoolAddress: string;
  schoolPhone: string;
  bankAccountNo: string;
  secondaryBankText: string;
  expiryDate: string;
  settings: FeeBillSettings;
  rows: FeeBillDetailedRow[];
  activeRow: FeeBillDetailedRow | null;
  bulkRows?: FeeBillDetailedRow[] | null;
  bulkMonthFees?: Record<number, Record<string, number>> | null;
  reminderTag?: string;
  isReceipt?: boolean;
  statusFilterLabel?: string;
  onClose: () => void;
}

const PAYMENT_TERMS = [
  '1. Fee paid after the due date is subjected to a fine of Rs. 200/- till the expiry of the voucher.',
  '2. If you did not receive a Fee voucher kindly contact the School Accountant on the 5th.',
  '3. Any error in the fee will be adjusted in the next fee bill.',
  '4. Rs.50/- will be charged for re-issuance of challan form.',
  '5. Please keep this receipt securely with you for future Correspondence.',
];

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

function formatExpiry(dateStr: string) {
  if (!dateStr) return '';
  const m = dateStr.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (m) return `${m[3]}-${m[2]}-${m[1]}`;
  return dateStr;
}

export const FeeBillPrintView: React.FC<Props> = ({
  printType,
  month,
  session,
  schoolName,
  schoolAddress,
  schoolPhone,
  bankAccountNo,
  secondaryBankText,
  expiryDate,
  settings,
  rows,
  activeRow,
  bulkRows,
  bulkMonthFees,
  reminderTag,
  isReceipt = false,
  statusFilterLabel = 'All',
  onClose,
}) => {
  const [historyByAdm, setHistoryByAdm] = useState<
    Record<number, { month: string; short: string; total: number; paid: number; balance: number; status: string; pay_date?: string; payments?: { amount: number; date: string }[] }[]>
  >({});

  const isPos80 = printType === 'pos80_1' || printType === 'pos80_2';
  const isChallan = ['bank3', 'bank4', 'single', 'two', 'a4_single', 'empty_bill'].includes(printType);
  const challanList = bulkRows && bulkRows.length > 0 ? bulkRows : (activeRow ? [activeRow] : []);
  const isFamilyReport = ['family_detail', 'family_portrait', 'master_family'].includes(printType);

  const [previewPage, setPreviewPage] = useState(1);
  const [renderAllForPrint, setRenderAllForPrint] = useState(false);
  const [preparingPrint, setPreparingPrint] = useState(false);
  const useWindowedPreview = isChallan && challanList.length > 10 && !renderAllForPrint;
  const visibleChallanList = useMemo(() => {
    if (!useWindowedPreview) return challanList;
    const idx = Math.min(Math.max(0, previewPage - 1), challanList.length - 1);
    return challanList[idx] ? [challanList[idx]] : [];
  }, [useWindowedPreview, challanList, previewPage]);

  useEffect(() => {
    setPreviewPage(1);
    setRenderAllForPrint(false);
    setPreparingPrint(false);
  }, [printType, challanList.length]);

  useEffect(() => {
    const onBefore = () => setRenderAllForPrint((prev) => (prev ? prev : true));
    const onAfter = () => {
      setRenderAllForPrint(false);
      setPreparingPrint(false);
    };
    window.addEventListener('beforeprint', onBefore);
    window.addEventListener('afterprint', onAfter);
    return () => {
      window.removeEventListener('beforeprint', onBefore);
      window.removeEventListener('afterprint', onAfter);
    };
  }, []);

  const prepareAllForPrintOrExport = useCallback(async () => {
    if (isChallan && challanList.length > 10 && !renderAllForPrint) {
      setPreparingPrint(true);
      try {
        await new Promise((r) => window.setTimeout(r, 20));
        setRenderAllForPrint(true);
        await new Promise((r) => window.requestAnimationFrame(() => window.requestAnimationFrame(() => window.setTimeout(r, 80))));
      } finally {
        setPreparingPrint(false);
      }
    }
  }, [isChallan, challanList.length, renderAllForPrint]);

  const defaultPaper: PrintPaperSize =
    printType === 'single' || printType === 'a4_single' || printType === 'family_portrait'
      ? 'A4 portrait'
      : isChallan
      ? 'legal landscape'
      : 'A4 landscape';

  const [paperSize, setPaperSize] = useState<PrintPaperSize>(defaultPaper);
  const [voucherPageMode, setVoucherPageMode] = useState<'separate' | 'same_page'>('separate');
  const [activeTemplate, setActiveTemplate] = useState<VoucherTemplateId>((settings.voucher_template as VoucherTemplateId) || 'classic');
  const [issuedMeta, setIssuedMeta] = useState<{ version?: number; is_reprint?: boolean; is_revised?: boolean; revision_note?: string } | null>(null);
  const [fitToScreen, setFitToScreen] = useState(true);
  const [previewZoom, setPreviewZoom] = useState(1);
  const containerRef = useRef<HTMLDivElement>(null);
  const sheetWrapRef = useRef<HTMLDivElement>(null);

  const recalcFitZoom = useCallback(() => {
    if (renderAllForPrint) return;
    if (!fitToScreen) {
      setPreviewZoom(1);
      return;
    }
    const container = containerRef.current;
    const wrap = sheetWrapRef.current;
    if (!container || !wrap) return;
    const firstSheet = wrap.querySelector('.print-sheet') as HTMLElement | null;
    if (!firstSheet) return;
    const sheetW = firstSheet.offsetWidth;
    const sheetH = firstSheet.offsetHeight;
    if (!sheetW || !sheetH) return;

    const availW = Math.max(280, container.clientWidth - 28);
    const wrapTop = wrap.getBoundingClientRect().top;
    const containerRect = container.getBoundingClientRect();
    const availH = Math.max(280, containerRect.bottom - Math.max(wrapTop, containerRect.top) - 20);
    const next = Math.max(0.35, Math.min(1, availW / sheetW, availH / sheetH));
    const rounded = Math.round(next * 1000) / 1000;
    setPreviewZoom((prev) => (prev === rounded ? prev : rounded));
  }, [fitToScreen, renderAllForPrint]);

  useLayoutEffect(() => {
    recalcFitZoom();
    const t = setTimeout(recalcFitZoom, 80);
    const container = containerRef.current;
    let ro: ResizeObserver | null = null;
    if (container && typeof ResizeObserver !== 'undefined') {
      ro = new ResizeObserver(() => recalcFitZoom());
      ro.observe(container);
    }
    window.addEventListener('resize', recalcFitZoom);
    return () => {
      clearTimeout(t);
      if (ro) ro.disconnect();
      window.removeEventListener('resize', recalcFitZoom);
    };
  }, [recalcFitZoom, printType, paperSize, voucherPageMode, activeTemplate, challanList.length]);

  useEffect(() => {
    if (settings.voucher_template) {
      setActiveTemplate(settings.voucher_template as VoucherTemplateId);
    }
  }, [settings.voucher_template]);

  useEffect(() => {
    setPaperSize(defaultPaper);
  }, [defaultPaper]);

  const admsKey = useMemo(
    () => (isChallan && printType !== 'empty_bill' && !renderAllForPrint ? Array.from(new Set(visibleChallanList.map((r) => r.admission_no))).join(',') : ''),
    [isChallan, printType, renderAllForPrint, visibleChallanList]
  );

  useEffect(() => {
    if (!admsKey) {
      setHistoryByAdm({});
      return;
    }
    const adms = admsKey.split(',').map(Number).filter((n) => !Number.isNaN(n));
    if (adms.length === 0) {
      setHistoryByAdm({});
      return;
    }

    let cancelled = false;
    const CHUNK_SIZE = 12;

    const timer = window.setTimeout(async () => {
      for (let i = 0; i < adms.length; i += CHUNK_SIZE) {
        if (cancelled) return;
        const slice = adms.slice(i, i + CHUNK_SIZE);
        const entries = await Promise.all(
          slice.map((adm) =>
            window.api
              .getFeePaymentHistory({ admission_no: adm, session })
              .then((list) => [adm, list] as [number, typeof list])
              .catch(() => [adm, []] as [number, { month: string; short: string; total: number; paid: number; balance: number; status: string }[]])
          )
        );
        if (cancelled) return;
        const patch: Record<number, { month: string; short: string; total: number; paid: number; balance: number; status: string }[]> = {};
        for (const [adm, list] of entries) patch[adm] = list;
        setHistoryByAdm((prev) => (i === 0 ? patch : { ...prev, ...patch }));
        if (i + CHUNK_SIZE < adms.length) {
          await new Promise((r) => window.setTimeout(r, 0));
        }
      }
    }, 60);

    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [admsKey, session]);

  const titleLabel =
    printType === 'bank3' ? 'Fee Bill (3 Copies — Bank Challan)' :
    printType === 'bank4' ? 'Fee Bill (4 Copies — Bank Challan)' :
    printType === 'two' ? 'Fee Bill (2 Copies — School & Student)' :
    printType === 'single' ? 'Fee Bill (Single Copy)' :
    printType === 'a4_single' ? 'Fee Bill on A4' :
    printType === 'empty_bill' ? 'Temporary / Empty Fee Bill' :
    printType === 'master_all' ? `Fee detail of ${month}, ${session}` :
    printType === 'master_left' ? `Fee detail of ${month}, ${session} (Incl. Left)` :
    isFamilyReport ? `Month/Term: ${month}` :
    printType === 'status_wise' ? `Fee Status Wise — ${month}, ${session}` :
    printType === 'list_of_status' ? `Fee List (${statusFilterLabel}) — ${month}, ${session}` :
    `Fee detail of ${month}, ${session}`;

  const nowStamp = new Date().toLocaleString('en-US', {
    weekday: 'long', year: 'numeric', month: 'long', day: 'numeric',
    hour: 'numeric', minute: '2-digit', second: '2-digit',
  });

  // Render a single voucher column tailored to PDF 2 (single), PDF 3 (two), PDF 4 (bank3), PDF 6 (bank4)
  const renderVoucherCopy = (r: FeeBillDetailedRow, copyLabel: string, idx: number, variant: 'single' | 'two' | 'bank3' | 'bank4') => {
    const isEmpty = printType === 'empty_bill';
    const v = (x: any) => (isEmpty ? '' : (x ?? ''));
    const voucherNo = isEmpty ? '' : (r.bill_no || (r.bill_id ? String(r.bill_id) : ''));
    const numZero = (x: number) => (isEmpty ? '' : String(Number(x) || 0));
    const numBlank = (x: number) => (isEmpty || !Number(x) ? '' : String(Number(x)));

    const isBank = variant === 'bank3' || variant === 'bank4';
    const isBank3 = variant === 'bank3';
    const isBank4 = variant === 'bank4';
    const isTwo = variant === 'two';

    const compactText = isBank4 ? 'text-[12px]' : isBank3 ? 'text-[12px]' : 'text-[12.5px]';
    const cellPad = isBank4 ? 'px-1.5 py-[2px]' : isBank3 ? 'px-1.5 py-[2px]' : 'px-2 py-[3px]';
    const studentHistory = historyByAdm[r.admission_no] || [];
    const defaultCols = ['Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec', 'Jan', 'Feb'].map((s) => ({
      short: s,
      paid: 0,
      total: 0,
      pay_date: '',
      payments: [] as { amount: number; date: string }[],
    }));
    const historyCols = (studentHistory.length ? studentHistory : defaultCols).slice(0, 12);
    const studentBulkFees = bulkMonthFees?.[r.admission_no] || {};
    const selectedShorts = month
      .split('+')
      .map((s) => s.trim().slice(0, 3))
      .filter(Boolean);
    const slipMinH = isBank4 ? 'min-h-[182mm]' : isBank || isTwo ? 'min-h-[186mm]' : 'min-h-[182mm]';
    const tpl = getVoucherTemplate(activeTemplate);
    const isModernTpl = activeTemplate !== 'classic';

    return (
      <div
        key={idx}
        className={`min-w-0 flex flex-col bg-white text-black ${compactText} leading-tight break-inside-avoid ${
          idx > 0 && isTwo ? 'pl-2 border-l border-dashed border-black' : ''
        }`}
      >
        <div className="flex flex-col flex-1">
          {/* Copy Label */}
          <div className="h-[18px] flex items-center justify-between gap-1 mb-0.5 whitespace-nowrap">
            {copyLabel ? (
              isModernTpl ? (
                <span
                  className="font-bold px-1.5 py-[1px] rounded text-[10.5px] uppercase tracking-tight shrink-0 whitespace-nowrap leading-none"
                  style={{ backgroundColor: tpl.badgeBg, color: tpl.badgeText }}
                >
                  {copyLabel}
                </span>
              ) : (
                <span className="font-bold underline text-[11px] shrink-0 whitespace-nowrap leading-none">{copyLabel}</span>
              )
            ) : (
              <span />
            )}
            <span className="flex items-center gap-1 shrink-0 whitespace-nowrap">
              {issuedMeta?.is_revised ? (
                <span className="px-1 py-[1px] rounded bg-amber-100 border border-amber-600 text-amber-900 font-extrabold text-[7.5px] uppercase leading-none whitespace-nowrap">
                  REVISED (v{issuedMeta.version || 2})
                </span>
              ) : (issuedMeta?.version && issuedMeta.version > 1) ? (
                <span className="px-1 py-[1px] rounded bg-slate-100 border border-slate-600 text-slate-800 font-extrabold text-[7.5px] uppercase leading-none whitespace-nowrap">
                  REPRINT (v{issuedMeta.version})
                </span>
              ) : issuedMeta ? (
                <span className="px-1 py-[1px] rounded bg-slate-100 border border-slate-400 text-slate-700 font-bold text-[7.5px] uppercase leading-none whitespace-nowrap">
                  v1
                </span>
              ) : null}
              {reminderTag && (
                <span className="font-bold underline text-[8px] leading-none whitespace-nowrap">{reminderTag}</span>
              )}
              {settings.print_family_no && !isEmpty && !isBank && (
                <span className="text-[8px] font-bold leading-none whitespace-nowrap">Family No.: {r.family_no}</span>
              )}
            </span>
          </div>

          <div
            className={`flex flex-col ${slipMinH} ${isModernTpl ? 'border-2 rounded-sm overflow-hidden' : 'border border-black'}`}
            style={{ borderColor: tpl.borderColor }}
          >
            <div className="shrink-0">
              {/* Header */}
              <div
                className="p-1.5 flex items-center gap-1.5 border-b"
                style={{
                  backgroundColor: tpl.headerBg,
                  color: tpl.headerText,
                  borderBottomColor: tpl.borderColor,
                }}
              >
                {(isBank3 || variant === 'single') && (
                  <img
                    src="/api/asset/mono.jpg"
                    alt=""
                    className={`${isBank3 ? 'w-9 h-9' : 'w-11 h-11'} object-contain shrink-0 ${isModernTpl ? 'bg-white rounded p-0.5' : ''}`}
                    onError={(e) => { (e.target as HTMLImageElement).style.display = 'none'; }}
                  />
                )}
                <div className="flex-1 text-center min-w-0">
                  {(activeTemplate === 'british_international' || activeTemplate === 'ib_royal') && (
                    <div className="text-[7px] font-bold uppercase tracking-widest opacity-90">
                      {activeTemplate === 'british_international' ? 'Tuition Fee Invoice' : 'Official Fee Challan'}
                    </div>
                  )}
                  <div className={`font-bold leading-snug ${isBank4 ? 'text-[13.5px]' : 'text-[14px]'}`}>
                    {schoolName}
                  </div>
                  <div className={`${isBank4 ? 'text-[10.5px]' : 'text-[11px]'} ${isModernTpl ? 'opacity-90' : ''}`}>{schoolAddress}</div>
                  {isBank && (
                    <div className={`${isBank4 ? 'text-[10px]' : 'text-[10.5px]'} font-bold break-words`}>
                      {bankAccountNo}
                    </div>
                  )}
                  {secondaryBankText && (
                    <div className="text-[9.5px]">{secondaryBankText}</div>
                  )}
                  {!isBank && !isEmpty && (
                    <div className="text-[10.5px] font-bold">Family No. : {r.family_no}</div>
                  )}
                </div>
                {settings.print_picture && !isEmpty && (isBank3 || variant === 'single') && (
                  <img
                    src={`/api/photo/${r.admission_no}`}
                    alt=""
                    className="w-8 h-9 object-cover border border-black shrink-0 bg-white"
                    onError={(e) => { (e.target as HTMLImageElement).style.display = 'none'; }}
                  />
                )}
              </div>

              {/* Pill / Term Title */}
              <div
                className="text-center py-1 border-b"
                style={{
                  backgroundColor: isModernTpl ? tpl.accentBg : '#ffffff',
                  borderBottomColor: tpl.borderColor,
                }}
              >
                <span
                  className="font-bold px-2.5 py-0.5 text-[12px] inline-block rounded-sm"
                  style={{
                    backgroundColor: isModernTpl ? tpl.badgeBg : '#000000',
                    color: isModernTpl ? tpl.badgeText : '#ffffff',
                  }}
                >
                  {settings.bill_heading || 'Fee Bill'} of {month}, {isBank4 ? session : session.slice(0, 4)}
                </span>
              </div>

              {/* Student Info Table */}
              <table className="w-full border-collapse table-fixed">
                <tbody>
                  {isBank3 ? (
                    <>
                      <tr className="border-b border-black">
                        <td className={`${cellPad} border-r border-black font-bold w-[34%]`}>Admission No.</td>
                        <td className={`${cellPad} border-r border-black font-mono font-bold text-center text-[10px] w-[36%]`}>{isEmpty ? '' : r.admission_no}</td>
                        <td className={`${cellPad} font-mono font-bold text-center w-[30%]`}>
                          {voucherNo ? `Vch # ${voucherNo}` : ''}
                        </td>
                      </tr>
                      <tr className="border-b border-black">
                        <td className={`${cellPad} border-r border-black font-bold`}>Student's Name</td>
                        <td colSpan={2} className={`${cellPad} font-bold truncate`}>{v(r.name)}</td>
                      </tr>
                      <tr className="border-b border-black">
                        <td className={`${cellPad} border-r border-black font-bold`}>Father's Name</td>
                        <td colSpan={2} className={`${cellPad} truncate`}>{v(r.father_name)}</td>
                      </tr>
                      <tr className="border-b border-black">
                        <td className={`${cellPad} border-r border-black font-bold`} colSpan={1}>
                          Class: {isEmpty ? '' : `${r.class_name} ${r.section}`}
                        </td>
                        <td className={`${cellPad} font-bold text-center`} colSpan={2}>
                          Expiry Date: {isEmpty ? '' : formatExpiry(expiryDate)}
                        </td>
                      </tr>
                      <tr className="border-b border-black">
                        <td className={`${cellPad} border-r border-black font-bold`}>Issued Date</td>
                        <td className={`${cellPad} border-r border-black font-mono text-center`}>{v(r.issued_date)}</td>
                        <td className={`${cellPad} font-mono font-bold text-center`}>
                          <span className="font-normal mr-1">Due Date</span> {v(r.due_date)}
                        </td>
                      </tr>
                    </>
                  ) : isBank4 ? (
                    <>
                      <tr className="border-b border-black">
                        <td className={`${cellPad} border-r border-black font-bold w-[34%]`}>Student's Name</td>
                        <td colSpan={3} className={`${cellPad} font-bold truncate`}>{v(r.name)}</td>
                      </tr>
                      <tr className="border-b border-black">
                        <td className={`${cellPad} border-r border-black font-bold`}>Father's Name</td>
                        <td colSpan={3} className={`${cellPad} truncate`}>{v(r.father_name)}</td>
                      </tr>
                      <tr className="border-b border-black">
                        <td className={`${cellPad} border-r border-black font-bold`}>Adm No.</td>
                        <td className={`${cellPad} border-r border-black font-mono font-bold text-center`}>{isEmpty ? '' : r.admission_no}</td>
                        <td className={`${cellPad} border-r border-black font-bold text-center`}>Vch #</td>
                        <td className={`${cellPad} font-mono font-bold text-center`}>{voucherNo}</td>
                      </tr>
                      <tr className="border-b border-black">
                        <td className={`${cellPad} border-r border-black font-bold`}>Class</td>
                        <td colSpan={3} className={`${cellPad}`}>{isEmpty ? '' : `${r.class_name} ${r.section}`}</td>
                      </tr>
                      <tr className="border-b border-black text-[11px]">
                        <td colSpan={2} className={`${cellPad} border-r border-black whitespace-nowrap`}>
                          <span className="font-bold mr-1">Issued:</span>
                          <span className="font-mono">{v(r.issued_date)}</span>
                        </td>
                        <td colSpan={2} className={`${cellPad} whitespace-nowrap`}>
                          <span className="font-bold mr-1">Due:</span>
                          <span className="font-mono font-bold">{v(r.due_date)}</span>
                        </td>
                      </tr>
                    </>
                  ) : isTwo ? (
                    <>
                      <tr className="border-b border-black">
                        <td className={`${cellPad} border-r border-black font-bold w-[34%]`}>Student's Name</td>
                        <td colSpan={2} className={`${cellPad} font-bold truncate`}>{v(r.name)}</td>
                      </tr>
                      <tr className="border-b border-black">
                        <td className={`${cellPad} border-r border-black font-bold`}>Father's Name</td>
                        <td colSpan={2} className={`${cellPad} truncate`}>{v(r.father_name)}</td>
                      </tr>
                      <tr className="border-b border-black">
                        <td className={`${cellPad} border-r border-black font-bold`}>Admission No.</td>
                        <td colSpan={2} className={`${cellPad} font-mono font-bold text-center`}>{isEmpty ? '' : r.admission_no}</td>
                      </tr>
                      <tr className="border-b border-black">
                        <td className={`${cellPad} border-r border-black font-bold`}>Class</td>
                        <td colSpan={2} className={`${cellPad}`}>{isEmpty ? '' : `${r.class_name} ${r.section}`}</td>
                      </tr>
                      <tr className="border-b border-black">
                        <td className={`${cellPad} border-r border-black font-bold w-[34%]`}>Issued Date</td>
                        <td className={`${cellPad} border-r border-black font-mono w-[44%]`}>{v(r.issued_date)}</td>
                        <td className={`${cellPad} font-bold text-center w-[22%]`}>Voucher #</td>
                      </tr>
                      <tr className="border-b border-black">
                        <td className={`${cellPad} border-r border-black font-bold`}>Due Date</td>
                        <td className={`${cellPad} border-r border-black font-mono font-bold`}>{v(r.due_date)}</td>
                        <td className={`${cellPad} font-mono font-bold text-center`}>{voucherNo}</td>
                      </tr>
                    </>
                  ) : (
                  <>
                    <tr className="border-b border-black">
                      <td className={`${cellPad} border-r border-black font-bold w-[34%]`}>Student's Name</td>
                      <td colSpan={3} className={`${cellPad} font-bold truncate`}>{v(r.name)}</td>
                    </tr>
                    <tr className="border-b border-black">
                      <td className={`${cellPad} border-r border-black font-bold`}>Father's Name</td>
                      <td colSpan={3} className={`${cellPad} truncate`}>{v(r.father_name)}</td>
                    </tr>
                    <tr className="border-b border-black">
                      <td className={`${cellPad} border-r border-black font-bold`}>Admission No.</td>
                      <td className={`${cellPad} border-r border-black font-mono font-bold text-center`}>{isEmpty ? '' : r.admission_no}</td>
                      <td className={`${cellPad} border-r border-black font-bold w-[16%]`}>Class</td>
                      <td className={`${cellPad}`}>{isEmpty ? '' : `${r.class_name} ${r.section}`}</td>
                    </tr>
                    <tr className="border-b border-black">
                      <td className={`${cellPad} border-r border-black font-bold`}>Issued Date</td>
                      <td colSpan={2} className={`${cellPad} border-r border-black font-mono`}>{v(r.issued_date)}</td>
                      <td className={`${cellPad} font-bold text-center`}>Voucher #</td>
                    </tr>
                    <tr className="border-b border-black">
                      <td className={`${cellPad} border-r border-black font-bold`}>Due Date</td>
                      <td colSpan={2} className={`${cellPad} border-r border-black font-mono font-bold`}>{v(r.due_date)}</td>
                      <td className={`${cellPad} font-mono font-bold text-center`}>{voucherNo}</td>
                    </tr>
                  </>
                )}
              </tbody>
            </table>

            {/* Fee Rows with faint school watermark (skipped on large bulk runs to prevent PDF compositor hang) */}
            <div className="relative">
              {challanList.length <= 30 && (
                <img
                  src="/api/asset/mono.jpg"
                  alt=""
                  className="pointer-events-none select-none absolute inset-0 m-auto w-24 h-24 object-contain opacity-[0.12]"
                  onError={(e) => { (e.target as HTMLImageElement).style.display = 'none'; }}
                />
              )}
              <table className="w-full border-collapse relative z-10">
                <tbody>
                  <tr className="border-b border-black"><td className={`${cellPad} border-r border-black font-bold`}>Tuition Fee</td><td className={`${cellPad} text-right font-mono w-[28%]`}>{numZero(r.tuition_fee)}</td></tr>
                  <tr className="border-b border-black"><td className={`${cellPad} border-r border-black font-bold`}>Discount/Subsidy</td><td className={`${cellPad} text-right font-mono text-red-700`}>{isEmpty ? '' : String(Math.abs(Number(r.discount) || 0))}</td></tr>
                  <tr className="border-b border-black bg-slate-50 font-bold">
                    <td className={`${cellPad} border-r border-black font-bold`}>Fee After Subsidy</td>
                    <td className={`${cellPad} text-right font-mono font-bold`}>
                      {isEmpty ? '' : Math.max(0, (Number(r.tuition_fee) || 0) + (Number(r.discount) || 0))}
                    </td>
                  </tr>
                  <tr className="border-b border-black"><td className={`${cellPad} border-r border-black h-3.5`}>{r.other_charges ? 'Other Charges' : '\u00A0'}</td><td className={`${cellPad} text-right font-mono`}>{numBlank(r.other_charges)}</td></tr>
                  <tr className="border-b border-black"><td className={`${cellPad} border-r border-black font-bold`}>Admission Fee</td><td className={`${cellPad} text-right font-mono`}>{numBlank(r.admission_fee)}</td></tr>
                  <tr className="border-b border-black"><td className={`${cellPad} border-r border-black font-bold`}>Annual Exam Charges</td><td className={`${cellPad} text-right font-mono`}>{numBlank(r.annual_exam_charges)}</td></tr>
                  <tr className="border-b border-black"><td className={`${cellPad} border-r border-black font-bold`}>Annual Science Charges</td><td className={`${cellPad} text-right font-mono`}>{numBlank(r.annual_science_charges)}</td></tr>
                  <tr className="border-b border-black"><td className={`${cellPad} border-r border-black font-bold`}>Arrears{!isEmpty && r.arrears_from_month ? ` (from ${r.arrears_from_month.slice(0, 3)})` : ''}</td><td className={`${cellPad} text-right font-mono`}>{numBlank(r.arrears)}</td></tr>
                  <tr
                    className="border-b border-black font-bold"
                    style={isModernTpl ? { backgroundColor: tpl.totalBg, color: tpl.totalText } : undefined}
                  >
                    <td className={`${cellPad} border-r border-black`}>Payable before Due Date</td>
                    <td className={`${cellPad} text-right font-mono text-[10px]`}>{isEmpty ? '' : calcBefore(r)}</td>
                  </tr>
                  <tr className="border-b border-black"><td className={`${cellPad} border-r border-black font-bold`}>Late Fee Fine</td><td className={`${cellPad} text-right font-mono`}>{numBlank(r.late_fee_fine)}</td></tr>
                  <tr
                    className="border-b border-black font-bold"
                    style={isModernTpl ? { backgroundColor: tpl.accentBg, color: tpl.accentText } : undefined}
                  >
                    <td className={`${cellPad} border-r border-black`}>Payable after Due Date</td>
                    <td className={`${cellPad} text-right font-mono text-[10px]`}>{isEmpty ? '' : calcAfter(r)}</td>
                  </tr>
                  {(isReceipt || Number(r.paid_amount) > 0 || Number(r.credit_balance) > 0) && !isEmpty && (
                    <>
                      <tr className="border-b border-black font-bold bg-emerald-50">
                        <td className={`${cellPad} border-r border-black`}>Received / Paid</td>
                        <td className={`${cellPad} text-right font-mono text-[10px] text-emerald-800`}>{Number(r.paid_amount) || 0}</td>
                      </tr>
                      {(Number(r.credit_balance) > 0 || isReceipt) && (
                        <tr className="border-b border-black font-bold bg-blue-50">
                          <td className={`${cellPad} border-r border-black`}>Credit Left</td>
                          <td className={`${cellPad} text-right font-mono text-[10px] text-blue-800`}>{Number(r.credit_balance) || 0}</td>
                        </tr>
                      )}
                      <tr className="border-b border-black font-bold">
                        <td className={`${cellPad} border-r border-black`}>Amount Due Now ({r.balance === 0 ? 'PAID' : (r.settlement_state === 'CARRIED_FORWARD_OUT' ? 'TRANSFERRED' : 'DUE')})</td>
                        <td className={`${cellPad} text-right font-mono text-[10px] ${r.balance === 0 ? 'text-emerald-700' : 'text-red-700'}`}>{Number(r.balance) || 0}</td>
                      </tr>
                    </>
                  )}
                </tbody>
              </table>
              {!isEmpty && (r.transfer_note || r.settlement_state) && (
                <div className="border-b border-black bg-slate-50 px-1.5 py-1 text-[10.5px] leading-tight">
                  <span className="font-bold uppercase text-slate-700">Settlement / Transfer Note: </span>
                  <span className="font-semibold text-slate-900">
                    {r.transfer_note ||
                      (r.settlement_state === 'PAID_IN_FULL' ? `Current Due (${r.month_name}): 0` :
                       r.settlement_state === 'PARTIALLY_PAID' ? `Paid: ${Number(r.paid_amount) || 0} | Remaining Due (${r.month_name}): ${Number(r.balance) || 0}` :
                       `Amount Due Now: ${Number(r.balance) || 0}`)}
                  </span>
                </div>
              )}
              {issuedMeta?.is_revised && issuedMeta.revision_note && !isEmpty && (
                <div className="px-1.5 py-0.5 bg-amber-50 border-t border-black text-[7.5px] font-bold text-amber-950">
                  Changes Made: {issuedMeta.revision_note}
                </div>
              )}
            </div>
            </div>

            {/* Payment Terms / Payment Method Box (stretches cleanly down to 12-month table, matching original) */}
            <div className="p-1 border-b border-black flex-1 flex flex-col">
              <div className="font-bold underline text-[10.5px] mb-0.5 shrink-0">
                {isBank3 ? 'PAYMENT METHOD' : 'PAYMENT TERMS'}
              </div>
              <div
                dir={/[\u0600-\u06FF]/.test(settings.bottom_note || '') ? 'rtl' : 'ltr'}
                className={`border border-black p-1 text-[10px] leading-snug flex-1 ${/[\u0600-\u06FF]/.test(settings.bottom_note || '') ? 'text-right' : ''}`}
              >
                {(settings.bottom_note && settings.bottom_note.trim()
                  ? settings.bottom_note.split(/\r?\n/).filter((l) => l.trim().length > 0)
                  : PAYMENT_TERMS
                ).map((line, li) => (
                  <div key={li} className="font-semibold">{line}</div>
                ))}
              </div>
            </div>

            <div className="shrink-0">
            {/* 12-Month Payment History Strip (PDF 1, 2, 3 — omitted on PDF 4 / bank4) */}
            {!isBank4 && (
              <div className="border-b border-black overflow-hidden">
                <table className="w-full border-collapse table-fixed text-[8px] text-center">
                  <thead>
                    <tr className="border-b border-black font-bold">
                      {historyCols.map((h, hi) => (
                        <td key={hi} className="border-r border-black last:border-r-0 py-0.5">{h.short}</td>
                      ))}
                      {variant === 'single' && (
                        <>
                          <td className="border-l border-black py-0.5 w-2.5"></td>
                          <td className="border-l border-black py-0.5 w-2.5"></td>
                        </>
                      )}
                    </tr>
                  </thead>
                  <tbody>
                    <tr className="border-b border-black">
                      {historyCols.map((h: any, hi: number) => {
                        const monthFee = studentBulkFees[h.short] ?? 0;
                        const isSelectedSingle = selectedShorts.length === 1 && selectedShorts[0] === h.short;
                        const selectedFee = monthFee > 0 ? monthFee : (isSelectedSingle ? (Number(r.payable_before) || 0) : 0);
                        const cellVal = h.paid > 0 ? h.paid : (selectedFee > 0 ? selectedFee : '');
                        const multiPayments = Array.isArray(h.payments) && h.payments.length > 1 ? h.payments : null;
                        return (
                          <td key={hi} className="border-r border-black last:border-r-0 py-0.5 font-mono leading-tight align-middle">
                            {isEmpty ? '\u00A0' : multiPayments ? (
                              multiPayments.map((p: { amount: number; date: string }, pi: number) => (
                                <div key={pi}>{p.amount}</div>
                              ))
                            ) : cellVal}
                          </td>
                        );
                      })}
                      {variant === 'single' && (
                        <>
                          <td className="border-l border-black py-0.5"></td>
                          <td className="border-l border-black py-0.5"></td>
                        </>
                      )}
                    </tr>
                    <tr>
                      {historyCols.map((h: any, hi: number) => {
                        const multiPayments = Array.isArray(h.payments) && h.payments.length > 1 ? h.payments : null;
                        return (
                          <td key={hi} className="border-r border-black last:border-r-0 py-0.5 text-[7px] text-black font-semibold font-mono leading-tight align-middle">
                            {isEmpty ? '/ /' : multiPayments ? (
                              multiPayments.map((p: { amount: number; date: string }, pi: number) => (
                                <div key={pi}>{p.date || '/ /'}</div>
                              ))
                            ) : (h.pay_date ? h.pay_date : '/ /')}
                          </td>
                        );
                      })}
                      {variant === 'single' && (
                        <>
                          <td className="border-l border-black py-0.5"></td>
                          <td className="border-l border-black py-0.5"></td>
                        </>
                      )}
                    </tr>
                  </tbody>
                </table>
              </div>
            )}

            {/* Footer Signatures & Barcode */}
            {isBank3 ? (
              <div className="p-1.5 grid grid-cols-2 gap-2 items-end text-[7.5px] font-bold">
                <div className="space-y-2.5 pt-2">
                  <div className="border-t border-black pt-0.5">Depositor's Name</div>
                  <div className="border-t border-black pt-0.5">Depositor's CNIC</div>
                  <div className="border-t border-black pt-0.5">Depositor's Signature</div>
                </div>
                <div className="space-y-1.5 text-center">
                  <div className="border-t border-black pt-0.5">Depositor's Mobile</div>
                  <div className="pt-1 flex justify-center">
                    <OfficialSignature role="accountant" label="Authorized Signatures" showStamp compact />
                  </div>
                  <AdmissionBarcode value={isEmpty ? '0' : r.admission_no} height={28} />
                </div>
              </div>
            ) : isBank4 ? (
              <div className="p-1 pt-1.5 text-[7.5px] font-bold">
                <div className="flex justify-end mb-0.5">
                  <OfficialSignature role="accountant" label="Authorized Signatures" showStamp compact />
                </div>
                <div className="flex justify-center">
                  <AdmissionBarcode value={isEmpty ? '0' : r.admission_no} height={24} />
                </div>
              </div>
            ) : isTwo ? (
              <div className="flex items-stretch justify-between gap-1.5 text-[8px] font-bold">
                <table className="border-collapse border-r border-black w-12 shrink-0">
                  <tbody>
                    <tr className="border-b border-black h-4"><td className="border-r border-black w-6"></td><td></td></tr>
                    <tr className="h-4"><td className="border-r border-black"></td><td></td></tr>
                  </tbody>
                </table>
                <div className="flex-1 flex items-end justify-between gap-2 p-1.5">
                  <OfficialSignature role="accountant" label="Signatures" showStamp compact />
                  <AdmissionBarcode value={isEmpty ? '0' : r.admission_no} height={28} />
                </div>
              </div>
            ) : (
              <div className="p-2 flex flex-col gap-1.5 text-[9px] font-bold">
                <div className="flex justify-between items-end">
                  <span>Stamp</span>
                  <OfficialSignature role="accountant" label="Authorized Signatures" showStamp compact />
                </div>
                <div className="flex justify-center">
                  <AdmissionBarcode value={isEmpty ? '0' : r.admission_no} height={32} />
                </div>
              </div>
            )}
            <div className="border-t border-black px-1.5 py-0.5 text-[6.5px] text-slate-700 flex justify-between items-center font-mono">
              <span>Printed: {new Date().toLocaleDateString('en-GB')} {new Date().toLocaleTimeString('en-US', { hour: '2-digit', minute: '2-digit' })}</span>
              <span className="font-bold">{isEmpty ? '' : (r.payment_status || 'Unpaid')}</span>
            </div>
            </div>
          </div>
        </div>
      </div>
    );
  };

  // Grouping logic for class / master / family / status reports
  const groupKey = (r: FeeBillDetailedRow) => {
    if (isFamilyReport) {
      return `Father's Name: ${r.father_name}   Family No. ${r.family_no}   Mobile No. ${r.mobile || '-'}`;
    }
    if (printType === 'status_wise' || printType === 'list_of_status') {
      return `Fee Status: ${r.fee_status}`;
    }
    return `Class: ${r.class_name} ${r.section}`;
  };

  const grouped = new Map<string, FeeBillDetailedRow[]>();
  if (!isChallan) {
    for (const r of rows) {
      const k = groupKey(r);
      if (!grouped.has(k)) grouped.set(k, []);
      grouped.get(k)!.push(r);
    }
  }

  const grandTotals = rows.reduce(
    (acc, r) => {
      const before = calcBefore(r);
      const paid = Number(r.paid_amount) || 0;
      const vat = 0;
      return {
        tuition: acc.tuition + (Number(r.tuition_fee) || 0),
        discount: acc.discount + (Number(r.discount) || 0),
        other: acc.other + (Number(r.other_charges) || 0),
        adm: acc.adm + (Number(r.admission_fee) || 0),
        exam: acc.exam + (Number(r.annual_exam_charges) || 0),
        sci: acc.sci + (Number(r.annual_science_charges) || 0),
        arrears: acc.arrears + (Number(r.arrears) || 0),
        fine: acc.fine + (Number(r.late_fee_fine) || 0),
        before: acc.before + before,
        after: acc.after + calcAfter(r),
        vat: acc.vat + vat,
        totalPayable: acc.totalPayable + before + vat,
        paid: acc.paid + paid,
        bal: acc.bal + Math.max(0, before + vat - paid),
      };
    },
    { tuition: 0, discount: 0, other: 0, adm: 0, exam: 0, sci: 0, arrears: 0, fine: 0, before: 0, after: 0, vat: 0, totalPayable: 0, paid: 0, bal: 0 }
  );

  return (
    <div ref={containerRef} className="space-y-3 p-3 bg-slate-100 h-full overflow-y-auto print:h-auto print:overflow-visible print:p-0 print:bg-white">
      {preparingPrint && (
        <div className="fixed top-4 right-4 z-50 no-print bg-indigo-700 text-white rounded-lg border border-indigo-800 px-4 py-2 shadow-lg flex items-center gap-2.5">
          <div className="w-4 h-4 border-2 border-white border-t-transparent rounded-full animate-spin shrink-0" />
          <div className="text-xs font-bold">Preparing {challanList.length} vouchers...</div>
        </div>
      )}
      <style>{`
        @media screen {
          .fee-voucher-zoom-wrap { zoom: var(--preview-zoom, 1); }
        }
        @media print {
          .fee-voucher-zoom-wrap { zoom: 1 !important; }
        }
      `}</style>
      <PageSetupBar
        title={challanList.length > 1 ? `${titleLabel} — ${challanList.length} Students (${month})` : titleLabel}
        documentTitle={(() => {
          const getBatchClassLabel = (list: FeeBillDetailedRow[]) => {
            if (!list.length) return '';
            const fullClasses = Array.from(new Set(list.map((r) => `${r.class_name || ''} ${r.section || ''}`.trim()).filter(Boolean)));
            if (fullClasses.length === 1) return fullClasses[0];
            const baseClasses = Array.from(new Set(list.map((r) => String(r.class_name || '').trim()).filter(Boolean)));
            if (baseClasses.length === 1) return baseClasses[0];
            return 'All Classes';
          };
          if (isChallan && challanList.length === 1) {
            return buildStudentDocTitle(challanList[0], `Fee Voucher (${month})`);
          }
          if (isChallan && challanList.length > 1) {
            const clsLabel = getBatchClassLabel(challanList);
            return `${clsLabel} - ${titleLabel} - ${month} (${challanList.length} Students)`;
          }
          if (rows.length === 1) {
            return buildStudentDocTitle(rows[0], `${titleLabel} (${month})`);
          }
          const clsLabel = getBatchClassLabel(rows);
          return clsLabel ? `${clsLabel} - ${titleLabel} - ${month}` : `${titleLabel} - ${month}`;
        })()}
        pdfMeta={{
          doc_type: isReceipt ? 'RECEIPT_VOUCHER' : isChallan ? 'FEE_VOUCHER' : printType.toUpperCase(),
          admission_no: isChallan && challanList.length === 1 ? challanList[0].admission_no : 0,
          month_name: month,
          session,
          payload: {
            count: challanList.length || rows.length,
            printType,
            totals: challanList.length === 1
              ? {
                  total: calcBefore(challanList[0]),
                  paid: Number(challanList[0].paid_amount) || 0,
                  bal: Math.max(0, calcBefore(challanList[0]) - (Number(challanList[0].paid_amount) || 0)),
                }
              : undefined,
          },
        }}
        defaultSize={defaultPaper}
        onSizeChange={setPaperSize}
        onDocIssued={setIssuedMeta}
        whatsappPhone={
          challanList.length >= 1
            ? (challanList[0].whatsapp_no || challanList[0].mobile)
            : (rows.length === 1 ? (rows[0].whatsapp_no || rows[0].mobile) : undefined)
        }
        whatsappText={
          challanList.length === 1
            ? `Assalam-o-Alaikum, Fee Voucher PDF for ${challanList[0].name} (Adm #${challanList[0].admission_no}, ${month} ${session}) — Payable: Rs. ${calcBefore(challanList[0])}, Balance: Rs. ${Math.max(0, calcBefore(challanList[0]) - (Number(challanList[0].paid_amount) || 0))}. Please find the attached PDF.`
            : undefined
        }
        onClose={onClose}
        externalPage={isChallan && challanList.length > 10 ? previewPage : undefined}
        externalTotalPages={isChallan && challanList.length > 10 ? challanList.length : undefined}
        onExternalPageChange={isChallan && challanList.length > 10 ? setPreviewPage : undefined}
        onBeforePrintOrExport={prepareAllForPrintOrExport}
      />

      {isChallan && (
        <div className="no-print bg-white border border-slate-300 rounded-xl px-3 py-2 flex flex-wrap items-center justify-between gap-2 text-xs shadow-sm">
          <span className="font-bold text-slate-700">Voucher Template:</span>
          <div className="flex flex-wrap items-center gap-1.5">
            {VOUCHER_TEMPLATES.map((t) => (
              <button
                key={t.id}
                type="button"
                onClick={() => setActiveTemplate(t.id)}
                className={`px-2.5 py-1 rounded-lg font-bold border transition flex items-center gap-1.5 ${
                  activeTemplate === t.id
                    ? 'bg-indigo-600 text-white border-indigo-700'
                    : 'bg-slate-50 hover:bg-slate-100 text-slate-700 border-slate-300'
                }`}
              >
                <span className="w-2.5 h-2.5 rounded-full border border-white/50" style={{ backgroundColor: t.id === 'classic' ? '#000' : t.headerBg }} />
                {t.name.replace(' (Current)', '')}
              </button>
            ))}
          </div>
          <button
            type="button"
            onClick={() => setFitToScreen((v) => !v)}
            className={`px-2.5 py-1 rounded-lg font-bold border transition ${
              fitToScreen
                ? 'bg-emerald-600 text-white border-emerald-700'
                : 'bg-slate-50 hover:bg-slate-100 text-slate-700 border-slate-300'
            }`}
            title="Scale voucher preview to fit your screen without affecting print size"
          >
            {fitToScreen ? `Fit to Screen (${Math.round(previewZoom * 100)}%)` : 'Actual Size (100%)'}
          </button>
        </div>
      )}

      {/* 80mm POS THERMAL RECEIPT (1 Copy or 2 Copies) */}
      {isPos80 && challanList.length > 0 && (() => {
        const copies = printType === 'pos80_2' ? ["School's Copy", "Student's Copy"] : ["Student's Copy"];
        const renderPosSlip = (r: FeeBillDetailedRow, copyLabel: string, keyIdx: number) => {
          const tuition = Number(r.tuition_fee) || 0;
          const discount = Number(r.discount) || 0;
          const afterSubsidy = Math.max(0, tuition + discount);
          const before = calcBefore(r);
          const after = calcAfter(r);
          const paid = Number(r.paid_amount) || 0;
          const bal = Math.max(0, before - paid);
          const credit = Number(r.credit_balance) || 0;
          const voucherNo = r.bill_no || (r.bill_id ? String(r.bill_id) : '');
          return (
            <div
              key={`${r.admission_no}-${keyIdx}`}
              className="pos80-slip bg-white text-black p-2 border border-dashed border-black font-mono text-[10px] leading-snug box-border"
              style={{ width: '74mm', margin: 0 }}
            >
              <div className="text-center border-b border-dashed border-black pb-1.5 mb-1.5">
                {settings.print_picture && (
                  <img
                    src="/api/asset/mono.jpg"
                    alt=""
                    className="w-9 h-9 object-contain mx-auto mb-1"
                    onError={(e) => { (e.target as HTMLImageElement).style.display = 'none'; }}
                  />
                )}
                <div className="font-extrabold text-[12px] uppercase leading-tight">{schoolName}</div>
                {schoolAddress && <div className="text-[9px] leading-tight">{schoolAddress}</div>}
                {schoolPhone && <div className="text-[9px] leading-tight">Tel: {schoolPhone}</div>}
                <div className="mt-1 inline-block px-2 py-0.5 bg-black text-white font-bold text-[9.5px] uppercase tracking-wide">
                  {isReceipt ? 'FEE RECEIPT' : 'FEE VOUCHER'} (80mm)
                </div>
                <div className="flex items-center justify-between text-[8.5px] font-bold mt-1">
                  <span>{copyLabel}</span>
                  <span>
                    {issuedMeta?.is_revised
                      ? `REVISED (v${issuedMeta.version || 2})`
                      : issuedMeta?.version && issuedMeta.version > 1
                      ? `REPRINT (v${issuedMeta.version})`
                      : 'v1'}
                  </span>
                </div>
              </div>

              <div className="space-y-0.5 border-b border-dashed border-black pb-1.5 mb-1.5 text-[9.5px]">
                <div className="flex justify-between"><span>Bill / Rcpt #:</span><strong>{voucherNo || '-'}</strong></div>
                <div className="flex justify-between"><span>Month / Term:</span><strong>{month} {session}</strong></div>
                <div className="flex justify-between"><span>Adm # / Fam #:</span><strong>{r.admission_no} / {r.family_no || r.admission_no}</strong></div>
                <div className="flex justify-between"><span>Student:</span><strong className="text-right">{r.name}</strong></div>
                <div className="flex justify-between"><span>Father:</span><span className="text-right">{r.father_name}</span></div>
                <div className="flex justify-between"><span>Class / Sec:</span><strong>{r.class_name} {r.section}</strong></div>
                {r.due_date && <div className="flex justify-between"><span>Due Date:</span><strong>{r.due_date}</strong></div>}
              </div>

              <div className="space-y-0.5 border-b border-dashed border-black pb-1.5 mb-1.5 text-[9.5px]">
                <div className="flex justify-between"><span>Tuition Fee</span><span>{tuition.toLocaleString()}</span></div>
                {discount !== 0 && (
                  <>
                    <div className="flex justify-between"><span>Discount / Subsidy</span><span className="text-red-700">{Math.abs(discount).toLocaleString()}</span></div>
                    <div className="flex justify-between font-bold border-t border-dotted border-black pt-0.5">
                      <span>Fee After Subsidy</span>
                      <span>{afterSubsidy.toLocaleString()}</span>
                    </div>
                  </>
                )}
                {Number(r.other_charges) > 0 && (
                  <div className="flex justify-between"><span>Other Charges</span><span>{Number(r.other_charges).toLocaleString()}</span></div>
                )}
                {Number(r.admission_fee) > 0 && (
                  <div className="flex justify-between"><span>Admission Fee</span><span>{Number(r.admission_fee).toLocaleString()}</span></div>
                )}
                {Number(r.annual_exam_charges) > 0 && (
                  <div className="flex justify-between"><span>Annual Exam Charges</span><span>{Number(r.annual_exam_charges).toLocaleString()}</span></div>
                )}
                {Number(r.annual_science_charges) > 0 && (
                  <div className="flex justify-between"><span>Annual Science Charges</span><span>{Number(r.annual_science_charges).toLocaleString()}</span></div>
                )}
                {Number(r.arrears) > 0 && (
                  <div className="flex justify-between"><span>Arrears</span><span>{Number(r.arrears).toLocaleString()}</span></div>
                )}
                {Number(r.late_fee_fine) > 0 && (
                  <div className="flex justify-between"><span>Late Fee Fine</span><span>{Number(r.late_fee_fine).toLocaleString()}</span></div>
                )}
              </div>

              <div className="space-y-0.5 border-b border-dashed border-black pb-1.5 mb-1.5 text-[10px]">
                <div className="flex justify-between font-bold"><span>Payable (Before Due)</span><span>Rs. {before.toLocaleString()}</span></div>
                {after !== before && (
                  <div className="flex justify-between font-bold"><span>Payable (After Due)</span><span>Rs. {after.toLocaleString()}</span></div>
                )}
                <div className="flex justify-between font-extrabold text-[11px] pt-0.5"><span>Paid / Received</span><span>Rs. {paid.toLocaleString()}</span></div>
                {credit > 0 && (
                  <div className="flex justify-between font-bold"><span>Credit Left</span><span>Rs. {credit.toLocaleString()}</span></div>
                )}
                <div className="flex justify-between font-extrabold text-[11px] border-t border-black pt-0.5"><span>Balance Due</span><span>Rs. {bal.toLocaleString()}</span></div>
              </div>

              <div className="flex flex-col items-center justify-center pt-1.5 pb-1">
                <AdmissionBarcode value={r.admission_no} height={28} />
              </div>

              <div className="text-center text-[8.5px] space-y-0.5">
                <div>Issued: {new Date().toLocaleString('en-GB')}</div>
                <div className="font-bold pt-1">Thank you! Please keep this receipt safe.</div>
                <div className="text-[8px] text-slate-600 print:text-black">School Management Pro</div>
              </div>
            </div>
          );
        };
        return (
          <div className="pos80-wrap space-y-4 print:space-y-0 flex flex-col items-start">
            <style>{`
              @media print {
                @page { size: 80mm auto; margin: 0mm; }
                html, body { margin: 0 !important; padding: 0 !important; }
                .pos80-wrap { margin: 0 !important; padding: 0 !important; align-items: flex-start !important; }
                .pos80-slip { margin: 0 !important; padding: 2mm !important; width: 76mm !important; border: 1px dashed #000 !important; box-sizing: border-box !important; }
                .pos80-cut { border-top: 1px dashed #000; margin: 3mm 0; text-align: center; font-size: 7px; width: 76mm; }
              }
            `}</style>
            {challanList.map((r) => (
              <div key={r.admission_no} className="space-y-4 print:space-y-0">
                {copies.map((lbl, ci) => (
                  <React.Fragment key={lbl}>
                    {ci > 0 && (
                      <div className="pos80-cut text-center text-[9px] font-mono text-slate-500 print:text-black my-2">
                        ✂ - - - - - - - - CUT HERE - - - - - - - -
                      </div>
                    )}
                    {renderPosSlip(r, lbl, ci)}
                  </React.Fragment>
                ))}
              </div>
            ))}
          </div>
        );
      })()}

      {/* CHALLAN / VOUCHER SHEETS — unified 76mm actual slip size, top-left aligned, NEVER stretched */}
      {isChallan && challanList.length > 0 && (() => {
        const isLandscape = paperSize.includes('landscape');
        const isLegal = paperSize.includes('legal');
        const pageMaxW = isLandscape ? (isLegal ? '345mm' : '287mm') : (isLegal ? '206mm' : '200mm');
        const slipBoxStyle = (w: string): React.CSSProperties => ({ width: w, flex: '0 0 auto' });
        const bank3W = isLandscape ? '80mm' : '64mm';
        const bank4W = isLandscape ? (isLegal ? '81mm' : '69mm') : '78mm';

        const renderStudentSlips = (voucherRow: FeeBillDetailedRow) => (
          <>
            {(printType === 'single' || printType === 'a4_single') && (
              <div className="flex items-start justify-start">
                <div style={slipBoxStyle('76mm')} className="pr-2 border-r border-dashed border-black">
                  {renderVoucherCopy(voucherRow, '', 0, 'single')}
                </div>
              </div>
            )}

            {printType === 'two' && (
              <div className="flex items-start justify-start gap-2">
                <div style={slipBoxStyle('76mm')}>
                  {renderVoucherCopy(voucherRow, "School's Copy", 0, 'two')}
                </div>
                <div style={slipBoxStyle('76mm')} className="pr-2 border-r border-dashed border-black">
                  {renderVoucherCopy(voucherRow, "Student's Copy", 1, 'two')}
                </div>
              </div>
            )}

            {(printType === 'bank3' || printType === 'empty_bill') && (
              <div className="flex items-start justify-start gap-2">
                {["School's Copy", 'Banks Copy', "Student's Copy"].map((lbl, i) => (
                  <div
                    key={lbl}
                    style={slipBoxStyle(bank3W)}
                    className={i < 2 ? 'pr-2 border-r border-dashed border-black' : ''}
                  >
                    {renderVoucherCopy(voucherRow, lbl, i, 'bank3')}
                  </div>
                ))}
              </div>
            )}

            {printType === 'bank4' && (
              isLandscape ? (
                <div className="flex items-start justify-start gap-1.5">
                  {["School's Copy", 'Banks Copy', "Student's Copy", ''].map((lbl, i) => (
                    <div
                      key={i}
                      style={slipBoxStyle(bank4W)}
                      className={i < 3 ? 'pr-1.5 border-r border-dashed border-black' : ''}
                    >
                      {renderVoucherCopy(voucherRow, lbl, i, 'bank4')}
                    </div>
                  ))}
                </div>
              ) : (
                <div className="grid grid-cols-2 gap-3" style={{ width: 'fit-content' }}>
                  {["School's Copy", 'Banks Copy', "Student's Copy", ''].map((lbl, i) => (
                    <div key={i} style={slipBoxStyle(bank4W)}>
                      {renderVoucherCopy(voucherRow, lbl, i, 'bank4')}
                    </div>
                  ))}
                </div>
              )
            )}
          </>
        );

        return (
          <div
            ref={sheetWrapRef}
            className="fee-voucher-zoom-wrap space-y-4 print:space-y-0"
            style={{ '--preview-zoom': fitToScreen ? previewZoom : 1 } as React.CSSProperties}
          >
            {challanList.length > 1 && (
              <div className="no-print bg-white border border-slate-300 rounded-xl px-3 py-2 flex flex-wrap items-center justify-between gap-2 text-xs shadow-sm">
                <span className="font-bold text-slate-700">
                  Sibling / Multi-Voucher Layout ({challanList.length} Students):
                </span>
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => setVoucherPageMode('same_page')}
                    className={`px-3 py-1 rounded-lg font-bold border transition ${
                      voucherPageMode === 'same_page'
                        ? 'bg-indigo-600 text-white border-indigo-700'
                        : 'bg-slate-50 hover:bg-slate-100 text-slate-700 border-slate-300'
                    }`}
                  >
                    Same Page (Side-by-Side)
                  </button>
                  <button
                    type="button"
                    onClick={() => setVoucherPageMode('separate')}
                    className={`px-3 py-1 rounded-lg font-bold border transition ${
                      voucherPageMode === 'separate'
                        ? 'bg-indigo-600 text-white border-indigo-700'
                        : 'bg-slate-50 hover:bg-slate-100 text-slate-700 border-slate-300'
                    }`}
                  >
                    Separate Pages (1 per Page)
                  </button>
                </div>
              </div>
            )}

            {voucherPageMode === 'same_page' && challanList.length > 1 ? (
              <div
                className="print-sheet bg-white p-2 border border-slate-300 shadow-sm box-border"
                style={{
                  width: 'fit-content',
                  maxWidth: pageMaxW,
                  margin: 0,
                }}
              >
                <div className="flex flex-wrap items-start justify-start gap-3">
                  {visibleChallanList.map((voucherRow, rowIdx) => (
                    <div key={`${voucherRow.admission_no}-${rowIdx}`} className="break-inside-avoid">
                      {renderStudentSlips(voucherRow)}
                    </div>
                  ))}
                </div>
              </div>
            ) : (
              visibleChallanList.map((voucherRow, rowIdx) => (
                <div
                  key={`${voucherRow.admission_no}-${rowIdx}`}
                  className="print-sheet bg-white p-2 border border-slate-300 shadow-sm box-border break-inside-avoid"
                  style={{
                    width: 'fit-content',
                    maxWidth: pageMaxW,
                    margin: 0,
                    pageBreakAfter: rowIdx < visibleChallanList.length - 1 ? 'always' : 'auto',
                    breakAfter: rowIdx < visibleChallanList.length - 1 ? 'page' : 'auto',
                  }}
                >
                  {renderStudentSlips(voucherRow)}
                </div>
              ))
            )}
          </div>
        );
      })()}

      {/* CLASS / MASTER / FAMILY / STATUS REPORTS (matching PDF 1 & PDF 5 1:1) */}
      {!isChallan && !isPos80 && (
        <div
          className="print-sheet bg-white mx-auto p-4 border border-slate-300 shadow-sm text-black text-[9.5px] w-full box-border"
          style={{ maxWidth: paperSize.includes('landscape') ? '1140px' : '820px' }}
        >
          {/* Header */}
          <div className="flex items-start gap-3 mb-1">
            <img
              src="/api/asset/mono.jpg"
              alt=""
              className="w-12 h-12 object-contain shrink-0"
              onError={(e) => { (e.target as HTMLImageElement).style.display = 'none'; }}
            />
            <div className="flex-1 text-center leading-tight">
              <div className="text-base font-bold">{schoolName}</div>
              <div className="text-[10.5px] font-bold">{schoolAddress}</div>
              <div className="text-[9.5px]">{isFamilyReport ? bankAccountNo : schoolAddress}</div>
              <div className="text-[11px] font-bold mt-0.5">{!isFamilyReport ? titleLabel : ''}</div>
            </div>
            <div className="text-right text-[9.5px] shrink-0">
              <div className="font-bold">Page 1</div>
            </div>
          </div>

          <div className="flex items-center justify-between mb-1">
            {isFamilyReport ? (
              <span className="bg-black text-white font-bold px-2 py-0.5 text-[10px]">Month/Term: {month}</span>
            ) : (
              <span />
            )}
            <span className="text-[8.5px] font-bold">
              {isFamilyReport ? `Issued Date & time: ${nowStamp}` : nowStamp}
            </span>
          </div>

          <table className={`w-full border-collapse border border-black ${isFamilyReport ? 'text-[7.5px] leading-tight' : 'text-[8.5px] table-fixed'}`}>
            <thead className="bg-white">
              {isFamilyReport ? (
                <tr>
                  <th className="border border-black px-0.5 py-0.5 text-center">Sr.</th>
                  <th className="border border-black px-0.5 py-0.5 text-center">Adm.</th>
                  <th className="border border-black px-1 py-0.5 text-left">Student's Name</th>
                  <th className="border border-black px-0.5 py-0.5 text-center">Class</th>
                  <th className="border border-black px-0.5 py-0.5 text-right">Tuition</th>
                  <th className="border border-black px-0.5 py-0.5 text-right">Disc.</th>
                  <th className="border border-black px-0.5 py-0.5 text-right">Other</th>
                  <th className="border border-black px-0.5 py-0.5 text-right">Adm.<br />Fee</th>
                  <th className="border border-black px-0.5 py-0.5 text-right">Exam</th>
                  <th className="border border-black px-0.5 py-0.5 text-right">Sci.</th>
                  <th className="border border-black px-0.5 py-0.5 text-right">Arrears</th>
                  <th className="border border-black px-0.5 py-0.5 text-right">Fine</th>
                  <th className="border border-black px-0.5 py-0.5 text-right">Total</th>
                  <th className="border border-black px-0.5 py-0.5 text-right">VAT</th>
                  <th className="border border-black px-0.5 py-0.5 text-right">Payable</th>
                  <th className="border border-black px-0.5 py-0.5 text-right">Recd.</th>
                  <th className="border border-black px-0.5 py-0.5 text-right">Bal.</th>
                  <th className="border border-black px-0.5 py-0.5 text-center">Slip</th>
                  <th className="border border-black px-0.5 py-0.5 text-center">Paid Date</th>
                </tr>
              ) : (
                <tr>
                  <th className="border border-black p-0.5 w-[3.5%]">Sr.<br />No.</th>
                  <th className="border border-black p-0.5 w-[5.5%]">Adm.<br />No.</th>
                  <th className="border border-black p-0.5 text-left w-[20%]">Student's Name</th>
                  <th className="border border-black p-0.5 w-[6%]">Tuition<br />Fee</th>
                  <th className="border border-black p-0.5 w-[6%]">Discount/<br />Subsidy</th>
                  <th className="border border-black p-0.5 w-[3.5%]"></th>
                  <th className="border border-black p-0.5 w-[5.5%]">Admission<br />Fee</th>
                  <th className="border border-black p-0.5 w-[5.5%]">Annual<br />Exam</th>
                  <th className="border border-black p-0.5 w-[5.5%]">Annual<br />Science</th>
                  <th className="border border-black p-0.5 w-[5.5%]">Arrears</th>
                  <th className="border border-black p-0.5 w-[5.5%]">Late Fee<br />Fine</th>
                  <th className="border border-black p-0.5 w-[6.5%]">Payable before<br />Due Date</th>
                  <th className="border border-black p-0.5 w-[6.5%]">Payable after<br />Due Date</th>
                  <th className="border border-black p-0.5 w-[5.5%]">Total<br />Paid</th>
                  <th className="border border-black p-0.5 w-[5%]">Paid<br />Date</th>
                  <th className="border border-black p-0.5 w-[4.5%]">Cat.</th>
                </tr>
              )}
            </thead>
            <tbody>
              {Array.from(grouped.entries()).map(([gLabel, gRows]) => {
                const sub = gRows.reduce(
                  (a, r) => {
                    const before = calcBefore(r);
                    const paid = Number(r.paid_amount) || 0;
                    return {
                      tuition: a.tuition + r.tuition_fee,
                      discount: a.discount + r.discount,
                      other: a.other + r.other_charges,
                      adm: a.adm + r.admission_fee,
                      exam: a.exam + r.annual_exam_charges,
                      sci: a.sci + r.annual_science_charges,
                      arrears: a.arrears + r.arrears,
                      fine: a.fine + r.late_fee_fine,
                      before: a.before + before,
                      after: a.after + calcAfter(r),
                      paid: a.paid + paid,
                      bal: a.bal + Math.max(0, before - paid),
                    };
                  },
                  { tuition: 0, discount: 0, other: 0, adm: 0, exam: 0, sci: 0, arrears: 0, fine: 0, before: 0, after: 0, paid: 0, bal: 0 }
                );
                return (
                  <React.Fragment key={gLabel}>
                    <tr>
                      <td colSpan={isFamilyReport ? 19 : 16} className="py-0.5 pt-1.5 border-0">
                        <span className="bg-black text-white font-bold px-2 py-0.5 text-[9.5px] inline-block">{gLabel}</span>
                      </td>
                    </tr>
                    {gRows.map((r, i) => {
                      const before = calcBefore(r);
                      const after = calcAfter(r);
                      const paid = Number(r.paid_amount) || 0;
                      const bal = Math.max(0, before - paid);
                      return (
                        <tr key={`${r.admission_no}-${i}`}>
                          <td className="border border-black p-0.5 text-center">{i + 1}</td>
                          <td className="border border-black p-0.5 text-center font-mono font-bold">{r.admission_no}</td>
                          <td className="border border-black p-0.5 font-bold truncate">
                            {isFamilyReport ? r.name : `${r.name} S/D/O ${r.father_name}`}
                          </td>
                          {isFamilyReport && <td className="border border-black p-0.5 text-center">{r.class_name} {r.section}</td>}
                          <td className="border border-black p-0.5 text-right font-mono">{r.tuition_fee}</td>
                          <td className="border border-black p-0.5 text-right font-mono text-red-700">{Math.abs(Number(r.discount) || 0)}</td>
                          <td className="border border-black p-0.5 text-right font-mono">{r.other_charges || ''}</td>
                          <td className="border border-black p-0.5 text-right font-mono">{r.admission_fee || ''}</td>
                          <td className="border border-black p-0.5 text-right font-mono">{r.annual_exam_charges || ''}</td>
                          <td className="border border-black p-0.5 text-right font-mono">{r.annual_science_charges || ''}</td>
                          <td className="border border-black p-0.5 text-right font-mono">{r.arrears || ''}</td>
                          <td className="border border-black p-0.5 text-right font-mono">{r.late_fee_fine || ''}</td>
                          {isFamilyReport ? (
                            <>
                              <td className="border border-black px-0.5 py-0.5 text-right font-mono font-bold whitespace-nowrap">{before.toLocaleString()}</td>
                              <td className="border border-black px-0.5 py-0.5 text-right font-mono whitespace-nowrap">0</td>
                              <td className="border border-black px-0.5 py-0.5 text-right font-mono font-bold whitespace-nowrap">{before.toLocaleString()}</td>
                              <td className="border border-black px-0.5 py-0.5 text-right font-mono whitespace-nowrap">{paid.toLocaleString()}</td>
                              <td className="border border-black px-0.5 py-0.5 text-right font-mono font-bold whitespace-nowrap">{bal.toLocaleString()}</td>
                              <td className="border border-black px-0.5 py-0.5 text-center font-mono whitespace-nowrap">{paid > 0 ? r.bill_no : ''}</td>
                              <td className="border border-black px-0.5 py-0.5 text-center whitespace-nowrap">{paid > 0 ? r.issued_date : ''}</td>
                            </>
                          ) : (
                            <>
                              <td className="border border-black p-0.5 text-right font-mono font-bold">{before}</td>
                              <td className="border border-black p-0.5 text-right font-mono font-bold">{after}</td>
                              <td className="border border-black p-0.5 text-right font-mono">{paid || ''}</td>
                              <td className="border border-black p-0.5 text-center">{paid > 0 ? r.issued_date.slice(0, 8) : ''}</td>
                              <td className="border border-black p-0.5 text-center">{r.fee_status}</td>
                            </>
                          )}
                        </tr>
                      );
                    })}
                    {/* Sub Total row */}
                    <tr className="bg-slate-200 font-bold">
                      <td colSpan={isFamilyReport ? 4 : 3} className="border border-black p-0.5 text-center">Total</td>
                      <td className="border border-black p-0.5 text-right font-mono">{sub.tuition}</td>
                      <td className="border border-black p-0.5 text-right font-mono text-red-700">{Math.abs(Number(sub.discount) || 0)}</td>
                      <td className="border border-black p-0.5 text-right font-mono">{sub.other || ''}</td>
                      <td className="border border-black p-0.5 text-right font-mono">{sub.adm || ''}</td>
                      <td className="border border-black p-0.5 text-right font-mono">{sub.exam || ''}</td>
                      <td className="border border-black p-0.5 text-right font-mono">{sub.sci || ''}</td>
                      <td className="border border-black p-0.5 text-right font-mono">{sub.arrears || ''}</td>
                      <td className="border border-black p-0.5 text-right font-mono">{sub.fine || ''}</td>
                      {isFamilyReport ? (
                        <>
                          <td className="border border-black px-0.5 py-0.5 text-right font-mono whitespace-nowrap">{sub.before.toLocaleString()}</td>
                          <td className="border border-black px-0.5 py-0.5 text-right font-mono whitespace-nowrap">0</td>
                          <td className="border border-black px-0.5 py-0.5 text-right font-mono whitespace-nowrap">{sub.before.toLocaleString()}</td>
                          <td className="border border-black px-0.5 py-0.5 text-right font-mono whitespace-nowrap">{sub.paid.toLocaleString()}</td>
                          <td className="border border-black px-0.5 py-0.5 text-right font-mono whitespace-nowrap">{sub.bal.toLocaleString()}</td>
                          <td colSpan={2} className="border-0 bg-white"></td>
                        </>
                      ) : (
                        <>
                          <td className="border border-black p-0.5 text-right font-mono">{sub.before}</td>
                          <td className="border border-black p-0.5 text-right font-mono">{sub.after}</td>
                          <td className="border border-black p-0.5 text-right font-mono">{sub.paid}</td>
                          <td colSpan={2} className="border-0 bg-white"></td>
                        </>
                      )}
                    </tr>
                  </React.Fragment>
                );
              })}

              {/* Net Total row */}
              <tr className="bg-slate-400/70 font-extrabold">
                <td colSpan={isFamilyReport ? 4 : 3} className="border border-black p-1 text-center">Net Total</td>
                <td className="border border-black p-1 text-right font-mono">{grandTotals.tuition}</td>
                <td className="border border-black p-1 text-right font-mono text-red-700">{Math.abs(Number(grandTotals.discount) || 0)}</td>
                <td className="border border-black p-1 text-right font-mono">{grandTotals.other || ''}</td>
                <td className="border border-black p-1 text-right font-mono">{grandTotals.adm || ''}</td>
                <td className="border border-black p-1 text-right font-mono">{grandTotals.exam || ''}</td>
                <td className="border border-black p-1 text-right font-mono">{grandTotals.sci || ''}</td>
                <td className="border border-black p-1 text-right font-mono">{grandTotals.arrears || ''}</td>
                <td className="border border-black p-1 text-right font-mono">{grandTotals.fine || ''}</td>
                {isFamilyReport ? (
                  <>
                    <td className="border border-black px-0.5 py-1 text-right font-mono whitespace-nowrap">{grandTotals.before.toLocaleString()}</td>
                    <td className="border border-black px-0.5 py-1 text-right font-mono whitespace-nowrap">0</td>
                    <td className="border border-black px-0.5 py-1 text-right font-mono whitespace-nowrap">{grandTotals.totalPayable.toLocaleString()}</td>
                    <td className="border border-black px-0.5 py-1 text-right font-mono whitespace-nowrap">{grandTotals.paid.toLocaleString()}</td>
                    <td className="border border-black px-0.5 py-1 text-right font-mono whitespace-nowrap">{grandTotals.bal.toLocaleString()}</td>
                    <td colSpan={2} className="border-0 bg-white"></td>
                  </>
                ) : (
                  <>
                    <td className="border border-black p-1 text-right font-mono">{grandTotals.before}</td>
                    <td className="border border-black p-1 text-right font-mono">{grandTotals.after}</td>
                    <td className="border border-black p-1 text-right font-mono">{grandTotals.paid}</td>
                    <td colSpan={2} className="border-0 bg-white"></td>
                  </>
                )}
              </tr>
            </tbody>
          </table>

          {settings.bottom_note && (
            <div className="mt-2 text-[9px] border-t border-black pt-1"><strong>Note:</strong> {settings.bottom_note}</div>
          )}

          <div className="mt-10 text-right font-bold text-xs pr-12">Principal's Signature</div>
        </div>
      )}
    </div>
  );
};

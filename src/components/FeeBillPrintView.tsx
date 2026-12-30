import React, { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { FeeBillDetailedRow, FeeBillSettings, SchoolSettings, VoucherTemplateId } from '../types';
import { getVoucherTemplate, VOUCHER_TEMPLATES } from '../utils/voucherTemplates';
import { AdmissionBarcode } from './AdmissionBarcode';
import { PageSetupBar, PrintPaperSize } from './PageSetupBar';
import { OfficialSignature, useSchoolBranding } from './OfficialSignature';
import { computeElementBoxMm, parseVoucherElementStyles } from '../utils/voucherElementStyles';
import { Printer } from 'lucide-react';
import { buildStudentDocTitle, printWithTitle } from '../utils/printTitle';
import { DEFAULT_REPORT_SORT_OPTIONS, ReportSortState, ReportSortToolbar } from './ReportSortToolbar';
import { compareStudentsDefault, sortRecords, type SortColumnDef } from '../utils/sorting/sortRecords';
import { printCacheManager } from '../utils/printCacheManager';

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
  initialPaperSize?: PrintPaperSize;
  initialTemplate?: VoucherTemplateId;
  preloadedHistory?: Record<number, { month: string; short: string; total: number; paid: number; balance: number; status: string; pay_date?: string; payments?: { amount: number; date: string }[] }[]>;
  nextClassAction?: { label: string; onClick: () => void } | null;
  previewBranding?: SchoolSettings | null;
  embeddedPreview?: boolean;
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
  if (Array.isArray(r.combined_months) && r.combined_months.length > 1) {
    return Math.max(0, Number(r.payable_before) || 0);
  }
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
  initialPaperSize,
  initialTemplate,
  preloadedHistory,
  nextClassAction,
  previewBranding,
  embeddedPreview = false,
  onClose,
}) => {
  const hookBranding = useSchoolBranding();
  const activeBranding = previewBranding ?? hookBranding;
  const elemStyles = useMemo(() => parseVoucherElementStyles(activeBranding?.voucher_element_styles), [activeBranding?.voucher_element_styles]);
  const hasCustomElemStyles = Boolean(activeBranding?.voucher_element_styles);
  const logoSrc = activeBranding?.logo_data || '/api/asset/mono.jpg';
  const stampSrc = activeBranding?.stamp_data || '/api/asset/stamp.png';
  const logoBox = computeElementBoxMm(elemStyles.logo_data);
  const stampBox = computeElementBoxMm(elemStyles.stamp_data);
  const [historyByAdm, setHistoryByAdm] = useState<
    Record<number, { month: string; short: string; total: number; paid: number; balance: number; status: string; pay_date?: string; payments?: { amount: number; date: string }[] }[]>
  >({});
  const [paidDateByAdm, setPaidDateByAdm] = useState<Record<number, string>>({});

  const isPos80 = printType === 'pos80_1' || printType === 'pos80_2';
  const [posSideBySideA4, setPosSideBySideA4] = useState(false);
  const isChallan = ['bank3', 'bank4', 'single', 'two', 'a4_single', 'empty_bill'].includes(printType);
  const [reportSort, setReportSort] = useState<ReportSortState>({
    sortBy: 'academic_default',
    direction: 'asc',
    groupByClass: false,
    groupBySection: false,
    pageBreakPerClass: false,
  });

  const sortedChallanSource = useMemo(() => {
    const raw = bulkRows && bulkRows.length > 0 ? bulkRows : (activeRow ? [activeRow] : []);
    if (raw.length <= 1 || reportSort.sortBy === 'table_order') return raw;
    const cols: Record<string, SortColumnDef<FeeBillDetailedRow>> = {
      class_name: { key: 'class_name', type: 'academic_class', accessor: (r) => r.class_name },
      section: { key: 'section', type: 'section', accessor: (r) => r.section },
      roll_no: { key: 'roll_no', type: 'numeric', accessor: (r) => (r as any).roll_no ?? r.admission_no },
      admission_no: { key: 'admission_no', type: 'natural', accessor: (r) => r.admission_no },
      name: { key: 'name', type: 'text', accessor: (r) => r.name },
      family_no: { key: 'family_no', type: 'numeric', accessor: (r) => r.family_no },
      bill_no: { key: 'bill_no', type: 'numeric', accessor: (r) => r.bill_no },
      amount: { key: 'amount', type: 'numeric', accessor: (r) => r.payable_before },
      balance: { key: 'balance', type: 'numeric', accessor: (r) => Math.max(0, (Number(r.payable_before) || 0) - (Number(r.paid_amount) || 0)) },
      date: { key: 'date', type: 'date', accessor: (r) => r.issued_date },
    };
    const specs: { key: string; direction: 'asc' | 'desc' }[] = [];
    if (reportSort.groupByClass && reportSort.sortBy !== 'class_name' && reportSort.sortBy !== 'academic_default') {
      specs.push({ key: 'class_name', direction: 'asc' });
    }
    if (reportSort.groupBySection && reportSort.sortBy !== 'section' && reportSort.sortBy !== 'academic_default') {
      specs.push({ key: 'section', direction: 'asc' });
    }
    specs.push({ key: reportSort.sortBy, direction: reportSort.direction });
    return sortRecords(raw, specs, cols, compareStudentsDefault);
  }, [bulkRows, activeRow, reportSort]);

  const challanList = sortedChallanSource;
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
    setPosSideBySideA4(false);
  }, [printType, challanList.length]);

  useEffect(() => {
    if (isChallan || isPos80) return;
    let active = true;
    const formatPayDate = (raw: string): string => {
      const s = String(raw || '').trim();
      if (!s) return '';
      const iso = s.match(/^(\d{4})-(\d{2})-(\d{2})/);
      if (iso) return `${iso[3]}/${iso[2]}/${iso[1]}`;
      const dmy = s.match(/^(\d{1,2})[/-](\d{1,2})[/-](\d{4})/);
      if (dmy) return `${dmy[1].padStart(2, '0')}/${dmy[2].padStart(2, '0')}/${dmy[3]}`;
      return s;
    };
    window.api.listTransactions({ month_name: month, session }).then((txs) => {
      if (!active) return;
      const map: Record<number, string> = {};
      for (const tx of txs || []) {
        const d = formatPayDate(tx.pay_date);
        if (d) map[tx.admission_no] = d;
      }
      setPaidDateByAdm(map);
    }).catch(() => {});
    return () => { active = false; };
  }, [isChallan, isPos80, month, session]);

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
        setRenderAllForPrint(true);
        await new Promise<void>((resolve) =>
          window.requestAnimationFrame(() => window.requestAnimationFrame(() => resolve()))
        );
      } finally {
        setPreparingPrint(false);
      }
    }
  }, [isChallan, challanList.length, renderAllForPrint]);

  const defaultPaper: PrintPaperSize =
    initialPaperSize ||
    (printType === 'family_portrait' ? 'A4 portrait' : 'A4 landscape');

  const [paperSize, setPaperSize] = useState<PrintPaperSize>(defaultPaper);
  const isPosA4SideBySide = isPos80 && ((printType === 'pos80_2' && paperSize.includes('landscape')) || posSideBySideA4);
  const [voucherPageMode, setVoucherPageMode] = useState<'separate' | 'same_page'>('separate');
  const [activeTemplate, setActiveTemplate] = useState<VoucherTemplateId>(initialTemplate || (settings.voucher_template as VoucherTemplateId) || 'classic');
  const [issuedMeta, setIssuedMeta] = useState<{ version?: number; is_reprint?: boolean; is_revised?: boolean; revision_note?: string } | null>(null);
  const [fitToScreen, setFitToScreen] = useState(true);
  const [previewZoom, setPreviewZoom] = useState(1);
  const [printZoom, setPrintZoom] = useState(0.9);
  const containerRef = useRef<HTMLDivElement>(null);
  const sheetWrapRef = useRef<HTMLDivElement>(null);

  const recalcFitZoom = useCallback(() => {
    if (renderAllForPrint) return;
    const container = containerRef.current;
    const wrap = sheetWrapRef.current;
    if (!container || !wrap) return;
    const firstSheet = wrap.querySelector('.print-sheet') as HTMLElement | null;
    if (!firstSheet) return;
    const sheetW = firstSheet.offsetWidth;
    const sheetH = firstSheet.offsetHeight;
    if (!sheetW || !sheetH) return;

    // Fit cleanly inside 0.3in (7.62mm) margins on all A4 and Legal sizes
    const pxPerMm = 96 / 25.4;
    const isLand = paperSize.includes('landscape');
    const isLeg = paperSize.includes('legal');
    const printMmW = isLand ? (isLeg ? 340.36 : 281.76) : (isLeg ? 200.66 : 194.76);
    const printMmH = isLand ? (isLeg ? 200.66 : 194.76) : (isLeg ? 340.36 : 281.76);
    const nextPrint = Math.max(0.4, Math.min(1, (printMmW * pxPerMm) / sheetW, (printMmH * pxPerMm) / sheetH));
    const roundedPrint = Math.round(nextPrint * 1000) / 1000;
    setPrintZoom((prev) => (prev === roundedPrint ? prev : roundedPrint));

    if (!fitToScreen) {
      setPreviewZoom(1);
      return;
    }
    const availW = Math.max(280, container.clientWidth - 28);
    const wrapTop = wrap.getBoundingClientRect().top;
    const containerRect = container.getBoundingClientRect();
    const availH = Math.max(280, containerRect.bottom - Math.max(wrapTop, containerRect.top) - 20);
    const next = Math.max(0.35, Math.min(1, availW / sheetW, availH / sheetH));
    const rounded = Math.round(next * 1000) / 1000;
    setPreviewZoom((prev) => (prev === rounded ? prev : rounded));
  }, [fitToScreen, renderAllForPrint, paperSize]);

  const fitVoucherArticles = useCallback(() => {
    const wrap = sheetWrapRef.current;
    if (!wrap) return;
    const sheets = wrap.querySelectorAll('.vsheet');
    if (sheets.length === 0) return;

    // Phase 1: Batch DOM reads (zero interleaved writes / layout thrashing)
    const pendingWrites: { art: HTMLElement; targetZoom: string }[] = [];
    sheets.forEach((sheetEl) => {
      const sheet = sheetEl as HTMLElement;
      const cs = window.getComputedStyle(sheet);
      const availH = sheet.clientHeight - parseFloat(cs.paddingTop || '0') - parseFloat(cs.paddingBottom || '0');
      if (availH <= 40) return;
      const articles = sheet.querySelectorAll('.varticle');
      articles.forEach((artEl) => {
        const art = artEl as HTMLElement;
        const currZoom = parseFloat(art.style.zoom || '1') || 1;
        // Measure unscaled height using current zoom ratio without writing zoom='1' first
        const neededH = currZoom !== 1 ? Math.ceil(art.scrollHeight * currZoom) : art.scrollHeight;
        if (neededH > availH) {
          const s = String(Math.max(0.62, Math.floor(((availH - 1) / neededH) * 1000) / 1000));
          if (art.style.zoom !== s) pendingWrites.push({ art, targetZoom: s });
        } else if (art.style.zoom && art.style.zoom !== '1') {
          pendingWrites.push({ art, targetZoom: '1' });
        }
      });
    });

    // Phase 2: Batch DOM writes
    for (let i = 0; i < pendingWrites.length; i++) {
      pendingWrites[i].art.style.zoom = pendingWrites[i].targetZoom;
    }
  }, []);

  useLayoutEffect(() => {
    let rafId = window.requestAnimationFrame(() => {
      recalcFitZoom();
      fitVoucherArticles();
    });
    if (document.fonts && document.fonts.ready) {
      document.fonts.ready.then(() => {
        window.requestAnimationFrame(() => {
          fitVoucherArticles();
          recalcFitZoom();
        });
      }).catch(() => {});
    }
    const container = containerRef.current;
    let ro: ResizeObserver | null = null;
    if (container && typeof ResizeObserver !== 'undefined') {
      ro = new ResizeObserver(() => {
        window.cancelAnimationFrame(rafId);
        rafId = window.requestAnimationFrame(() => recalcFitZoom());
      });
      ro.observe(container);
    }
    window.addEventListener('resize', recalcFitZoom);
    return () => {
      window.cancelAnimationFrame(rafId);
      if (ro) ro.disconnect();
      window.removeEventListener('resize', recalcFitZoom);
    };
  }, [recalcFitZoom, fitVoucherArticles, printType, paperSize, voucherPageMode, activeTemplate, challanList.length, renderAllForPrint, previewPage]);

  useEffect(() => {
    if (settings.voucher_template) {
      setActiveTemplate(settings.voucher_template as VoucherTemplateId);
    }
  }, [settings.voucher_template]);

  useEffect(() => {
    setPaperSize(defaultPaper);
  }, [defaultPaper]);

  const allAdmsKey = useMemo(
    () => (isChallan && printType !== 'empty_bill' ? Array.from(new Set(challanList.map((r) => r.admission_no))).join(',') : ''),
    [isChallan, printType, challanList]
  );
  const [bgPrepProgress, setBgPrepProgress] = useState<{ done: number; total: number } | null>(null);

  useEffect(() => {
    if (!allAdmsKey) {
      setHistoryByAdm({});
      setBgPrepProgress(null);
      return;
    }
    const adms = allAdmsKey.split(',').map(Number).filter((n) => !Number.isNaN(n));
    if (adms.length === 0) {
      setHistoryByAdm({});
      setBgPrepProgress(null);
      return;
    }

    let cancelled = false;
    const initialMap: Record<number, any[]> = preloadedHistory ? { ...preloadedHistory } : {};
    if (preloadedHistory) {
      printCacheManager.setHistoryBatch(session, preloadedHistory);
    }
    const missingAdms: number[] = [];
    for (const adm of adms) {
      if (initialMap[adm]) continue;
      const cached = printCacheManager.getHistory(session, adm);
      if (cached) {
        initialMap[adm] = cached;
      } else {
        missingAdms.push(adm);
      }
    }

    setHistoryByAdm((prev) => ({ ...prev, ...initialMap }));
    if (missingAdms.length === 0) {
      setBgPrepProgress(adms.length > 1 ? { done: adms.length, total: adms.length } : null);
      return;
    }

    setBgPrepProgress(adms.length > 1 ? { done: adms.length - missingAdms.length, total: adms.length } : null);
    const timer = window.setTimeout(async () => {
      if (typeof window.api.getFeePaymentHistoryBatch === 'function') {
        const BATCH_SIZE = 200;
        let completed = adms.length - missingAdms.length;
        for (let i = 0; i < missingAdms.length; i += BATCH_SIZE) {
          if (cancelled) return;
          const slice = missingAdms.slice(i, i + BATCH_SIZE);
          const batchMap = await window.api
            .getFeePaymentHistoryBatch({ admission_nos: slice, session })
            .catch(() => ({} as Record<number, any[]>));
          if (cancelled) return;
          printCacheManager.setHistoryBatch(session, batchMap);
          setHistoryByAdm((prev) => ({ ...prev, ...batchMap }));
          completed += slice.length;
          if (adms.length > 1) {
            setBgPrepProgress({ done: Math.min(adms.length, completed), total: adms.length });
          }
        }
        return;
      }
      const CHUNK_SIZE = 12;
      let completed = adms.length - missingAdms.length;
      for (let i = 0; i < missingAdms.length; i += CHUNK_SIZE) {
        if (cancelled) return;
        const slice = missingAdms.slice(i, i + CHUNK_SIZE);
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
        printCacheManager.setHistoryBatch(session, patch);
        setHistoryByAdm((prev) => ({ ...prev, ...patch }));
        completed += slice.length;
        if (adms.length > 1) {
          setBgPrepProgress({ done: Math.min(adms.length, completed), total: adms.length });
        }
        if (i + CHUNK_SIZE < missingAdms.length) {
          await new Promise((r) => window.setTimeout(r, 0));
        }
      }
    }, 0);

    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [allAdmsKey, session, preloadedHistory]);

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

  // Render a single voucher column in the 297x210mm CSS Grid layout while keeping all app options & cells
  const renderVoucherCopy = (r: FeeBillDetailedRow, copyLabel: string, idx: number, variant: 'single' | 'two' | 'bank3' | 'bank4') => {
    const isEmpty = printType === 'empty_bill';
    const v = (x: any) => (isEmpty ? '' : (x ?? ''));
    const voucherNo = isEmpty ? '' : (r.bill_no || (r.bill_id ? String(r.bill_id) : ''));
    const numZero = (x: number) => (isEmpty ? '' : String(Number(x) || 0));
    const numBlank = (x: number) => (isEmpty || !Number(x) ? '' : String(Number(x)));

    const isLandscape = paperSize.includes('landscape');
    const isBank = variant === 'bank3' || variant === 'bank4';
    const isBank3 = variant === 'bank3';
    const isBank4 = variant === 'bank4';
    const isSinglePort = variant === 'single' && !isLandscape;
    const isTwoPortCut = variant === 'two' && idx === 0 && !isLandscape;
    const isLandCut = isLandscape && !isBank4 && (!isBank3 || idx < 2);
    const useFourStyle = isBank4 || (isLandscape && !isBank3) || isSinglePort;
    const isTwo = variant === 'two';

    const studentHistory = historyByAdm[r.admission_no] || [];
    const defaultCols = ['Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec', 'Jan', 'Feb'].map((s) => ({
      short: s,
      paid: 0,
      total: 0,
      pay_date: '',
      payments: [] as { amount: number; date: string }[],
    }));
    const histByShort = new Map<string, any>();
    for (const h of studentHistory) {
      const k = String(h?.short || h?.month || '').trim().slice(0, 3).toLowerCase();
      if (k) histByShort.set(k, h);
    }
    const historyCols = defaultCols.map((d) => {
      const hit = histByShort.get(d.short.toLowerCase());
      return hit ? { ...d, ...hit, short: d.short } : d;
    });
    const isCombinedVoucher = !isEmpty && Array.isArray(r.combined_months) && r.combined_months.length > 1;
    const studentBulkFees = bulkMonthFees?.[r.admission_no] || {};
    const selectedShorts = month
      .split('+')
      .map((s) => s.trim().slice(0, 3))
      .filter(Boolean);
    const tpl = getVoucherTemplate(activeTemplate);
    const isModernTpl = activeTemplate !== 'classic';

    const feeAfterSub = Math.max(0, (Number(r.tuition_fee) || 0) + (Number(r.discount) || 0));
    const showPaidSection = (isReceipt || Number(r.paid_amount) > 0 || Number(r.credit_balance) > 0) && !isEmpty;

    return (
      <article key={idx} className={`varticle ${(isLandCut || isTwoPortCut) ? 'vsingle-cut' : ''}`}>
        {/* Copy Label */}
        <div className="vcopy">
          {copyLabel ? (
            isModernTpl ? (
              <span
                className="font-bold px-1.5 py-[1px] rounded uppercase tracking-tight"
                style={{ backgroundColor: tpl.badgeBg, color: tpl.badgeText, fontSize: '0.9em' }}
              >
                {copyLabel}
              </span>
            ) : (
              <span className="underline">{copyLabel}</span>
            )
          ) : (
            <span />
          )}
          <span className="flex items-center gap-1">
            {r.reprint_mode === 'reprint' ? (
              <span className="px-1 rounded bg-slate-900 text-white border border-slate-900 font-extrabold uppercase" style={{ fontSize: '0.75em' }}>
                REPRINT (v{r.snapshot_version || 1})
              </span>
            ) : r.reprint_mode === 'statement' ? (
              <span className="px-1 rounded bg-indigo-100 border border-indigo-700 text-indigo-950 font-extrabold uppercase" style={{ fontSize: '0.75em' }}>
                {Number(r.balance) === 0 && calcBefore(r) > 0 ? 'PAID STATEMENT' : 'CURRENT STATEMENT'}
              </span>
            ) : issuedMeta?.is_revised ? (
              <span className="px-1 rounded bg-amber-100 border border-amber-600 text-amber-900 font-extrabold uppercase" style={{ fontSize: '0.75em' }}>
                REVISED (v{issuedMeta.version || 2})
              </span>
            ) : (issuedMeta?.version && issuedMeta.version > 1) ? (
              <span className="px-1 rounded bg-slate-100 border border-slate-600 text-slate-800 font-extrabold uppercase" style={{ fontSize: '0.75em' }}>
                REPRINT (v{issuedMeta.version})
              </span>
            ) : issuedMeta ? (
              <span className="px-1 rounded bg-slate-100 border border-slate-400 text-slate-700 font-bold uppercase" style={{ fontSize: '0.75em' }}>
                v1
              </span>
            ) : null}
            {reminderTag && <span className="underline" style={{ fontSize: '0.8em' }}>{reminderTag}</span>}
            {settings.print_family_no && !isEmpty && !isBank && (
              <span style={{ fontSize: '0.8em' }}>Family No.: {r.family_no}</span>
            )}
          </span>
        </div>

        <section className="vbox" style={{ borderColor: tpl.borderColor }}>
          {/* Row 1 (17mm): Header */}
          <div className="vhead" style={{ backgroundColor: tpl.headerBg, color: tpl.headerText }}>
            <img
              src={logoSrc}
              alt=""
              className={`vlogo ${isModernTpl ? 'bg-white rounded p-0.5' : ''}`}
              style={
                hasCustomElemStyles
                  ? {
                      width: `${logoBox.widthMm}mm`,
                      height: `${logoBox.heightMm}mm`,
                      opacity: (elemStyles.logo_data.opacity ?? 100) / 100,
                      transform: `translate(${elemStyles.logo_data.offsetXMm || 0}mm, ${elemStyles.logo_data.offsetYMm || 0}mm)`,
                    }
                  : undefined
              }
              onError={(e) => { (e.target as HTMLImageElement).style.display = 'none'; }}
            />
            <div className="vhtext">
              {(activeTemplate === 'british_international' || activeTemplate === 'ib_royal') && (
                <div style={{ fontSize: '0.7em', fontWeight: 700, textTransform: 'uppercase', letterSpacing: '0.08em' }}>
                  {activeTemplate === 'british_international' ? 'Tuition Fee Invoice' : 'Official Fee Challan'}
                </div>
              )}
              <strong className="vschool">{schoolName}</strong>
              <div style={{ fontSize: '0.86em', opacity: isModernTpl ? 0.9 : 1 }}>{schoolAddress}</div>
              {isBank ? (
                <div style={{ fontSize: '0.82em', fontWeight: 700 }}>{bankAccountNo}</div>
              ) : (
                !isEmpty && <div style={{ fontSize: '0.86em', fontWeight: 700 }}>Family No.: {r.family_no}</div>
              )}
              {secondaryBankText && <div style={{ fontSize: '0.76em' }}>{secondaryBankText}</div>}
            </div>
            {settings.print_picture && !isEmpty && (
              <img
                src={`/api/photo/${r.admission_no}`}
                alt=""
                className="vphoto"
                onError={(e) => { (e.target as HTMLImageElement).style.display = 'none'; }}
              />
            )}
          </div>

          {/* Row 2 (6mm): Bill Pill */}
          <div
            className="vbill"
            style={{
              backgroundColor: isModernTpl ? tpl.badgeBg : '#111111',
              color: isModernTpl ? tpl.badgeText : '#ffffff',
              borderColor: tpl.borderColor,
            }}
          >
            {settings.bill_heading || 'Fee Bill'} of {r.month_name || month}, {useFourStyle ? session : session.slice(0, 4)}
          </div>

          {/* Row 3: Student Info */}
          <section className="vrows vinfo">
            {useFourStyle ? (
              <>
                <div className="vrow">
                  <b>Student’s Name</b>
                  <span className="font-bold">{v(r.name)}</span>
                </div>
                <div className="vrow">
                  <b>Father’s Name</b>
                  <span>{v(r.father_name)}</span>
                </div>
                <div className="vrow">
                  <b>Admission No.</b>
                  <span className="font-mono font-bold">{isEmpty ? '' : r.admission_no}</span>
                </div>
                <div className="vrow">
                  <b>Class</b>
                  <span>{isEmpty ? '' : `${r.class_name} ${r.section}`}</span>
                </div>
                <div className="vrow vsplit">
                  <b>Issued Date</b>
                  <span className="vc font-mono">{v(r.issued_date)}</span>
                  <b>Due Date</b>
                  <span className="vc font-mono">{v(r.due_date)}</span>
                </div>
                <div className="vrow vwrap">
                  <b>Voucher No.</b>
                  <span className="font-mono font-bold" style={{ fontSize: voucherNo.length > 16 ? '0.84em' : undefined, overflowWrap: 'anywhere' }}>
                    {voucherNo}{r.receipt_no ? ` / Rcpt ${r.receipt_no}` : ''}
                  </span>
                </div>
              </>
            ) : (
              <>
                {isCombinedVoucher || voucherNo.length > 14 ? (
                  <>
                    <div className="vrow vsplit">
                      <b>Admission No.</b>
                      <span className="vc font-mono">{isEmpty ? '' : r.admission_no}</span>
                      <b>Expiry Date</b>
                      <span className="vc font-mono">{isEmpty ? '' : formatExpiry(expiryDate)}</span>
                    </div>
                    <div className="vrow vwrap">
                      <b>Voucher No.</b>
                      <span className="font-mono font-bold" style={{ fontSize: '0.88em', overflowWrap: 'anywhere' }}>
                        {voucherNo}{r.receipt_no ? ` / Rcpt ${r.receipt_no}` : ''}
                      </span>
                    </div>
                  </>
                ) : (
                  <div className="vrow vsplit">
                    <b>Admission No.</b>
                    <span className="vc font-mono">{isEmpty ? '' : r.admission_no}</span>
                    <b>Voucher No.</b>
                    <span className="vc font-mono">{voucherNo}{r.receipt_no ? ` (${r.receipt_no})` : ''}</span>
                  </div>
                )}
                <div className="vrow">
                  <b>Student’s Name</b>
                  <span className="font-bold">{v(r.name)}</span>
                </div>
                <div className="vrow">
                  <b>Father’s Name</b>
                  <span>{v(r.father_name)}</span>
                </div>
                {isCombinedVoucher || voucherNo.length > 14 ? (
                  <div className="vrow">
                    <b>Class</b>
                    <span>{isEmpty ? '' : `${r.class_name} ${r.section}`}</span>
                  </div>
                ) : (
                  <div className="vrow vsplit">
                    <b>Class</b>
                    <span className="vc">{isEmpty ? '' : `${r.class_name} ${r.section}`}</span>
                    <b>Expiry Date</b>
                    <span className="vc font-mono">{isEmpty ? '' : formatExpiry(expiryDate)}</span>
                  </div>
                )}
                <div className="vrow vsplit">
                  <b>Issued Date</b>
                  <span className="vc font-mono">{v(r.issued_date)}</span>
                  <b>Due Date</b>
                  <span className="vc font-mono">{v(r.due_date)}</span>
                </div>
              </>
            )}
          </section>

          {/* Row 4 (56mm): Fee Rows + Watermark + Paid/Settlement */}
          <section className="vrows vfees">
            {challanList.length <= 30 && (
              <img
                src={logoSrc}
                alt=""
                className="pointer-events-none select-none absolute inset-0 m-auto w-20 h-20 object-contain opacity-[0.10]"
                onError={(e) => { (e.target as HTMLImageElement).style.display = 'none'; }}
              />
            )}
            {isReceipt && !isEmpty && (
              <div
                aria-hidden="true"
                className="pointer-events-none select-none absolute inset-0 flex items-center justify-center z-[5]"
              >
                <span
                  style={{
                    transform: 'rotate(-28deg)',
                    fontSize: '26px',
                    fontWeight: 900,
                    letterSpacing: '0.16em',
                    color: 'rgba(5, 150, 105, 0.22)',
                    border: '2.5px solid rgba(5, 150, 105, 0.24)',
                    padding: '2px 10px',
                    borderRadius: '4px',
                    lineHeight: 1.1,
                  }}
                >
                  PAID
                </span>
              </div>
            )}
            {!isEmpty && Array.isArray(r.combined_months) && r.combined_months.length > 1 ? (
              <>
                <div
                  className="vrow relative z-10 bg-slate-100 font-bold"
                  style={{ gridTemplateColumns: '100%', fontSize: '0.78em', textAlign: 'left' }}
                >
                  <span>Monthly Arrears Breakdown (Earlier Rolling Balances: Informational Only)</span>
                </div>
                <table className="w-full border-collapse relative z-10" style={{ fontSize: '0.76em', borderBottom: '.2mm solid #111' }}>
                  <thead>
                    <tr className="bg-slate-50 font-bold" style={{ borderBottom: '.2mm solid #111' }}>
                      <th className="text-left px-0.5 py-0.5" style={{ borderRight: '.2mm solid #111' }}>Mo.</th>
                      <th className="text-center px-0.5 py-0.5" style={{ borderRight: '.2mm solid #111' }}>Bill#</th>
                      <th className="text-right px-0.5 py-0.5" style={{ borderRight: '.2mm solid #111' }}>Open (Src)</th>
                      <th className="text-right px-0.5 py-0.5" style={{ borderRight: '.2mm solid #111' }}>Net</th>
                      <th className="text-right px-0.5 py-0.5" style={{ borderRight: '.2mm solid #111' }}>Paid/Cr</th>
                      <th className="text-right px-0.5 py-0.5">Bal.*</th>
                    </tr>
                  </thead>
                  <tbody>
                    {r.combined_months.map((cm, cmi) => {
                      const isLastMo = cmi === r.combined_months!.length - 1;
                      const srcTxt = cm.opening_source && cm.opening_source !== '—' ? ` (${cm.opening_source.slice(0, 3)})` : '';
                      const paidCr = (Number(cm.paid_amount) || 0) + (Number(cm.credit_applied) || 0);
                      return (
                        <tr
                          key={`${cm.month_name}-${cmi}`}
                          style={{
                            borderBottom: !isLastMo ? '.15mm solid #bbb' : 'none',
                            backgroundColor: isLastMo ? '#f1f5f9' : 'transparent',
                          }}
                        >
                          <td className="px-0.5 py-0.5 font-semibold" style={{ borderRight: '.2mm solid #111' }}>
                            {cm.month_name.slice(0, 3)}
                          </td>
                          <td className="px-0.5 py-0.5 text-center font-mono" style={{ borderRight: '.2mm solid #111' }}>
                            {cm.bill_no || '-'}
                          </td>
                          <td className="px-0.5 py-0.5 text-right font-mono" style={{ borderRight: '.2mm solid #111' }}>
                            {cm.opening_arrears > 0 ? `${cm.opening_arrears}${srcTxt}` : '0'}
                          </td>
                          <td className="px-0.5 py-0.5 text-right font-mono font-semibold" style={{ borderRight: '.2mm solid #111' }}>
                            {cm.own_net}
                          </td>
                          <td className="px-0.5 py-0.5 text-right font-mono" style={{ borderRight: '.2mm solid #111' }}>
                            {paidCr > 0 ? paidCr : (cm.arrears_transferred > 0 ? 'Trf' : '0')}
                          </td>
                          <td className="px-0.5 py-0.5 text-right font-mono font-bold">
                            {cm.closing_balance}{isLastMo ? '' : '*'}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
                {r.reconciliation && !r.reconciliation.reliable && (
                  <div className="vrow vwrap relative z-10 bg-amber-100 text-amber-950 font-bold" style={{ gridTemplateColumns: '100%', fontSize: '0.74em' }}>
                    <span>⚠ Discrepancy: {r.reconciliation.issues.join('; ')}</span>
                  </div>
                )}
                <div className="vrow relative z-10">
                  <span>Earlier Arrears{r.arrears_from_month ? ` (${r.arrears_from_month.slice(0, 3)}, once)` : ' (Once)'}</span>
                  <span>{numBlank(r.arrears)}</span>
                </div>
                <div className="vrow relative z-10">
                  <span>Combined Net Fees ({r.combined_months.length} Mos)</span>
                  <span>{r.combined_months.reduce((s, m) => s + (Number(m.own_net) || 0), 0)}</span>
                </div>
              </>
            ) : (
              <>
                <div className="vrow relative z-10"><span>Tuition Fee</span><span>{numZero(r.tuition_fee)}</span></div>
                <div className="vrow relative z-10"><span>Discount / Subsidy</span><span className="text-red-700">{isEmpty ? '' : String(Math.abs(Number(r.discount) || 0))}</span></div>
                <div className="vrow relative z-10 bg-slate-50"><span>Fee After Subsidy</span><span>{isEmpty ? '' : feeAfterSub}</span></div>
                <div className="vrow relative z-10"><span>Other Charges</span><span>{numBlank(r.other_charges)}</span></div>
                <div className="vrow relative z-10"><span>Admission Fee</span><span>{numBlank(r.admission_fee)}</span></div>
                <div className="vrow relative z-10"><span>Annual Exam Charges</span><span>{numBlank(r.annual_exam_charges)}</span></div>
                <div className="vrow relative z-10"><span>Annual Science Charges</span><span>{numBlank(r.annual_science_charges)}</span></div>
                <div className="vrow relative z-10"><span>Arrears{!isEmpty && r.arrears_from_month ? ` (from ${r.arrears_from_month.slice(0, 3)})` : ''}</span><span>{numBlank(r.arrears)}</span></div>
              </>
            )}
            <div
              className="vrow vstrong relative z-10"
              style={isModernTpl ? { backgroundColor: tpl.totalBg, color: tpl.totalText } : undefined}
            >
              <span>Payable before Due Date</span>
              <span>{isEmpty ? '' : calcBefore(r)}</span>
            </div>
            <div className="vrow vstrong relative z-10"><span>Late Fee Fine</span><span>{numBlank(r.late_fee_fine)}</span></div>
            <div
              className="vrow vstrong relative z-10"
              style={isModernTpl ? { backgroundColor: tpl.accentBg, color: tpl.accentText } : { backgroundColor: '#f0f2f3' }}
            >
              <span>Payable after Due Date</span>
              <span>{isEmpty ? '' : calcAfter(r)}</span>
            </div>
            {showPaidSection && (
              <>
                <div className="vrow relative z-10 bg-emerald-50"><span>Received / Paid</span><span className="text-emerald-800">{Number(r.paid_amount) || 0}</span></div>
                {(Number(r.credit_balance) > 0 || isReceipt) && (
                  <div className="vrow relative z-10 bg-blue-50"><span>Credit Left</span><span className="text-blue-800">{Number(r.credit_balance) || 0}</span></div>
                )}
                <div className="vrow relative z-10">
                  <span>Amount Due Now ({r.balance === 0 ? 'PAID' : (r.settlement_state === 'CARRIED_FORWARD_OUT' ? 'TRANSFERRED' : 'DUE')})</span>
                  <span className={r.balance === 0 ? 'text-emerald-700' : 'text-red-700'}>{Number(r.balance) || 0}</span>
                </div>
              </>
            )}
            {!isEmpty && (r.transfer_note || r.settlement_state) && (
              <div className="vrow vwrap relative z-10 bg-slate-50" style={{ gridTemplateColumns: '100%', fontSize: '0.84em' }}>
                <span>
                  {r.transfer_note ||
                    (r.settlement_state === 'PAID_IN_FULL' ? `Settled: Current Due (${r.month_name}): 0` :
                     r.settlement_state === 'PARTIALLY_PAID' ? `Paid: ${Number(r.paid_amount) || 0} | Remaining: ${Number(r.balance) || 0}` :
                     `Amount Due Now: ${Number(r.balance) || 0}`)}
                </span>
              </div>
            )}
            {issuedMeta?.is_revised && issuedMeta.revision_note && !isEmpty && (
              <div className="vrow vwrap relative z-10 bg-amber-50 text-amber-950 font-bold" style={{ gridTemplateColumns: '100%', fontSize: '0.8em' }}>
                <span>Changes Made: {issuedMeta.revision_note}</span>
              </div>
            )}
          </section>

          {/* Row 5 (25mm): Payment Method / Terms */}
          <div
            dir={/[\u0600-\u06FF]/.test(settings.bottom_note || '') ? 'rtl' : 'ltr'}
            className={`vrules ${/[\u0600-\u06FF]/.test(settings.bottom_note || '') ? 'text-right' : ''}`}
          >
            <b className="vrb">{isBank3 ? 'PAYMENT METHOD' : 'PAYMENT TERMS'}</b>
            {(settings.bottom_note && settings.bottom_note.trim()
              ? settings.bottom_note.split(/\r?\n/).filter((l) => l.trim().length > 0)
              : PAYMENT_TERMS
            ).map((line, li) => (
              <div key={li} className="font-semibold">{line}</div>
            ))}
          </div>

          {/* Row 6: 12-Month March–February Payment Amounts & Dates Grid on EVERY A4 Voucher Copy */}
          <div className="vhistory">
            {historyCols.map((h: any, hi: number) => {
              const hasPaid = !isEmpty && Number(h.paid) > 0;
              const multiPayments = hasPaid && Array.isArray(h.payments) && h.payments.length > 1 ? h.payments : null;
              return (
                <div key={hi} className="vmonth">
                  <b>{h.short}</b>
                  <span className="font-mono">
                    {!hasPaid ? '\u00A0' : multiPayments ? multiPayments.map((p: any, pi: number) => <div key={pi}>{p.amount}</div>) : h.paid}
                  </span>
                  <span className="font-mono" style={{ fontSize: '0.86em' }}>
                    {!hasPaid ? '\u00A0' : multiPayments ? multiPayments.map((p: any, pi: number) => <div key={pi}>{p.date || '\u00A0'}</div>) : (h.pay_date || '\u00A0')}
                  </span>
                </div>
              );
            })}
          </div>

          {/* Row 7 (1fr): Bottom Signatures, Reserved 25.4mm Stamp Area, Barcode & Print Stamp */}
          <div className="vbottom">
            {(() => {
              const renderStampBox = () => (
                <div
                  className="vstamp-slot relative overflow-hidden"
                  title="Reserved 1 inch (25.4mm) Stamp Area"
                  style={
                    hasCustomElemStyles
                      ? {
                          width: `${Math.max(16, stampBox.widthMm)}mm`,
                          minWidth: `${Math.max(16, stampBox.widthMm)}mm`,
                          height: `${Math.max(8, stampBox.heightMm)}mm`,
                        }
                      : undefined
                  }
                >
                  <img
                    src={stampSrc}
                    alt=""
                    className="max-w-full max-h-full object-contain pointer-events-none"
                    style={{
                      width: `${stampBox.widthMm}mm`,
                      height: `${stampBox.heightMm}mm`,
                      opacity: (elemStyles.stamp_data.opacity ?? 95) / 100,
                      transform: `translate(${elemStyles.stamp_data.offsetXMm || 0}mm, ${elemStyles.stamp_data.offsetYMm || 0}mm)`,
                    }}
                    onError={(e) => { (e.target as HTMLImageElement).style.display = 'none'; }}
                  />
                  <span className="pointer-events-none text-[6.5px] opacity-60">Stamp</span>
                </div>
              );
              return isBank3 ? (
                <div className="flex flex-col justify-end gap-1.5 w-full">
                  <div className="vbottom-cols">
                    <div className="vlines">
                      <div>Depositor’s Name</div>
                      <div>Depositor’s CNIC</div>
                      <div>Depositor’s Signature</div>
                    </div>
                    <div className="vauth">
                      <div className="vmob">Depositor’s Mobile</div>
                      <div className="pt-2 flex justify-center">
                        <OfficialSignature role="accountant" label="Authorized Signatures" showStamp={false} compact overrideBranding={activeBranding} />
                      </div>
                    </div>
                  </div>
                  <div className="vstamp-barcode-band">
                    {renderStampBox()}
                    <div className="flex-1 flex justify-center items-center overflow-hidden">
                      <AdmissionBarcode value={isEmpty ? '0' : r.admission_no} height={20} />
                    </div>
                  </div>
                </div>
              ) : useFourStyle ? (
                <div className="flex flex-col items-center justify-end gap-1 pt-0.5 w-full">
                  <div className="vstamp-row w-full">
                    {renderStampBox()}
                    <div className="flex-1 flex justify-end items-end min-w-0">
                      <OfficialSignature role="accountant" label="Authorized Signatures" showStamp={false} compact overrideBranding={activeBranding} />
                    </div>
                  </div>
                  <div className="flex justify-center w-full pt-0.5">
                    <AdmissionBarcode value={isEmpty ? '0' : r.admission_no} height={19} />
                  </div>
                </div>
              ) : isTwo ? (
                <div className="flex items-end justify-between gap-2 flex-1">
                  {renderStampBox()}
                  <OfficialSignature role="accountant" label="Authorized Signatures" showStamp={false} compact overrideBranding={activeBranding} />
                  <AdmissionBarcode value={isEmpty ? '0' : r.admission_no} height={22} />
                </div>
              ) : (
                <div className="flex items-end justify-between gap-2 flex-1">
                  {renderStampBox()}
                  <AdmissionBarcode value={isEmpty ? '0' : r.admission_no} height={24} />
                  <OfficialSignature role="accountant" label="Authorized Signatures" showStamp={false} compact overrideBranding={activeBranding} />
                </div>
              );
            })()}
            <div className="vstamp">
              <span>{r.set_ref ? `${r.set_ref} • ` : ''}Printed: {new Date().toLocaleDateString('en-GB')} {new Date().toLocaleTimeString('en-US', { hour: '2-digit', minute: '2-digit' })}</span>
              <span className="font-bold">{isEmpty ? '' : (r.payment_status || 'Unpaid')}</span>
            </div>
          </div>
        </section>
      </article>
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
        bal: acc.bal + Math.max(0, before + vat - paid - (Number(r.arrears_transferred) || 0)),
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
          html, body {
            margin: 0 !important;
            padding: 0 !important;
            background: #ffffff !important;
            height: auto !important;
          }
          .fee-voucher-zoom-wrap {
            zoom: 1 !important;
            margin: 0 !important;
            padding: 0 !important;
          }
          .vsheet {
            width: 297mm !important;
            height: 209.4mm !important;
            padding: 7.62mm !important;
            margin: 0 !important;
            border: none !important;
            box-shadow: none !important;
            print-color-adjust: exact !important;
            -webkit-print-color-adjust: exact !important;
          }
          .vsheet.vsheet-legal-land { width: 355.6mm !important; height: 215.3mm !important; padding: 7.62mm !important; }
          .vsheet.vsheet-a4-port { width: 210mm !important; height: 296.4mm !important; padding: 7.62mm !important; }
          .vsheet.vsheet-legal-port { width: 215.9mm !important; height: 355mm !important; padding: 7.62mm !important; }
        }
        .vsheet {
          width: 297mm;
          height: 209.4mm;
          padding: 7.62mm;
          background: #ffffff;
          color: #111111;
          box-sizing: border-box;
          margin: 0 auto;
        }
        .vsheet.vsheet-legal-land { width: 355.6mm; height: 215.3mm; padding: 7.62mm; }
        .vsheet.vsheet-a4-port { width: 210mm; height: 296.4mm; padding: 7.62mm; }
        .vsheet.vsheet-legal-port { width: 215.9mm; height: 355mm; padding: 7.62mm; }
        .vgrid {
          display: grid;
          grid-template-columns: repeat(var(--vn, 3), minmax(0, 1fr));
          gap: var(--vgap, 4mm);
          height: 100%;
          grid-template-rows: 100%;
          align-items: stretch;
        }
        .vgrid[data-vn="1"] { --vfs: 10pt; }
        .vgrid[data-vn="2"] { --vfs: 8.6pt; }
        .vgrid[data-vn="3"] { --vfs: 7.4pt; --vgap: 3mm; }
        .vgrid[data-vn="3"] .vbox { grid-template-rows: auto auto auto auto auto auto 1fr; }
        .vgrid[data-vn="3"] .vhead { padding: 1.2mm 1.2mm; }
        .vgrid[data-vn="3"] .vhead img.vlogo,
        .vgrid[data-vn="3"] .vhead img.vphoto { width: 10mm; height: 11.5mm; }
        .vgrid[data-vn="3"] .vbill { padding: .85mm 1mm; }
        .vgrid[data-vn="3"] .vrow > * { padding: .48mm .9mm; }
        .vgrid[data-vn="3"] .vrules { margin: 1.1mm; padding: 1.1mm 1.3mm; font-size: .84em; line-height: 1.32; }
        .vgrid[data-vn="3"] .vrules b.vrb { margin-bottom: .5mm; }
        .vgrid[data-vn="3"] .vhistory { margin: 0 1.1mm .8mm; border-left: .2mm solid #111; border-right: .2mm solid #111; font-size: .74em; }
        .vgrid[data-vn="3"] .vbottom { padding: .8mm 1.2mm .6mm; }
        .vgrid[data-vn="4"] { --vfs: 6.55pt; --vgap: 3mm; }
        .vgrid[data-vn="4"]:not(.vgrid-2x2) .vbox, .vgrid.vgrid-port-single-center .vbox { grid-template-rows: auto auto auto auto auto auto 1fr; }
        .vgrid[data-vn="4"]:not(.vgrid-2x2) .vhead, .vgrid.vgrid-port-single-center .vhead { padding: 1.1mm 1.1mm; }
        .vgrid[data-vn="4"]:not(.vgrid-2x2) .vhead img.vlogo,
        .vgrid[data-vn="4"]:not(.vgrid-2x2) .vhead img.vphoto,
        .vgrid.vgrid-port-single-center .vhead img.vlogo,
        .vgrid.vgrid-port-single-center .vhead img.vphoto { width: 9.5mm; height: 10.5mm; }
        .vgrid[data-vn="4"]:not(.vgrid-2x2) .vbill, .vgrid.vgrid-port-single-center .vbill { padding: .75mm 1mm; }
        .vgrid[data-vn="4"]:not(.vgrid-2x2) .vrow > *, .vgrid.vgrid-port-single-center .vrow > * { padding: .42mm .75mm; }
        .vgrid[data-vn="4"]:not(.vgrid-2x2) .vrules, .vgrid.vgrid-port-single-center .vrules { margin: .9mm; padding: .9mm 1.1mm; font-size: .82em; line-height: 1.24; }
        .vgrid[data-vn="4"]:not(.vgrid-2x2) .vrules b.vrb, .vgrid.vgrid-port-single-center .vrules b.vrb { margin-bottom: .45mm; }
        .vgrid[data-vn="4"]:not(.vgrid-2x2) .vhistory, .vgrid.vgrid-port-single-center .vhistory { margin: 0 .8mm .6mm; border-left: .2mm solid #111; border-right: .2mm solid #111; font-size: .58em; }
        .vgrid[data-vn="4"]:not(.vgrid-2x2) .vbottom, .vgrid.vgrid-port-single-center .vbottom { min-height: 22mm; padding: .7mm 1.1mm .45mm; }
        .vstamp-row { display: flex; align-items: flex-end; justify-content: space-between; gap: 1.5mm; width: 100%; }
        .vstamp-barcode-band { display: flex; align-items: flex-end; justify-content: space-between; gap: 2mm; width: 100%; padding-top: .6mm; }
        .vstamp-slot { width: 25.4mm; min-width: 25.4mm; height: 10.5mm; border: .16mm dashed #94a3b8; border-radius: 1mm; display: flex; align-items: flex-end; justify-content: center; padding-bottom: .5mm; font-size: .72em; font-weight: 700; color: #64748b; box-sizing: border-box; flex-shrink: 0; }
        .vgrid[data-vn="4"] .vstamp-slot, .vgrid.vgrid-port-single-center .vstamp-slot { width: 25.4mm; min-width: 25.4mm; height: 9mm; }
        .vgrid.vgrid-port-single-center {
          display: flex;
          align-items: center;
          justify-content: center;
          width: 100%;
          height: 100%;
          --vfs: 6.65pt;
        }
        .vgrid.vgrid-port-single-center .varticle {
          width: 68.19mm;
          height: 194.16mm;
          flex: 0 0 68.19mm;
        }
        .vgrid.vgrid-2x2 {
          grid-template-columns: repeat(2, minmax(0, 1fr));
          grid-template-rows: repeat(2, minmax(0, 1fr));
          --vfs: 6.4pt;
          --vgap: 3mm;
        }
        .vgrid.vgrid-port-compact {
          height: 180mm;
          --vgap: 4mm;
          --vfs: 7.4pt;
        }
        .varticle {
          display: grid;
          grid-template-rows: 4.5mm 1fr;
          min-width: 0;
          min-height: 0;
          font: var(--vfs, 7.2pt)/1.12 Arial, sans-serif;
        }
        .varticle.vsingle-cut {
          position: relative;
        }
        .varticle.vsingle-cut::after {
          content: '';
          position: absolute;
          top: 0;
          bottom: 0;
          right: -1.5mm;
          border-right: .25mm dashed #555;
          pointer-events: none;
        }
        .vcopy {
          font-weight: 700;
          display: flex;
          align-items: center;
          justify-content: space-between;
          gap: 1mm;
          white-space: nowrap;
        }
        .vbox {
          border: .28mm solid #111;
          display: grid;
          grid-template-rows: auto auto auto auto 1fr auto auto;
          min-width: 0;
          min-height: 0;
          grid-template-columns: minmax(0, 1fr);
        }
        .vhead {
          display: flex;
          align-items: center;
          justify-content: center;
          text-align: center;
          padding: .8mm 1mm;
          gap: 1mm;
          min-width: 0;
        }
        .vhead img.vlogo { width: 8.5mm; height: 10mm; object-fit: contain; flex-shrink: 0; }
        .vhead img.vphoto { width: 8.5mm; height: 10mm; object-fit: cover; border: .2mm solid #111; flex-shrink: 0; background: #fff; }
        .vhead .vhtext { flex: 1; min-width: 0; line-height: 1.2; }
        .vhead .vschool { font-size: 1.12em; font-weight: 700; display: block; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
        .vbill {
          font-size: 1.05em;
          text-align: center;
          font-weight: 700;
          padding: .6mm 1mm;
          border-top: .28mm solid #111;
          border-bottom: .28mm solid #111;
          display: grid;
          align-items: center;
        }
        .vrows { display: grid; grid-auto-rows: minmax(3.8mm, auto); min-width: 0; }
        .vrow {
          display: grid;
          grid-template-columns: 70% 30%;
          border-bottom: .17mm solid #555;
          min-width: 0;
        }
        .vrow > * {
          display: flex;
          align-items: center;
          padding: .35mm .8mm;
          min-width: 0;
          white-space: nowrap;
        }
        .vrow.vwrap > * {
          white-space: normal;
          line-height: 1.15;
          padding: .45mm .8mm;
        }
        .vrow > * + * { border-left: .17mm solid #555; }
        .vinfo .vrow { grid-template-columns: 32% 68%; }
        .vinfo .vsplit { grid-template-columns: 27% 23% 25% 25%; }
        .vinfo .vsplit span.vc { justify-content: center; font-weight: 700; }
        .vfees { position: relative; font-weight: 700; }
        .vfees .vrow span:nth-child(2) { justify-content: flex-end; padding-right: 1.6mm; font-family: ui-monospace, SFMono-Regular, Menlo, monospace; }
        .vfees .vrow.vstrong { border-bottom: .32mm solid #111; }
        .vrules {
          margin: .8mm;
          border: .17mm solid #666;
          padding: .6mm 1mm;
          font-size: .8em;
          line-height: 1.18;
        }
        .vrules b.vrb { display: block; text-decoration: underline; margin-bottom: .25mm; }
        .vhistory {
          display: grid;
          grid-template-columns: repeat(12, minmax(0, 1fr));
          border-top: .2mm solid #111;
          border-bottom: .2mm solid #111;
          font-size: .7em;
          text-align: center;
        }
        .vmonth { display: grid; grid-template-rows: auto auto auto; min-width: 0; }
        .vmonth + .vmonth { border-left: .15mm solid #555; }
        .vmonth > * { display: grid; align-items: center; padding: .2mm 0; min-width: 0; }
        .vmonth > * + * { border-top: .14mm solid #777; }
        .vbottom {
          display: flex;
          flex-direction: column;
          justify-content: flex-end;
          padding: .6mm 1.2mm .4mm;
          font-size: .84em;
        }
        .vbottom-cols {
          display: grid;
          grid-template-columns: 1fr 1fr;
          text-align: center;
          gap: 2mm;
          align-items: end;
        }
        .vlines, .vauth { display: flex; flex-direction: column; justify-content: flex-end; min-width: 0; }
        .vlines div { border-top: .17mm solid #111; padding-top: .35mm; margin-top: 3mm; font-weight: 700; white-space: nowrap; }
        .vauth .vmob { border-top: .17mm solid #111; padding-top: .35mm; margin-bottom: .6mm; font-weight: 700; white-space: nowrap; }
        .vstamp {
          border-top: .14mm solid #555;
          padding-top: .25mm;
          margin-top: .4mm;
          font-size: .72em;
          display: flex;
          justify-content: space-between;
          font-family: ui-monospace, SFMono-Regular, Menlo, monospace;
        }
      `}</style>
      {!embeddedPreview && (
      <PageSetupBar
        noPageMargin={isChallan}
        cacheKey={`${printType}:${activeTemplate}:${month}:${session}:${challanList.length}:${challanList[0]?.bill_no || ''}:${challanList[challanList.length - 1]?.bill_no || ''}:${issuedMeta?.version || 1}:${reportSort.sortBy}:${reportSort.direction}`}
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
        defaultSize={posSideBySideA4 ? 'A4 landscape' : defaultPaper}
        onSizeChange={(sz) => {
          setPaperSize(sz);
          if (!sz.includes('landscape')) setPosSideBySideA4(false);
        }}
        extraPrintActions={
          isPos80 ? (
            <button
              type="button"
              onClick={() => {
                setPosSideBySideA4(true);
                setPaperSize('A4 landscape');
                setTimeout(() => {
                  printWithTitle(
                    challanList.length === 1
                      ? buildStudentDocTitle(challanList[0], `${titleLabel} - ${month}`)
                      : `${titleLabel} - ${month}`
                  );
                }, 80);
              }}
              className="px-3 py-1 bg-indigo-600 hover:bg-indigo-700 text-white rounded-lg font-bold flex items-center gap-1.5"
              title="Print School's Copy and Student's Copy side by side on ONE A4 landscape sheet"
            >
              <Printer className="w-3.5 h-3.5" /> Print Side by Side (A4)
            </button>
          ) : (
            <div className="flex flex-wrap items-center gap-1.5">
              {bgPrepProgress && bgPrepProgress.total > 1 && (
                <span className={`px-2 py-0.5 rounded text-[11px] font-bold border ${
                  bgPrepProgress.done >= bgPrepProgress.total
                    ? 'bg-emerald-50 text-emerald-700 border-emerald-300'
                    : 'bg-amber-50 text-amber-800 border-amber-300'
                }`}>
                  {bgPrepProgress.done >= bgPrepProgress.total
                    ? `${bgPrepProgress.total} Vouchers Ready`
                    : `Preparing ${bgPrepProgress.done}/${bgPrepProgress.total} (${Math.round((bgPrepProgress.done / bgPrepProgress.total) * 100)}%)`}
                </span>
              )}
              {challanList.length > 1 && (
                <ReportSortToolbar
                  value={reportSort}
                  onChange={(next) => {
                    setReportSort(next);
                    setPreviewPage(1);
                  }}
                  options={DEFAULT_REPORT_SORT_OPTIONS}
                  showGrouping
                  onReset={() => setReportSort({ sortBy: 'academic_default', direction: 'asc', groupByClass: false, groupBySection: false, pageBreakPerClass: false })}
                />
              )}
              {nextClassAction && (
                <button
                  type="button"
                  onClick={nextClassAction.onClick}
                  className="px-3 py-1 bg-emerald-600 hover:bg-emerald-700 text-white rounded-lg font-bold flex items-center gap-1.5"
                  title="Advance to next class without reselecting months"
                >
                  {nextClassAction.label}
                </button>
              )}
            </div>
          )
        }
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
      )}

      {isChallan && !embeddedPreview && (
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

      {/* 80mm POS THERMAL RECEIPT (1 Copy or 2 Copies; horizontal A4 side-by-side when A4 landscape / Side-by-Side A4) */}
      {isPos80 && challanList.length > 0 && (() => {
        const copies = (printType === 'pos80_2' || isPosA4SideBySide) ? ["School's Copy", "Student's Copy"] : ["Student's Copy"];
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
                <div className="flex justify-between"><span>Bill No.:</span><strong>{voucherNo || '-'}</strong></div>
                {r.receipt_no && (
                  <div className="flex justify-between"><span>Receipt #:</span><strong>{r.receipt_no}</strong></div>
                )}
                {r.set_ref && (
                  <div className="flex justify-between"><span>Set Ref:</span><strong>{r.set_ref}</strong></div>
                )}
                <div className="flex justify-between"><span>Month / Term:</span><strong>{r.month_name || month} {session}</strong></div>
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
        if (isPosA4SideBySide) {
          return (
            <div className="pos80-a4-wrap space-y-4 print:space-y-0">
              <style>{`
                @media print {
                  @page { size: A4 landscape; margin: 0; }
                  html, body { margin: 0 !important; padding: 0 !important; background: #fff !important; }
                  .pos80-a4-wrap { margin: 0 !important; padding: 0 !important; }
                  .pos80-a4-sheet { width: 297mm !important; min-height: 0 !important; padding: 7.62mm !important; margin: 0 !important; border: 0 !important; box-shadow: none !important; box-sizing: border-box !important; page-break-after: always; break-after: page; }
                  .pos80-a4-sheet:last-child { page-break-after: auto; break-after: auto; }
                  .pos80-a4-row { display: flex !important; flex-direction: row !important; flex-wrap: nowrap !important; align-items: flex-start !important; }
                  .pos80-slip { width: 74mm !important; flex: 0 0 74mm !important; margin: 0 !important; padding: 2mm !important; border: 1px dashed #000 !important; box-sizing: border-box !important; }
                  .pos80-vcut { border-left: 1px dashed #64748b !important; align-self: stretch !important; margin: 0 8mm !important; }
                }
              `}</style>
              {challanList.map((r) => (
                <div
                  key={r.admission_no}
                  className="print-sheet voucher-print-sheet pos80-a4-sheet mx-auto bg-white text-black shadow-sm border border-slate-300"
                  style={{ width: '297mm', minHeight: '208mm', padding: '7.62mm', boxSizing: 'border-box' }}
                >
                  <div className="pos80-a4-row" style={{ display: 'flex', flexDirection: 'row', flexWrap: 'nowrap', alignItems: 'flex-start' }}>
                    {copies.map((lbl, ci) => (
                      <React.Fragment key={lbl}>
                        {ci > 0 && (
                          <div
                            className="pos80-vcut"
                            style={{ borderLeft: '1px dashed #64748b', alignSelf: 'stretch', margin: '0 8mm' }}
                          />
                        )}
                        {renderPosSlip(r, lbl, ci)}
                      </React.Fragment>
                    ))}
                  </div>
                </div>
              ))}
            </div>
          );
        }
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
        const sheetCls = `print-sheet voucher-print-sheet vsheet shadow-sm border border-slate-300 print:border-0 print:shadow-none ${
          isLandscape
            ? (isLegal ? 'vsheet-legal-land' : '')
            : (isLegal ? 'vsheet-legal-port' : 'vsheet-a4-port')
        }`;

        const isSingleOnPort = (printType === 'single' || printType === 'a4_single') && !isLandscape;
        const isTwoOnPort = printType === 'two' && !isLandscape;
        const is2x2 = (printType === 'bank4' || printType === 'bank3' || printType === 'empty_bill') && !isLandscape;
        const isBank3Land = (printType === 'bank3' || printType === 'empty_bill') && isLandscape;
        const copyCount =
          isBank3Land ? 3 :
          isLandscape ? 4 :
          (is2x2 || isTwoOnPort || isSingleOnPort) ? 2 : 1;

        const renderStudentSlips = (voucherRow: FeeBillDetailedRow) => (
          <div
            className={`vgrid ${is2x2 ? 'vgrid-2x2' : ''} ${isSingleOnPort ? 'vgrid-port-single-center' : (isTwoOnPort ? 'vgrid-port-compact' : '')}`}
            data-vn={isSingleOnPort ? 4 : copyCount}
            style={{ '--vn': is2x2 ? 2 : (isSingleOnPort ? 4 : copyCount) } as React.CSSProperties}
          >
            {(printType === 'single' || printType === 'a4_single') && (
              renderVoucherCopy(voucherRow, '', 0, 'single')
            )}

            {printType === 'two' && (
              <>
                {renderVoucherCopy(voucherRow, "School’s Copy", 0, 'two')}
                {renderVoucherCopy(voucherRow, "Student’s Copy", 1, 'two')}
              </>
            )}

            {(printType === 'bank3' || printType === 'empty_bill') && (
              <>
                {renderVoucherCopy(voucherRow, "School’s Copy", 0, 'bank3')}
                {renderVoucherCopy(voucherRow, "Bank’s Copy", 1, 'bank3')}
                {renderVoucherCopy(voucherRow, "Student’s Copy", 2, 'bank3')}
              </>
            )}

            {printType === 'bank4' && (
              <>
                {renderVoucherCopy(voucherRow, "School’s Copy", 0, 'bank4')}
                {renderVoucherCopy(voucherRow, "Bank’s Copy", 1, 'bank4')}
                {renderVoucherCopy(voucherRow, "Student’s Copy", 2, 'bank4')}
                {renderVoucherCopy(voucherRow, 'Office Copy', 3, 'bank4')}
              </>
            )}
          </div>
        );

        return (
          <div
            ref={sheetWrapRef}
            className="fee-voucher-zoom-wrap space-y-4 print:space-y-0"
            style={{
              '--preview-zoom': fitToScreen ? previewZoom : 1,
            } as React.CSSProperties}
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
                    Same Page (Stacked)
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
              <div className={sheetCls} style={{ height: 'auto', minHeight: isLandscape ? '210mm' : '297mm' }}>
                <div className="flex flex-col gap-4">
                  {visibleChallanList.map((voucherRow, rowIdx) => (
                    <div key={`${voucherRow.admission_no}-${rowIdx}`} className="break-inside-avoid" style={{ height: isLandscape ? '179mm' : '266mm' }}>
                      {renderStudentSlips(voucherRow)}
                    </div>
                  ))}
                </div>
              </div>
            ) : (
              visibleChallanList.map((voucherRow, rowIdx) => (
                <div
                  key={`${voucherRow.admission_no}-${rowIdx}`}
                  className={`${sheetCls} break-inside-avoid`}
                  style={{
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
                      bal: a.bal + Math.max(0, before - paid - (Number(r.arrears_transferred) || 0)),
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
                      const bal = Math.max(0, before - paid - (Number(r.arrears_transferred) || 0));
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
                              <td className="border border-black px-0.5 py-0.5 text-center whitespace-nowrap">{paid > 0 ? (paidDateByAdm[r.admission_no] || '') : ''}</td>
                            </>
                          ) : (
                            <>
                              <td className="border border-black p-0.5 text-right font-mono font-bold">{before}</td>
                              <td className="border border-black p-0.5 text-right font-mono font-bold">{after}</td>
                              <td className="border border-black p-0.5 text-right font-mono">{paid || ''}</td>
                              <td className="border border-black p-0.5 text-center whitespace-nowrap">{paid > 0 ? (paidDateByAdm[r.admission_no] || '') : ''}</td>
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

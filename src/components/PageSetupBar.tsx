import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  ChevronLeft,
  ChevronRight,
  Copy,
  FileDown,
  Maximize2,
  MessageCircle,
  Minimize2,
  Printer,
  SkipBack,
  SkipForward,
  X,
} from 'lucide-react';
import { printWithTitle, useDocumentPrintTitle, waitForPrintReady } from '../utils/printTitle';
import { showToast } from '../utils/toast';
import { CustomPrintConfirmPayload, CustomPrintDialog } from './CustomPrintDialog';
import {
  getPhysicalPageDimensionsMm,
  getPrinterPreferences,
  parsePrintPaperSize,
  savePrinterPreferences,
  type PrintPaperSize,
} from '../utils/printerPreferences';

export type { PrintPaperSize };

export interface PdfMetaSpec {
  doc_type: string;
  admission_no?: number;
  month_name?: string;
  session?: string;
  payload?: any;
}

interface PageSetupBarProps {
  title?: string;
  documentTitle?: string;
  pdfMeta?: PdfMetaSpec;
  defaultSize?: PrintPaperSize;
  onClose?: () => void;
  onSizeChange?: (size: PrintPaperSize) => void;
  onDocIssued?: (doc: { doc_id: string; version: number; status: string; verification_hash: string; is_reprint?: boolean; is_revised?: boolean; revision_note?: string }) => void;
  whatsappPhone?: string;
  whatsappText?: string;
  externalPage?: number;
  externalTotalPages?: number;
  onExternalPageChange?: (page: number) => void;
  onBeforePrintOrExport?: () => Promise<void> | void;
  noPageMargin?: boolean;
  cacheKey?: string;
  extraPrintActions?: React.ReactNode;
  loading?: boolean;
}

const ZOOM_OPTIONS = [50, 75, 100, 125, 150, 175, 200, 250];

function getScrollParent(el: HTMLElement | null): HTMLElement | Window {
  let node = el?.parentElement ?? null;
  while (node) {
    const style = window.getComputedStyle(node);
    const overflowY = style.overflowY;
    if ((overflowY === 'auto' || overflowY === 'scroll') && node.scrollHeight > node.clientHeight + 4) {
      return node;
    }
    node = node.parentElement;
  }
  return window;
}

export const PageSetupBar: React.FC<PageSetupBarProps> = ({
  title = 'Print Preview',
  documentTitle,
  pdfMeta,
  defaultSize = 'A4 portrait',
  onClose,
  onSizeChange,
  onDocIssued,
  whatsappPhone,
  whatsappText,
  externalPage,
  externalTotalPages,
  onExternalPageChange,
  onBeforePrintOrExport,
  noPageMargin = false,
  cacheKey,
  extraPrintActions,
  loading = false,
}) => {
  const isExternalPaged = typeof externalTotalPages === 'number' && externalTotalPages > 1 && typeof onExternalPageChange === 'function';
  const barRef = useRef<HTMLDivElement>(null);
  const rafRef = useRef<number | null>(null);
  const moTimerRef = useRef<number | null>(null);
  const [paperSize, setPaperSize] = useState<PrintPaperSize>(defaultSize);
  const [savingPdf, setSavingPdf] = useState(false);
  const [printing, setPrinting] = useState(false);
  const [customPrintOpen, setCustomPrintOpen] = useState(false);
  const [printerPrefs, setPrinterPrefs] = useState(() => getPrinterPreferences());
  const [currentPage, setCurrentPage] = useState(1);
  const [totalPages, setTotalPages] = useState(1);
  const [sheetCount, setSheetCount] = useState(0);
  const [singlePageMode, setSinglePageMode] = useState(false);
  const [zoomPct, setZoomPct] = useState<number>(100);
  const [isFullScreen, setIsFullScreen] = useState<boolean>(true);
  const [issuedDoc, setIssuedDoc] = useState<{ doc_id: string; version: number; status: string; verification_hash: string; is_reprint?: boolean; is_revised?: boolean; revision_note?: string } | null>(null);
  useDocumentPrintTitle(documentTitle);

  useEffect(() => {
    setPaperSize(defaultSize);
  }, [defaultSize]);

  useEffect(() => {
    if (!pdfMeta) return;
    let active = true;
    window.api.issuePdfDocument({ ...pdfMeta, preview_only: true })
      .then((res) => {
        if (active) {
          setIssuedDoc(res);
          onDocIssued?.(res);
        }
      })
      .catch(() => {});
    return () => { active = false; };
  }, [pdfMeta?.doc_type, pdfMeta?.admission_no, pdfMeta?.month_name, pdfMeta?.session]);

  const getSheets = useCallback((): HTMLElement[] => {
    const scope = barRef.current?.parentElement;
    if (!scope) return [];
    return Array.from(scope.querySelectorAll<HTMLElement>('.print-sheet'));
  }, []);

  const recomputePages = useCallback(() => {
    if (rafRef.current !== null) return;
    rafRef.current = window.requestAnimationFrame(() => {
      rafRef.current = null;
      const bar = barRef.current;
      if (!bar) return;
      const sheets = getSheets();
      const sCount = sheets.length;
      setSheetCount((prev) => (prev === sCount ? prev : sCount));

      if (sCount > 1) {
        setTotalPages((prev) => (prev === sCount ? prev : sCount));
        setCurrentPage((prev) => {
          const next = Math.min(Math.max(1, prev), sCount);
          return prev === next ? prev : next;
        });
        return;
      }

      const scroller = getScrollParent(bar);
      const scrollH = scroller === window ? document.documentElement.scrollHeight : (scroller as HTMLElement).scrollHeight;
      const viewH = scroller === window ? window.innerHeight : (scroller as HTMLElement).clientHeight;
      const step = Math.max(viewH * 0.85, 200);
      const virtualTotal = Math.max(1, Math.ceil(Math.max(0, scrollH - bar.offsetHeight) / step));
      setTotalPages((prev) => (prev === virtualTotal ? prev : virtualTotal));
      setCurrentPage((prev) => {
        const next = Math.min(Math.max(1, prev), virtualTotal);
        return prev === next ? prev : next;
      });
    });
  }, [getSheets]);

  // Apply full-screen preview overlay on the enclosing preview container (screen only, never affects print)
  useEffect(() => {
    const scope = barRef.current?.parentElement;
    if (!scope) return;
    if (isFullScreen) {
      scope.setAttribute('data-preview-fullscreen', 'true');
    } else {
      scope.removeAttribute('data-preview-fullscreen');
    }
    return () => {
      scope.removeAttribute('data-preview-fullscreen');
    };
  }, [isFullScreen]);

  // Double-click zoom, Ctrl+Wheel zoom, and Hand drag-to-pan when zoomed in (>100%)
  useEffect(() => {
    const scope = barRef.current?.parentElement;
    if (!scope) return;

    let dragging = false;
    let startX = 0;
    let startY = 0;
    let startScrollLeft = 0;
    let startScrollTop = 0;

    if (zoomPct > 100) {
      scope.setAttribute('data-preview-hand', 'true');
    } else {
      scope.removeAttribute('data-preview-hand');
      scope.removeAttribute('data-preview-grabbing');
    }

    const onDblClick = (e: MouseEvent) => {
      const target = e.target as HTMLElement | null;
      if (!target || barRef.current?.contains(target)) return;
      if (target.closest('button, input, select, textarea, a')) return;
      setZoomPct((prev) => (prev < 125 ? 150 : prev < 185 ? 200 : 100));
    };

    const onWheel = (e: WheelEvent) => {
      if (!e.ctrlKey && !e.metaKey) return;
      e.preventDefault();
      const delta = e.deltaY < 0 ? 15 : -15;
      setZoomPct((prev) => Math.min(250, Math.max(50, Math.round((prev + delta) / 5) * 5)));
    };

    const onMouseDown = (e: MouseEvent) => {
      if (zoomPct <= 100 || e.button !== 0) return;
      const target = e.target as HTMLElement | null;
      if (!target || barRef.current?.contains(target)) return;
      if (target.closest('button, input, select, textarea, a')) return;
      dragging = true;
      startX = e.clientX;
      startY = e.clientY;
      startScrollLeft = scope.scrollLeft;
      startScrollTop = scope.scrollTop;
      scope.setAttribute('data-preview-grabbing', 'true');
      e.preventDefault();
    };

    const onMouseMove = (e: MouseEvent) => {
      if (!dragging) return;
      scope.scrollLeft = startScrollLeft - (e.clientX - startX);
      scope.scrollTop = startScrollTop - (e.clientY - startY);
    };

    const onMouseUp = () => {
      if (!dragging) return;
      dragging = false;
      scope.removeAttribute('data-preview-grabbing');
    };

    scope.addEventListener('dblclick', onDblClick);
    scope.addEventListener('wheel', onWheel, { passive: false });
    scope.addEventListener('mousedown', onMouseDown);
    window.addEventListener('mousemove', onMouseMove);
    window.addEventListener('mouseup', onMouseUp);

    return () => {
      scope.removeEventListener('dblclick', onDblClick);
      scope.removeEventListener('wheel', onWheel);
      scope.removeEventListener('mousedown', onMouseDown);
      window.removeEventListener('mousemove', onMouseMove);
      window.removeEventListener('mouseup', onMouseUp);
      scope.removeAttribute('data-preview-hand');
      scope.removeAttribute('data-preview-grabbing');
    };
  }, [zoomPct]);

  // Apply single-page filter & zoom strictly during screen preview (never in @media print)
  useEffect(() => {
    const sheets = getSheets();
    sheets.forEach((el, idx) => {
      if (singlePageMode && sheets.length > 1) {
        el.setAttribute('data-preview-hidden', idx + 1 === currentPage ? 'false' : 'true');
      } else {
        el.removeAttribute('data-preview-hidden');
      }
      if (zoomPct !== 100) {
        el.setAttribute('data-preview-zoomed', 'true');
      } else {
        el.removeAttribute('data-preview-zoomed');
      }
    });
    return () => {
      sheets.forEach((el) => {
        el.removeAttribute('data-preview-hidden');
        el.removeAttribute('data-preview-zoomed');
      });
    };
  }, [singlePageMode, currentPage, zoomPct, sheetCount, getSheets]);

  // Track page count changes as preview content renders/updates (debounced to avoid UI lag)
  useEffect(() => {
    recomputePages();
    const t1 = window.setTimeout(recomputePages, 250);
    const scope = barRef.current?.parentElement;
    if (!scope) {
      return () => {
        window.clearTimeout(t1);
        if (rafRef.current !== null) { window.cancelAnimationFrame(rafRef.current); rafRef.current = null; }
      };
    }
    const observer = new MutationObserver(() => {
      if (moTimerRef.current !== null) window.clearTimeout(moTimerRef.current);
      moTimerRef.current = window.setTimeout(() => {
        moTimerRef.current = null;
        recomputePages();
      }, 200);
    });
    observer.observe(scope, { childList: true });
    window.addEventListener('resize', recomputePages, { passive: true });
    return () => {
      window.clearTimeout(t1);
      if (moTimerRef.current !== null) { window.clearTimeout(moTimerRef.current); moTimerRef.current = null; }
      if (rafRef.current !== null) { window.cancelAnimationFrame(rafRef.current); rafRef.current = null; }
      observer.disconnect();
      window.removeEventListener('resize', recomputePages);
    };
  }, [recomputePages]);

  // Sync current page indicator while scrolling manually (rAF-throttled)
  useEffect(() => {
    const bar = barRef.current;
    if (!bar) return;
    const scroller = getScrollParent(bar);
    let scrollRaf: number | null = null;

    const onScroll = () => {
      if (singlePageMode || scrollRaf !== null) return;
      scrollRaf = window.requestAnimationFrame(() => {
        scrollRaf = null;
        const sheets = getSheets();
        if (sheets.length > 1) {
          const scrollerTop = scroller === window ? 0 : (scroller as HTMLElement).getBoundingClientRect().top;
          const barOffset = bar.getBoundingClientRect().height + 16;
          // O(log N) binary search so scrolling 430+ vouchers stays 60fps instant
          let lo = 0;
          let hi = sheets.length - 1;
          let activeIdx = 0;
          while (lo <= hi) {
            const mid = (lo + hi) >> 1;
            const rect = sheets[mid].getBoundingClientRect();
            if (rect.top - scrollerTop <= barOffset + 120) {
              activeIdx = mid;
              lo = mid + 1;
            } else {
              hi = mid - 1;
            }
          }
          const nextPage = activeIdx + 1;
          setCurrentPage((prev) => (prev === nextPage ? prev : nextPage));
        } else {
          const scrollTop = scroller === window ? window.scrollY : (scroller as HTMLElement).scrollTop;
          const viewH = scroller === window ? window.innerHeight : (scroller as HTMLElement).clientHeight;
          const scrollH = scroller === window ? document.documentElement.scrollHeight : (scroller as HTMLElement).scrollHeight;
          const step = Math.max(viewH * 0.85, 200);
          const virtualTotal = Math.max(1, Math.ceil(Math.max(0, scrollH - bar.offsetHeight) / step));
          setTotalPages((prev) => (prev === virtualTotal ? prev : virtualTotal));
          const nextPage =
            scrollTop + viewH >= scrollH - 24
              ? virtualTotal
              : Math.min(virtualTotal, Math.max(1, Math.floor(scrollTop / step) + 1));
          setCurrentPage((prev) => (prev === nextPage ? prev : nextPage));
        }
      });
    };

    scroller.addEventListener('scroll', onScroll, { passive: true });
    return () => {
      scroller.removeEventListener('scroll', onScroll);
      if (scrollRaf !== null) window.cancelAnimationFrame(scrollRaf);
    };
  }, [singlePageMode, getSheets]);

  const displayedPage = isExternalPaged ? Math.min(Math.max(1, externalPage || 1), externalTotalPages!) : currentPage;
  const displayedTotal = isExternalPaged ? externalTotalPages! : totalPages;

  const goToPage = (target: number) => {
    if (isExternalPaged) {
      const clamped = Math.min(Math.max(1, target), externalTotalPages!);
      onExternalPageChange!(clamped);
      const scroller = getScrollParent(barRef.current);
      if (scroller !== window) (scroller as HTMLElement).scrollTop = 0;
      window.scrollTo({ top: 0, behavior: 'auto' });
      document.documentElement.scrollTop = 0;
      return;
    }
    const clamped = Math.min(Math.max(1, target), totalPages);
    setCurrentPage(clamped);
    const bar = barRef.current;
    if (!bar) return;

    const sheets = getSheets();
    const scroller = getScrollParent(bar);

    const scrollToTopInstant = () => {
      if (scroller !== window) (scroller as HTMLElement).scrollTop = 0;
      window.scrollTo({ top: 0, behavior: 'auto' });
      document.documentElement.scrollTop = 0;
    };

    if (clamped === 1) {
      if (singlePageMode) {
        scrollToTopInstant();
        return;
      }
      scrollToTopInstant();
      return;
    }

    if (sheets.length > 1) {
      if (singlePageMode) {
        scrollToTopInstant();
        return;
      }
      const el = sheets[clamped - 1];
      if (!el) return;
      // Use instant scrollIntoView so 430+ voucher jumps never stall/hang Chromium smooth scroll
      el.scrollIntoView({ behavior: 'auto', block: 'start' });
      return;
    }

    // Virtual page scrolling for single tall reports
    const viewH = scroller === window ? window.innerHeight : (scroller as HTMLElement).clientHeight;
    const scrollH = scroller === window ? document.documentElement.scrollHeight : (scroller as HTMLElement).scrollHeight;
    const step = Math.max(viewH * 0.85, 200);
    const targetTop = clamped >= totalPages ? Math.max(0, scrollH - viewH) : Math.max(0, (clamped - 1) * step);
    if (scroller === window) {
      window.scrollTo({ top: targetTop, behavior: 'auto' });
    } else {
      (scroller as HTMLElement).scrollTop = targetTop;
    }
  };

  const bumpPrintVersion = async (eventType: 'PRINT' | 'PDF_EXPORT' | 'WHATSAPP_PDF') => {
    if (!pdfMeta) return;
    try {
      const res = await window.api.issuePdfDocument({ ...pdfMeta, preview_only: false });
      setIssuedDoc(res);
      onDocIssued?.(res);
      if (res?.doc_id) {
        window.api.logPdfCirculation({ doc_id: res.doc_id, event_type: eventType }).catch(() => {});
      }
    } catch {}
  };

  const handleChange = (val: PrintPaperSize) => {
    setPaperSize(val);
    onSizeChange?.(val);
    const prefs = getPrinterPreferences();
    const parsed = parsePrintPaperSize(val);
    const patch: Partial<typeof prefs> = {};
    if (prefs.rememberLastPaperSize) patch.paperSize = parsed.paper;
    if (prefs.rememberLastOrientation) patch.orientation = parsed.orientation;
    if (Object.keys(patch).length > 0) {
      setPrinterPrefs(savePrinterPreferences(patch));
    }
  };

  const executePrint = async (silentMode = false, override?: CustomPrintConfirmPayload) => {
    if (loading) {
      showToast('Please wait for data to finish loading before printing.', 'info');
      return;
    }
    if (printing) return;
    const prefs = getPrinterPreferences();
    setPrinterPrefs(prefs);
    if (silentMode && (!prefs.directPrintEnabled || !prefs.defaultPrinter)) {
      showToast('Quick Print requires Direct Print enabled and a Default Printer selected in Settings → Printer Settings.', 'info');
      return;
    }
    const targetPaperSize = override?.paperSize || paperSize;
    const targetDevice = override ? override.deviceName : (prefs.defaultPrinter || undefined);
    const useSilent = override ? (!override.forceNativeDialog && Boolean(targetDevice) && !/microsoft\s+print\s+to\s+pdf/i.test(targetDevice || '')) : silentMode;

    setPrinting(true);
    try {
      await onBeforePrintOrExport?.();
      await bumpPrintVersion('PRINT');
      const dims = getPhysicalPageDimensionsMm(targetPaperSize, prefs.marginsInches);
      const res = await printWithTitle(documentTitle, {
        title: documentTitle || title,
        paperSize: targetPaperSize,
        pageSize: override?.pageSize || dims.pageSize,
        landscape: override ? override.landscape : dims.landscape,
        silent: useSilent,
        deviceName: targetDevice,
        printBackground: override ? override.printBackground : prefs.printBackground,
        scaleFactor: override ? override.scaleFactor : prefs.scalingPercent,
        noMargin: noPageMargin,
        cacheKey,
        usePdfBackend: true,
        forceNativeDialog: override?.forceNativeDialog,
        margins: { marginType: noPageMargin ? 'none' : 'default' },
      });
      setCustomPrintOpen(false);
      if (!res.ok) {
        if (!res.canceled) {
          if (silentMode) {
            showToast(
              res.error || 'Quick Print failed on the saved printer. Use Normal Print to choose another printer.',
              'error'
            );
          } else if (res.error && !/cancel/i.test(res.error)) {
            showToast(res.error, 'error');
          }
        }
      } else if (res.usedPdfBackend && res.filePath) {
        showToast(`Printed (${targetPaperSize}) to ${res.filePath}${res.cached ? ' [Cached]' : ''}`, 'success');
      } else if (useSilent) {
        showToast(`Sent to ${targetDevice} (${targetPaperSize}).`, 'success');
      }
    } finally {
      setPrinting(false);
    }
  };

  const handlePrint = () => {
    if (loading) {
      showToast('Please wait for data to finish loading before printing.', 'info');
      return;
    }
    const prefs = getPrinterPreferences();
    if (typeof window.api?.getPrinters === 'function' && prefs.showPrintDialog) {
      setCustomPrintOpen(true);
      return;
    }
    executePrint(false);
  };
  const handleQuickPrint = () => executePrint(true);
  const handlePrintRef = useRef(handlePrint);
  handlePrintRef.current = handlePrint;

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && !e.shiftKey && !e.altKey && e.key.toLowerCase() === 'p') {
        e.preventDefault();
        e.stopPropagation();
        handlePrintRef.current();
      }
    };
    window.addEventListener('keydown', onKeyDown, true);
    return () => window.removeEventListener('keydown', onKeyDown, true);
  }, []);

  return (
    <>
      <style>{`
        @media print {
          @page { size: ${paperSize}; margin: ${noPageMargin ? '0' : '7.62mm'}; }
          .print-sheet:not(.voucher-print-sheet) { content-visibility: visible !important; box-shadow: none !important; border: none !important; }
          .print-sheet[data-preview-hidden="true"] { display: block !important; }
          .print-sheet[data-preview-zoomed="true"] { zoom: 1 !important; }
          .print-sheet tfoot { display: table-row-group; }
        }
        @media screen {
          [data-preview-fullscreen="true"] {
            position: fixed !important;
            inset: 0 !important;
            z-index: 9000 !important;
            width: 100vw !important;
            height: 100vh !important;
            max-width: 100vw !important;
            max-height: 100vh !important;
            margin: 0 !important;
            border-radius: 0 !important;
            border: none !important;
            overflow: auto !important;
            background: #e2e8f0 !important;
          }
          [data-preview-hand="true"] .print-sheet {
            cursor: grab !important;
            user-select: none !important;
          }
          [data-preview-grabbing="true"],
          [data-preview-grabbing="true"] .print-sheet {
            cursor: grabbing !important;
            user-select: none !important;
          }
          .print-sheet { scroll-margin-top: 72px; }
          .print-sheet[data-preview-hidden="true"] { display: none !important; }
          ${zoomPct !== 100 ? `.print-sheet[data-preview-zoomed="true"] { zoom: ${zoomPct / 100}; }` : ''}
        }
      `}</style>
      <div
        ref={barRef}
        className="sticky top-0 z-30 bg-white rounded-xl border border-slate-300 px-3 py-2 flex flex-wrap items-center justify-between gap-2 shadow-sm no-print"
      >
        <div className="flex flex-wrap items-center gap-2">
          {onClose && (
            <button onClick={onClose} className="px-2.5 py-1 border border-slate-300 rounded-lg text-xs font-semibold flex items-center gap-1 hover:bg-slate-50" title="Close Print Preview">
              <X className="w-3.5 h-3.5" /> Close
            </button>
          )}
          <span className="font-bold text-slate-800 text-xs">{title}</span>
          {issuedDoc && (
            <span className="text-[10px] font-mono bg-slate-100 border border-slate-300 text-slate-700 px-2 py-0.5 rounded">
              {issuedDoc.doc_id} &bull; v{issuedDoc.version} &bull; {issuedDoc.status} &bull; #{issuedDoc.verification_hash}
            </span>
          )}
        </div>

        {/* Classic Print Preview Navigation Bar: First | Prev | Single/All | Page X/Y | Next | Last | Zoom */}
        <div className="flex items-center gap-1 bg-slate-100 border border-slate-300 rounded-lg px-1.5 py-0.5 text-xs">
          <button
            type="button"
            disabled={displayedPage <= 1}
            onClick={() => goToPage(1)}
            className="p-1 rounded hover:bg-white disabled:opacity-35 disabled:hover:bg-transparent text-slate-800"
            title="First Page"
          >
            <SkipBack className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            disabled={displayedPage <= 1}
            onClick={() => goToPage(displayedPage - 1)}
            className="p-1 rounded hover:bg-white disabled:opacity-35 disabled:hover:bg-transparent text-slate-800"
            title="Previous Page"
          >
            <ChevronLeft className="w-3.5 h-3.5" />
          </button>
          <div className="w-px h-4 bg-slate-300 mx-0.5" />
          <button
            type="button"
            onClick={() => setSinglePageMode((v) => !v)}
            disabled={isExternalPaged || sheetCount <= 1}
            className={`p-1 rounded transition disabled:opacity-35 ${
              singlePageMode
                ? 'bg-indigo-600 text-white hover:bg-indigo-700'
                : 'hover:bg-white text-slate-800'
            }`}
            title={singlePageMode ? 'Showing single page — click to show all pages' : 'Show one page at a time'}
          >
            <Copy className="w-3.5 h-3.5" />
          </button>
          <span className="px-1.5 font-mono font-bold text-[11px] text-slate-700 min-w-[52px] text-center" title="Current page / Total pages">
            {displayedPage} / {displayedTotal}
          </span>
          <div className="w-px h-4 bg-slate-300 mx-0.5" />
          <button
            type="button"
            disabled={displayedPage >= displayedTotal}
            onClick={() => goToPage(displayedPage + 1)}
            className="p-1 rounded hover:bg-white disabled:opacity-35 disabled:hover:bg-transparent text-slate-800"
            title="Next Page"
          >
            <ChevronRight className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            disabled={displayedPage >= displayedTotal}
            onClick={() => goToPage(displayedTotal)}
            className="p-1 rounded hover:bg-white disabled:opacity-35 disabled:hover:bg-transparent text-slate-800"
            title="Last Page (End)"
          >
            <SkipForward className="w-3.5 h-3.5" />
          </button>
          <div className="w-px h-4 bg-slate-300 mx-0.5" />
          <select
            value={zoomPct}
            onChange={(e) => setZoomPct(Number(e.target.value))}
            className="px-1.5 py-0.5 bg-white border border-slate-300 rounded font-semibold text-[11px] text-slate-800"
            title="Preview Zoom (Double-click page or Ctrl+Wheel; drag with hand when zoomed in)"
          >
            {!ZOOM_OPTIONS.includes(zoomPct) && <option value={zoomPct}>{zoomPct}%</option>}
            {ZOOM_OPTIONS.map((z) => (
              <option key={z} value={z}>{z}%</option>
            ))}
          </select>
          <div className="w-px h-4 bg-slate-300 mx-0.5" />
          <button
            type="button"
            onClick={() => setIsFullScreen((v) => !v)}
            className="p-1 rounded hover:bg-white text-slate-800"
            title={isFullScreen ? 'Exit Full Screen Preview' : 'Full Screen Preview'}
          >
            {isFullScreen ? <Minimize2 className="w-3.5 h-3.5" /> : <Maximize2 className="w-3.5 h-3.5" />}
          </button>
        </div>

        <div className="flex flex-wrap items-center gap-2 text-xs">
          <span className="font-semibold text-slate-600">Paper Size:</span>
          <select
            value={paperSize}
            onChange={(e) => handleChange(e.target.value as PrintPaperSize)}
            className="px-2 py-1 border border-slate-300 rounded-lg bg-white font-semibold"
          >
            <option value="A4 portrait">A4 Portrait</option>
            <option value="A4 landscape">A4 Landscape</option>
            <option value="legal portrait">Legal Portrait</option>
            <option value="legal landscape">Legal Landscape</option>
          </select>
          <button
            type="button"
            disabled={savingPdf || loading}
            onClick={async () => {
              if (loading) return;
              setSavingPdf(true);
              try {
                await onBeforePrintOrExport?.();
                await waitForPrintReady();
                await bumpPrintVersion('PDF_EXPORT');
                const res = await window.api.savePdf({ title: documentTitle || title, paperSize, noMargin: true, cacheKey });
                if (res?.browserPrint) {
                  showToast('Select "Save as PDF" as the destination in the print dialog.', 'info');
                } else if (res && !res.canceled && res.filePath) {
                  showToast(`PDF saved to ${res.filePath}`, 'success');
                }
              } catch (err: any) {
                showToast(err?.message || 'Failed to save PDF.', 'error');
              } finally {
                setSavingPdf(false);
              }
            }}
            className="px-3 py-1 bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 text-white rounded-lg font-bold flex items-center gap-1.5"
          >
            <FileDown className="w-3.5 h-3.5" /> {savingPdf ? 'Saving...' : 'Save PDF'}
          </button>
          <button
            type="button"
            disabled={savingPdf || loading}
            onClick={async () => {
              if (loading) return;
              setSavingPdf(true);
              try {
                await onBeforePrintOrExport?.();
                await waitForPrintReady();
                await bumpPrintVersion('WHATSAPP_PDF');
                const res = await window.api.exportPdfForWhatsApp({
                  title: documentTitle || title,
                  paperSize,
                  noMargin: true,
                  cacheKey,
                  phone: whatsappPhone,
                  text: whatsappText || `Assalam-o-Alaikum, please find attached ${documentTitle || title}.pdf`,
                });
                if (res?.browserFallback) {
                  showToast('Save the PDF from print dialog and attach it in the opened WhatsApp chat.', 'info');
                } else if (res?.filePath) {
                  if (res.waWebUrl) {
                    window.dispatchEvent(new CustomEvent('app:open-whatsapp', { detail: { url: res.waWebUrl, filePath: res.filePath } }));
                    if (typeof window.api.waAttachPdf === 'function') {
                      setTimeout(async () => {
                        const att = await window.api.waAttachPdf({ filePath: res.filePath! }).catch(() => null);
                        if (att?.attached) {
                          showToast('PDF attached directly in built-in WhatsApp! Review recipient and click Send.', 'success');
                        } else if (att?.status === 'Authentication Required') {
                          showToast('Please scan the WhatsApp QR code once in the built-in WhatsApp tab, then click Attach.', 'info');
                        } else {
                          showToast(`PDF ready & WhatsApp opened (${res.filePath}).`, 'success');
                        }
                      }, 800);
                    } else {
                      showToast(`PDF saved & WhatsApp opened inside app — drop the highlighted PDF to send!`, 'success');
                    }
                  } else {
                    showToast(`PDF saved (${res.filePath}) — attach it in WhatsApp!`, 'success');
                  }
                  if (typeof window.api.waEnqueueBatch === 'function' && whatsappPhone) {
                    window.api.waEnqueueBatch({
                      items: [{
                        admission_no: pdfMeta?.admission_no || 0,
                        student_name: documentTitle || title,
                        doc_type: pdfMeta?.doc_type || 'GENERAL_DOCUMENT',
                        bill_no: '',
                        doc_version: issuedDoc?.version || 1,
                        recipient_phone: whatsappPhone,
                        message_text: whatsappText || `Assalam-o-Alaikum, please find attached ${documentTitle || title}.pdf`,
                        pdf_path: res.filePath,
                      }],
                    }).catch(() => {});
                  }
                }
              } catch (err: any) {
                showToast(err?.message || 'Failed to export PDF for WhatsApp.', 'error');
              } finally {
                setSavingPdf(false);
              }
            }}
            className="px-3 py-1 bg-green-600 hover:bg-green-700 disabled:opacity-50 text-white rounded-lg font-bold flex items-center gap-1.5"
            title="Save PDF & open WhatsApp to send"
          >
            <MessageCircle className="w-3.5 h-3.5" /> WhatsApp PDF
          </button>
          {extraPrintActions}
          {printerPrefs.directPrintEnabled && printerPrefs.defaultPrinter && (
            <button
              onClick={handleQuickPrint}
              disabled={loading || printing}
              title={`Quick Print directly to ${printerPrefs.defaultPrinter} (${paperSize})`}
              className="px-3 py-1 bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 text-white rounded-lg font-bold flex items-center gap-1.5"
            >
              <Printer className="w-3.5 h-3.5" /> Quick Print
            </button>
          )}
          <button
            onClick={handlePrint}
            disabled={loading || printing}
            title="Print (Ctrl+P)"
            className="px-3.5 py-1 bg-blue-600 hover:bg-blue-700 disabled:opacity-50 text-white rounded-lg font-bold flex items-center gap-1.5"
          >
            <Printer className="w-3.5 h-3.5" /> {printing ? 'Printing...' : `Print (${paperSize})`}
          </button>
        </div>
      </div>
      <CustomPrintDialog
        open={customPrintOpen}
        paperSize={paperSize}
        documentTitle={documentTitle || title}
        busy={printing}
        onPaperSizeChange={handleChange}
        onConfirm={(payload) => executePrint(false, payload)}
        onClose={() => setCustomPrintOpen(false)}
      />
    </>
  );
};

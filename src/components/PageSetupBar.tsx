import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  ChevronLeft,
  ChevronRight,
  Copy,
  FileDown,
  MessageCircle,
  Printer,
  SkipBack,
  SkipForward,
  X,
} from 'lucide-react';
import { printWithTitle, useDocumentPrintTitle } from '../utils/printTitle';
import { showToast } from '../utils/toast';

export type PrintPaperSize = 'A4 portrait' | 'A4 landscape' | 'legal portrait' | 'legal landscape';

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
}

const ZOOM_OPTIONS = [50, 75, 100, 125, 150, 200];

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
}) => {
  const isExternalPaged = typeof externalTotalPages === 'number' && externalTotalPages > 1 && typeof onExternalPageChange === 'function';
  const barRef = useRef<HTMLDivElement>(null);
  const rafRef = useRef<number | null>(null);
  const moTimerRef = useRef<number | null>(null);
  const [paperSize, setPaperSize] = useState<PrintPaperSize>(defaultSize);
  const [savingPdf, setSavingPdf] = useState(false);
  const [currentPage, setCurrentPage] = useState(1);
  const [totalPages, setTotalPages] = useState(1);
  const [sheetCount, setSheetCount] = useState(0);
  const [singlePageMode, setSinglePageMode] = useState(false);
  const [zoomPct, setZoomPct] = useState<number>(100);
  const [issuedDoc, setIssuedDoc] = useState<{ doc_id: string; version: number; status: string; verification_hash: string; is_reprint?: boolean; is_revised?: boolean; revision_note?: string } | null>(null);
  useDocumentPrintTitle(documentTitle);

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
  };

  return (
    <>
      <style>{`
        @media print {
          @page { size: ${paperSize}; margin: 5mm; }
          .print-sheet { content-visibility: visible !important; box-shadow: none !important; border: none !important; }
          .print-sheet[data-preview-hidden="true"] { display: block !important; }
          .print-sheet[data-preview-zoomed="true"] { zoom: 1 !important; }
        }
        @media screen {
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
            title="Preview Zoom (does not affect printed size)"
          >
            {ZOOM_OPTIONS.map((z) => (
              <option key={z} value={z}>{z}%</option>
            ))}
          </select>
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
            disabled={savingPdf}
            onClick={async () => {
              setSavingPdf(true);
              try {
                await onBeforePrintOrExport?.();
                await bumpPrintVersion('PDF_EXPORT');
                const res = await window.api.savePdf({ title: documentTitle || title, paperSize });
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
            disabled={savingPdf}
            onClick={async () => {
              setSavingPdf(true);
              try {
                await onBeforePrintOrExport?.();
                await bumpPrintVersion('WHATSAPP_PDF');
                const res = await window.api.exportPdfForWhatsApp({
                  title: documentTitle || title,
                  paperSize,
                  phone: whatsappPhone,
                  text: whatsappText || `Assalam-o-Alaikum, please find attached ${documentTitle || title}.pdf`,
                });
                if (res?.browserFallback) {
                  showToast('Save the PDF from print dialog and attach it in the opened WhatsApp chat.', 'info');
                } else if (res?.filePath) {
                  if (res.waWebUrl && !window.location.search.includes('mode=')) {
                    window.dispatchEvent(new CustomEvent('app:open-whatsapp', { detail: { url: res.waWebUrl, filePath: res.filePath } }));
                    showToast(`PDF saved & WhatsApp opened inside app — drop the highlighted PDF to send!`, 'success');
                  } else {
                    showToast(`PDF saved (${res.filePath}) — attach it in WhatsApp!`, 'success');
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
          <button
            onClick={async () => {
              await onBeforePrintOrExport?.();
              await bumpPrintVersion('PRINT');
              printWithTitle(documentTitle);
            }}
            className="px-3.5 py-1 bg-blue-600 hover:bg-blue-700 text-white rounded-lg font-bold flex items-center gap-1.5"
          >
            <Printer className="w-3.5 h-3.5" /> Print ({paperSize})
          </button>
        </div>
      </div>
    </>
  );
};

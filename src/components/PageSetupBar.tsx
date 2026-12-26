import React, { useEffect, useState } from 'react';
import { FileDown, MessageCircle, Printer, X } from 'lucide-react';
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
}) => {
  const [paperSize, setPaperSize] = useState<PrintPaperSize>(defaultSize);
  const [savingPdf, setSavingPdf] = useState(false);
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
      <style>{`@media print { @page { size: ${paperSize}; margin: 5mm; } }`}</style>
      <div className="bg-white rounded-xl border border-slate-300 px-3 py-2 flex flex-wrap items-center justify-between gap-2 shadow-sm no-print">
        <div className="flex items-center gap-2.5">
          {onClose && (
            <button onClick={onClose} className="px-3 py-1 border border-slate-300 rounded-lg text-xs font-semibold flex items-center gap-1 hover:bg-slate-50">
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
        <div className="flex flex-wrap items-center gap-2 text-xs">
          <span className="font-semibold text-slate-600">Paper Size:</span>
          <select
            value={paperSize}
            onChange={(e) => handleChange(e.target.value as PrintPaperSize)}
            className="px-2.5 py-1 border border-slate-300 rounded-lg bg-white font-semibold"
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
            className="px-3.5 py-1 bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 text-white rounded-lg font-bold flex items-center gap-1.5"
          >
            <FileDown className="w-3.5 h-3.5" /> {savingPdf ? 'Saving...' : 'Save PDF'}
          </button>
          <button
            type="button"
            disabled={savingPdf}
            onClick={async () => {
              setSavingPdf(true);
              try {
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
            className="px-3.5 py-1 bg-green-600 hover:bg-green-700 disabled:opacity-50 text-white rounded-lg font-bold flex items-center gap-1.5"
            title="Save PDF & open WhatsApp to send"
          >
            <MessageCircle className="w-3.5 h-3.5" /> WhatsApp PDF
          </button>
          <button
            onClick={async () => {
              await bumpPrintVersion('PRINT');
              printWithTitle(documentTitle);
            }}
            className="px-4 py-1 bg-blue-600 hover:bg-blue-700 text-white rounded-lg font-bold flex items-center gap-1.5"
          >
            <Printer className="w-3.5 h-3.5" /> Print ({paperSize})
          </button>
        </div>
      </div>
    </>
  );
};

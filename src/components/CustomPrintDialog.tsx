import React, { useEffect, useState } from 'react';
import { Printer, RefreshCw, X } from 'lucide-react';
import {
  getPhysicalPageDimensionsMm,
  getPrinterPreferences,
  parsePrintPaperSize,
  savePrinterPreferences,
  toPrintPaperSize,
  type PrintPaperSize,
} from '../utils/printerPreferences';

interface PrinterInfo {
  name: string;
  displayName: string;
  description: string;
  status: number;
  isDefault: boolean;
}

export interface CustomPrintConfirmPayload {
  deviceName: string;
  paperSize: PrintPaperSize;
  pageSize: 'A4' | 'Legal';
  landscape: boolean;
  scaleFactor: number;
  printBackground: boolean;
  forceNativeDialog?: boolean;
}

interface CustomPrintDialogProps {
  open: boolean;
  paperSize: PrintPaperSize;
  documentTitle?: string;
  busy?: boolean;
  onPaperSizeChange: (next: PrintPaperSize) => void;
  onConfirm: (payload: CustomPrintConfirmPayload) => void;
  onClose: () => void;
}

export const CustomPrintDialog: React.FC<CustomPrintDialogProps> = ({
  open,
  paperSize,
  documentTitle,
  busy = false,
  onPaperSizeChange,
  onConfirm,
  onClose,
}) => {
  const [printers, setPrinters] = useState<PrinterInfo[]>([]);
  const [loadingPrinters, setLoadingPrinters] = useState(false);
  const [selectedPrinter, setSelectedPrinter] = useState<string>('');
  const [localPaper, setLocalPaper] = useState<'A4' | 'Legal'>('A4');
  const [localOrient, setLocalOrient] = useState<'portrait' | 'landscape'>('landscape');
  const [scaleFactor, setScaleFactor] = useState<number>(100);
  const [printBackground, setPrintBackground] = useState<boolean>(true);

  const loadPrinters = async () => {
    setLoadingPrinters(true);
    try {
      const list = window.api?.getPrinters ? await window.api.getPrinters() : [];
      setPrinters(Array.isArray(list) ? list : []);
      const prefs = getPrinterPreferences();
      if (prefs.defaultPrinter && list.some((p) => p.name === prefs.defaultPrinter)) {
        setSelectedPrinter(prefs.defaultPrinter);
      } else {
        const def = list.find((p) => p.isDefault) || list[0];
        setSelectedPrinter(def?.name || '');
      }
    } catch {
      setPrinters([]);
    } finally {
      setLoadingPrinters(false);
    }
  };

  useEffect(() => {
    if (!open) return;
    const parsed = parsePrintPaperSize(paperSize);
    setLocalPaper(parsed.paper);
    setLocalOrient(parsed.orientation);
    const prefs = getPrinterPreferences();
    setScaleFactor(prefs.scalingPercent);
    setPrintBackground(prefs.printBackground);
    loadPrinters();
  }, [open, paperSize]);

  if (!open) return null;

  const combinedSize = toPrintPaperSize(localPaper, localOrient);
  const dims = getPhysicalPageDimensionsMm(combinedSize, 0.3);
  const isMsPdf = /microsoft\s+print\s+to\s+pdf/i.test(selectedPrinter);

  const handlePaperOrOrientChange = (p: 'A4' | 'Legal', o: 'portrait' | 'landscape') => {
    setLocalPaper(p);
    setLocalOrient(o);
    onPaperSizeChange(toPrintPaperSize(p, o));
  };

  const triggerPrint = (forceNativeDialog = false) => {
    const prefs = getPrinterPreferences();
    if (prefs.rememberLastPrinter && selectedPrinter) {
      savePrinterPreferences({ defaultPrinter: selectedPrinter });
    }
    onConfirm({
      deviceName: selectedPrinter,
      paperSize: combinedSize,
      pageSize: dims.pageSize,
      landscape: dims.landscape,
      scaleFactor,
      printBackground,
      forceNativeDialog,
    });
  };

  return (
    <div className="no-print fixed inset-0 z-[9500] bg-slate-900/55 flex items-center justify-center p-4">
      <div className="bg-white rounded-2xl border border-slate-300 shadow-2xl w-full max-w-lg overflow-hidden">
        <div className="px-5 py-3 bg-slate-900 text-white flex items-center justify-between">
          <div>
            <h3 className="text-sm font-bold flex items-center gap-2">
              <Printer className="w-4 h-4 text-sky-400" /> Print Document
            </h3>
            {documentTitle && <p className="text-[11px] text-slate-300 truncate max-w-md">{documentTitle}</p>}
          </div>
          <button type="button" onClick={onClose} className="p-1 hover:bg-slate-700 rounded-lg"><X className="w-4 h-4" /></button>
        </div>

        <div className="p-5 space-y-4 text-xs">
          <div>
            <label className="block font-bold text-slate-700 mb-1">Destination Printer</label>
            <div className="flex items-center gap-1.5">
              <select
                value={selectedPrinter}
                onChange={(e) => setSelectedPrinter(e.target.value)}
                className="flex-1 border border-slate-300 rounded-lg px-2.5 py-2 bg-white font-semibold"
              >
                {printers.length === 0 && <option value="">System Default Printer</option>}
                {printers.map((p) => (
                  <option key={p.name} value={p.name}>
                    {p.displayName}{p.isDefault ? ' (Default)' : ''}
                  </option>
                ))}
              </select>
              <button
                type="button"
                onClick={loadPrinters}
                disabled={loadingPrinters}
                className="p-2 border border-slate-300 rounded-lg hover:bg-slate-100"
                title="Refresh Printers"
              >
                <RefreshCw className={`w-4 h-4 ${loadingPrinters ? 'animate-spin' : ''}`} />
              </button>
            </div>
            {isMsPdf && (
              <p className="mt-1 text-[11px] text-emerald-700 font-semibold">
                Microsoft Print to PDF selected — uses exact PDF dimensions ({dims.widthMm} × {dims.heightMm} mm, {localOrient}) so Windows cannot override to Portrait/Letter.
              </p>
            )}
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block font-bold text-slate-700 mb-1">Paper Size</label>
              <select
                value={localPaper}
                onChange={(e) => handlePaperOrOrientChange(e.target.value === 'Legal' ? 'Legal' : 'A4', localOrient)}
                className="w-full border border-slate-300 rounded-lg px-2.5 py-2 bg-white font-semibold"
              >
                <option value="A4">A4 (210 × 297 mm)</option>
                <option value="Legal">Legal (215.9 × 355.6 mm)</option>
              </select>
            </div>
            <div>
              <label className="block font-bold text-slate-700 mb-1">Orientation</label>
              <select
                value={localOrient}
                onChange={(e) => handlePaperOrOrientChange(localPaper, e.target.value === 'portrait' ? 'portrait' : 'landscape')}
                className="w-full border border-slate-300 rounded-lg px-2.5 py-2 bg-white font-semibold"
              >
                <option value="landscape">Landscape</option>
                <option value="portrait">Portrait</option>
              </select>
            </div>
          </div>

          <div className="bg-slate-50 border border-slate-200 rounded-xl p-3 grid grid-cols-3 gap-2 text-[11px]">
            <div>
              <div className="text-slate-500">Physical Size</div>
              <div className="font-bold font-mono">{dims.widthMm} × {dims.heightMm} mm</div>
            </div>
            <div>
              <div className="text-slate-500">Margins</div>
              <div className="font-bold font-mono">0.3 in (7.62 mm)</div>
            </div>
            <div>
              <div className="text-slate-500">Scaling</div>
              <div className="font-bold font-mono">{scaleFactor}%</div>
            </div>
          </div>

          <div className="flex items-center justify-between pt-2 border-t border-slate-200">
            <button
              type="button"
              disabled={busy}
              onClick={() => triggerPrint(true)}
              className="px-3 py-1.5 text-slate-600 hover:bg-slate-100 border border-slate-300 rounded-lg font-semibold"
              title="Open Windows native system print dialog"
            >
              System Dialog...
            </button>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={onClose}
                className="px-3.5 py-1.5 bg-white hover:bg-slate-100 border border-slate-300 rounded-lg font-bold"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={busy}
                onClick={() => triggerPrint(false)}
                className="px-4 py-1.5 bg-blue-600 hover:bg-blue-700 disabled:opacity-50 text-white rounded-lg font-bold flex items-center gap-1.5"
              >
                <Printer className="w-3.5 h-3.5" /> {busy ? 'Printing...' : `Print (${localPaper} ${localOrient === 'landscape' ? 'Landscape' : 'Portrait'})`}
              </button>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};

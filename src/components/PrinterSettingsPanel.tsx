import React, { useCallback, useEffect, useState } from 'react';
import { Printer, RefreshCw, RotateCcw } from 'lucide-react';
import {
  getPhysicalPageDimensionsMm,
  getPrinterPreferences,
  resetPrinterPreferences,
  savePrinterPreferences,
  toPrintPaperSize,
  type PrinterPreferences,
} from '../utils/printerPreferences';
import { showToast } from '../utils/toast';

interface PrinterInfo {
  name: string;
  displayName: string;
  description: string;
  status: number;
  isDefault: boolean;
}

export const PrinterSettingsPanel: React.FC = () => {
  const [prefs, setPrefs] = useState<PrinterPreferences>(() => getPrinterPreferences());
  const [printers, setPrinters] = useState<PrinterInfo[]>([]);
  const [loadingPrinters, setLoadingPrinters] = useState(false);
  const [testingPrint, setTestingPrint] = useState(false);

  const refreshPrinters = useCallback(async () => {
    setLoadingPrinters(true);
    try {
      if (window.api?.getPrinters) {
        const list = await window.api.getPrinters();
        setPrinters(Array.isArray(list) ? list : []);
      } else {
        setPrinters([]);
      }
    } catch {
      setPrinters([]);
    } finally {
      setLoadingPrinters(false);
    }
  }, []);

  useEffect(() => {
    refreshPrinters();
  }, [refreshPrinters]);

  const updatePref = (patch: Partial<PrinterPreferences>) => {
    const next = savePrinterPreferences(patch);
    setPrefs(next);
  };

  const handleRestoreDefaults = () => {
    const next = resetPrinterPreferences();
    setPrefs(next);
    showToast('Printer settings restored to defaults (A4 Landscape, 0.3" margins, 100%).', 'success');
  };

  const handleTestPrint = async () => {
    if (testingPrint) return;
    setTestingPrint(true);
    try {
      const sizeStr = toPrintPaperSize(prefs.paperSize, prefs.orientation);
      const dims = getPhysicalPageDimensionsMm(sizeStr, prefs.marginsInches);
      if (window.api?.printPage) {
        const res = await window.api.printPage({
          paperSize: sizeStr,
          pageSize: dims.pageSize,
          landscape: dims.landscape,
          silent: false,
          deviceName: prefs.defaultPrinter || undefined,
          printBackground: prefs.printBackground,
          scaleFactor: prefs.scalingPercent,
          margins: { marginType: 'none' },
        });
        if (!res.ok && res.error && !/cancel/i.test(res.error)) {
          showToast(res.error, 'error');
        }
      } else {
        window.print();
      }
    } finally {
      setTestingPrint(false);
    }
  };

  const dims = getPhysicalPageDimensionsMm(toPrintPaperSize(prefs.paperSize, prefs.orientation), prefs.marginsInches);

  return (
    <div className="bg-white rounded-xl border border-slate-200 shadow-sm p-5 space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 pb-3">
        <div>
          <h3 className="text-sm font-bold text-slate-800 flex items-center gap-2">
            <Printer className="w-4 h-4 text-blue-600" /> Printer Settings (Local Computer Only)
          </h3>
          <p className="text-xs text-slate-500 mt-0.5">
            Saved locally for this PC and printer. Google Drive sync will never overwrite another computer&apos;s printer setup.
          </p>
        </div>
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={handleTestPrint}
            disabled={testingPrint}
            className="px-3 py-1.5 bg-blue-600 hover:bg-blue-700 disabled:opacity-50 text-white rounded-lg text-xs font-bold flex items-center gap-1.5"
          >
            <Printer className="w-3.5 h-3.5" /> {testingPrint ? 'Opening...' : 'Test Print'}
          </button>
          <button
            type="button"
            onClick={handleRestoreDefaults}
            className="px-3 py-1.5 bg-slate-100 hover:bg-slate-200 text-slate-700 border border-slate-300 rounded-lg text-xs font-bold flex items-center gap-1.5"
          >
            <RotateCcw className="w-3.5 h-3.5" /> Restore Defaults
          </button>
        </div>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4 text-xs">
        <div>
          <label className="block font-bold text-slate-700 mb-1">Default Printer</label>
          <div className="flex items-center gap-1.5">
            <select
              value={prefs.defaultPrinter}
              onChange={(e) => updatePref({ defaultPrinter: e.target.value })}
              className="flex-1 border border-slate-300 rounded-lg px-2.5 py-1.5 bg-white font-semibold"
            >
              <option value="">-- Prompt / System Default --</option>
              {printers.map((p) => (
                <option key={p.name} value={p.name}>
                  {p.displayName}{p.isDefault ? ' (Windows Default)' : ''}
                </option>
              ))}
              {prefs.defaultPrinter && !printers.some((p) => p.name === prefs.defaultPrinter) && (
                <option value={prefs.defaultPrinter}>{prefs.defaultPrinter} (Currently Unavailable)</option>
              )}
            </select>
            <button
              type="button"
              onClick={refreshPrinters}
              disabled={loadingPrinters}
              className="p-1.5 border border-slate-300 rounded-lg hover:bg-slate-100"
              title="Refresh available printers"
            >
              <RefreshCw className={`w-4 h-4 text-slate-600 ${loadingPrinters ? 'animate-spin' : ''}`} />
            </button>
          </div>
        </div>

        <div>
          <label className="block font-bold text-slate-700 mb-1">Default Paper Size</label>
          <select
            value={prefs.paperSize}
            onChange={(e) => updatePref({ paperSize: e.target.value === 'Legal' ? 'Legal' : 'A4' })}
            className="w-full border border-slate-300 rounded-lg px-2.5 py-1.5 bg-white font-semibold"
          >
            <option value="A4">A4 (210 × 297 mm)</option>
            <option value="Legal">Legal (8.5 × 14 in / 215.9 × 355.6 mm)</option>
          </select>
        </div>

        <div>
          <label className="block font-bold text-slate-700 mb-1">Default Orientation</label>
          <select
            value={prefs.orientation}
            onChange={(e) => updatePref({ orientation: e.target.value === 'portrait' ? 'portrait' : 'landscape' })}
            className="w-full border border-slate-300 rounded-lg px-2.5 py-1.5 bg-white font-semibold"
          >
            <option value="landscape">Landscape</option>
            <option value="portrait">Portrait</option>
          </select>
        </div>

        <div>
          <label className="block font-bold text-slate-700 mb-1">Document Margins (inches)</label>
          <input
            type="number"
            step="0.05"
            min="0"
            max="1.5"
            value={prefs.marginsInches}
            onChange={(e) => updatePref({ marginsInches: Number(e.target.value) })}
            className="w-full border border-slate-300 rounded-lg px-2.5 py-1.5 bg-white font-mono"
          />
          <p className="text-[11px] text-slate-500 mt-0.5">
            {dims.marginMm} mm all sides &bull; Usable: {dims.printableWidthMm} × {dims.printableHeightMm} mm
          </p>
        </div>

        <div>
          <label className="block font-bold text-slate-700 mb-1">Print Scaling (%)</label>
          <input
            type="number"
            min="50"
            max="150"
            value={prefs.scalingPercent}
            onChange={(e) => updatePref({ scalingPercent: Number(e.target.value) })}
            className="w-full border border-slate-300 rounded-lg px-2.5 py-1.5 bg-white font-mono"
          />
        </div>

        <div className="flex flex-col justify-center gap-1.5 pt-2">
          <label className="inline-flex items-center gap-2 font-semibold text-slate-700 cursor-pointer">
            <input
              type="checkbox"
              checked={prefs.printBackground}
              onChange={(e) => updatePref({ printBackground: e.target.checked })}
            />
            Print Background Graphics
          </label>
          <label className="inline-flex items-center gap-2 font-semibold text-slate-700 cursor-pointer">
            <input
              type="checkbox"
              checked={prefs.directPrintEnabled}
              onChange={(e) => updatePref({ directPrintEnabled: e.target.checked })}
            />
            Enable Quick Direct Print Button
          </label>
          <label className="inline-flex items-center gap-2 font-semibold text-slate-700 cursor-pointer">
            <input
              type="checkbox"
              checked={prefs.showPrintDialog}
              onChange={(e) => updatePref({ showPrintDialog: e.target.checked })}
            />
            Show Native Print Dialog on Print
          </label>
        </div>
      </div>

      <div className="flex flex-wrap gap-4 pt-2 border-t border-slate-200 text-xs">
        <label className="inline-flex items-center gap-1.5 font-semibold text-slate-700 cursor-pointer">
          <input
            type="checkbox"
            checked={prefs.rememberLastPrinter}
            onChange={(e) => updatePref({ rememberLastPrinter: e.target.checked })}
          />
          Remember Last Printer
        </label>
        <label className="inline-flex items-center gap-1.5 font-semibold text-slate-700 cursor-pointer">
          <input
            type="checkbox"
            checked={prefs.rememberLastPaperSize}
            onChange={(e) => updatePref({ rememberLastPaperSize: e.target.checked })}
          />
          Remember Last Paper Size
        </label>
        <label className="inline-flex items-center gap-1.5 font-semibold text-slate-700 cursor-pointer">
          <input
            type="checkbox"
            checked={prefs.rememberLastOrientation}
            onChange={(e) => updatePref({ rememberLastOrientation: e.target.checked })}
          />
          Remember Last Orientation
        </label>
      </div>
    </div>
  );
};

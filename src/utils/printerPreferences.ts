export type PrintPaperSize = 'A4 portrait' | 'A4 landscape' | 'legal portrait' | 'legal landscape';

export interface PrinterPreferences {
  defaultPrinter: string;
  paperSize: 'A4' | 'Legal';
  orientation: 'portrait' | 'landscape';
  marginsInches: number;
  scalingPercent: number;
  printBackground: boolean;
  directPrintEnabled: boolean;
  showPrintDialog: boolean;
  rememberLastPrinter: boolean;
  rememberLastPaperSize: boolean;
  rememberLastOrientation: boolean;
}

export interface PaperDimensionsMm {
  widthMm: number;
  heightMm: number;
  marginMm: number;
  printableWidthMm: number;
  printableHeightMm: number;
  cssPageSize: string;
  pageSize: 'A4' | 'Legal';
  landscape: boolean;
}

const STORAGE_KEY = 'smp_printer_preferences_v1';

export const DEFAULT_PRINTER_PREFERENCES: PrinterPreferences = {
  defaultPrinter: '',
  paperSize: 'A4',
  orientation: 'landscape',
  marginsInches: 0.3,
  scalingPercent: 100,
  printBackground: true,
  directPrintEnabled: false,
  showPrintDialog: true,
  rememberLastPrinter: true,
  rememberLastPaperSize: true,
  rememberLastOrientation: true,
};

export function getPrinterPreferences(): PrinterPreferences {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return { ...DEFAULT_PRINTER_PREFERENCES };
    const parsed = JSON.parse(raw);
    return {
      ...DEFAULT_PRINTER_PREFERENCES,
      ...parsed,
      paperSize: parsed?.paperSize === 'Legal' ? 'Legal' : 'A4',
      orientation: parsed?.orientation === 'portrait' ? 'portrait' : 'landscape',
      marginsInches: Number.isFinite(Number(parsed?.marginsInches)) ? Math.max(0, Math.min(1.5, Number(parsed.marginsInches))) : 0.3,
      scalingPercent: Number.isFinite(Number(parsed?.scalingPercent)) ? Math.max(50, Math.min(150, Number(parsed.scalingPercent))) : 100,
      printBackground: parsed?.printBackground !== false,
      directPrintEnabled: Boolean(parsed?.directPrintEnabled),
      showPrintDialog: parsed?.showPrintDialog !== false,
      rememberLastPrinter: parsed?.rememberLastPrinter !== false,
      rememberLastPaperSize: parsed?.rememberLastPaperSize !== false,
      rememberLastOrientation: parsed?.rememberLastOrientation !== false,
    };
  } catch {
    return { ...DEFAULT_PRINTER_PREFERENCES };
  }
}

export function savePrinterPreferences(patch: Partial<PrinterPreferences>): PrinterPreferences {
  const next = { ...getPrinterPreferences(), ...patch };
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(next));
  } catch {}
  return next;
}

export function resetPrinterPreferences(): PrinterPreferences {
  const next = { ...DEFAULT_PRINTER_PREFERENCES };
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(next));
  } catch {}
  return next;
}

export function toPrintPaperSize(paper: 'A4' | 'Legal', orientation: 'portrait' | 'landscape'): PrintPaperSize {
  if (paper === 'Legal') return orientation === 'landscape' ? 'legal landscape' : 'legal portrait';
  return orientation === 'landscape' ? 'A4 landscape' : 'A4 portrait';
}

export function parsePrintPaperSize(size: PrintPaperSize | string): { paper: 'A4' | 'Legal'; orientation: 'portrait' | 'landscape' } {
  const lower = String(size || '').toLowerCase();
  return {
    paper: lower.includes('legal') ? 'Legal' : 'A4',
    orientation: lower.includes('landscape') ? 'landscape' : 'portrait',
  };
}

export function getPhysicalPageDimensionsMm(size: PrintPaperSize | string, marginInches = 0.3): PaperDimensionsMm {
  const { paper, orientation } = parsePrintPaperSize(size);
  const landscape = orientation === 'landscape';
  const marginMm = Math.round(marginInches * 25.4 * 100) / 100; // 0.3 in = 7.62 mm

  let widthMm: number;
  let heightMm: number;
  if (paper === 'Legal') {
    widthMm = landscape ? 355.6 : 215.9;
    heightMm = landscape ? 215.9 : 355.6;
  } else {
    widthMm = landscape ? 297 : 210;
    heightMm = landscape ? 210 : 297;
  }

  return {
    widthMm,
    heightMm,
    marginMm,
    printableWidthMm: Math.round((widthMm - marginMm * 2) * 100) / 100,
    printableHeightMm: Math.round((heightMm - marginMm * 2) * 100) / 100,
    cssPageSize: `${paper === 'Legal' ? 'legal' : 'A4'} ${orientation}`,
    pageSize: paper,
    landscape,
  };
}

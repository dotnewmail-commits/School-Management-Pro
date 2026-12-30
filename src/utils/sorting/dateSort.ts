const MONTHS_SHORT: Record<string, number> = {
  jan: 0, january: 0,
  feb: 1, february: 1,
  mar: 2, march: 2,
  apr: 3, april: 3,
  may: 4,
  jun: 5, june: 5,
  jul: 6, july: 6,
  aug: 7, august: 7,
  sep: 8, sept: 8, september: 8,
  oct: 9, october: 9,
  nov: 10, november: 10,
  dec: 11, december: 11,
};

/**
 * Parse DD/MM/YYYY, DD-MM-YYYY, YYYY-MM-DD, DD-MMM-YYYY, or ISO timestamps
 * into epoch milliseconds. Returns null if empty/invalid.
 */
export function parseDateToMs(val: unknown): number | null {
  if (val === null || val === undefined || val === '') return null;
  if (val instanceof Date) {
    const t = val.getTime();
    return Number.isFinite(t) ? t : null;
  }
  const s = String(val).trim();
  if (!s) return null;

  // YYYY-MM-DD (optionally with time)
  const iso = s.match(/^(\d{4})-(\d{1,2})-(\d{1,2})(?:[T\s](.+))?$/);
  if (iso) {
    if (iso[4]) {
      const t = Date.parse(s);
      if (Number.isFinite(t)) return t;
    }
    return Date.UTC(Number(iso[1]), Number(iso[2]) - 1, Number(iso[3]));
  }

  // DD/MM/YYYY or DD-MM-YYYY
  const dmy = s.match(/^(\d{1,2})[/-](\d{1,2})[/-](\d{4})(?:\s+(.+))?$/);
  if (dmy) {
    const d = Number(dmy[1]);
    const m = Number(dmy[2]) - 1;
    const y = Number(dmy[3]);
    return Date.UTC(y, m, d);
  }

  // DD-MMM-YYYY or DD MMM YYYY (e.g. 24-Dec-2026)
  const dMonY = s.match(/^(\d{1,2})[-\s]([A-Za-z]+)[-\s](\d{2,4})$/);
  if (dMonY) {
    const mon = MONTHS_SHORT[dMonY[2].toLowerCase()];
    if (mon !== undefined) {
      let y = Number(dMonY[3]);
      if (y < 100) y += 2000;
      return Date.UTC(y, mon, Number(dMonY[1]));
    }
  }

  const parsed = Date.parse(s);
  return Number.isFinite(parsed) ? parsed : null;
}

export function compareDates(a: unknown, b: unknown, direction: 'asc' | 'desc' = 'asc'): number {
  const ta = parseDateToMs(a);
  const tb = parseDateToMs(b);
  if (ta === null && tb === null) return 0;
  if (ta === null) return 1;
  if (tb === null) return -1;
  return direction === 'asc' ? ta - tb : tb - ta;
}

/**
 * Genuine numeric comparison. Missing / non-numeric values are placed at the end
 * regardless of ascending or descending direction.
 */
export function parseNumericValue(val: unknown): number | null {
  if (val === null || val === undefined || val === '') return null;
  if (typeof val === 'number') return Number.isFinite(val) ? val : null;
  const cleaned = String(val).replace(/,/g, '').trim();
  if (!cleaned) return null;
  const n = Number(cleaned);
  return Number.isFinite(n) ? n : null;
}

export function compareNumeric(a: unknown, b: unknown, direction: 'asc' | 'desc' = 'asc'): number {
  const na = parseNumericValue(a);
  const nb = parseNumericValue(b);
  if (na === null && nb === null) return 0;
  if (na === null) return 1;
  if (nb === null) return -1;
  return direction === 'asc' ? na - nb : nb - na;
}

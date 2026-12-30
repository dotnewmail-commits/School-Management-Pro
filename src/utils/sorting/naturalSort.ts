const naturalCollator = new Intl.Collator(undefined, {
  numeric: true,
  sensitivity: 'base',
});

/**
 * Natural alphanumeric comparison (e.g. ADM-1, ADM-2, ADM-10, ADM-11)
 * with missing values consistently placed at the end.
 */
export function compareNatural(a: unknown, b: unknown, direction: 'asc' | 'desc' = 'asc'): number {
  const sa = String(a ?? '').trim();
  const sb = String(b ?? '').trim();
  if (!sa && !sb) return 0;
  if (!sa) return 1;
  if (!sb) return -1;
  const cmp = naturalCollator.compare(sa, sb);
  return direction === 'asc' ? cmp : -cmp;
}

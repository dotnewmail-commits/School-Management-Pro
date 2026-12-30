import { ACADEMIC_MONTHS, getAcademicClassRank, getAcademicMonthRank as getAcademicMonthIndex } from '../academicSort';
import { compareNatural } from './naturalSort';
import { getSortingPreferences } from './sortingPreferences';

export { ACADEMIC_MONTHS, getAcademicClassRank, getAcademicMonthIndex };

let cachedOrderRef: string[] | null = null;
let cachedRankMap: Map<string, number> = new Map();

function getCustomClassRankMap(customOrder?: string[]): Map<string, number> {
  const list = customOrder ?? getSortingPreferences().customClassOrder;
  if (list === cachedOrderRef && cachedRankMap.size > 0) return cachedRankMap;
  const map = new Map<string, number>();
  list.forEach((name, idx) => {
    const key = String(name || '').trim().toLowerCase();
    if (key && !map.has(key)) map.set(key, idx);
  });
  cachedOrderRef = list;
  cachedRankMap = map;
  return map;
}

export function compareAcademicClasses(
  a: string | undefined | null,
  b: string | undefined | null,
  direction: 'asc' | 'desc' = 'asc',
  customOrder?: string[]
): number {
  const sa = String(a ?? '').trim();
  const sb = String(b ?? '').trim();
  if (!sa && !sb) return 0;
  if (!sa) return 1;
  if (!sb) return -1;

  const map = getCustomClassRankMap(customOrder);
  let cmp = 0;
  if (map.size > 0) {
    const ia = map.get(sa.toLowerCase());
    const ib = map.get(sb.toLowerCase());
    if (ia !== undefined && ib !== undefined) {
      cmp = ia - ib;
    } else if (ia !== undefined) {
      cmp = -1;
    } else if (ib !== undefined) {
      cmp = 1;
    } else {
      const ra = getAcademicClassRank(sa);
      const rb = getAcademicClassRank(sb);
      cmp = ra !== rb ? ra - rb : compareNatural(sa, sb, 'asc');
    }
  } else {
    const ra = getAcademicClassRank(sa);
    const rb = getAcademicClassRank(sb);
    cmp = ra !== rb ? ra - rb : compareNatural(sa, sb, 'asc');
  }
  return direction === 'asc' ? cmp : -cmp;
}

export function compareSections(
  a: string | undefined | null,
  b: string | undefined | null,
  direction: 'asc' | 'desc' = 'asc',
  customSectionOrder?: string[]
): number {
  const sa = String(a ?? '').trim();
  const sb = String(b ?? '').trim();
  if (!sa && !sb) return 0;
  if (!sa) return 1;
  if (!sb) return -1;

  const order = customSectionOrder ?? getSortingPreferences().customSectionOrder;
  const ia = order.findIndex((s) => s.toLowerCase() === sa.toLowerCase());
  const ib = order.findIndex((s) => s.toLowerCase() === sb.toLowerCase());

  let cmp = 0;
  if (ia >= 0 && ib >= 0) cmp = ia - ib;
  else if (ia >= 0) cmp = -1;
  else if (ib >= 0) cmp = 1;
  else cmp = compareNatural(sa, sb, 'asc');

  return direction === 'asc' ? cmp : -cmp;
}

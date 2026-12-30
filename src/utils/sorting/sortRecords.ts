import { compareAcademicClasses, compareSections, getAcademicMonthIndex } from './academicOrder';
import { compareDates } from './dateSort';
import { compareNatural } from './naturalSort';
import { compareNumeric } from './numericSort';
import { type SortSpecItem } from './sortingPreferences';

export type SortFieldType = 'academic_class' | 'section' | 'numeric' | 'natural' | 'date' | 'text' | 'month';

export interface SortColumnDef<T> {
  key: string;
  type: SortFieldType;
  accessor: (row: T) => unknown;
}

export function compareByType(
  a: unknown,
  b: unknown,
  type: SortFieldType,
  direction: 'asc' | 'desc' = 'asc'
): number {
  switch (type) {
    case 'academic_class':
      return compareAcademicClasses(a as string, b as string, direction);
    case 'section':
      return compareSections(a as string, b as string, direction);
    case 'numeric':
      return compareNumeric(a, b, direction);
    case 'date':
      return compareDates(a, b, direction);
    case 'month': {
      const ma = getAcademicMonthIndex(String(a ?? ''));
      const mb = getAcademicMonthIndex(String(b ?? ''));
      const cmp = ma - mb;
      return direction === 'asc' ? cmp : -cmp;
    }
    case 'natural':
    case 'text':
    default:
      return compareNatural(a, b, direction);
  }
}

/**
 * Default student sorting hierarchy:
 * 1. Academic Class (junior -> senior)
 * 2. Section (A, B, C...)
 * 3. Roll Number (numeric, missing at end)
 * 4. Admission Number (natural numeric)
 * 5. Student Name
 * 6. Stable internal record ID
 */
export function compareStudentsDefault<
  T extends {
    class_name?: string | null;
    section?: string | null;
    roll_no?: string | number | null;
    admission_no?: string | number | null;
    name?: string | null;
    student_name?: string | null;
    id?: string | number | null;
    bill_id?: string | number | null;
  }
>(a: T, b: T, direction: 'asc' | 'desc' = 'asc'): number {
  const dir = direction;
  let cmp = compareAcademicClasses(a.class_name, b.class_name, dir);
  if (cmp !== 0) return cmp;

  cmp = compareSections(a.section, b.section, dir);
  if (cmp !== 0) return cmp;

  cmp = compareNumeric(a.roll_no, b.roll_no, 'asc');
  if (cmp !== 0) return cmp;

  cmp = compareNatural(a.admission_no, b.admission_no, 'asc');
  if (cmp !== 0) return cmp;

  cmp = compareNatural(a.name ?? a.student_name, b.name ?? b.student_name, 'asc');
  if (cmp !== 0) return cmp;

  return compareNumeric(a.id ?? a.bill_id, b.id ?? b.bill_id, 'asc');
}

/**
 * Stable non-mutating multi-column sorter.
 */
export function sortRecords<T>(
  records: readonly T[],
  specs: readonly SortSpecItem[],
  columns: Record<string, SortColumnDef<T>>,
  defaultComparator?: (a: T, b: T) => number
): T[] {
  if (!records || records.length <= 1) return records ? [...records] : [];

  const indexed = records.map((item, idx) => ({ item, idx }));
  indexed.sort((ea, eb) => {
    for (const spec of specs) {
      if (spec.key === 'academic_default' && defaultComparator) {
        const cmp = defaultComparator(ea.item, eb.item);
        if (cmp !== 0) return spec.direction === 'asc' ? cmp : -cmp;
        continue;
      }
      const col = columns[spec.key];
      if (!col) continue;
      const cmp = compareByType(col.accessor(ea.item), col.accessor(eb.item), col.type, spec.direction);
      if (cmp !== 0) return cmp;
    }
    if (defaultComparator) {
      const cmp = defaultComparator(ea.item, eb.item);
      if (cmp !== 0) return cmp;
    }
    return ea.idx - eb.idx;
  });

  return indexed.map((e) => e.item);
}

/**
 * Helper to cycle a column click:
 * - Normal click: None -> Asc -> Desc -> Reset (removed)
 * - Shift+Click: adds/cycles column in multi-column sort stack
 */
export function nextSortSpecs(
  current: readonly SortSpecItem[],
  key: string,
  shiftKey: boolean
): SortSpecItem[] {
  const existingIdx = current.findIndex((s) => s.key === key);
  if (!shiftKey) {
    if (existingIdx === -1) return [{ key, direction: 'asc' }];
    const currDir = current[existingIdx].direction;
    if (currDir === 'asc') return [{ key, direction: 'desc' }];
    return []; // 3rd click resets to default sorting
  }

  const next = [...current];
  if (existingIdx === -1) {
    next.push({ key, direction: 'asc' });
  } else if (next[existingIdx].direction === 'asc') {
    next[existingIdx] = { key, direction: 'desc' };
  } else {
    next.splice(existingIdx, 1);
  }
  return next;
}

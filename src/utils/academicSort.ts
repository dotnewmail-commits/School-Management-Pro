export const ACADEMIC_MONTHS = [
  'March', 'April', 'May', 'June', 'July', 'August',
  'September', 'October', 'November', 'December', 'January', 'February',
];

const WORD_GRADE_RANKS: Record<string, number> = {
  // Early years (lowest -> highest)
  pg: 0,
  'p.g': 0,
  playgroup: 0,
  'play group': 0,
  'play-group': 0,
  toddlers: 0,
  toddler: 0,
  'pre-nursery': 1,
  'pre nursery': 1,
  prenursery: 1,
  montessori: 1,
  mont: 1,
  kindergarten: 2,
  kg: 2,
  'k.g': 2,
  'kg-1': 2,
  'kg 1': 2,
  kg1: 2,
  lkg: 2,
  'lower kg': 2,
  nursery: 3,
  nurs: 3,
  'nursery-a': 3,
  prep: 4,
  preparatory: 4,
  'prep-1': 4,
  'prep 1': 4,
  'prep-i': 4,
  'prep-2': 5,
  'prep 2': 5,
  'prep-ii': 5,
  'kg-2': 5,
  'kg 2': 5,
  kg2: 5,
  ukg: 5,
  'upper kg': 5,
  // Primary -> Secondary (10 + grade)
  one: 11,
  first: 11,
  '1st': 11,
  i: 11,
  two: 12,
  second: 12,
  '2nd': 12,
  ii: 12,
  three: 13,
  third: 13,
  '3rd': 13,
  iii: 13,
  four: 14,
  fourth: 14,
  '4th': 14,
  iv: 14,
  five: 15,
  fifth: 15,
  '5th': 15,
  v: 15,
  six: 16,
  sixth: 16,
  '6th': 16,
  vi: 16,
  seven: 17,
  seventh: 17,
  '7th': 17,
  vii: 17,
  eight: 18,
  eighth: 18,
  '8th': 18,
  viii: 18,
  nine: 19,
  ninth: 19,
  '9th': 19,
  ix: 19,
  'pre-9th': 18.5,
  'pre 9th': 18.5,
  'pre-ninth': 18.5,
  ten: 20,
  tenth: 20,
  '10th': 20,
  x: 20,
  matric: 20,
  eleven: 21,
  eleventh: 21,
  '11th': 21,
  xi: 21,
  '1st year': 21,
  'first year': 21,
  'o-level': 21,
  olevel: 21,
  twelve: 22,
  twelfth: 22,
  '12th': 22,
  xii: 22,
  '2nd year': 22,
  'second year': 22,
  'a-level': 22,
  alevel: 22,
};

/**
 * Returns deterministic academic rank from lowest to highest:
 * Playgroup (0) -> Montessori (1) -> Kindergarten/KG (2) -> Nursery (3) -> Prep (4-5)
 * -> Class 1..12 (11..22) -> Unknown classes (900 + alphabetical fallback).
 */
export function getAcademicClassRank(className: string | undefined | null): number {
  const raw = String(className || '').trim();
  if (!raw) return 999;
  const lower = raw.toLowerCase().replace(/\s+/g, ' ');
  if (lower in WORD_GRADE_RANKS) return WORD_GRADE_RANKS[lower];

  // Strip common prefixes ("class ", "grade ", "std ", "level ") and stream/gender suffixes ("-boys", "-girls", "(sci)", etc.)
  const cleaned = lower
    .replace(/^(class|grade|std|standard|level)\s*[-:.]?\s*/i, '')
    .replace(/\s*\([^)]*\)\s*/g, ' ')
    .trim();
  if (cleaned in WORD_GRADE_RANKS) return WORD_GRADE_RANKS[cleaned];

  // Extract leading base token before hyphen/space (e.g., "6th-girls", "9th boys", "prep green", "nursery blue")
  const baseToken = cleaned.split(/[\s\-_/]+/)[0] || '';
  if (baseToken in WORD_GRADE_RANKS) return WORD_GRADE_RANKS[baseToken];

  // Numeric grade match: "1", "10", "6th", "9th-girls", "class-4"
  const numMatch = cleaned.match(/^(\d{1,2})(?:st|nd|rd|th)?(?:\b|[\s\-_/]|$)/);
  if (numMatch) {
    const n = Number(numMatch[1]);
    if (n >= 1 && n <= 12) return 10 + n;
    return 100 + n;
  }

  // Fallback check if any word rank appears as a distinct word
  for (const [k, rank] of Object.entries(WORD_GRADE_RANKS)) {
    if (k.length >= 3 && new RegExp(`(^|[\\s\\-_/])${k.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}($|[\\s\\-_/])`).test(cleaned)) {
      return rank;
    }
  }

  return 900;
}

export function compareAcademicClassNames(a: string | undefined | null, b: string | undefined | null): number {
  const ra = getAcademicClassRank(a);
  const rb = getAcademicClassRank(b);
  if (ra !== rb) return ra - rb;
  return String(a || '').trim().localeCompare(String(b || '').trim(), undefined, { numeric: true, sensitivity: 'base' });
}

export function compareSectionNames(a: string | undefined | null, b: string | undefined | null): number {
  return String(a || '').trim().localeCompare(String(b || '').trim(), undefined, { numeric: true, sensitivity: 'base' });
}

export function getAcademicMonthRank(monthName: string | undefined | null): number {
  const m = String(monthName || '').trim();
  const idx = ACADEMIC_MONTHS.indexOf(m);
  if (idx >= 0) return idx;
  // Support combined labels like "June + July + August" -> sort by first month
  const first = m.split(/[+,\-–]/)[0]?.trim() || '';
  const fIdx = ACADEMIC_MONTHS.indexOf(first);
  return fIdx >= 0 ? fIdx : 99;
}

export function naturalRollCompare(a: number | string | undefined | null, b: number | string | undefined | null): number {
  const na = Number(a);
  const nb = Number(b);
  if (Number.isFinite(na) && Number.isFinite(nb) && na !== nb) return na - nb;
  return String(a ?? '').localeCompare(String(b ?? ''), undefined, { numeric: true, sensitivity: 'base' });
}

export interface AcademicSortableRow {
  class_name?: string | null;
  section?: string | null;
  roll_no?: number | string | null;
  admission_no?: number | string | null;
  month_name?: string | null;
}

/**
 * Canonical deterministic voucher & student sort:
 * 1. Configured academic class rank (lowest -> highest)
 * 2. Section (A/B/C natural)
 * 3. Natural numeric Roll No. or Admission No.
 * 4. Chronological academic month (March -> February)
 */
export function compareAcademicRows(a: AcademicSortableRow, b: AcademicSortableRow): number {
  const clsCmp = compareAcademicClassNames(a.class_name, b.class_name);
  if (clsCmp !== 0) return clsCmp;
  const secCmp = compareSectionNames(a.section, b.section);
  if (secCmp !== 0) return secCmp;
  const idA = a.roll_no != null && String(a.roll_no).trim() !== '' ? a.roll_no : a.admission_no;
  const idB = b.roll_no != null && String(b.roll_no).trim() !== '' ? b.roll_no : b.admission_no;
  const idCmp = naturalRollCompare(idA, idB);
  if (idCmp !== 0) return idCmp;
  const admCmp = naturalRollCompare(a.admission_no, b.admission_no);
  if (admCmp !== 0) return admCmp;
  return getAcademicMonthRank(a.month_name) - getAcademicMonthRank(b.month_name);
}

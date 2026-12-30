export interface SortingPreferences {
  defaultStudentSort: 'academic_default' | 'roll_no' | 'admission_no' | 'name' | 'balance';
  defaultStaffSort: 'emp_id' | 'name' | 'department' | 'designation' | 'salary' | 'joining_date';
  defaultFinancialSort: 'date_desc' | 'date_asc' | 'academic_default' | 'amount_desc' | 'receipt_no';
  defaultPdfSort: 'academic_default' | 'roll_no' | 'admission_no' | 'name' | 'bill_no';
  rememberLastSorting: boolean;
  customClassOrder: string[];
  customSectionOrder: string[];
}

export interface SortSpecItem {
  key: string;
  direction: 'asc' | 'desc';
}

const PREFS_KEY = 'smp_sorting_preferences_v1';
const MODULE_SORT_KEY = 'smp_module_sort_state_v1';

export const DEFAULT_SECTION_ORDER = ['A', 'B', 'C', 'D', 'E', 'F', 'G', 'H', 'Boys', 'Girls'];

export const DEFAULT_SORTING_PREFERENCES: SortingPreferences = {
  defaultStudentSort: 'academic_default',
  defaultStaffSort: 'emp_id',
  defaultFinancialSort: 'date_desc',
  defaultPdfSort: 'academic_default',
  rememberLastSorting: true,
  customClassOrder: [],
  customSectionOrder: [...DEFAULT_SECTION_ORDER],
};

export function getSortingPreferences(): SortingPreferences {
  try {
    const raw = localStorage.getItem(PREFS_KEY);
    if (!raw) return { ...DEFAULT_SORTING_PREFERENCES, customSectionOrder: [...DEFAULT_SECTION_ORDER] };
    const parsed = JSON.parse(raw);
    return {
      ...DEFAULT_SORTING_PREFERENCES,
      ...parsed,
      customClassOrder: Array.isArray(parsed?.customClassOrder) ? parsed.customClassOrder.map(String) : [],
      customSectionOrder: Array.isArray(parsed?.customSectionOrder) && parsed.customSectionOrder.length > 0
        ? parsed.customSectionOrder.map(String)
        : [...DEFAULT_SECTION_ORDER],
      rememberLastSorting: parsed?.rememberLastSorting !== false,
    };
  } catch {
    return { ...DEFAULT_SORTING_PREFERENCES, customSectionOrder: [...DEFAULT_SECTION_ORDER] };
  }
}

export function saveSortingPreferences(patch: Partial<SortingPreferences>): SortingPreferences {
  const next = { ...getSortingPreferences(), ...patch };
  try {
    localStorage.setItem(PREFS_KEY, JSON.stringify(next));
  } catch {}
  return next;
}

export function resetSortingPreferences(): SortingPreferences {
  const next: SortingPreferences = {
    ...DEFAULT_SORTING_PREFERENCES,
    customClassOrder: [],
    customSectionOrder: [...DEFAULT_SECTION_ORDER],
  };
  try {
    localStorage.setItem(PREFS_KEY, JSON.stringify(next));
    localStorage.removeItem(MODULE_SORT_KEY);
  } catch {}
  return next;
}

export function getModuleSortState(moduleId: string): SortSpecItem[] | null {
  const prefs = getSortingPreferences();
  if (!prefs.rememberLastSorting) return null;
  try {
    const raw = localStorage.getItem(MODULE_SORT_KEY);
    if (!raw) return null;
    const all = JSON.parse(raw);
    const list = all?.[moduleId];
    return Array.isArray(list) ? list : null;
  } catch {
    return null;
  }
}

export function saveModuleSortState(moduleId: string, specs: SortSpecItem[]): void {
  const prefs = getSortingPreferences();
  if (!prefs.rememberLastSorting) return;
  try {
    const raw = localStorage.getItem(MODULE_SORT_KEY);
    const all = raw ? JSON.parse(raw) : {};
    if (specs.length === 0) {
      delete all[moduleId];
    } else {
      all[moduleId] = specs;
    }
    localStorage.setItem(MODULE_SORT_KEY, JSON.stringify(all));
  } catch {}
}

export type AppThemeId = 'indigo' | 'emerald' | 'ocean' | 'dark';
export type AppFontSize = 'normal' | 'comfortable' | 'large';

export interface ThemeOption {
  id: AppThemeId;
  name: string;
  desc: string;
  previewBg: string;
  previewSidebar: string;
  previewAccent: string;
}

export const THEME_OPTIONS: ThemeOption[] = [
  {
    id: 'indigo',
    name: 'Midnight Indigo',
    desc: 'Modern crisp slate workspace with deep indigo navigation',
    previewBg: '#f1f5f9',
    previewSidebar: '#0f172a',
    previewAccent: '#4f46e5',
  },
  {
    id: 'emerald',
    name: 'Emerald Campus',
    desc: 'Fresh academic mint workspace with forest-teal sidebar',
    previewBg: '#f0f7f4',
    previewSidebar: '#062c24',
    previewAccent: '#059669',
  },
  {
    id: 'ocean',
    name: 'Royal Sapphire',
    desc: 'Clean sky-tinted workspace with classic navy sidebar',
    previewBg: '#eef4fb',
    previewSidebar: '#0c1e3a',
    previewAccent: '#2563eb',
  },
  {
    id: 'dark',
    name: 'Obsidian Dark',
    desc: 'Full high-contrast dark mode for comfortable night & long sessions',
    previewBg: '#0b1120',
    previewSidebar: '#050814',
    previewAccent: '#6366f1',
  },
];

export const FONT_OPTIONS: { id: AppFontSize; label: string; px: string }[] = [
  { id: 'normal', label: 'Standard', px: '14px' },
  { id: 'comfortable', label: 'Comfortable', px: '15px' },
  { id: 'large', label: 'Large', px: '16px' },
];

const THEME_KEY = 'smp_theme';
const FONT_KEY = 'smp_font_size';

export function getSavedTheme(): AppThemeId {
  try {
    const v = localStorage.getItem(THEME_KEY) as AppThemeId | null;
    if (v && THEME_OPTIONS.some((t) => t.id === v)) return v;
  } catch {}
  return 'indigo';
}

export function getSavedFontSize(): AppFontSize {
  try {
    const v = localStorage.getItem(FONT_KEY) as AppFontSize | null;
    if (v && FONT_OPTIONS.some((f) => f.id === v)) return v;
  } catch {}
  return 'normal';
}

export function applyThemeToDom(theme: AppThemeId, fontSize: AppFontSize): void {
  if (typeof document === 'undefined') return;
  const root = document.documentElement;
  root.setAttribute('data-theme', theme);
  root.setAttribute('data-font', fontSize);
  try {
    localStorage.setItem(THEME_KEY, theme);
    localStorage.setItem(FONT_KEY, fontSize);
  } catch {}
}

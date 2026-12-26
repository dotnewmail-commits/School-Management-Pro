import { useEffect } from 'react';

export interface ShortcutDef {
  keys: string;
  action: string;
  scope: string;
}

export const SHORTCUT_LIST: ShortcutDef[] = [
  { keys: 'Esc', action: 'Close Edit Mode / Open Modal / Print Preview first; press Esc again to close the current screen or window', scope: 'Every Screen' },
  { keys: 'Ctrl + P', action: 'Print current PDF / Preview (assembles all bulk pages & uses smart PDF filename)', scope: 'Every Screen & Preview' },
  { keys: 'F1', action: 'Open Shortcut Keys & Integration Guide', scope: 'Global' },
  { keys: 'F2 / Ctrl + Space', action: 'Open Smart Student & Family Lookup Bot (Family No., Father CNIC, Adm No., Name)', scope: 'Global' },
  { keys: 'F3', action: 'Open Interactive New User Guide (Admission to Leaving School)', scope: 'Global' },
  { keys: 'Ctrl + K', action: 'Open Quick Jump Command Palette (search any module)', scope: 'Global' },
  { keys: 'Ctrl + S', action: 'Save current form / Fee Bill AND update Major DB + Daily Backup folder', scope: 'Global' },
  { keys: 'Ctrl + W', action: 'Save fresh daily database backup & open built-in WhatsApp to store/send it', scope: 'Global' },
  { keys: 'Ctrl + E', action: 'Highlight Major school.db & open Gmail Compose to email backup', scope: 'Global' },
  { keys: 'Alt + A', action: 'Add New Student Record', scope: 'Main Window' },
  { keys: 'Alt + E', action: 'Edit Student Record', scope: 'Main Window' },
  { keys: 'Alt + P', action: 'Add / Edit Student Picture', scope: 'Main Window' },
  { keys: 'Alt + M', action: 'Open Attendance', scope: 'Main Window' },
  { keys: 'Alt + L', action: 'List of Current Students', scope: 'Main Window' },
  { keys: 'Alt + B', action: 'Set / Print Fee Bill (New Window)', scope: 'Global' },
  { keys: 'Alt + C', action: 'Fee Collection (New Window)', scope: 'Global' },
  { keys: 'Alt + R', action: 'Fee Register (New Window)', scope: 'Global' },
  { keys: 'Alt + D', action: 'Fee Defaulters (New Window)', scope: 'Global' },
  { keys: 'Alt + 1 – 9', action: 'Switch Left-Panel Modules (Dashboard, Students, Accounts, Attendance, Exams, Timetable, Certificates, Book POS, Settings)', scope: 'Main Window' },
];

/**
 * Registers a staged Escape handler.
 * Return `true` if a modal, edit mode, or preview was closed so the outer window/tab stays open.
 */
export function useEscapeHandler(handler: () => boolean, deps: any[] = []) {
  useEffect(() => {
    const onEsc = (e: Event) => {
      if (handler()) {
        e.preventDefault();
      }
    };
    window.addEventListener('app:escape', onEsc);
    return () => window.removeEventListener('app:escape', onEsc);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, deps);
}

export function loadDraft<T = any>(key: string): T | null {
  try {
    const raw = localStorage.getItem(key);
    if (!raw) return null;
    return JSON.parse(raw) as T;
  } catch {
    return null;
  }
}

export function saveDraft(key: string, data: any): void {
  try {
    localStorage.setItem(key, JSON.stringify(data));
  } catch {
    // ignore storage quota errors
  }
}

export function clearDraft(key: string): void {
  try {
    localStorage.removeItem(key);
  } catch {
    // ignore
  }
}

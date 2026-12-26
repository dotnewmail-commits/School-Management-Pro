import { useEffect } from 'react';

export function sanitizePdfFilename(raw: string): string {
  return raw
    .replace(/[\\/:*?"<>|]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

export function buildStudentDocTitle(
  student: {
    name?: string | null;
    student_name?: string | null;
    class_name?: string | null;
    section?: string | null;
    admission_no?: string | number | null;
  } | null | undefined,
  docLabel: string,
  fallback = docLabel,
): string {
  if (!student) return sanitizePdfFilename(fallback);
  const sName = (student.name || student.student_name || '').trim();
  const adm = student.admission_no !== undefined && student.admission_no !== null && String(student.admission_no).trim() !== ''
    ? `Adm ${String(student.admission_no).trim()}`
    : '';
  const cls = [student.class_name, student.section].filter(Boolean).join(' ').trim();
  const parts = [sName, cls, adm, docLabel].filter(Boolean);
  return sanitizePdfFilename(parts.length > 0 ? parts.join(' - ') : fallback);
}

export function useDocumentPrintTitle(title?: string) {
  useEffect(() => {
    if (!title) return;
    const prev = document.title;
    document.title = sanitizePdfFilename(title);
    return () => {
      document.title = prev;
    };
  }, [title]);
}

export async function printWithTitle(title?: string) {
  const prev = document.title;
  if (title) {
    document.title = sanitizePdfFilename(title);
  }
  try {
    await window.api.printPage();
  } finally {
    if (title) {
      setTimeout(() => {
        document.title = prev;
      }, 1500);
    }
  }
}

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

export async function waitForPrintReady(timeoutMs = 1500): Promise<void> {
  try {
    if ((document as any).fonts?.ready) {
      await Promise.race([
        (document as any).fonts.ready,
        new Promise((r) => setTimeout(r, timeoutMs)),
      ]);
    }
  } catch {}
  try {
    const imgs = Array.from(document.querySelectorAll<HTMLImageElement>('img')).filter((img) => {
      const style = window.getComputedStyle(img);
      return style.display !== 'none' && style.visibility !== 'hidden';
    });
    await Promise.all(
      imgs.map((img) => {
        if (img.complete) return Promise.resolve();
        return new Promise<void>((resolve) => {
          const done = () => resolve();
          img.addEventListener('load', done, { once: true });
          img.addEventListener('error', done, { once: true });
          setTimeout(done, timeoutMs);
        });
      })
    );
  } catch {}
  await new Promise<void>((resolve) => requestAnimationFrame(() => requestAnimationFrame(() => resolve())));
}

export interface PrintPageOptions {
  title?: string;
  paperSize?: string;
  pageSize?: 'A4' | 'Legal';
  landscape?: boolean;
  silent?: boolean;
  deviceName?: string;
  printBackground?: boolean;
  scaleFactor?: number;
  noMargin?: boolean;
  cacheKey?: string;
  usePdfBackend?: boolean;
  forceNativeDialog?: boolean;
  margins?: { marginType?: 'default' | 'none' | 'printableArea' | 'custom' };
}

export async function printWithTitle(
  title?: string,
  options?: PrintPageOptions
): Promise<{ ok: boolean; unavailable?: boolean; canceled?: boolean; filePath?: string; cached?: boolean; renderMs?: number; usedPdfBackend?: boolean; error?: string }> {
  const prev = document.title;
  if (title) {
    document.title = sanitizePdfFilename(title);
  }
  try {
    await waitForPrintReady();
    if (window.api?.printPage) {
      const res = await window.api.printPage({
        title: title ? sanitizePdfFilename(title) : undefined,
        ...options,
      });
      if (res && typeof res === 'object' && 'ok' in res) {
        return res;
      }
      return { ok: true };
    }
    window.print();
    return { ok: true };
  } catch (err: any) {
    return { ok: false, error: err?.message || 'Print failed.' };
  } finally {
    if (title) {
      setTimeout(() => {
        document.title = prev;
      }, 1500);
    }
  }
}

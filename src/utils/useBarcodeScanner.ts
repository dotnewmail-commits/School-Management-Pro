import { useEffect, useRef, useState } from 'react';

export function parseBarcodeToAdmNo(raw: string): number | null {
  const t = String(raw || '').trim();
  if (!t) return null;
  const cleaned = t.replace(/^adm[-:\s#]*/i, '').replace(/^0+/, '');
  if (/^\d+$/.test(cleaned)) return Number(cleaned);
  return null;
}

export function playScanBeep(ok: boolean) {
  try {
    const AudioCtx = window.AudioContext || (window as any).webkitAudioContext;
    if (!AudioCtx) return;
    const ctx = new AudioCtx();
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = ok ? 'sine' : 'sawtooth';
    osc.frequency.value = ok ? 1050 : 280;
    gain.gain.value = 0.08;
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start();
    osc.stop(ctx.currentTime + (ok ? 0.09 : 0.18));
  } catch {}
}

/**
 * Global USB / Bluetooth HID keyboard-wedge barcode detector.
 * Works with any scanner sending characters fast (< 65ms gap) ending in Enter or Tab,
 * even if the user hasn't clicked inside the barcode input box.
 */
export function useGlobalBarcodeWedge(
  enabled: boolean,
  onScan: (code: string) => void
) {
  const [scannerSeen, setScannerSeen] = useState(false);
  const [lastRaw, setLastRaw] = useState('');
  const onScanRef = useRef(onScan);
  onScanRef.current = onScan;

  useEffect(() => {
    if (!enabled) return;
    let buffer = '';
    let lastTime = 0;

    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      const tag = target?.tagName?.toLowerCase();
      const isInput = tag === 'input' || tag === 'textarea' || tag === 'select';
      const isBarcodeBox = target?.getAttribute('data-barcode-input') === 'true';

      // Let normal typing inside non-barcode inputs work undisturbed
      if (isInput && !isBarcodeBox) return;

      const now = Date.now();
      if (now - lastTime > 85) {
        buffer = '';
      }
      lastTime = now;

      if (e.key === 'Enter' || e.key === 'Tab') {
        if (buffer.length >= 2) {
          e.preventDefault();
          const code = buffer.trim();
          buffer = '';
          setScannerSeen(true);
          setLastRaw(code);
          onScanRef.current(code);
        } else {
          buffer = '';
        }
        return;
      }

      if (e.key.length === 1 && !e.ctrlKey && !e.metaKey && !e.altKey) {
        buffer += e.key;
      }
    };

    window.addEventListener('keydown', onKeyDown, true);
    return () => window.removeEventListener('keydown', onKeyDown, true);
  }, [enabled]);

  return { scannerSeen, lastRaw, markScannerSeen: (code: string) => { setScannerSeen(true); setLastRaw(code); } };
}

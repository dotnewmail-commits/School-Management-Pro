export type ToastType = 'success' | 'error' | 'info' | 'warning';

export interface ToastPayload {
  id: string;
  message: string;
  type: ToastType;
  durationMs?: number;
}

export function showToast(message: string, type: ToastType = 'info', durationMs = 3500): void {
  if (typeof window === 'undefined') return;
  const id = `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
  window.dispatchEvent(
    new CustomEvent<ToastPayload>('app:toast', {
      detail: { id, message, type, durationMs },
    })
  );
}

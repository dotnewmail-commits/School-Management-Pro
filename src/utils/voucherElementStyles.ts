import { VoucherAssetField, VoucherElementStyle, VoucherElementStylesConfig } from '../types';

export const DEFAULT_VOUCHER_ELEMENT_STYLES: Record<VoucherAssetField, VoucherElementStyle> = {
  logo_data: {
    widthMm: 9.5,
    heightMm: 10.5,
    scalePct: 100,
    opacity: 100,
    offsetXMm: 0,
    offsetYMm: 0,
    lockAspect: true,
  },
  principal_sig_data: {
    widthMm: 22,
    heightMm: 8,
    scalePct: 100,
    opacity: 100,
    offsetXMm: 0,
    offsetYMm: 0,
    lockAspect: true,
  },
  accountant_sig_data: {
    widthMm: 22,
    heightMm: 7,
    scalePct: 100,
    opacity: 100,
    offsetXMm: 0,
    offsetYMm: 0,
    lockAspect: true,
  },
  stamp_data: {
    widthMm: 25.4,
    heightMm: 10,
    scalePct: 100,
    opacity: 95,
    offsetXMm: 0,
    offsetYMm: 0,
    lockAspect: true,
  },
};

export function parseVoucherElementStyles(raw?: string): Record<VoucherAssetField, VoucherElementStyle> {
  const base: Record<VoucherAssetField, VoucherElementStyle> = {
    logo_data: { ...DEFAULT_VOUCHER_ELEMENT_STYLES.logo_data },
    principal_sig_data: { ...DEFAULT_VOUCHER_ELEMENT_STYLES.principal_sig_data },
    accountant_sig_data: { ...DEFAULT_VOUCHER_ELEMENT_STYLES.accountant_sig_data },
    stamp_data: { ...DEFAULT_VOUCHER_ELEMENT_STYLES.stamp_data },
  };
  if (!raw || typeof raw !== 'string') return base;
  try {
    const parsed = JSON.parse(raw) as VoucherElementStylesConfig;
    (Object.keys(base) as VoucherAssetField[]).forEach((k) => {
      if (parsed && parsed[k] && typeof parsed[k] === 'object') {
        base[k] = { ...base[k], ...parsed[k] };
      }
    });
  } catch {
    // ignore invalid json
  }
  return base;
}

export function serializeVoucherElementStyles(cfg: VoucherElementStylesConfig): string {
  return JSON.stringify(cfg);
}

export function computeElementBoxMm(style: VoucherElementStyle): { widthMm: number; heightMm: number } {
  const scale = Math.max(0.25, Math.min(3, (Number(style.scalePct) || 100) / 100));
  return {
    widthMm: Number(((Number(style.widthMm) || 10) * scale).toFixed(2)),
    heightMm: Number(((Number(style.heightMm) || 10) * scale).toFixed(2)),
  };
}

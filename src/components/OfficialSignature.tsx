import React, { useEffect, useState } from 'react';
import { SchoolSettings } from '../types';
import { computeElementBoxMm, parseVoucherElementStyles } from '../utils/voucherElementStyles';

export function useSchoolBranding() {
  const [branding, setBranding] = useState<SchoolSettings | null>(null);
  useEffect(() => {
    const refresh = () => {
      window.api.getSettings().then(setBranding).catch(() => {});
    };
    refresh();
    const onUpdated = (ev: any) => {
      if (ev?.detail && typeof ev.detail === 'object') {
        setBranding(ev.detail);
      } else {
        refresh();
      }
    };
    window.addEventListener('app:branding-updated', onUpdated);
    return () => window.removeEventListener('app:branding-updated', onUpdated);
  }, []);
  return branding;
}

interface SigProps {
  role?: 'principal' | 'accountant';
  label?: string;
  showStamp?: boolean;
  compact?: boolean;
  overrideBranding?: SchoolSettings | null;
}

export const OfficialSignature: React.FC<SigProps> = ({
  role = 'principal',
  label,
  showStamp = false,
  compact = false,
  overrideBranding,
}) => {
  const hookBranding = useSchoolBranding();
  const branding = overrideBranding ?? hookBranding;
  const sigField = role === 'accountant' ? 'accountant_sig_data' : 'principal_sig_data';
  const sigSrc = role === 'accountant'
    ? (branding?.accountant_sig_data || '/api/asset/accountant-sig.png')
    : (branding?.principal_sig_data || '/api/asset/principal-sig.png');
  const stampSrc = branding?.stamp_data || '/api/asset/stamp.png';
  const defaultLabel = role === 'accountant' ? 'Authorized Signatures' : "Principal's Signature";
  const subName = role === 'accountant'
    ? (branding?.admin_name || '')
    : (branding?.principal_name || '');

  const elemStyles = parseVoucherElementStyles(branding?.voucher_element_styles);
  const sigCfg = elemStyles[sigField];
  const stampCfg = elemStyles.stamp_data;
  const sigBox = computeElementBoxMm(sigCfg);
  const stampBox = computeElementBoxMm(stampCfg);

  const hasCustomSigStyle = Boolean(branding?.voucher_element_styles);
  const sigImgStyle: React.CSSProperties = hasCustomSigStyle
    ? {
        width: `${sigBox.widthMm}mm`,
        height: `${sigBox.heightMm}mm`,
        opacity: (sigCfg.opacity ?? 100) / 100,
        transform: `translate(${sigCfg.offsetXMm || 0}mm, ${sigCfg.offsetYMm || 0}mm)`,
      }
    : {};
  const stampImgStyle: React.CSSProperties = hasCustomSigStyle
    ? {
        width: `${stampBox.widthMm}mm`,
        height: `${stampBox.heightMm}mm`,
        opacity: (stampCfg.opacity ?? 95) / 100,
        transform: `translate(${stampCfg.offsetXMm || 0}mm, ${stampCfg.offsetYMm || 0}mm)`,
      }
    : {};

  return (
    <div className={`inline-flex flex-col items-center text-center ${compact ? 'text-[8px]' : 'text-[10px]'}`}>
      <div className={`flex items-end justify-center gap-2 ${hasCustomSigStyle ? 'min-h-[7mm]' : compact ? 'h-7' : 'h-12'}`}>
        {showStamp && (
          <img
            src={stampSrc}
            alt=""
            style={stampImgStyle}
            className={`${hasCustomSigStyle ? '' : compact ? 'h-7 w-7' : 'h-11 w-11'} object-contain`}
            onError={(e) => { (e.target as HTMLImageElement).style.display = 'none'; }}
          />
        )}
        <img
          src={sigSrc}
          alt=""
          style={sigImgStyle}
          className={`${hasCustomSigStyle ? '' : compact ? 'h-6 max-w-[72px]' : 'h-10 max-w-[130px]'} object-contain`}
          onError={(e) => { (e.target as HTMLImageElement).style.display = 'none'; }}
        />
      </div>
      <div className="border-t border-black pt-0.5 px-2 font-bold">{label || defaultLabel}</div>
      {subName && <div className="text-[8.5px] font-semibold text-slate-700">{subName}</div>}
    </div>
  );
};

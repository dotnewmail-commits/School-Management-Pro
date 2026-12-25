import React, { useEffect, useState } from 'react';
import { SchoolSettings } from '../types';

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
}

export const OfficialSignature: React.FC<SigProps> = ({
  role = 'principal',
  label,
  showStamp = false,
  compact = false,
}) => {
  const branding = useSchoolBranding();
  const sigSrc = role === 'accountant'
    ? (branding?.accountant_sig_data || '/api/asset/accountant-sig.png')
    : (branding?.principal_sig_data || '/api/asset/principal-sig.png');
  const stampSrc = branding?.stamp_data || '/api/asset/stamp.png';
  const defaultLabel = role === 'accountant' ? 'Authorized Signatures' : "Principal's Signature";
  const subName = role === 'accountant'
    ? (branding?.admin_name || '')
    : (branding?.principal_name || '');

  return (
    <div className={`inline-flex flex-col items-center text-center ${compact ? 'text-[8px]' : 'text-[10px]'}`}>
      <div className={`flex items-end justify-center gap-2 ${compact ? 'h-7' : 'h-12'}`}>
        {showStamp && (
          <img
            src={stampSrc}
            alt=""
            className={`${compact ? 'h-7 w-7' : 'h-11 w-11'} object-contain`}
            onError={(e) => { (e.target as HTMLImageElement).style.display = 'none'; }}
          />
        )}
        <img
          src={sigSrc}
          alt=""
          className={`${compact ? 'h-6 max-w-[72px]' : 'h-10 max-w-[130px]'} object-contain`}
          onError={(e) => { (e.target as HTMLImageElement).style.display = 'none'; }}
        />
      </div>
      <div className="border-t border-black pt-0.5 px-2 font-bold">{label || defaultLabel}</div>
      {subName && <div className="text-[8.5px] font-semibold text-slate-700">{subName}</div>}
    </div>
  );
};

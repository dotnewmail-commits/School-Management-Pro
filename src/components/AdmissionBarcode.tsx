import React from 'react';

interface AdmissionBarcodeProps {
  value: string | number;
  height?: number;
  className?: string;
}

/**
 * Deterministic Code-39-style crisp SVG barcode matching the 10-digit
 * zero-padded voucher barcodes (e.g. 0000000250) on Native School fee bills.
 */
const CODE39_PATTERNS: Record<string, string> = {
  '0': '101001101101', '1': '110100101011', '2': '101100101011', '3': '110110010101',
  '4': '101001101011', '5': '110100110101', '6': '101100110101', '7': '101001011011',
  '8': '110100101101', '9': '101100101101', '*': '100101101101',
};

export const AdmissionBarcode: React.FC<AdmissionBarcodeProps> = ({ value, height = 34, className = '' }) => {
  const digits = String(value ?? '0').replace(/\D/g, '').slice(-10).padStart(10, '0');
  const encoded = `*${digits}*`;

  const bars: { x: number; w: number }[] = [];
  let x = 0;
  for (let i = 0; i < encoded.length; i++) {
    const pat = CODE39_PATTERNS[encoded[i]] || CODE39_PATTERNS['0'];
    let runStart = 0;
    for (let j = 0; j < pat.length; j++) {
      if (pat[j] === '1') {
        if (j === 0 || pat[j - 1] === '0') runStart = j;
        if (j === pat.length - 1 || pat[j + 1] === '0') {
          bars.push({ x: x + runStart, w: j - runStart + 1 });
        }
      }
    }
    x += pat.length + 1;
  }

  return (
    <div className={`inline-flex flex-col items-center leading-none ${className}`}>
      <svg
        viewBox={`0 0 ${x} ${height}`}
        preserveAspectRatio="none"
        className="w-full max-w-[130px] block"
        style={{ height: `${height}px` }}
      >
        <rect x={0} y={0} width={x} height={height} fill="#fff" />
        {bars.map((b, idx) => (
          <rect key={idx} x={b.x} y={0} width={b.w} height={height} fill="#000" />
        ))}
      </svg>
      <span className="font-mono text-[8px] tracking-widest mt-0.5 text-black">{digits}</span>
    </div>
  );
};

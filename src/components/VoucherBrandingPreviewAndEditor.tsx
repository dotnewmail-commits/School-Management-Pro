import React, { useMemo, useState } from 'react';
import {
  Eye,
  ImageIcon,
  Lock,
  RotateCcw,
  SlidersHorizontal,
  Trash2,
  Unlock,
  Upload,
  X,
} from 'lucide-react';
import {
  FeeBillDetailedRow,
  FeeBillSettings,
  SchoolSettings,
  VoucherAssetField,
  VoucherElementStyle,
  VoucherTemplateId,
} from '../types';
import { VOUCHER_TEMPLATES } from '../utils/voucherTemplates';
import {
  computeElementBoxMm,
  DEFAULT_VOUCHER_ELEMENT_STYLES,
  parseVoucherElementStyles,
  serializeVoucherElementStyles,
} from '../utils/voucherElementStyles';
import { FeeBillPrintView } from './FeeBillPrintView';
import { OfficialSignature } from './OfficialSignature';

interface AssetMeta {
  field: VoucherAssetField;
  title: string;
  hint: string;
  fallbackUrl: string;
}

const ASSET_BOXES: AssetMeta[] = [
  {
    field: 'logo_data',
    title: 'School Logo / Monogram',
    hint: 'Header logo & faint watermark on Fee Vouchers, Certificates & Reports',
    fallbackUrl: '/api/asset/mono.jpg',
  },
  {
    field: 'principal_sig_data',
    title: "Principal's Signature",
    hint: 'Auto-prints on Certificates, Fee Registers & Reports',
    fallbackUrl: '/api/asset/principal-sig.png',
  },
  {
    field: 'accountant_sig_data',
    title: 'Accountant / Authorized Signature',
    hint: 'Auto-prints on Fee Vouchers & Fee Collection Receipts',
    fallbackUrl: '/api/asset/accountant-sig.png',
  },
  {
    field: 'stamp_data',
    title: 'Official School Stamp',
    hint: 'Auto-prints in the reserved Stamp box on Vouchers & Certificates',
    fallbackUrl: '/api/asset/stamp.png',
  },
];

const SAMPLE_STUDENT_ROW: FeeBillDetailedRow = {
  bill_id: 1001,
  admission_no: 1001,
  name: 'Hamza Ali Khan',
  father_name: 'Muhammad Tariq Khan',
  class_name: 'Five',
  section: 'A',
  level: 'Primary',
  mobile: '0300-1234567',
  whatsapp_no: '0300-1234567',
  b_form_nic: '',
  father_nic: '35202-1234567-1',
  family_no: 'FAM-101',
  student_status: 'Active',
  session: '2026-2027',
  month_name: 'December',
  tuition_fee: 3500,
  discount: -500,
  other_charges: 0,
  admission_fee: 0,
  annual_exam_charges: 0,
  annual_science_charges: 0,
  arrears: 2000,
  arrears_from_month: 'November',
  late_fee_fine: 200,
  payable_before: 5000,
  payable_after: 5200,
  paid_amount: 0,
  arrears_transferred: 0,
  balance: 5000,
  issued_date: '01/12/2026',
  due_date: '10/12/2026',
  expiry_date: '2026-12-24',
  bill_no: '1001-DEC',
  fee_status: 'Unpaid',
  payment_status: 'Unpaid',
};

const SAMPLE_HISTORY = [
  { month: 'March', short: 'Mar', total: 3000, paid: 3000, balance: 0, status: 'Paid', pay_date: '05/03', payments: [{ amount: 3000, date: '05/03' }] },
  { month: 'April', short: 'Apr', total: 3000, paid: 3000, balance: 0, status: 'Paid', pay_date: '04/04', payments: [{ amount: 3000, date: '04/04' }] },
  { month: 'May', short: 'May', total: 3000, paid: 3000, balance: 0, status: 'Paid', pay_date: '06/05', payments: [{ amount: 3000, date: '06/05' }] },
  { month: 'June', short: 'Jun', total: 3000, paid: 3000, balance: 0, status: 'Paid', pay_date: '05/06', payments: [{ amount: 3000, date: '05/06' }] },
  { month: 'July', short: 'Jul', total: 3000, paid: 3000, balance: 0, status: 'Paid', pay_date: '07/07', payments: [{ amount: 3000, date: '07/07' }] },
  { month: 'August', short: 'Aug', total: 3000, paid: 3000, balance: 0, status: 'Paid', pay_date: '05/08', payments: [{ amount: 3000, date: '05/08' }] },
  { month: 'September', short: 'Sep', total: 3000, paid: 3000, balance: 0, status: 'Paid', pay_date: '06/09', payments: [{ amount: 3000, date: '06/09' }] },
  { month: 'October', short: 'Oct', total: 3000, paid: 3000, balance: 0, status: 'Paid', pay_date: '05/10', payments: [{ amount: 3000, date: '05/10' }] },
  { month: 'November', short: 'Nov', total: 3000, paid: 1000, balance: 2000, status: 'Partial', pay_date: '12/11', payments: [{ amount: 1000, date: '12/11' }] },
  { month: 'December', short: 'Dec', total: 5000, paid: 0, balance: 5000, status: 'Unpaid', pay_date: '', payments: [] },
  { month: 'January', short: 'Jan', total: 0, paid: 0, balance: 0, status: 'Empty', pay_date: '', payments: [] },
  { month: 'February', short: 'Feb', total: 0, paid: 0, balance: 0, status: 'Empty', pay_date: '', payments: [] },
];

interface Props {
  settings: SchoolSettings;
  billSettings: FeeBillSettings | null;
  onChangeSettings: (next: SchoolSettings) => void;
  onImageUpload: (field: VoucherAssetField, file?: File) => void;
}

export const VoucherBrandingPreviewAndEditor: React.FC<Props> = ({
  settings,
  billSettings,
  onChangeSettings,
  onImageUpload,
}) => {
  const [editingField, setEditingField] = useState<VoucherAssetField | null>(null);
  const [previewTemplate, setPreviewTemplate] = useState<VoucherTemplateId>(
    (billSettings?.voucher_template as VoucherTemplateId) || 'classic'
  );
  const [previewCopyMode, setPreviewCopyMode] = useState<'single' | 'bank3'>('single');

  const elemStyles = useMemo(
    () => parseVoucherElementStyles(settings.voucher_element_styles),
    [settings.voucher_element_styles]
  );

  const updateElementStyle = (field: VoucherAssetField, patch: Partial<VoucherElementStyle>) => {
    const nextMap = {
      ...elemStyles,
      [field]: { ...elemStyles[field], ...patch },
    };
    onChangeSettings({
      ...settings,
      voucher_element_styles: serializeVoucherElementStyles(nextMap),
    });
  };

  const resetElementStyle = (field: VoucherAssetField) => {
    const nextMap = {
      ...elemStyles,
      [field]: { ...DEFAULT_VOUCHER_ELEMENT_STYLES[field] },
    };
    onChangeSettings({
      ...settings,
      voucher_element_styles: serializeVoucherElementStyles(nextMap),
    });
  };

  const effectiveBillSettings: FeeBillSettings = useMemo(
    () => ({
      bill_heading: billSettings?.bill_heading || 'Fee Bill',
      secondary_bank_text: billSettings?.secondary_bank_text || '',
      bottom_note: billSettings?.bottom_note || '',
      print_new_voucher: billSettings?.print_new_voucher ?? false,
      print_picture: false,
      print_family_no: billSettings?.print_family_no ?? false,
      auto_save: billSettings?.auto_save ?? true,
      upload_copies: billSettings?.upload_copies ?? 3,
      expiry_date: billSettings?.expiry_date || '2026-12-24',
      custom_months: billSettings?.custom_months || [],
      voucher_template: previewTemplate,
    }),
    [billSettings, previewTemplate]
  );

  const sampleRow = useMemo(
    () => ({ ...SAMPLE_STUDENT_ROW, session: settings.session || '2026-2027' }),
    [settings.session]
  );

  const preloadedHist = useMemo(
    () => ({ [SAMPLE_STUDENT_ROW.admission_no]: SAMPLE_HISTORY }),
    []
  );

  const editingMeta = editingField ? ASSET_BOXES.find((b) => b.field === editingField) || null : null;
  const editingStyle = editingField ? elemStyles[editingField] : null;
  const editingBox = editingStyle ? computeElementBoxMm(editingStyle) : null;
  const editingSrc = editingMeta
    ? ((settings[editingMeta.field] as string) || editingMeta.fallbackUrl)
    : '';

  return (
    <div className="space-y-5">
      {/* Element Upload Cards + Individual Edit Buttons */}
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
        {ASSET_BOXES.map((box) => {
          const val = (settings[box.field] as string) || '';
          const st = elemStyles[box.field];
          const dim = computeElementBoxMm(st);
          return (
            <div key={box.field} className="border border-slate-200 rounded-xl p-3 bg-slate-50/70 space-y-2">
              <div className="flex items-center justify-between gap-2">
                <div className="text-xs font-bold text-slate-800">{box.title}</div>
                <span className="px-1.5 py-0.5 rounded bg-indigo-50 border border-indigo-200 text-indigo-800 font-mono text-[10px] font-bold">
                  {dim.widthMm}×{dim.heightMm}mm ({st.scalePct}%)
                </span>
              </div>

              <div className="h-24 bg-white border border-dashed border-slate-300 rounded-lg flex items-center justify-center overflow-hidden p-2 relative">
                <img
                  src={val || box.fallbackUrl}
                  alt={box.title}
                  style={{
                    width: `${Math.min(90, dim.widthMm * 2.2)}mm`,
                    maxHeight: '100%',
                    maxWidth: '100%',
                    opacity: (st.opacity ?? 100) / 100,
                    transform: `translate(${(st.offsetXMm || 0) * 1.5}px, ${(st.offsetYMm || 0) * 1.5}px)`,
                  }}
                  className="object-contain transition-all"
                  onError={(e) => { (e.target as HTMLImageElement).style.display = 'none'; }}
                />
                {!val && (
                  <span className="absolute bottom-1 right-1.5 text-[9.5px] text-slate-400 flex items-center gap-0.5 bg-white/80 px-1 rounded">
                    <ImageIcon className="w-2.5 h-2.5" /> Default
                  </span>
                )}
              </div>

              <p className="text-[11px] text-slate-500 leading-snug">{box.hint}</p>

              <div className="flex items-center gap-1.5">
                <label className="flex-1 px-2.5 py-1.5 bg-white hover:bg-blue-50 border border-slate-300 rounded-lg text-xs font-semibold text-blue-700 flex items-center justify-center gap-1.5 cursor-pointer">
                  <Upload className="w-3.5 h-3.5" /> {val ? 'Replace' : 'Upload'}
                  <input
                    type="file"
                    accept="image/*"
                    className="hidden"
                    onChange={(e) => onImageUpload(box.field, e.target.files?.[0])}
                  />
                </label>
                <button
                  type="button"
                  onClick={() => setEditingField(box.field)}
                  className="px-2.5 py-1.5 bg-indigo-50 hover:bg-indigo-100 border border-indigo-300 rounded-lg text-xs font-bold text-indigo-800 inline-flex items-center gap-1"
                  title={`Resize & adjust ${box.title}`}
                >
                  <SlidersHorizontal className="w-3.5 h-3.5" /> Edit
                </button>
                {val && (
                  <button
                    type="button"
                    onClick={() => onChangeSettings({ ...settings, [box.field]: '' })}
                    className="px-2.5 py-1.5 bg-white hover:bg-red-50 border border-slate-300 rounded-lg text-xs text-red-600"
                    title="Clear uploaded image"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                )}
              </div>
            </div>
          );
        })}
      </div>

      {/* Complete Live Fee Voucher Preview */}
      <div className="border border-indigo-200 rounded-2xl bg-slate-50 overflow-hidden">
        <div className="px-4 py-2.5 bg-indigo-950 text-white flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2 text-xs font-extrabold">
            <Eye className="w-4 h-4 text-emerald-300" />
            <span>Live Fee Voucher Preview (Sample Student — Updates Instantly)</span>
          </div>
          <div className="flex flex-wrap items-center gap-1.5 text-[11px]">
            <select
              value={previewTemplate}
              onChange={(e) => setPreviewTemplate(e.target.value as VoucherTemplateId)}
              className="px-2 py-1 rounded-lg bg-indigo-900 border border-indigo-700 text-white font-semibold"
              title="Preview with template"
            >
              {VOUCHER_TEMPLATES.map((t) => (
                <option key={t.id} value={t.id}>
                  {t.name.replace(' (Current)', '')}
                </option>
              ))}
            </select>
            <div className="flex rounded-lg overflow-hidden border border-indigo-700">
              <button
                type="button"
                onClick={() => setPreviewCopyMode('single')}
                className={`px-2 py-1 font-bold ${previewCopyMode === 'single' ? 'bg-emerald-600 text-white' : 'bg-indigo-900 text-indigo-200'}`}
              >
                Single Voucher
              </button>
              <button
                type="button"
                onClick={() => setPreviewCopyMode('bank3')}
                className={`px-2 py-1 font-bold ${previewCopyMode === 'bank3' ? 'bg-emerald-600 text-white' : 'bg-indigo-900 text-indigo-200'}`}
              >
                3 Copies
              </button>
            </div>
          </div>
        </div>

        <div className="p-3 overflow-x-auto flex flex-col items-center gap-3 bg-slate-200/70">
          <div
            className="bg-white shadow-md border border-slate-300 rounded overflow-hidden"
            style={{
              zoom: previewCopyMode === 'single' ? 0.88 : 0.62,
              maxWidth: '100%',
            }}
          >
            <FeeBillPrintView
              printType={previewCopyMode === 'single' ? 'single' : 'bank3'}
              month="December"
              session={settings.session || '2026-2027'}
              schoolName={settings.school_name || 'School Name'}
              schoolAddress={settings.address || 'School Address'}
              schoolPhone={settings.phone || ''}
              bankAccountNo="Bank AL Habib A/C No. 01230981003275014"
              secondaryBankText={billSettings?.secondary_bank_text || ''}
              expiryDate={billSettings?.expiry_date || '2026-12-24'}
              settings={effectiveBillSettings}
              rows={[sampleRow]}
              activeRow={sampleRow}
              initialPaperSize={previewCopyMode === 'single' ? 'A4 portrait' : 'A4 landscape'}
              initialTemplate={previewTemplate}
              preloadedHistory={preloadedHist}
              previewBranding={settings}
              embeddedPreview
              onClose={() => {}}
            />
          </div>

          {/* Principal Signature & Stamp Preview Strip (used on Certificates, Registers & Summaries) */}
          <div className="w-full bg-white border border-slate-300 rounded-xl px-4 py-2.5 flex flex-wrap items-center justify-between gap-3">
            <div className="text-[11px] text-slate-600">
              <strong className="text-slate-800">Certificates &amp; Fee Register Footer Preview:</strong>{' '}
              Shows Principal&apos;s Signature + Official Stamp using your current size settings.
            </div>
            <OfficialSignature role="principal" showStamp overrideBranding={settings} />
          </div>
        </div>
      </div>

      {/* Individual Visual Element Editor Modal */}
      {editingField && editingMeta && editingStyle && editingBox && (
        <div role="dialog" aria-modal="true" className="fixed inset-0 z-50 bg-slate-900/60 flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl border border-slate-300 shadow-2xl w-full max-w-xl overflow-hidden text-xs">
            <div className="px-4 py-3 bg-indigo-950 text-white flex items-center justify-between">
              <div className="font-extrabold text-sm flex items-center gap-2">
                <SlidersHorizontal className="w-4 h-4 text-amber-300" />
                <span>Visual Element Editor — {editingMeta.title}</span>
              </div>
              <button type="button" onClick={() => setEditingField(null)} className="p-1 rounded-lg hover:bg-white/15">
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-4 space-y-4">
              {/* Live Element Preview Box */}
              <div className="bg-slate-100 border border-slate-300 rounded-xl p-4 flex flex-col items-center justify-center min-h-[140px] relative">
                <div className="text-[10px] font-bold text-slate-500 uppercase tracking-wider mb-2">
                  Live Element Preview ({editingBox.widthMm} mm × {editingBox.heightMm} mm)
                </div>
                <div className="bg-white border border-dashed border-indigo-400 rounded-lg p-3 flex items-center justify-center min-w-[120px] min-h-[80px] overflow-hidden">
                  <img
                    src={editingSrc}
                    alt={editingMeta.title}
                    style={{
                      width: `${editingBox.widthMm}mm`,
                      height: `${editingBox.heightMm}mm`,
                      opacity: (editingStyle.opacity ?? 100) / 100,
                      transform: `translate(${editingStyle.offsetXMm || 0}mm, ${editingStyle.offsetYMm || 0}mm)`,
                    }}
                    className="object-contain"
                    onError={(e) => { (e.target as HTMLImageElement).style.display = 'none'; }}
                  />
                </div>
              </div>

              {/* Size Slider (40% - 200%) */}
              <div className="space-y-1">
                <div className="flex items-center justify-between font-bold text-slate-800">
                  <span>Size Scale Slider</span>
                  <span className="font-mono text-indigo-700">{editingStyle.scalePct}%</span>
                </div>
                <input
                  type="range"
                  min={40}
                  max={200}
                  step={5}
                  value={editingStyle.scalePct}
                  onChange={(e) => updateElementStyle(editingField, { scalePct: Number(e.target.value) })}
                  className="w-full accent-indigo-600 cursor-pointer"
                />
                <div className="flex justify-between text-[10px] text-slate-400 font-mono">
                  <span>40% (Smaller)</span>
                  <span>100% (Default)</span>
                  <span>200% (Larger)</span>
                </div>
              </div>

              {/* Manual Width & Height Inputs */}
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 items-end bg-slate-50 border border-slate-200 rounded-xl p-3">
                <div>
                  <label className="block font-bold text-slate-700 mb-1">Base Width (mm)</label>
                  <input
                    type="number"
                    min={4}
                    max={60}
                    step={0.5}
                    value={editingStyle.widthMm}
                    onChange={(e) => {
                      const nextW = Math.max(4, Math.min(60, Number(e.target.value) || 4));
                      if (editingStyle.lockAspect !== false && editingStyle.widthMm > 0) {
                        const ratio = editingStyle.heightMm / editingStyle.widthMm;
                        updateElementStyle(editingField, {
                          widthMm: nextW,
                          heightMm: Number((nextW * ratio).toFixed(1)),
                        });
                      } else {
                        updateElementStyle(editingField, { widthMm: nextW });
                      }
                    }}
                    className="w-full px-2.5 py-1.5 bg-white border border-slate-300 rounded-lg font-mono font-bold"
                  />
                </div>
                <div>
                  <label className="block font-bold text-slate-700 mb-1">Base Height (mm)</label>
                  <input
                    type="number"
                    min={4}
                    max={40}
                    step={0.5}
                    value={editingStyle.heightMm}
                    onChange={(e) => {
                      const nextH = Math.max(4, Math.min(40, Number(e.target.value) || 4));
                      if (editingStyle.lockAspect !== false && editingStyle.heightMm > 0) {
                        const ratio = editingStyle.widthMm / editingStyle.heightMm;
                        updateElementStyle(editingField, {
                          heightMm: nextH,
                          widthMm: Number((nextH * ratio).toFixed(1)),
                        });
                      } else {
                        updateElementStyle(editingField, { heightMm: nextH });
                      }
                    }}
                    className="w-full px-2.5 py-1.5 bg-white border border-slate-300 rounded-lg font-mono font-bold"
                  />
                </div>
                <button
                  type="button"
                  onClick={() => updateElementStyle(editingField, { lockAspect: editingStyle.lockAspect === false })}
                  className={`px-3 py-1.5 rounded-lg border font-bold flex items-center justify-center gap-1.5 ${
                    editingStyle.lockAspect !== false
                      ? 'bg-indigo-50 border-indigo-300 text-indigo-800'
                      : 'bg-white border-slate-300 text-slate-600'
                  }`}
                >
                  {editingStyle.lockAspect !== false ? <Lock className="w-3.5 h-3.5" /> : <Unlock className="w-3.5 h-3.5" />}
                  {editingStyle.lockAspect !== false ? 'Aspect Locked' : 'Free Resize'}
                </button>
              </div>

              {/* Opacity & Position Offset */}
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div>
                  <div className="flex justify-between font-bold text-slate-700 mb-1">
                    <span>Opacity</span>
                    <span className="font-mono">{editingStyle.opacity ?? 100}%</span>
                  </div>
                  <input
                    type="range"
                    min={20}
                    max={100}
                    step={5}
                    value={editingStyle.opacity ?? 100}
                    onChange={(e) => updateElementStyle(editingField, { opacity: Number(e.target.value) })}
                    className="w-full accent-indigo-600"
                  />
                </div>
                <div>
                  <div className="flex justify-between font-bold text-slate-700 mb-1">
                    <span>Offset X (mm)</span>
                    <span className="font-mono">{editingStyle.offsetXMm ?? 0}mm</span>
                  </div>
                  <input
                    type="range"
                    min={-10}
                    max={10}
                    step={0.5}
                    value={editingStyle.offsetXMm ?? 0}
                    onChange={(e) => updateElementStyle(editingField, { offsetXMm: Number(e.target.value) })}
                    className="w-full accent-indigo-600"
                  />
                </div>
                <div>
                  <div className="flex justify-between font-bold text-slate-700 mb-1">
                    <span>Offset Y (mm)</span>
                    <span className="font-mono">{editingStyle.offsetYMm ?? 0}mm</span>
                  </div>
                  <input
                    type="range"
                    min={-10}
                    max={10}
                    step={0.5}
                    value={editingStyle.offsetYMm ?? 0}
                    onChange={(e) => updateElementStyle(editingField, { offsetYMm: Number(e.target.value) })}
                    className="w-full accent-indigo-600"
                  />
                </div>
              </div>
            </div>

            <div className="px-4 py-3 bg-slate-100 border-t border-slate-200 flex items-center justify-between">
              <button
                type="button"
                onClick={() => resetElementStyle(editingField)}
                className="px-3 py-1.5 rounded-lg bg-white hover:bg-slate-50 border border-slate-300 text-slate-700 font-bold inline-flex items-center gap-1.5"
              >
                <RotateCcw className="w-3.5 h-3.5" /> Reset Default
              </button>
              <button
                type="button"
                onClick={() => setEditingField(null)}
                className="px-4 py-1.5 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white font-bold"
              >
                Done (Apply to Preview)
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

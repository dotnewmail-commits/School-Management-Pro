import React, { useEffect, useState } from 'react';
import { ArrowLeft, Check, Edit3, Plus, Save } from 'lucide-react';

interface Props {
  onBack: () => void;
}

export const DefineFee: React.FC<Props> = ({ onBack }) => {
  const [config, setConfig] = useState({ bank_account_no: '', vat_reg_no: '' });
  const [rows, setRows] = useState<any[]>([]);
  const [isEditing, setIsEditing] = useState(false);
  const [msg, setMsg] = useState('');

  useEffect(() => {
    window.api.getDefineFee().then((res) => {
      if (res?.config) setConfig(res.config);
      if (res?.rows) setRows(res.rows);
    });
  }, []);

  const updateCell = (srNo: number, key: string, value: any) => {
    setRows((prev) => prev.map((r) => (r.sr_no === srNo ? { ...r, [key]: value } : r)));
  };

  const addRow = () => {
    const nextSr = rows.length > 0 ? Math.max(...rows.map((r) => Number(r.sr_no))) + 1 : 1;
    setRows((prev) => [
      ...prev,
      { sr_no: nextSr, class_name: '', tuition_fee: 0, discount_subsidy: 0, admission_fee: 0, annual_exam_charges: 0, annual_science_charges: 0, late_fee_fine: 200 },
    ]);
    setIsEditing(true);
  };

  const handleSave = async () => {
    await window.api.saveDefineFee({ config, rows });
    setIsEditing(false);
    setMsg('Fee structure saved successfully.');
    setTimeout(() => setMsg(''), 3000);
  };

  return (
    <div className="space-y-4 max-w-5xl">
      <div className="flex items-center justify-between">
        <h1 className="text-xl font-bold text-slate-900">DEFINE FEE</h1>
        <button onClick={onBack} className="px-4 py-1.5 border rounded-xl text-xs font-semibold flex items-center gap-1.5 hover:bg-slate-50 bg-white">
          <ArrowLeft className="w-4 h-4" /> Back
        </button>
      </div>

      <div className="bg-white rounded-2xl border border-slate-200 shadow-sm p-4 flex flex-wrap gap-4 items-center text-xs">
        <div className="flex items-center gap-2 flex-1 min-w-[260px]">
          <label className="font-bold text-slate-700 whitespace-nowrap">Define Bank Account No.</label>
          <input
            disabled={!isEditing}
            value={config.bank_account_no}
            onChange={(e) => setConfig({ ...config, bank_account_no: e.target.value })}
            className={`flex-1 px-3 py-1.5 border rounded-xl font-semibold ${isEditing ? 'bg-white border-blue-400' : 'bg-slate-100'}`}
          />
        </div>
        <div className="flex items-center gap-2 min-w-[220px]">
          <label className="font-bold text-slate-700 whitespace-nowrap">VAT Registration No.</label>
          <input
            disabled={!isEditing}
            value={config.vat_reg_no}
            onChange={(e) => setConfig({ ...config, vat_reg_no: e.target.value })}
            className={`px-3 py-1.5 border rounded-xl ${isEditing ? 'bg-white border-blue-400' : 'bg-slate-100'}`}
          />
        </div>
      </div>

      {msg && (
        <div className="p-2.5 bg-emerald-50 border border-emerald-200 text-emerald-800 text-xs font-semibold rounded-xl flex items-center gap-1.5">
          <Check className="w-4 h-4" /> {msg}
        </div>
      )}

      <div className="bg-white rounded-2xl border border-slate-200 shadow-sm overflow-auto max-h-[480px]">
        <table className="w-full text-xs text-left">
          <thead className="bg-slate-100 text-slate-700 font-bold border-b border-slate-300 sticky top-0">
            <tr>
              <th className="py-2.5 px-3 w-14 text-center">Sr #</th>
              <th className="py-2.5 px-3">Define Classes</th>
              <th className="py-2.5 px-3 text-right">Tuition Fee</th>
              <th className="py-2.5 px-3 text-right">Discount/Subsidy</th>
              <th className="py-2.5 px-3 text-right">Admission Fee</th>
              <th className="py-2.5 px-3 text-right">Annual Exam Charges</th>
              <th className="py-2.5 px-3 text-right">Annual Science Charges</th>
              <th className="py-2.5 px-3 text-right">Late Fee Fine</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-200">
            {rows.map((r) => (
              <tr key={r.sr_no} className="hover:bg-blue-50/40">
                <td className="py-1.5 px-3 text-center font-mono font-bold text-slate-600">{r.sr_no}</td>
                <td className="p-1">
                  <input disabled={!isEditing} value={r.class_name} onChange={(e) => updateCell(r.sr_no, 'class_name', e.target.value)} className={`w-full px-2 py-1 rounded ${isEditing ? 'border border-slate-300 bg-white' : 'bg-transparent font-semibold'}`} />
                </td>
                {['tuition_fee', 'discount_subsidy', 'admission_fee', 'annual_exam_charges', 'annual_science_charges', 'late_fee_fine'].map((k) => (
                  <td key={k} className="p-1">
                    <input
                      type="number"
                      disabled={!isEditing}
                      value={r[k] ?? 0}
                      onChange={(e) => updateCell(r.sr_no, k, Number(e.target.value))}
                      className={`w-24 px-2 py-1 rounded text-right font-mono ${isEditing ? 'border border-slate-300 bg-white' : 'bg-transparent'}`}
                    />
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <div className="bg-white rounded-2xl border border-slate-200 shadow-sm p-3 flex justify-center gap-3">
        <button onClick={() => setIsEditing(true)} disabled={isEditing} className="px-6 py-2 rounded-xl text-xs font-semibold border border-slate-300 bg-slate-50 hover:bg-slate-100 disabled:opacity-50 flex items-center gap-1.5">
          <Edit3 className="w-4 h-4 text-blue-600" /> Edit
        </button>
        <button onClick={handleSave} disabled={!isEditing} className="px-6 py-2 rounded-xl text-xs font-bold bg-blue-600 hover:bg-blue-700 disabled:bg-slate-300 text-white flex items-center gap-1.5">
          <Save className="w-4 h-4" /> Save
        </button>
        <button onClick={addRow} className="px-4 py-2 rounded-xl text-xs font-semibold border border-slate-300 hover:bg-slate-50 flex items-center gap-1">
          <Plus className="w-4 h-4 text-emerald-600" /> Add Class Row
        </button>
      </div>
    </div>
  );
};

import React, { useEffect, useState } from 'react';
import { ArrowLeft, Check, Edit3, Save } from 'lucide-react';

interface DefineFormFieldsProps {
  onBack: () => void;
}

const MONTHS = [
  { en: 'March', other: 'Hamal', hasActive: true },
  { en: 'April', other: 'Saur', hasActive: true },
  { en: 'May', other: 'Jawza', hasActive: true },
  { en: 'June', other: 'Sarafau', hasActive: false },
  { en: 'July', other: 'Asad', hasActive: false },
  { en: 'August', other: 'Suubula', hasActive: false },
  { en: 'September', other: 'Mezau', hasActive: false },
  { en: 'October', other: 'Afrab', hasActive: false },
  { en: 'November', other: 'Qaus', hasActive: false },
  { en: 'December', other: 'Jadi', hasActive: false },
  { en: 'January', other: 'Oalwa', hasActive: false },
  { en: 'February', other: 'Hout', hasActive: false },
];

const COLUMNS = [
  { key: 'session_name', label: 'Define Session', width: 'w-28' },
  { key: 'level_name', label: 'Define Level', width: 'w-28' },
  { key: 'gender', label: 'Define Gender', width: 'w-24' },
  { key: 'status', label: 'Define Status', width: 'w-28' },
  { key: 'designation', label: 'Define Designation', width: 'w-36' },
  { key: 'dep_board', label: 'Define Dep./Board', width: 'w-32' },
  { key: 'medium', label: 'Medium', width: 'w-24' },
  { key: 'blood_group', label: 'Define Blood Group', width: 'w-28' },
  { key: 'religion', label: 'Define Religion', width: 'w-28' },
  { key: 'condition_val', label: 'Define Condition', width: 'w-32' },
  { key: 'last_date_of_fee', label: 'Last date of fee', width: 'w-24', type: 'number' },
  { key: 'fine_per_day', label: 'Fine per day', width: 'w-24', type: 'number' },
  { key: 'banks_copy', label: "Bank's Copy", width: 'w-28' },
  { key: 'school_copy', label: 'School/College Copy', width: 'w-32' },
  { key: 'student_copy', label: "Student's Copy", width: 'w-28' },
  { key: 'currency', label: 'Define Currency', width: 'w-24' },
  { key: 'slip_record', label: "Student's Slip Record", width: 'w-32' },
  { key: 'show_fee_status', label: 'Show fee status on bill', width: 'w-32' },
  { key: 'board_name', label: "Board's Name", width: 'w-28' },
  { key: 'school_code', label: "School's Code", width: 'w-28' },
  { key: 'student_addresses', label: "Student's Addresses", width: 'w-36' },
];

export const DefineFormFields: React.FC<DefineFormFieldsProps> = ({ onBack }) => {
  const [config, setConfig] = useState({
    bank_account_no: '',
    session_start_month: 'March',
    month_language: 'English',
  });
  const [rows, setRows] = useState<any[]>([]);
  const [isEditing, setIsEditing] = useState(false);
  const [savedMsg, setSavedMsg] = useState('');

  useEffect(() => {
    window.api.getFormFields().then((res) => {
      if (res?.config) setConfig(res.config);
      if (res?.rows) setRows(res.rows);
    });
  }, []);

  const updateCell = (srNo: number, key: string, value: any) => {
    setRows((prev) =>
      prev.map((r) => (r.sr_no === srNo ? { ...r, [key]: value } : r))
    );
  };

  const handleSave = async () => {
    await window.api.saveFormFields({ config, rows });
    setIsEditing(false);
    setSavedMsg('Form fields configuration saved successfully.');
    setTimeout(() => setSavedMsg(''), 3000);
  };

  return (
    <div className="space-y-4 min-h-full flex flex-col">
      {/* Top Bar: Define Bank Account No. */}
      <div className="bg-white rounded-2xl border border-slate-200 shadow-sm p-4 flex flex-wrap items-center justify-between gap-4">
        <div className="flex items-center gap-3 flex-1 min-w-[300px]">
          <label className="text-xs font-bold text-slate-700 whitespace-nowrap">
            Define Bank Account No.
          </label>
          <input
            type="text"
            disabled={!isEditing}
            value={config.bank_account_no}
            onChange={(e) => setConfig({ ...config, bank_account_no: e.target.value })}
            className={`flex-1 max-w-md px-3 py-1.5 text-sm border rounded-xl font-medium ${
              isEditing ? 'bg-white border-blue-400 focus:outline-none focus:ring-2 focus:ring-blue-500' : 'bg-slate-100 border-slate-200 text-slate-700'
            }`}
          />
        </div>
        {savedMsg && (
          <div className="px-3 py-1.5 bg-emerald-50 border border-emerald-200 text-emerald-700 text-xs font-semibold rounded-xl flex items-center gap-1.5">
            <Check className="w-4 h-4" /> {savedMsg}
          </div>
        )}
      </div>

      {/* Main Content: 20-Row Grid + Start Session From Panel */}
      <div className="flex-1 flex flex-col lg:flex-row gap-4 min-h-0">
        {/* Editable Grid */}
        <div className="flex-1 bg-white rounded-2xl border border-slate-200 shadow-sm overflow-auto">
          <table className="text-xs text-left border-collapse">
            <thead className="bg-slate-100 text-slate-700 font-bold sticky top-0 z-10 border-b border-slate-300">
              <tr>
                <th className="py-2.5 px-3 border-r border-slate-300 sticky left-0 bg-slate-100 z-20 w-12 text-center">
                  Sr #
                </th>
                {COLUMNS.map((col) => (
                  <th key={col.key} className="py-2.5 px-2.5 border-r border-slate-300 whitespace-nowrap">
                    {col.label}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200">
              {rows.map((row) => (
                <tr key={row.sr_no} className="hover:bg-blue-50/40">
                  <td className="py-1.5 px-3 border-r border-slate-200 sticky left-0 bg-slate-50 font-bold text-center text-slate-700">
                    {row.sr_no}
                  </td>
                  {COLUMNS.map((col) => (
                    <td key={col.key} className="p-0 border-r border-slate-200">
                      <input
                        type={col.type || 'text'}
                        disabled={!isEditing}
                        value={row[col.key] ?? ''}
                        onChange={(e) => updateCell(row.sr_no, col.key, e.target.value)}
                        className={`${col.width} px-2 py-1.5 text-xs focus:outline-none ${
                          isEditing
                            ? 'bg-white focus:bg-blue-50 text-slate-900'
                            : 'bg-transparent text-slate-600'
                        }`}
                      />
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        {/* Right Panel: Start Session From */}
        <div className="w-full lg:w-80 bg-white rounded-2xl border border-slate-200 shadow-sm p-4 shrink-0 flex flex-col justify-between overflow-y-auto">
          <div>
            <h3 className="text-xs font-bold text-center uppercase tracking-wider bg-slate-100 py-1.5 rounded-lg text-slate-700 mb-3">
              Start Session From
            </h3>
            <div className="grid grid-cols-[1fr_1fr_auto] gap-x-2 gap-y-1 text-[11px] font-semibold text-slate-500 mb-1.5 px-1">
              <span>English Month</span>
              <span>Other Language</span>
              <span></span>
            </div>
            <div className="space-y-1">
              {MONTHS.map((m) => (
                <div key={m.en} className="grid grid-cols-[1fr_1fr_54px] gap-1.5 items-center">
                  <div className={`px-2 py-1 border border-slate-200 rounded text-xs font-medium ${config.session_start_month === m.en ? 'bg-blue-50 border-blue-400 text-blue-800 font-bold' : 'bg-slate-50 text-slate-700'}`}>
                    {m.en}
                  </div>
                  <div className="px-2 py-1 border border-slate-200 rounded text-xs bg-slate-50 text-slate-600">
                    {m.other}
                  </div>
                  {m.hasActive ? (
                    <label className="flex items-center gap-1 text-[11px] font-medium text-slate-700 cursor-pointer">
                      <input
                        type="radio"
                        name="startMonth"
                        disabled={!isEditing}
                        checked={config.session_start_month === m.en}
                        onChange={() => setConfig({ ...config, session_start_month: m.en })}
                      />
                      Active
                    </label>
                  ) : (
                    <span />
                  )}
                </div>
              ))}
            </div>
          </div>

          <div className="mt-4 pt-3 border-t border-slate-200 flex items-center justify-around text-xs font-semibold">
            <label className="flex items-center gap-1.5 cursor-pointer">
              <input
                type="radio"
                name="monthLang"
                disabled={!isEditing}
                checked={config.month_language === 'English'}
                onChange={() => setConfig({ ...config, month_language: 'English' })}
              />
              English
            </label>
            <label className="flex items-center gap-1.5 cursor-pointer">
              <input
                type="radio"
                name="monthLang"
                disabled={!isEditing}
                checked={config.month_language === 'Other'}
                onChange={() => setConfig({ ...config, month_language: 'Other' })}
              />
              Other
            </label>
          </div>
        </div>
      </div>

      {/* Bottom Action Bar: Edit / Save / Back */}
      <div className="bg-white rounded-2xl border border-slate-200 shadow-sm p-3 flex items-center justify-center gap-4">
        <button
          onClick={() => setIsEditing(true)}
          disabled={isEditing}
          className="px-6 py-2 rounded-xl text-sm font-semibold border border-slate-300 bg-slate-50 hover:bg-slate-100 disabled:opacity-50 text-slate-800 flex items-center gap-2"
        >
          <Edit3 className="w-4 h-4 text-blue-600" /> Edit
        </button>
        <button
          onClick={handleSave}
          disabled={!isEditing}
          className="px-6 py-2 rounded-xl text-sm font-semibold bg-blue-600 hover:bg-blue-700 disabled:bg-slate-300 text-white flex items-center gap-2"
        >
          <Save className="w-4 h-4" /> Save
        </button>
        <button
          onClick={onBack}
          className="px-6 py-2 rounded-xl text-sm font-semibold border border-slate-300 bg-white hover:bg-slate-50 text-slate-700 flex items-center gap-2"
        >
          <ArrowLeft className="w-4 h-4" /> Back
        </button>
      </div>
    </div>
  );
};

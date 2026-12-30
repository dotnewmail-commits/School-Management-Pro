import React, { useEffect, useMemo, useState } from 'react';
import { ArrowLeft, Calendar, Download, Printer, Search, User, X } from 'lucide-react';
import { Student } from '../types';
import { useSchoolBranding } from '../components/OfficialSignature';
import { printWithTitle } from '../utils/printTitle';

interface RegisterProps {
  mode: 'admission' | 'withdrawal';
  onBack: () => void;
}

function splitDob(dob: string) {
  if (!dob) return { day: '', month: '', year: '' };
  const d = new Date(dob);
  if (isNaN(d.getTime())) return { day: '', month: '', year: '' };
  return {
    day: String(d.getDate()),
    month: d.toLocaleString('en-US', { month: 'long' }),
    year: String(d.getFullYear()),
  };
}

export const AdmissionWithdrawalRegister: React.FC<RegisterProps> = ({ mode, onBack }) => {
  const branding = useSchoolBranding();
  const [students, setStudents] = useState<Student[]>([]);
  const [selectField, setSelectField] = useState("Student's Name");
  const [searchVal, setSearchVal] = useState('');
  const [sessionFilter, setSessionFilter] = useState('2026-2027');
  useEffect(() => {
    if (branding?.session) setSessionFilter(branding.session);
  }, [branding?.session]);
  const [selected, setSelected] = useState<Student | null>(null);
  const [dateFrom, setDateFrom] = useState('');
  const [dateTo, setDateTo] = useState('');
  const [previewMode, setPreviewMode] = useState<'register' | 'date_wise' | 'family' | 'security' | null>(null);

  useEffect(() => {
    window.api.listStudents({ status: mode === 'withdrawal' ? 'All' : 'All' }).then((list) => {
      const sorted = [...list].sort((a, b) => a.admission_no - b.admission_no);
      setStudents(sorted);
      if (sorted.length > 0) setSelected(sorted[0]);
    });
  }, [mode]);

  const filtered = useMemo(() => {
    let list = students.filter((s) => {
      if (mode === 'withdrawal' && dateFrom && s.adm_date && s.adm_date < dateFrom) return false;
      if (mode === 'withdrawal' && dateTo && s.adm_date && s.adm_date > dateTo) return false;
      if (sessionFilter !== 'All' && (s.session || '') !== sessionFilter) return false;
      if (!searchVal.trim()) return true;
      const q = searchVal.trim().toLowerCase();
      switch (selectField) {
        case 'Admission No.': return String(s.admission_no) === q;
        case "Father's Name": return (s.father_name || '').toLowerCase().includes(q);
        case 'Class': return (s.class_name || '').toLowerCase().includes(q);
        case 'Mobile No.': return (s.mobile || s.home_tel || '').toLowerCase().includes(q);
        case 'NIC No.': return (s.b_form_nic || '').toLowerCase().includes(q);
        default: return s.name.toLowerCase().includes(q);
      }
    });
    if (previewMode === 'date_wise') {
      list = [...list].sort((a, b) => (a.adm_date || '').localeCompare(b.adm_date || ''));
    }
    return list;
  }, [students, mode, selectField, searchVal, sessionFilter, dateFrom, dateTo, previewMode]);

  const exportCsv = () => {
    const headers = ['Sr. No.', 'Reg. No.', 'Admission No.', 'Date of Admission', 'Name', 'Father Name', 'Home Phone', 'Address', 'Mobile', 'Religion', 'Gender', 'Admitted Class', 'Current Class', 'Section', 'Status'];
    const rows = filtered.map((s, i) => [
      i + 1, (s as any).reg_no || '', s.admission_no, s.adm_date, s.name, s.father_name,
      s.home_tel, s.address, s.mobile, s.religion, s.gender, s.adm_class || s.class_name, s.class_name, s.section, s.status,
    ]);
    const csv = [headers, ...rows].map((r) => r.map((c) => `"${String(c ?? '').replace(/"/g, '""')}"`).join(',')).join('\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${mode}_register.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  if (previewMode) {
    return (
      <div className="space-y-4 print:space-y-0">
        <style>{`@media print { @page { size: A4 landscape; margin: 8mm; } }`}</style>
        <div className="bg-white rounded-2xl border border-slate-200 p-3 flex items-center justify-between no-print">
          <button onClick={() => setPreviewMode(null)} className="px-4 py-1.5 border border-slate-300 rounded-xl text-xs font-semibold flex items-center gap-1.5 hover:bg-slate-50">
            <X className="w-4 h-4" /> Close Print Preview
          </button>
          <button onClick={() => printWithTitle(`${mode === 'withdrawal' ? 'Withdrawal' : 'Admission'} Register - ${sessionFilter}`)} className="px-5 py-1.5 bg-blue-600 hover:bg-blue-700 text-white rounded-xl text-xs font-bold flex items-center gap-1.5">
            <Printer className="w-4 h-4" /> Print Now (A4 Landscape)
          </button>
        </div>

        <div className="print-sheet bg-white max-w-[1100px] mx-auto p-6 border border-slate-300 text-black text-xs">
          <div className="flex items-start gap-4 pb-2 mb-3">
            <img src="/api/asset/mono.jpg" alt="Logo" className="w-12 h-12 object-contain" onError={(e) => { (e.target as HTMLImageElement).style.display = 'none'; }} />
            <div className="flex-1 text-center">
              <div className="text-base font-bold">{branding?.school_name || 'Native School for Girls High School'}</div>
              <div className="text-[11px]">{branding?.address || '34-I, A-2 Township, Lahore.'}</div>
              <div className="text-[10px]">Phone: {branding?.phone || '04236303206'}</div>
              <div className="text-xs font-bold italic mt-1">
                {previewMode === 'date_wise' && 'ADMISSION REGISTER admission date wise'}
                {previewMode === 'register' && (mode === 'withdrawal' ? 'WITHDRAWAL REGISTER' : 'ADMISSION REGISTER')}
                {previewMode === 'family' && 'ADMISSION REGISTER (Family No. Wise)'}
                {previewMode === 'security' && 'SECURITY FEE LIST'}
              </div>
            </div>
            <div className="text-right text-[10px]">
              <div className="font-bold">Page 1</div>
              <div>{new Date().toLocaleDateString('en-US', { month: 'long', day: 'numeric', year: 'numeric' })}</div>
            </div>
          </div>

          <table className="w-full border-collapse border border-black text-[10px]">
            <thead className="bg-slate-100">
              <tr>
                <th className="border border-black p-1">Sr. No.</th>
                <th className="border border-black p-1">Reg. No.</th>
                <th className="border border-black p-1">Date of Adm</th>
                <th className="border border-black p-1">Admission No.</th>
                <th className="border border-black p-1 text-left">Name of Students</th>
                <th className="border border-black p-1">Date of Birth</th>
                <th className="border border-black p-1 text-left">Father's Name</th>
                <th className="border border-black p-1">Home Phone #</th>
                <th className="border border-black p-1 text-left">Address</th>
                <th className="border border-black p-1">Religion</th>
                <th className="border border-black p-1">Gender</th>
                <th className="border border-black p-1">Admitted Class</th>
                <th className="border border-black p-1">Drawn from class</th>
                <th className="border border-black p-1">Date of withdrawn</th>
                <th className="border border-black p-1">Remarks & Fee</th>
              </tr>
            </thead>
            <tbody>
              {filtered.map((s, idx) => (
                <tr key={s.id}>
                  <td className="border border-black p-1 text-center">{idx + 1}</td>
                  <td className="border border-black p-1 text-center">{(s as any).reg_no || ''}</td>
                  <td className="border border-black p-1 text-center">{s.adm_date || '/ / : :'}</td>
                  <td className="border border-black p-1 text-center font-mono">{s.admission_no}</td>
                  <td className="border border-black p-1 font-semibold">{s.name}</td>
                  <td className="border border-black p-1 text-center">{s.dob || ''}</td>
                  <td className="border border-black p-1">{s.father_name}</td>
                  <td className="border border-black p-1 font-mono">{s.mobile || s.home_tel || ''}</td>
                  <td className="border border-black p-1">{s.address}</td>
                  <td className="border border-black p-1 text-center">{s.religion}</td>
                  <td className="border border-black p-1 text-center">{s.gender}</td>
                  <td className="border border-black p-1 text-center">{s.adm_class || ''}</td>
                  <td className="border border-black p-1 text-center">{s.class_name}</td>
                  <td className="border border-black p-1 text-center">{s.status === 'Left' ? s.adm_date || '/ /' : '/ / : :'}</td>
                  <td className="border border-black p-1 text-center">{s.status} {s.monthly_fee ? `Rs.${s.monthly_fee}` : ''}</td>
                </tr>
              ))}
            </tbody>
          </table>

          <div className="mt-4 flex justify-between font-bold text-xs">
            <span>Total Students: {filtered.length}</span>
            <span className="pr-8">Principal's Signature</span>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-3 h-full flex flex-col print:h-auto print:block">
      <style>{`@media print { @page { size: A4 landscape; margin: 8mm; } }`}</style>
      <div className="hidden print:block text-center border-b-2 border-black pb-2 mb-2 text-black">
        <div className="text-base font-extrabold uppercase">{branding?.school_name || 'School Management Pro'}</div>
        {branding?.address && <div className="text-[11px]">{branding.address}</div>}
        <div className="text-xs font-bold mt-0.5">{mode === 'withdrawal' ? 'WITHDRAWAL REGISTER' : 'ADMISSION REGISTER'} ({sessionFilter}) — Total: {filtered.length}</div>
      </div>
      {/* Top Bar */}
      <div className="bg-white rounded-2xl border border-slate-200 shadow-sm p-4 flex flex-wrap items-center justify-between gap-4 no-print">
        <div className="space-y-2 flex-1">
          <h1 className="text-xl font-bold text-slate-900">
            {mode === 'withdrawal' ? 'WITHDRAWAL REGISTER' : 'ADMISSION REGISTER'}
          </h1>
          <div className="flex flex-wrap items-center gap-2 text-xs">
            <select value={selectField} onChange={(e) => setSelectField(e.target.value)} className="px-2.5 py-1.5 border border-slate-300 rounded-lg bg-white font-semibold">
              {["Student's Name", 'Admission No.', "Father's Name", 'Class', 'Mobile No.', 'NIC No.'].map((f) => (
                <option key={f} value={f}>{f}</option>
              ))}
            </select>
            <input
              type="text"
              value={searchVal}
              onChange={(e) => setSearchVal(e.target.value)}
              placeholder={`Search ${selectField}...`}
              className="px-3 py-1.5 border border-slate-300 rounded-lg w-48"
            />
            <span className="font-semibold text-slate-600">Session</span>
            <select value={sessionFilter} onChange={(e) => setSessionFilter(e.target.value)} className="px-2.5 py-1.5 border border-slate-300 rounded-lg bg-white">
              <option value="2026-2027">2026-2027</option>
              <option value="All">All Sessions</option>
            </select>
            <button onClick={() => { setSearchVal(''); setSessionFilter('All'); }} className="px-3 py-1.5 border border-slate-300 rounded-lg hover:bg-slate-50 font-semibold">
              All
            </button>
          </div>
        </div>

        {/* Action Buttons + Photo Box */}
        <div className="flex items-center gap-3">
          <div className="grid grid-cols-2 gap-1.5 text-xs">
            <button onClick={() => setPreviewMode('register')} className="px-3 py-1.5 bg-blue-600 hover:bg-blue-700 text-white rounded-xl font-semibold flex items-center gap-1">
              <Printer className="w-3.5 h-3.5" /> Print Preview
            </button>
            <button onClick={onBack} className="px-3 py-1.5 border border-slate-300 hover:bg-slate-50 rounded-xl font-semibold flex items-center justify-center gap-1">
              <ArrowLeft className="w-3.5 h-3.5" /> Back
            </button>
            <button onClick={exportCsv} className="px-3 py-1.5 bg-emerald-600 hover:bg-emerald-700 text-white rounded-xl font-semibold flex items-center gap-1">
              <Download className="w-3.5 h-3.5" /> Export to Excel
            </button>
            {mode === 'admission' && (
              <>
                <button onClick={() => setPreviewMode('family')} className="px-3 py-1.5 border border-slate-300 hover:bg-slate-50 rounded-xl font-semibold">
                  Family No. wise
                </button>
                <button onClick={() => setPreviewMode('security')} className="px-3 py-1.5 border border-slate-300 hover:bg-slate-50 rounded-xl font-semibold col-span-2">
                  Security List
                </button>
              </>
            )}
          </div>

          <div className="w-20 h-24 border border-slate-300 rounded-xl bg-slate-50 flex items-center justify-center overflow-hidden shrink-0">
            {selected ? (
              <img src={`/api/photo/${selected.admission_no}`} alt="" className="w-full h-full object-cover" onError={(e) => { (e.target as HTMLImageElement).style.display = 'none'; }} />
            ) : (
              <User className="w-8 h-8 text-slate-300" />
            )}
          </div>
        </div>
      </div>

      {/* Main Grid */}
      <div className="flex-1 bg-white rounded-2xl border border-slate-200 shadow-sm overflow-auto print:overflow-visible print:border-0 print:rounded-none print:shadow-none">
        <table className="w-full text-[11px] text-left whitespace-nowrap print:whitespace-normal print:text-[9px] print:border-collapse print:border print:border-black">
          <thead className="bg-slate-100 text-slate-700 uppercase border-b border-slate-300 sticky top-0 print:static">
            <tr>
              <th className="py-2 px-2.5">Sr. No.</th>
              <th className="py-2 px-2.5">Reg. No.</th>
              <th className="py-2 px-2.5">Admission No.</th>
              <th className="py-2 px-2.5">Date of Admission</th>
              {mode === 'withdrawal' && <th className="py-2 px-2.5">Date of withdrawn</th>}
              <th className="py-2 px-2.5">Name</th>
              <th className="py-2 px-2.5">Day</th>
              <th className="py-2 px-2.5">Month</th>
              <th className="py-2 px-2.5">Year</th>
              <th className="py-2 px-2.5">Father's Name</th>
              <th className="py-2 px-2.5">Home Phone#</th>
              <th className="py-2 px-2.5">Home Address</th>
              <th className="py-2 px-2.5">Mobile No.</th>
              <th className="py-2 px-2.5">Religion</th>
              <th className="py-2 px-2.5">Gender</th>
              <th className="py-2 px-2.5">Class to which admitted</th>
              <th className="py-2 px-2.5">Section</th>
              <th className="py-2 px-2.5">Status</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {filtered.map((s, idx) => {
              const dob = splitDob(s.dob);
              return (
                <tr
                  key={s.id}
                  onClick={() => setSelected(s)}
                  className={`cursor-pointer hover:bg-blue-50/40 ${selected?.id === s.id ? 'bg-blue-100/60' : ''}`}
                >
                  <td className="py-1.5 px-2.5 font-mono">{idx + 1}</td>
                  <td className="py-1.5 px-2.5">{(s as any).reg_no || ''}</td>
                  <td className="py-1.5 px-2.5 font-mono font-bold text-blue-700">{s.admission_no}</td>
                  <td className="py-1.5 px-2.5">{s.adm_date || '/ /'}</td>
                  {mode === 'withdrawal' && <td className="py-1.5 px-2.5">{s.status === 'Left' ? s.adm_date : '/ /'}</td>}
                  <td className="py-1.5 px-2.5 font-semibold text-slate-900">{s.name}</td>
                  <td className="py-1.5 px-2.5">{dob.day}</td>
                  <td className="py-1.5 px-2.5">{dob.month}</td>
                  <td className="py-1.5 px-2.5">{dob.year}</td>
                  <td className="py-1.5 px-2.5 text-slate-700">{s.father_name}</td>
                  <td className="py-1.5 px-2.5 font-mono">{s.home_tel || s.mobile || '-'}</td>
                  <td className="py-1.5 px-2.5 max-w-[180px] truncate">{s.address}</td>
                  <td className="py-1.5 px-2.5 font-mono">{s.mobile || '-'}</td>
                  <td className="py-1.5 px-2.5">{s.religion}</td>
                  <td className="py-1.5 px-2.5">{s.gender}</td>
                  <td className="py-1.5 px-2.5">{s.adm_class || s.class_name}</td>
                  <td className="py-1.5 px-2.5">{s.section}</td>
                  <td className="py-1.5 px-2.5">{s.status}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>

      {/* Bottom Bar */}
      <div className="bg-white rounded-2xl border border-slate-200 shadow-sm p-3 flex flex-wrap items-center justify-between gap-3 text-xs no-print">
        {mode === 'admission' ? (
          <div className="flex items-center gap-3 w-full justify-center">
            <button onClick={() => setPreviewMode('date_wise')} className="px-5 py-2 bg-slate-900 hover:bg-slate-800 text-white rounded-xl font-semibold flex items-center gap-2">
              <Calendar className="w-4 h-4 text-blue-400" /> Print admission date wise
            </button>
          </div>
        ) : (
          <div className="flex flex-wrap items-center gap-3">
            <span className="font-semibold text-slate-700">Search withdrawn students from</span>
            <input type="date" value={dateFrom} onChange={(e) => setDateFrom(e.target.value)} className="px-2.5 py-1 border border-slate-300 rounded-lg" />
            <span className="font-semibold text-slate-700">To</span>
            <input type="date" value={dateTo} onChange={(e) => setDateTo(e.target.value)} className="px-2.5 py-1 border border-slate-300 rounded-lg" />
            <button onClick={() => setPreviewMode('register')} className="px-3 py-1.5 bg-blue-600 text-white rounded-lg font-semibold flex items-center gap-1">
              <Search className="w-3.5 h-3.5" /> Print Filtered
            </button>
          </div>
        )}
      </div>
    </div>
  );
};

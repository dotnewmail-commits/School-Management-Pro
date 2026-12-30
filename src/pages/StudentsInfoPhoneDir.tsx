import React, { useEffect, useMemo, useState } from 'react';
import { ArrowLeft, Download, Printer, User, X } from 'lucide-react';
import { ClassSection, Student } from '../types';
import { useSchoolBranding } from '../components/OfficialSignature';
import { printWithTitle } from '../utils/printTitle';

interface Props {
  onBack: () => void;
}

export const StudentsInfoPhoneDir: React.FC<Props> = ({ onBack }) => {
  const branding = useSchoolBranding();
  const [students, setStudents] = useState<Student[]>([]);
  const [classes, setClasses] = useState<ClassSection[]>([]);
  const [bformFilter, setBformFilter] = useState<'all' | 'submitted' | 'not_submitted'>('all');
  const [nameFilter, setNameFilter] = useState('');
  const [occFilter, setOccFilter] = useState('All');
  const [classFilter, setClassFilter] = useState('All');
  const [addressFilter, setAddressFilter] = useState('');
  const [statusMode, setStatusMode] = useState<'Active' | 'Left' | 'All'>('Active');
  const [selected, setSelected] = useState<Student | null>(null);
  const [printMode, setPrintMode] = useState<'class_wise' | 'occupation_wise' | 'directory' | null>(null);

  useEffect(() => {
    Promise.all([
      window.api.listStudents({ status: statusMode }),
      window.api.listClasses(),
    ]).then(([st, cls]) => {
      setStudents(st);
      setClasses(cls);
      if (st.length > 0) setSelected(st[0]);
    });
  }, [statusMode]);

  const uniqueClasses = Array.from(new Set(classes.map((c) => c.class_name))).sort();
  const uniqueOccs = Array.from(new Set(students.map((s) => s.occupation).filter(Boolean))).sort();

  const filtered = useMemo(() => {
    return students.filter((s) => {
      if (bformFilter === 'submitted' && !s.b_form_nic) return false;
      if (bformFilter === 'not_submitted' && s.b_form_nic) return false;
      if (nameFilter && !s.name.toLowerCase().includes(nameFilter.toLowerCase())) return false;
      if (occFilter !== 'All' && s.occupation !== occFilter) return false;
      if (classFilter !== 'All' && s.class_name !== classFilter) return false;
      if (addressFilter && !(s.address || '').toLowerCase().includes(addressFilter.toLowerCase())) return false;
      return true;
    });
  }, [students, bformFilter, nameFilter, occFilter, classFilter, addressFilter]);

  const maleCount = filtered.filter((s) => (s.gender || '').toLowerCase() === 'male').length;
  const femaleCount = filtered.filter((s) => (s.gender || '').toLowerCase() === 'female').length;

  const exportCsv = () => {
    const headers = ['Sr#', 'Adm No.', 'Class', 'Student Name', 'Gender', 'Father Name', 'Phone No.', 'Mother Mobile', 'NIC', 'Occupation', 'Address'];
    const rows = filtered.map((s, i) => [i + 1, s.admission_no, `${s.class_name} ${s.section}`, s.name, s.gender, s.father_name, s.mobile || s.home_tel, s.mother_mobile, s.b_form_nic, s.occupation, s.address]);
    const csv = [headers, ...rows].map((r) => r.map((c) => `"${String(c ?? '').replace(/"/g, '""')}"`).join(',')).join('\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url; a.download = 'phone_directory.csv'; a.click(); URL.revokeObjectURL(url);
  };

  if (printMode) {
    return (
      <div className="space-y-4 print:space-y-0">
        <style>{`@media print { @page { size: A4 landscape; margin: 8mm; } }`}</style>
        <div className="bg-white rounded-2xl border p-3 flex justify-between no-print">
          <button onClick={() => setPrintMode(null)} className="px-4 py-1.5 border rounded-xl text-xs font-semibold flex items-center gap-1"><X className="w-4 h-4" /> Close Preview</button>
          <button onClick={() => printWithTitle(`Phone Directory - ${printMode}`)} className="px-5 py-1.5 bg-blue-600 text-white rounded-xl text-xs font-bold flex items-center gap-1.5"><Printer className="w-4 h-4" /> Print Directory</button>
        </div>

        <div className="print-sheet bg-white max-w-[1000px] mx-auto p-6 border text-black text-xs">
          <div className="flex items-start gap-4 pb-2 mb-2">
            <img src="/api/asset/mono.jpg" alt="Logo" className="w-12 h-12 object-contain" onError={(e) => { (e.target as HTMLImageElement).style.display = 'none'; }} />
            <div className="flex-1 text-center">
              <div className="text-base font-bold">{branding?.school_name || 'Native School for Girls High School'}</div>
              <div className="text-[11px]">{branding?.address || '34-I, A-2 Township, Lahore.'} &bull; Phone: {branding?.phone || '04236303206'}</div>
              <div className="text-xs font-bold mt-1">
                {printMode === 'class_wise' && `Phone directory class wise: ${branding?.session || '2026-2027'}`}
                {printMode === 'occupation_wise' && `Phone directory occupation wise: ${branding?.session || '2026-2027'}`}
                {printMode === 'directory' && `Phone directory: ${branding?.session || '2026-2027'}`}
              </div>
            </div>
          </div>

          <table className="w-full border-collapse border border-black text-[10px]">
            <thead className="bg-slate-100">
              <tr>
                <th className="border border-black p-1">Sr #</th>
                <th className="border border-black p-1">Adm. No.</th>
                <th className="border border-black p-1">Class</th>
                <th className="border border-black p-1 text-left">Student's Name</th>
                <th className="border border-black p-1 text-left">Father's Name</th>
                <th className="border border-black p-1">Occupation</th>
                <th className="border border-black p-1">Emergency</th>
                <th className="border border-black p-1">Father's No.</th>
                <th className="border border-black p-1">Mother's No.</th>
              </tr>
            </thead>
            <tbody>
              {filtered.map((s, idx) => (
                <tr key={s.id}>
                  <td className="border border-black p-1 text-center">{idx + 1}</td>
                  <td className="border border-black p-1 text-center font-mono">{s.admission_no}</td>
                  <td className="border border-black p-1 text-center">{s.class_name} {s.section}</td>
                  <td className="border border-black p-1 font-semibold">{s.name}</td>
                  <td className="border border-black p-1">{s.father_name}</td>
                  <td className="border border-black p-1">{s.occupation}</td>
                  <td className="border border-black p-1 font-mono">{(s as any).emergency_mobile || s.mobile || ''}</td>
                  <td className="border border-black p-1 font-mono">{s.mobile || ''}</td>
                  <td className="border border-black p-1 font-mono">{s.mother_mobile || ''}</td>
                </tr>
              ))}
            </tbody>
          </table>

          <div className="mt-3 flex justify-between font-bold text-xs">
            <span className="bg-black text-white px-2 py-0.5">Total: {filtered.length}</span>
            <span>Issued Date & time: {new Date().toLocaleString()}</span>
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
        <div className="text-xs font-bold mt-0.5">Students Information &amp; Phone Directory — Total: {filtered.length} (Male: {maleCount}, Female: {femaleCount})</div>
      </div>
      <div className="bg-white rounded-2xl border border-slate-200 shadow-sm p-4 space-y-3 no-print">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-4 text-xs font-semibold">
            <label className="flex items-center gap-1"><input type="radio" checked={bformFilter === 'submitted'} onChange={() => setBformFilter('submitted')} /> Submit B. Form</label>
            <label className="flex items-center gap-1"><input type="radio" checked={bformFilter === 'not_submitted'} onChange={() => setBformFilter('not_submitted')} /> Not Submit B. Form</label>
            <label className="flex items-center gap-1"><input type="radio" checked={bformFilter === 'all'} onChange={() => setBformFilter('all')} /> All</label>
          </div>
          <h1 className="text-lg font-bold text-slate-900">Students Information List</h1>
          <div className="flex items-center gap-3 text-xs font-semibold">
            <label className="flex items-center gap-1"><input type="radio" checked={statusMode === 'Active'} onChange={() => setStatusMode('Active')} /> Active</label>
            <label className="flex items-center gap-1"><input type="radio" checked={statusMode === 'Left'} onChange={() => setStatusMode('Left')} /> Non active</label>
            <label className="flex items-center gap-1"><input type="radio" checked={statusMode === 'All'} onChange={() => setStatusMode('All')} /> Both</label>
            <button onClick={onBack} className="px-3 py-1.5 border rounded-xl flex items-center gap-1 hover:bg-slate-50"><ArrowLeft className="w-3.5 h-3.5" /> Back</button>
          </div>
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-5 gap-2 text-xs items-center">
          <input value={nameFilter} onChange={(e) => setNameFilter(e.target.value)} placeholder="Enter Name..." className="px-2.5 py-1.5 border rounded-lg" />
          <select value={occFilter} onChange={(e) => setOccFilter(e.target.value)} className="px-2 py-1.5 border rounded-lg bg-white">
            <option value="All">Occupation (All)</option>
            {uniqueOccs.map((o) => <option key={o} value={o}>{o}</option>)}
          </select>
          <select value={classFilter} onChange={(e) => setClassFilter(e.target.value)} className="px-2 py-1.5 border rounded-lg bg-white">
            <option value="All">Select class (All)</option>
            {uniqueClasses.map((c) => <option key={c} value={c}>{c}</option>)}
          </select>
          <input value={addressFilter} onChange={(e) => setAddressFilter(e.target.value)} placeholder="Home Address..." className="px-2.5 py-1.5 border rounded-lg" />
          <div className="flex justify-end">
            <div className="w-10 h-10 border rounded-lg overflow-hidden bg-slate-50 flex items-center justify-center">
              {selected ? <img src={`/api/photo/${selected.admission_no}`} alt="" className="w-full h-full object-cover" onError={(e) => { (e.target as HTMLImageElement).style.display = 'none'; }} /> : <User className="w-5 h-5 text-slate-300" />}
            </div>
          </div>
        </div>
      </div>

      <div className="flex-1 bg-white rounded-2xl border border-slate-200 shadow-sm overflow-auto print:overflow-visible print:border-0 print:rounded-none print:shadow-none">
        <table className="w-full text-[11px] text-left whitespace-nowrap print:whitespace-normal print:text-[9.5px] print:border-collapse print:border print:border-black">
          <thead className="bg-slate-100 text-slate-700 uppercase border-b sticky top-0 print:static">
            <tr>
              <th className="py-2 px-2.5">Sr #</th>
              <th className="py-2 px-2.5">Adm No.</th>
              <th className="py-2 px-2.5">Current Class</th>
              <th className="py-2 px-2.5">Student Name</th>
              <th className="py-2 px-2.5">Gender</th>
              <th className="py-2 px-2.5">Father's Name</th>
              <th className="py-2 px-2.5">Phone No.</th>
              <th className="py-2 px-2.5">B. Form / CNIC</th>
              <th className="py-2 px-2.5">Occupation</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {filtered.map((s, idx) => (
              <tr key={s.id} onClick={() => setSelected(s)} className={`cursor-pointer hover:bg-blue-50/40 ${selected?.id === s.id ? 'bg-blue-100/60' : ''}`}>
                <td className="py-1.5 px-2.5 font-mono">{idx + 1}</td>
                <td className="py-1.5 px-2.5 font-mono font-bold text-blue-700">{s.admission_no}</td>
                <td className="py-1.5 px-2.5">{s.class_name} {s.section}</td>
                <td className="py-1.5 px-2.5 font-semibold">{s.name}</td>
                <td className="py-1.5 px-2.5">{s.gender}</td>
                <td className="py-1.5 px-2.5">{s.father_name}</td>
                <td className="py-1.5 px-2.5 font-mono">{s.mobile || s.home_tel || '-'}</td>
                <td className="py-1.5 px-2.5 font-mono">{s.b_form_nic || '-'}</td>
                <td className="py-1.5 px-2.5">{s.occupation || '-'}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <div className="bg-white rounded-2xl border border-slate-200 shadow-sm p-3 flex flex-wrap items-center justify-between gap-2 text-xs no-print">
        <div className="flex items-center gap-3 font-bold">
          <span>Total: <span className="text-blue-700">{filtered.length}</span></span>
          <span>Male: <span className="text-blue-700">{maleCount}</span></span>
          <span>Female: <span className="text-pink-600">{femaleCount}</span></span>
        </div>
        <div className="flex flex-wrap gap-1.5">
          <button onClick={() => setPrintMode('class_wise')} className="px-3 py-1.5 bg-blue-600 text-white rounded-xl font-semibold">Print phone directory class wise</button>
          <button onClick={() => setPrintMode('occupation_wise')} className="px-3 py-1.5 border rounded-xl font-semibold hover:bg-slate-50">Print phone directory occupation wise</button>
          <button onClick={() => setPrintMode('directory')} className="px-3 py-1.5 border rounded-xl font-semibold hover:bg-slate-50">Print phone directory</button>
          <button onClick={exportCsv} className="px-3 py-1.5 bg-emerald-600 text-white rounded-xl font-semibold flex items-center gap-1"><Download className="w-3.5 h-3.5" /> Export to CSV</button>
        </div>
      </div>
    </div>
  );
};

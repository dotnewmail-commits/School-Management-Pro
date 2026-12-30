import React, { useEffect, useState } from 'react';
import { ArrowLeft, Printer, User, X } from 'lucide-react';
import { ClassSection, Student } from '../types';
import { buildStudentDocTitle, printWithTitle } from '../utils/printTitle';

interface Props {
  onBack: () => void;
}

const CARD_THEMES = [
  { id: 'Sample1', header: 'bg-blue-900 text-white', border: 'border-blue-900' },
  { id: 'Sample2', header: 'bg-emerald-800 text-white', border: 'border-emerald-800' },
  { id: 'Sample3', header: 'bg-purple-900 text-white', border: 'border-purple-900' },
  { id: 'Sample4', header: 'bg-rose-900 text-white', border: 'border-rose-900' },
  { id: 'Sample5', header: 'bg-slate-900 text-white', border: 'border-slate-900' },
  { id: 'Sample6', header: 'bg-amber-800 text-white', border: 'border-amber-800' },
  { id: 'Sample7', header: 'bg-teal-800 text-white', border: 'border-teal-800' },
  { id: 'Sample8', header: 'bg-indigo-900 text-white', border: 'border-indigo-900' },
];

export const StudentIdCards: React.FC<Props> = ({ onBack }) => {
  const [students, setStudents] = useState<Student[]>([]);
  const [classes, setClasses] = useState<ClassSection[]>([]);
  const [admFilter, setAdmFilter] = useState('');
  const [classFilter, setClassFilter] = useState('All');
  const [selectedIds, setSelectedIds] = useState<Record<number, boolean>>({});
  const [theme, setTheme] = useState(CARD_THEMES[0]);
  const [validTill, setValidTill] = useState('2027-03-31');
  const [previewOpen, setPreviewOpen] = useState(false);

  useEffect(() => {
    Promise.all([
      window.api.listStudents({ status: 'Active' }),
      window.api.listClasses(),
    ]).then(([st, cls]) => {
      setStudents(st);
      setClasses(cls);
    });
  }, []);

  const uniqueClasses = Array.from(new Set(classes.map((c) => c.class_name))).sort();
  const filtered = students.filter((s) => {
    if (admFilter && String(s.admission_no) !== admFilter.trim()) return false;
    if (classFilter !== 'All' && s.class_name !== classFilter) return false;
    return true;
  });

  const toPrint = filtered.filter((s) => selectedIds[s.id]);
  const cardsList = toPrint.length > 0 ? toPrint : filtered.slice(0, 8);

  if (previewOpen) {
    return (
      <div className="space-y-4 print:space-y-0">
        <style>{`@media print { @page { size: A4 portrait; margin: 8mm; } }`}</style>
        <div className="bg-white rounded-2xl border p-3 flex justify-between no-print">
          <button onClick={() => setPreviewOpen(false)} className="px-4 py-1.5 border rounded-xl text-xs font-semibold flex items-center gap-1"><X className="w-4 h-4" /> Close Preview</button>
          <button
            onClick={() =>
              printWithTitle(
                cardsList.length === 1
                  ? buildStudentDocTitle(cardsList[0], 'Student ID Card')
                  : `Student ID Cards - ${classFilter || 'All'}`
              )
            }
            className="px-5 py-1.5 bg-blue-600 text-white rounded-xl text-xs font-bold flex items-center gap-1.5"
          ><Printer className="w-4 h-4" /> Print Cards ({cardsList.length})</button>
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 max-w-[760px] mx-auto">
          {cardsList.map((s) => (
            <div key={s.id} className={`border-2 ${theme.border} rounded-xl overflow-hidden bg-white shadow-sm break-inside-avoid`}>
              <div className={`${theme.header} p-2.5 text-center`}>
                <div className="text-xs font-bold uppercase">Native School for Girls High School</div>
                <div className="text-[10px] opacity-90">34-I, A-2 Township, Lahore. &bull; Session 2026-2027</div>
              </div>
              <div className="p-3 flex gap-3 items-center">
                <div className="w-16 h-20 border rounded-lg overflow-hidden bg-slate-100 flex items-center justify-center shrink-0">
                  <img src={`/api/photo/${s.admission_no}`} alt="" className="w-full h-full object-cover" onError={(e) => { (e.target as HTMLImageElement).style.display = 'none'; }} />
                </div>
                <div className="text-[11px] space-y-0.5">
                  <div className="font-bold text-slate-900 text-xs">{s.name}</div>
                  <div className="text-slate-600">S/D/O: {s.father_name}</div>
                  <div className="font-semibold">Class: {s.class_name} ({s.section})</div>
                  <div className="font-mono font-bold text-blue-700">Adm #: {s.admission_no}</div>
                  <div className="text-[10px] text-slate-500">Ph: {s.mobile || s.home_tel || '-'}</div>
                </div>
              </div>
              <div className="bg-slate-50 px-3 py-1.5 border-t flex justify-between text-[10px] text-slate-600">
                <span>Valid Till: {validTill}</span>
                <span className="font-bold text-slate-800">Principal</span>
              </div>
            </div>
          ))}
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-4 h-full flex flex-col print:h-auto print:block">
      <div className="bg-white rounded-2xl border p-4 flex flex-wrap items-center justify-between gap-3 no-print">
        <div>
          <h1 className="text-lg font-bold text-slate-900">STUDENT ID CARD — Students Cards</h1>
          <p className="text-xs text-slate-500">Select students and card background template to print</p>
        </div>
        <div className="flex items-center gap-2 text-xs">
          <input value={admFilter} onChange={(e) => setAdmFilter(e.target.value)} placeholder="Admission No." className="px-2.5 py-1.5 border rounded-lg w-28" />
          <select value={classFilter} onChange={(e) => setClassFilter(e.target.value)} className="px-2.5 py-1.5 border rounded-lg bg-white">
            <option value="All">All Classes</option>
            {uniqueClasses.map((c) => <option key={c} value={c}>{c}</option>)}
          </select>
          <input type="date" value={validTill} onChange={(e) => setValidTill(e.target.value)} className="px-2.5 py-1.5 border rounded-lg" />
          <button onClick={onBack} className="px-3.5 py-1.5 border rounded-xl font-semibold flex items-center gap-1"><ArrowLeft className="w-3.5 h-3.5" /> Back</button>
        </div>
      </div>

      <div className="flex-1 grid grid-cols-1 lg:grid-cols-4 gap-4 min-h-0 print:block">
        <div className="lg:col-span-3 bg-white rounded-2xl border overflow-auto print:overflow-visible print:border-0">
          <table className="w-full text-xs text-left">
            <thead className="bg-slate-100 uppercase border-b sticky top-0 print:static">
              <tr>
                <th className="py-2 px-3">Adm No.</th>
                <th className="py-2 px-3">Student's Name</th>
                <th className="py-2 px-3">Father's Name</th>
                <th className="py-2 px-3 text-center no-print">Print</th>
                <th className="py-2 px-3">Class</th>
                <th className="py-2 px-3">Address</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {filtered.map((s) => (
                <tr key={s.id} className="hover:bg-blue-50/40">
                  <td className="py-1.5 px-3 font-mono font-bold text-blue-700">{s.admission_no}</td>
                  <td className="py-1.5 px-3 font-semibold">{s.name}</td>
                  <td className="py-1.5 px-3 text-slate-600">{s.father_name}</td>
                  <td className="py-1.5 px-3 text-center no-print">
                    <input type="checkbox" checked={!!selectedIds[s.id]} onChange={(e) => setSelectedIds({ ...selectedIds, [s.id]: e.target.checked })} />
                  </td>
                  <td className="py-1.5 px-3">{s.class_name}</td>
                  <td className="py-1.5 px-3 max-w-[200px] truncate text-slate-500">{s.address}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        <div className="bg-white rounded-2xl border p-4 flex flex-col justify-between no-print">
          <div className="space-y-3">
            <div className="text-xs font-bold text-center text-slate-700">Select card background</div>
            <div className="grid grid-cols-2 gap-1.5">
              {CARD_THEMES.map((t) => (
                <button key={t.id} onClick={() => setTheme(t)} className={`py-1.5 rounded-lg text-xs font-semibold border ${theme.id === t.id ? `${t.header} border-transparent` : 'bg-slate-50 text-slate-700 hover:bg-slate-100'}`}>
                  {t.id}
                </button>
              ))}
            </div>
          </div>
          <div className="space-y-2 pt-4">
            <button onClick={() => setPreviewOpen(true)} className="w-full py-2.5 bg-blue-600 hover:bg-blue-700 text-white rounded-xl text-xs font-bold flex items-center justify-center gap-1.5">
              <Printer className="w-4 h-4" /> Print ({toPrint.length || 'Top 8'})
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};

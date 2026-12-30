import React, { useEffect, useRef, useState } from 'react';
import { ArrowLeft, Camera, Printer, User } from 'lucide-react';
import { ClassSection, Student } from '../types';
import { useSchoolBranding } from '../components/OfficialSignature';
import { printWithTitle } from '../utils/printTitle';

interface StudentPicturesProps {
  onBack: () => void;
}

export const StudentPictures: React.FC<StudentPicturesProps> = ({ onBack }) => {
  const branding = useSchoolBranding();
  const [students, setStudents] = useState<Student[]>([]);
  const [classes, setClasses] = useState<ClassSection[]>([]);
  const [admFilter, setAdmFilter] = useState('');
  const [nameFilter, setNameFilter] = useState('');
  const [classFilter, setClassFilter] = useState('All');
  const [sectionFilter, setSectionFilter] = useState('All');
  const [statusMode, setStatusMode] = useState<'Active' | 'Inactive' | 'All'>('Active');
  const [selected, setSelected] = useState<Student | null>(null);
  const [selectedIds, setSelectedIds] = useState<Record<number, boolean>>({});
  const [imgVersion, setImgVersion] = useState(0);
  const fileRef = useRef<HTMLInputElement>(null);

  const loadData = async () => {
    const [list, cls] = await Promise.all([
      window.api.listStudents({
        search: admFilter || nameFilter,
        class_name: classFilter,
        section: sectionFilter,
        status: statusMode === 'Active' ? 'Active' : statusMode === 'All' ? 'All' : 'Left',
      }),
      window.api.listClasses(),
    ]);
    setStudents(list);
    setClasses(cls);
    if (!selected && list.length > 0) setSelected(list[0]);
  };

  useEffect(() => {
    loadData();
  }, [admFilter, nameFilter, classFilter, sectionFilter, statusMode]);

  const uniqueClasses = Array.from(new Set(classes.map((c) => c.class_name))).sort();
  const missingPhotosCount = students.filter((s) => !s.photo_path).length;

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file || !selected) return;
    const reader = new FileReader();
    reader.onload = async () => {
      const dataUrl = String(reader.result || '');
      await window.api.saveStudentPhoto({ admission_no: selected.admission_no, dataUrl });
      setImgVersion((v) => v + 1);
      loadData();
    };
    reader.readAsDataURL(file);
  };

  const photoSrc = (s: Student) => `/api/photo/${s.admission_no}?v=${imgVersion}`;

  return (
    <div className="space-y-4 h-full flex flex-col print:h-auto print:block">
      <style>{`@media print { @page { size: A4 landscape; margin: 8mm; } }`}</style>
      <div className="hidden print:block text-center border-b-2 border-black pb-2 mb-2 text-black">
        <div className="text-base font-extrabold uppercase">{branding?.school_name || 'School Management Pro'}</div>
        {branding?.address && <div className="text-[11px]">{branding.address}</div>}
        <div className="text-xs font-bold mt-0.5">Student Name List ({statusMode} Students — Total: {students.length})</div>
      </div>
      <div className="bg-white rounded-2xl border border-slate-200 shadow-sm p-4 space-y-3 no-print">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <span className="text-xs font-semibold text-slate-600">Find Missing Photo:</span>
            <span className="px-2.5 py-1 bg-amber-50 text-amber-700 border border-amber-200 rounded-lg text-xs font-bold font-mono">{missingPhotosCount}</span>
          </div>
          <h1 className="text-xl font-bold text-slate-900">Add/Edit Student's Pictures</h1>
          <button onClick={onBack} className="px-4 py-1.5 border border-slate-300 rounded-xl text-xs font-semibold flex items-center gap-1.5 hover:bg-slate-50">
            <ArrowLeft className="w-4 h-4" /> Back
          </button>
        </div>

        <div className="flex flex-wrap gap-2.5 items-center text-xs">
          <div className="flex items-center gap-1.5">
            <span className="font-semibold text-slate-600">Admission No.</span>
            <input type="text" value={admFilter} onChange={(e) => setAdmFilter(e.target.value)} placeholder="Adm #" className="w-24 px-2.5 py-1.5 border border-slate-300 rounded-lg" />
          </div>
          <div className="flex items-center gap-1.5">
            <span className="font-semibold text-slate-600">Student's Name</span>
            <input type="text" value={nameFilter} onChange={(e) => setNameFilter(e.target.value)} placeholder="Name..." className="w-44 px-2.5 py-1.5 border border-slate-300 rounded-lg" />
          </div>
          <select value={classFilter} onChange={(e) => setClassFilter(e.target.value)} className="px-2.5 py-1.5 border border-slate-300 rounded-lg bg-white">
            <option value="All">All Classes</option>
            {uniqueClasses.map((c) => <option key={c} value={c}>{c}</option>)}
          </select>
          <select value={sectionFilter} onChange={(e) => setSectionFilter(e.target.value)} className="px-2.5 py-1.5 border border-slate-300 rounded-lg bg-white">
            <option value="All">All Sections</option>
            <option value="A">A</option><option value="B">B</option><option value="C">C</option>
          </select>
        </div>
      </div>

      <div className="flex-1 grid grid-cols-1 lg:grid-cols-4 gap-4 min-h-0 print:block">
        {/* Table */}
        <div className="lg:col-span-3 bg-white rounded-2xl border border-slate-200 shadow-sm overflow-auto print:overflow-visible print:border-0 print:rounded-none print:shadow-none">
          <table className="w-full text-xs text-left print:border-collapse print:border print:border-black">
            <thead className="bg-slate-100 text-slate-700 uppercase border-b border-slate-200 sticky top-0 print:static">
              <tr>
                <th className="py-2.5 px-3">Sr. #</th>
                <th className="py-2.5 px-3">Admission No.</th>
                <th className="py-2.5 px-3">Student's Name</th>
                <th className="py-2.5 px-3">Father's Name</th>
                <th className="py-2.5 px-3">Class</th>
                <th className="py-2.5 px-3">Section</th>
                <th className="py-2.5 px-3">Mobile No.</th>
                <th className="py-2.5 px-3">Remarks</th>
                <th className="py-2.5 px-3">Session</th>
                <th className="py-2.5 px-3 text-center no-print">Select</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {students.map((s, idx) => (
                <tr
                  key={s.id}
                  onClick={() => setSelected(s)}
                  className={`cursor-pointer hover:bg-blue-50/50 ${selected?.id === s.id ? 'bg-blue-100/70' : ''}`}
                >
                  <td className="py-2 px-3 font-mono">{idx + 1}</td>
                  <td className="py-2 px-3 font-mono font-bold text-blue-700">{s.admission_no}</td>
                  <td className="py-2 px-3 font-semibold text-slate-900">{s.name}</td>
                  <td className="py-2 px-3 text-slate-600">{s.father_name}</td>
                  <td className="py-2 px-3">{s.class_name}</td>
                  <td className="py-2 px-3">{s.section}</td>
                  <td className="py-2 px-3 font-mono">{s.mobile || s.home_tel || '-'}</td>
                  <td className="py-2 px-3">{s.status}</td>
                  <td className="py-2 px-3">{s.session}</td>
                  <td className="py-2 px-3 text-center no-print" onClick={(e) => e.stopPropagation()}>
                    <input
                      type="checkbox"
                      checked={!!selectedIds[s.id]}
                      onChange={(e) => setSelectedIds({ ...selectedIds, [s.id]: e.target.checked })}
                    />
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        {/* Right Photo & Actions Panel */}
        <div className="bg-white rounded-2xl border border-slate-200 shadow-sm p-4 flex flex-col justify-between no-print">
          <div className="space-y-4">
            <div className="w-full aspect-[3/4] max-h-56 mx-auto border-2 border-slate-300 rounded-xl bg-slate-50 flex items-center justify-center overflow-hidden">
              {selected ? (
                <img
                  key={`${selected.admission_no}-${imgVersion}`}
                  src={photoSrc(selected)}
                  alt={selected.name}
                  className="w-full h-full object-cover"
                  onError={(e) => { (e.target as HTMLImageElement).style.display = 'none'; }}
                />
              ) : (
                <User className="w-12 h-12 text-slate-300" />
              )}
            </div>
            {selected && (
              <div className="text-center text-xs">
                <div className="font-bold text-slate-900">{selected.name}</div>
                <div className="text-slate-500">Adm #{selected.admission_no} &bull; {selected.class_name} ({selected.section})</div>
              </div>
            )}

            <input ref={fileRef} type="file" accept="image/*" className="hidden" onChange={handleFileChange} />
            <button
              onClick={() => fileRef.current?.click()}
              disabled={!selected}
              className="w-full py-2.5 bg-blue-600 hover:bg-blue-700 disabled:bg-slate-300 text-white rounded-xl text-xs font-bold flex items-center justify-center gap-2"
            >
              <Camera className="w-4 h-4" /> Add/Change Picture
            </button>

            <button
              onClick={() => printWithTitle(`Student Name List - ${statusMode}`)}
              className="w-full py-2.5 border border-slate-300 hover:bg-slate-50 text-slate-800 rounded-xl text-xs font-semibold flex items-center justify-center gap-2"
            >
              <Printer className="w-4 h-4 text-blue-600" /> Print Name List Active students
            </button>
          </div>

          <div className="mt-4 pt-3 border-t border-slate-200 space-y-1.5 text-xs font-semibold text-slate-700">
            {(['Active', 'Inactive', 'All'] as const).map((m) => (
              <label key={m} className="flex items-center gap-2 cursor-pointer">
                <input type="radio" name="picStatus" checked={statusMode === m} onChange={() => setStatusMode(m)} />
                <span>{m === 'All' ? 'All' : `${m} students`}</span>
              </label>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
};

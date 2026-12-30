import React, { useEffect, useMemo, useState } from 'react';
import { ArrowLeft, Printer, X } from 'lucide-react';
import { ClassSection, Student } from '../types';
import { useSchoolBranding } from '../components/OfficialSignature';
import { printWithTitle } from '../utils/printTitle';

interface StrengthStatementProps {
  onBack: () => void;
}

export const StrengthStatement: React.FC<StrengthStatementProps> = ({ onBack }) => {
  const branding = useSchoolBranding();
  const [students, setStudents] = useState<Student[]>([]);
  const [classes, setClasses] = useState<ClassSection[]>([]);

  const [classFilter, setClassFilter] = useState('All');
  const [sectionFilter, setSectionFilter] = useState('All');
  const [groupFilter, setGroupFilter] = useState('All');
  const [levelFilter, setLevelFilter] = useState('All');
  const [statusFilter, setStatusFilter] = useState('Active');
  const [mediumFilter, setMediumFilter] = useState('All');
  const [sessionFilter, setSessionFilter] = useState('2026-2027');
  useEffect(() => {
    if (branding?.session) setSessionFilter(branding.session);
  }, [branding?.session]);
  const [admFrom, setAdmFrom] = useState('');
  const [admTo, setAdmTo] = useState('');

  const [previewMode, setPreviewMode] = useState<'summary' | 'list' | null>(null);

  useEffect(() => {
    Promise.all([
      window.api.listStudents({ status: statusFilter }),
      window.api.listClasses(),
    ]).then(([st, cls]) => {
      setStudents(st);
      setClasses(cls);
    });
  }, [statusFilter]);

  const uniqueClasses = Array.from(new Set(classes.map((c) => c.class_name))).sort();

  const filtered = useMemo(() => {
    return students.filter((s) => {
      if (classFilter !== 'All' && s.class_name !== classFilter) return false;
      if (sectionFilter !== 'All' && s.section !== sectionFilter) return false;
      if (groupFilter !== 'All' && (s.group_name || '') !== groupFilter) return false;
      if (levelFilter !== 'All' && ((s as any).level || '') !== levelFilter) return false;
      if (mediumFilter !== 'All' && (s.medium || '') !== mediumFilter) return false;
      if (sessionFilter !== 'All' && (s.session || '') !== sessionFilter) return false;
      if (admFrom && s.adm_date && s.adm_date < admFrom) return false;
      if (admTo && s.adm_date && s.adm_date > admTo) return false;
      return true;
    });
  }, [students, classFilter, sectionFilter, groupFilter, levelFilter, mediumFilter, sessionFilter, admFrom, admTo]);

  // Exact Class Wise Strength aggregation (zero math error)
  const summaryRows = useMemo(() => {
    const map: Record<string, { boys: number; girls: number; total: number }> = {};
    filtered.forEach((s) => {
      const key = `${s.class_name || 'Unassigned'} ${s.section || 'A'}`.trim();
      if (!map[key]) map[key] = { boys: 0, girls: 0, total: 0 };
      const g = (s.gender || '').toLowerCase();
      if (g === 'male') map[key].boys++;
      else if (g === 'female') map[key].girls++;
      map[key].total++;
    });
    return Object.entries(map)
      .sort(([a], [b]) => a.localeCompare(b))
      .map(([cls, counts]) => ({ cls, ...counts }));
  }, [filtered]);

  const grandBoys = summaryRows.reduce((a, r) => a + r.boys, 0);
  const grandGirls = summaryRows.reduce((a, r) => a + r.girls, 0);
  const grandTotal = summaryRows.reduce((a, r) => a + r.total, 0);

  if (previewMode === 'summary') {
    return (
      <div className="space-y-4 print:space-y-0">
        <style>{`@media print { @page { size: A4 portrait; margin: 8mm; } tfoot { display: table-row-group; } }`}</style>
        <div className="bg-white rounded-2xl border border-slate-200 p-3 flex items-center justify-between no-print">
          <button onClick={() => setPreviewMode(null)} className="px-4 py-1.5 border border-slate-300 rounded-xl text-xs font-semibold flex items-center gap-1.5 hover:bg-slate-50">
            <X className="w-4 h-4" /> Close Preview
          </button>
          <button onClick={() => printWithTitle(`Class Wise Strength Summary - ${sessionFilter}`)} className="px-5 py-1.5 bg-blue-600 hover:bg-blue-700 text-white rounded-xl text-xs font-bold flex items-center gap-1.5">
            <Printer className="w-4 h-4" /> Print Summary
          </button>
        </div>

        <div className="print-sheet bg-white max-w-[700px] mx-auto p-8 border border-slate-300 text-black text-xs">
          <div className="flex items-start gap-4 mb-4">
            <img src="/api/asset/mono.jpg" alt="Logo" className="w-12 h-12 object-contain" onError={(e) => { (e.target as HTMLImageElement).style.display = 'none'; }} />
            <div className="flex-1 text-center">
              <div className="text-base font-bold">{branding?.school_name || 'Native School for Girls High School'}</div>
              <div className="text-[11px]">{branding?.address || '34-I, A-2 Township, Lahore.'}</div>
              <div className="text-[10px]">Ph: {branding?.phone || '04236303206'}</div>
              <div className="text-xs font-bold underline mt-1">Class Wise Student's Strength, {sessionFilter}</div>
            </div>
            <div className="text-[11px] font-bold">Page 1</div>
          </div>

          <table className="w-full max-w-[480px] mx-auto border-collapse border border-black text-xs">
            <thead className="bg-slate-100">
              <tr>
                <th className="border border-black p-1.5 text-left">Classes</th>
                <th className="border border-black p-1.5 text-center w-20">Boys</th>
                <th className="border border-black p-1.5 text-center w-20">Girls</th>
                <th className="border border-black p-1.5 text-center w-20">Total</th>
              </tr>
            </thead>
            <tbody>
              {summaryRows.map((r) => (
                <tr key={r.cls}>
                  <td className="border border-black p-1.5 font-semibold">{r.cls}</td>
                  <td className="border border-black p-1.5 text-center">{r.boys || ''}</td>
                  <td className="border border-black p-1.5 text-center">{r.girls || ''}</td>
                  <td className="border border-black p-1.5 text-center font-bold">{r.total}</td>
                </tr>
              ))}
            </tbody>
            <tfoot>
              <tr className="bg-slate-100 font-bold">
                <td className="border border-black p-1.5 text-right">Total</td>
                <td className="border border-black p-1.5 text-center">{grandBoys}</td>
                <td className="border border-black p-1.5 text-center">{grandGirls}</td>
                <td className="border border-black p-1.5 text-center">{grandTotal}</td>
              </tr>
            </tfoot>
          </table>

          <div className="mt-10 text-right font-bold text-xs pr-12">Maryam Zaheer</div>
        </div>
      </div>
    );
  }

  if (previewMode === 'list') {
    return (
      <div className="space-y-4 print:space-y-0">
        <style>{`@media print { @page { size: A4 landscape; margin: 8mm; } }`}</style>
        <div className="bg-white rounded-2xl border border-slate-200 p-3 flex items-center justify-between no-print">
          <button onClick={() => setPreviewMode(null)} className="px-4 py-1.5 border border-slate-300 rounded-xl text-xs font-semibold flex items-center gap-1.5 hover:bg-slate-50">
            <X className="w-4 h-4" /> Close Preview
          </button>
          <button onClick={() => printWithTitle(`Strength Statement List - ${sessionFilter}`)} className="px-5 py-1.5 bg-blue-600 hover:bg-blue-700 text-white rounded-xl text-xs font-bold flex items-center gap-1.5">
            <Printer className="w-4 h-4" /> Print List
          </button>
        </div>

        <div className="print-sheet bg-white max-w-[960px] mx-auto p-6 border border-slate-300 text-black text-xs">
          <div className="flex items-start gap-4 pb-2 mb-3">
            <img src="/api/asset/mono.jpg" alt="Logo" className="w-12 h-12 object-contain" onError={(e) => { (e.target as HTMLImageElement).style.display = 'none'; }} />
            <div className="flex-1 text-center">
              <div className="text-base font-bold">{branding?.school_name || 'Native School for Girls High School'}</div>
              <div className="text-[11px]">{branding?.address || '34-I, A-2 Township, Lahore.'}</div>
              <div className="text-[10px]">Ph: {branding?.phone || '04236303206'}</div>
              <div className="text-xs font-bold mt-1">List of Current Students, {sessionFilter}</div>
            </div>
          </div>

          <table className="w-full border-collapse border border-black text-[11px]">
            <thead className="bg-slate-100">
              <tr>
                <th className="border border-black p-1">Sr#</th>
                <th className="border border-black p-1">Date of Admission</th>
                <th className="border border-black p-1">Admission No.</th>
                <th className="border border-black p-1">Reg. No.</th>
                <th className="border border-black p-1">Date of Birth</th>
                <th className="border border-black p-1 text-left">Student's Name</th>
                <th className="border border-black p-1 text-left">Father's Name</th>
                <th className="border border-black p-1">Class</th>
                <th className="border border-black p-1">Gender</th>
              </tr>
            </thead>
            <tbody>
              {filtered.map((s, idx) => (
                <tr key={s.id}>
                  <td className="border border-black p-1 text-center">{idx + 1}</td>
                  <td className="border border-black p-1 text-center">{s.adm_date || '/ /'}</td>
                  <td className="border border-black p-1 text-center font-mono">{s.admission_no}</td>
                  <td className="border border-black p-1 text-center">{(s as any).reg_no || ''}</td>
                  <td className="border border-black p-1 text-center">{s.dob || ''}</td>
                  <td className="border border-black p-1">{s.name}</td>
                  <td className="border border-black p-1">{s.father_name}</td>
                  <td className="border border-black p-1 text-center">{s.class_name} {s.section}</td>
                  <td className="border border-black p-1 text-center">{s.gender}</td>
                </tr>
              ))}
            </tbody>
          </table>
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
        <div className="text-xs font-bold mt-0.5">Student's Strength Statement ({sessionFilter}) — Total: {filtered.length}</div>
      </div>
      <div className="bg-white rounded-2xl border border-slate-200 shadow-sm p-4 space-y-3 no-print">
        <div className="flex items-center justify-between">
          <h1 className="text-lg font-bold text-slate-900">STUDENT'S STRENGTH STATEMENT</h1>
          <button onClick={onBack} className="px-3.5 py-1.5 border border-slate-300 rounded-xl text-xs font-semibold flex items-center gap-1.5 hover:bg-slate-50">
            <ArrowLeft className="w-4 h-4" /> Close
          </button>
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-7 gap-2 text-xs">
          <select value={classFilter} onChange={(e) => setClassFilter(e.target.value)} className="px-2.5 py-1.5 border border-slate-300 rounded-lg bg-white">
            <option value="All">Select class (All)</option>
            {uniqueClasses.map((c) => <option key={c} value={c}>{c}</option>)}
          </select>
          <select value={sectionFilter} onChange={(e) => setSectionFilter(e.target.value)} className="px-2.5 py-1.5 border border-slate-300 rounded-lg bg-white">
            <option value="All">Select Section</option>
            <option value="A">A</option><option value="B">B</option><option value="C">C</option>
          </select>
          <select value={groupFilter} onChange={(e) => setGroupFilter(e.target.value)} className="px-2.5 py-1.5 border border-slate-300 rounded-lg bg-white">
            <option value="All">Select Group</option>
          </select>
          <select value={levelFilter} onChange={(e) => setLevelFilter(e.target.value)} className="px-2.5 py-1.5 border border-slate-300 rounded-lg bg-white">
            <option value="All">Level (All)</option>
            <option value="Montessori">Montessori</option>
            <option value="Primary">Primary</option>
            <option value="Elementary">Elementary</option>
            <option value="Secondary">Secondary</option>
          </select>
          <select value={statusFilter} onChange={(e) => setStatusFilter(e.target.value)} className="px-2.5 py-1.5 border border-slate-300 rounded-lg bg-white">
            <option value="Active">Active</option>
            <option value="Left">Left</option>
            <option value="All">All Status</option>
          </select>
          <select value={mediumFilter} onChange={(e) => setMediumFilter(e.target.value)} className="px-2.5 py-1.5 border border-slate-300 rounded-lg bg-white">
            <option value="All">Medium (All)</option>
            <option value="English">English</option>
            <option value="Urdu">Urdu</option>
          </select>
          <select value={sessionFilter} onChange={(e) => setSessionFilter(e.target.value)} className="px-2.5 py-1.5 border border-slate-300 rounded-lg bg-white font-semibold text-red-600">
            <option value="2026-2027">2026-2027</option>
            <option value="All">All Sessions</option>
          </select>
        </div>
      </div>

      {/* Grid */}
      <div className="flex-1 bg-white rounded-2xl border border-slate-200 shadow-sm overflow-auto print:overflow-visible print:border-0 print:rounded-none print:shadow-none">
        <table className="w-full text-[11px] text-left whitespace-nowrap print:whitespace-normal print:text-[9.5px] print:border-collapse print:border print:border-black">
          <thead className="bg-slate-100 text-slate-700 uppercase border-b border-slate-300 sticky top-0 print:static">
            <tr>
              <th className="py-2 px-2.5">Sr. No.</th>
              <th className="py-2 px-2.5">Admission No.</th>
              <th className="py-2 px-2.5">Student's Name</th>
              <th className="py-2 px-2.5">Father's Name</th>
              <th className="py-2 px-2.5">WhatsApp No.</th>
              <th className="py-2 px-2.5">Mobile No.</th>
              <th className="py-2 px-2.5">NIC #</th>
              <th className="py-2 px-2.5">Class</th>
              <th className="py-2 px-2.5">Section</th>
              <th className="py-2 px-2.5">Gender</th>
              <th className="py-2 px-2.5">Admitted Date</th>
              <th className="py-2 px-2.5">Address</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {filtered.map((s, idx) => (
              <tr key={s.id} className="hover:bg-blue-50/40">
                <td className="py-1.5 px-2.5 font-mono">{idx + 1}</td>
                <td className="py-1.5 px-2.5 font-mono font-bold text-blue-700">{s.admission_no}</td>
                <td className="py-1.5 px-2.5 font-semibold text-slate-900">{s.name}</td>
                <td className="py-1.5 px-2.5 text-slate-700">{s.father_name}</td>
                <td className="py-1.5 px-2.5 font-mono">{(s as any).whatsapp_no || s.mobile || '-'}</td>
                <td className="py-1.5 px-2.5 font-mono">{s.mobile || '-'}</td>
                <td className="py-1.5 px-2.5 font-mono">{s.b_form_nic || '-'}</td>
                <td className="py-1.5 px-2.5">{s.class_name}</td>
                <td className="py-1.5 px-2.5">{s.section}</td>
                <td className="py-1.5 px-2.5">{s.gender}</td>
                <td className="py-1.5 px-2.5">{s.adm_date || '-'}</td>
                <td className="py-1.5 px-2.5 max-w-[180px] truncate">{s.address}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {/* Bottom Bar */}
      <div className="bg-white rounded-2xl border border-slate-200 shadow-sm p-3 flex flex-wrap items-center justify-between gap-3 text-xs no-print">
        <div className="flex flex-wrap items-center gap-3">
          <div className="flex items-center gap-1.5 font-bold">
            <span>Total</span>
            <span className="px-3 py-1 bg-slate-100 border border-slate-300 rounded-lg font-mono text-blue-700">{filtered.length}</span>
          </div>
          <span className="text-slate-600 font-semibold">Search Admitted students from</span>
          <input type="date" value={admFrom} onChange={(e) => setAdmFrom(e.target.value)} className="px-2 py-1 border border-slate-300 rounded-lg" />
          <span className="text-slate-600 font-semibold">To</span>
          <input type="date" value={admTo} onChange={(e) => setAdmTo(e.target.value)} className="px-2 py-1 border border-slate-300 rounded-lg" />
        </div>

        <div className="flex items-center gap-2">
          <button onClick={() => setPreviewMode('summary')} className="px-4 py-2 bg-emerald-600 hover:bg-emerald-700 text-white rounded-xl font-bold flex items-center gap-1.5">
            <Printer className="w-4 h-4" /> Print Summary
          </button>
          <button onClick={() => setPreviewMode('list')} className="px-4 py-2 bg-blue-600 hover:bg-blue-700 text-white rounded-xl font-bold flex items-center gap-1.5">
            <Printer className="w-4 h-4" /> Print
          </button>
          <button onClick={onBack} className="px-4 py-2 border border-slate-300 hover:bg-slate-50 rounded-xl font-semibold">Close</button>
        </div>
      </div>
    </div>
  );
};

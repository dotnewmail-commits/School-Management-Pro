import React, { useEffect, useMemo, useState } from 'react';
import { ArrowLeft, Download, Printer } from 'lucide-react';
import { ClassSection, Student } from '../types';
import { PageSetupBar, PrintPaperSize } from '../components/PageSetupBar';
import { OfficialSignature, useSchoolBranding } from '../components/OfficialSignature';

interface Props {
  onBack: () => void;
}

export const RegistrationProforma: React.FC<Props> = ({ onBack }) => {
  const branding = useSchoolBranding();
  const [students, setStudents] = useState<Student[]>([]);
  const [classes, setClasses] = useState<ClassSection[]>([]);

  // Filters (Select Class AND Select Group AND Select Session)
  const [classFilter, setClassFilter] = useState('');
  const [groupFilter, setGroupFilter] = useState('');
  const [sessionFilter, setSessionFilter] = useState('2026-2027');
  useEffect(() => {
    if (branding?.session) setSessionFilter(branding.session);
  }, [branding?.session]);

  // Editable Header & Footer Fields (matching Image 2 & Image 3)
  const [boardName, setBoardName] = useState('Balochistan Board of Intermediate and Secondary Education, Quetta.');
  const [collegeName, setCollegeName] = useState('');
  const [collegeCode, setCollegeCode] = useState('');
  const [migrationLabel, setMigrationLabel] = useState('2026-2027 Migration');
  const [groupHeading, setGroupHeading] = useState('Pre-Engineering');
  const [bankChallanNo, setBankChallanNo] = useState('');
  const [challanDate, setChallanDate] = useState(new Date().toLocaleDateString('en-US', { month: '2-digit', day: '2-digit', year: '2-digit' }));
  const [totalAmount, setTotalAmount] = useState('');

  // Per-row editable Registration details
  const [regEdits, setRegEdits] = useState<Record<number, { reg_no: string; subjects: string; ssc_roll: string; pass_year: string }>>({});
  const [previewOpen, setPreviewOpen] = useState(false);
  const [paperSize, setPaperSize] = useState<PrintPaperSize>('A4 landscape');

  useEffect(() => {
    Promise.all([window.api.listStudents({ status: 'Active' }), window.api.listClasses()]).then(([stuList, clsList]) => {
      setStudents(stuList);
      setClasses(clsList);
    });
  }, []);

  useEffect(() => {
    if (branding?.school_name && !collegeName) {
      setCollegeName(branding.school_name);
    }
    if (branding?.session) {
      setSessionFilter(branding.session);
      setMigrationLabel(`${branding.session} Migration`);
    }
  }, [branding?.school_name, branding?.session]);

  const uniqueClasses = useMemo(
    () => Array.from(new Set(classes.map((c) => c.class_name).filter(Boolean))).sort(),
    [classes]
  );

  const uniqueGroups = useMemo(
    () => Array.from(new Set(['Science', 'Arts', 'Pre-Engineering', 'Pre-Medical', 'ICS', 'Computer Science', ...students.map((s) => (s as any).study_group || '').filter(Boolean)])),
    [students]
  );

  const filtered = useMemo(() => {
    return students.filter((s) => {
      if (classFilter && (s.class_name || '') !== classFilter) return false;
      if (groupFilter && ((s as any).study_group || '') !== groupFilter) return false;
      if (sessionFilter && s.session && s.session !== sessionFilter) return false;
      return true;
    });
  }, [students, classFilter, groupFilter, sessionFilter]);

  const pageSize = 16;
  const totalPages = Math.max(1, Math.ceil(filtered.length / pageSize));
  const firstPageCount = Math.min(pageSize, filtered.length);

  const getRow = (s: Student) =>
    regEdits[s.admission_no] || {
      reg_no: (s as any).reg_no || '',
      subjects: '',
      ssc_roll: '',
      pass_year: '',
    };

  const updateRow = (admNo: number, patch: Partial<{ reg_no: string; subjects: string; ssc_roll: string; pass_year: string }>) => {
    setRegEdits((prev) => ({
      ...prev,
      [admNo]: { ...(prev[admNo] || { reg_no: '', subjects: '', ssc_roll: '', pass_year: '' }), ...patch },
    }));
  };

  const exportCsv = () => {
    const headers = ['Sr #', 'Registration No.', "Student's Name", "Father's Name", 'Major Subjects', 'SSC Roll No.', 'Passing Year'];
    const lines = filtered.map((s, idx) => {
      const r = getRow(s);
      return [idx + 1, r.reg_no, s.name, s.father_name, r.subjects, r.ssc_roll, r.pass_year]
        .map((c) => `"${String(c ?? '').replace(/"/g, '""')}"`)
        .join(',');
    });
    const csv = [headers.join(','), ...lines].join('\r\n');
    const blob = new Blob(['\uFEFF' + csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `registration_proforma_${classFilter || 'all'}_${sessionFilter}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  if (previewOpen) {
    const pages: Student[][] = [];
    for (let i = 0; i < Math.max(1, filtered.length); i += pageSize) {
      pages.push(filtered.slice(i, i + pageSize));
    }

    return (
      <div className="space-y-4">
        <PageSetupBar
          title="Registration Proforma — Print Preview"
          documentTitle={`Registration Proforma - ${classFilter || 'All'} - ${sessionFilter}`}
          pdfMeta={{
            doc_type: 'REGISTRATION_PROFORMA_LIST',
            session: sessionFilter,
            payload: { classFilter, groupFilter, total: filtered.length },
          }}
          defaultSize={paperSize}
          onSizeChange={setPaperSize}
          onClose={() => setPreviewOpen(false)}
        />

        <div className="space-y-6 print:space-y-0">
          {pages.map((pageRows, pageIdx) => (
            <div
              key={pageIdx}
              className="bg-white max-w-[1050px] mx-auto p-6 border border-slate-300 shadow-sm text-black text-xs print:border-0 print:shadow-none print:max-w-none print:p-2"
              style={{ pageBreakAfter: pageIdx < pages.length - 1 ? 'always' : 'auto' }}
            >
              {/* Header matching Image 3 */}
              <div className="flex items-start justify-between mb-2">
                <img
                  src="/api/asset/mono.jpg"
                  alt=""
                  className="w-16 h-16 object-contain shrink-0"
                  onError={(e) => { (e.target as HTMLImageElement).style.display = 'none'; }}
                />
                <div className="flex-1 text-center px-4">
                  <div className="text-base font-extrabold">{boardName}</div>
                  <div className="text-xs font-bold mt-0.5">College Code: {collegeCode}</div>
                </div>
                <div className="text-xs font-bold shrink-0">Page {pageIdx + 1}</div>
              </div>

              <div className="grid grid-cols-3 gap-2 font-bold text-xs mb-1.5">
                <div>College Name: <span className="font-semibold">{collegeName}</span></div>
                <div className="text-center">College Code: <span className="font-semibold">{collegeCode}</span></div>
                <div className="text-right">Group: <span className="font-semibold">{groupFilter || groupHeading}</span></div>
              </div>

              {/* Exact Bordered Table matching Image 3 */}
              <table className="w-full border-collapse border border-black text-[11px]">
                <thead>
                  <tr className="font-bold text-center">
                    <th className="border border-black px-1.5 py-1 w-10">Sr #</th>
                    <th className="border border-black px-2 py-1 w-28">Registration No.</th>
                    <th className="border border-black px-2 py-1">Student&apos;s Name</th>
                    <th className="border border-black px-2 py-1">Father&apos;s Name</th>
                    <th className="border border-black px-2 py-1">Major Subjects</th>
                    <th className="border border-black px-2 py-1 w-24">SSC Roll No.</th>
                    <th className="border border-black px-2 py-1 w-24">Passing Year</th>
                  </tr>
                </thead>
                <tbody>
                  {pageRows.map((s, idx) => {
                    const r = getRow(s);
                    return (
                      <tr key={s.id}>
                        <td className="border border-black px-1.5 py-1 text-center">{pageIdx * pageSize + idx + 1}</td>
                        <td className="border border-black px-2 py-1 font-mono text-center">{r.reg_no}</td>
                        <td className="border border-black px-2 py-1 uppercase">{s.name}</td>
                        <td className="border border-black px-2 py-1 uppercase">{s.father_name}</td>
                        <td className="border border-black px-2 py-1">{r.subjects}</td>
                        <td className="border border-black px-2 py-1 font-mono text-center">{r.ssc_roll}</td>
                        <td className="border border-black px-2 py-1 font-mono text-center">{r.pass_year}</td>
                      </tr>
                    );
                  })}
                  {pageRows.length === 0 && (
                    <tr>
                      <td colSpan={7} className="border border-black p-4 text-center text-slate-500">
                        No students matched the selected Class / Group / Session.
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>

              {/* Footer Summary matching Image 3 */}
              <div className="mt-3 text-xs space-y-1">
                <div><strong>Total No of Students on this page:</strong> &nbsp; {pageRows.length}</div>
                <div><strong>Total Number of Pages:</strong> &nbsp; {totalPages}</div>
                <div><strong>Total Number of Students in all:</strong> &nbsp; {filtered.length}</div>
                <div className="flex flex-wrap items-end justify-between gap-4 pt-1">
                  <div className="flex flex-wrap items-center gap-6">
                    <span><strong>Bank Challan No:</strong> &nbsp; {bankChallanNo}</span>
                    <span><strong>Date:</strong> &nbsp; {challanDate}</span>
                    <span><strong>Total Amount:</strong> &nbsp; {totalAmount}</span>
                  </div>
                  <OfficialSignature role="principal" label="Stamp & Signature of Head of Institution" showStamp compact />
                </div>
              </div>
            </div>
          ))}
        </div>
      </div>
    );
  }

  return (
    <div className="bg-[#f1f6bc] border-2 border-[#b5be70] rounded-xl p-4 space-y-3 text-slate-900">
      {/* Top Board / College / Group Header matching Image 2 */}
      <div className="space-y-2">
        <input
          value={boardName}
          onChange={(e) => setBoardName(e.target.value)}
          className="w-full text-center text-lg font-extrabold bg-transparent border-b border-transparent hover:border-slate-400 focus:bg-white focus:border-blue-500 px-2 py-0.5 rounded"
        />
        <div className="flex flex-wrap items-center justify-center gap-3">
          <div className="bg-white border border-slate-300 px-3 py-1 rounded flex items-center gap-2 text-xs font-bold">
            <span>College Code:</span>
            <input value={collegeCode} onChange={(e) => setCollegeCode(e.target.value)} className="w-28 focus:outline-none font-mono" />
          </div>
          <input
            value={migrationLabel}
            onChange={(e) => setMigrationLabel(e.target.value)}
            className="bg-white border border-slate-400 px-3 py-1 rounded text-xs font-bold text-center"
          />
        </div>
        <div className="grid grid-cols-1 md:grid-cols-3 gap-2 text-xs font-bold">
          <div className="bg-white border border-slate-300 px-2.5 py-1 rounded flex items-center gap-2">
            <span className="shrink-0">College Name:</span>
            <input value={collegeName} onChange={(e) => setCollegeName(e.target.value)} className="w-full focus:outline-none font-semibold" />
          </div>
          <div className="bg-white border border-slate-300 px-2.5 py-1 rounded flex items-center gap-2">
            <span className="shrink-0">College Code:</span>
            <input value={collegeCode} onChange={(e) => setCollegeCode(e.target.value)} className="w-full focus:outline-none font-mono" />
          </div>
          <div className="bg-white border border-slate-300 px-2.5 py-1 rounded flex items-center gap-2">
            <span className="shrink-0">Group:</span>
            <input value={groupFilter || groupHeading} onChange={(e) => setGroupHeading(e.target.value)} className="w-full focus:outline-none font-semibold" />
          </div>
        </div>
      </div>

      {/* Editable Grid matching Image 2 */}
      <div className="bg-white border border-slate-400 overflow-x-auto max-h-[420px] overflow-y-auto">
        <table className="w-full border-collapse text-xs">
          <thead className="bg-slate-100 sticky top-0 border-b border-slate-400 font-bold">
            <tr>
              <th className="border-r border-slate-300 px-2 py-1.5 w-12">Sr #</th>
              <th className="border-r border-slate-300 px-2 py-1.5 w-32">Registration No.</th>
              <th className="border-r border-slate-300 px-2 py-1.5 text-left">Name</th>
              <th className="border-r border-slate-300 px-2 py-1.5 text-left">Father name</th>
              <th className="border-r border-slate-300 px-2 py-1.5 text-left">Major Subjects</th>
              <th className="border-r border-slate-300 px-2 py-1.5 w-28">SSC Roll No.</th>
              <th className="px-2 py-1.5 w-24">Passing Year</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-200">
            {filtered.map((s, idx) => {
              const r = getRow(s);
              return (
                <tr key={s.id} className="hover:bg-blue-50/40">
                  <td className="border-r border-slate-200 px-2 py-1 text-center font-mono">{idx + 1}</td>
                  <td className="border-r border-slate-200 p-0.5">
                    <input value={r.reg_no} onChange={(e) => updateRow(s.admission_no, { reg_no: e.target.value })} className="w-full px-1.5 py-0.5 font-mono focus:bg-yellow-50 focus:outline-none" />
                  </td>
                  <td className="border-r border-slate-200 px-2 py-1 font-semibold">{s.name}</td>
                  <td className="border-r border-slate-200 px-2 py-1">{s.father_name}</td>
                  <td className="border-r border-slate-200 p-0.5">
                    <input value={r.subjects} onChange={(e) => updateRow(s.admission_no, { subjects: e.target.value })} className="w-full px-1.5 py-0.5 focus:bg-yellow-50 focus:outline-none" />
                  </td>
                  <td className="border-r border-slate-200 p-0.5">
                    <input value={r.ssc_roll} onChange={(e) => updateRow(s.admission_no, { ssc_roll: e.target.value })} className="w-full px-1.5 py-0.5 font-mono focus:bg-yellow-50 focus:outline-none" />
                  </td>
                  <td className="p-0.5">
                    <input value={r.pass_year} onChange={(e) => updateRow(s.admission_no, { pass_year: e.target.value })} className="w-full px-1.5 py-0.5 font-mono focus:bg-yellow-50 focus:outline-none" />
                  </td>
                </tr>
              );
            })}
            {filtered.length === 0 && (
              <tr>
                <td colSpan={7} className="p-6 text-center text-slate-500">
                  No students found. Admit students or adjust Class / Group / Session filters below.
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>

      {/* Bottom Controls matching Image 2 */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-3 items-end text-xs pt-1">
        <div className="lg:col-span-4 space-y-1.5 font-bold">
          <div className="flex items-center justify-between gap-2">
            <span>Total No of Students on this page:</span>
            <input readOnly value={firstPageCount} className="w-24 px-2 py-0.5 bg-white border border-slate-400 font-mono" />
          </div>
          <div className="flex items-center justify-between gap-2">
            <span>Total Number of Pages:</span>
            <input readOnly value={totalPages} className="w-24 px-2 py-0.5 bg-white border border-slate-400 font-mono" />
          </div>
          <div className="flex items-center justify-between gap-2">
            <span>Total Number of Students in all:</span>
            <input readOnly value={filtered.length} className="w-24 px-2 py-0.5 bg-white border border-slate-400 font-mono" />
          </div>
          <div className="flex items-center justify-between gap-2">
            <span>Bank Challan No:</span>
            <input value={bankChallanNo} onChange={(e) => setBankChallanNo(e.target.value)} className="w-24 px-2 py-0.5 bg-white border border-slate-400 font-mono" />
          </div>
        </div>

        <div className="lg:col-span-5 space-y-2">
          <div className="flex flex-wrap items-center gap-2 font-bold">
            <div>
              <label className="block mb-0.5">Select Class</label>
              <select value={classFilter} onChange={(e) => setClassFilter(e.target.value)} className="px-2 py-1 bg-white border border-slate-400 rounded">
                <option value="">All Classes</option>
                {uniqueClasses.map((c) => <option key={c} value={c}>{c}</option>)}
              </select>
            </div>
            <span className="text-red-700 pt-4">AND</span>
            <div>
              <label className="block mb-0.5">Select Group</label>
              <select value={groupFilter} onChange={(e) => setGroupFilter(e.target.value)} className="px-2 py-1 bg-white border border-slate-400 rounded">
                <option value="">All Groups</option>
                {uniqueGroups.map((g) => <option key={g} value={g}>{g}</option>)}
              </select>
            </div>
            <span className="text-red-700 pt-4">AND</span>
            <div>
              <label className="block mb-0.5">Select Session</label>
              <select value={sessionFilter} onChange={(e) => setSessionFilter(e.target.value)} className="px-2 py-1 bg-white border border-slate-400 rounded text-red-700 font-extrabold">
                <option value="2026-2027">2026-2027</option>
                <option value="2025-2026">2025-2026</option>
                <option value="2024-2025">2024-2025</option>
                <option value="">All</option>
              </select>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-3 font-bold">
            <div className="flex items-center gap-1">
              <span>Date:</span>
              <input value={challanDate} onChange={(e) => setChallanDate(e.target.value)} className="w-24 px-2 py-0.5 bg-white border border-slate-400 font-mono" />
            </div>
            <div className="flex items-center gap-1">
              <span>Total Amount:</span>
              <input value={totalAmount} onChange={(e) => setTotalAmount(e.target.value)} placeholder="e.g. 800000/-" className="w-28 px-2 py-0.5 bg-white border border-slate-400 font-mono" />
            </div>
          </div>
        </div>

        <div className="lg:col-span-3 flex flex-col items-end gap-2">
          <div className="flex flex-wrap gap-1.5">
            <button onClick={exportCsv} className="px-3 py-1.5 bg-white hover:bg-emerald-50 border border-slate-400 rounded font-bold flex items-center gap-1 shadow-sm">
              <Download className="w-3.5 h-3.5 text-emerald-700" /> Export to CSV
            </button>
            <button onClick={() => setPreviewOpen(true)} className="px-3.5 py-1.5 bg-white hover:bg-blue-50 border border-slate-400 rounded font-bold flex items-center gap-1 shadow-sm">
              <Printer className="w-3.5 h-3.5 text-blue-700" /> Print
            </button>
            <button onClick={onBack} className="px-3.5 py-1.5 bg-white hover:bg-slate-100 border border-slate-400 rounded font-bold flex items-center gap-1 shadow-sm">
              <ArrowLeft className="w-3.5 h-3.5 text-amber-600" /> Back
            </button>
          </div>
          <div className="text-[11px] font-bold text-slate-700 pt-1">
            Stamp &amp; Signature of Head of Institution
          </div>
        </div>
      </div>
    </div>
  );
};

import React, { useEffect, useMemo, useState } from 'react';
import { ArrowLeft, Download, Printer, X } from 'lucide-react';
import { ClassSection, Student } from '../types';
import { useSchoolBranding } from '../components/OfficialSignature';
import { printWithTitle } from '../utils/printTitle';
import { compareStudentsDefault, nextSortSpecs, sortRecords, type SortColumnDef } from '../utils/sorting/sortRecords';
import { type SortSpecItem } from '../utils/sorting/sortingPreferences';

interface ListCurrentStudentsProps {
  onBack: () => void;
}

type PrintFormat = 'list' | 'family' | 'family_nic' | 'name_list' | 'all_students' | 'admitted_slip' | 'list_of_active' | 'board_wise' | 'tags' | 'academy';
type PageSetup = 'A4 portrait' | 'A4 landscape' | 'legal portrait' | 'legal landscape';

const MONTH_NAMES = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];

function parseDateParts(dateStr: string): { day: string; month: string; year: string } {
  if (!dateStr) return { day: '', month: '', year: '' };
  const iso = String(dateStr).match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (iso) {
    const mIdx = Number(iso[2]) - 1;
    return {
      day: String(Number(iso[3])),
      month: MONTH_NAMES[mIdx] || iso[2],
      year: iso[1],
    };
  }
  const d = new Date(dateStr);
  if (isNaN(d.getTime())) return { day: '', month: '', year: '' };
  return {
    day: String(d.getDate()),
    month: MONTH_NAMES[d.getMonth()] || '',
    year: String(d.getFullYear()),
  };
}

function calcExactAge(dob: string): string {
  if (!dob) return '';
  const b = new Date(dob);
  if (isNaN(b.getTime())) return '';
  const now = new Date();
  let yrs = now.getFullYear() - b.getFullYear();
  let mos = now.getMonth() - b.getMonth();
  let days = now.getDate() - b.getDate();
  if (days < 0) {
    mos--;
    days += 30;
  }
  if (mos < 0) {
    yrs--;
    mos += 12;
  }
  if (yrs < 0 || yrs > 99) return '';
  return `${yrs} Year(s) ${mos} Month(s) ${days} Day(s)`;
}

export const ListCurrentStudents: React.FC<ListCurrentStudentsProps> = ({ onBack }) => {
  const branding = useSchoolBranding();
  const schoolName = branding?.school_name || 'School Management Pro';
  const schoolAddress = branding?.address || '';
  const schoolPhone = branding?.phone || '';
  const activeSession = branding?.session || '2026-2027';

  const [students, setStudents] = useState<Student[]>([]);
  const [classes, setClasses] = useState<ClassSection[]>([]);

  const [statusMode, setStatusMode] = useState<'Active' | 'All'>('Active');
  const [listOfFilter, setListOfFilter] = useState<'Active' | 'Left' | 'All'>('Active');
  const [cnicFilter, setCnicFilter] = useState('');
  const [admFilter, setAdmFilter] = useState('');
  const [nameFilter, setNameFilter] = useState('');
  const [fatherFilter, setFatherFilter] = useState('');
  const [classFilter, setClassFilter] = useState('All');
  const [sectionFilter, setSectionFilter] = useState('All');
  const [groupFilter, setGroupFilter] = useState('All');
  const [genderFilter, setGenderFilter] = useState('All');
  const [levelFilter, setLevelFilter] = useState('All');
  const [sessionFilter, setSessionFilter] = useState('All');
  const [regFilter, setRegFilter] = useState('');
  const [mediumFilter, setMediumFilter] = useState('All');
  const [sortOrder, setSortOrder] = useState<'default' | 'az' | 'za'>('default');
  const [textCase, setTextCase] = useState<'normal' | 'upper' | 'lower'>('normal');
  const [ageMin, setAgeMin] = useState('0');
  const [ageMax, setAgeMax] = useState('0');
  const [exportScope, setExportScope] = useState<'all' | 'class'>('all');

  const [previewFormat, setPreviewFormat] = useState<PrintFormat | null>(null);
  const [pageSetup, setPageSetup] = useState<PageSetup>('A4 landscape');

  useEffect(() => {
    const queryStatus = listOfFilter === 'All' || statusMode === 'All' ? 'All' : 'Active';
    Promise.all([
      window.api.listStudents({ status: queryStatus }),
      window.api.listClasses(),
    ]).then(([st, cls]) => {
      setStudents(st);
      setClasses(cls);
    });
  }, [statusMode, listOfFilter]);

  const uniqueClasses = Array.from(new Set(classes.map((c) => c.class_name))).sort();
  const uniqueSections = Array.from(new Set(['A', 'B', 'C', ...students.map((s) => s.section).filter(Boolean)])).sort();
  const uniqueGroups = Array.from(new Set(students.map((s) => s.group_name).filter(Boolean))).sort();
  const uniqueSessions = Array.from(new Set(students.map((s) => s.session).filter(Boolean))).sort();
  const uniqueLevels = Array.from(new Set(students.map((s) => s.level || '').filter(Boolean))).sort();

  const [sortSpecs, setSortSpecs] = useState<SortSpecItem[]>([]);
  const handleColSort = (key: string, shiftKey: boolean) => {
    setSortSpecs((prev) => nextSortSpecs(prev, key, shiftKey));
  };

  const filtered = useMemo(() => {
    let list = students.filter((s) => {
      if (listOfFilter !== 'All' && String(s.status || 'Active').toLowerCase() !== listOfFilter.toLowerCase()) return false;
      if (cnicFilter) {
        const q = cnicFilter.toLowerCase();
        if (!(s.b_form_nic || '').toLowerCase().includes(q) && !(s.father_nic || '').toLowerCase().includes(q)) return false;
      }
      if (admFilter && String(s.admission_no) !== admFilter.trim()) return false;
      if (nameFilter) {
        const q = nameFilter.toLowerCase();
        if (!s.name.toLowerCase().includes(q) && !(s.mobile || '').toLowerCase().includes(q)) return false;
      }
      if (fatherFilter && !(s.father_name || '').toLowerCase().includes(fatherFilter.toLowerCase())) return false;
      if (classFilter !== 'All' && s.class_name !== classFilter) return false;
      if (sectionFilter !== 'All' && s.section !== sectionFilter) return false;
      if (groupFilter !== 'All' && (s.group_name || '') !== groupFilter) return false;
      if (genderFilter !== 'All' && (s.gender || '').toLowerCase() !== genderFilter.toLowerCase()) return false;
      if (levelFilter !== 'All' && (s.level || '') !== levelFilter) return false;
      if (sessionFilter !== 'All' && (s.session || '') !== sessionFilter) return false;
      if (regFilter && !String(s.reg_no || '').toLowerCase().includes(regFilter.toLowerCase())) return false;
      if (mediumFilter !== 'All' && (s.medium || '') !== mediumFilter) return false;

      const minA = Number(ageMin) || 0;
      const maxA = Number(ageMax) || 0;
      if (maxA > 0 && s.dob) {
        const yr = new Date().getFullYear() - new Date(s.dob).getFullYear();
        if (yr < minA || yr > maxA) return false;
      }
      return true;
    });

    if (sortSpecs.length > 0) {
      const cols: Record<string, SortColumnDef<Student>> = {
        reg_no: { key: 'reg_no', type: 'natural', accessor: (s) => s.reg_no },
        admission_no: { key: 'admission_no', type: 'natural', accessor: (s) => s.admission_no },
        name: { key: 'name', type: 'text', accessor: (s) => s.name },
        father_name: { key: 'father_name', type: 'text', accessor: (s) => s.father_name },
        class_name: { key: 'class_name', type: 'academic_class', accessor: (s) => s.class_name },
        section: { key: 'section', type: 'section', accessor: (s) => s.section },
        family_no: { key: 'family_no', type: 'numeric', accessor: (s) => s.family_no },
      };
      return sortRecords(list, sortSpecs, cols, compareStudentsDefault);
    }
    if (sortOrder === 'az') return [...list].sort((a, b) => a.name.localeCompare(b.name));
    if (sortOrder === 'za') return [...list].sort((a, b) => b.name.localeCompare(a.name));
    return [...list].sort(compareStudentsDefault);
  }, [students, listOfFilter, cnicFilter, admFilter, nameFilter, fatherFilter, classFilter, sectionFilter, groupFilter, genderFilter, levelFilter, sessionFilter, regFilter, mediumFilter, ageMin, ageMax, sortOrder, sortSpecs]);

  const fmt = (val: string) => {
    if (!val) return '';
    if (textCase === 'upper') return val.toUpperCase();
    if (textCase === 'lower') return val.toLowerCase();
    return val;
  };

  const exportCsv = () => {
    const headers = [
      'Sr#', 'Day', 'Month', 'Year', 'Reg. No.', 'Admission No.', "Student's Name", "Father's Name",
      'Class', 'Section', 'Remarks', 'Gender', 'Contact No.', 'Email', 'Address',
      'Father/Guardian CNIC', 'B-Form', 'Family No.', 'Form No.', 'Session',
      'Subject1', 'Subject2', 'Subject3', 'Subject4', 'Subject5', 'Subject6',
      "Board's Name", 'Category', 'Age', 'Date of Birth', 'Cast', 'Date of Admission',
    ];
    const sourceList = exportScope === 'class' && classFilter !== 'All' ? filtered.filter((s) => s.class_name === classFilter) : filtered;
    const rows = sourceList.map((s, idx) => {
      const dob = parseDateParts(s.dob);
      return [
        idx + 1, dob.day, dob.month, dob.year, s.reg_no || '', s.admission_no, fmt(s.name), fmt(s.father_name),
        s.class_name, s.section, s.status, s.gender, s.mobile || s.home_tel || '', s.email || '', fmt(s.address),
        s.father_nic || s.b_form_nic || '', s.b_form_nic || '', s.family_no || '', s.form_no || '', s.session || '',
        s.subject1 || '', s.subject2 || '', s.subject3 || '', s.subject4 || '', s.subject5 || '', s.subject6 || '',
        s.board_name || '', s.medium || '', calcExactAge(s.dob) || s.age || '', s.dob || '', s.caste || '', s.adm_date || '',
      ];
    });
    const csv = [headers, ...rows].map((r) => r.map((c) => `"${String(c ?? '').replace(/"/g, '""')}"`).join(',')).join('\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `current_students_${listOfFilter.toLowerCase()}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  if (previewFormat) {
    // Group by NIC for family_nic report
    const nicGroups: Record<string, Student[]> = {};
    if (previewFormat === 'family_nic') {
      filtered.forEach((s) => {
        const key = s.b_form_nic || 'No CNIC';
        if (!nicGroups[key]) nicGroups[key] = [];
        nicGroups[key].push(s);
      });
    }

    return (
      <div className="space-y-4">
        <style>{`@media print { @page { size: ${pageSetup}; margin: 10mm; } }`}</style>
        <div className="bg-white rounded-2xl border border-slate-200 p-3 flex flex-wrap items-center justify-between gap-3 no-print">
          <button onClick={() => setPreviewFormat(null)} className="px-4 py-1.5 border border-slate-300 rounded-xl text-xs font-semibold flex items-center gap-1.5 hover:bg-slate-50">
            <X className="w-4 h-4" /> Close Print Preview
          </button>
          <div className="flex items-center gap-2 text-xs">
            <span className="font-semibold text-slate-600">Page Setup:</span>
            <select value={pageSetup} onChange={(e) => setPageSetup(e.target.value as PageSetup)} className="px-2.5 py-1.5 border border-slate-300 rounded-xl bg-white font-medium">
              <option value="A4 portrait">A4 Portrait</option>
              <option value="A4 landscape">A4 Landscape</option>
              <option value="legal portrait">Legal Portrait</option>
              <option value="legal landscape">Legal Landscape</option>
            </select>
          </div>
          <button onClick={() => printWithTitle(`Students List - ${previewFormat}`)} className="px-5 py-1.5 bg-blue-600 hover:bg-blue-700 text-white rounded-xl text-xs font-bold flex items-center gap-1.5">
            <Printer className="w-4 h-4" /> Print Now ({pageSetup})
          </button>
        </div>

        {previewFormat === 'tags' ? (
          <div className="bg-white max-w-[850px] mx-auto p-6 text-black text-xs">
            <div className="flex items-center gap-4 pb-3 mb-4 border-b border-slate-300">
              <img src="/api/asset/mono.jpg" alt="Logo" className="w-12 h-12 object-contain" onError={(e) => { (e.target as HTMLImageElement).style.display = 'none'; }} />
              <div className="flex-1 text-center">
                <div className="text-base font-bold">{schoolName}</div>
                <div className="text-[11px]">{schoolAddress}</div>
                <div className="text-[10px]">Phone: {schoolPhone}</div>
                <div className="text-xs font-bold mt-1">
                  Tag of {classFilter === 'All' ? 'All Classes' : classFilter} {sectionFilter === 'All' ? '' : sectionFilter}, {activeSession}
                </div>
              </div>
            </div>
            <div className="grid grid-cols-2 gap-4">
              {filtered.map((s) => (
                <div key={s.id} className="border border-black text-[11px] break-inside-avoid">
                  <div className="grid grid-cols-[105px_1fr_54px] border-b border-black">
                    <div className="p-1.5 font-bold border-r border-black">Admission No.</div>
                    <div className="p-1.5 text-center font-mono font-bold border-r border-black">{s.admission_no}</div>
                    <div className="p-0.5 flex items-center justify-center overflow-hidden">
                      <img src={`/api/photo/${s.admission_no}`} alt="" className="w-10 h-10 object-cover" onError={(e) => { (e.target as HTMLImageElement).style.display = 'none'; }} />
                    </div>
                  </div>
                  <div className="grid grid-cols-[105px_1fr] border-b border-black">
                    <div className="p-1.5 font-bold border-r border-black">Student's Name</div>
                    <div className="p-1.5 font-semibold">{fmt(s.name)}</div>
                  </div>
                  <div className="grid grid-cols-[105px_1fr] border-b border-black">
                    <div className="p-1.5 font-bold border-r border-black">Father's Name</div>
                    <div className="p-1.5">{fmt(s.father_name)}</div>
                  </div>
                  <div className="grid grid-cols-[105px_1fr] border-b border-black">
                    <div className="p-1.5 font-bold border-r border-black">Class</div>
                    <div className="p-1.5">{s.class_name}</div>
                  </div>
                  <div className="grid grid-cols-[105px_1fr]">
                    <div className="p-1.5 font-bold border-r border-black">Section</div>
                    <div className="p-1.5">{s.section}</div>
                  </div>
                </div>
              ))}
            </div>
          </div>
        ) : previewFormat === 'admitted_slip' ? (
          <div className="space-y-6 max-w-[800px] mx-auto">
            {filtered.slice(0, 40).map((s) => (
              <div key={s.id} className="bg-white border-2 border-black p-4 text-black text-xs break-inside-avoid">
                <div className="flex items-center gap-4 border-b border-black pb-2 mb-2">
                  <img src="/api/asset/mono.jpg" alt="Logo" className="w-12 h-12 object-contain" onError={(e) => { (e.target as HTMLImageElement).style.display = 'none'; }} />
                  <div className="flex-1 text-center">
                    <div className="font-bold text-sm">{schoolName}</div>
                    <div className="text-[11px]">{schoolAddress}</div>
                    <div className="font-bold underline mt-0.5">Admission Order</div>
                  </div>
                </div>
                <table className="w-full border-collapse border border-black text-[11px]">
                  <tbody>
                    <tr><td className="border border-black p-1 font-bold w-40">Student's Name</td><td colSpan={3} className="border border-black p-1 font-semibold">{fmt(s.name)}</td></tr>
                    <tr><td className="border border-black p-1 font-bold">Date of Birth</td><td colSpan={3} className="border border-black p-1">{s.dob || '/  /'}</td></tr>
                    <tr><td className="border border-black p-1 font-bold">Father's Name</td><td colSpan={3} className="border border-black p-1">{fmt(s.father_name)}</td></tr>
                    <tr><td className="border border-black p-1 font-bold">Date of Admission</td><td colSpan={3} className="border border-black p-1">{s.adm_date || '-'}</td></tr>
                    <tr>
                      <td className="border border-black p-1 font-bold">Class to which admitted</td><td className="border border-black p-1">{s.adm_class || s.class_name}</td>
                      <td className="border border-black p-1 font-bold w-20">Section</td><td className="border border-black p-1">{s.section}</td>
                    </tr>
                    <tr><td className="border border-black p-1 font-bold">Telephone No.</td><td colSpan={3} className="border border-black p-1">{s.mobile || s.home_tel || '-'}</td></tr>
                    <tr><td className="border border-black p-1 font-bold">Permanent Address</td><td colSpan={3} className="border border-black p-1">{fmt(s.address)}</td></tr>
                  </tbody>
                </table>
                <div className="mt-2 flex gap-8 text-[11px]">
                  <span>Entered in admission Register and Allotted Roll No.</span>
                  <strong className="font-mono">{s.admission_no}</strong>
                </div>
                <div className="text-[10px] mt-1">Copies to Parent / Personal File / Billing Department / School File.</div>
                <div className="mt-6 pt-2 flex justify-between font-bold text-[11px]">
                  <span>School Stamp</span>
                  <span>Date</span>
                  <span>Managing Director</span>
                </div>
              </div>
            ))}
          </div>
        ) : (
          <div className="bg-white max-w-[1050px] mx-auto p-6 border border-slate-300 text-black text-xs">
            <div className="flex items-start gap-4 pb-2 mb-2">
              <img src="/api/asset/mono.jpg" alt="Logo" className="w-12 h-12 object-contain" onError={(e) => { (e.target as HTMLImageElement).style.display = 'none'; }} />
              <div className="flex-1 text-center">
                <div className="text-base font-bold">{schoolName}</div>
                <div className="text-[11px]">{schoolAddress}</div>
                <div className="text-[10px]">Ph: {schoolPhone}</div>
                <div className="mt-1 inline-block">
                  {previewFormat === 'board_wise' ? (
                    <span className="bg-black text-white font-bold px-3 py-0.5 text-xs">List of students: {activeSession}</span>
                  ) : (
                    <span className="text-xs font-bold">
                      {previewFormat === 'name_list' && `List of current Students of ${classFilter === 'All' ? 'All Classes' : classFilter} ${sectionFilter === 'All' ? '' : sectionFilter}`}
                      {previewFormat === 'all_students' && `List of ${activeSession} students`}
                      {previewFormat === 'list_of_active' && 'List of Active students'}
                      {previewFormat === 'family' && `Family Wise Students List, ${activeSession}`}
                      {previewFormat === 'family_nic' && `List of Current Students, ${activeSession}`}
                      {previewFormat === 'list' && `List of Current Students, ${activeSession}`}
                      {previewFormat === 'academy' && `Academy Students List, ${activeSession}`}
                    </span>
                  )}
                </div>
              </div>
              <div className="text-[11px] font-bold">Page 1</div>
            </div>

            {previewFormat === 'family_nic' ? (
              <table className="w-full border-collapse border border-black text-[11px]">
                <thead className="bg-slate-100">
                  <tr>
                    <th className="border border-black p-1">Sr#</th>
                    <th className="border border-black p-1">Admission</th>
                    <th className="border border-black p-1 text-left">Student's Name</th>
                    <th className="border border-black p-1 text-left">Father's Name</th>
                    <th className="border border-black p-1">Class</th>
                    <th className="border border-black p-1">Contact #</th>
                    <th className="border border-black p-1 text-left">Address</th>
                    <th className="border border-black p-1">Category</th>
                  </tr>
                </thead>
                <tbody>
                  {Object.entries(nicGroups).map(([nic, grp]) => (
                    <React.Fragment key={nic}>
                      <tr className="bg-slate-200 font-bold">
                        <td colSpan={8} className="border border-black px-2 py-1">Family No. : {nic}</td>
                      </tr>
                      {grp.map((s, i) => (
                        <tr key={s.id}>
                          <td className="border border-black p-1 text-center">{i + 1}</td>
                          <td className="border border-black p-1 text-center font-mono">{s.admission_no}</td>
                          <td className="border border-black p-1">{fmt(s.name)}</td>
                          <td className="border border-black p-1">{fmt(s.father_name)}</td>
                          <td className="border border-black p-1 text-center">{s.class_name} {s.section}</td>
                          <td className="border border-black p-1 font-mono">{s.mobile || s.home_tel || '-'}</td>
                          <td className="border border-black p-1">{fmt(s.address)}</td>
                          <td className="border border-black p-1 text-center">{s.medium}</td>
                        </tr>
                      ))}
                    </React.Fragment>
                  ))}
                </tbody>
              </table>
            ) : (
              <table className="w-full border-collapse border border-black text-[11px]">
                <thead className="bg-slate-100">
                  <tr>
                    <th className="border border-black p-1">Sr#</th>
                    <th className="border border-black p-1">Adm. No.</th>
                    <th className="border border-black p-1 text-left">Student's Name</th>
                    <th className="border border-black p-1 text-left">Father's Name</th>
                    {previewFormat !== 'name_list' && <th className="border border-black p-1">Class</th>}
                    {previewFormat !== 'name_list' && <th className="border border-black p-1">Mobile No.</th>}
                    {(previewFormat === 'all_students' || previewFormat === 'list_of_active') && <th className="border border-black p-1">Remarks</th>}
                    {previewFormat === 'board_wise' && (
                      <>
                        <th className="border border-black p-1">Board's Name</th>
                        <th className="border border-black p-1">Year</th>
                        <th className="border border-black p-1">Grade</th>
                        <th className="border border-black p-1">T.Marks</th>
                        <th className="border border-black p-1">Obtained Marks</th>
                        <th className="border border-black p-1">Percentage</th>
                      </>
                    )}
                  </tr>
                </thead>
                <tbody>
                  {filtered.map((s, idx) => (
                    <tr key={s.id}>
                      <td className="border border-black p-1 text-center">{idx + 1}</td>
                      <td className="border border-black p-1 text-center font-mono">{s.admission_no}</td>
                      <td className="border border-black p-1">{fmt(s.name)}</td>
                      <td className="border border-black p-1">{fmt(s.father_name)}</td>
                      {previewFormat !== 'name_list' && <td className="border border-black p-1 text-center">{s.class_name} {s.section}</td>}
                      {previewFormat !== 'name_list' && <td className="border border-black p-1 font-mono">{s.mobile || s.home_tel || '-'}</td>}
                      {(previewFormat === 'all_students' || previewFormat === 'list_of_active') && <td className="border border-black p-1 text-center">{s.status}</td>}
                      {previewFormat === 'board_wise' && (
                        <>
                          <td className="border border-black p-1"></td>
                          <td className="border border-black p-1"></td>
                          <td className="border border-black p-1"></td>
                          <td className="border border-black p-1"></td>
                          <td className="border border-black p-1"></td>
                          <td className="border border-black p-1"></td>
                        </>
                      )}
                    </tr>
                  ))}
                </tbody>
              </table>
            )}

            <div className="mt-8 text-right font-bold text-xs pr-6">
              {previewFormat === 'name_list' || previewFormat === 'family' || previewFormat === 'family_nic' ? 'Maryam Zaheer' : "Principal's Signature"}
            </div>
          </div>
        )}
      </div>
    );
  }

  return (
    <div className="space-y-3 h-full flex flex-col">
      {/* Top Header & Filters */}
      <div className="bg-white rounded-2xl border border-slate-200 shadow-sm p-4 space-y-3 no-print">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-4">
            <h1 className="text-lg font-bold text-slate-900">List of Current Students</h1>
            <div className="flex items-center gap-3 text-xs font-semibold">
              <label className="flex items-center gap-1 cursor-pointer">
                <input
                  type="radio"
                  checked={statusMode === 'Active' && listOfFilter === 'Active'}
                  onChange={() => { setStatusMode('Active'); setListOfFilter('Active'); }}
                /> Active students
              </label>
              <label className="flex items-center gap-1 cursor-pointer">
                <input
                  type="radio"
                  checked={statusMode === 'All' || listOfFilter === 'All'}
                  onChange={() => { setStatusMode('All'); setListOfFilter('All'); }}
                /> All students
              </label>
            </div>
          </div>
          <div className="flex items-center gap-2">
            <button onClick={() => setPreviewFormat('tags')} className="px-3 py-1.5 border border-slate-300 bg-white hover:bg-slate-50 text-slate-800 rounded-xl text-xs font-semibold">
              Print student's Tag
            </button>
            <button onClick={exportCsv} className="px-3 py-1.5 bg-emerald-600 hover:bg-emerald-700 text-white rounded-xl text-xs font-semibold flex items-center gap-1.5">
              <Download className="w-3.5 h-3.5" /> Export to CSV all head
            </button>
            <button onClick={onBack} className="px-3.5 py-1.5 border border-slate-300 rounded-xl text-xs font-semibold flex items-center gap-1.5 hover:bg-slate-50">
              <ArrowLeft className="w-4 h-4" /> Back
            </button>
          </div>
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-11 gap-2 text-xs">
          <input value={cnicFilter} onChange={(e) => setCnicFilter(e.target.value)} placeholder="Father's CNIC" className="px-2 py-1.5 border border-slate-300 rounded-lg" />
          <input value={admFilter} onChange={(e) => setAdmFilter(e.target.value)} placeholder="Admission No." className="px-2 py-1.5 border border-slate-300 rounded-lg" />
          <input value={nameFilter} onChange={(e) => setNameFilter(e.target.value)} placeholder="Name or Mobile" className="px-2 py-1.5 border border-slate-300 rounded-lg" />
          <input value={fatherFilter} onChange={(e) => setFatherFilter(e.target.value)} placeholder="Father's Name" className="px-2 py-1.5 border border-slate-300 rounded-lg" />
          <select value={classFilter} onChange={(e) => setClassFilter(e.target.value)} className="px-1.5 py-1.5 border border-slate-300 rounded-lg bg-white">
            <option value="All">Class (All)</option>
            {uniqueClasses.map((c) => <option key={c} value={c}>{c}</option>)}
          </select>
          <select value={sectionFilter} onChange={(e) => setSectionFilter(e.target.value)} className="px-1.5 py-1.5 border border-slate-300 rounded-lg bg-white">
            <option value="All">Section (All)</option>
            {uniqueSections.map((sec) => <option key={sec} value={sec}>{sec}</option>)}
          </select>
          <select value={groupFilter} onChange={(e) => setGroupFilter(e.target.value)} className="px-1.5 py-1.5 border border-slate-300 rounded-lg bg-white">
            <option value="All">Group (All)</option>
            {uniqueGroups.map((g) => <option key={g} value={g}>{g}</option>)}
          </select>
          <select value={genderFilter} onChange={(e) => setGenderFilter(e.target.value)} className="px-1.5 py-1.5 border border-slate-300 rounded-lg bg-white">
            <option value="All">Gender (All)</option>
            <option value="Male">Male</option><option value="Female">Female</option>
          </select>
          <select
            value={listOfFilter}
            onChange={(e) => {
              const v = e.target.value as 'Active' | 'Left' | 'All';
              setListOfFilter(v);
              setStatusMode(v === 'Active' ? 'Active' : 'All');
            }}
            className="px-1.5 py-1.5 border border-slate-300 rounded-lg bg-white font-semibold"
          >
            <option value="Active">List of: Active</option>
            <option value="Left">List of: Left</option>
            <option value="All">List of: All</option>
          </select>
          <select value={levelFilter} onChange={(e) => setLevelFilter(e.target.value)} className="px-1.5 py-1.5 border border-slate-300 rounded-lg bg-white">
            <option value="All">Level (All)</option>
            {uniqueLevels.map((lv) => <option key={lv} value={lv}>{lv}</option>)}
          </select>
          <select value={sessionFilter} onChange={(e) => setSessionFilter(e.target.value)} className="px-1.5 py-1.5 border border-slate-300 rounded-lg bg-white">
            <option value="All">Session (All)</option>
            {uniqueSessions.map((ss) => <option key={ss} value={ss}>{ss}</option>)}
          </select>
        </div>
        <div className="flex justify-end text-xs font-semibold text-blue-700">
          Total: {filtered.length}
        </div>
      </div>

      {/* Data Grid */}
      <div className="flex-1 bg-white rounded-2xl border border-slate-200 shadow-sm overflow-auto">
        <table className="w-full text-[11px] text-left whitespace-nowrap border-collapse">
          <thead className="bg-slate-100 text-slate-700 uppercase border-b border-slate-300 sticky top-0 z-10">
            <tr>
              <th rowSpan={2} className="py-1.5 px-2 border-r border-slate-200 align-bottom">Sr#</th>
              <th colSpan={3} className="py-1 px-2 text-center border-r border-b border-slate-200 text-[10px]">Date of Birth</th>
              <th rowSpan={2} onClick={(e) => handleColSort('reg_no', e.shiftKey)} className="py-1.5 px-2 border-r border-slate-200 align-bottom cursor-pointer hover:bg-slate-200 select-none">Reg. No. ↕</th>
              <th rowSpan={2} onClick={(e) => handleColSort('admission_no', e.shiftKey)} className="py-1.5 px-2 border-r border-slate-200 align-bottom cursor-pointer hover:bg-slate-200 select-none">Admission No. ↕</th>
              <th rowSpan={2} onClick={(e) => handleColSort('name', e.shiftKey)} className="py-1.5 px-2 border-r border-slate-200 align-bottom cursor-pointer hover:bg-slate-200 select-none">Student&apos;s Name ↕</th>
              <th rowSpan={2} onClick={(e) => handleColSort('father_name', e.shiftKey)} className="py-1.5 px-2 border-r border-slate-200 align-bottom cursor-pointer hover:bg-slate-200 select-none">Father&apos;s Name ↕</th>
              <th rowSpan={2} onClick={(e) => handleColSort('class_name', e.shiftKey)} className="py-1.5 px-2 border-r border-slate-200 align-bottom cursor-pointer hover:bg-slate-200 select-none">Class ↕</th>
              <th rowSpan={2} onClick={(e) => handleColSort('section', e.shiftKey)} className="py-1.5 px-2 border-r border-slate-200 align-bottom cursor-pointer hover:bg-slate-200 select-none">Section ↕</th>
              <th rowSpan={2} className="py-1.5 px-2 border-r border-slate-200 align-bottom">Remarks</th>
              <th rowSpan={2} className="py-1.5 px-2 border-r border-slate-200 align-bottom">Gender</th>
              <th rowSpan={2} className="py-1.5 px-2 border-r border-slate-200 align-bottom">Contact No.</th>
              <th rowSpan={2} className="py-1.5 px-2 border-r border-slate-200 align-bottom">Email</th>
              <th rowSpan={2} className="py-1.5 px-2 border-r border-slate-200 align-bottom">Address</th>
              <th rowSpan={2} className="py-1.5 px-2 border-r border-slate-200 align-bottom">Father/Guardian CNIC</th>
              <th rowSpan={2} className="py-1.5 px-2 border-r border-slate-200 align-bottom">B-Form</th>
              <th rowSpan={2} className="py-1.5 px-2 border-r border-slate-200 align-bottom">Family No.</th>
              <th rowSpan={2} className="py-1.5 px-2 border-r border-slate-200 align-bottom">Form No.</th>
              <th rowSpan={2} className="py-1.5 px-2 border-r border-slate-200 align-bottom">Session</th>
              <th rowSpan={2} className="py-1.5 px-2 border-r border-slate-200 align-bottom">Subject1</th>
              <th rowSpan={2} className="py-1.5 px-2 border-r border-slate-200 align-bottom">Subject2</th>
              <th rowSpan={2} className="py-1.5 px-2 border-r border-slate-200 align-bottom">Subject3</th>
              <th rowSpan={2} className="py-1.5 px-2 border-r border-slate-200 align-bottom">Subject4</th>
              <th rowSpan={2} className="py-1.5 px-2 border-r border-slate-200 align-bottom">Subject5</th>
              <th rowSpan={2} className="py-1.5 px-2 border-r border-slate-200 align-bottom">Subject6</th>
              <th rowSpan={2} className="py-1.5 px-2 border-r border-slate-200 align-bottom">Board's Name</th>
              <th rowSpan={2} className="py-1.5 px-2 border-r border-slate-200 align-bottom">Category</th>
              <th rowSpan={2} className="py-1.5 px-2 border-r border-slate-200 align-bottom">Age</th>
              <th rowSpan={2} className="py-1.5 px-2 border-r border-slate-200 align-bottom">Date of Birth</th>
              <th rowSpan={2} className="py-1.5 px-2 border-r border-slate-200 align-bottom">Cast</th>
              <th rowSpan={2} className="py-1.5 px-2 align-bottom">Date of Adm</th>
            </tr>
            <tr>
              <th className="py-1 px-2 border-r border-slate-200 text-[10px]">Day</th>
              <th className="py-1 px-2 border-r border-slate-200 text-[10px]">Month</th>
              <th className="py-1 px-2 border-r border-slate-200 text-[10px]">Year</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {filtered.map((s, idx) => {
              const dob = parseDateParts(s.dob);
              return (
                <tr key={s.id} className="hover:bg-blue-50/40">
                  <td className="py-1.5 px-2 border-r border-slate-100 font-mono">{idx + 1}</td>
                  <td className="py-1.5 px-2 border-r border-slate-100 font-mono text-center">{dob.day || '-'}</td>
                  <td className="py-1.5 px-2 border-r border-slate-100">{dob.month || '-'}</td>
                  <td className="py-1.5 px-2 border-r border-slate-100 font-mono text-center">{dob.year || '-'}</td>
                  <td className="py-1.5 px-2 border-r border-slate-100 font-mono">{s.reg_no || '-'}</td>
                  <td className="py-1.5 px-2 border-r border-slate-100 font-mono font-bold text-blue-700">{s.admission_no}</td>
                  <td className="py-1.5 px-2 border-r border-slate-100 font-semibold text-slate-900">{fmt(s.name)}</td>
                  <td className="py-1.5 px-2 border-r border-slate-100 text-slate-700">{fmt(s.father_name)}</td>
                  <td className="py-1.5 px-2 border-r border-slate-100">{s.class_name}</td>
                  <td className="py-1.5 px-2 border-r border-slate-100 text-center">{s.section}</td>
                  <td className="py-1.5 px-2 border-r border-slate-100">{s.status}</td>
                  <td className="py-1.5 px-2 border-r border-slate-100">{s.gender}</td>
                  <td className="py-1.5 px-2 border-r border-slate-100 font-mono">{s.mobile || s.home_tel || '-'}</td>
                  <td className="py-1.5 px-2 border-r border-slate-100">{s.email || '-'}</td>
                  <td className="py-1.5 px-2 border-r border-slate-100 max-w-[220px] truncate">{fmt(s.address)}</td>
                  <td className="py-1.5 px-2 border-r border-slate-100 font-mono">{s.father_nic || s.b_form_nic || '-'}</td>
                  <td className="py-1.5 px-2 border-r border-slate-100 font-mono">{s.b_form_nic || '-'}</td>
                  <td className="py-1.5 px-2 border-r border-slate-100 font-mono text-center">{s.family_no || '-'}</td>
                  <td className="py-1.5 px-2 border-r border-slate-100 font-mono">{s.form_no || '-'}</td>
                  <td className="py-1.5 px-2 border-r border-slate-100 font-mono">{s.session || '-'}</td>
                  <td className="py-1.5 px-2 border-r border-slate-100">{s.subject1 || ''}</td>
                  <td className="py-1.5 px-2 border-r border-slate-100">{s.subject2 || ''}</td>
                  <td className="py-1.5 px-2 border-r border-slate-100">{s.subject3 || ''}</td>
                  <td className="py-1.5 px-2 border-r border-slate-100">{s.subject4 || ''}</td>
                  <td className="py-1.5 px-2 border-r border-slate-100">{s.subject5 || ''}</td>
                  <td className="py-1.5 px-2 border-r border-slate-100">{s.subject6 || ''}</td>
                  <td className="py-1.5 px-2 border-r border-slate-100">{s.board_name || ''}</td>
                  <td className="py-1.5 px-2 border-r border-slate-100">{s.medium || ''}</td>
                  <td className="py-1.5 px-2 border-r border-slate-100 text-slate-600">{calcExactAge(s.dob) || s.age || '-'}</td>
                  <td className="py-1.5 px-2 border-r border-slate-100 font-mono">{s.dob || '-'}</td>
                  <td className="py-1.5 px-2 border-r border-slate-100">{s.caste || ''}</td>
                  <td className="py-1.5 px-2 font-mono">{s.adm_date || '-'}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>

      {/* Bottom Toolbar */}
      <div className="bg-white rounded-2xl border border-slate-200 shadow-sm p-3 flex flex-wrap items-center justify-between gap-2 text-xs no-print">
        <div className="flex flex-wrap items-center gap-1.5">
          <button onClick={() => setSortOrder('default')} className={`px-2 py-1 rounded-lg border ${sortOrder === 'default' ? 'bg-blue-600 text-white border-blue-600' : 'bg-white'}`}>All Students</button>
          <button onClick={() => setSortOrder('az')} className={`px-2 py-1 rounded-lg border ${sortOrder === 'az' ? 'bg-blue-600 text-white border-blue-600' : 'bg-white'}`}>A-Z Order</button>
          <button onClick={() => setSortOrder('za')} className={`px-2 py-1 rounded-lg border ${sortOrder === 'za' ? 'bg-blue-600 text-white border-blue-600' : 'bg-white'}`}>Z-A Order</button>
          <button onClick={() => setTextCase(textCase === 'upper' ? 'normal' : 'upper')} className={`px-2 py-1 rounded-lg border ${textCase === 'upper' ? 'bg-slate-800 text-white' : 'bg-white'}`}>AA UPPER</button>
          <button onClick={() => setTextCase(textCase === 'lower' ? 'normal' : 'lower')} className={`px-2 py-1 rounded-lg border ${textCase === 'lower' ? 'bg-slate-800 text-white' : 'bg-white'}`}>aa Lower</button>
          <span className="ml-1 text-slate-600">Reg. No.</span>
          <input value={regFilter} onChange={(e) => setRegFilter(e.target.value)} className="w-20 px-2 py-1 border rounded-lg" placeholder="Reg #" />
          <select value={mediumFilter} onChange={(e) => setMediumFilter(e.target.value)} className="px-2 py-1 border rounded-lg bg-white">
            <option value="All">Medium</option>
            <option value="English">English</option>
            <option value="Urdu">Urdu</option>
          </select>
          <span className="ml-1 text-slate-600">Age</span>
          <input type="number" value={ageMin} onChange={(e) => setAgeMin(e.target.value)} className="w-11 px-1.5 py-1 border rounded-lg text-center" />
          <span className="text-slate-600">-</span>
          <input type="number" value={ageMax} onChange={(e) => setAgeMax(e.target.value)} className="w-11 px-1.5 py-1 border rounded-lg text-center" />
          <label className="flex items-center gap-1 ml-2 cursor-pointer">
            <input type="radio" name="exportScope" checked={exportScope === 'all'} onChange={() => setExportScope('all')} /> All
          </label>
          <label className="flex items-center gap-1 cursor-pointer">
            <input type="radio" name="exportScope" checked={exportScope === 'class'} onChange={() => setExportScope('class')} /> Class wise
          </label>
          <label className="flex items-center gap-1 ml-2 cursor-pointer">
            <input type="radio" name="quickPage" checked={pageSetup === 'A4 landscape'} onChange={() => setPageSetup('A4 landscape')} /> A4 Landscape
          </label>
          <label className="flex items-center gap-1 cursor-pointer">
            <input type="radio" name="quickPage" checked={pageSetup === 'legal portrait'} onChange={() => setPageSetup('legal portrait')} /> Legal Portrait
          </label>
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          <button onClick={exportCsv} className="px-2.5 py-1.5 border border-slate-300 rounded-xl hover:bg-slate-50 font-semibold flex items-center gap-1">
            <Download className="w-3.5 h-3.5 text-emerald-600" /> Export to CSV
          </button>
          <button onClick={() => setPreviewFormat('list')} className="px-2.5 py-1.5 border border-slate-300 hover:bg-slate-50 rounded-xl font-semibold">Print List</button>
          <button onClick={() => setPreviewFormat('name_list')} className="px-2.5 py-1.5 border border-slate-300 hover:bg-slate-50 rounded-xl font-semibold">Print Name List</button>
          <button onClick={() => setPreviewFormat('list_of_active')} className="px-2.5 py-1.5 border border-slate-300 hover:bg-slate-50 rounded-xl font-semibold">Print List of Active</button>
          <button onClick={() => setPreviewFormat('all_students')} className="px-2.5 py-1.5 bg-blue-600 hover:bg-blue-700 text-white rounded-xl font-semibold">Print All Students</button>
          <button onClick={() => setPreviewFormat('admitted_slip')} className="px-2.5 py-1.5 border border-slate-300 hover:bg-slate-50 rounded-xl font-semibold">Print Admitted Slip</button>
          <button onClick={() => setPreviewFormat('academy')} className="px-2.5 py-1.5 border border-slate-300 hover:bg-slate-50 rounded-xl font-semibold">Print Academy list</button>
          <button onClick={() => setPreviewFormat('board_wise')} className="px-2.5 py-1.5 border border-slate-300 hover:bg-slate-50 rounded-xl font-semibold">Board wise List</button>
          <button onClick={() => setPreviewFormat('family')} className="px-2.5 py-1.5 border border-slate-300 hover:bg-slate-50 rounded-xl font-semibold">Print Family wise</button>
          <button onClick={() => setPreviewFormat('family_nic')} className="px-2.5 py-1.5 border border-slate-300 hover:bg-slate-50 rounded-xl font-semibold">Print Family nic wise</button>
        </div>
      </div>
    </div>
  );
};

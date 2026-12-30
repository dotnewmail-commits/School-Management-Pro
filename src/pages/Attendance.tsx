import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowLeft,
  CalendarCheck,
  Check,
  Download,
  FileSpreadsheet,
  MessageSquare,
  Plus,
  Printer,
  Save,
  Upload,
  Users,
} from 'lucide-react';
import { ClassSection } from '../types';
import { PageSetupBar, PrintPaperSize } from '../components/PageSetupBar';
import { OfficialSignature, useSchoolBranding } from '../components/OfficialSignature';
import { parseBarcodeToAdmNo, playScanBeep, useGlobalBarcodeWedge } from '../utils/useBarcodeScanner';
import { useEscapeHandler } from '../utils/shortcuts';
import { getDefaultCurrentMonth } from '../utils/currentMonth';

const DEFAULT_MONTHS = [
  'March', 'April', 'May', 'June', 'July', 'August',
  'September', 'October', 'November', 'December', 'January', 'February',
];
const DAYS = Array.from({ length: 31 }, (_, i) => i + 1);

type AttView = 'hub' | 'student-monthly' | 'staff-monthly';
type PrintKind = null | 'monthly_sheet' | 'empty_sheet' | 'summary' | 'absent_leave' | 'individual';

export const Attendance: React.FC = () => {
  const branding = useSchoolBranding();
  const session = branding?.session || '2026-2027';
  const [view, setView] = useState<AttView>('hub');

  // Student Monthly State
  const [classes, setClasses] = useState<ClassSection[]>([]);
  const [className, setClassName] = useState('All');
  const [section, setSection] = useState('All');
  const [month, setMonth] = useState(() => getDefaultCurrentMonth());
  const [customMonths, setCustomMonths] = useState<string[]>([]);
  const [nameSearch, setNameSearch] = useState('');
  const [admSearch, setAdmSearch] = useState('0');
  const [quickStatus, setQuickStatus] = useState<'P' | 'A' | 'L'>('P');
  const [selectDay, setSelectDay] = useState(new Date().getDate());
  const [barcodeInput, setBarcodeInput] = useState('');
  const [lastScannedMsg, setLastScannedMsg] = useState('');
  const [attendanceFilter, setAttendanceFilter] = useState<'All' | 'P' | 'A' | 'L'>('All');
  const [students, setStudents] = useState<any[]>([]);
  const [stuMarks, setStuMarks] = useState<Record<number, Record<number, string>>>({});
  const [selectedAdm, setSelectedAdm] = useState<number | null>(null);

  // Staff Monthly State
  const [staffList, setStaffList] = useState<any[]>([]);
  const [staffMarks, setStaffMarks] = useState<Record<number, Record<number, string>>>({});
  const [designationFilter, setDesignationFilter] = useState('All');

  const [msg, setMsg] = useState('');
  const [printKind, setPrintKind] = useState<PrintKind>(null);
  const [paperSize, setPaperSize] = useState<PrintPaperSize>('A4 landscape');
  const portalFileRef = useRef<HTMLInputElement>(null);

  useEscapeHandler(() => {
    if (printKind) { setPrintKind(null); return true; }
    if (view !== 'hub') { setView('hub'); return true; }
    return false;
  }, [printKind, view]);

  useEffect(() => {
    window.api.listClasses().then(setClasses);
  }, []);

  const loadStudentMonthly = async () => {
    const res = await window.api.getMonthlyStudentAttendance({
      session,
      month_name: month,
      class_name: className,
      section,
    });
    setStudents(res.students || []);
    setStuMarks(res.marks || {});
  };

  const loadStaffMonthly = async () => {
    const res = await window.api.getMonthlyStaffAttendance({
      session,
      month_name: month,
      designation: designationFilter,
    });
    setStaffList(res.staff || []);
    setStaffMarks(res.marks || {});
  };

  useEffect(() => {
    if (view === 'student-monthly') {
      loadStudentMonthly();
      const syncAndReload = async () => {
        try {
          const res = await window.api.pullInfinityAttendance?.();
          if (res?.imported && res.imported > 0) {
            await loadStudentMonthly();
          }
        } catch {}
      };
      syncAndReload();
      const onFocus = () => syncAndReload();
      window.addEventListener('focus', onFocus);
      const timer = setInterval(syncAndReload, 20000);
      return () => {
        window.removeEventListener('focus', onFocus);
        clearInterval(timer);
      };
    }
    if (view === 'staff-monthly') loadStaffMonthly();
  }, [view, session, month, className, section, designationFilter]);

  const uniqueClasses = Array.from(new Set(classes.map((c) => c.class_name))).sort();
  const allMonths = [...DEFAULT_MONTHS, ...customMonths];

  const filteredStudents = useMemo(() => {
    return students.filter((s) => {
      if (admSearch.trim() && admSearch.trim() !== '0' && String(s.admission_no) !== admSearch.trim()) return false;
      if (nameSearch.trim() && !String(s.name || '').toLowerCase().includes(nameSearch.trim().toLowerCase())) return false;
      if (attendanceFilter !== 'All') {
        const mark = stuMarks[s.admission_no]?.[selectDay] || '';
        if (mark !== attendanceFilter) return false;
      }
      return true;
    });
  }, [students, admSearch, nameSearch, stuMarks, selectDay, attendanceFilter]);

  const toggleStudentDay = (adm: number, day: number) => {
    setStuMarks((prev) => {
      const cur = prev[adm]?.[day] || '';
      const next = cur === '' ? quickStatus : cur === 'P' ? 'A' : cur === 'A' ? 'L' : '';
      return { ...prev, [adm]: { ...(prev[adm] || {}), [day]: next } };
    });
  };

  const handleBarcodeAttendanceScan = async (rawCode: string) => {
    const trimmed = rawCode.trim();
    if (!trimmed) return;
    const admNum = parseBarcodeToAdmNo(trimmed);
    const stu = students.find(
      (s) => (admNum !== null && Number(s.admission_no) === admNum) || String(s.admission_no) === trimmed
    );
    if (!stu) {
      playScanBeep(false);
      setLastScannedMsg(`Not found: "${trimmed}"`);
      setBarcodeInput('');
      return;
    }
    playScanBeep(true);
    const statusToMark = quickStatus;
    setStuMarks((prev) => ({
      ...prev,
      [stu.admission_no]: { ...(prev[stu.admission_no] || {}), [selectDay]: statusToMark },
    }));
    setSelectedAdm(stu.admission_no);
    setBarcodeInput('');
    await window.api.saveMonthlyStudentAttendance({
      session,
      month_name: month,
      entries: [{ admission_no: stu.admission_no, day_num: selectDay, status: statusToMark, remarks: 'Barcode Scan' }],
    });
    const label = statusToMark === 'P' ? 'Present' : statusToMark === 'A' ? 'Absent' : 'Leave';
    const text = `Marked ${label}: #${stu.admission_no} ${stu.name} (${stu.class_name}) — Day ${selectDay}`;
    setLastScannedMsg(text);
    setMsg(text);
    setTimeout(() => setMsg(''), 3000);
  };

  const { scannerSeen: attScannerSeen, markScannerSeen: markAttScannerSeen } = useGlobalBarcodeWedge(
    view === 'student-monthly',
    (code) => handleBarcodeAttendanceScan(code)
  );

  const markColumnDay = (day: number) => {
    setStuMarks((prev) => {
      const next = { ...prev };
      for (const s of filteredStudents) {
        next[s.admission_no] = { ...(next[s.admission_no] || {}), [day]: quickStatus };
      }
      return next;
    });
  };

  const saveStudentMonthly = async () => {
    const entries: any[] = [];
    for (const s of filteredStudents) {
      const row = stuMarks[s.admission_no] || {};
      for (const d of DAYS) {
        entries.push({ admission_no: s.admission_no, day_num: d, status: row[d] || '' });
      }
    }
    await window.api.saveMonthlyStudentAttendance({ session, month_name: month, entries });
    setMsg(`Saved monthly attendance for ${filteredStudents.length} students (${month}).`);
    setTimeout(() => setMsg(''), 3500);
  };

  const toggleStaffDay = (sid: number, day: number) => {
    setStaffMarks((prev) => {
      const cur = prev[sid]?.[day] || '';
      const next = cur === '' ? quickStatus : cur === 'P' ? 'A' : cur === 'A' ? 'L' : '';
      return { ...prev, [sid]: { ...(prev[sid] || {}), [day]: next } };
    });
  };

  const saveStaffMonthly = async () => {
    const entries: any[] = [];
    for (const s of staffList) {
      const row = staffMarks[s.id] || {};
      for (const d of DAYS) {
        entries.push({ staff_id: s.id, day_num: d, status: row[d] || '' });
      }
    }
    await window.api.saveMonthlyStaffAttendance({ session, month_name: month, entries });
    setMsg(`Saved monthly staff attendance (${month}).`);
    setTimeout(() => setMsg(''), 3500);
  };

  const countRow = (row: Record<number, string> = {}) => {
    let P = 0, A = 0, L = 0;
    for (const d of DAYS) {
      if (row[d] === 'P') P++;
      else if (row[d] === 'A') A++;
      else if (row[d] === 'L') L++;
    }
    return { P, A, L, total: P + A + L };
  };

  const exportCsv = (isStaff = false) => {
    const headers = isStaff
      ? ['Sr#', 'Name', 'Designation', ...DAYS.map(String), 'Present', 'Leave', 'Absent', 'Total']
      : ['Sr#', 'Adm#', 'Student Name', 'Class', ...DAYS.map(String), 'Present', 'Leave', 'Absent', 'Total'];
    const lines = [headers.join(',')];
    if (isStaff) {
      staffList.forEach((st, i) => {
        const c = countRow(staffMarks[st.id]);
        lines.push([i + 1, st.name, st.designation, ...DAYS.map((d) => staffMarks[st.id]?.[d] || ''), c.P, c.L, c.A, c.total].join(','));
      });
    } else {
      filteredStudents.forEach((st, i) => {
        const c = countRow(stuMarks[st.admission_no]);
        lines.push([i + 1, st.admission_no, st.name, st.class_name, ...DAYS.map((d) => stuMarks[st.admission_no]?.[d] || ''), c.P, c.L, c.A, c.total].join(','));
      });
    }
    const blob = new Blob([lines.join('\n')], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${isStaff ? 'staff' : 'students'}_attendance_${month}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  // PRINT VIEWS
  if (printKind && view === 'student-monthly') {
    const isEmpty = printKind === 'empty_sheet';
    return (
      <div className="min-h-screen bg-slate-200 p-3 print:bg-white print:p-0">
        <PageSetupBar
          title={`Attendance — ${month} (${className})`}
          documentTitle={`Attendance - ${month} - ${className}`}
          defaultSize={paperSize}
          onSizeChange={setPaperSize}
          onClose={() => setPrintKind(null)}
        />
        <div className="print-sheet bg-white mx-auto p-4 border border-slate-300 text-black text-xs print:border-0" style={{ maxWidth: paperSize.includes('landscape') ? '1080px' : '780px' }}>
          <div className="flex items-center justify-between border-b-2 border-black pb-2 mb-3">
            <img src={branding?.logo_data || '/api/asset/mono.jpg'} alt="" className="w-12 h-12 object-contain" onError={(e) => { (e.target as HTMLImageElement).style.display = 'none'; }} />
            <div className="text-center flex-1">
              <div className="text-base font-extrabold uppercase">{branding?.school_name || 'School'}</div>
              <div className="text-xs font-bold uppercase">
                {printKind === 'summary' ? `ATTENDANCE SUMMARY — DAY ${selectDay} (${month})` :
                 printKind === 'absent_leave' ? `ABSENT & LEAVE ATTENDANCE — ${month}` :
                 printKind === 'individual' ? `INDIVIDUAL STUDENT ATTENDANCE — ${month}` :
                 `ATTENDANCE OF ${month.toUpperCase()} (${className} ${section})`}
              </div>
            </div>
            <div className="text-[10px] font-mono">Date: {new Date().toLocaleDateString('en-GB')}</div>
          </div>

          {printKind === 'summary' ? (
            <table className="w-full border-collapse border border-black text-[11px]">
              <thead>
                <tr className="bg-slate-100 font-bold">
                  <th className="border border-black px-2 py-1 text-left">Class</th>
                  <th className="border border-black px-2 py-1 text-center">Present</th>
                  <th className="border border-black px-2 py-1 text-center">Absent</th>
                  <th className="border border-black px-2 py-1 text-center">Leave</th>
                  <th className="border border-black px-2 py-1 text-center">Total Marked</th>
                </tr>
              </thead>
              <tbody>
                {uniqueClasses.map((cls) => {
                  const list = students.filter((s) => s.class_name === cls);
                  const P = list.filter((s) => stuMarks[s.admission_no]?.[selectDay] === 'P').length;
                  const A = list.filter((s) => stuMarks[s.admission_no]?.[selectDay] === 'A').length;
                  const L = list.filter((s) => stuMarks[s.admission_no]?.[selectDay] === 'L').length;
                  return (
                    <tr key={cls}>
                      <td className="border border-black px-2 py-1 font-bold">{cls}</td>
                      <td className="border border-black px-2 py-1 text-center font-mono">{P}</td>
                      <td className="border border-black px-2 py-1 text-center font-mono">{A}</td>
                      <td className="border border-black px-2 py-1 text-center font-mono">{L}</td>
                      <td className="border border-black px-2 py-1 text-center font-mono font-bold">{P + A + L}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          ) : (
            <table className="w-full border-collapse border border-black text-[9px]">
              <thead>
                <tr className="bg-slate-100 font-bold">
                  <th className="border border-black px-1 py-1">Sr</th>
                  <th className="border border-black px-1 py-1">Adm#</th>
                  <th className="border border-black px-1.5 py-1 text-left">Student's Name</th>
                  {DAYS.map((d) => <th key={d} className="border border-black px-0.5 py-1 text-center w-5">{d}</th>)}
                  <th className="border border-black px-1 py-1 text-center">P</th>
                  <th className="border border-black px-1 py-1 text-center">A</th>
                  <th className="border border-black px-1 py-1 text-center">L</th>
                </tr>
              </thead>
              <tbody>
                {(printKind === 'individual' && selectedAdm ? filteredStudents.filter((s) => s.admission_no === selectedAdm) : filteredStudents).map((s, idx) => {
                  const row = stuMarks[s.admission_no] || {};
                  const c = countRow(row);
                  return (
                    <tr key={s.admission_no}>
                      <td className="border border-black px-1 py-1 text-center">{idx + 1}</td>
                      <td className="border border-black px-1 py-1 text-center font-mono">{s.admission_no}</td>
                      <td className="border border-black px-1.5 py-1 font-semibold">{s.name}</td>
                      {DAYS.map((d) => {
                        const val = isEmpty ? '' : (row[d] || '');
                        const showVal = printKind === 'absent_leave' ? (val === 'A' || val === 'L' ? val : '') : val;
                        return (
                          <td
                            key={d}
                            className={`border border-black text-center font-mono ${
                              showVal === 'A' ? 'bg-red-100 font-bold text-red-700' : showVal === 'L' ? 'bg-amber-100 font-bold text-amber-800' : ''
                            }`}
                          >
                            {showVal}
                          </td>
                        );
                      })}
                      <td className="border border-black px-1 text-center font-mono font-bold">{isEmpty ? '' : c.P}</td>
                      <td className="border border-black px-1 text-center font-mono font-bold">{isEmpty ? '' : c.A}</td>
                      <td className="border border-black px-1 text-center font-mono font-bold">{isEmpty ? '' : c.L}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          )}
          <div className="mt-8 flex justify-between items-end">
            <OfficialSignature role="accountant" label="Class Teacher" />
            <OfficialSignature role="principal" label="Principal" />
          </div>
        </div>
      </div>
    );
  }

  if (view === 'hub') {
    return (
      <div className="bg-[#f1f6bc] border-2 border-[#b5be70] rounded-2xl p-5 space-y-5">
        <div>
          <h1 className="text-xl font-extrabold text-slate-900">Attendance</h1>
          <p className="text-xs text-slate-700">Student's Monthly Register (1–31 Days), Attendance Reports &amp; Staff Attendance</p>
        </div>
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <div className="bg-[#e8eeaa] border border-[#b5be70] rounded-xl p-4 space-y-3">
            <div className="text-xs font-extrabold uppercase text-slate-800 border-b border-[#c3cc78] pb-1">Student's Attendance</div>
            <button
              type="button"
              onClick={() => setView('student-monthly')}
              className="w-full px-4 py-3 bg-white hover:bg-blue-50 border border-slate-300 rounded-xl text-left text-sm font-bold flex items-center gap-3 shadow-xs"
            >
              <CalendarCheck className="w-5 h-5 text-blue-600" /> Manual Attendance (Monthly 1–31 Register)
            </button>
            <button
              type="button"
              onClick={() => { setView('student-monthly'); setPrintKind('summary'); }}
              className="w-full px-4 py-3 bg-white hover:bg-emerald-50 border border-slate-300 rounded-xl text-left text-sm font-bold flex items-center gap-3 shadow-xs"
            >
              <Printer className="w-5 h-5 text-emerald-700" /> Attendance Reports &amp; Absent/Leave Sheet
            </button>
          </div>
          <div className="bg-[#e8eeaa] border border-[#b5be70] rounded-xl p-4 space-y-3">
            <div className="text-xs font-extrabold uppercase text-slate-800 border-b border-[#c3cc78] pb-1">Teacher's / Staff Attendance</div>
            <button
              type="button"
              onClick={() => setView('staff-monthly')}
              className="w-full px-4 py-3 bg-white hover:bg-amber-50 border border-slate-300 rounded-xl text-left text-sm font-bold flex items-center gap-3 shadow-xs"
            >
              <Users className="w-5 h-5 text-amber-700" /> Staff Attendance (Monthly 1–31 Register)
            </button>
          </div>
        </div>
      </div>
    );
  }

  if (view === 'staff-monthly') {
    return (
      <div className="bg-[#e8eeaa] border-2 border-[#a9b35e] rounded-xl p-2.5 space-y-2 flex flex-col min-h-[540px] lg:h-[calc(100vh-110px)]">
        <div className="flex flex-wrap items-center gap-2 text-xs font-bold shrink-0">
          <span className="text-base font-extrabold">STAFF ATTENDANCE</span>
          <select value={month} onChange={(e) => setMonth(e.target.value)} className="px-2 py-1 bg-white border border-slate-400 rounded">
            {allMonths.map((m) => <option key={m} value={m}>{m}</option>)}
          </select>
          <select value={designationFilter} onChange={(e) => setDesignationFilter(e.target.value)} className="px-2 py-1 bg-white border border-slate-400 rounded">
            <option value="All">All Designations</option>
            <option value="Teacher">Teacher</option>
            <option value="Principal">Principal</option>
            <option value="Admin">Admin</option>
          </select>
          <div className="flex items-center gap-1 bg-white border border-slate-400 rounded px-2 py-1">
            <span>Mark:</span>
            {(['P', 'A', 'L'] as const).map((st) => (
              <button key={st} type="button" onClick={() => setQuickStatus(st)} className={`px-2 py-0.5 rounded ${quickStatus === st ? 'bg-blue-600 text-white' : 'bg-slate-100'}`}>{st}</button>
            ))}
          </div>
          <button type="button" onClick={saveStaffMonthly} className="ml-auto px-3 py-1 bg-emerald-600 text-white rounded flex items-center gap-1"><Save className="w-3.5 h-3.5" /> Save</button>
          <button type="button" onClick={() => exportCsv(true)} className="px-3 py-1 bg-white border border-slate-400 rounded flex items-center gap-1"><FileSpreadsheet className="w-3.5 h-3.5 text-emerald-700" /> CSV</button>
          <button type="button" onClick={() => setView('hub')} className="px-3 py-1 bg-white border border-slate-400 rounded flex items-center gap-1"><ArrowLeft className="w-3.5 h-3.5 text-amber-600" /> Back</button>
        </div>
        {msg && <div className="px-3 py-1 bg-emerald-100 border border-emerald-400 text-emerald-900 text-xs font-bold rounded shrink-0">{msg}</div>}
        <div className="flex-1 min-h-0 bg-white border border-slate-500 overflow-auto">
          <table className="w-full text-[11px] border-collapse whitespace-nowrap">
            <thead className="bg-[#f0f0f0] sticky top-0 z-10 border-b border-slate-400 font-bold">
              <tr>
                <th className="border-r border-slate-300 px-1.5 py-1">Sr</th>
                <th className="border-r border-slate-300 px-2 py-1 text-left">Staff Name</th>
                <th className="border-r border-slate-300 px-2 py-1 text-left">Designation</th>
                {DAYS.map((d) => <th key={d} className="border-r border-slate-300 px-1 py-1 text-center w-7">{d}</th>)}
                <th className="border-r border-slate-300 px-1.5 py-1 text-center text-emerald-700">P</th>
                <th className="border-r border-slate-300 px-1.5 py-1 text-center text-amber-700">L</th>
                <th className="border-r border-slate-300 px-1.5 py-1 text-center text-red-700">A</th>
                <th className="px-1.5 py-1 text-center">Total</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200">
              {staffList.map((st, idx) => {
                const c = countRow(staffMarks[st.id]);
                return (
                  <tr key={st.id} className="hover:bg-slate-50">
                    <td className="border-r border-slate-200 px-1.5 py-1 text-center">{idx + 1}</td>
                    <td className="border-r border-slate-200 px-2 py-1 font-semibold">{st.name}</td>
                    <td className="border-r border-slate-200 px-2 py-1">{st.designation}</td>
                    {DAYS.map((d) => {
                      const val = staffMarks[st.id]?.[d] || '';
                      return (
                        <td
                          key={d}
                          onClick={() => toggleStaffDay(st.id, d)}
                          className={`border-r border-slate-200 text-center font-mono font-bold cursor-pointer select-none ${
                            val === 'P' ? 'text-emerald-700 bg-emerald-50/50' : val === 'A' ? 'text-red-700 bg-red-100' : val === 'L' ? 'text-amber-800 bg-amber-100' : ''
                          }`}
                        >
                          {val}
                        </td>
                      );
                    })}
                    <td className="border-r border-slate-200 px-1.5 text-center font-mono font-bold text-emerald-700">{c.P}</td>
                    <td className="border-r border-slate-200 px-1.5 text-center font-mono font-bold text-amber-700">{c.L}</td>
                    <td className="border-r border-slate-200 px-1.5 text-center font-mono font-bold text-red-700">{c.A}</td>
                    <td className="px-1.5 text-center font-mono font-bold">{c.total}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>
    );
  }

  return (
    <div className="bg-[#e8eeaa] border-2 border-[#a9b35e] rounded-xl p-2.5 space-y-2 flex flex-col min-h-[540px] lg:h-[calc(100vh-110px)]">
      <input
        ref={portalFileRef}
        type="file"
        accept=".json"
        className="hidden"
        onChange={(e) => {
          const f = e.target.files?.[0];
          if (!f) return;
          const r = new FileReader();
          r.onload = () => {
            try {
              const p = JSON.parse(String(r.result || '{}'));
              if (p.stuMarks) setStuMarks(p.stuMarks);
              setMsg('Attendance imported from portal file. Click Save to persist.');
            } catch {
              setMsg('Invalid JSON file.');
            }
          };
          r.readAsText(f);
        }}
      />

      {/* Top Bar matching screenshot */}
      <div className="flex flex-wrap items-center gap-2 text-xs font-bold shrink-0">
        <span className="text-base font-extrabold tracking-tight">STUDENTS ATTENDANCE</span>
        <button
          type="button"
          onClick={() => {
            const name = prompt('Enter new month/term tab name (e.g. Summer Camp):');
            if (name && name.trim()) {
              setCustomMonths((prev) => (prev.includes(name.trim()) ? prev : [...prev, name.trim()]));
              setMonth(name.trim());
            }
          }}
          className="px-2 py-1 bg-white border border-slate-400 rounded flex items-center gap-1"
        >
          <Plus className="w-3 h-3" /> Add New Month
        </button>
        <div>
          Name:
          <input value={nameSearch} onChange={(e) => setNameSearch(e.target.value)} className="ml-1 w-28 px-1.5 py-1 bg-white border border-slate-400 rounded" />
        </div>
        <div>
          Adm#:
          <input value={admSearch} onChange={(e) => setAdmSearch(e.target.value)} className="ml-1 w-14 px-1.5 py-1 bg-white border border-slate-400 rounded text-center font-mono" />
        </div>
        <div className="flex items-center gap-1.5 bg-blue-50 border border-blue-400 rounded px-2 py-0.5">
          <span
            className={`inline-flex items-center gap-1.5 px-2 py-0.5 rounded text-[10px] font-extrabold ${
              attScannerSeen
                ? 'bg-emerald-50 text-emerald-800 border border-emerald-300'
                : 'bg-red-50 text-red-700 border border-red-300'
            }`}
            title="Green = Scanner Connected & Verified | Red = Not Connected yet (scan any barcode to connect)"
          >
            <span
              className={`w-2.5 h-2.5 rounded-full shrink-0 ${
                attScannerSeen ? 'bg-emerald-500 shadow-[0_0_6px_#10b981]' : 'bg-red-500 shadow-[0_0_6px_#ef4444]'
              }`}
            />
            {attScannerSeen ? 'Connected' : 'Not Connected'}
          </span>
          <input
            data-barcode-input="true"
            value={barcodeInput}
            onChange={(e) => setBarcodeInput(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter' || e.key === 'Tab') {
                if (barcodeInput.trim()) {
                  e.preventDefault();
                  markAttScannerSeen(barcodeInput.trim());
                  handleBarcodeAttendanceScan(barcodeInput);
                }
              }
            }}
            placeholder="Scan ID / Voucher..."
            className="w-32 px-1.5 py-0.5 bg-white border border-blue-300 rounded font-mono text-xs"
            title="Scan student ID card or voucher barcode (USB or Bluetooth)"
          />
          {lastScannedMsg && (
            <span className="text-[10px] text-emerald-700 font-bold max-w-[180px] truncate" title={lastScannedMsg}>
              {lastScannedMsg}
            </span>
          )}
        </div>
        <div>
          Month:
          <select value={month} onChange={(e) => setMonth(e.target.value)} className="ml-1 px-2 py-1 bg-white border border-slate-400 rounded">
            {allMonths.map((m) => <option key={m} value={m}>{m}</option>)}
          </select>
        </div>
        <div>
          Class:
          <select value={className} onChange={(e) => setClassName(e.target.value)} className="ml-1 px-2 py-1 bg-white border border-slate-400 rounded">
            <option value="All">All</option>
            {uniqueClasses.map((c) => <option key={c} value={c}>{c}</option>)}
          </select>
        </div>
        <div>
          Sec:
          <select value={section} onChange={(e) => setSection(e.target.value)} className="ml-1 px-1.5 py-1 bg-white border border-slate-400 rounded">
            <option value="All">All</option>
            <option value="A">A</option>
            <option value="B">B</option>
            <option value="C">C</option>
          </select>
        </div>
        <div>
          Attendance:
          <select
            value={attendanceFilter}
            onChange={(e) => setAttendanceFilter(e.target.value as 'All' | 'P' | 'A' | 'L')}
            title={`Filter students by attendance on Day ${selectDay}`}
            className="ml-1 px-2 py-1 bg-white border border-slate-400 rounded"
          >
            <option value="All">All</option>
            <option value="P">Present</option>
            <option value="A">Absent</option>
            <option value="L">Leave</option>
          </select>
        </div>
        <div className="flex items-center gap-1 bg-white border border-slate-400 rounded px-2 py-1">
          <span>Click =</span>
          {(['P', 'A', 'L'] as const).map((st) => (
            <button key={st} type="button" onClick={() => setQuickStatus(st)} className={`px-2 py-0.5 rounded ${quickStatus === st ? 'bg-blue-600 text-white' : 'bg-slate-100'}`}>{st}</button>
          ))}
        </div>
        <button type="button" onClick={saveStudentMonthly} className="ml-auto px-3 py-1 bg-emerald-600 hover:bg-emerald-700 text-white rounded flex items-center gap-1">
          <Save className="w-3.5 h-3.5" /> Save
        </button>
      </div>

      {msg && <div className="px-3 py-1 bg-emerald-100 border border-emerald-400 text-emerald-900 text-xs font-bold rounded shrink-0">{msg}</div>}

      {/* 1..31 Monthly Grid */}
      <div className="flex-1 min-h-0 bg-white border border-slate-500 overflow-auto">
        <table className="w-full text-[11px] border-collapse whitespace-nowrap">
          <thead className="bg-[#f0f0f0] sticky top-0 z-10 border-b border-slate-400 font-bold">
            <tr>
              <th className="border-r border-slate-300 px-1.5 py-1">Sr</th>
              <th className="border-r border-slate-300 px-1.5 py-1">Adm#</th>
              <th className="border-r border-slate-300 px-2 py-1 text-left">Student's Name</th>
              <th className="border-r border-slate-300 px-1.5 py-1">Class</th>
              {DAYS.map((d) => (
                <th
                  key={d}
                  onClick={() => markColumnDay(d)}
                  title={`Click to mark all students "${quickStatus}" for Day ${d}`}
                  className={`border-r border-slate-300 px-1 py-1 text-center w-7 cursor-pointer hover:bg-blue-100 ${d === selectDay ? 'bg-amber-100 text-amber-900' : ''}`}
                >
                  {d}
                </th>
              ))}
              <th className="border-r border-slate-300 px-1.5 py-1 text-center text-emerald-700">Present</th>
              <th className="border-r border-slate-300 px-1.5 py-1 text-center text-amber-700">Leave</th>
              <th className="border-r border-slate-300 px-1.5 py-1 text-center text-red-700">Absent</th>
              <th className="px-1.5 py-1 text-center">Total</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-200">
            {filteredStudents.map((st, idx) => {
              const c = countRow(stuMarks[st.admission_no]);
              const isSel = selectedAdm === st.admission_no;
              return (
                <tr key={st.admission_no} onClick={() => setSelectedAdm(st.admission_no)} className={isSel ? 'bg-blue-50' : 'hover:bg-slate-50'}>
                  <td className="border-r border-slate-200 px-1.5 py-1 text-center">{idx + 1}</td>
                  <td className="border-r border-slate-200 px-1.5 py-1 text-center font-mono">{st.admission_no}</td>
                  <td className="border-r border-slate-200 px-2 py-1 font-semibold">{st.name}</td>
                  <td className="border-r border-slate-200 px-1.5 py-1">{st.class_name}</td>
                  {DAYS.map((d) => {
                    const val = stuMarks[st.admission_no]?.[d] || '';
                    return (
                      <td
                        key={d}
                        onClick={(e) => { e.stopPropagation(); toggleStudentDay(st.admission_no, d); }}
                        className={`border-r border-slate-200 text-center font-mono font-bold cursor-pointer select-none ${
                          val === 'P' ? 'text-emerald-700 bg-emerald-50/50' : val === 'A' ? 'text-red-700 bg-red-100' : val === 'L' ? 'text-amber-800 bg-amber-100' : ''
                        }`}
                      >
                        {val}
                      </td>
                    );
                  })}
                  <td className="border-r border-slate-200 px-1.5 text-center font-mono font-bold text-emerald-700">{c.P}</td>
                  <td className="border-r border-slate-200 px-1.5 text-center font-mono font-bold text-amber-700">{c.L}</td>
                  <td className="border-r border-slate-200 px-1.5 text-center font-mono font-bold text-red-700">{c.A}</td>
                  <td className="px-1.5 text-center font-mono font-bold">{c.total}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>

      {/* Bottom Bar matching screenshot */}
      <div className="bg-[#cfd96b] border border-[#9ea846] rounded-lg p-1.5 flex flex-wrap items-center gap-1.5 text-xs font-bold shrink-0">
        <div className="flex items-center gap-1">
          <span>Select Day</span>
          <select value={selectDay} onChange={(e) => setSelectDay(Number(e.target.value))} className="px-1.5 py-1 bg-white border border-slate-400 rounded font-mono">
            {DAYS.map((d) => <option key={d} value={d}>{d}</option>)}
          </select>
        </div>
        <button type="button" onClick={() => setPrintKind('empty_sheet')} className="px-2.5 py-1 bg-white hover:bg-blue-50 border border-slate-400 rounded flex items-center gap-1"><Printer className="w-3.5 h-3.5" /> Print Empty</button>
        <button type="button" onClick={() => setPrintKind('individual')} className="px-2.5 py-1 bg-white hover:bg-blue-50 border border-slate-400 rounded flex items-center gap-1"><Printer className="w-3.5 h-3.5" /> Individual</button>
        <button type="button" onClick={() => setPrintKind('summary')} className="px-2.5 py-1 bg-white hover:bg-blue-50 border border-slate-400 rounded flex items-center gap-1"><Printer className="w-3.5 h-3.5" /> Attendance Summary</button>
        <button type="button" onClick={() => setPrintKind('monthly_sheet')} className="px-2.5 py-1 bg-white hover:bg-blue-50 border border-slate-400 rounded flex items-center gap-1"><Printer className="w-3.5 h-3.5" /> Classwise Sheet</button>
        <button type="button" onClick={() => setPrintKind('absent_leave')} className="px-2.5 py-1 bg-white hover:bg-red-50 border border-slate-400 rounded flex items-center gap-1 text-red-700"><Printer className="w-3.5 h-3.5" /> Absent &amp; Leave</button>
        <button type="button" onClick={() => exportCsv(false)} className="px-2.5 py-1 bg-white hover:bg-emerald-50 border border-slate-400 rounded flex items-center gap-1"><FileSpreadsheet className="w-3.5 h-3.5 text-emerald-700" /> Export CSV</button>
        <button
          type="button"
          onClick={() => {
            const blob = new Blob([JSON.stringify({ session, month, stuMarks }, null, 2)], { type: 'application/json' });
            const url = URL.createObjectURL(blob);
            const a = document.createElement('a');
            a.href = url;
            a.download = `attendance_portal_${month}.json`;
            a.click();
            URL.revokeObjectURL(url);
          }}
          className="px-2.5 py-1 bg-white hover:bg-sky-50 border border-slate-400 rounded flex items-center gap-1"
        >
          <Upload className="w-3.5 h-3.5 text-sky-600" /> Upload Portal
        </button>
        <button type="button" onClick={() => portalFileRef.current?.click()} className="px-2.5 py-1 bg-white hover:bg-emerald-50 border border-slate-400 rounded flex items-center gap-1"><Download className="w-3.5 h-3.5 text-emerald-600" /> Download</button>
        <button
          type="button"
          onClick={() => {
            const absentToday = filteredStudents.filter((s) => stuMarks[s.admission_no]?.[selectDay] === 'A');
            if (absentToday.length === 0) { setMsg(`No students marked Absent on Day ${selectDay}.`); return; }
            const st = absentToday[0];
            const clean = String(st.mobile || '').replace(/\D/g, '');
            const intl = clean.startsWith('0') ? `92${clean.slice(1)}` : clean;
            const txt = encodeURIComponent(`Dear Parent, ${st.name} (Adm #${st.admission_no}) is Absent today (Day ${selectDay} ${month}). — ${branding?.school_name || 'School'}`);
            window.open(intl ? `https://wa.me/${intl}?text=${txt}` : `https://wa.me/?text=${txt}`, '_blank');
          }}
          className="px-2.5 py-1 bg-white hover:bg-amber-50 border border-slate-400 rounded flex items-center gap-1"
        >
          <MessageSquare className="w-3.5 h-3.5 text-red-600" /> Send SMS
        </button>
        <button type="button" onClick={() => setView('hub')} className="ml-auto px-3 py-1 bg-white hover:bg-slate-100 border border-slate-400 rounded flex items-center gap-1">
          <ArrowLeft className="w-3.5 h-3.5 text-amber-600" /> Back
        </button>
      </div>
    </div>
  );
};

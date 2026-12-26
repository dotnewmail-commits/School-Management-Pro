import React, { useEffect, useMemo, useState } from 'react';
import { Plus, Trash2, Users, Clock, Printer } from 'lucide-react';
import { StaffMember, TimetableEntry } from '../types';
import { PageSetupBar, PrintPaperSize } from '../components/PageSetupBar';
import { OfficialSignature, useSchoolBranding } from '../components/OfficialSignature';
import { sanitizePdfFilename } from '../utils/printTitle';

const DAYS = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];

export const StaffTimetable: React.FC<{ mode: 'staff' | 'timetable' }> = ({ mode }) => {
  const branding = useSchoolBranding();
  const [staff, setStaff] = useState<StaffMember[]>([]);
  const [timetable, setTimetable] = useState<TimetableEntry[]>([]);
  const [filterTeacher, setFilterTeacher] = useState<string>('All');
  const [printTeachers, setPrintTeachers] = useState<string[] | null>(null);
  const [paperSize, setPaperSize] = useState<PrintPaperSize>('A4 landscape');

  // Staff form
  const [sName, setSName] = useState('');
  const [sFather, setSFather] = useState('');
  const [sDes, setSDes] = useState('Teacher');
  const [sMobile, setSMobile] = useState('');
  const [sSalary, setSSalary] = useState('25000');

  // Timetable form
  const [tTeacher, setTTeacher] = useState('');
  const [tClass, setTClass] = useState('Prep');
  const [tDay, setTDay] = useState('Monday');
  const [tPeriod, setTPeriod] = useState('1');
  const [tSubject, setTSubject] = useState('English');
  const [tSlot, setTSlot] = useState('08:00 - 08:40');

  const loadData = async () => {
    const [st, tt] = await Promise.all([window.api.listStaff(), window.api.listTimetable()]);
    setStaff(st);
    setTimetable(tt);
    if (st.length > 0 && !tTeacher) setTTeacher(st[0].name);
  };

  useEffect(() => {
    loadData();
  }, [mode]);

  const teacherNames = useMemo(() => {
    const set = new Set<string>();
    for (const t of timetable) {
      if (t.teacher_name?.trim()) set.add(t.teacher_name.trim());
    }
    return Array.from(set).sort((a, b) => a.localeCompare(b));
  }, [timetable]);

  const filteredTimetable = useMemo(() => {
    if (filterTeacher === 'All') return timetable;
    return timetable.filter((t) => t.teacher_name === filterTeacher);
  }, [timetable, filterTeacher]);

  const handleAddStaff = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!sName) return;
    await window.api.createStaff({ name: sName, father_name: sFather, designation: sDes, mobile: sMobile, basic_salary: Number(sSalary) });
    setSName(''); setSFather(''); setSMobile('');
    loadData();
  };

  const handleAddTT = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!tTeacher || !tSubject) return;
    await window.api.addTimetable({ teacher_name: tTeacher, class_name: tClass, day_of_week: tDay, period_no: Number(tPeriod), subject: tSubject, time_slot: tSlot });
    loadData();
  };

  if (mode === 'staff') {
    return (
      <div className="space-y-4">
        <div>
          <h1 className="text-xl font-bold text-slate-900">Staff & Faculty Directory</h1>
          <p className="text-xs text-slate-500">{staff.length} active teachers & staff members</p>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
          <form onSubmit={handleAddStaff} className="bg-white rounded-2xl border border-slate-200 shadow-sm p-5 space-y-3 h-fit">
            <h2 className="font-bold text-slate-800 text-sm flex items-center gap-2"><Users className="w-4 h-4 text-blue-600" /> Add Staff Member</h2>
            <input type="text" required placeholder="Full Name *" value={sName} onChange={(e) => setSName(e.target.value)} className="w-full px-3 py-2 text-sm border border-slate-200 rounded-xl" />
            <input type="text" placeholder="Father / Husband Name" value={sFather} onChange={(e) => setSFather(e.target.value)} className="w-full px-3 py-2 text-sm border border-slate-200 rounded-xl" />
            <input type="text" placeholder="Designation (e.g. Teacher)" value={sDes} onChange={(e) => setSDes(e.target.value)} className="w-full px-3 py-2 text-sm border border-slate-200 rounded-xl" />
            <input type="text" placeholder="Mobile #" value={sMobile} onChange={(e) => setSMobile(e.target.value)} className="w-full px-3 py-2 text-sm border border-slate-200 rounded-xl" />
            <input type="number" placeholder="Basic Salary (PKR)" value={sSalary} onChange={(e) => setSSalary(e.target.value)} className="w-full px-3 py-2 text-sm border border-slate-200 rounded-xl" />
            <button type="submit" className="w-full py-2.5 bg-blue-600 hover:bg-blue-700 text-white rounded-xl text-sm font-semibold flex items-center justify-center gap-1.5">
              <Plus className="w-4 h-4" /> Add Staff
            </button>
          </form>

          <div className="lg:col-span-2 bg-white rounded-2xl border border-slate-200 shadow-sm overflow-auto max-h-[580px]">
            <table className="w-full text-sm text-left">
              <thead className="text-xs text-slate-500 uppercase bg-slate-50 border-b border-slate-200 sticky top-0">
                <tr>
                  <th className="py-3 px-4">Code</th>
                  <th className="py-3 px-4">Name</th>
                  <th className="py-3 px-4">Designation</th>
                  <th className="py-3 px-4">Mobile</th>
                  <th className="py-3 px-4">Status</th>
                  <th className="py-3 px-4 text-right">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {staff.map((st) => (
                  <tr key={st.id} className="hover:bg-slate-50">
                    <td className="py-2.5 px-4 font-mono text-xs">{st.code}</td>
                    <td className="py-2.5 px-4 font-medium text-slate-900">{st.name}</td>
                    <td className="py-2.5 px-4 text-slate-600">{st.designation}</td>
                    <td className="py-2.5 px-4 text-slate-500 text-xs">{st.mobile || '-'}</td>
                    <td className="py-2.5 px-4"><span className="px-2 py-0.5 text-xs rounded-full bg-emerald-50 text-emerald-700">{st.status}</span></td>
                    <td className="py-2.5 px-4 text-right space-x-1">
                      <button
                        onClick={async () => {
                          const amt = prompt(`Pay monthly salary to ${st.name} (PKR):`, String(st.basic_salary || 25000));
                          if (!amt) return;
                          await window.api.addExpense({ head_name: 'Staff Salary', amount: Number(amt), paid_to: st.name, description: `Salary payment (${st.designation})` });
                          alert(`Salary voucher of PKR ${Number(amt).toLocaleString()} recorded for ${st.name}.`);
                        }}
                        className="px-2 py-1 text-xs bg-emerald-50 text-emerald-700 hover:bg-emerald-100 rounded-lg font-medium"
                      >
                        Pay Salary
                      </button>
                      <button onClick={async () => { await window.api.deleteStaff(st.id); loadData(); }} className="p-1 text-slate-400 hover:text-red-600"><Trash2 className="w-4 h-4 inline" /></button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      </div>
    );
  }

  // ===== TEACHER TIMETABLE FULL-SCREEN PDF PREVIEW =====
  if (printTeachers && printTeachers.length > 0) {
    const schoolName = branding?.school_name || 'Native Public High School';
    const schoolAddress = branding?.address || '';
    const schoolPhone = branding?.phone || '';
    const sessionLabel = branding?.session || '2026-2027';
    const isSingle = printTeachers.length === 1;
    const docTitle = sanitizePdfFilename(
      isSingle
        ? `${printTeachers[0]} - Timetable Schedule (${sessionLabel})`
        : `All Teachers - Timetable Schedules (${printTeachers.length} Teachers - ${sessionLabel})`
    );

    const allPeriods = Array.from(
      new Set(timetable.map((t) => Number(t.period_no) || 1))
    ).sort((a, b) => a - b);
    const periodNums = allPeriods.length > 0 ? allPeriods : [1, 2, 3, 4, 5, 6, 7, 8];

    return (
      <div className="space-y-3 p-3 bg-slate-100 h-full overflow-y-auto print:h-auto print:overflow-visible print:p-0 print:bg-white">
        <PageSetupBar
          title={isSingle ? `Teacher Timetable — ${printTeachers[0]}` : `All Teachers Timetable (${printTeachers.length} Teachers)`}
          documentTitle={docTitle}
          defaultSize={paperSize}
          onSizeChange={setPaperSize}
          onClose={() => setPrintTeachers(null)}
        />

        {printTeachers.map((teacherName, tIdx) => {
          const teacherMeta = staff.find((s) => s.name === teacherName);
          const entries = timetable.filter((t) => t.teacher_name === teacherName);
          const cellMap = new Map<string, TimetableEntry[]>();
          for (const e of entries) {
            const key = `${e.day_of_week}__${Number(e.period_no)}`;
            const arr = cellMap.get(key) || [];
            arr.push(e);
            cellMap.set(key, arr);
          }

          return (
            <div
              key={teacherName}
              className="print-sheet bg-white mx-auto p-5 border border-slate-300 shadow-sm text-black max-w-[1050px]"
              style={{
                pageBreakAfter: tIdx < printTeachers.length - 1 ? 'always' : 'auto',
                breakAfter: tIdx < printTeachers.length - 1 ? 'page' : 'auto',
              }}
            >
              {/* Header */}
              <div className="flex items-start justify-between gap-3 border-b-2 border-black pb-2.5 mb-3">
                <img
                  src="/api/asset/mono.jpg"
                  alt=""
                  className="w-14 h-14 object-contain shrink-0"
                  onError={(e) => { (e.target as HTMLImageElement).style.display = 'none'; }}
                />
                <div className="flex-1 text-center leading-tight">
                  <div className="text-lg font-extrabold uppercase tracking-wide">{schoolName}</div>
                  {schoolAddress && <div className="text-[11px] font-semibold">{schoolAddress}</div>}
                  {schoolPhone && <div className="text-[10px]">Phone: {schoolPhone}</div>}
                  <div className="text-sm font-extrabold uppercase tracking-wider mt-1">
                    Teacher Weekly Timetable Schedule
                  </div>
                </div>
                <div className="w-20 text-right text-[10px] font-bold shrink-0">
                  Session<br />{sessionLabel}<br />Page {tIdx + 1} / {printTeachers.length}
                </div>
              </div>

              {/* Teacher Info Strip */}
              <div className="flex flex-wrap items-center justify-between gap-2 bg-slate-100 border border-black px-3 py-1.5 text-xs mb-3">
                <div><strong>Teacher Name:</strong> <span className="font-bold uppercase">{teacherName}</span></div>
                <div><strong>Designation:</strong> {teacherMeta?.designation || 'Teacher'}</div>
                {teacherMeta?.mobile && <div><strong>Mobile:</strong> <span className="font-mono">{teacherMeta.mobile}</span></div>}
                <div><strong>Total Periods / Week:</strong> <span className="font-mono font-bold">{entries.length}</span></div>
              </div>

              {/* Weekly Grid */}
              <table className="w-full border-collapse border border-black text-[10.5px] mb-5">
                <thead>
                  <tr className="bg-slate-800 text-white font-bold">
                    <th className="border border-black px-2 py-1.5 text-left w-24">Day</th>
                    {periodNums.map((pNo) => {
                      const sampleSlot =
                        entries.find((e) => Number(e.period_no) === pNo)?.time_slot ||
                        timetable.find((e) => Number(e.period_no) === pNo)?.time_slot ||
                        '';
                      return (
                        <th key={pNo} className="border border-black px-1.5 py-1.5 text-center leading-tight">
                          <div>Period {pNo}</div>
                          {sampleSlot && <div className="text-[9px] font-normal opacity-90">{sampleSlot}</div>}
                        </th>
                      );
                    })}
                  </tr>
                </thead>
                <tbody>
                  {DAYS.map((day) => (
                    <tr key={day}>
                      <td className="border border-black px-2 py-2 font-bold bg-slate-100">{day}</td>
                      {periodNums.map((pNo) => {
                        const list = cellMap.get(`${day}__${pNo}`) || [];
                        return (
                          <td key={pNo} className="border border-black px-1.5 py-1.5 text-center align-middle">
                            {list.length > 0 ? (
                              <div className="space-y-1">
                                {list.map((e) => (
                                  <div key={e.id} className="leading-tight">
                                    <div className="font-extrabold text-slate-900">{e.subject}</div>
                                    <div className="text-[9.5px] font-semibold text-blue-800">{e.class_name}</div>
                                  </div>
                                ))}
                              </div>
                            ) : (
                              <span className="text-slate-300 text-[9px]">Free</span>
                            )}
                          </td>
                        );
                      })}
                    </tr>
                  ))}
                </tbody>
              </table>

              {/* Signatures */}
              <div className="flex items-end justify-between pt-4 px-4">
                <OfficialSignature role="accountant" label="Teacher's Signature" />
                <OfficialSignature role="principal" label="Principal / Academic Head" showStamp />
              </div>
            </div>
          );
        })}
      </div>
    );
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold text-slate-900">Class &amp; Teacher Timetable</h1>
          <p className="text-xs text-slate-500">Manage weekly period schedule and print individual teacher PDFs</p>
        </div>
        <div className="flex flex-wrap items-center gap-2 text-xs">
          <select
            value={filterTeacher}
            onChange={(e) => setFilterTeacher(e.target.value)}
            className="px-2.5 py-2 bg-white border border-slate-300 rounded-xl font-semibold"
          >
            <option value="All">All Teachers ({teacherNames.length})</option>
            {teacherNames.map((name) => (
              <option key={name} value={name}>{name}</option>
            ))}
          </select>
          <button
            type="button"
            disabled={teacherNames.length === 0}
            onClick={() => {
              setPaperSize('A4 landscape');
              setPrintTeachers(filterTeacher === 'All' ? teacherNames : [filterTeacher]);
            }}
            className="px-3.5 py-2 bg-blue-600 hover:bg-blue-700 disabled:opacity-40 text-white rounded-xl font-bold flex items-center gap-1.5 shadow-sm"
          >
            <Printer className="w-4 h-4" />
            {filterTeacher === 'All'
              ? `Print All Teachers PDF (${teacherNames.length})`
              : `Print ${filterTeacher} PDF`}
          </button>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        <form onSubmit={handleAddTT} className="bg-white rounded-2xl border border-slate-200 shadow-sm p-5 space-y-3 h-fit">
          <h2 className="font-bold text-slate-800 text-sm flex items-center gap-2"><Clock className="w-4 h-4 text-blue-600" /> Assign Period</h2>
          <select value={tTeacher} onChange={(e) => setTTeacher(e.target.value)} className="w-full px-3 py-2 text-sm border border-slate-200 rounded-xl bg-white">
            {staff.map((s) => <option key={s.id} value={s.name}>{s.name}</option>)}
          </select>
          <input type="text" placeholder="Class (e.g. Prep, One)" value={tClass} onChange={(e) => setTClass(e.target.value)} className="w-full px-3 py-2 text-sm border border-slate-200 rounded-xl" />
          <div className="grid grid-cols-2 gap-3">
            <select value={tDay} onChange={(e) => setTDay(e.target.value)} className="px-3 py-2 text-sm border border-slate-200 rounded-xl bg-white">
              {DAYS.map((d) => <option key={d} value={d}>{d}</option>)}
            </select>
            <input type="number" min={1} max={10} value={tPeriod} onChange={(e) => setTPeriod(e.target.value)} placeholder="Period #" className="px-3 py-2 text-sm border border-slate-200 rounded-xl" />
          </div>
          <input type="text" placeholder="Subject" value={tSubject} onChange={(e) => setTSubject(e.target.value)} className="w-full px-3 py-2 text-sm border border-slate-200 rounded-xl" />
          <input type="text" placeholder="Time Slot (08:00 - 08:40)" value={tSlot} onChange={(e) => setTSlot(e.target.value)} className="w-full px-3 py-2 text-sm border border-slate-200 rounded-xl" />
          <button type="submit" className="w-full py-2.5 bg-blue-600 hover:bg-blue-700 text-white rounded-xl text-sm font-semibold">Add to Timetable</button>
        </form>

        <div className="lg:col-span-2 bg-white rounded-2xl border border-slate-200 shadow-sm overflow-auto max-h-[580px]">
          <table className="w-full text-sm text-left">
            <thead className="text-xs text-slate-500 uppercase bg-slate-50 border-b border-slate-200 sticky top-0">
              <tr>
                <th className="py-3 px-4">Day</th>
                <th className="py-3 px-4">Period</th>
                <th className="py-3 px-4">Class</th>
                <th className="py-3 px-4">Subject</th>
                <th className="py-3 px-4">Teacher</th>
                <th className="py-3 px-4 text-right">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {filteredTimetable.map((t) => (
                <tr key={t.id} className="hover:bg-slate-50">
                  <td className="py-2.5 px-4 font-medium">{t.day_of_week}</td>
                  <td className="py-2.5 px-4">P-{t.period_no} <span className="text-xs text-slate-400">{t.time_slot}</span></td>
                  <td className="py-2.5 px-4">{t.class_name}</td>
                  <td className="py-2.5 px-4 font-semibold text-blue-700">{t.subject}</td>
                  <td className="py-2.5 px-4">{t.teacher_name}</td>
                  <td className="py-2.5 px-4 text-right whitespace-nowrap space-x-1">
                    <button
                      type="button"
                      onClick={() => { setPaperSize('A4 landscape'); setPrintTeachers([t.teacher_name]); }}
                      className="px-2 py-1 text-xs bg-blue-50 hover:bg-blue-100 text-blue-700 rounded-lg font-semibold inline-flex items-center gap-1"
                      title={`Print ${t.teacher_name}'s weekly timetable PDF`}
                    >
                      <Printer className="w-3 h-3" /> PDF
                    </button>
                    <button onClick={async () => { await window.api.deleteTimetable(t.id); loadData(); }} className="p-1 text-slate-400 hover:text-red-600"><Trash2 className="w-4 h-4 inline" /></button>
                  </td>
                </tr>
              ))}
              {filteredTimetable.length === 0 && (
                <tr><td colSpan={6} className="py-12 text-center text-slate-400">No timetable periods assigned yet.</td></tr>
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
};

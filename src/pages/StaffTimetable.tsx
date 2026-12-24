import React, { useEffect, useState } from 'react';
import { Plus, Trash2, Users, Clock } from 'lucide-react';
import { StaffMember, TimetableEntry } from '../types';

export const StaffTimetable: React.FC<{ mode: 'staff' | 'timetable' }> = ({ mode }) => {
  const [staff, setStaff] = useState<StaffMember[]>([]);
  const [timetable, setTimetable] = useState<TimetableEntry[]>([]);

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

  return (
    <div className="space-y-4">
      <div>
        <h1 className="text-xl font-bold text-slate-900">Class & Teacher Timetable</h1>
        <p className="text-xs text-slate-500">Manage weekly period schedule</p>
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
              {['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'].map((d) => <option key={d} value={d}>{d}</option>)}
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
              {timetable.map((t) => (
                <tr key={t.id} className="hover:bg-slate-50">
                  <td className="py-2.5 px-4 font-medium">{t.day_of_week}</td>
                  <td className="py-2.5 px-4">P-{t.period_no} <span className="text-xs text-slate-400">{t.time_slot}</span></td>
                  <td className="py-2.5 px-4">{t.class_name}</td>
                  <td className="py-2.5 px-4 font-semibold text-blue-700">{t.subject}</td>
                  <td className="py-2.5 px-4">{t.teacher_name}</td>
                  <td className="py-2.5 px-4 text-right">
                    <button onClick={async () => { await window.api.deleteTimetable(t.id); loadData(); }} className="p-1 text-slate-400 hover:text-red-600"><Trash2 className="w-4 h-4" /></button>
                  </td>
                </tr>
              ))}
              {timetable.length === 0 && (
                <tr><td colSpan={6} className="py-12 text-center text-slate-400">No timetable periods assigned yet.</td></tr>
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
};

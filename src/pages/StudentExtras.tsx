import React, { useEffect, useState } from 'react';
import { ArrowLeft, Calendar, Gift, Plus, Printer, Search, Trash2, User } from 'lucide-react';
import { Student } from '../types';
import { StudentPaymentHistoryPrintView } from '../components/StudentPaymentHistoryPrintView';
import { useSchoolBranding } from '../components/OfficialSignature';
import { printWithTitle } from '../utils/printTitle';

export const BirthdayList: React.FC<{ onBack: () => void }> = ({ onBack }) => {
  const branding = useSchoolBranding();
  const [students, setStudents] = useState<Student[]>([]);
  const [month, setMonth] = useState('12');
  const [wishes, setWishes] = useState('Wishing you a very Happy Birthday from Native School for Girls High School!');

  useEffect(() => {
    window.api.listStudents({ status: 'Active' }).then(setStudents);
  }, []);

  const filtered = students.filter((s) => {
    if (!s.dob) return false;
    const m = s.dob.split('-')[1];
    return month === 'All' || m === month;
  });

  const monthLabel = month === 'All'
    ? 'All Months'
    : new Date(2026, Math.max(0, Number(month) - 1), 1).toLocaleString('en-US', { month: 'long' });

  return (
    <div className="space-y-4 print:space-y-2">
      <style>{`@media print { @page { size: A4 portrait; margin: 8mm; } }`}</style>
      <div className="hidden print:block text-center border-b-2 border-black pb-2 mb-2 text-black">
        <div className="text-base font-extrabold uppercase">{branding?.school_name || 'School Management Pro'}</div>
        {branding?.address && <div className="text-[11px]">{branding.address}</div>}
        <div className="text-xs font-bold mt-1">Student Birthday List — {monthLabel} ({filtered.length} Students)</div>
      </div>

      <div className="bg-white rounded-2xl border p-4 flex flex-wrap items-center justify-between gap-3 no-print">
        <h1 className="text-lg font-bold text-slate-900 flex items-center gap-2"><Gift className="w-5 h-5 text-pink-600" /> Birthday List</h1>
        <div className="flex items-center gap-2 text-xs">
          <select value={month} onChange={(e) => setMonth(e.target.value)} className="px-3 py-1.5 border rounded-xl bg-white font-semibold">
            <option value="All">All Months</option>
            {['01', '02', '03', '04', '05', '06', '07', '08', '09', '10', '11', '12'].map((m, i) => (
              <option key={m} value={m}>{new Date(2026, i, 1).toLocaleString('en-US', { month: 'long' })}</option>
            ))}
          </select>
          <button onClick={() => printWithTitle(`Birthday List - ${monthLabel}`)} className="px-4 py-1.5 bg-blue-600 text-white rounded-xl font-semibold flex items-center gap-1"><Printer className="w-3.5 h-3.5" /> Print</button>
          <button onClick={onBack} className="px-3.5 py-1.5 border rounded-xl font-semibold flex items-center gap-1"><ArrowLeft className="w-3.5 h-3.5" /> Back</button>
        </div>
      </div>

      <div className="bg-white rounded-2xl border overflow-auto max-h-[420px] print:max-h-none print:overflow-visible print:border-0 print:rounded-none">
        <table className="w-full text-xs text-left print:border-collapse print:border print:border-black">
          <thead className="bg-slate-100 uppercase border-b sticky top-0 print:static">
            <tr>
              <th className="py-2.5 px-3 print:border print:border-black print:py-1">Student's Name</th><th className="py-2.5 px-3 print:border print:border-black print:py-1">Father's Name</th><th className="py-2.5 px-3 print:border print:border-black print:py-1">DOB</th><th className="py-2.5 px-3 print:border print:border-black print:py-1">Class</th><th className="py-2.5 px-3 print:border print:border-black print:py-1">Adm No.</th><th className="py-2.5 px-3 print:border print:border-black print:py-1">Mobile No.</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {filtered.map((s) => (
              <tr key={s.id}>
                <td className="py-2 px-3 font-semibold print:border print:border-black print:py-1">{s.name}</td>
                <td className="py-2 px-3 print:border print:border-black print:py-1">{s.father_name}</td>
                <td className="py-2 px-3 font-mono print:border print:border-black print:py-1">{s.dob}</td>
                <td className="py-2 px-3 print:border print:border-black print:py-1">{s.class_name} ({s.section})</td>
                <td className="py-2 px-3 font-mono print:border print:border-black print:py-1">{s.admission_no}</td>
                <td className="py-2 px-3 font-mono print:border print:border-black print:py-1">{s.mobile || s.home_tel || '-'}</td>
              </tr>
            ))}
            {filtered.length === 0 && <tr><td colSpan={6} className="py-10 text-center text-slate-400">No birthdays in this month.</td></tr>}
          </tbody>
        </table>
      </div>

      <div className="bg-white rounded-2xl border p-4 flex flex-wrap items-center gap-3 text-xs no-print">
        <span className="font-bold">Birthday Wishes:</span>
        <input value={wishes} onChange={(e) => setWishes(e.target.value)} className="flex-1 px-3 py-1.5 border rounded-xl" />
      </div>
    </div>
  );
};

export const AcademicCalendarView: React.FC<{ onBack: () => void }> = ({ onBack }) => {
  const [rows, setRows] = useState<any[]>([]);
  const [month, setMonth] = useState('January');
  const [year, setYear] = useState('2026');
  const [daysCount, setDaysCount] = useState('31');
  const [events, setEvents] = useState('');
  const [leaves, setLeaves] = useState('4');

  const load = () => window.api.listCalendar().then(setRows);
  useEffect(() => { load(); }, []);

  const handleAdd = async (e: React.FormEvent) => {
    e.preventDefault();
    await window.api.addCalendar({ month_name: month, year_val: year, days_count: Number(daysCount), events, total_leaves: Number(leaves) });
    setEvents('');
    load();
  };

  return (
    <div className="space-y-4">
      <div className="bg-white rounded-2xl border p-4 flex flex-wrap items-center justify-between gap-3 no-print">
        <h1 className="text-lg font-bold text-slate-900 flex items-center gap-2"><Calendar className="w-5 h-5 text-blue-600" /> Academic Calendar for Session</h1>
        <div className="flex gap-2">
          <button onClick={() => window.api.printPage()} className="px-4 py-1.5 bg-blue-600 text-white rounded-xl text-xs font-semibold flex items-center gap-1"><Printer className="w-3.5 h-3.5" /> Print</button>
          <button onClick={onBack} className="px-3.5 py-1.5 border rounded-xl text-xs font-semibold flex items-center gap-1"><ArrowLeft className="w-3.5 h-3.5" /> Back</button>
        </div>
      </div>

      <form onSubmit={handleAdd} className="bg-white rounded-2xl border p-4 grid grid-cols-2 sm:grid-cols-6 gap-2 text-xs no-print">
        <select value={month} onChange={(e) => setMonth(e.target.value)} className="px-2.5 py-1.5 border rounded-lg bg-white">
          {['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'].map((m) => <option key={m}>{m}</option>)}
        </select>
        <input value={year} onChange={(e) => setYear(e.target.value)} placeholder="Year" className="px-2.5 py-1.5 border rounded-lg" />
        <input type="number" value={daysCount} onChange={(e) => setDaysCount(e.target.value)} placeholder="Days" className="px-2.5 py-1.5 border rounded-lg" />
        <input type="number" value={leaves} onChange={(e) => setLeaves(e.target.value)} placeholder="Leaves" className="px-2.5 py-1.5 border rounded-lg" />
        <input value={events} onChange={(e) => setEvents(e.target.value)} placeholder="Events / Vacations / Celebration" className="px-2.5 py-1.5 border rounded-lg" />
        <button type="submit" className="px-3 py-1.5 bg-emerald-600 text-white rounded-lg font-bold flex items-center justify-center gap-1"><Plus className="w-3.5 h-3.5" /> Add</button>
      </form>

      <div className="bg-white rounded-2xl border overflow-auto">
        <table className="w-full text-xs text-left">
          <thead className="bg-slate-100 uppercase border-b">
            <tr>
              <th className="py-2.5 px-3">Session</th><th className="py-2.5 px-3">Month</th><th className="py-2.5 px-3">Days</th><th className="py-2.5 px-3">Events</th><th className="py-2.5 px-3">Total Leaves</th><th className="py-2.5 px-3">Working Days</th><th className="py-2.5 px-3 text-right no-print">Del</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {rows.map((r) => (
              <tr key={r.id}>
                <td className="py-2 px-3">{r.session}</td>
                <td className="py-2 px-3 font-semibold">{r.month_name} {r.year_val}</td>
                <td className="py-2 px-3">{r.days_count}</td>
                <td className="py-2 px-3">{r.events || '-'}</td>
                <td className="py-2 px-3">{r.total_leaves}</td>
                <td className="py-2 px-3 font-bold text-blue-700">{r.working_days}</td>
                <td className="py-2 px-3 text-right no-print"><button onClick={async () => { await window.api.deleteCalendar(r.id); load(); }} className="text-red-500"><Trash2 className="w-3.5 h-3.5" /></button></td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
};

export const MakeBooksList: React.FC<{ onBack: () => void }> = ({ onBack }) => {
  const [rows, setRows] = useState<any[]>([]);
  const [className, setClassName] = useState('Prep');
  const [subject, setSubject] = useState('');
  const [bookName, setBookName] = useState('');
  const [author, setAuthor] = useState('');
  const [copies, setCopies] = useState('1');

  const load = () => window.api.listClassBooks({ class_name: 'All' }).then(setRows);
  useEffect(() => { load(); }, []);

  const handleAdd = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!bookName) return;
    await window.api.addClassBook({ class_name: className, subject, book_name: bookName, author_name: author, copies: Number(copies) });
    setSubject(''); setBookName(''); setAuthor('');
    load();
  };

  return (
    <div className="space-y-4">
      <div className="bg-white rounded-2xl border p-4 flex justify-between items-center no-print">
        <h1 className="text-lg font-bold text-slate-900">Make Books List (Class-wise Syllabus Books)</h1>
        <div className="flex gap-2">
          <button onClick={() => window.api.printPage()} className="px-4 py-1.5 bg-blue-600 text-white rounded-xl text-xs font-semibold flex items-center gap-1"><Printer className="w-3.5 h-3.5" /> Print</button>
          <button onClick={onBack} className="px-3.5 py-1.5 border rounded-xl text-xs font-semibold flex items-center gap-1"><ArrowLeft className="w-3.5 h-3.5" /> Back</button>
        </div>
      </div>

      <form onSubmit={handleAdd} className="bg-white rounded-2xl border p-4 grid grid-cols-2 sm:grid-cols-6 gap-2 text-xs no-print">
        <input value={className} onChange={(e) => setClassName(e.target.value)} placeholder="Class *" required className="px-2.5 py-1.5 border rounded-lg" />
        <input value={subject} onChange={(e) => setSubject(e.target.value)} placeholder="Subject" className="px-2.5 py-1.5 border rounded-lg" />
        <input value={bookName} onChange={(e) => setBookName(e.target.value)} placeholder="Book Name *" required className="px-2.5 py-1.5 border rounded-lg sm:col-span-2" />
        <input value={author} onChange={(e) => setAuthor(e.target.value)} placeholder="Author's Name" className="px-2.5 py-1.5 border rounded-lg" />
        <button type="submit" className="px-3 py-1.5 bg-emerald-600 text-white rounded-lg font-bold flex items-center justify-center gap-1"><Plus className="w-3.5 h-3.5" /> Add</button>
      </form>

      <div className="bg-white rounded-2xl border overflow-auto">
        <table className="w-full text-xs text-left">
          <thead className="bg-slate-100 uppercase border-b">
            <tr><th className="py-2.5 px-3">Sr #</th><th className="py-2.5 px-3">Class</th><th className="py-2.5 px-3">Subject</th><th className="py-2.5 px-3">Book Name</th><th className="py-2.5 px-3">Author's Name</th><th className="py-2.5 px-3">Copies</th><th className="py-2.5 px-3 no-print">Del</th></tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {rows.map((r, i) => (
              <tr key={r.id}>
                <td className="py-2 px-3">{i + 1}</td><td className="py-2 px-3 font-semibold">{r.class_name}</td><td className="py-2 px-3">{r.subject}</td><td className="py-2 px-3 font-semibold">{r.book_name}</td><td className="py-2 px-3">{r.author_name}</td><td className="py-2 px-3">{r.copies}</td>
                <td className="py-2 px-3 no-print"><button onClick={async () => { await window.api.deleteClassBook(r.id); load(); }} className="text-red-500"><Trash2 className="w-3.5 h-3.5" /></button></td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
};

export const AnnualStatistics: React.FC<{ onBack: () => void }> = ({ onBack }) => {
  const [students, setStudents] = useState<Student[]>([]);
  const [staff, setStaff] = useState<any[]>([]);

  useEffect(() => {
    Promise.all([window.api.listStudents({ status: 'Active' }), window.api.listStaff()]).then(([st, sf]) => {
      setStudents(st);
      setStaff(sf);
    });
  }, []);

  const classMap: Record<string, { muslimM: number; muslimF: number; nonM: number; nonF: number; total: number }> = {};
  students.forEach((s) => {
    const cls = s.class_name || 'Unassigned';
    if (!classMap[cls]) classMap[cls] = { muslimM: 0, muslimF: 0, nonM: 0, nonF: 0, total: 0 };
    const isMuslim = (s.religion || 'Islam').toLowerCase().includes('islam');
    const isMale = (s.gender || '').toLowerCase() === 'male';
    if (isMuslim && isMale) classMap[cls].muslimM++;
    else if (isMuslim && !isMale) classMap[cls].muslimF++;
    else if (!isMuslim && isMale) classMap[cls].nonM++;
    else classMap[cls].nonF++;
    classMap[cls].total++;
  });

  return (
    <div className="space-y-4">
      <div className="bg-white rounded-2xl border p-4 flex justify-between items-center no-print">
        <h1 className="text-lg font-bold text-slate-900">Annual Statistics — Native School for Girls High School (Session 2026-2027)</h1>
        <div className="flex gap-2">
          <button onClick={() => window.api.printPage()} className="px-4 py-1.5 bg-blue-600 text-white rounded-xl text-xs font-semibold flex items-center gap-1"><Printer className="w-3.5 h-3.5" /> Print</button>
          <button onClick={onBack} className="px-3.5 py-1.5 border rounded-xl text-xs font-semibold flex items-center gap-1"><ArrowLeft className="w-3.5 h-3.5" /> Back</button>
        </div>
      </div>

      <div className="bg-white rounded-2xl border p-5 space-y-4 text-xs">
        <div className="font-bold text-sm">Staff Summary: Total Employees = {staff.length}</div>
        <table className="w-full border-collapse border border-slate-300">
          <thead className="bg-lime-100 text-slate-800 font-bold">
            <tr>
              <th className="border p-2 text-left">Pupils (Class)</th>
              <th className="border p-2">Muslim Male</th>
              <th className="border p-2">Muslim Female</th>
              <th className="border p-2">Non-Muslim Male</th>
              <th className="border p-2">Non-Muslim Female</th>
              <th className="border p-2">Total</th>
            </tr>
          </thead>
          <tbody>
            {Object.entries(classMap).sort(([a], [b]) => a.localeCompare(b)).map(([cls, c]) => (
              <tr key={cls} className="text-center">
                <td className="border p-1.5 text-left font-semibold">{cls}</td>
                <td className="border p-1.5">{c.muslimM}</td>
                <td className="border p-1.5">{c.muslimF}</td>
                <td className="border p-1.5">{c.nonM}</td>
                <td className="border p-1.5">{c.nonF}</td>
                <td className="border p-1.5 font-bold">{c.total}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
};

export const StudentProfileView: React.FC<{ onBack: () => void }> = ({ onBack }) => {
  const branding = useSchoolBranding();
  const [adm, setAdm] = useState('');
  const [student, setStudent] = useState<Student | null>(null);
  const [txs, setTxs] = useState<any[]>([]);
  const [showHistoryPdf, setShowHistoryPdf] = useState(false);

  if (showHistoryPdf && student) {
    return (
      <StudentPaymentHistoryPrintView
        admissionNo={student.admission_no}
        studentInfo={student}
        session={student.session || branding?.session || '2026-2027'}
        onBack={() => setShowHistoryPdf(false)}
      />
    );
  }

  const handleSearch = async (e: React.FormEvent) => {
    e.preventDefault();
    const list = await window.api.listStudents({ search: adm });
    if (list.length > 0) {
      const s = list.find((x) => String(x.admission_no) === adm.trim()) || list[0];
      setStudent(s);
      const t = await window.api.listTransactions({ search: String(s.admission_no) });
      setTxs(t.filter((x) => x.admission_no === s.admission_no));
    }
  };

  return (
    <div className="space-y-4">
      <div className="bg-white rounded-2xl border p-4 flex flex-wrap items-center justify-between gap-3 no-print">
        <h1 className="text-lg font-bold text-slate-900">Student's Profile (Basic Information & Fee Summary)</h1>
        <form onSubmit={handleSearch} className="flex gap-2 text-xs">
          <input value={adm} onChange={(e) => setAdm(e.target.value)} placeholder="Admission No. or Name..." className="px-3 py-1.5 border rounded-xl w-52" />
          <button type="submit" className="px-4 py-1.5 bg-blue-600 text-white rounded-xl font-semibold flex items-center gap-1"><Search className="w-3.5 h-3.5" /> Search</button>
          <button type="button" onClick={onBack} className="px-3.5 py-1.5 border rounded-xl font-semibold flex items-center gap-1"><ArrowLeft className="w-3.5 h-3.5" /> Back</button>
        </form>
      </div>

      {student ? (
        <div className="bg-white rounded-2xl border p-5 space-y-4 text-xs">
          <div className="flex justify-between items-start border-b pb-3">
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-4 flex-1">
              <div><span className="text-slate-500">Name:</span> <strong className="text-slate-900">{student.name}</strong></div>
              <div><span className="text-slate-500">Admission No.:</span> <strong className="font-mono">{student.admission_no}</strong></div>
              <div><span className="text-slate-500">DOB:</span> <strong>{student.dob || '-'}</strong></div>
              <div><span className="text-slate-500">Admitted Date:</span> <strong>{student.adm_date || '-'}</strong></div>
              <div><span className="text-slate-500">F. Name:</span> <strong>{student.father_name}</strong></div>
              <div><span className="text-slate-500">Admitted Class:</span> <strong>{student.adm_class || student.class_name}</strong></div>
              <div><span className="text-slate-500">Current Class:</span> <strong>{student.class_name} ({student.section})</strong></div>
              <div><span className="text-slate-500">Status:</span> <strong>{student.status}</strong></div>
            </div>
            <div className="w-16 h-20 border rounded-lg overflow-hidden bg-slate-50 ml-4 shrink-0">
              <img src={`/api/photo/${student.admission_no}`} alt="" className="w-full h-full object-cover" onError={(e) => { (e.target as HTMLImageElement).style.display = 'none'; }} />
            </div>
          </div>

          <div className="flex items-center justify-between">
            <div className="font-bold text-sm text-emerald-700">Fee Payment History ({txs.length} transactions)</div>
            <button
              type="button"
              onClick={() => setShowHistoryPdf(true)}
              className="no-print px-3 py-1.5 bg-emerald-600 hover:bg-emerald-700 text-white rounded-lg text-xs font-bold flex items-center gap-1.5"
            >
              <Printer className="w-3.5 h-3.5" /> Print / Save Payment History PDF
            </button>
          </div>
          <table className="w-full border text-left">
            <thead className="bg-slate-50 border-b"><tr><th className="p-2">Invoice</th><th className="p-2">Date</th><th className="p-2">Method</th><th className="p-2 text-right">Amount</th></tr></thead>
            <tbody>
              {txs.map((t) => (
                <tr key={t.id} className="border-b"><td className="p-2 font-mono">{t.invoice_id}</td><td className="p-2">{t.pay_date}</td><td className="p-2">{t.payment_method}</td><td className="p-2 text-right font-bold text-emerald-700">PKR {t.amount}</td></tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : (
        <div className="bg-white rounded-2xl border p-12 text-center text-slate-400 text-sm"><User className="w-10 h-10 mx-auto mb-2 opacity-40" />Search a student to view their complete profile & fee history.</div>
      )}
    </div>
  );
};

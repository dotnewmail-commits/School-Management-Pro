import React, { useEffect, useMemo, useState } from 'react';
import { ArrowLeft, Coins, Printer, Trash2 } from 'lucide-react';
import { Student } from '../types';
import { PageSetupBar, PrintPaperSize } from '../components/PageSetupBar';
import { OfficialSignature, useSchoolBranding } from '../components/OfficialSignature';
import { showToast } from '../utils/toast';
import { getDefaultCurrentMonth } from '../utils/currentMonth';

interface Props {
  onBack: () => void;
}

interface PocketMoneyEntry {
  houseDorm: string;
  givenTotal: number;
  w1: number;
  w2: number;
  w3: number;
  w4: number;
  w5: number;
  w6: number;
  remarks: string;
}

interface PocketMoneyStore {
  weekDates: [string, string, string, string, string, string];
  records: Record<string, PocketMoneyEntry>; // key: `${session}__${month}__${admission_no}`
}

const POCKET_STORE_KEY = 'pocket_money_db';

const MONTHS = [
  'March', 'April', 'May', 'June', 'July', 'August',
  'September', 'October', 'November', 'December', 'January', 'February',
];

const EMPTY_ENTRY: PocketMoneyEntry = {
  houseDorm: '',
  givenTotal: 0,
  w1: 0,
  w2: 0,
  w3: 0,
  w4: 0,
  w5: 0,
  w6: 0,
  remarks: '',
};

export const PocketMoneyDetail: React.FC<Props> = ({ onBack }) => {
  const branding = useSchoolBranding();
  const [students, setStudents] = useState<Student[]>([]);
  const [classFilter, setClassFilter] = useState('All');
  const [month, setMonth] = useState(() => getDefaultCurrentMonth());
  const [session, setSession] = useState('2026-2027');
  useEffect(() => {
    if (branding?.session) setSession(branding.session);
  }, [branding?.session]);

  const [store, setStore] = useState<PocketMoneyStore>({
    weekDates: ['', '', '', '', '', ''],
    records: {},
  });
  const [selectedAdm, setSelectedAdm] = useState<number | null>(null);
  const [printOpen, setPrintOpen] = useState(false);
  const [paperSize, setPaperSize] = useState<PrintPaperSize>('A4 landscape');

  useEffect(() => {
    Promise.all([
      window.api.listStudents({ status: 'Active' }),
      window.api.getModuleStore?.(POCKET_STORE_KEY).catch(() => null),
    ]).then(([stList, pmRaw]) => {
      const sorted = [...(stList || [])].sort((a, b) => Number(a.admission_no) - Number(b.admission_no));
      setStudents(sorted);
      if (sorted.length > 0) setSelectedAdm(sorted[0].admission_no);
      if (pmRaw && pmRaw.records) {
        setStore({
          weekDates: Array.isArray(pmRaw.weekDates) && pmRaw.weekDates.length === 6 ? pmRaw.weekDates : ['', '', '', '', '', ''],
          records: pmRaw.records || {},
        });
      }
    });
  }, []);

  const persistStore = async (next: PocketMoneyStore) => {
    setStore(next);
    await window.api.setModuleStore?.({ key: POCKET_STORE_KEY, data: next });
  };

  const uniqueClasses = useMemo(
    () => Array.from(new Set(students.map((s) => s.class_name).filter(Boolean))).sort(),
    [students]
  );

  const filteredStudents = useMemo(
    () => (classFilter === 'All' ? students : students.filter((s) => s.class_name === classFilter)),
    [students, classFilter]
  );

  const getKey = (adm: number) => `${session}__${month}__${adm}`;
  const getEntry = (adm: number): PocketMoneyEntry => store.records[getKey(adm)] || EMPTY_ENTRY;

  const updateEntry = (adm: number, patch: Partial<PocketMoneyEntry>) => {
    const k = getKey(adm);
    const cur = store.records[k] || EMPTY_ENTRY;
    const next: PocketMoneyStore = {
      ...store,
      records: {
        ...store.records,
        [k]: { ...cur, ...patch },
      },
    };
    persistStore(next);
  };

  const updateWeekDate = (idx: number, val: string) => {
    const nextDates = [...store.weekDates] as [string, string, string, string, string, string];
    nextDates[idx] = val;
    persistStore({ ...store, weekDates: nextDates });
  };

  const clearSelectedRow = () => {
    if (!selectedAdm) return;
    const k = getKey(selectedAdm);
    const nextRecs = { ...store.records };
    delete nextRecs[k];
    persistStore({ ...store, records: nextRecs });
    showToast(`Cleared pocket money row for Adm #${selectedAdm}`, 'info');
  };

  const calcTaken = (e: PocketMoneyEntry) =>
    (Number(e.w1) || 0) + (Number(e.w2) || 0) + (Number(e.w3) || 0) + (Number(e.w4) || 0) + (Number(e.w5) || 0) + (Number(e.w6) || 0);

  const totals = useMemo(() => {
    let given = 0, w1 = 0, w2 = 0, w3 = 0, w4 = 0, w5 = 0, w6 = 0, taken = 0, hand = 0;
    for (const s of filteredStudents) {
      const e = store.records[`${session}__${month}__${s.admission_no}`] || EMPTY_ENTRY;
      const t = calcTaken(e);
      const g = Number(e.givenTotal) || 0;
      given += g;
      w1 += Number(e.w1) || 0;
      w2 += Number(e.w2) || 0;
      w3 += Number(e.w3) || 0;
      w4 += Number(e.w4) || 0;
      w5 += Number(e.w5) || 0;
      w6 += Number(e.w6) || 0;
      taken += t;
      hand += g - t;
    }
    return { given, w1, w2, w3, w4, w5, w6, taken, hand };
  }, [filteredStudents, store.records, session, month]);

  const selectedStudent = filteredStudents.find((s) => s.admission_no === selectedAdm) || filteredStudents[0] || null;

  if (printOpen) {
    return (
      <div className="space-y-3 p-3 bg-slate-100 h-full overflow-y-auto print:h-auto print:overflow-visible print:p-0 print:bg-white">
        <PageSetupBar
          title={`Pocket Money Detail — ${month} ${session}`}
          documentTitle={`Pocket Money Detail - ${classFilter === 'All' ? 'All Classes' : classFilter} - ${month} ${session}`}
          defaultSize={paperSize}
          onSizeChange={setPaperSize}
          onClose={() => setPrintOpen(false)}
        />
        <div className="print-sheet bg-white mx-auto p-5 border border-slate-300 shadow-sm text-black text-[10px]" style={{ maxWidth: '1050px' }}>
          <div className="flex items-center justify-between border-b-2 border-black pb-2 mb-3 gap-3">
            <img src="/api/asset/mono.jpg" alt="" className="w-12 h-12 object-contain shrink-0" onError={(e) => { (e.target as HTMLImageElement).style.display = 'none'; }} />
            <div className="flex-1 text-center">
              <div className="text-base font-extrabold">{branding?.school_name || 'School Management Pro'}</div>
              <div className="text-[11px] font-semibold">{branding?.address}</div>
              <div className="text-xs font-extrabold uppercase underline mt-0.5">Pocket Money Detail — {month}, {session} ({classFilter === 'All' ? 'All Classes' : classFilter})</div>
            </div>
            <div className="text-right text-[9.5px] font-mono">
              <div><strong>Date:</strong> {new Date().toLocaleDateString()}</div>
            </div>
          </div>

          <table className="w-full border-collapse border border-black text-[9px]">
            <thead className="bg-slate-200 font-bold">
              <tr>
                <th className="border border-black p-1 text-center">Sr.</th>
                <th className="border border-black p-1 text-center">Adm #</th>
                <th className="border border-black p-1 text-left">Student's Name</th>
                <th className="border border-black p-1 text-left">Class</th>
                <th className="border border-black p-1 text-center">House/Dorm</th>
                <th className="border border-black p-1 text-right">Given Total</th>
                {[0, 1, 2, 3, 4, 5].map((i) => (
                  <th key={i} className="border border-black p-1 text-right">
                    W-{i + 1}{store.weekDates[i] ? <div className="text-[8px] font-normal">{store.weekDates[i]}</div> : null}
                  </th>
                ))}
                <th className="border border-black p-1 text-right">Total Taken</th>
                <th className="border border-black p-1 text-right">Amount in Hand</th>
                <th className="border border-black p-1 text-left">Remarks</th>
              </tr>
            </thead>
            <tbody>
              {filteredStudents.map((s, idx) => {
                const e = getEntry(s.admission_no);
                const taken = calcTaken(e);
                const hand = (Number(e.givenTotal) || 0) - taken;
                return (
                  <tr key={s.admission_no}>
                    <td className="border border-black p-1 text-center">{idx + 1}</td>
                    <td className="border border-black p-1 text-center font-mono">{s.admission_no}</td>
                    <td className="border border-black p-1 font-semibold">{s.name}</td>
                    <td className="border border-black p-1">{s.class_name} {s.section}</td>
                    <td className="border border-black p-1 text-center">{e.houseDorm}</td>
                    <td className="border border-black p-1 text-right font-mono">{e.givenTotal || ''}</td>
                    <td className="border border-black p-1 text-right font-mono">{e.w1 || ''}</td>
                    <td className="border border-black p-1 text-right font-mono">{e.w2 || ''}</td>
                    <td className="border border-black p-1 text-right font-mono">{e.w3 || ''}</td>
                    <td className="border border-black p-1 text-right font-mono">{e.w4 || ''}</td>
                    <td className="border border-black p-1 text-right font-mono">{e.w5 || ''}</td>
                    <td className="border border-black p-1 text-right font-mono">{e.w6 || ''}</td>
                    <td className="border border-black p-1 text-right font-mono font-bold">{taken || ''}</td>
                    <td className="border border-black p-1 text-right font-mono font-bold">{e.givenTotal || taken ? hand : ''}</td>
                    <td className="border border-black p-1">{e.remarks}</td>
                  </tr>
                );
              })}
              <tr className="bg-slate-200 font-extrabold">
                <td colSpan={5} className="border border-black p-1 text-center">Totals</td>
                <td className="border border-black p-1 text-right font-mono">{totals.given}</td>
                <td className="border border-black p-1 text-right font-mono">{totals.w1}</td>
                <td className="border border-black p-1 text-right font-mono">{totals.w2}</td>
                <td className="border border-black p-1 text-right font-mono">{totals.w3}</td>
                <td className="border border-black p-1 text-right font-mono">{totals.w4}</td>
                <td className="border border-black p-1 text-right font-mono">{totals.w5}</td>
                <td className="border border-black p-1 text-right font-mono">{totals.w6}</td>
                <td className="border border-black p-1 text-right font-mono">{totals.taken}</td>
                <td className="border border-black p-1 text-right font-mono">{totals.hand}</td>
                <td className="border border-black p-1" />
              </tr>
            </tbody>
          </table>

          <div className="flex justify-end mt-6">
            <OfficialSignature role="principal" label={branding?.principal_name || 'Principal'} showStamp compact />
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-3 h-full flex flex-col">
      {/* Header & Top Filters Card */}
      <div className="bg-white rounded-2xl border border-slate-200 shadow-sm p-4 flex flex-wrap items-center justify-between gap-3 shrink-0">
        <div className="flex items-center gap-3">
          <button type="button" onClick={onBack} className="px-3.5 py-2 border border-slate-300 rounded-xl text-xs font-semibold flex items-center gap-1.5 hover:bg-slate-50">
            <ArrowLeft className="w-4 h-4" /> Back
          </button>
          <div className="w-10 h-10 rounded-xl bg-amber-50 border border-amber-200 flex items-center justify-center text-amber-700">
            <Coins className="w-5 h-5" />
          </div>
          <div>
            <h1 className="text-base font-extrabold text-slate-900">Pocket Money Detail</h1>
            <p className="text-xs text-slate-500">Track student pocket money given, 6-week withdrawals &amp; remaining balance in hand.</p>
          </div>
        </div>

        <div className="flex flex-wrap items-end gap-2 text-xs">
          <div>
            <label className="block font-bold text-slate-600 mb-0.5">Search Class</label>
            <select value={classFilter} onChange={(e) => setClassFilter(e.target.value)} className="px-2.5 py-1.5 border border-slate-300 rounded-lg bg-white font-semibold">
              <option value="All">All Classes</option>
              {uniqueClasses.map((c) => <option key={c} value={c}>{c}</option>)}
            </select>
          </div>
          <div>
            <label className="block font-bold text-slate-600 mb-0.5">Search Month</label>
            <select value={month} onChange={(e) => setMonth(e.target.value)} className="px-2.5 py-1.5 border border-slate-300 rounded-lg bg-white font-semibold">
              {MONTHS.map((m) => <option key={m} value={m}>{m}</option>)}
            </select>
          </div>
          <div>
            <label className="block font-bold text-slate-600 mb-0.5">Session</label>
            <input value={session} onChange={(e) => setSession(e.target.value)} className="w-24 px-2.5 py-1.5 border border-slate-300 rounded-lg font-mono font-bold text-center" />
          </div>

          <div className="w-12 h-14 border border-slate-300 rounded-lg bg-slate-50 flex items-center justify-center overflow-hidden shrink-0">
            {selectedStudent ? (
              <img
                key={selectedStudent.admission_no}
                src={`/api/photo/${selectedStudent.admission_no}`}
                alt=""
                className="w-full h-full object-cover"
                onError={(e) => { (e.target as HTMLImageElement).style.display = 'none'; }}
              />
            ) : (
              <span className="text-[9px] text-slate-400">Photo</span>
            )}
          </div>
        </div>
      </div>

      {/* Weekly Dates Strip (W-1 to W-6) */}
      <div className="bg-white rounded-2xl border border-slate-200 shadow-sm px-4 py-2.5 flex flex-wrap items-center gap-3 text-xs shrink-0">
        <span className="font-extrabold text-slate-700">Weekly Dates:</span>
        {[0, 1, 2, 3, 4, 5].map((i) => (
          <div key={i} className="flex items-center gap-1.5 bg-slate-50 border border-slate-200 rounded-lg px-2 py-1">
            <span className="font-bold text-slate-600">W-{i + 1}:</span>
            <input
              type="date"
              value={store.weekDates[i]}
              onChange={(e) => updateWeekDate(i, e.target.value)}
              className="bg-transparent text-[11px] font-mono outline-none"
            />
          </div>
        ))}
      </div>

      {/* Spreadsheet Grid */}
      <div className="flex-1 min-h-0 bg-white rounded-2xl border border-slate-200 shadow-sm overflow-auto">
        <table className="w-full min-h-full text-xs border-collapse whitespace-nowrap">
          <thead className="bg-slate-100 sticky top-0 border-b border-slate-300 font-bold text-slate-900 z-10">
            <tr>
              <th className="border-r border-slate-300 px-2 py-2 text-center">Sr. No.</th>
              <th className="border-r border-slate-300 px-2 py-2 text-center">Admission No.</th>
              <th className="border-r border-slate-300 px-2 py-2 text-left">Student's Name</th>
              <th className="border-r border-slate-300 px-2 py-2 text-left">Class</th>
              <th className="border-r border-slate-300 px-2 py-2 text-center">House/Dorm No.</th>
              <th className="border-r border-slate-300 px-2 py-2 text-right">Given Total</th>
              <th className="border-r border-slate-300 px-2 py-2 text-right">W-1 (Rs.)</th>
              <th className="border-r border-slate-300 px-2 py-2 text-right">W-2 (Rs.)</th>
              <th className="border-r border-slate-300 px-2 py-2 text-right">W-3 (Rs.)</th>
              <th className="border-r border-slate-300 px-2 py-2 text-right">W-4 (Rs.)</th>
              <th className="border-r border-slate-300 px-2 py-2 text-right">W-5 (Rs.)</th>
              <th className="border-r border-slate-300 px-2 py-2 text-right">W-6 (Rs.)</th>
              <th className="border-r border-slate-300 px-2 py-2 text-right">Total Taken</th>
              <th className="border-r border-slate-300 px-2 py-2 text-right">Amount in Hand</th>
              <th className="border-r border-slate-300 px-2 py-2 text-center">Month</th>
              <th className="border-r border-slate-300 px-2 py-2 text-left">Remarks</th>
              <th className="px-2 py-2 text-center">Session</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-200">
            {filteredStudents.map((s, idx) => {
              const e = getEntry(s.admission_no);
              const taken = calcTaken(e);
              const hand = (Number(e.givenTotal) || 0) - taken;
              const isSel = selectedAdm === s.admission_no;
              const numCls = 'w-16 px-1.5 py-0.5 text-right font-mono bg-transparent focus:bg-white focus:outline-blue-500 rounded';
              return (
                <tr
                  key={s.admission_no}
                  onClick={() => setSelectedAdm(s.admission_no)}
                  className={isSel ? 'bg-blue-50' : 'hover:bg-slate-50'}
                >
                  <td className="border-r border-slate-200 px-2 py-1 text-center font-mono">{idx + 1}</td>
                  <td className="border-r border-slate-200 px-2 py-1 text-center font-mono font-bold">{s.admission_no}</td>
                  <td className="border-r border-slate-200 px-2 py-1 font-semibold">{s.name}</td>
                  <td className="border-r border-slate-200 px-2 py-1">{s.class_name} {s.section}</td>
                  <td className="border-r border-slate-200 px-1 py-0.5">
                    <input
                      value={e.houseDorm}
                      onChange={(ev) => updateEntry(s.admission_no, { houseDorm: ev.target.value })}
                      className="w-20 px-1.5 py-0.5 text-center bg-transparent focus:bg-white rounded"
                    />
                  </td>
                  <td className="border-r border-slate-200 px-1 py-0.5 text-right">
                    <input type="number" value={e.givenTotal || ''} onChange={(ev) => updateEntry(s.admission_no, { givenTotal: Number(ev.target.value) || 0 })} className={`${numCls} font-bold text-blue-800`} />
                  </td>
                  <td className="border-r border-slate-200 px-1 py-0.5 text-right">
                    <input type="number" value={e.w1 || ''} onChange={(ev) => updateEntry(s.admission_no, { w1: Number(ev.target.value) || 0 })} className={numCls} />
                  </td>
                  <td className="border-r border-slate-200 px-1 py-0.5 text-right">
                    <input type="number" value={e.w2 || ''} onChange={(ev) => updateEntry(s.admission_no, { w2: Number(ev.target.value) || 0 })} className={numCls} />
                  </td>
                  <td className="border-r border-slate-200 px-1 py-0.5 text-right">
                    <input type="number" value={e.w3 || ''} onChange={(ev) => updateEntry(s.admission_no, { w3: Number(ev.target.value) || 0 })} className={numCls} />
                  </td>
                  <td className="border-r border-slate-200 px-1 py-0.5 text-right">
                    <input type="number" value={e.w4 || ''} onChange={(ev) => updateEntry(s.admission_no, { w4: Number(ev.target.value) || 0 })} className={numCls} />
                  </td>
                  <td className="border-r border-slate-200 px-1 py-0.5 text-right">
                    <input type="number" value={e.w5 || ''} onChange={(ev) => updateEntry(s.admission_no, { w5: Number(ev.target.value) || 0 })} className={numCls} />
                  </td>
                  <td className="border-r border-slate-200 px-1 py-0.5 text-right">
                    <input type="number" value={e.w6 || ''} onChange={(ev) => updateEntry(s.admission_no, { w6: Number(ev.target.value) || 0 })} className={numCls} />
                  </td>
                  <td className="border-r border-slate-200 px-2 py-1 text-right font-mono font-bold text-red-700">{taken || 0}</td>
                  <td className={`border-r border-slate-200 px-2 py-1 text-right font-mono font-extrabold ${hand < 0 ? 'text-red-700' : 'text-emerald-700'}`}>{hand}</td>
                  <td className="border-r border-slate-200 px-2 py-1 text-center">{month}</td>
                  <td className="border-r border-slate-200 px-1 py-0.5">
                    <input
                      value={e.remarks}
                      onChange={(ev) => updateEntry(s.admission_no, { remarks: ev.target.value })}
                      className="w-28 px-1.5 py-0.5 bg-transparent focus:bg-white rounded"
                    />
                  </td>
                  <td className="px-2 py-1 text-center font-mono">{session}</td>
                </tr>
              );
            })}
          </tbody>
          <tfoot className="bg-slate-900 text-white font-extrabold sticky bottom-0">
            <tr>
              <td colSpan={5} className="px-3 py-2 text-center">Totals ({filteredStudents.length} Students)</td>
              <td className="px-2 py-2 text-right font-mono">{totals.given.toLocaleString()}</td>
              <td className="px-2 py-2 text-right font-mono">{totals.w1.toLocaleString()}</td>
              <td className="px-2 py-2 text-right font-mono">{totals.w2.toLocaleString()}</td>
              <td className="px-2 py-2 text-right font-mono">{totals.w3.toLocaleString()}</td>
              <td className="px-2 py-2 text-right font-mono">{totals.w4.toLocaleString()}</td>
              <td className="px-2 py-2 text-right font-mono">{totals.w5.toLocaleString()}</td>
              <td className="px-2 py-2 text-right font-mono">{totals.w6.toLocaleString()}</td>
              <td className="px-2 py-2 text-right font-mono">{totals.taken.toLocaleString()}</td>
              <td className="px-2 py-2 text-right font-mono">{totals.hand.toLocaleString()}</td>
              <td colSpan={3} />
            </tr>
          </tfoot>
        </table>
      </div>

      {/* Bottom Action Bar */}
      <div className="bg-white rounded-2xl border border-slate-200 shadow-sm px-4 py-2.5 flex flex-wrap items-center justify-between gap-2 shrink-0 text-xs">
        <div className="flex items-center gap-2">
          <button type="button" onClick={() => setPrintOpen(true)} className="px-4 py-1.5 bg-blue-600 hover:bg-blue-700 text-white rounded-xl font-bold flex items-center gap-1.5">
            <Printer className="w-3.5 h-3.5" /> Print / PDF
          </button>
          <button type="button" onClick={clearSelectedRow} className="px-4 py-1.5 bg-red-50 hover:bg-red-100 text-red-700 border border-red-200 rounded-xl font-bold flex items-center gap-1.5">
            <Trash2 className="w-3.5 h-3.5" /> Clear Selected Row
          </button>
        </div>
        <button type="button" onClick={onBack} className="px-4 py-1.5 border border-slate-300 hover:bg-slate-50 rounded-xl font-bold flex items-center gap-1.5">
          <ArrowLeft className="w-3.5 h-3.5" /> Back
        </button>
      </div>
    </div>
  );
};

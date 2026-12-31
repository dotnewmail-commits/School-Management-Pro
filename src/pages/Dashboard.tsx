import React, { useEffect, useState } from 'react';
import {
  Users,
  Wallet,
  GraduationCap,
  TrendingUp,
  AlertCircle,
  ArrowRight,
  CalendarCheck,
  FileText,
  UserCheck,
  UserPlus,
  RefreshCw,
  Printer,
} from 'lucide-react';
import { PageSetupBar } from '../components/PageSetupBar';

interface DashboardProps {
  onNavigate: (tab: string) => void;
}

export const Dashboard: React.FC<DashboardProps> = ({ onNavigate }) => {
  const [stats, setStats] = useState<any>(null);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string>('');
  const [refreshing, setRefreshing] = useState(false);
  const [lastUpdated, setLastUpdated] = useState<string>('');
  const [showDuesPdf, setShowDuesPdf] = useState(false);

  const loadStats = async (isManual = false, isCancelled?: () => boolean) => {
    if (isManual) setRefreshing(true);
    setLoadError('');
    try {
      const timeoutPromise = new Promise<never>((_, reject) =>
        setTimeout(() => reject(new Error('Dashboard data request timed out. Please retry.')), 10000)
      );
      const data = await Promise.race([window.api.dashboardStats(), timeoutPromise]);
      if (isCancelled?.()) return;
      if (!data) {
        throw new Error('Dashboard returned empty data.');
      }
      setStats(data);
      setLastUpdated(new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }));
    } catch (err: any) {
      if (isCancelled?.()) return;
      setLoadError(String(err?.message || err || 'Failed to load dashboard data from local SQLite database.'));
    } finally {
      if (!isCancelled?.()) {
        setLoading(false);
        setRefreshing(false);
      }
    }
  };

  useEffect(() => {
    let cancelled = false;
    loadStats(false, () => cancelled);
    return () => {
      cancelled = true;
    };
  }, []);

  if (loading && !stats && !loadError) {
    return (
      <div className="space-y-3.5 max-w-[1600px] mx-auto animate-pulse">
        <div className="h-24 rounded-2xl bg-slate-200/80" />
        <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-3">
          {[1, 2, 3, 4].map((n) => (
            <div key={n} className="h-24 rounded-2xl bg-slate-200/80" />
          ))}
        </div>
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
          <div className="h-80 rounded-2xl bg-slate-200/80" />
          <div className="h-80 rounded-2xl bg-slate-200/80 lg:col-span-2" />
        </div>
      </div>
    );
  }

  if (loadError && !stats) {
    return (
      <div className="max-w-xl mx-auto mt-8 bg-white rounded-2xl border border-red-200 shadow-sm p-6 space-y-3">
        <div className="flex items-center gap-2.5 text-red-700 font-bold text-base">
          <AlertCircle className="w-5 h-5 shrink-0" />
          <span>Could not load Dashboard</span>
        </div>
        <p className="text-xs text-slate-600 font-mono bg-slate-50 border border-slate-200 rounded-xl p-3">
          {loadError}
        </p>
        <div className="flex items-center gap-2 pt-1">
          <button
            type="button"
            onClick={() => { setLoading(true); loadStats(true); }}
            className="px-4 py-2 bg-slate-900 hover:bg-slate-800 text-white rounded-xl text-xs font-bold flex items-center gap-1.5"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${refreshing ? 'animate-spin' : ''}`} /> Retry Loading
          </button>
          <button
            type="button"
            onClick={() => onNavigate('settings')}
            className="px-4 py-2 bg-white hover:bg-slate-50 text-slate-700 border border-slate-300 rounded-xl text-xs font-bold"
          >
            Open Settings
          </button>
        </div>
      </div>
    );
  }

  if (!stats) return null;

  const currency = stats.settings?.currency || 'PKR';
  const maxClassCount = Math.max(...(stats.classDistribution?.map((c: any) => c.count) || [1]), 1);

  const attMap: Record<string, number> = { P: 0, A: 0, L: 0 };
  (stats.attToday || []).forEach((r: any) => {
    if (r.status in attMap) attMap[r.status] = r.c;
  });
  const attTotal = attMap.P + attMap.A + attMap.L;

  return (
    <div className="space-y-3.5 max-w-[1600px] mx-auto">
      <div className={showDuesPdf ? 'space-y-3.5 print:hidden' : 'space-y-3.5'}>
      {/* Top Banner */}
      <div className="bg-gradient-to-r from-slate-900 via-blue-950 to-slate-900 rounded-2xl px-5 py-3.5 text-white shadow-lg flex flex-wrap items-center justify-between gap-3">
        <div>
          <p className="text-blue-300 text-xs font-semibold uppercase tracking-wider">
            Academic Session {stats.settings?.session || '2026-2027'} &bull; {stats.settings?.address || ''}
          </p>
          <h1 className="text-xl font-bold mt-0.5">{stats.settings?.school_name || 'Native School for Girls High School'}</h1>
          <p className="text-slate-300 text-xs sm:text-sm mt-0.5">
            Total Students: <strong className="text-white">{stats.totalStudents}</strong> &bull; Boys: <strong className="text-blue-300">{stats.boysCount}</strong> &bull; Girls: <strong className="text-pink-300">{stats.girlsCount}</strong>
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {lastUpdated && (
            <span className="text-[11px] text-slate-300 mr-1 hidden sm:inline">
              Updated {lastUpdated}
            </span>
          )}
          <button
            type="button"
            onClick={() => loadStats(true)}
            disabled={refreshing}
            className="p-2 bg-white/10 hover:bg-white/20 rounded-xl text-xs font-medium transition disabled:opacity-60"
            title="Refresh Dashboard Stats"
          >
            <RefreshCw className={`w-4 h-4 ${refreshing ? 'animate-spin' : ''}`} />
          </button>
          <button
            onClick={() => onNavigate('add-student-biodata')}
            className="px-3.5 py-2 bg-indigo-600 hover:bg-indigo-500 rounded-xl text-xs sm:text-sm font-medium transition flex items-center gap-2"
          >
            <UserPlus className="w-4 h-4" /> New Admission
          </button>
          <button
            onClick={() => onNavigate('students-record')}
            className="px-3.5 py-2 bg-blue-600 hover:bg-blue-500 rounded-xl text-xs sm:text-sm font-medium transition flex items-center gap-2"
          >
            <Users className="w-4 h-4" /> Student's Record
          </button>
          <button
            onClick={() => window.api.openModuleWindow({ mode: 'feecollection', title: 'Fee Collection' })}
            className="px-3.5 py-2 bg-emerald-600 hover:bg-emerald-500 rounded-xl text-xs sm:text-sm font-medium transition flex items-center gap-2"
          >
            <Wallet className="w-4 h-4" /> Collect Fee
          </button>
        </div>
      </div>

      {/* KPI Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-3">
        <div className="bg-white rounded-2xl p-3.5 border border-slate-200 shadow-sm">
          <div className="flex items-center justify-between">
            <span className="text-slate-500 text-xs sm:text-sm font-medium">Total Students</span>
            <div className="p-2 bg-blue-50 text-blue-600 rounded-xl">
              <Users className="w-4 h-4" />
            </div>
          </div>
          <div className="text-2xl font-bold text-slate-900 mt-1.5">{stats.totalStudents.toLocaleString()}</div>
          <p className="text-xs text-slate-500 mt-0.5">
            Boys: <strong>{stats.boysCount}</strong> &bull; Girls: <strong>{stats.girlsCount}</strong> (All: {stats.totalAllStudents})
          </p>
        </div>

        <div className="bg-white rounded-2xl p-3.5 border border-slate-200 shadow-sm">
          <div className="flex items-center justify-between">
            <span className="text-slate-500 text-xs sm:text-sm font-medium">Total Fee Collected</span>
            <div className="p-2 bg-emerald-50 text-emerald-600 rounded-xl">
              <TrendingUp className="w-4 h-4" />
            </div>
          </div>
          <div className="text-xl sm:text-2xl font-bold text-slate-900 mt-1.5">
            {currency} {Number(stats.totalCollected).toLocaleString()}
          </div>
          <p className="text-xs text-emerald-600 mt-0.5">Session ledger total</p>
        </div>

        <button
          type="button"
          onClick={() => setShowDuesPdf(true)}
          title="Click to view & print Pending Fee Dues PDF"
          className="text-left bg-white rounded-2xl p-3.5 border border-slate-200 shadow-sm hover:border-amber-400 hover:shadow-md transition cursor-pointer group"
        >
          <div className="flex items-center justify-between">
            <span className="text-slate-500 text-xs sm:text-sm font-medium">Pending Fee Dues</span>
            <div className="p-2 bg-amber-50 text-amber-600 rounded-xl group-hover:bg-amber-100 transition">
              <AlertCircle className="w-4 h-4" />
            </div>
          </div>
          <div className="text-xl sm:text-2xl font-bold text-slate-900 mt-1.5">
            {currency} {Number(stats.pendingDues).toLocaleString()}
          </div>
          <p className="text-xs text-amber-600 mt-0.5 flex items-center justify-between">
            <span>Across unpaid/partial challans</span>
            <span className="inline-flex items-center gap-1 font-semibold text-amber-700">
              <Printer className="w-3 h-3" /> PDF
            </span>
          </p>
        </button>

        <div className="bg-white rounded-2xl p-3.5 border border-slate-200 shadow-sm">
          <div className="flex items-center justify-between">
            <span className="text-slate-500 text-xs sm:text-sm font-medium">Active Staff & Classes</span>
            <div className="p-2 bg-purple-50 text-purple-600 rounded-xl">
              <GraduationCap className="w-4 h-4" />
            </div>
          </div>
          <div className="text-2xl font-bold text-slate-900 mt-1.5">{stats.totalStaff}</div>
          <p className="text-xs text-slate-500 mt-0.5">{stats.totalClasses} classes configured</p>
        </div>
      </div>

      {/* Main Content Grid */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-4 items-start">
        {/* Right-style Summary Widget from Original Software + Class Strength */}
        <div className="space-y-3.5">
          <div className="bg-gradient-to-br from-blue-600 to-blue-700 text-white rounded-2xl p-4 shadow-md space-y-3">
            <div className="flex items-center justify-between border-b border-blue-500/50 pb-1.5">
              <h2 className="font-bold text-sm sm:text-base">Summary</h2>
              <span className="text-xs text-blue-100">{new Date().toISOString().slice(0, 10)}</span>
            </div>

            <div className="space-y-2 text-sm">
              <div className="flex justify-between items-center bg-white/10 rounded-xl px-3 py-1.5">
                <span className="text-blue-100 text-xs">Today fee received</span>
                <span className="font-bold font-mono">{Number(stats.todayFee).toFixed(2)}</span>
              </div>
              <div className="flex justify-between items-center bg-white/10 rounded-xl px-3 py-1.5">
                <span className="text-blue-100 text-xs">This month fee received</span>
                <span className="font-bold font-mono">{Number(stats.monthFee).toFixed(2)}</span>
              </div>
              <button
                onClick={() => window.api.openModuleWindow({ mode: 'feecollection', title: 'Fee Collection' })}
                className="w-full py-1.5 bg-white text-blue-700 hover:bg-blue-50 rounded-lg text-xs font-semibold transition"
              >
                See details
              </button>
            </div>

            <div className="pt-2 border-t border-blue-500/50 space-y-1.5">
              <div className="text-xs font-semibold text-blue-100 uppercase tracking-wide">Today Attendance</div>
              <div className="grid grid-cols-4 gap-1.5 text-center">
                <div className="bg-white/10 rounded-lg p-1.5">
                  <div className="text-[11px] text-blue-100">Present</div>
                  <div className="font-bold text-sm">{attMap.P}</div>
                </div>
                <div className="bg-white/10 rounded-lg p-1.5">
                  <div className="text-[11px] text-blue-100">Absent</div>
                  <div className="font-bold text-sm">{attMap.A}</div>
                </div>
                <div className="bg-white/10 rounded-lg p-1.5">
                  <div className="text-[11px] text-blue-100">Leave</div>
                  <div className="font-bold text-sm">{attMap.L}</div>
                </div>
                <div className="bg-white/10 rounded-lg p-1.5">
                  <div className="text-[11px] text-blue-100">Total</div>
                  <div className="font-bold text-sm">{attTotal}</div>
                </div>
              </div>
              <button
                onClick={() => onNavigate('attendance')}
                className="w-full py-1.5 bg-white text-blue-700 hover:bg-blue-50 rounded-lg text-xs font-semibold transition"
              >
                See details
              </button>
            </div>
          </div>

          <div className="bg-white rounded-2xl p-4 border border-slate-200 shadow-sm">
            <div className="flex items-center justify-between mb-2.5">
              <h2 className="font-semibold text-slate-800 text-sm">Class Strength</h2>
              <button onClick={() => onNavigate('strength-statement')} className="text-xs text-blue-600 hover:underline flex items-center gap-1">
                View all <ArrowRight className="w-3 h-3" />
              </button>
            </div>
            <div className="space-y-2 max-h-[190px] overflow-y-auto pr-1">
              {stats.classDistribution?.slice(0, 6).map((c: any) => (
                <div key={c.class_name}>
                  <div className="flex justify-between text-xs font-medium text-slate-600 mb-0.5">
                    <span>{c.class_name || 'Unassigned'}</span>
                    <span className="text-slate-900 font-semibold">{c.count}</span>
                  </div>
                  <div className="w-full bg-slate-100 h-1.5 rounded-full overflow-hidden">
                    <div className="bg-blue-600 h-full rounded-full" style={{ width: `${Math.round((c.count / maxClassCount) * 100)}%` }} />
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>

        {/* Recent Fee Transactions */}
        <div className="bg-white rounded-2xl p-4 border border-slate-200 shadow-sm lg:col-span-2 flex flex-col justify-between">
          <div>
            <div className="flex items-center justify-between mb-3">
              <h2 className="font-semibold text-slate-800 text-sm sm:text-base">Recent Fee Transactions</h2>
              <button
                onClick={() => window.api.openModuleWindow({ mode: 'feeregister', title: 'Fee Register' })}
                className="text-xs text-blue-600 hover:underline flex items-center gap-1"
              >
                Open Fee Ledger <ArrowRight className="w-3 h-3" />
              </button>
            </div>
            <div className="overflow-x-auto max-h-[300px] overflow-y-auto">
              <table className="w-full text-xs sm:text-sm text-left">
                <thead className="text-xs text-slate-500 uppercase bg-slate-50 border-y border-slate-200 sticky top-0">
                  <tr>
                    <th className="py-2 px-2.5">Invoice</th>
                    <th className="py-2 px-2.5">Adm #</th>
                    <th className="py-2 px-2.5">Student</th>
                    <th className="py-2 px-2.5">Class</th>
                    <th className="py-2 px-2.5">Method</th>
                    <th className="py-2 px-2.5">Date</th>
                    <th className="py-2 px-2.5 text-right">Amount</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {(!stats.recentTransactions || stats.recentTransactions.length === 0) ? (
                    <tr>
                      <td colSpan={7} className="py-8 text-center text-xs text-slate-400">
                        No recent fee transactions recorded yet.
                      </td>
                    </tr>
                  ) : (
                    stats.recentTransactions.map((tx: any) => (
                      <tr key={tx.id} className="hover:bg-slate-50">
                        <td className="py-2 px-2.5 font-mono text-xs text-slate-600">{tx.invoice_id || `#${tx.id}`}</td>
                        <td className="py-2 px-2.5 text-slate-700">{tx.admission_no}</td>
                        <td className="py-2 px-2.5 font-medium text-slate-900">{tx.student_name}</td>
                        <td className="py-2 px-2.5 text-slate-600">{tx.class_name}</td>
                        <td className="py-2 px-2.5">
                          <span className="px-2 py-0.5 text-xs rounded-full bg-slate-100 text-slate-700">
                            {tx.payment_method}
                          </span>
                        </td>
                        <td className="py-2 px-2.5 text-slate-500 text-xs">{tx.pay_date}</td>
                        <td className="py-2 px-2.5 text-right font-semibold text-emerald-600">
                          {currency} {Number(tx.amount).toLocaleString()}
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-2.5 mt-4 pt-3.5 border-t border-slate-100">
            <button
              onClick={() => onNavigate('attendance')}
              className="flex items-center gap-2.5 p-3 rounded-xl bg-slate-50 hover:bg-blue-50 text-slate-700 hover:text-blue-700 transition text-left"
            >
              <CalendarCheck className="w-5 h-5 text-blue-600 shrink-0" />
              <div>
                <div className="text-xs font-semibold">Mark Attendance</div>
                <div className="text-[11px] text-slate-500">Daily class roll-call</div>
              </div>
            </button>
            <button
              onClick={() => onNavigate('exams')}
              className="flex items-center gap-2.5 p-3 rounded-xl bg-slate-50 hover:bg-blue-50 text-slate-700 hover:text-blue-700 transition text-left"
            >
              <FileText className="w-5 h-5 text-purple-600 shrink-0" />
              <div>
                <div className="text-xs font-semibold">Exam & Report Cards</div>
                <div className="text-[11px] text-slate-500">Marks & printable cards</div>
              </div>
            </button>
            <button
              onClick={() => onNavigate('certificates')}
              className="flex items-center gap-2.5 p-3 rounded-xl bg-slate-50 hover:bg-blue-50 text-slate-700 hover:text-blue-700 transition text-left"
            >
              <UserCheck className="w-5 h-5 text-emerald-600 shrink-0" />
              <div>
                <div className="text-xs font-semibold">Issue Certificate</div>
                <div className="text-[11px] text-slate-500">SLC & Bonafide</div>
              </div>
            </button>
            <button
              onClick={() => window.api.openModuleWindow({ mode: 'feedefaulters', title: 'FEE DEFAULTERS' })}
              className="flex items-center gap-2.5 p-3 rounded-xl bg-slate-50 hover:bg-amber-50 text-slate-700 hover:text-amber-700 transition text-left"
            >
              <AlertCircle className="w-5 h-5 text-amber-600 shrink-0" />
              <div>
                <div className="text-xs font-semibold">Fee Defaulters</div>
                <div className="text-[11px] text-slate-500">Pending dues & notices</div>
              </div>
            </button>
          </div>
        </div>
      </div>
      </div>

      {showDuesPdf && (
        <div className="fixed inset-0 z-50 bg-slate-900/60 flex items-center justify-center p-3 print:static print:bg-white print:p-0">
          <div className="bg-slate-100 w-full max-w-4xl max-h-[92vh] rounded-2xl shadow-2xl overflow-y-auto p-3 space-y-3 print:max-w-none print:max-h-none print:shadow-none print:rounded-none print:bg-white print:p-0">
            <PageSetupBar
              title={`Pending Fee Dues (${(stats.pendingDueRows || []).length} Challans)`}
              documentTitle={`Pending Fee Dues - ${stats.settings?.session || '2026-2027'}`}
              defaultSize="A4 portrait"
              onClose={() => setShowDuesPdf(false)}
            />
            <div className="print-sheet bg-white p-5 border border-slate-300 shadow-sm text-black text-xs print:border-none print:shadow-none">
              <div className="text-center border-b-2 border-slate-800 pb-2 mb-3">
                <h2 className="text-lg font-bold uppercase">{stats.settings?.school_name || 'School Management Pro'}</h2>
                <p className="text-[11px] text-slate-600">{stats.settings?.school_address || ''}</p>
                <p className="text-sm font-bold mt-1">Pending Fee Dues Report ({stats.settings?.session || '2026-2027'})</p>
              </div>
              {(stats.pendingDueRows || []).length === 0 ? (
                <div className="border border-slate-400 px-3 py-4 text-center text-slate-500">
                  No pending fee dues.
                </div>
              ) : (() => {
                const groups = new Map<string, any[]>();
                for (const r of stats.pendingDueRows || []) {
                  const key = `${r.class_name || 'Unassigned'}${r.section ? ` ${r.section}` : ''}`.trim();
                  if (!groups.has(key)) groups.set(key, []);
                  groups.get(key)!.push(r);
                }
                return (
                  <div className="space-y-3">
                    {Array.from(groups.entries()).map(([clsLabel, clsRows]) => {
                      const clsDue = clsRows.reduce((s, r) => s + Number(r.total_amount || 0), 0);
                      const clsPaid = clsRows.reduce((s, r) => s + Number(r.paid_amount || 0), 0);
                      const clsBal = clsRows.reduce((s, r) => s + Number(r.balance || 0), 0);
                      return (
                        <div key={clsLabel} className="break-inside-avoid">
                          <div className="bg-slate-800 text-white px-2.5 py-1 text-[11px] font-bold flex items-center justify-between">
                            <span>Class: {clsLabel}</span>
                            <span>{clsRows.length} Student(s)</span>
                          </div>
                          <table className="w-full border-collapse border border-slate-400 text-[11px]">
                            <thead>
                              <tr className="bg-slate-100">
                                <th className="border border-slate-400 px-2 py-1 text-left w-8">Sr.</th>
                                <th className="border border-slate-400 px-2 py-1 text-left w-14">Adm #</th>
                                <th className="border border-slate-400 px-2 py-1 text-left">Student Name</th>
                                <th className="border border-slate-400 px-2 py-1 text-left">Father Name</th>
                                <th className="border border-slate-400 px-2 py-1 text-left w-20">Month</th>
                                <th className="border border-slate-400 px-2 py-1 text-right w-20">Total Due</th>
                                <th className="border border-slate-400 px-2 py-1 text-right w-20">Paid</th>
                                <th className="border border-slate-400 px-2 py-1 text-right w-20">Balance</th>
                              </tr>
                            </thead>
                            <tbody>
                              {clsRows.map((r: any, idx: number) => (
                                <tr key={`${r.admission_no}-${r.month_name}-${idx}`}>
                                  <td className="border border-slate-400 px-2 py-1">{idx + 1}</td>
                                  <td className="border border-slate-400 px-2 py-1 font-mono">{r.admission_no}</td>
                                  <td className="border border-slate-400 px-2 py-1 font-semibold">{r.student_name}</td>
                                  <td className="border border-slate-400 px-2 py-1">{r.father_name}</td>
                                  <td className="border border-slate-400 px-2 py-1">{r.month_name}</td>
                                  <td className="border border-slate-400 px-2 py-1 text-right font-mono">{Number(r.total_amount || 0).toLocaleString()}</td>
                                  <td className="border border-slate-400 px-2 py-1 text-right font-mono">{Number(r.paid_amount || 0).toLocaleString()}</td>
                                  <td className="border border-slate-400 px-2 py-1 text-right font-mono font-bold">{Number(r.balance || 0).toLocaleString()}</td>
                                </tr>
                              ))}
                            </tbody>
                            <tfoot>
                              <tr className="bg-slate-100 font-bold">
                                <td colSpan={5} className="border border-slate-400 px-2 py-1 text-right">Class Total ({clsLabel}):</td>
                                <td className="border border-slate-400 px-2 py-1 text-right font-mono">{clsDue.toLocaleString()}</td>
                                <td className="border border-slate-400 px-2 py-1 text-right font-mono">{clsPaid.toLocaleString()}</td>
                                <td className="border border-slate-400 px-2 py-1 text-right font-mono">{clsBal.toLocaleString()}</td>
                              </tr>
                            </tfoot>
                          </table>
                        </div>
                      );
                    })}
                    <div className="border-2 border-slate-800 bg-slate-100 px-3 py-2 flex items-center justify-between font-bold text-xs">
                      <span>Grand Total Pending Fee Dues ({(stats.pendingDueRows || []).length} Challans)</span>
                      <span className="font-mono text-sm">{currency} {Number(stats.pendingDues || 0).toLocaleString()}</span>
                    </div>
                  </div>
                );
              })()}
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

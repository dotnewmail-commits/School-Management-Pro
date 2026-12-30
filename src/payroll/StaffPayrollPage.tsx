import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Users,
  CalendarDays,
  Settings,
  Plus,
  Search,
  Edit3,
  Trash2,
  FileDown,
  Printer,
  X,
  CheckCircle2,
  History,
  Download,
  Upload,
  ExternalLink,
  RefreshCw,
} from 'lucide-react';
import {
  MonthlyPayrollRow,
  SlipTemplate,
  StaffMember,
  StaffPayrollDB,
  calculatePayrollRow,
  createSeedPayrollDB,
  currentMonthKey,
  formatMonthLabel,
  getDaysInMonth,
} from './payrollTypes';
import {
  BulkSalarySlipsPDF,
  MonthlyPayrollSheetPDF,
  SLIP_TEMPLATES,
  StaffDirectoryPDF,
} from './PayrollPDFDocuments';

const PAYROLL_ACCENTS = ['#1E293B', '#1E3A8A', '#065F46', '#881337', '#2563EB', '#0F766E'];

const PAYROLL_STORAGE_KEY = 'staff_payroll_separate_db_v1';

const fmt = (n: number, cur = 'Rs.') =>
  `${cur} ${Math.round(n || 0).toLocaleString('en-PK')}`;

export const StaffPayrollPage: React.FC<{ isStandaloneWindow?: boolean; onBack?: () => void }> = ({
  isStandaloneWindow = false,
  onBack,
}) => {
  const [pdb, setPdb] = useState<StaffPayrollDB>(() => createSeedPayrollDB());
  const [loaded, setLoaded] = useState(false);
  const skipFirst = useRef(true);

  const [tab, setTab] = useState<'payroll' | 'staff' | 'history' | 'settings'>('payroll');
  const [month, setMonth] = useState<string>(currentMonthKey());
  const [staffFilter, setStaffFilter] = useState<'all' | 'active' | 'left'>('active');
  const [search, setSearch] = useState('');
  const [notice, setNotice] = useState('');

  // Employee modal
  const [empModal, setEmpModal] = useState(false);
  const [editingEmp, setEditingEmp] = useState<StaffMember | null>(null);
  const [empForm, setEmpForm] = useState<Partial<StaffMember>>({});

  // History selected employee
  const [historyEmpId, setHistoryEmpId] = useState<number>(1);
  const [historySearch, setHistorySearch] = useState<string>('');

  // Bulk row selection for salary slip printing
  const [selectedRowIds, setSelectedRowIds] = useState<string[]>([]);

  // PDF preview (supports single slip, bulk slips, monthly sheet, and staff directory)
  const [pdfPreview, setPdfPreview] = useState<
    | { type: 'sheet' }
    | { type: 'directory' }
    | { type: 'slips'; entries: Array<{ emp: StaffMember; row: MonthlyPayrollRow }> }
    | null
  >(null);

  const backupInputRef = useRef<HTMLInputElement | null>(null);
  const photoInputRef = useRef<HTMLInputElement | null>(null);
  const logoInputRef = useRef<HTMLInputElement | null>(null);
  const cur = pdb.settings.currency || 'Rs.';
  const activeTemplate: SlipTemplate = pdb.settings.slipTemplate || 'dual-2up';

  const flash = (msg: string) => {
    setNotice(msg);
    setTimeout(() => setNotice(''), 2800);
  };

  // Load from main school.db (auto-migrates any legacy localStorage data once)
  useEffect(() => {
    (async () => {
      try {
        if (window.api?.getModuleStore) {
          const dbData = await window.api.getModuleStore('staff_payroll_db');
          if (dbData && dbData.settings) {
            setPdb(dbData as StaffPayrollDB);
            setLoaded(true);
            return;
          }
        }
        const raw = localStorage.getItem(PAYROLL_STORAGE_KEY);
        if (raw) {
          const parsed = JSON.parse(raw) as StaffPayrollDB;
          if (parsed?.settings) {
            setPdb(parsed);
            if (window.api?.setModuleStore) {
              window.api.setModuleStore({ key: 'staff_payroll_db', data: parsed }).catch(() => {});
            }
          }
        }
      } catch {
        // fallback to seed
      } finally {
        setLoaded(true);
      }
    })();
  }, []);

  // Save directly into main school.db (+ mirror localStorage cache)
  useEffect(() => {
    if (!loaded) return;
    if (skipFirst.current) {
      skipFirst.current = false;
      return;
    }
    try {
      localStorage.setItem(PAYROLL_STORAGE_KEY, JSON.stringify(pdb));
    } catch {
      // ignore quota
    }
    if (window.api?.setModuleStore) {
      window.api.setModuleStore({ key: 'staff_payroll_db', data: pdb }).catch(() => {});
    }
  }, [pdb, loaded]);

  const empMap = useMemo(() => new Map(pdb.employees.map((e) => [e.id, e])), [pdb.employees]);

  const monthRows = useMemo(() => {
    const q = search.trim().toLowerCase();
    return pdb.monthlyRecords
      .filter((r) => r.month === month)
      .filter((r) => {
        if (!q) return true;
        const e = empMap.get(r.empId);
        return (
          String(r.empId).includes(q) ||
          (e?.name || '').toLowerCase().includes(q) ||
          (e?.designation || '').toLowerCase().includes(q)
        );
      })
      .sort((a, b) => a.empId - b.empId);
  }, [pdb.monthlyRecords, month, search, empMap]);

  const monthTotals = useMemo(() => {
    let totalNet = 0;
    let totalPaid = 0;
    let totalDeductions = 0;
    let totalDue = 0;
    for (const r of monthRows) {
      const c = calculatePayrollRow(empMap.get(r.empId), r, pdb.settings);
      totalNet += c.netPayable;
      if (r.status === 'paid') totalPaid += c.netPayable;
      totalDeductions += c.totalDeductions;
      totalDue += c.dueAmount;
    }
    return { totalNet, totalPaid, pending: totalNet - totalPaid, totalDeductions, totalDue };
  }, [monthRows, empMap, pdb.settings]);

  const generateMonthSheet = () => {
    const days = getDaysInMonth(month);
    const activeEmps = pdb.employees.filter((e) => !e.dateOfLeft?.trim());
    let added = 0;
    setPdb((prev) => {
      const existingIds = new Set(
        prev.monthlyRecords.filter((r) => r.month === month).map((r) => r.empId)
      );
      const newRows: MonthlyPayrollRow[] = [];
      for (const e of activeEmps) {
        if (!existingIds.has(e.id)) {
          added++;
          newRows.push({
            id: `${month}-${e.id}`,
            month,
            empId: e.id,
            totalDays: days,
            paidLeaves: 0,
            unpaidLeaves: 0,
            lateDays: 0,
            increment: 0,
            advance: 0,
            others: 0,
            dueAmount: 0,
            status: 'pending',
          });
        }
      }
      return { ...prev, monthlyRecords: [...prev.monthlyRecords, ...newRows] };
    });
    flash(added > 0 ? `Added ${added} active staff to ${formatMonthLabel(month)}` : 'All active staff are already in this month');
  };

  const updateRow = (rowId: string, patch: Partial<MonthlyPayrollRow>) => {
    setPdb((prev) => ({
      ...prev,
      monthlyRecords: prev.monthlyRecords.map((r) => (r.id === rowId ? { ...r, ...patch } : r)),
    }));
  };

  const deleteRow = (rowId: string) => {
    setPdb((prev) => ({
      ...prev,
      monthlyRecords: prev.monthlyRecords.filter((r) => r.id !== rowId),
    }));
  };

  // Staff CRUD
  const filteredStaff = useMemo(() => {
    const q = search.trim().toLowerCase();
    return pdb.employees
      .filter((e) => {
        if (staffFilter === 'active' && e.dateOfLeft?.trim()) return false;
        if (staffFilter === 'left' && !e.dateOfLeft?.trim()) return false;
        if (!q) return true;
        return (
          e.name.toLowerCase().includes(q) ||
          e.fatherName.toLowerCase().includes(q) ||
          String(e.id).includes(q) ||
          (e.mobile || '').toLowerCase().includes(q) ||
          (e.education || '').toLowerCase().includes(q) ||
          (e.designation || '').toLowerCase().includes(q)
        );
      })
      .sort((a, b) => a.id - b.id);
  }, [pdb.employees, staffFilter, search]);

  const openNewEmp = () => {
    const nextId = pdb.employees.length ? Math.max(...pdb.employees.map((e) => e.id)) + 1 : 1;
    setEditingEmp(null);
    setEmpForm({
      id: nextId,
      name: '',
      fatherName: '',
      phone: '',
      mobile: '',
      address: '',
      education: '',
      designation: '',
      salary: 0,
      dateOfAppointment: new Date().toISOString().slice(0, 10),
      dateOfLeft: '',
    });
    setEmpModal(true);
  };

  const openEditEmp = (emp: StaffMember) => {
    setEditingEmp(emp);
    setEmpForm({ ...emp });
    setEmpModal(true);
  };

  const saveEmp = (e: React.FormEvent) => {
    e.preventDefault();
    if (!empForm.name?.trim()) return;
    const id = Number(empForm.id);
    if (!Number.isFinite(id) || id < 0) return;
    const duplicateId = !editingEmp && pdb.employees.some((x) => x.id === id);
    if (duplicateId) {
      flash(`Employee ID #${id} already exists!`);
      return;
    }
    const member: StaffMember = {
      id,
      name: empForm.name.trim(),
      fatherName: (empForm.fatherName || '').trim(),
      phone: (empForm.phone || '').trim(),
      mobile: (empForm.mobile || '').trim(),
      address: (empForm.address || '').trim(),
      education: (empForm.education || '').trim(),
      designation: (empForm.designation || '').trim() || undefined,
      salary: Math.max(0, Number(empForm.salary) || 0),
      dateOfAppointment: (empForm.dateOfAppointment || '').trim(),
      dateOfLeft: (empForm.dateOfLeft || '').trim() || undefined,
      photoDataUrl: empForm.photoDataUrl || undefined,
    };
    setPdb((prev) => ({
      ...prev,
      employees: editingEmp
        ? prev.employees.map((x) => (x.id === editingEmp.id ? member : x))
        : [...prev.employees, member],
    }));
    setEmpModal(false);
    flash(editingEmp ? `Updated ${member.name}` : `Added ${member.name} (#${member.id})`);
  };

  const deleteEmp = (emp: StaffMember) => {
    if (!window.confirm(`Delete staff member "${emp.name}" (#${emp.id}) and all their monthly records?`)) return;
    setPdb((prev) => ({
      ...prev,
      employees: prev.employees.filter((x) => x.id !== emp.id),
      monthlyRecords: prev.monthlyRecords.filter((r) => r.empId !== emp.id),
    }));
    flash(`Removed ${emp.name}`);
  };

  const historyEmp = empMap.get(historyEmpId) || pdb.employees[0];
  const historyRows = useMemo(
    () =>
      historyEmp
        ? pdb.monthlyRecords
            .filter((r) => r.empId === historyEmp.id)
            .sort((a, b) => b.month.localeCompare(a.month))
        : [],
    [pdb.monthlyRecords, historyEmp]
  );

  const exportPayrollBackup = () => {
    const blob = new Blob([JSON.stringify(pdb, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `staff-payroll-backup-${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    URL.revokeObjectURL(url);
    flash('Payroll backup JSON downloaded');
  };

  const importPayrollBackup = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      try {
        const parsed = JSON.parse(String(reader.result)) as StaffPayrollDB;
        if (parsed?.settings && Array.isArray(parsed.employees)) {
          setPdb(parsed);
          flash('Payroll backup restored!');
        } else {
          flash('Invalid payroll backup file');
        }
      } catch {
        flash('Could not parse backup file');
      }
    };
    reader.readAsText(file);
  };

  const handleImageFile = (
    e: React.ChangeEvent<HTMLInputElement>,
    onLoaded: (dataUrl: string) => void
  ) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (file.size > 1.5 * 1024 * 1024) {
      flash('Please choose an image smaller than 1.5 MB');
      return;
    }
    const reader = new FileReader();
    reader.onload = () => onLoaded(String(reader.result));
    reader.readAsDataURL(file);
  };

  const toggleSelectRow = (id: string) => {
    setSelectedRowIds((prev) =>
      prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]
    );
  };

  const allVisibleSelected =
    monthRows.length > 0 && monthRows.every((r) => selectedRowIds.includes(r.id));

  const openBulkSelectedSlips = () => {
    const entries = monthRows
      .filter((r) => selectedRowIds.includes(r.id))
      .map((r) => ({ emp: empMap.get(r.empId)!, row: r }))
      .filter((x) => Boolean(x.emp));
    if (entries.length === 0) {
      flash('Select at least one staff row first');
      return;
    }
    setPdfPreview({ type: 'slips', entries });
  };

  const waitForPayrollPrintAssets = async () => {
    try {
      if ((document as any).fonts?.ready) await (document as any).fonts.ready;
    } catch {}
    const imgs = Array.from(document.querySelectorAll<HTMLImageElement>('.print-modal-shell img'));
    await Promise.all(
      imgs.map((img) => {
        if (img.complete) return Promise.resolve();
        return new Promise<void>((resolve) => {
          const done = () => resolve();
          img.addEventListener('load', done, { once: true });
          img.addEventListener('error', done, { once: true });
          setTimeout(done, 1500);
        });
      })
    );
    await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
  };

  const handlePrintPayroll = async () => {
    await waitForPayrollPrintAssets();
    if (window.api?.printPage) {
      await window.api.printPage();
    } else {
      window.print();
    }
  };

  const handleDownloadPDF = async () => {
    const filename =
      pdfPreview?.type === 'directory'
        ? `Staff-Directory-${staffFilter}-${new Date().toISOString().slice(0, 10)}.pdf`
        : pdfPreview?.type === 'slips'
        ? pdfPreview.entries.length === 1
          ? `Salary-Slip-${pdfPreview.entries[0].emp.name.replace(/\s+/g, '_')}-${pdfPreview.entries[0].row.month}.pdf`
          : `Salary-Slips-${month}-${pdfPreview.entries.length}-staff.pdf`
        : `Payroll-Sheet-${month}.pdf`;
    await waitForPayrollPrintAssets();
    if (window.api?.savePdf) {
      const res = await window.api.savePdf({ title: filename.replace(/\.pdf$/i, ''), paperSize: 'A4 portrait', noMargin: true });
      if (res && !res.canceled && res.filePath) flash(`PDF saved: ${res.filePath}`);
    } else {
      window.print();
    }
  };

  return (
    <div className={`space-y-5 ${isStandaloneWindow ? 'min-h-screen p-6 bg-[#F6F7F9] dark:bg-slate-950' : ''}`}>
      {/* Header */}
      <div className="no-print flex flex-wrap items-end justify-between gap-4">
        <div>
          <div className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[10.5px] font-bold uppercase tracking-wider bg-indigo-50 text-indigo-700 dark:bg-indigo-950/60 dark:text-indigo-300 border border-indigo-200/80 dark:border-indigo-800 mb-1.5">
            Institution's Account • Staff &amp; Payroll
          </div>
          <h1 className="text-[22px] font-bold tracking-tight text-slate-900 dark:text-white">
            {pdb.settings.organizationName}
            {pdb.settings.branchOrCampus && (
              <span className="text-slate-400 font-normal text-[16px] ml-2">
                — {pdb.settings.branchOrCampus}
              </span>
            )}
          </h1>
          <p className="text-[13px] text-slate-500 dark:text-slate-400">
            Staff Directory, Monthly Attendance, Leaves, Increments, Advances, Deductions &amp; Salary Slips.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {notice && (
            <span className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-[12px] font-semibold bg-emerald-50 text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-800">
              <CheckCircle2 className="w-3.5 h-3.5" /> {notice}
            </span>
          )}
          {onBack && (
            <button
              onClick={onBack}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg text-[12.5px] font-semibold bg-white border border-slate-200 text-slate-700 hover:bg-slate-50"
            >
              ← Back to Institution's Account
            </button>
          )}
          <button
            onClick={openNewEmp}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg text-[13px] font-semibold bg-indigo-600 text-white hover:bg-indigo-500 shadow-sm"
          >
            <Plus className="w-4 h-4" /> Add Staff
          </button>
        </div>
      </div>

      {/* Module Tabs */}
      <div className="no-print flex flex-wrap items-center gap-2 border-b border-slate-200 dark:border-slate-800 pb-2">
        {[
          { id: 'payroll' as const, label: 'Monthly Payroll', icon: <CalendarDays className="w-4 h-4" /> },
          { id: 'staff' as const, label: `Staff Directory (${pdb.employees.length})`, icon: <Users className="w-4 h-4" /> },
          { id: 'history' as const, label: 'Employee History', icon: <History className="w-4 h-4" /> },
          { id: 'settings' as const, label: 'Payroll Settings & Backup', icon: <Settings className="w-4 h-4" /> },
        ].map((t) => (
          <button
            key={t.id}
            onClick={() => setTab(t.id)}
            className={`inline-flex items-center gap-2 px-3.5 py-2 rounded-lg text-[13px] font-semibold transition ${
              tab === t.id
                ? 'bg-slate-900 text-white dark:bg-indigo-600 shadow-xs'
                : 'text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800'
            }`}
          >
            {t.icon} {t.label}
          </button>
        ))}
      </div>

      {/* TAB 1: MONTHLY PAYROLL */}
      {tab === 'payroll' && (
        <div className={`space-y-4 ${pdfPreview ? 'no-print' : ''}`}>
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 p-3.5">
            <div className="flex flex-wrap items-center gap-2.5">
              <input
                type="month"
                value={month}
                onChange={(e) => setMonth(e.target.value)}
                className="px-3 py-2 rounded-lg text-[13px] font-semibold bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700"
              />
              <button
                onClick={generateMonthSheet}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg text-[12.5px] font-semibold bg-emerald-600 text-white hover:bg-emerald-500"
              >
                <RefreshCw className="w-3.5 h-3.5" /> Generate Sheet
              </button>
              <div className="relative">
                <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder="Search ID or staff..."
                  className="pl-9 pr-3 py-2 rounded-lg text-[12.5px] bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 w-52"
                />
              </div>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              {selectedRowIds.length > 0 && (
                <button
                  onClick={openBulkSelectedSlips}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg text-[12.5px] font-semibold bg-indigo-600 text-white hover:bg-indigo-500 shadow-xs"
                >
                  <Printer className="w-4 h-4" /> Print Selected Slips ({selectedRowIds.length})
                </button>
              )}
              <button
                onClick={() => setPdfPreview({ type: 'sheet' })}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg text-[12.5px] font-semibold bg-slate-900 dark:bg-slate-800 border border-slate-700 text-white hover:bg-slate-800"
              >
                <FileDown className="w-4 h-4" /> Monthly Sheet PDF
              </button>
            </div>
          </div>

          {/* Bulk Selection Helper Bar */}
          {monthRows.length > 0 && (
            <div className="flex flex-wrap items-center justify-between gap-2 px-3.5 py-2 rounded-lg bg-slate-100/80 dark:bg-slate-900 border border-slate-200/70 dark:border-slate-800 text-[12px]">
              <div className="flex flex-wrap items-center gap-2">
                <span className="font-semibold text-slate-600 dark:text-slate-300">Quick Select:</span>
                <button
                  onClick={() => setSelectedRowIds(monthRows.map((r) => r.id))}
                  className="px-2 py-0.5 rounded bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 font-medium hover:bg-slate-50"
                >
                  All ({monthRows.length})
                </button>
                <button
                  onClick={() => setSelectedRowIds(monthRows.filter((r) => r.status === 'paid').map((r) => r.id))}
                  className="px-2 py-0.5 rounded bg-emerald-50 dark:bg-emerald-950/50 text-emerald-700 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-800 font-medium"
                >
                  Paid
                </button>
                <button
                  onClick={() => setSelectedRowIds(monthRows.filter((r) => r.status === 'pending').map((r) => r.id))}
                  className="px-2 py-0.5 rounded bg-amber-50 dark:bg-amber-950/50 text-amber-700 dark:text-amber-300 border border-amber-200 dark:border-amber-800 font-medium"
                >
                  Pending
                </button>
                {selectedRowIds.length > 0 && (
                  <button
                    onClick={() => setSelectedRowIds([])}
                    className="px-2 py-0.5 rounded text-rose-600 hover:underline font-medium"
                  >
                    Clear ({selectedRowIds.length})
                  </button>
                )}
              </div>
              <span className="text-slate-400">
                Template: <strong className="text-slate-600 dark:text-slate-300">{SLIP_TEMPLATES.find((t) => t.id === activeTemplate)?.name}</strong>
              </span>
            </div>
          )}

          {/* KPI Strip */}
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-3.5">
            {[
              { label: 'Total Net Payable', val: monthTotals.totalNet, cls: 'text-slate-900 dark:text-white' },
              { label: 'Already Paid', val: monthTotals.totalPaid, cls: 'text-emerald-600 dark:text-emerald-400' },
              { label: 'Pending Payable', val: monthTotals.pending, cls: 'text-amber-600 dark:text-amber-400' },
              { label: 'Total Deductions', val: monthTotals.totalDeductions, cls: 'text-rose-600 dark:text-rose-400' },
            ].map((k) => (
              <div
                key={k.label}
                className="rounded-xl bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 p-4"
              >
                <div className="text-[11.5px] font-medium text-slate-500">{k.label}</div>
                <div className={`text-[20px] font-mono-num font-bold mt-1 ${k.cls}`}>{fmt(k.val, cur)}</div>
              </div>
            ))}
          </div>

          {/* Editable Payroll Grid (matches MonthWiseInfo columns 1:1) */}
          <div className="rounded-xl bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-[12px] min-w-[1060px]">
                <thead className="bg-slate-50 dark:bg-slate-800/60 text-[10.5px] uppercase tracking-wider text-slate-500">
                  <tr>
                    <th className="py-2.5 px-2.5 text-center w-9">
                      <input
                        type="checkbox"
                        checked={allVisibleSelected}
                        onChange={(e) =>
                          setSelectedRowIds(e.target.checked ? monthRows.map((r) => r.id) : [])
                        }
                        className="w-3.5 h-3.5 rounded accent-indigo-600 cursor-pointer"
                        title="Select All"
                      />
                    </th>
                    <th className="py-2.5 px-2 text-left w-12">ID</th>
                    <th className="py-2.5 px-2.5 text-left min-w-[175px]">Staff Name</th>
                    <th className="py-2.5 px-2 text-right w-22">Base</th>
                    <th className="py-2.5 px-1.5 text-center w-14">Days</th>
                    <th className="py-2.5 px-1.5 text-center w-14">Paid L.</th>
                    <th className="py-2.5 px-1.5 text-center w-16">Unpaid L.</th>
                    <th className="py-2.5 px-1.5 text-center w-14">Late</th>
                    <th className="py-2.5 px-1.5 text-right w-20">Increment</th>
                    <th className="py-2.5 px-1.5 text-right w-20">Advance</th>
                    <th className="py-2.5 px-1.5 text-right w-20">Others</th>
                    <th className="py-2.5 px-1.5 text-right w-20">Due Amt</th>
                    <th className="py-2.5 px-2.5 text-right w-26">Net Payable</th>
                    <th className="py-2.5 px-2 text-center w-22">Status</th>
                    <th className="py-2.5 px-3 text-right w-28">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                  {monthRows.map((r) => {
                    const emp = empMap.get(r.empId);
                    const calc = calculatePayrollRow(emp, r, pdb.settings);
                    const numCell = (
                      field: keyof Pick<
                        MonthlyPayrollRow,
                        'totalDays' | 'paidLeaves' | 'unpaidLeaves' | 'lateDays' | 'increment' | 'advance' | 'others' | 'dueAmount'
                      >,
                      w = 'w-14',
                      align = 'text-center'
                    ) => (
                      <input
                        type="number"
                        value={r[field]}
                        onChange={(e) =>
                          updateRow(r.id, { [field]: Number(e.target.value) || 0 })
                        }
                        className={`${w} ${align} px-1 py-1 rounded border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 font-mono-num focus:outline-none focus:ring-2 focus:ring-indigo-500/30`}
                      />
                    );

                    return (
                      <tr
                        key={r.id}
                        className={
                          selectedRowIds.includes(r.id)
                            ? 'bg-indigo-50/50 dark:bg-indigo-950/25'
                            : 'hover:bg-slate-50/70 dark:hover:bg-slate-800/30'
                        }
                      >
                        <td className="py-2 px-2.5 text-center">
                          <input
                            type="checkbox"
                            checked={selectedRowIds.includes(r.id)}
                            onChange={() => toggleSelectRow(r.id)}
                            className="w-3.5 h-3.5 rounded accent-indigo-600 cursor-pointer"
                          />
                        </td>
                        <td className="py-2 px-2 font-mono-num font-bold text-slate-400">#{r.empId}</td>
                        <td className="py-2 px-2.5">
                          <div className="flex items-center gap-2">
                            {emp?.photoDataUrl ? (
                              <img
                                src={emp.photoDataUrl}
                                alt={emp.name}
                                className="w-7 h-7 rounded-full object-cover border border-slate-200 shrink-0"
                              />
                            ) : (
                              <div className="w-7 h-7 rounded-full bg-slate-200 dark:bg-slate-700 text-slate-600 dark:text-slate-200 text-[10px] font-bold flex items-center justify-center shrink-0">
                                {(emp?.name || '?').slice(0, 1).toUpperCase()}
                              </div>
                            )}
                            <div className="min-w-0">
                              <div className="font-semibold text-slate-900 dark:text-white truncate">{emp?.name || `ID #${r.empId}`}</div>
                              <div className="text-[10.5px] text-slate-400 truncate">{emp?.designation || emp?.education || 'Staff'}</div>
                            </div>
                          </div>
                        </td>
                        <td className="py-2 px-2 text-right font-mono-num text-slate-600 dark:text-slate-300">
                          {calc.baseSalary.toLocaleString()}
                        </td>
                        <td className="py-2 px-1 text-center">{numCell('totalDays', 'w-12')}</td>
                        <td className="py-2 px-1 text-center">{numCell('paidLeaves', 'w-12')}</td>
                        <td className="py-2 px-1 text-center">{numCell('unpaidLeaves', 'w-12')}</td>
                        <td className="py-2 px-1 text-center">{numCell('lateDays', 'w-12')}</td>
                        <td className="py-2 px-1 text-right">{numCell('increment', 'w-18', 'text-right')}</td>
                        <td className="py-2 px-1 text-right">{numCell('advance', 'w-18', 'text-right')}</td>
                        <td className="py-2 px-1 text-right">{numCell('others', 'w-18', 'text-right')}</td>
                        <td className="py-2 px-1 text-right">{numCell('dueAmount', 'w-18', 'text-right')}</td>
                        <td className="py-2 px-2.5 text-right font-mono-num font-extrabold text-slate-900 dark:text-white">
                          {fmt(calc.netPayable, cur)}
                        </td>
                        <td className="py-2 px-2 text-center">
                          <button
                            onClick={() =>
                              updateRow(r.id, {
                                status: r.status === 'paid' ? 'pending' : 'paid',
                                paidDate: r.status === 'paid' ? undefined : new Date().toISOString().slice(0, 10),
                              })
                            }
                            className={`px-2 py-0.5 rounded-full text-[10px] font-bold uppercase transition ${
                              r.status === 'paid'
                                ? 'bg-emerald-100 text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-300'
                                : 'bg-amber-100 text-amber-700 dark:bg-amber-950/60 dark:text-amber-300'
                            }`}
                          >
                            {r.status}
                          </button>
                        </td>
                        <td className="py-2 px-3 text-right whitespace-nowrap space-x-1">
                          {emp && (
                            <button
                              onClick={() => setPdfPreview({ type: 'slips', entries: [{ emp, row: r }] })}
                              className="px-2 py-1 rounded text-[11px] font-semibold bg-indigo-50 text-indigo-700 dark:bg-indigo-950/60 dark:text-indigo-300 hover:bg-indigo-100"
                            >
                              Slip PDF
                            </button>
                          )}
                          <button
                            onClick={() => deleteRow(r.id)}
                            className="p-1 text-slate-400 hover:text-rose-600"
                            title="Remove row"
                          >
                            <Trash2 className="w-3.5 h-3.5 inline" />
                          </button>
                        </td>
                      </tr>
                    );
                  })}
                  {monthRows.length === 0 && (
                    <tr>
                      <td colSpan={14} className="py-12 text-center text-slate-400 text-[13px]">
                        No payroll sheet for <strong>{formatMonthLabel(month)}</strong> yet. Click{' '}
                        <strong>Generate Sheet</strong> to add all active staff.
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          </div>
          <p className="text-[11.5px] text-slate-400">
            Formula: <span className="font-mono-num">Net = (Base + Increment) − (UnpaidLeaves × PerDay) − (⌊LateDays / {pdb.settings.lateDaysPerAbsent || 'off'}⌋ × PerDay) − Advance − Others + DueAmount</span>
          </p>
        </div>
      )}

      {/* TAB 2: STAFF DIRECTORY (Emp table) */}
      {tab === 'staff' && (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 p-3.5">
            <div className="relative flex-1 min-w-[220px] max-w-md">
              <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search ID, name, father name, phone, education..."
                className="w-full pl-9 pr-3 py-2 rounded-lg text-[13px] bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700"
              />
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <div className="flex items-center gap-1.5">
                {(['active', 'left', 'all'] as const).map((f) => (
                  <button
                    key={f}
                    onClick={() => setStaffFilter(f)}
                    className={`px-3 py-1.5 rounded-lg text-[12px] font-semibold capitalize ${
                      staffFilter === f
                        ? 'bg-slate-900 text-white dark:bg-indigo-600'
                        : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300'
                    }`}
                  >
                    {f}
                  </button>
                ))}
              </div>
              <button
                onClick={() => setPdfPreview({ type: 'directory' })}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg text-[12.5px] font-semibold bg-slate-900 dark:bg-slate-800 border border-slate-700 text-white hover:bg-slate-800"
              >
                <FileDown className="w-4 h-4" /> Directory List PDF
              </button>
            </div>
          </div>

          <div className="rounded-xl bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-[12.5px]">
                <thead className="bg-slate-50 dark:bg-slate-800/60 text-[10.5px] uppercase tracking-wider text-slate-500">
                  <tr>
                    <th className="py-3 px-3.5 text-left">ID</th>
                    <th className="py-3 px-3 text-left">Name &amp; Father Name</th>
                    <th className="py-3 px-3 text-left">Phone / Mobile</th>
                    <th className="py-3 px-3 text-left">Education</th>
                    <th className="py-3 px-3 text-right">Base Salary</th>
                    <th className="py-3 px-3 text-left">Appointed</th>
                    <th className="py-3 px-3 text-center">Status</th>
                    <th className="py-3 px-4 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                  {filteredStaff.map((emp) => (
                    <tr key={emp.id} className="hover:bg-slate-50/70 dark:hover:bg-slate-800/40">
                      <td className="py-3 px-3.5 font-mono-num font-bold text-slate-400">#{emp.id}</td>
                      <td className="py-3 px-3">
                        <div className="flex items-center gap-2.5">
                          {emp.photoDataUrl ? (
                            <img
                              src={emp.photoDataUrl}
                              alt={emp.name}
                              className="w-8 h-8 rounded-full object-cover border border-slate-200 shrink-0"
                            />
                          ) : (
                            <div className="w-8 h-8 rounded-full bg-indigo-50 dark:bg-indigo-950/60 text-indigo-700 dark:text-indigo-300 text-[11px] font-bold flex items-center justify-center shrink-0">
                              {emp.name.slice(0, 1).toUpperCase()}
                            </div>
                          )}
                          <div>
                            <div className="font-semibold text-slate-900 dark:text-white">{emp.name}</div>
                            <div className="text-[11px] text-slate-400">
                              S/D of {emp.fatherName || '—'} {emp.designation ? `• ${emp.designation}` : ''}
                            </div>
                          </div>
                        </div>
                      </td>
                      <td className="py-3 px-3 font-mono-num text-[11.5px]">
                        <div>{emp.mobile || '—'}</div>
                        {emp.phone && <div className="text-slate-400">{emp.phone}</div>}
                      </td>
                      <td className="py-3 px-3 text-slate-600 dark:text-slate-300">{emp.education || '—'}</td>
                      <td className="py-3 px-3 text-right font-mono-num font-bold">{fmt(emp.salary, cur)}</td>
                      <td className="py-3 px-3 text-slate-500 whitespace-nowrap">{emp.dateOfAppointment || '—'}</td>
                      <td className="py-3 px-3 text-center">
                        <span
                          className={`inline-flex px-2 py-0.5 rounded-full text-[10px] font-bold uppercase ${
                            emp.dateOfLeft
                              ? 'bg-slate-200 text-slate-600 dark:bg-slate-800 dark:text-slate-400'
                              : 'bg-emerald-50 text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-300'
                          }`}
                        >
                          {emp.dateOfLeft ? `Left (${emp.dateOfLeft})` : 'Active'}
                        </span>
                      </td>
                      <td className="py-3 px-4 text-right whitespace-nowrap space-x-1">
                        <button
                          onClick={() => {
                            setHistoryEmpId(emp.id);
                            setTab('history');
                          }}
                          className="p-1.5 rounded hover:bg-indigo-50 text-indigo-600 dark:text-indigo-400"
                          title="Salary History"
                        >
                          <History className="w-3.5 h-3.5" />
                        </button>
                        <button
                          onClick={() => openEditEmp(emp)}
                          className="p-1.5 rounded hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-600 dark:text-slate-300"
                          title="Edit Staff"
                        >
                          <Edit3 className="w-3.5 h-3.5" />
                        </button>
                        <button
                          onClick={() => deleteEmp(emp)}
                          className="p-1.5 rounded hover:bg-rose-50 text-slate-400 hover:text-rose-600"
                          title="Delete Staff"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* TAB 3: EMPLOYEE HISTORY */}
      {tab === 'history' && (() => {
        const hq = historySearch.trim().toLowerCase();
        const historyMatches = hq
          ? pdb.employees.filter((e) =>
              [e.id, e.name, e.fatherName, e.phone, e.designation, e.cnicOrId]
                .some((v) => String(v || '').toLowerCase().includes(hq))
            )
          : pdb.employees;
        const activeHistoryEmp =
          (hq ? historyMatches.find((e) => e.id === historyEmp?.id) || historyMatches[0] : historyEmp) || null;
        const activeHistoryRows = activeHistoryEmp
          ? pdb.monthlyRecords
              .filter((r) => r.empId === activeHistoryEmp.id)
              .sort((a, b) => b.month.localeCompare(a.month))
          : [];
        return (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center gap-3 rounded-xl bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 p-4">
            <div className="relative flex-1 min-w-[220px] max-w-sm">
              <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                value={historySearch}
                onChange={(e) => {
                  const val = e.target.value;
                  setHistorySearch(val);
                  const q = val.trim().toLowerCase();
                  if (q) {
                    const first = pdb.employees.find((emp) =>
                      [emp.id, emp.name, emp.fatherName, emp.phone, emp.designation, emp.cnicOrId]
                        .some((v) => String(v || '').toLowerCase().includes(q))
                    );
                    if (first) setHistoryEmpId(first.id);
                  }
                }}
                placeholder="Search staff by name, ID, phone, designation..."
                className="w-full pl-9 pr-8 py-2 rounded-lg text-[13px] bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700"
              />
              {historySearch && (
                <button
                  type="button"
                  onClick={() => setHistorySearch('')}
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600"
                  title="Clear search"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              )}
            </div>
            <span className="text-[12.5px] font-semibold text-slate-500">Select Employee:</span>
            <select
              value={activeHistoryEmp?.id || ''}
              onChange={(e) => setHistoryEmpId(Number(e.target.value))}
              className="px-3 py-2 rounded-lg text-[13px] font-semibold bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700"
            >
              {historyMatches.map((e) => (
                <option key={e.id} value={e.id}>
                  #{e.id} — {e.name} ({fmt(e.salary, cur)})
                </option>
              ))}
            </select>
          </div>

          {activeHistoryEmp && (
            <div className="rounded-xl bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 p-4 grid grid-cols-2 sm:grid-cols-4 gap-3 text-[12.5px]">
              <div>
                <div className="text-[10.5px] uppercase text-slate-400 font-semibold">Staff Name</div>
                <div className="font-bold text-slate-900 dark:text-white">#{activeHistoryEmp.id} — {activeHistoryEmp.name}</div>
              </div>
              <div>
                <div className="text-[10.5px] uppercase text-slate-400 font-semibold">Father Name / Designation</div>
                <div className="font-medium text-slate-700 dark:text-slate-200">{activeHistoryEmp.fatherName || '—'} • {activeHistoryEmp.designation || 'Staff'}</div>
              </div>
              <div>
                <div className="text-[10.5px] uppercase text-slate-400 font-semibold">Phone / CNIC</div>
                <div className="font-mono text-slate-700 dark:text-slate-200">{activeHistoryEmp.phone || '—'} {activeHistoryEmp.cnicOrId ? `• ${activeHistoryEmp.cnicOrId}` : ''}</div>
              </div>
              <div>
                <div className="text-[10.5px] uppercase text-slate-400 font-semibold">Base Salary / Status</div>
                <div className="font-bold text-emerald-700 dark:text-emerald-400">{fmt(activeHistoryEmp.salary, cur)} ({activeHistoryEmp.dateOfLeft ? 'Left' : 'Active'})</div>
              </div>
            </div>
          )}

          {activeHistoryEmp && (
            <div className="rounded-xl bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 overflow-hidden">
              <table className="w-full text-[12.5px]">
                <thead className="bg-slate-50 dark:bg-slate-800/60 text-[10.5px] uppercase text-slate-500">
                  <tr>
                    <th className="py-2.5 px-4 text-left">Month</th>
                    <th className="py-2.5 px-2 text-center">Days</th>
                    <th className="py-2.5 px-2 text-center">PL / UL / Late</th>
                    <th className="py-2.5 px-2 text-right">Increment</th>
                    <th className="py-2.5 px-2 text-right">Advance</th>
                    <th className="py-2.5 px-2 text-right">Others</th>
                    <th className="py-2.5 px-2 text-right">Due</th>
                    <th className="py-2.5 px-3 text-right">Net Payable</th>
                    <th className="py-2.5 px-4 text-right">Slip</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                  {activeHistoryRows.map((r) => {
                    const c = calculatePayrollRow(activeHistoryEmp, r, pdb.settings);
                    return (
                      <tr key={r.id}>
                        <td className="py-2.5 px-4 font-semibold">{formatMonthLabel(r.month)}</td>
                        <td className="py-2.5 px-2 text-center font-mono-num">{r.totalDays}</td>
                        <td className="py-2.5 px-2 text-center font-mono-num">
                          {r.paidLeaves} / {r.unpaidLeaves} / {r.lateDays}
                        </td>
                        <td className="py-2.5 px-2 text-right font-mono-num text-emerald-600">{r.increment}</td>
                        <td className="py-2.5 px-2 text-right font-mono-num text-rose-600">{r.advance}</td>
                        <td className="py-2.5 px-2 text-right font-mono-num text-rose-600">{r.others}</td>
                        <td className="py-2.5 px-2 text-right font-mono-num">{r.dueAmount}</td>
                        <td className="py-2.5 px-3 text-right font-mono-num font-bold">{fmt(c.netPayable, cur)}</td>
                        <td className="py-2.5 px-4 text-right">
                          <button
                            onClick={() => setPdfPreview({ type: 'slips', entries: [{ emp: activeHistoryEmp, row: r }] })}
                            className="px-2.5 py-1 rounded text-[11px] font-semibold bg-indigo-50 text-indigo-700 hover:bg-indigo-100"
                          >
                            Slip PDF
                          </button>
                        </td>
                      </tr>
                    );
                  })}
                  {activeHistoryRows.length === 0 && (
                    <tr>
                      <td colSpan={9} className="py-10 text-center text-slate-400">
                        No monthly records found for {activeHistoryEmp.name}.
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          )}
        </div>
        );
      })()}

      {/* TAB 4: PAYROLL SETTINGS & BACKUP */}
      {tab === 'settings' && (
        <div className="max-w-3xl space-y-5">
          <div className="rounded-xl bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 p-5 space-y-4">
            <h2 className="text-[15.5px] font-bold">Organization / Branch Details (Fully Customizable)</h2>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5 text-[13px]">
              <div>
                <label className="text-[11.5px] text-slate-500 block mb-1">Organization / School / Business Name</label>
                <input
                  value={pdb.settings.organizationName}
                  onChange={(e) =>
                    setPdb((p) => ({ ...p, settings: { ...p.settings, organizationName: e.target.value } }))
                  }
                  className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800"
                />
              </div>
              <div>
                <label className="text-[11.5px] text-slate-500 block mb-1">Branch / Campus (optional)</label>
                <input
                  value={pdb.settings.branchOrCampus}
                  onChange={(e) =>
                    setPdb((p) => ({ ...p, settings: { ...p.settings, branchOrCampus: e.target.value } }))
                  }
                  className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800"
                />
              </div>
              <div>
                <label className="text-[11.5px] text-slate-500 block mb-1">Phone</label>
                <input
                  value={pdb.settings.phone}
                  onChange={(e) =>
                    setPdb((p) => ({ ...p, settings: { ...p.settings, phone: e.target.value } }))
                  }
                  className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800"
                />
              </div>
              <div>
                <label className="text-[11.5px] text-slate-500 block mb-1">Late Days = 1 Unpaid Day (0 = off)</label>
                <input
                  type="number"
                  min={0}
                  value={pdb.settings.lateDaysPerAbsent}
                  onChange={(e) =>
                    setPdb((p) => ({
                      ...p,
                      settings: { ...p.settings, lateDaysPerAbsent: Math.max(0, Number(e.target.value) || 0) },
                    }))
                  }
                  className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 font-mono-num"
                />
              </div>
              <div className="md:col-span-2">
                <label className="text-[11.5px] text-slate-500 block mb-1">Address</label>
                <input
                  value={pdb.settings.address}
                  onChange={(e) =>
                    setPdb((p) => ({ ...p, settings: { ...p.settings, address: e.target.value } }))
                  }
                  className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800"
                />
              </div>
              <div className="md:col-span-2">
                <label className="text-[11.5px] text-slate-500 block mb-1">Authorized Signature Label on Slips</label>
                <input
                  value={pdb.settings.authorizedSignLabel}
                  onChange={(e) =>
                    setPdb((p) => ({ ...p, settings: { ...p.settings, authorizedSignLabel: e.target.value } }))
                  }
                  className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800"
                />
              </div>
              <div className="md:col-span-2 pt-2 border-t border-slate-100 dark:border-slate-800 flex flex-wrap items-center justify-between gap-4">
                <div className="flex items-center gap-3">
                  {pdb.settings.logoDataUrl ? (
                    <img
                      src={pdb.settings.logoDataUrl}
                      alt="Org Logo"
                      className="w-12 h-12 rounded-lg object-contain border border-slate-200 bg-white p-0.5"
                    />
                  ) : (
                    <div className="w-12 h-12 rounded-lg bg-slate-100 dark:bg-slate-800 flex items-center justify-center text-[10px] text-slate-400">
                      No Logo
                    </div>
                  )}
                  <div className="space-y-1">
                    <div className="text-[12px] font-semibold">Organization Logo (on PDFs)</div>
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => logoInputRef.current?.click()}
                        className="px-2.5 py-1 rounded-md text-[11.5px] font-semibold bg-slate-100 dark:bg-slate-800 hover:bg-slate-200"
                      >
                        Upload Logo
                      </button>
                      {pdb.settings.logoDataUrl && (
                        <button
                          type="button"
                          onClick={() =>
                            setPdb((p) => ({ ...p, settings: { ...p.settings, logoDataUrl: '' } }))
                          }
                          className="text-[11.5px] text-rose-600 hover:underline"
                        >
                          Remove
                        </button>
                      )}
                      <input
                        ref={logoInputRef}
                        type="file"
                        accept="image/*"
                        className="hidden"
                        onChange={(e) =>
                          handleImageFile(e, (url) =>
                            setPdb((p) => ({ ...p, settings: { ...p.settings, logoDataUrl: url } }))
                          )
                        }
                      />
                    </div>
                  </div>
                </div>

                <div>
                  <div className="text-[11.5px] text-slate-500 mb-1.5">PDF Accent Color</div>
                  <div className="flex items-center gap-1.5">
                    {PAYROLL_ACCENTS.map((hex) => (
                      <button
                        key={hex}
                        type="button"
                        onClick={() =>
                          setPdb((p) => ({ ...p, settings: { ...p.settings, accentColor: hex } }))
                        }
                        className={`w-6 h-6 rounded-full border-2 transition ${
                          (pdb.settings.accentColor || '#1E293B') === hex
                            ? 'border-slate-900 dark:border-white scale-110'
                            : 'border-transparent'
                        }`}
                        style={{ backgroundColor: hex }}
                      />
                    ))}
                  </div>
                </div>
              </div>

              <div className="md:col-span-2 pt-2 border-t border-slate-100 dark:border-slate-800">
                <label className="text-[11.5px] text-slate-500 block mb-2">Default Salary Slip Template (5 Styles)</label>
                <div className="grid grid-cols-2 sm:grid-cols-5 gap-2">
                  {SLIP_TEMPLATES.map((tpl) => (
                    <button
                      key={tpl.id}
                      type="button"
                      onClick={() =>
                        setPdb((p) => ({ ...p, settings: { ...p.settings, slipTemplate: tpl.id } }))
                      }
                      className={`p-2 rounded-lg border text-left transition ${
                        activeTemplate === tpl.id
                          ? 'border-indigo-600 bg-indigo-50/70 dark:bg-indigo-950/50 text-indigo-800 dark:text-indigo-200'
                          : 'border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800'
                      }`}
                    >
                      <div className="text-[11.5px] font-bold leading-tight">{tpl.name}</div>
                      <div className="text-[9.5px] text-slate-500 mt-0.5">{tpl.desc}</div>
                    </button>
                  ))}
                </div>
              </div>
            </div>
          </div>

          <div className="rounded-xl bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 p-5 space-y-3">
            <h2 className="text-[15.5px] font-bold">Separate Payroll Backup &amp; Reset</h2>
            <p className="text-[12px] text-slate-500">
              Stored separately from KitabPOS bookshop data (`staff-payroll-database.json`).
            </p>
            <div className="flex flex-wrap gap-2.5">
              <button
                onClick={exportPayrollBackup}
                className="inline-flex items-center gap-2 px-4 py-2 rounded-lg text-[13px] font-semibold bg-slate-900 dark:bg-indigo-600 text-white"
              >
                <Download className="w-4 h-4" /> Export Payroll Backup
              </button>
              <button
                onClick={() => backupInputRef.current?.click()}
                className="inline-flex items-center gap-2 px-4 py-2 rounded-lg text-[13px] font-medium border border-slate-200 dark:border-slate-700"
              >
                <Upload className="w-4 h-4" /> Restore Backup
              </button>
              <input ref={backupInputRef} type="file" accept=".json" className="hidden" onChange={importPayrollBackup} />
              <button
                onClick={() => {
                  if (window.confirm('Clear all sample staff & monthly rows to start fresh?')) {
                    setPdb((prev) => ({ ...prev, employees: [], monthlyRecords: [] }));
                    flash('Cleared all staff & payroll entries');
                  }
                }}
                className="ml-auto px-4 py-2 rounded-lg text-[13px] font-medium text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-950/30"
              >
                Clear All Staff Data
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Add / Edit Staff Modal */}
      {empModal && (
        <div
          className="no-print fixed inset-0 z-50 bg-slate-900/55 backdrop-blur-[2px] flex items-center justify-center p-4"
          onClick={() => setEmpModal(false)}
        >
          <form
            onSubmit={saveEmp}
            className="w-full max-w-xl rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 p-5 shadow-2xl space-y-4 max-h-[92vh] overflow-y-auto"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between">
              <h3 className="text-[16.5px] font-bold">
                {editingEmp ? `Edit Staff #${editingEmp.id}` : 'Add New Staff Member'}
              </h3>
              <button type="button" onClick={() => setEmpModal(false)} className="text-slate-400 hover:text-slate-700">
                <X className="w-4 h-4" />
              </button>
            </div>
            {/* Staff Photo Upload */}
            <div className="flex items-center gap-4 p-3 rounded-xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200/80 dark:border-slate-700">
              {empForm.photoDataUrl ? (
                <img
                  src={empForm.photoDataUrl}
                  alt="Staff preview"
                  className="w-16 h-16 rounded-xl object-cover border border-slate-200 bg-white shrink-0"
                />
              ) : (
                <div className="w-16 h-16 rounded-xl bg-slate-200 dark:bg-slate-700 flex items-center justify-center text-[11px] font-semibold text-slate-500 shrink-0">
                  No Photo
                </div>
              )}
              <div className="space-y-1.5">
                <div className="text-[12.5px] font-semibold text-slate-800 dark:text-slate-100">
                  Staff Picture (Shown on Directory &amp; Salary Slips)
                </div>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => photoInputRef.current?.click()}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-[12px] font-semibold bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-600 hover:bg-slate-100"
                  >
                    <Upload className="w-3.5 h-3.5" /> Upload Photo
                  </button>
                  {empForm.photoDataUrl && (
                    <button
                      type="button"
                      onClick={() => setEmpForm({ ...empForm, photoDataUrl: undefined })}
                      className="text-[12px] font-medium text-rose-600 hover:underline"
                    >
                      Remove
                    </button>
                  )}
                  <input
                    ref={photoInputRef}
                    type="file"
                    accept="image/*"
                    className="hidden"
                    onChange={(e) =>
                      handleImageFile(e, (url) => setEmpForm((f) => ({ ...f, photoDataUrl: url })))
                    }
                  />
                </div>
              </div>
            </div>

            <div className="grid grid-cols-2 gap-3 text-[13px]">
              <div>
                <label className="text-[11.5px] text-slate-500 block mb-1">Employee ID *</label>
                <input
                  type="number"
                  required
                  disabled={Boolean(editingEmp)}
                  value={empForm.id ?? ''}
                  onChange={(e) => setEmpForm({ ...empForm, id: Number(e.target.value) })}
                  className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 font-mono-num"
                />
              </div>
              <div>
                <label className="text-[11.5px] text-slate-500 block mb-1">Base Monthly Salary ({cur}) *</label>
                <input
                  type="number"
                  required
                  min={0}
                  value={empForm.salary ?? 0}
                  onChange={(e) => setEmpForm({ ...empForm, salary: Number(e.target.value) })}
                  className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 font-mono-num font-bold"
                />
              </div>
              <div>
                <label className="text-[11.5px] text-slate-500 block mb-1">Full Name *</label>
                <input
                  required
                  autoFocus
                  value={empForm.name || ''}
                  onChange={(e) => setEmpForm({ ...empForm, name: e.target.value })}
                  className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800"
                />
              </div>
              <div>
                <label className="text-[11.5px] text-slate-500 block mb-1">Father Name</label>
                <input
                  value={empForm.fatherName || ''}
                  onChange={(e) => setEmpForm({ ...empForm, fatherName: e.target.value })}
                  className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800"
                />
              </div>
              <div>
                <label className="text-[11.5px] text-slate-500 block mb-1">Mobile Number</label>
                <input
                  value={empForm.mobile || ''}
                  onChange={(e) => setEmpForm({ ...empForm, mobile: e.target.value })}
                  className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 font-mono-num"
                />
              </div>
              <div>
                <label className="text-[11.5px] text-slate-500 block mb-1">Phone Number</label>
                <input
                  value={empForm.phone || ''}
                  onChange={(e) => setEmpForm({ ...empForm, phone: e.target.value })}
                  className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 font-mono-num"
                />
              </div>
              <div>
                <label className="text-[11.5px] text-slate-500 block mb-1">Education</label>
                <input
                  value={empForm.education || ''}
                  onChange={(e) => setEmpForm({ ...empForm, education: e.target.value })}
                  placeholder="e.g. B.A, M.Sc, Matric"
                  className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800"
                />
              </div>
              <div>
                <label className="text-[11.5px] text-slate-500 block mb-1">Designation (optional)</label>
                <input
                  value={empForm.designation || ''}
                  onChange={(e) => setEmpForm({ ...empForm, designation: e.target.value })}
                  placeholder="e.g. Teacher, Clerk"
                  className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800"
                />
              </div>
              <div>
                <label className="text-[11.5px] text-slate-500 block mb-1">Date of Appointment</label>
                <input
                  type="date"
                  value={empForm.dateOfAppointment || ''}
                  onChange={(e) => setEmpForm({ ...empForm, dateOfAppointment: e.target.value })}
                  className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800"
                />
              </div>
              <div>
                <label className="text-[11.5px] text-slate-500 block mb-1">Date of Left (blank = Active)</label>
                <input
                  type="date"
                  value={empForm.dateOfLeft || ''}
                  onChange={(e) => setEmpForm({ ...empForm, dateOfLeft: e.target.value })}
                  className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800"
                />
              </div>
              <div className="col-span-2">
                <label className="text-[11.5px] text-slate-500 block mb-1">Address</label>
                <input
                  value={empForm.address || ''}
                  onChange={(e) => setEmpForm({ ...empForm, address: e.target.value })}
                  className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800"
                />
              </div>
            </div>
            <div className="flex justify-end gap-2 pt-1">
              <button type="button" onClick={() => setEmpModal(false)} className="px-4 py-2 text-[13px] text-slate-600">
                Cancel
              </button>
              <button type="submit" className="px-4 py-2 rounded-lg text-[13px] font-semibold bg-indigo-600 text-white">
                {editingEmp ? 'Save Changes' : 'Add Staff Member'}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* PDF Preview Modal */}
      {pdfPreview && (
        <div className="print-modal-shell fixed inset-0 z-50 bg-slate-900/70 backdrop-blur-xs flex flex-col">
          <style>{`@media print { @page { size: A4 portrait; margin: 8mm; } }`}</style>
          <div className="no-print bg-white dark:bg-slate-900 border-b border-slate-200 dark:border-slate-800 px-5 py-3 flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-3">
              <h3 className="text-[15.5px] font-bold">
                {pdfPreview.type === 'sheet'
                  ? `Monthly Payroll Sheet — ${formatMonthLabel(month)}`
                  : pdfPreview.type === 'directory'
                  ? `Staff Directory List (${filteredStaff.length} staff)`
                  : pdfPreview.entries.length === 1
                  ? `Salary Slip — ${pdfPreview.entries[0].emp.name} (${formatMonthLabel(pdfPreview.entries[0].row.month)})`
                  : `Bulk Salary Slips (${pdfPreview.entries.length} selected)`}
              </h3>

              {pdfPreview.type === 'slips' && (
                <div className="flex items-center gap-2">
                  <select
                    value={activeTemplate}
                    onChange={(e) =>
                      setPdb((p) => ({
                        ...p,
                        settings: { ...p.settings, slipTemplate: e.target.value as SlipTemplate },
                      }))
                    }
                    className="px-2.5 py-1.5 rounded-lg text-[12px] font-semibold bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700"
                    title="Choose Salary Slip Template"
                  >
                    {SLIP_TEMPLATES.map((tpl) => (
                      <option key={tpl.id} value={tpl.id}>
                        {tpl.name} — {tpl.desc}
                      </option>
                    ))}
                  </select>
                  <div className="hidden sm:flex items-center gap-1">
                    {PAYROLL_ACCENTS.map((hex) => (
                      <button
                        key={hex}
                        type="button"
                        onClick={() =>
                          setPdb((p) => ({ ...p, settings: { ...p.settings, accentColor: hex } }))
                        }
                        className={`w-5 h-5 rounded-full border-2 ${
                          (pdb.settings.accentColor || '#1E293B') === hex
                            ? 'border-slate-900 dark:border-white scale-110'
                            : 'border-transparent'
                        }`}
                        style={{ backgroundColor: hex }}
                      />
                    ))}
                  </div>
                </div>
              )}
            </div>

            <div className="flex items-center gap-2">
              <button
                onClick={handlePrintPayroll}
                className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg text-[12.5px] font-medium border border-slate-200 dark:border-slate-700"
              >
                <Printer className="w-4 h-4" /> Print
              </button>
              <button
                onClick={handleDownloadPDF}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg text-[12.5px] font-semibold bg-indigo-600 text-white"
              >
                <FileDown className="w-4 h-4" /> Download PDF
              </button>
              <button onClick={() => setPdfPreview(null)} className="p-2 text-slate-400 hover:text-slate-800">
                <X className="w-5 h-5" />
              </button>
            </div>
          </div>
          <div className="print-only-container flex-1 overflow-auto p-6 bg-slate-200/80 dark:bg-slate-950 print:bg-white flex justify-center">
            <div className="pdf-zoom-stage">
              {pdfPreview.type === 'sheet' ? (
                <MonthlyPayrollSheetPDF
                  month={month}
                  employees={pdb.employees}
                  rows={monthRows}
                  settings={pdb.settings}
                />
              ) : pdfPreview.type === 'directory' ? (
                <StaffDirectoryPDF
                  employees={filteredStaff}
                  filterLabel={staffFilter}
                  settings={pdb.settings}
                />
              ) : (
                <BulkSalarySlipsPDF
                  entries={pdfPreview.entries}
                  settings={pdb.settings}
                  template={activeTemplate}
                />
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

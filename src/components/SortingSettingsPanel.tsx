import React, { useEffect, useState } from 'react';
import { ArrowDown, ArrowUp, GripVertical, ListOrdered, RotateCcw, Save } from 'lucide-react';
import { getAcademicClassRank } from '../utils/sorting/academicOrder';
import {
  DEFAULT_SECTION_ORDER,
  getSortingPreferences,
  resetSortingPreferences,
  saveSortingPreferences,
  type SortingPreferences,
} from '../utils/sorting/sortingPreferences';
import { showToast } from '../utils/toast';

export const SortingSettingsPanel: React.FC = () => {
  const [prefs, setPrefs] = useState<SortingPreferences>(() => getSortingPreferences());
  const [classList, setClassList] = useState<string[]>([]);
  const [sectionInput, setSectionInput] = useState<string>(() => getSortingPreferences().customSectionOrder.join(', '));
  const [dragIdx, setDragIdx] = useState<number | null>(null);

  useEffect(() => {
    window.api.listClasses().then((rows) => {
      const names: string[] = Array.from(new Set((rows || []).map((c) => String(c.class_name || '').trim()).filter(Boolean)));
      const saved = getSortingPreferences().customClassOrder;
      const ordered = [...names].sort((a, b) => {
        const ia = saved.findIndex((s) => s.toLowerCase() === a.toLowerCase());
        const ib = saved.findIndex((s) => s.toLowerCase() === b.toLowerCase());
        if (ia >= 0 && ib >= 0) return ia - ib;
        if (ia >= 0) return -1;
        if (ib >= 0) return 1;
        const ra = getAcademicClassRank(a);
        const rb = getAcademicClassRank(b);
        return ra !== rb ? ra - rb : a.localeCompare(b, undefined, { numeric: true });
      });
      setClassList(ordered);
    }).catch(() => {});
  }, []);

  const moveClass = (idx: number, delta: number) => {
    const target = idx + delta;
    if (target < 0 || target >= classList.length) return;
    const next = [...classList];
    const [item] = next.splice(idx, 1);
    next.splice(target, 0, item);
    setClassList(next);
  };

  const handleSaveClassOrder = () => {
    const sections = sectionInput
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean);
    const next = saveSortingPreferences({
      customClassOrder: classList,
      customSectionOrder: sections.length > 0 ? sections : [...DEFAULT_SECTION_ORDER],
    });
    setPrefs(next);
    showToast('Custom academic class & section sorting order saved.', 'success');
  };

  const handleRestoreAcademicOrder = () => {
    const sorted = [...classList].sort((a, b) => {
      const ra = getAcademicClassRank(a);
      const rb = getAcademicClassRank(b);
      return ra !== rb ? ra - rb : a.localeCompare(b, undefined, { numeric: true });
    });
    setClassList(sorted);
    setSectionInput(DEFAULT_SECTION_ORDER.join(', '));
    const next = saveSortingPreferences({
      customClassOrder: [],
      customSectionOrder: [...DEFAULT_SECTION_ORDER],
    });
    setPrefs(next);
    showToast('Restored default junior-to-senior academic order.', 'success');
  };

  const updateDisplayPref = (patch: Partial<SortingPreferences>) => {
    setPrefs(saveSortingPreferences(patch));
  };

  const handleRestoreAll = () => {
    const next = resetSortingPreferences();
    setPrefs(next);
    setSectionInput(next.customSectionOrder.join(', '));
    handleRestoreAcademicOrder();
  };

  return (
    <div className="space-y-4">
      {/* Academic Settings -> Class Sorting Order */}
      <div className="bg-white rounded-xl border border-slate-200 shadow-sm p-5 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 pb-3">
          <div>
            <h3 className="text-sm font-bold text-slate-800 flex items-center gap-2">
              <ListOrdered className="w-4 h-4 text-emerald-600" /> Academic Settings → Class Sorting Order
            </h3>
            <p className="text-xs text-slate-500 mt-0.5">
              Drag and drop or use arrows to set junior-to-senior class order across tables, Print Preview, and PDFs.
            </p>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={handleRestoreAcademicOrder}
              className="px-3 py-1.5 bg-slate-100 hover:bg-slate-200 text-slate-700 border border-slate-300 rounded-lg text-xs font-bold flex items-center gap-1"
            >
              <RotateCcw className="w-3.5 h-3.5" /> Default Academic Order
            </button>
            <button
              type="button"
              onClick={handleSaveClassOrder}
              className="px-3 py-1.5 bg-emerald-600 hover:bg-emerald-700 text-white rounded-lg text-xs font-bold flex items-center gap-1"
            >
              <Save className="w-3.5 h-3.5" /> Save Class Order
            </button>
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-2 max-h-60 overflow-y-auto p-1">
          {classList.map((cls, idx) => (
            <div
              key={cls}
              draggable
              onDragStart={() => setDragIdx(idx)}
              onDragOver={(e) => e.preventDefault()}
              onDrop={() => {
                if (dragIdx === null || dragIdx === idx) return;
                const next = [...classList];
                const [item] = next.splice(dragIdx, 1);
                next.splice(idx, 0, item);
                setClassList(next);
                setDragIdx(null);
              }}
              className="flex items-center justify-between gap-2 px-2.5 py-1.5 bg-slate-50 border border-slate-300 rounded-lg text-xs cursor-move hover:border-blue-400"
            >
              <div className="flex items-center gap-1.5 min-w-0">
                <GripVertical className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                <span className="font-mono text-[10px] text-slate-500 w-5">{String(idx + 1).padStart(2, '0')}.</span>
                <span className="font-bold text-slate-800 truncate">{cls}</span>
              </div>
              <div className="flex items-center gap-0.5 shrink-0">
                <button
                  type="button"
                  onClick={() => moveClass(idx, -1)}
                  disabled={idx === 0}
                  className="p-0.5 hover:bg-slate-200 rounded disabled:opacity-30"
                  title="Move Up"
                >
                  <ArrowUp className="w-3.5 h-3.5" />
                </button>
                <button
                  type="button"
                  onClick={() => moveClass(idx, 1)}
                  disabled={idx === classList.length - 1}
                  className="p-0.5 hover:bg-slate-200 rounded disabled:opacity-30"
                  title="Move Down"
                >
                  <ArrowDown className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>
          ))}
        </div>

        <div className="pt-2 border-t border-slate-200">
          <label className="block text-xs font-bold text-slate-700 mb-1">Section Sorting Order (comma-separated)</label>
          <input
            type="text"
            value={sectionInput}
            onChange={(e) => setSectionInput(e.target.value)}
            className="w-full border border-slate-300 rounded-lg px-2.5 py-1.5 text-xs font-semibold"
            placeholder="A, B, C, D, E, Boys, Girls"
          />
        </div>
      </div>

      {/* Display & Sorting Preferences */}
      <div className="bg-white rounded-xl border border-slate-200 shadow-sm p-5 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 pb-3">
          <div>
            <h3 className="text-sm font-bold text-slate-800">Display &amp; Sorting Preferences</h3>
            <p className="text-xs text-slate-500 mt-0.5">
              Default PDF sorting remains Junior-to-Senior Academic Order unless explicitly overridden.
            </p>
          </div>
          <button
            type="button"
            onClick={handleRestoreAll}
            className="px-3 py-1.5 bg-slate-100 hover:bg-slate-200 text-slate-700 border border-slate-300 rounded-lg text-xs font-bold flex items-center gap-1"
          >
            <RotateCcw className="w-3.5 h-3.5" /> Restore Default Settings
          </button>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-3 text-xs">
          <div>
            <label className="block font-bold text-slate-700 mb-1">Default Student Sorting</label>
            <select
              value={prefs.defaultStudentSort}
              onChange={(e) => updateDisplayPref({ defaultStudentSort: e.target.value as any })}
              className="w-full border border-slate-300 rounded-lg px-2.5 py-1.5 bg-white font-semibold"
            >
              <option value="academic_default">Academic Class → Section → Roll No.</option>
              <option value="roll_no">Roll Number</option>
              <option value="admission_no">Admission Number</option>
              <option value="name">Student Name</option>
              <option value="balance">Outstanding Balance</option>
            </select>
          </div>

          <div>
            <label className="block font-bold text-slate-700 mb-1">Default Staff Sorting</label>
            <select
              value={prefs.defaultStaffSort}
              onChange={(e) => updateDisplayPref({ defaultStaffSort: e.target.value as any })}
              className="w-full border border-slate-300 rounded-lg px-2.5 py-1.5 bg-white font-semibold"
            >
              <option value="emp_id">Employee ID (Numeric)</option>
              <option value="name">Employee Name</option>
              <option value="department">Department</option>
              <option value="designation">Designation</option>
              <option value="salary">Net Salary</option>
              <option value="joining_date">Joining Date</option>
            </select>
          </div>

          <div>
            <label className="block font-bold text-slate-700 mb-1">Default Financial Report Sorting</label>
            <select
              value={prefs.defaultFinancialSort}
              onChange={(e) => updateDisplayPref({ defaultFinancialSort: e.target.value as any })}
              className="w-full border border-slate-300 rounded-lg px-2.5 py-1.5 bg-white font-semibold"
            >
              <option value="date_desc">Transaction Date (Newest First)</option>
              <option value="date_asc">Transaction Date (Oldest First)</option>
              <option value="academic_default">Academic Class Order</option>
              <option value="receipt_no">Receipt Number</option>
              <option value="amount_desc">Amount (Highest First)</option>
            </select>
          </div>

          <div>
            <label className="block font-bold text-slate-700 mb-1">Default PDF Sorting</label>
            <select
              value={prefs.defaultPdfSort}
              onChange={(e) => updateDisplayPref({ defaultPdfSort: e.target.value as any })}
              className="w-full border border-slate-300 rounded-lg px-2.5 py-1.5 bg-white font-semibold"
            >
              <option value="academic_default">Academic Class → Section → Roll No.</option>
              <option value="roll_no">Roll Number</option>
              <option value="admission_no">Admission Number</option>
              <option value="name">Student Name</option>
              <option value="bill_no">Bill Number</option>
            </select>
          </div>
        </div>

        <label className="inline-flex items-center gap-2 text-xs font-semibold text-slate-700 cursor-pointer pt-1">
          <input
            type="checkbox"
            checked={prefs.rememberLastSorting}
            onChange={(e) => updateDisplayPref({ rememberLastSorting: e.target.checked })}
          />
          Remember Last Sorting Per Module
        </label>
      </div>
    </div>
  );
};

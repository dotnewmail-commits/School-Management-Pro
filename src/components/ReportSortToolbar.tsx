import React from 'react';
import { ArrowDown, ArrowUp, RotateCcw } from 'lucide-react';

export interface ReportSortOption {
  key: string;
  label: string;
}

export interface ReportSortState {
  sortBy: string;
  direction: 'asc' | 'desc';
  groupByClass?: boolean;
  groupBySection?: boolean;
  pageBreakPerClass?: boolean;
}

interface ReportSortToolbarProps {
  value: ReportSortState;
  onChange: (next: ReportSortState) => void;
  options: ReportSortOption[];
  showGrouping?: boolean;
  showPageBreakPerClass?: boolean;
  onReset?: () => void;
}

export const DEFAULT_REPORT_SORT_OPTIONS: ReportSortOption[] = [
  { key: 'academic_default', label: 'Default Academic Order' },
  { key: 'class_name', label: 'Class' },
  { key: 'section', label: 'Section' },
  { key: 'roll_no', label: 'Roll Number' },
  { key: 'admission_no', label: 'Admission Number' },
  { key: 'name', label: 'Student Name' },
  { key: 'family_no', label: 'Family Number' },
  { key: 'bill_no', label: 'Bill Number' },
  { key: 'amount', label: 'Amount' },
  { key: 'balance', label: 'Outstanding Balance' },
  { key: 'date', label: 'Date' },
  { key: 'table_order', label: 'Current Table Order' },
];

export const ReportSortToolbar: React.FC<ReportSortToolbarProps> = ({
  value,
  onChange,
  options,
  showGrouping = false,
  showPageBreakPerClass = false,
  onReset,
}) => {
  return (
    <div className="no-print flex flex-wrap items-center gap-1.5 text-[11px] bg-slate-50 border border-slate-300 rounded-lg px-2 py-1">
      <label className="font-bold text-slate-600">Sort:</label>
      <select
        value={value.sortBy}
        onChange={(e) => onChange({ ...value, sortBy: e.target.value })}
        className="border border-slate-300 rounded px-1.5 py-0.5 bg-white font-semibold text-slate-800"
      >
        {options.map((opt) => (
          <option key={opt.key} value={opt.key}>{opt.label}</option>
        ))}
      </select>
      <button
        type="button"
        onClick={() => onChange({ ...value, direction: value.direction === 'asc' ? 'desc' : 'asc' })}
        className="px-1.5 py-0.5 bg-white hover:bg-slate-100 border border-slate-300 rounded font-bold flex items-center gap-0.5 text-slate-700"
        title={value.direction === 'asc' ? 'Ascending — click for Descending' : 'Descending — click for Ascending'}
      >
        {value.direction === 'asc' ? <ArrowUp className="w-3 h-3" /> : <ArrowDown className="w-3 h-3" />}
        {value.direction === 'asc' ? 'Asc' : 'Desc'}
      </button>
      {showGrouping && (
        <>
          <label className="inline-flex items-center gap-1 text-slate-700 font-semibold cursor-pointer ml-1">
            <input
              type="checkbox"
              checked={Boolean(value.groupByClass)}
              onChange={(e) => onChange({ ...value, groupByClass: e.target.checked })}
            />
            Group Class
          </label>
          <label className="inline-flex items-center gap-1 text-slate-700 font-semibold cursor-pointer">
            <input
              type="checkbox"
              checked={Boolean(value.groupBySection)}
              onChange={(e) => onChange({ ...value, groupBySection: e.target.checked })}
            />
            Section
          </label>
        </>
      )}
      {showPageBreakPerClass && (
        <label className="inline-flex items-center gap-1 text-slate-700 font-semibold cursor-pointer">
          <input
            type="checkbox"
            checked={Boolean(value.pageBreakPerClass)}
            onChange={(e) => onChange({ ...value, pageBreakPerClass: e.target.checked })}
          />
          New Page/Class
        </label>
      )}
      {onReset && (
        <button
          type="button"
          onClick={onReset}
          className="px-1.5 py-0.5 bg-white hover:bg-slate-100 border border-slate-300 rounded text-slate-600 flex items-center gap-0.5"
          title="Reset Sorting"
        >
          <RotateCcw className="w-3 h-3" />
        </button>
      )}
    </div>
  );
};

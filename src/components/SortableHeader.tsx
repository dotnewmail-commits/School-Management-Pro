import React from 'react';
import { type SortSpecItem } from '../utils/sorting/sortingPreferences';

interface SortableHeaderProps {
  label: string;
  sortKey: string;
  sortSpecs: readonly SortSpecItem[];
  onSort: (key: string, shiftKey: boolean) => void;
  align?: 'left' | 'right' | 'center';
  className?: string;
}

export const SortableHeader: React.FC<SortableHeaderProps> = ({
  label,
  sortKey,
  sortSpecs,
  onSort,
  align = 'left',
  className = '',
}) => {
  const idx = sortSpecs.findIndex((s) => s.key === sortKey);
  const active = idx >= 0 ? sortSpecs[idx] : null;
  const indicator = active ? (active.direction === 'asc' ? '↑' : '↓') : '↕';
  const showPriority = active && sortSpecs.length > 1;

  return (
    <th
      onClick={(e) => onSort(sortKey, e.shiftKey)}
      title="Click to sort (Asc → Desc → Default). Hold Shift+Click for multi-column sort."
      className={`cursor-pointer select-none hover:bg-slate-200/70 transition-colors ${
        align === 'right' ? 'text-right' : align === 'center' ? 'text-center' : 'text-left'
      } ${active ? 'text-blue-900 bg-blue-50/70' : ''} ${className}`}
    >
      <span className={`inline-flex items-center gap-1 ${align === 'right' ? 'justify-end' : align === 'center' ? 'justify-center' : 'justify-start'}`}>
        <span>{label}</span>
        <span className={`text-[10px] leading-none font-bold ${active ? 'text-blue-700' : 'text-slate-400'}`}>
          {indicator}
          {showPriority ? <sup className="ml-0.5 text-[9px]">{idx + 1}</sup> : null}
        </span>
      </span>
    </th>
  );
};

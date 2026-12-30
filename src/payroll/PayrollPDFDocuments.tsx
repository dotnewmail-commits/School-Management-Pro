import React from 'react';
import {
  MonthlyPayrollRow,
  PayrollSettings,
  SlipTemplate,
  StaffMember,
  calculatePayrollRow,
  formatMonthLabel,
  formatPrintTimestamp,
} from './payrollTypes';

const fmt = (n: number, cur: string) =>
  `${cur} ${Math.round(n || 0).toLocaleString('en-PK')}`;

export const SLIP_TEMPLATES: Array<{ id: SlipTemplate; name: string; desc: string }> = [
  { id: 'dual-2up', name: '2 Slips / Page', desc: 'Compact A4 • saves paper' },
  { id: 'executive', name: 'Executive', desc: 'Formal 1-per-page' },
  { id: 'modern-banner', name: 'Modern Banner', desc: 'Hero header 1-per-page' },
  { id: 'classic-ledger', name: 'Classic Bordered', desc: 'Office stub 1-per-page' },
  { id: 'minimal', name: 'Minimal Clean', desc: 'Low-ink laser print' },
];

const StaffAvatar: React.FC<{ emp: StaffMember; size?: string; accent?: string }> = ({
  emp,
  size = 'w-12 h-12',
  accent = '#1E293B',
}) => {
  if (emp.photoDataUrl) {
    return (
      <img
        src={emp.photoDataUrl}
        alt={emp.name}
        className={`${size} rounded-lg object-cover border border-slate-200 bg-white shrink-0`}
      />
    );
  }
  const initials = emp.name
    .split(/\s+/)
    .slice(0, 2)
    .map((w) => w[0] || '')
    .join('')
    .toUpperCase();
  return (
    <div
      className={`${size} rounded-lg flex items-center justify-center text-white font-bold text-[13px] shrink-0`}
      style={{ backgroundColor: accent }}
    >
      {initials || '?'}
    </div>
  );
};

const OrgLogo: React.FC<{ settings: PayrollSettings; size?: string; accent?: string }> = ({
  settings,
  size = 'w-10 h-10',
  accent = '#1E293B',
}) => {
  if (settings.logoDataUrl) {
    return (
      <img
        src={settings.logoDataUrl}
        alt="Logo"
        className={`${size} rounded-lg object-contain border border-slate-200 bg-white p-0.5 shrink-0`}
      />
    );
  }
  return (
    <div
      className={`${size} rounded-lg flex items-center justify-center text-white font-extrabold text-[15px] shrink-0`}
      style={{ backgroundColor: accent }}
    >
      {(settings.organizationName || 'S').slice(0, 1).toUpperCase()}
    </div>
  );
};

/* COMPACT HALF-PAGE SLIP (fits 2 cleanly on 1 A4 page) */
const CompactHalfSlip: React.FC<{
  emp: StaffMember;
  row: MonthlyPayrollRow;
  settings: PayrollSettings;
  printedAt: string;
}> = ({ emp, row, settings, printedAt }) => {
  const cur = settings.currency || 'Rs.';
  const accent = settings.accentColor || '#1E293B';
  const calc = calculatePayrollRow(emp, row, settings);

  return (
    <div
      className="payroll-compact-slip bg-white text-slate-900 border border-slate-300 rounded-xl overflow-hidden flex flex-col justify-between"
      style={{ padding: '18px 22px', minHeight: '468px' }}
    >
      <div>
        <div className="h-1 w-full rounded-full mb-3" style={{ backgroundColor: accent }} />
        <div className="flex items-start justify-between gap-3 pb-2.5 mb-2.5 border-b border-slate-200">
          <div className="flex items-center gap-2.5 min-w-0">
            <OrgLogo settings={settings} size="w-9 h-9" accent={accent} />
            <div className="min-w-0">
              <div className="text-[14.5px] font-extrabold text-slate-900 leading-tight truncate">
                {settings.organizationName}
              </div>
              <div className="text-[10px] text-slate-500 truncate">
                {settings.branchOrCampus} {settings.phone ? `• ${settings.phone}` : ''}
              </div>
            </div>
          </div>
          <div className="text-right shrink-0">
            <span
              className="inline-block px-2 py-0.5 rounded text-[9px] font-bold uppercase tracking-wider text-white"
              style={{ backgroundColor: accent }}
            >
              PAY SLIP
            </span>
            <div className="text-[11px] font-bold text-slate-800 mt-0.5">{formatMonthLabel(row.month)}</div>
            <div className="text-[9px] text-slate-400">Printed: {printedAt}</div>
          </div>
        </div>

        {/* Employee row with photo */}
        <div className="flex items-center justify-between gap-3 p-2.5 rounded-lg bg-slate-50 border border-slate-200/80 mb-2.5">
          <div className="flex items-center gap-2.5 min-w-0">
            <StaffAvatar emp={emp} size="w-10 h-10" accent={accent} />
            <div className="min-w-0 text-[10.5px]">
              <div className="font-bold text-[12.5px] text-slate-900 break-words leading-snug">
                {emp.name} <span className="font-mono-num text-[10px] text-slate-400 font-semibold">#{emp.id}</span>
              </div>
              <div className="text-slate-500 break-words">
                {emp.designation || emp.education || 'Staff Member'}
                {emp.fatherName ? ` • S/D of ${emp.fatherName}` : ''}
              </div>
            </div>
          </div>
          <div className="text-right text-[9.5px] text-slate-600 font-mono-num shrink-0">
            <div>Days: <strong>{row.totalDays}</strong> • PL: <strong>{row.paidLeaves}</strong></div>
            <div>UL: <strong>{row.unpaidLeaves}</strong> • Late: <strong>{row.lateDays}</strong></div>
          </div>
        </div>

        {/* Compact Earnings / Deductions Grid */}
        <div className="grid grid-cols-2 gap-3 mb-2.5 text-[10.5px]">
          <div className="rounded-lg border border-slate-200 overflow-hidden">
            <div className="bg-emerald-700 text-white px-2.5 py-1 font-bold text-[9px] uppercase tracking-wider">
              Earnings
            </div>
            <div className="p-2 space-y-1">
              <div className="flex justify-between">
                <span className="text-slate-600">Base Salary</span>
                <span className="font-mono-num font-semibold">{fmt(calc.baseSalary, cur)}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-slate-600">Increment</span>
                <span className="font-mono-num font-semibold text-emerald-700">+{fmt(row.increment, cur)}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-slate-600">Prev. Due / Adj.</span>
                <span className="font-mono-num font-semibold">{fmt(calc.dueAmount, cur)}</span>
              </div>
              <div className="flex justify-between pt-1 border-t border-slate-200 font-bold">
                <span>Total Earnings</span>
                <span className="font-mono-num">{fmt(calc.grossSalary + calc.dueAmount, cur)}</span>
              </div>
            </div>
          </div>

          <div className="rounded-lg border border-slate-200 overflow-hidden">
            <div className="bg-rose-700 text-white px-2.5 py-1 font-bold text-[9px] uppercase tracking-wider">
              Deductions
            </div>
            <div className="p-2 space-y-1">
              <div className="flex justify-between">
                <span className="text-slate-600">Unpaid ({row.unpaidLeaves}d)</span>
                <span className="font-mono-num text-rose-700">-{fmt(calc.leaveDeduction, cur)}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-slate-600">Late ({calc.lateAbsentEquivalent}d eq.)</span>
                <span className="font-mono-num text-rose-700">-{fmt(calc.lateDeduction, cur)}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-slate-600">Advance / Others</span>
                <span className="font-mono-num text-rose-700">-{fmt(calc.advance + calc.others, cur)}</span>
              </div>
              <div className="flex justify-between pt-1 border-t border-slate-200 font-bold">
                <span>Total Deductions</span>
                <span className="font-mono-num text-rose-700">-{fmt(calc.totalDeductions, cur)}</span>
              </div>
            </div>
          </div>
        </div>
      </div>

      <div>
        <div
          className="rounded-lg text-white px-3.5 py-2 flex items-center justify-between mb-5"
          style={{ backgroundColor: accent }}
        >
          <div>
            <span className="text-[10px] font-bold uppercase tracking-wider text-white/85">
              Net Payable ({row.status.toUpperCase()})
            </span>
            <span className="text-[9.5px] text-white/70 ml-2">Per-day: {fmt(calc.perDay, cur)}</span>
          </div>
          <span className="text-[18px] font-mono-num font-extrabold">{fmt(calc.netPayable, cur)}</span>
        </div>

        <div className="flex items-end justify-between text-[9.5px] text-slate-600 pt-2">
          <div className="border-t border-slate-400 pt-1 min-w-[130px] text-center font-semibold uppercase">
            Employee Signature
          </div>
          {row.note && (
            <div className="text-[9px] text-slate-400 truncate max-w-[260px] px-2">Note: {row.note}</div>
          )}
          <div className="border-t border-slate-400 pt-1 min-w-[130px] text-center font-semibold uppercase">
            {settings.authorizedSignLabel || 'Authorized Signature'}
          </div>
        </div>
      </div>
    </div>
  );
};

/* FULL 1-PER-PAGE SLIP (Executive, Modern Banner, Classic Bordered, Minimal) */
const FullPageSlip: React.FC<{
  emp: StaffMember;
  row: MonthlyPayrollRow;
  settings: PayrollSettings;
  template: Exclude<SlipTemplate, 'dual-2up'>;
  printedAt: string;
}> = ({ emp, row, settings, template, printedAt }) => {
  const cur = settings.currency || 'Rs.';
  const accent = settings.accentColor || '#1E293B';
  const calc = calculatePayrollRow(emp, row, settings);
  const isBanner = template === 'modern-banner';
  const isClassic = template === 'classic-ledger';
  const isMinimal = template === 'minimal';

  return (
    <div
      className={`pdf-page-sheet payroll-full-sheet ${isBanner ? 'payroll-banner-sheet' : ''} ${
        isClassic ? 'payroll-classic-sheet border-2 border-slate-900' : 'border border-slate-200'
      } bg-white text-slate-900 mx-auto overflow-hidden shadow-sm`}
      style={{ width: '794px', minHeight: '990px', padding: isBanner ? '0' : '40px 44px' }}
    >
      {/* Modern Banner Hero Header */}
      {isBanner && (
        <div
          className="px-11 py-7 text-white flex items-start justify-between gap-4 mb-6"
          style={{ backgroundColor: accent }}
        >
          <div className="flex items-center gap-3.5">
            <div className="bg-white rounded-xl p-1">
              <OrgLogo settings={settings} size="w-12 h-12" accent={accent} />
            </div>
            <div>
              <h1 className="text-[22px] font-extrabold tracking-tight leading-tight">
                {settings.organizationName}
              </h1>
              {settings.branchOrCampus && (
                <div className="text-[12.5px] text-white/85 mt-0.5">{settings.branchOrCampus}</div>
              )}
              <div className="text-[11px] text-white/75 mt-0.5">
                {settings.address} • {settings.phone}
              </div>
            </div>
          </div>
          <div className="text-right shrink-0">
            <div className="text-[10px] font-bold uppercase tracking-[0.18em] text-white/75">
              SALARY SLIP
            </div>
            <div className="text-[17px] font-bold mt-1">{formatMonthLabel(row.month)}</div>
            <div className="text-[10.5px] text-white/90 font-mono-num mt-0.5">Emp ID: #{emp.id}</div>
            <div className="text-[10px] text-white/75 mt-0.5">Printed: {printedAt}</div>
          </div>
        </div>
      )}

      <div className={isBanner ? 'px-11 pb-10' : ''}>
        {template === 'executive' && (
          <div className="h-1.5 w-full rounded-full mb-6" style={{ backgroundColor: accent }} />
        )}

        {!isBanner && (
          <div
            className={`flex items-start justify-between gap-4 pb-5 mb-5 ${
              isClassic ? 'border-b-2 border-slate-900' : 'border-b border-slate-200'
            }`}
          >
            <div className="flex items-center gap-3.5">
              {!isMinimal && <OrgLogo settings={settings} size="w-12 h-12" accent={accent} />}
              <div>
                <h1 className="text-[21px] font-extrabold tracking-tight text-slate-900">
                  {settings.organizationName}
                </h1>
                {settings.branchOrCampus && (
                  <div className="text-[12.5px] font-semibold text-slate-600 mt-0.5">
                    {settings.branchOrCampus}
                  </div>
                )}
                <div className="text-[11px] text-slate-500 mt-1">
                  {settings.address} • {settings.phone}
                </div>
              </div>
            </div>
            <div className="text-right shrink-0">
              <div
                className="inline-block px-3 py-1 rounded-md text-[10px] font-bold uppercase tracking-[0.14em]"
                style={{
                  backgroundColor: isMinimal ? '#f1f5f9' : isClassic ? '#0f172a' : accent,
                  color: isMinimal ? '#0f172a' : '#ffffff',
                }}
              >
                PAY / SALARY SLIP
              </div>
              <div className="text-[14px] font-bold text-slate-800 mt-2">{formatMonthLabel(row.month)}</div>
              <div className="text-[10.5px] text-slate-500 font-mono-num">Emp ID: #{emp.id}</div>
              <div className="text-[10px] text-slate-400 mt-0.5">Printed: {printedAt}</div>
            </div>
          </div>
        )}

        {/* Employee Card with Photo */}
        <div
          className={`flex items-center gap-4 rounded-xl p-4 mb-5 ${
            isMinimal ? 'border border-slate-200 bg-white' : 'bg-slate-50 border border-slate-200'
          }`}
        >
          <StaffAvatar emp={emp} size="w-16 h-16" accent={accent} />
          <div className="flex-1 grid grid-cols-2 gap-x-6 gap-y-1.5 text-[12px] min-w-0">
            <div className="break-words">
              <span className="text-slate-400">Name:</span>{' '}
              <strong className="text-slate-900">{emp.name}</strong>
            </div>
            <div className="break-words">
              <span className="text-slate-400">Designation:</span>{' '}
              <strong className="text-slate-800">{emp.designation || 'Staff Member'}</strong>
            </div>
            <div className="break-words">
              <span className="text-slate-400">Father Name:</span>{' '}
              <strong className="text-slate-800">{emp.fatherName || '—'}</strong>
            </div>
            <div>
              <span className="text-slate-400">Mobile:</span>{' '}
              <span className="font-mono-num">{emp.mobile || emp.phone || '—'}</span>
            </div>
            <div>
              <span className="text-slate-400">Education:</span> <span>{emp.education || '—'}</span>
            </div>
            <div>
              <span className="text-slate-400">Joined:</span> <span>{emp.dateOfAppointment || '—'}</span>
            </div>
          </div>
        </div>

        {/* Attendance Strip */}
        <div className="grid grid-cols-4 gap-3 mb-5 text-center">
          {[
            { label: 'Total Days', value: row.totalDays },
            { label: 'Paid Leaves', value: row.paidLeaves },
            { label: 'Unpaid Leaves', value: row.unpaidLeaves },
            { label: 'Late Days', value: `${row.lateDays} (${calc.lateAbsentEquivalent}d eq.)` },
          ].map((item) => (
            <div key={item.label} className="rounded-lg border border-slate-200 p-2.5 bg-white">
              <div className="text-[10px] font-bold uppercase text-slate-400">{item.label}</div>
              <div className="text-[15px] font-mono-num font-bold text-slate-900 mt-0.5">{item.value}</div>
            </div>
          ))}
        </div>

        {/* Earnings & Deductions */}
        <div className="grid grid-cols-2 gap-4 mb-6 text-[12px]">
          <div className={`rounded-xl overflow-hidden ${isClassic ? 'border border-slate-800' : 'border border-slate-200'}`}>
            <div
              className="px-3.5 py-2 font-bold text-[10.5px] uppercase tracking-wider"
              style={{
                backgroundColor: isMinimal ? '#f1f5f9' : '#047857',
                color: isMinimal ? '#065f46' : '#ffffff',
              }}
            >
              Earnings &amp; Additions
            </div>
            <div className="p-3.5 space-y-2.5">
              <div className="flex justify-between">
                <span className="text-slate-600">Base Salary</span>
                <span className="font-mono-num font-semibold">{fmt(calc.baseSalary, cur)}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-slate-600">Increment</span>
                <span className="font-mono-num font-semibold text-emerald-700">+{fmt(row.increment, cur)}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-slate-600">Previous Due / Adj.</span>
                <span className="font-mono-num font-semibold">{fmt(calc.dueAmount, cur)}</span>
              </div>
              <div className="flex justify-between pt-2.5 border-t border-slate-200 font-bold">
                <span>Gross + Due</span>
                <span className="font-mono-num">{fmt(calc.grossSalary + calc.dueAmount, cur)}</span>
              </div>
            </div>
          </div>

          <div className={`rounded-xl overflow-hidden ${isClassic ? 'border border-slate-800' : 'border border-slate-200'}`}>
            <div
              className="px-3.5 py-2 font-bold text-[10.5px] uppercase tracking-wider"
              style={{
                backgroundColor: isMinimal ? '#f1f5f9' : '#be123c',
                color: isMinimal ? '#9f1239' : '#ffffff',
              }}
            >
              Deductions
            </div>
            <div className="p-3.5 space-y-2.5">
              <div className="flex justify-between">
                <span className="text-slate-600">Unpaid Leave ({row.unpaidLeaves}d)</span>
                <span className="font-mono-num font-semibold text-rose-700">-{fmt(calc.leaveDeduction, cur)}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-slate-600">Late Days ({calc.lateAbsentEquivalent}d eq.)</span>
                <span className="font-mono-num font-semibold text-rose-700">-{fmt(calc.lateDeduction, cur)}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-slate-600">Advance Taken</span>
                <span className="font-mono-num font-semibold text-rose-700">-{fmt(calc.advance, cur)}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-slate-600">Other Deductions</span>
                <span className="font-mono-num font-semibold text-rose-700">-{fmt(calc.others, cur)}</span>
              </div>
              <div className="flex justify-between pt-2.5 border-t border-slate-200 font-bold">
                <span>Total Deductions</span>
                <span className="font-mono-num text-rose-700">-{fmt(calc.totalDeductions, cur)}</span>
              </div>
            </div>
          </div>
        </div>

        {/* Net Payable Bar */}
        <div
          className="rounded-xl px-5 py-4 flex items-center justify-between mb-10"
          style={{
            backgroundColor: isMinimal ? '#f8fafc' : accent,
            color: isMinimal ? '#0f172a' : '#ffffff',
            border: isMinimal ? '2px solid #0f172a' : 'none',
          }}
        >
          <div>
            <div className="text-[11px] uppercase tracking-wider font-bold opacity-85">
              Net Payable Salary ({row.status.toUpperCase()})
            </div>
            <div className="text-[11px] opacity-70">Per-day rate: {fmt(calc.perDay, cur)}</div>
          </div>
          <div className="text-[28px] font-mono-num font-extrabold">{fmt(calc.netPayable, cur)}</div>
        </div>

        {row.note && (
          <div className="mb-8 text-[11.5px] text-slate-600 bg-slate-50 border border-slate-200 rounded-lg p-3">
            <strong>Note:</strong> {row.note}
          </div>
        )}

        {/* Signatures */}
        <div className="flex items-end justify-between pt-12 border-t border-slate-200 text-[11px]">
          <div className="text-center min-w-[175px]">
            <div className="border-t border-slate-400 pt-1.5 font-semibold text-slate-700 uppercase">
              Employee Signature
            </div>
          </div>
          <div className="text-center text-[9.5px] text-slate-400">
            Printed on {printedAt}
          </div>
          <div className="text-center min-w-[175px]">
            <div className="border-t border-slate-400 pt-1.5 font-semibold text-slate-700 uppercase">
              {settings.authorizedSignLabel || 'Authorized Signature'}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};

/* BULK SALARY SLIPS (automatically renders 2-per-page when template === 'dual-2up') */
export const BulkSalarySlipsPDF: React.FC<{
  entries: Array<{ emp: StaffMember; row: MonthlyPayrollRow }>;
  settings: PayrollSettings;
  template: SlipTemplate;
}> = ({ entries, settings, template }) => {
  const printedAt = formatPrintTimestamp();

  if (template === 'dual-2up') {
    const pages: Array<Array<{ emp: StaffMember; row: MonthlyPayrollRow }>> = [];
    for (let i = 0; i < entries.length; i += 2) {
      pages.push(entries.slice(i, i + 2));
    }
    return (
      <div className="space-y-6 print:space-y-0">
        {pages.map((pair, pageIdx) => (
          <div
            key={pageIdx}
            className="pdf-page-sheet payroll-dual-sheet bg-white mx-auto border border-slate-200 shadow-sm flex flex-col justify-between"
            style={{ width: '794px', minHeight: '1040px', padding: '26px 32px' }}
          >
            <CompactHalfSlip
              emp={pair[0].emp}
              row={pair[0].row}
              settings={settings}
              printedAt={printedAt}
            />

            {pair[1] ? (
              <>
                <div className="my-3 flex items-center gap-2 text-[9px] text-slate-400 select-none">
                  <div className="flex-1 border-t border-dashed border-slate-400" />
                  <span>✂ CUT HERE</span>
                  <div className="flex-1 border-t border-dashed border-slate-400" />
                </div>
                <CompactHalfSlip
                  emp={pair[1].emp}
                  row={pair[1].row}
                  settings={settings}
                  printedAt={printedAt}
                />
              </>
            ) : (
              <div className="flex-1" />
            )}
          </div>
        ))}
      </div>
    );
  }

  return (
    <div className="space-y-6 print:space-y-0">
      {entries.map(({ emp, row }) => (
        <FullPageSlip
          key={row.id}
          emp={emp}
          row={row}
          settings={settings}
          template={template}
          printedAt={printedAt}
        />
      ))}
    </div>
  );
};

export const SalarySlipPDF: React.FC<{
  emp: StaffMember;
  row: MonthlyPayrollRow;
  settings: PayrollSettings;
  template?: SlipTemplate;
}> = ({ emp, row, settings, template }) => (
  <BulkSalarySlipsPDF
    entries={[{ emp, row }]}
    settings={settings}
    template={template || settings.slipTemplate || 'executive'}
  />
);

/* MONTHLY PAYROLL SHEET PDF */
export const MonthlyPayrollSheetPDF: React.FC<{
  month: string;
  employees: StaffMember[];
  rows: MonthlyPayrollRow[];
  settings: PayrollSettings;
}> = ({ month, employees, rows, settings }) => {
  const cur = settings.currency || 'Rs.';
  const accent = settings.accentColor || '#1E293B';
  const empMap = new Map(employees.map((e) => [e.id, e]));
  const printedAt = formatPrintTimestamp();

  let sumBase = 0;
  let sumInc = 0;
  let sumDed = 0;
  let sumDue = 0;
  let sumNet = 0;

  return (
    <div
      className="bg-white text-slate-900 mx-auto border border-slate-300 shadow-sm"
      style={{ width: '794px', minHeight: '1000px', padding: '32px 34px' }}
    >
      <div className="h-1.5 w-full rounded-full mb-5" style={{ backgroundColor: accent }} />
      <div className="flex items-start justify-between pb-4 mb-5 border-b border-slate-200">
        <div className="flex items-center gap-3">
          <OrgLogo settings={settings} size="w-11 h-11" accent={accent} />
          <div>
            <h1 className="text-[19px] font-extrabold text-slate-900">{settings.organizationName}</h1>
            {settings.branchOrCampus && (
              <div className="text-[12px] font-semibold text-slate-600">{settings.branchOrCampus}</div>
            )}
            <div className="text-[10.5px] text-slate-500">{settings.address} • {settings.phone}</div>
          </div>
        </div>
        <div className="text-right">
          <div
            className="inline-block px-3 py-1 rounded text-white text-[10px] font-bold uppercase tracking-widest"
            style={{ backgroundColor: accent }}
          >
            MONTHLY PAYROLL SHEET
          </div>
          <div className="text-[13px] font-bold text-slate-800 mt-1.5">{formatMonthLabel(month)}</div>
          <div className="text-[10px] text-slate-500">{rows.length} staff • Printed: {printedAt}</div>
        </div>
      </div>

      <table className="w-full text-[10.5px] border-collapse border border-slate-300">
        <thead>
          <tr className="text-white text-[9.5px] uppercase" style={{ backgroundColor: accent }}>
            <th className="py-2 px-1.5 border border-slate-700/40">ID</th>
            <th className="py-2 px-2 border border-slate-700/40 text-left">Staff Name</th>
            <th className="py-2 px-1.5 border border-slate-700/40 text-right">Base</th>
            <th className="py-2 px-1 border border-slate-700/40">PL</th>
            <th className="py-2 px-1 border border-slate-700/40">UL</th>
            <th className="py-2 px-1 border border-slate-700/40">Late</th>
            <th className="py-2 px-1.5 border border-slate-700/40 text-right">Inc.</th>
            <th className="py-2 px-1.5 border border-slate-700/40 text-right">Adv.</th>
            <th className="py-2 px-1.5 border border-slate-700/40 text-right">Other</th>
            <th className="py-2 px-1.5 border border-slate-700/40 text-right">Due</th>
            <th className="py-2 px-2 border border-slate-700/40 text-right">Net Payable</th>
            <th className="py-2 px-1.5 border border-slate-700/40">Sign</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((r, i) => {
            const emp = empMap.get(r.empId);
            const c = calculatePayrollRow(emp, r, settings);
            sumBase += c.baseSalary;
            sumInc += r.increment;
            sumDed += c.totalDeductions;
            sumDue += c.dueAmount;
            sumNet += c.netPayable;
            return (
              <tr key={r.id} className={i % 2 === 1 ? 'bg-slate-50' : 'bg-white'}>
                <td className="py-2 px-1.5 border border-slate-200 text-center font-mono-num whitespace-nowrap">{r.empId}</td>
                <td className="py-2 px-2 border border-slate-200 font-semibold break-words">{emp?.name || `#${r.empId}`}</td>
                <td className="py-2 px-1.5 border border-slate-200 text-right font-mono-num whitespace-nowrap">{c.baseSalary.toLocaleString()}</td>
                <td className="py-2 px-1 border border-slate-200 text-center font-mono-num whitespace-nowrap">{r.paidLeaves}</td>
                <td className="py-2 px-1 border border-slate-200 text-center font-mono-num whitespace-nowrap">{r.unpaidLeaves}</td>
                <td className="py-2 px-1 border border-slate-200 text-center font-mono-num whitespace-nowrap">{r.lateDays}</td>
                <td className="py-2 px-1.5 border border-slate-200 text-right font-mono-num whitespace-nowrap">{r.increment.toLocaleString()}</td>
                <td className="py-2 px-1.5 border border-slate-200 text-right font-mono-num whitespace-nowrap">{r.advance.toLocaleString()}</td>
                <td className="py-2 px-1.5 border border-slate-200 text-right font-mono-num whitespace-nowrap">{r.others.toLocaleString()}</td>
                <td className="py-2 px-1.5 border border-slate-200 text-right font-mono-num whitespace-nowrap">{r.dueAmount.toLocaleString()}</td>
                <td className="py-2 px-2 border border-slate-200 text-right font-mono-num font-bold whitespace-nowrap">{c.netPayable.toLocaleString()}</td>
                <td className="py-2 px-1.5 border border-slate-200" />
              </tr>
            );
          })}
          <tr className="bg-slate-100 font-extrabold text-[11px]">
            <td colSpan={2} className="py-2.5 px-2 border border-slate-300 text-right uppercase">
              Totals
            </td>
            <td className="py-2.5 px-1.5 border border-slate-300 text-right font-mono-num whitespace-nowrap">{sumBase.toLocaleString()}</td>
            <td colSpan={3} className="py-2.5 px-1 border border-slate-300" />
            <td className="py-2.5 px-1.5 border border-slate-300 text-right font-mono-num whitespace-nowrap">{sumInc.toLocaleString()}</td>
            <td colSpan={2} className="py-2.5 px-1.5 border border-slate-300 text-right font-mono-num text-rose-700 whitespace-nowrap">
              All Ded: -{sumDed.toLocaleString()}
            </td>
            <td className="py-2.5 px-1.5 border border-slate-300 text-right font-mono-num whitespace-nowrap">{sumDue.toLocaleString()}</td>
            <td className="py-2.5 px-2 border border-slate-300 text-right font-mono-num whitespace-nowrap">{fmt(sumNet, cur)}</td>
            <td className="py-2.5 px-1.5 border border-slate-300" />
          </tr>
        </tbody>
      </table>

      <div className="mt-12 flex justify-between items-end text-[11px]">
        <div className="border-t border-slate-400 pt-1 min-w-[160px] text-center font-semibold">Prepared By</div>
        <div className="text-[9.5px] text-slate-400">Printed on {printedAt}</div>
        <div className="border-t border-slate-400 pt-1 min-w-[160px] text-center font-semibold">
          {settings.authorizedSignLabel || 'Authorized Signature'}
        </div>
      </div>
    </div>
  );
};

/* STAFF DIRECTORY LIST PDF */
export const StaffDirectoryPDF: React.FC<{
  employees: StaffMember[];
  filterLabel: string;
  settings: PayrollSettings;
}> = ({ employees, filterLabel, settings }) => {
  const cur = settings.currency || 'Rs.';
  const accent = settings.accentColor || '#1E293B';
  const printedAt = formatPrintTimestamp();
  const totalBaseSalary = employees.reduce((s, e) => s + (Number(e.salary) || 0), 0);

  return (
    <div
      className="bg-white text-slate-900 mx-auto border border-slate-300 shadow-sm"
      style={{ width: '794px', minHeight: '1000px', padding: '34px 36px' }}
    >
      <div className="h-1.5 w-full rounded-full mb-5" style={{ backgroundColor: accent }} />
      <div className="flex items-start justify-between pb-4 mb-5 border-b border-slate-200">
        <div className="flex items-center gap-3">
          <OrgLogo settings={settings} size="w-11 h-11" accent={accent} />
          <div>
            <h1 className="text-[19px] font-extrabold text-slate-900">{settings.organizationName}</h1>
            {settings.branchOrCampus && (
              <div className="text-[12px] font-semibold text-slate-600">{settings.branchOrCampus}</div>
            )}
            <div className="text-[10.5px] text-slate-500">{settings.address} • {settings.phone}</div>
          </div>
        </div>
        <div className="text-right">
          <div
            className="inline-block px-3 py-1 rounded text-white text-[10px] font-bold uppercase tracking-widest"
            style={{ backgroundColor: accent }}
          >
            STAFF DIRECTORY LIST
          </div>
          <div className="text-[11.5px] font-semibold text-slate-700 mt-1.5 capitalize">
            Filter: {filterLabel} Staff
          </div>
          <div className="text-[10px] text-slate-400 mt-0.5">Printed: {printedAt}</div>
        </div>
      </div>

      {/* Summary Strip */}
      <div className="grid grid-cols-3 gap-3 mb-5">
        <div className="rounded-lg border border-slate-200 bg-slate-50 p-3">
          <div className="text-[9.5px] font-bold uppercase text-slate-400">Total Staff Listed</div>
          <div className="text-[18px] font-mono-num font-bold text-slate-900 mt-0.5">{employees.length}</div>
        </div>
        <div className="rounded-lg border border-slate-200 bg-slate-50 p-3">
          <div className="text-[9.5px] font-bold uppercase text-slate-400">Total Monthly Base Salary</div>
          <div className="text-[18px] font-mono-num font-bold text-slate-900 mt-0.5">{fmt(totalBaseSalary, cur)}</div>
        </div>
        <div className="rounded-lg border border-slate-200 bg-slate-50 p-3">
          <div className="text-[9.5px] font-bold uppercase text-slate-400">Report Print Date</div>
          <div className="text-[12px] font-semibold text-slate-800 mt-1.5">{printedAt}</div>
        </div>
      </div>

      <table className="w-full text-[11px] border-collapse border border-slate-300">
        <thead>
          <tr className="text-white text-[9.5px] uppercase" style={{ backgroundColor: accent }}>
            <th className="py-2 px-2 border border-slate-700/40 w-10">Photo</th>
            <th className="py-2 px-1.5 border border-slate-700/40 w-10">ID</th>
            <th className="py-2 px-2 border border-slate-700/40 text-left">Name &amp; Father Name</th>
            <th className="py-2 px-2 border border-slate-700/40 text-left">Phone / Mobile</th>
            <th className="py-2 px-2 border border-slate-700/40 text-left">Education</th>
            <th className="py-2 px-2 border border-slate-700/40 text-right">Salary</th>
            <th className="py-2 px-2 border border-slate-700/40 text-left">Joined</th>
            <th className="py-2 px-1.5 border border-slate-700/40 text-center">Status</th>
          </tr>
        </thead>
        <tbody>
          {employees.map((emp, i) => (
            <tr key={emp.id} className={i % 2 === 1 ? 'bg-slate-50/70' : 'bg-white'}>
              <td className="py-1.5 px-2 border border-slate-200 text-center">
                <div className="flex justify-center">
                  <StaffAvatar emp={emp} size="w-7 h-7" accent={accent} />
                </div>
              </td>
              <td className="py-2 px-1.5 border border-slate-200 text-center font-mono-num font-semibold whitespace-nowrap">
                {emp.id}
              </td>
              <td className="py-2 px-2 border border-slate-200 break-words">
                <div className="font-bold text-slate-900">{emp.name}</div>
                <div className="text-[9.5px] text-slate-500">
                  {emp.fatherName ? `S/D of ${emp.fatherName}` : ''}
                  {emp.designation ? ` • ${emp.designation}` : ''}
                </div>
              </td>
              <td className="py-2 px-2 border border-slate-200 font-mono-num text-[10px] whitespace-nowrap">
                {emp.mobile || emp.phone || '—'}
              </td>
              <td className="py-2 px-2 border border-slate-200 text-slate-600">{emp.education || '—'}</td>
              <td className="py-2 px-2 border border-slate-200 text-right font-mono-num font-semibold whitespace-nowrap">
                {fmt(emp.salary, cur)}
              </td>
              <td className="py-2 px-2 border border-slate-200 text-[10px] whitespace-nowrap">
                {emp.dateOfAppointment || '—'}
              </td>
              <td className="py-2 px-1.5 border border-slate-200 text-center text-[9.5px] font-bold uppercase">
                {emp.dateOfLeft ? 'Left' : 'Active'}
              </td>
            </tr>
          ))}
        </tbody>
      </table>

      <div className="mt-10 pt-4 border-t border-slate-200 flex items-center justify-between text-[10px] text-slate-400">
        <span>{settings.organizationName} • Official Staff Directory</span>
        <span>Printed on {printedAt}</span>
      </div>
    </div>
  );
};

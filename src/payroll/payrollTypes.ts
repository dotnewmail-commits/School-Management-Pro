export type SlipTemplate =
  | 'executive'
  | 'dual-2up'
  | 'modern-banner'
  | 'classic-ledger'
  | 'minimal';

export interface StaffMember {
  id: number; // Emp ID (supports manual or auto ID matching legacy .mdb)
  name: string;
  fatherName: string;
  phone: string;
  mobile: string;
  address: string;
  education: string;
  designation?: string;
  department?: string;
  salary: number; // Base monthly salary
  dateOfAppointment: string;
  dateOfLeft?: string; // Empty = Active
  cnicOrId?: string;
  notes?: string;
  photoDataUrl?: string; // Staff member picture
}

export interface MonthlyPayrollRow {
  id: string; // `${monthKey}-${empId}`
  month: string; // YYYY-MM (e.g., "2026-12")
  empId: number;
  totalDays: number;
  paidLeaves: number;
  unpaidLeaves: number;
  lateDays: number;
  increment: number;
  advance: number;
  others: number; // Other deductions
  dueAmount: number; // Previous due / manual payable adjustment
  status: 'pending' | 'paid';
  paidDate?: string;
  note?: string;
}

export interface PayrollSettings {
  organizationName: string; // Completely generic/customizable (never hardcoded)
  branchOrCampus: string;
  phone: string;
  address: string;
  currency: string;
  lateDaysPerAbsent: number; // e.g., 3 late days = 1 absent day deduction (0 = off)
  roundToNearest: number; // e.g., 1, 5, 10
  authorizedSignLabel: string;
  logoDataUrl: string;
  slipTemplate?: SlipTemplate;
  accentColor?: string;
}

export interface StaffPayrollDB {
  version: number;
  settings: PayrollSettings;
  employees: StaffMember[];
  monthlyRecords: MonthlyPayrollRow[];
}

export function getDaysInMonth(monthKey: string): number {
  const [y, m] = monthKey.split('-').map(Number);
  if (!y || !m) return 30;
  return new Date(y, m, 0).getDate();
}

export function currentMonthKey(): string {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
}

export function formatMonthLabel(monthKey: string): string {
  const [y, m] = monthKey.split('-').map(Number);
  if (!y || !m) return monthKey;
  return new Date(y, m - 1, 1).toLocaleDateString('en-US', { month: 'long', year: 'numeric' });
}

export function formatPrintTimestamp(date = new Date()): string {
  const d = date.toLocaleDateString('en-GB', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  });
  const t = date.toLocaleTimeString('en-US', {
    hour: '2-digit',
    minute: '2-digit',
  });
  return `${d}, ${t}`;
}

export function calculatePayrollRow(
  emp: StaffMember | undefined,
  row: MonthlyPayrollRow,
  settings: PayrollSettings
) {
  const baseSalary = emp ? Number(emp.salary) || 0 : 0;
  const grossSalary = baseSalary + (Number(row.increment) || 0);
  const totalDays = Math.max(1, Number(row.totalDays) || 30);
  const perDay = grossSalary / totalDays;
  const unpaidDays = Math.max(0, Number(row.unpaidLeaves) || 0);
  const lateDays = Math.max(0, Number(row.lateDays) || 0);
  const lateAbsentEquivalent =
    settings.lateDaysPerAbsent > 0 ? Math.floor(lateDays / settings.lateDaysPerAbsent) : 0;

  const leaveDeduction = Math.round(unpaidDays * perDay);
  const lateDeduction = Math.round(lateAbsentEquivalent * perDay);
  const advance = Math.max(0, Number(row.advance) || 0);
  const others = Math.max(0, Number(row.others) || 0);
  const dueAmount = Number(row.dueAmount) || 0;

  const totalDeductions = leaveDeduction + lateDeduction + advance + others;
  let netPayable = grossSalary - totalDeductions + dueAmount;
  if (settings.roundToNearest > 1) {
    netPayable = Math.round(netPayable / settings.roundToNearest) * settings.roundToNearest;
  } else {
    netPayable = Math.round(netPayable);
  }

  return {
    baseSalary,
    grossSalary,
    perDay,
    lateAbsentEquivalent,
    leaveDeduction,
    lateDeduction,
    advance,
    others,
    dueAmount,
    totalDeductions,
    netPayable,
  };
}

export function createSeedPayrollDB(): StaffPayrollDB {
  const month = currentMonthKey();
  const days = getDaysInMonth(month);
  return {
    version: 1,
    settings: {
      organizationName: 'Staff & Payroll Manager',
      branchOrCampus: 'Main Branch',
      phone: '+92 300 0000000',
      address: 'Enter your organization address in Payroll Settings',
      currency: 'Rs.',
      lateDaysPerAbsent: 3,
      roundToNearest: 1,
      authorizedSignLabel: 'Administrator / Principal',
      logoDataUrl: '',
      slipTemplate: 'dual-2up',
      accentColor: '#1E293B',
    },
    employees: [
      {
        id: 1,
        name: 'Muhammad Bilal',
        fatherName: 'Abdul Karim',
        phone: '',
        mobile: '0300-1234567',
        address: 'Model Town, Lahore',
        education: 'M.Sc',
        designation: 'Senior Coordinator',
        salary: 45000,
        dateOfAppointment: '2021-03-01',
      },
      {
        id: 2,
        name: 'Ayesha Siddiqui',
        fatherName: 'Tariq Siddiqui',
        phone: '',
        mobile: '0321-7654321',
        address: 'Gulberg III, Lahore',
        education: 'M.A English',
        designation: 'Teacher',
        salary: 38000,
        dateOfAppointment: '2022-08-15',
      },
      {
        id: 3,
        name: 'Imran Qureshi',
        fatherName: 'Rashid Qureshi',
        phone: '042-35881122',
        mobile: '0333-4455667',
        address: 'Faisal Town, Lahore',
        education: 'B.Com',
        designation: 'Accountant',
        salary: 35000,
        dateOfAppointment: '2020-01-10',
      },
      {
        id: 4,
        name: 'Zainab Noor',
        fatherName: 'Khalid Mehmood',
        phone: '',
        mobile: '0345-9988776',
        address: 'Johar Town, Lahore',
        education: 'B.Ed',
        designation: 'Teacher',
        salary: 30000,
        dateOfAppointment: '2023-09-01',
      },
      {
        id: 5,
        name: 'Salman Ahmed',
        fatherName: 'Nazir Ahmed',
        phone: '',
        mobile: '0301-2233445',
        address: 'Iqbal Town, Lahore',
        education: 'Matric',
        designation: 'Support Staff',
        salary: 22000,
        dateOfAppointment: '2019-06-05',
      },
    ],
    monthlyRecords: [
      {
        id: `${month}-1`,
        month,
        empId: 1,
        totalDays: days,
        paidLeaves: 1,
        unpaidLeaves: 0,
        lateDays: 1,
        increment: 2000,
        advance: 0,
        others: 0,
        dueAmount: 0,
        status: 'paid',
      },
      {
        id: `${month}-2`,
        month,
        empId: 2,
        totalDays: days,
        paidLeaves: 0,
        unpaidLeaves: 2,
        lateDays: 3,
        increment: 0,
        advance: 5000,
        others: 0,
        dueAmount: 0,
        status: 'pending',
      },
      {
        id: `${month}-3`,
        month,
        empId: 3,
        totalDays: days,
        paidLeaves: 1,
        unpaidLeaves: 0,
        lateDays: 0,
        increment: 0,
        advance: 0,
        others: 500,
        dueAmount: 0,
        status: 'pending',
      },
      {
        id: `${month}-4`,
        month,
        empId: 4,
        totalDays: days,
        paidLeaves: 0,
        unpaidLeaves: 1,
        lateDays: 0,
        increment: 0,
        advance: 0,
        others: 0,
        dueAmount: 1500,
        status: 'pending',
      },
      {
        id: `${month}-5`,
        month,
        empId: 5,
        totalDays: days,
        paidLeaves: 2,
        unpaidLeaves: 0,
        lateDays: 0,
        increment: 0,
        advance: 2000,
        others: 0,
        dueAmount: 0,
        status: 'pending',
      },
    ],
  };
}

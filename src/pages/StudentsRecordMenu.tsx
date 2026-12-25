import React, { useMemo, useState } from 'react';
import {
  Search,
  Settings,
  Users,
  Layers,
  UserPlus,
  Edit3,
  Camera,
  Printer,
  FileText,
  ListChecks,
  BarChart3,
  BookOpen,
  LogOut,
  HeartPulse,
  Phone,
  CreditCard,
  Gift,
  Calendar,
  BookMarked,
  Package,
  TrendingUp,
  UserCheck,
  Award,
  FileCheck2,
  ClipboardList,
  ScrollText,
  Mail,
  MessageSquare,
  FileSpreadsheet,
} from 'lucide-react';

interface StudentsRecordMenuProps {
  onNavigate: (tab: string) => void;
}

export const StudentsRecordMenu: React.FC<StudentsRecordMenuProps> = ({ onNavigate }) => {
  const [filter, setFilter] = useState('');
  const columns = [
    {
      title: 'Admissions & Registers',
      items: [
        { label: 'Define Form fields', icon: Settings, target: 'define-form-fields' },
        { label: 'Define Classes', icon: Users, target: 'define-classes' },
        { label: 'Define Section', icon: Layers, target: 'define-section' },
        { label: "Add Student's Record", icon: UserPlus, target: 'add-student-biodata' },
        { label: 'Edit Students Record', icon: Edit3, target: 'edit-student-biodata' },
        { label: 'Promote / Transfer Class', icon: TrendingUp, target: 'promote-students' },
        { label: 'Add/Edit Pictures', icon: Camera, target: 'student-pictures' },
        { label: 'Print Empty Forms', icon: Printer, target: 'print-empty-form' },
        { label: 'Print Filled Forms', icon: FileText, target: 'print-filled-form' },
        { label: 'List of Current Students', icon: ListChecks, target: 'list-current-students' },
        { label: 'Strength Statement', icon: BarChart3, target: 'strength-statement' },
        { label: 'Admission Register', icon: BookOpen, target: 'admission-register' },
        { label: 'Withdrawal Register', icon: LogOut, target: 'withdrawal-register' },
      ],
    },
    {
      title: 'Profiles, Books & Certificates',
      items: [
        { label: "Student's Medical History", icon: HeartPulse, target: 'student-medical' },
        { label: 'Print SIL/Phone directory', icon: Phone, target: 'phone-directory' },
        { label: "Student's ID Card", icon: CreditCard, target: 'student-id-cards' },
        { label: 'Students Birthday', icon: Gift, target: 'student-birthdays' },
        { label: 'Academic Calendar', icon: Calendar, target: 'academic-calendar' },
        { label: 'Make Books List', icon: BookMarked, target: 'make-books-list' },
        { label: 'Books Stock', icon: Package, target: 'library' },
        { label: 'Students Annual Statistics', icon: TrendingUp, target: 'annual-statistics' },
        { label: "Student's Profile", icon: UserCheck, target: 'student-profile' },
        { label: 'Character Certificate Type 1', icon: Award, target: 'certificates' },
        { label: 'Character Certificate Type 2', icon: Award, target: 'certificates' },
        { label: 'School Leaving Certificate', icon: FileCheck2, target: 'certificates' },
      ],
    },
    {
      title: 'Board, Letters & Certificates',
      items: [
        { label: 'Birth Certificate', icon: FileCheck2, target: 'certificates' },
        { label: 'Diploma', icon: Award, target: 'certificates' },
        { label: 'Certificate of Merit', icon: Award, target: 'certificates' },
        { label: 'Provisional Certificate', icon: FileCheck2, target: 'certificates' },
        { label: 'Add Registration SSC/HSSC', icon: ClipboardList, target: 'ssc-registration' },
        { label: 'Registration Proforma', icon: FileSpreadsheet, target: 'ssc-proforma' },
        { label: 'Print Institution Rules', icon: ScrollText, target: 'settings' },
        { label: 'Complaints Letter', icon: Mail, target: 'certificates' },
        { label: 'Thanking Letter', icon: MessageSquare, target: 'certificates' },
        { label: 'Letter Head', icon: FileText, target: 'certificates' },
      ],
    },
  ];

  const q = filter.trim().toLowerCase();
  const filteredColumns = useMemo(() => {
    if (!q) return columns;
    return columns
      .map((col) => ({
        ...col,
        items: col.items.filter((item) => item.label.toLowerCase().includes(q)),
      }))
      .filter((col) => col.items.length > 0);
  }, [q]);

  return (
    <div className="space-y-5 max-w-[1500px] mx-auto">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold text-slate-900">Student's Record — Module Directory</h1>
          <p className="text-xs text-slate-500">
            Manage student admissions, profiles, attendance registers, board registrations, and official certificates.
          </p>
        </div>
        <div className="relative w-full sm:w-72">
          <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            type="text"
            value={filter}
            onChange={(e) => setFilter(e.target.value)}
            placeholder="Filter student modules..."
            className="w-full pl-9 pr-3 py-2 text-xs sm:text-sm bg-white border border-slate-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-blue-500/30 focus:border-blue-500"
          />
        </div>
      </div>

      {filteredColumns.length === 0 ? (
        <div className="bg-white rounded-2xl border border-slate-200 p-8 text-center text-xs text-slate-500">
          No student modules match &ldquo;{filter}&rdquo;.
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-3 gap-5">
          {filteredColumns.map((col) => (
            <div key={col.title} className="bg-white rounded-2xl border border-slate-200 shadow-sm p-4 space-y-2">
              <div className="text-xs font-bold uppercase tracking-wider text-slate-400 px-2 pb-1 border-b border-slate-100">
                {col.title}
              </div>
              <div className="space-y-1">
                {col.items.map((item) => {
                  const Icon = item.icon;
                  return (
                    <button
                      key={item.label}
                      onClick={() => onNavigate(item.target)}
                      className="w-full flex items-center gap-3 px-3 py-2 rounded-xl text-sm text-slate-700 hover:bg-blue-50 hover:text-blue-700 transition text-left font-medium"
                    >
                      <Icon className="w-4 h-4 text-blue-600 shrink-0" />
                      <span>{item.label}</span>
                    </button>
                  );
                })}
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
};

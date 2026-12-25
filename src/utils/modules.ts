export interface ModuleEntry {
  id: string;
  label: string;
  category: 'Main' | "Student's Record" | "Institution's Account" | 'Operations';
  parentTab?: 'students-record' | 'institutions-account';
  shortcut?: string;
  windowAction?: 'bookpos' | 'feebill' | 'feecollection' | 'feedefaulters' | 'feeregister';
}

export const MODULE_REGISTRY: ModuleEntry[] = [
  // Main
  { id: 'dashboard', label: 'Dashboard (Home)', category: 'Main', shortcut: 'Alt+1' },
  { id: 'students-record', label: "Student's Record Directory", category: 'Main', shortcut: 'Alt+2' },
  { id: 'institutions-account', label: "Institution's Account Directory", category: 'Main', shortcut: 'Alt+3' },
  { id: 'attendance', label: 'Daily Attendance', category: 'Main', shortcut: 'Alt+4' },
  { id: 'exams', label: 'Examination Modules', category: 'Main', shortcut: 'Alt+5' },
  { id: 'timetable', label: 'Timetable & Scheduling', category: 'Main', shortcut: 'Alt+6' },
  { id: 'certificates', label: 'Certificates & Official Letters', category: 'Main', shortcut: 'Alt+7' },
  { id: 'book-pos', label: 'Book Selling POS & Khata', category: 'Main', shortcut: 'Alt+8', windowAction: 'bookpos' },
  { id: 'visitors', label: 'Administration & Visitors Log', category: 'Main' },
  { id: 'settings', label: 'Tools & Settings', category: 'Main', shortcut: 'Alt+9' },

  // Student's Record sub-modules
  { id: 'add-student-biodata', label: "Add Student's Record", category: "Student's Record", parentTab: 'students-record', shortcut: 'Alt+A' },
  { id: 'edit-student-biodata', label: 'Edit Students Record', category: "Student's Record", parentTab: 'students-record', shortcut: 'Alt+E' },
  { id: 'promote-students', label: 'Promote / Transfer Class (Bulk & Single)', category: "Student's Record", parentTab: 'students-record' },
  { id: 'student-pictures', label: 'Add / Edit Student Pictures', category: "Student's Record", parentTab: 'students-record', shortcut: 'Alt+P' },
  { id: 'list-current-students', label: 'List of Current Students', category: "Student's Record", parentTab: 'students-record', shortcut: 'Alt+L' },
  { id: 'strength-statement', label: 'Class Strength Statement', category: "Student's Record", parentTab: 'students-record' },
  { id: 'admission-register', label: 'Admission Register', category: "Student's Record", parentTab: 'students-record' },
  { id: 'withdrawal-register', label: 'Withdrawal Register', category: "Student's Record", parentTab: 'students-record' },
  { id: 'print-empty-form', label: 'Print Empty Admission Form', category: "Student's Record", parentTab: 'students-record' },
  { id: 'print-filled-form', label: 'Print Filled Admission Form', category: "Student's Record", parentTab: 'students-record' },
  { id: 'student-medical', label: "Student's Medical History", category: "Student's Record", parentTab: 'students-record' },
  { id: 'phone-directory', label: 'SIL / Phone Directory', category: "Student's Record", parentTab: 'students-record' },
  { id: 'student-id-cards', label: "Student's ID Cards", category: "Student's Record", parentTab: 'students-record' },
  { id: 'student-birthdays', label: 'Students Birthday List', category: "Student's Record", parentTab: 'students-record' },
  { id: 'academic-calendar', label: 'Academic Calendar', category: "Student's Record", parentTab: 'students-record' },
  { id: 'make-books-list', label: 'Make Books List', category: "Student's Record", parentTab: 'students-record' },
  { id: 'annual-statistics', label: 'Students Annual Statistics', category: "Student's Record", parentTab: 'students-record' },
  { id: 'student-profile', label: "Student's Profile", category: "Student's Record", parentTab: 'students-record' },
  { id: 'ssc-registration', label: 'SSC / HSSC Registration', category: "Student's Record", parentTab: 'students-record' },
  { id: 'ssc-proforma', label: 'Registration Proforma', category: "Student's Record", parentTab: 'students-record' },
  { id: 'define-form-fields', label: 'Define Form Fields', category: "Student's Record", parentTab: 'students-record' },
  { id: 'define-classes', label: 'Define Classes', category: "Student's Record", parentTab: 'students-record' },
  { id: 'define-section', label: 'Define Sections', category: "Student's Record", parentTab: 'students-record' },

  // Institution's Account sub-modules
  { id: 'define-fee', label: 'Define Fee Structure', category: "Institution's Account", parentTab: 'institutions-account' },
  { id: 'make-fee-bill', label: 'Set / Print Fee Bill', category: "Institution's Account", parentTab: 'institutions-account', shortcut: 'Alt+B', windowAction: 'feebill' },
  { id: 'fee-collection', label: 'Fee Collection', category: "Institution's Account", parentTab: 'institutions-account', shortcut: 'Alt+F', windowAction: 'feecollection' },
  { id: 'fee-defaulters', label: 'Fee Defaulters', category: "Institution's Account", parentTab: 'institutions-account', shortcut: 'Alt+D', windowAction: 'feedefaulters' },
  { id: 'fee-register', label: 'Fee Register & Ledgers', category: "Institution's Account", parentTab: 'institutions-account', shortcut: 'Alt+R', windowAction: 'feeregister' },

  // Operations
  { id: 'students', label: 'All Students Quick View', category: 'Operations' },
  { id: 'staff', label: 'Staff & Payroll', category: 'Operations' },
  { id: 'library', label: 'Library & Books Stock', category: 'Operations' },
];

export function getModuleMeta(tabId: string): ModuleEntry | undefined {
  return MODULE_REGISTRY.find((m) => m.id === tabId);
}

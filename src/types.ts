export interface SchoolSettings {
  id: number;
  school_name: string;
  session: string;
  address: string;
  phone: string;
  email: string;
  principal_name: string;
  currency: string;
  admin_name?: string;
  logo_data?: string;
  principal_sig_data?: string;
  accountant_sig_data?: string;
  stamp_data?: string;
  voucher_element_styles?: string;
  security_pin?: string;
}

export interface VoucherElementStyle {
  widthMm: number;
  heightMm: number;
  scalePct: number;
  opacity?: number;
  offsetXMm?: number;
  offsetYMm?: number;
  lockAspect?: boolean;
}

export type VoucherAssetField =
  | 'logo_data'
  | 'principal_sig_data'
  | 'accountant_sig_data'
  | 'stamp_data';

export type VoucherElementStylesConfig = Partial<Record<VoucherAssetField, VoucherElementStyle>>;

export interface ClassSection {
  id: number;
  class_name: string;
  section: string;
  class_teacher: string;
  monthly_fee: number;
}

export interface Student {
  id: number;
  admission_no: number;
  sr_no: number;
  name: string;
  father_name: string;
  mother_name: string;
  class_name: string;
  section: string;
  adm_class: string;
  gender: string;
  dob: string;
  age?: string;
  adm_date: string;
  reg_no?: string;
  form_no?: string;
  b_form_nic: string;
  father_nic?: string;
  email?: string;
  board_name?: string;
  level?: string;
  subject1?: string;
  subject2?: string;
  subject3?: string;
  subject4?: string;
  subject5?: string;
  subject6?: string;
  mobile: string;
  home_tel: string;
  mother_mobile: string;
  address: string;
  occupation: string;
  religion: string;
  caste: string;
  medium: string;
  group_name: string;
  family_no: string;
  session: string;
  status: string;
  monthly_fee: number;
  photo_path: string;
  notes: string;
}

export interface FeeTransaction {
  id: number;
  invoice_id: string;
  admission_no: number;
  student_name: string;
  father_name: string;
  class_name: string;
  section: string;
  mobile: string;
  amount: number;
  total: number;
  balance: number;
  payment_method: string;
  pay_date: string;
  paid_status: string;
  received_by: string;
  bank_name: string;
  cheque_no: string;
  note: string;
  bill_id?: number | null;
  bill_no?: string;
  set_ref?: string;
  month_name?: string;
  session?: string;
}

export interface FeeBill {
  id: number;
  admission_no: number;
  student_name: string;
  father_name: string;
  class_name: string;
  section: string;
  month_name: string;
  session: string;
  tuition_fee: number;
  other_charges: number;
  arrears: number;
  discount: number;
  total_amount: number;
  paid_amount: number;
  balance: number;
  issue_date: string;
  due_date: string;
  status: string;
}

export type VoucherTemplateId =
  | 'classic'
  | 'beacon_modern'
  | 'islamic_emerald'
  | 'british_international'
  | 'ib_royal';

export interface GoogleDriveBackupConfig {
  enabled: boolean;
  driveFolderPath: string;
  branchName: string;
  autoBackupOnClose: boolean;
  keepDays: number;
  lastBackupAt: string;
  lastBackupFile: string;
  lastBackupSize: number;
  lastStatus: string;
  lastError: string;
}

export interface GoogleOAuthState {
  configured: boolean;
  connected: boolean;
  accountId?: string;
  user: {
    id?: string;
    email: string;
    name?: string;
    picture?: string;
  } | null;
  schoolId?: string;
  schoolName?: string;
  branchName: string;
  driveFolderId?: string;
  driveFolderName?: string;
  localDataRoot?: string;
  firstLoginCompleted?: boolean;
  autoBackupOnClose: boolean;
  autoBackupIntervalMin?: number;
  allowedEmails: string;
  lastBackupAt: string;
  lastBackupFile: string;
  lastBackupSize: number;
  lastRestoreAt?: string;
  lastStatus: string;
  lastError: string;
  pendingCloudBackup?: boolean;
  offlineCredsConfigured?: boolean;
  deviceId?: string;
  dbVersion?: number;
  lastRemoteVersion?: number;
  lastSyncedRemoteTime?: string;
  blockedByNewerRemote?: boolean;
  backupHistory?: Array<{
    type: 'backup' | 'restore';
    at: string;
    fileName: string;
    sizeBytes?: number;
    dbVersion?: number;
    folderId?: string;
    folderName?: string;
    deviceName?: string;
  }>;
  authorizedDevices?: Array<{ deviceId: string; deviceName: string; lastSeenAt: string }>;
  savedAccounts?: Array<{
    accountId: string;
    email: string;
    name?: string;
    schoolId?: string;
    schoolName?: string;
    driveFolderId?: string;
    driveFolderName?: string;
    localDataRoot?: string;
    lastBackupAt?: string;
  }>;
}

export interface GoogleRemoteBackupInfo {
  id: string;
  name: string;
  size: number;
  modifiedTime: string;
  deviceName?: string;
  deviceId?: string;
}

export interface GoogleSessionLockInfo {
  deviceId?: string;
  deviceName?: string;
  userEmail?: string;
  branchName?: string;
  startedAt?: string;
  lastHeartbeatAt?: string;
}

export interface GoogleDriveBackupFile {
  id: string;
  name: string;
  size: number;
  modifiedTime: string;
}

export interface FeeBillSettings {
  bill_heading: string;
  secondary_bank_text: string;
  bottom_note: string;
  print_new_voucher: boolean;
  print_picture: boolean;
  print_family_no: boolean;
  auto_save: boolean;
  upload_copies: number;
  expiry_date: string;
  custom_months: string[];
  right_note_heading?: string;
  right_note_online?: string;
  right_note_branch?: string;
  right_note_bank?: string;
  right_note_campus?: string;
  voucher_template?: VoucherTemplateId;
  auto_generate_enabled?: boolean;
  auto_generate_day?: number;
  auto_due_day?: number;
}

export interface CombinedMonthBreakdownItem {
  bill_id: number | null;
  month_name: string;
  bill_no: string;
  tuition_fee: number;
  discount: number;
  other_charges: number;
  admission_fee: number;
  annual_exam_charges: number;
  annual_science_charges: number;
  extra_charges: number;
  own_net: number;
  opening_arrears: number;
  opening_source?: string;
  paid_amount: number;
  credit_applied?: number;
  arrears_transferred: number;
  closing_balance: number;
}

export interface CombinedReconciliationInfo {
  reliable: boolean;
  issues: string[];
  blockUnsafeCollection: boolean;
  expected_months?: string[];
  missing_months?: string[];
}

export interface FeeBillDetailedRow {
  bill_id: number | null;
  admission_no: number;
  name: string;
  father_name: string;
  class_name: string;
  section: string;
  level: string;
  mobile: string;
  whatsapp_no: string;
  b_form_nic: string;
  father_nic?: string;
  family_no: string;
  student_status: string;
  adm_date?: string;
  session: string;
  month_name: string;
  tuition_fee: number;
  discount: number;
  other_charges: number;
  admission_fee: number;
  annual_exam_charges: number;
  annual_science_charges: number;
  arrears: number;
  late_fee_fine: number;
  payable_before: number;
  payable_after: number;
  paid_amount: number;
  balance: number;
  issued_date: string;
  due_date: string;
  expiry_date: string;
  bill_no: string;
  fee_status: string;
  payment_status: string;
  credit_balance?: number;
  settlement_state?: 'CARRIED_FORWARD_OUT' | 'CARRIED_FORWARD_IN' | 'PARTIALLY_PAID' | 'SETTLED_LATER' | 'PAID_IN_FULL' | 'UNPAID';
  transfer_note?: string;
  settled_by_receipt_id?: string;
  settled_in_period?: string;
  arrears_from_month?: string;
  arrears_transferred?: number;
  combined_months?: CombinedMonthBreakdownItem[];
  receipt_no?: string;
  set_ref?: string;
  batch_ref?: string;
  reprint_mode?: 'reprint' | 'statement' | null;
  snapshot_version?: number;
  reconciliation?: CombinedReconciliationInfo;
}

export interface AttendanceRow {
  admission_no: number;
  name: string;
  father_name: string;
  class_name: string;
  section: string;
  status: string;
  remarks: string;
}

export interface StaffMember {
  id: number;
  code: number;
  name: string;
  father_name: string;
  designation: string;
  mobile: string;
  class_assigned: string;
  basic_salary: number;
  joining_date: string;
  status: string;
}

export interface ExamResult {
  id: number;
  admission_no: number;
  student_name: string;
  father_name: string;
  class_name: string;
  section: string;
  session: string;
  exam_name: string;
  subject: string;
  total_marks: number;
  obtained_marks: number;
  percentage: number;
  grade: string;
  position: string;
  exam_date: string;
}

export interface TimetableEntry {
  id: number;
  teacher_name: string;
  class_name: string;
  section: string;
  day_of_week: string;
  period_no: number;
  subject: string;
  time_slot: string;
}

export interface CertificateRecord {
  id: number;
  cert_no: string;
  admission_no: number;
  student_name: string;
  father_name: string;
  class_name: string;
  section: string;
  dob: string;
  reg_no: string;
  cert_type: string;
  issue_date: string;
  remarks: string;
  status: string;
}

export interface LibraryBook {
  id: number;
  title: string;
  author: string;
  class_level: string;
  total_copies: number;
  available_copies: number;
  price: number;
  remarks: string;
}

export interface BookIssue {
  id: number;
  book_id: number;
  book_title: string;
  admission_no: number;
  student_name: string;
  issue_date: string;
  due_date: string;
  return_date: string;
  status: string;
}

export interface VisitorRecord {
  id: number;
  visitor_name: string;
  phone: string;
  nic: string;
  visit_to: string;
  purpose: string;
  visit_date: string;
  time_in: string;
  time_out: string;
}

export interface ExpenseRecord {
  id: number;
  voucher_no: string;
  head_name: string;
  description: string;
  amount: number;
  expense_date: string;
  paid_to: string;
  payment_method: string;
}

declare global {
  interface Window {
    api: {
      dashboardStats: () => Promise<any>;
      getSettings: () => Promise<SchoolSettings>;
      updateSettings: (data: Partial<SchoolSettings>) => Promise<any>;
      listClasses: () => Promise<ClassSection[]>;
      addClass: (data: Partial<ClassSection>) => Promise<any>;
      deleteClass: (id: number) => Promise<any>;
      listStudents: (filters?: any) => Promise<Student[]>;
      nextAdmNo: () => Promise<number>;
      getStudentMeta: () => Promise<{ totalStudents: number; lastAdmNo: number }>;
      findStudentByField: (payload: { field: string; value: string }) => Promise<Student[]>;
      createStudent: (data: Partial<Student>) => Promise<any>;
      updateStudent: (data: Partial<Student>) => Promise<any>;
      saveStudentPhoto: (payload: { admission_no: number; dataUrl: string }) => Promise<{ photo_path: string }>;
      deleteStudent: (id: number) => Promise<any>;
      promoteStudents: (payload: {
        admission_nos: number[];
        target_class: string;
        target_section: string;
        target_session?: string;
        from_session?: string;
        first_month?: string;
        update_fee_from_define?: boolean;
        carry_arrears?: boolean;
        mark_passed_out?: boolean;
      }) => Promise<{ updated: number; carriedCount: number }>;
      listTransactions: (filters?: any) => Promise<FeeTransaction[]>;
      listBills: (filters?: any) => Promise<FeeBill[]>;
      collectFee: (tx: any) => Promise<any>;
      deleteTransaction: (id: number) => Promise<{ deleted: number }>;
      generateMonthlyBills: (payload: { month_name: string; default_fee: number }) => Promise<{ created: number }>;
      getAttendanceByClassDate: (payload: { class_name: string; section: string; att_date: string }) => Promise<AttendanceRow[]>;
      saveAttendanceBatch: (payload: { att_date: string; records: AttendanceRow[] }) => Promise<any>;
      listStaff: () => Promise<StaffMember[]>;
      createStaff: (data: Partial<StaffMember>) => Promise<any>;
      deleteStaff: (id: number) => Promise<any>;
      listExams: (filters?: any) => Promise<ExamResult[]>;
      addExamResult: (data: Partial<ExamResult>) => Promise<any>;
      deleteExamResult: (id: number) => Promise<any>;
      listTimetable: () => Promise<TimetableEntry[]>;
      addTimetable: (data: Partial<TimetableEntry>) => Promise<any>;
      deleteTimetable: (id: number) => Promise<any>;
      listCertificates: (search?: string) => Promise<CertificateRecord[]>;
      issueCertificate: (data: Partial<CertificateRecord>) => Promise<any>;
      listBooks: () => Promise<LibraryBook[]>;
      addBook: (data: Partial<LibraryBook>) => Promise<any>;
      listBookIssues: () => Promise<BookIssue[]>;
      issueBook: (data: any) => Promise<any>;
      returnBook: (payload: { issue_id: number; book_id: number }) => Promise<any>;
      listVisitors: () => Promise<VisitorRecord[]>;
      addVisitor: (data: Partial<VisitorRecord>) => Promise<any>;
      checkoutVisitor: (id: number) => Promise<any>;
      listCashHeads: () => Promise<{ id: number; head_name: string; category: string }[]>;
      listExpenses: () => Promise<ExpenseRecord[]>;
      addExpense: (data: Partial<ExpenseRecord>) => Promise<any>;
      reimportDbf: () => Promise<any>;
      getPrinters: () => Promise<{ name: string; displayName: string; description: string; status: number; isDefault: boolean }[]>;
      printPage: (options?: {
        title?: string;
        paperSize?: string;
        pageSize?: 'A4' | 'Legal';
        landscape?: boolean;
        silent?: boolean;
        deviceName?: string;
        printBackground?: boolean;
        scaleFactor?: number;
        noMargin?: boolean;
        cacheKey?: string;
        usePdfBackend?: boolean;
        forceNativeDialog?: boolean;
        outPath?: string;
        margins?: { marginType?: 'default' | 'none' | 'printableArea' | 'custom' };
      }) => Promise<{ ok: boolean; unavailable?: boolean; canceled?: boolean; filePath?: string; cached?: boolean; renderMs?: number; usedPdfBackend?: boolean; error?: string }>;
      preparePdfCache: (payload?: { paperSize?: string; pageSize?: 'A4' | 'Legal'; landscape?: boolean; noMargin?: boolean; cacheKey?: string }) => Promise<{ ok: boolean; cached?: boolean; renderMs?: number; bytes?: number; error?: string }>;
      clearPdfCache: () => Promise<{ ok: boolean }>;
      savePdf: (payload?: { title?: string; paperSize?: string; noMargin?: boolean; cacheKey?: string }) => Promise<{ canceled: boolean; filePath?: string; browserPrint?: boolean; cached?: boolean; renderMs?: number }>;
      exportPdfForWhatsApp: (payload?: { title?: string; paperSize?: string; noMargin?: boolean; cacheKey?: string; phone?: string; text?: string; openExternal?: boolean }) => Promise<{ ok: boolean; filePath?: string; waWebUrl?: string; waExternalUrl?: string; browserFallback?: boolean; cached?: boolean; renderMs?: number }>;
      getFormFields: () => Promise<{ config: any; rows: any[] }>;
      saveFormFields: (payload: { config: any; rows: any[] }) => Promise<any>;
      getMedicalHistory: (admNo: number) => Promise<any>;
      saveMedicalHistory: (data: any) => Promise<any>;
      listCalendar: () => Promise<any[]>;
      addCalendar: (data: any) => Promise<any>;
      deleteCalendar: (id: number) => Promise<any>;
      listClassBooks: (filters?: any) => Promise<any[]>;
      addClassBook: (data: any) => Promise<any>;
      deleteClassBook: (id: number) => Promise<any>;
      listPosSales: () => Promise<any[]>;
      listUdharPayments: () => Promise<any[]>;
      createPosSale: (sale: any) => Promise<any>;
      payPosUdhar: (payload: { sale_id: number; amount: number; note?: string }) => Promise<any>;
      openBookPosWindow: () => Promise<any>;
      openModuleWindow: (payload: { mode: string; title?: string }) => Promise<any>;
      openFeeBillWindow: () => Promise<any>;
      getDefineFee: () => Promise<{ config: any; rows: any[] }>;
      saveDefineFee: (payload: { config: any; rows: any[] }) => Promise<any>;
      getFeeBillSettings: () => Promise<FeeBillSettings>;
      saveFeeBillSettings: (cfg: Partial<FeeBillSettings>) => Promise<any>;
      getModuleStore: (key: string) => Promise<any>;
      setModuleStore: (payload: { key: string; data: any }) => Promise<{ ok: boolean }>;
      listFeeBillsDetailed: (payload: { month_name: string; session?: string; include_left?: boolean }) => Promise<FeeBillDetailedRow[]>;
      saveFeeBillsBatch: (payload: { month_name: string; session: string; rows: FeeBillDetailedRow[] }) => Promise<{ saved: number }>;
      getFeePaymentHistory: (payload: { admission_no: number; session?: string }) => Promise<{ month: string; short: string; total: number; arrears?: number; paid: number; balance: number; status: string; pay_date?: string; payments?: { amount: number; date: string }[] }[]>;
      getFeePaymentHistoryBatch: (payload: { admission_nos: number[]; session?: string }) => Promise<Record<number, { month: string; short: string; total: number; arrears?: number; paid: number; balance: number; status: string; pay_date?: string; payments?: { amount: number; date: string }[] }[]>>;
      makeNewMonthTerm: (payload: { month_name: string; session: string; issue_date?: string; due_date?: string; expiry_date?: string; copy_from_month?: string; carry_arrears?: boolean; use_define_fee?: boolean }) => Promise<{ created: number; skipped?: number; month_name: string }>;
      redoMonthTerm: (payload: { month_name: string; session: string; issue_date?: string; due_date?: string; expiry_date?: string; copy_from_month?: string; carry_arrears?: boolean; use_define_fee?: boolean }) => Promise<{ created: number; skipped?: number; deletedUnpaid?: number; preservedPaid?: number; month_name: string }>;
      revertMonthTerm: (payload: { month_name: string; session: string }) => Promise<{ ok: boolean; month_name: string; deletedUnpaid: number; preservedPaid: number }>;
      makeBulkAdvanceMonths: (payload: { reference_month: string; months_count: 2 | 3; session: string; issue_date: string; due_date: string; expiry_date?: string; carry_arrears?: boolean; use_define_fee?: boolean; allow_shorter_range?: boolean }) => Promise<{ ok: boolean; reference_month: string; session: string; generated_months: string[]; created_total: number; skipped_total: number; per_month: { month_name: string; created: number; skipped: number }[] }>;
      generateMissingBills: (payload: { month_name: string; session: string; issue_date?: string; due_date?: string; expiry_date?: string; include_withdrawn?: boolean }) => Promise<{ created: number; skipped: number; month_name: string; generation_id: string }>;
      previewUndoGeneration: (payload: { month_name: string; session: string; scope_type?: string; admission_no?: number; admission_nos?: number[]; class_name?: string; section?: string; family_no?: string; generation_id?: string }) => Promise<any>;
      executeUndoGeneration: (payload: { month_name: string; session: string; scope_type?: string; admission_no?: number; admission_nos?: number[]; class_name?: string; section?: string; family_no?: string; generation_id?: string; reason?: string; actor_id?: string; pause_auto_generation?: boolean }) => Promise<{ ok: boolean; generation_id: string; withdrawn_count: number; protected_count: number; paused: boolean }>;
      resumeAutoGeneration: (payload: { session: string; month_name: string; scope_type?: string }) => Promise<{ ok: boolean }>;
      previewRebuildFeeBills: (payload: any) => Promise<any>;
      executeRebuildFeeBills: (payload: any) => Promise<any>;
      recalculatePreviousArrears: (payload: any) => Promise<any>;
      getMonthStatuses: (payload: { session: string }) => Promise<{ month_name: string; status: string; color: string; generated_at: string; students: number; paid: number; partial: number; unpaid: number; missing: number; paused: boolean; pause_reason: string }[]>;
      getGenerationHistory: (payload?: { session?: string; month_name?: string; operator?: string }) => Promise<any[]>;
      getBillVersionsForMonth: (payload: { session?: string; month_name?: string; generation_id?: string }) => Promise<any[]>;
      restoreGenerationVersion: (payload: { generation_id: string; session?: string; month_name?: string; reason?: string; actor_id?: string }) => Promise<{ ok: boolean; generation_id: string; restored: number; skipped_protected: number }>;
      validateBillForPayment: (payload: { bill_id?: number; bill_no?: string; admission_no?: number; month_name?: string; session?: string }) => Promise<{ ok: boolean; obsolete: boolean; error?: string; replacement_bill?: any }>;
      runFinancialHealthCheck: (payload?: { session?: string }) => Promise<{
        checkedAt: string;
        session: string;
        overallStatus: 'GREEN' | 'AMBER' | 'RED';
        redCount: number;
        amberCount: number;
        summary: {
          totalActiveBills: number;
          totalBilled: number;
          totalPaidOnBills: number;
          totalOutstanding: number;
          totalActiveReceipts: number;
          totalCollectedTx: number;
          cashCollectedTx: number;
        };
        issues: {
          severity: 'RED' | 'AMBER';
          module: string;
          recordRef: string;
          expectedAmount: number;
          actualAmount: number;
          difference: number;
          reason: string;
          recommendedAction: string;
        }[];
      }>;
      renderHtmlPdf: (payload: { html: string; pageSize?: 'A4' | 'Legal'; landscape?: boolean; noMargin?: boolean; outPath?: string }) => Promise<{ ok: boolean; filePath?: string; bytes: number }>;
      waGetTemplates: () => Promise<{ id: number; code: string; language: string; title: string; body: string }[]>;
      waSaveTemplate: (payload: { code: string; language: string; title: string; body: string }) => Promise<{ ok: boolean }>;
      waValidatePhone: (payload: { phone: string }) => Promise<{ valid: boolean; status: string; normalized: string; error: string }>;
      waEnqueueBatch: (payload: { items: any[]; actorId?: string }) => Promise<{ ok: boolean; queued: number; skippedDuplicates: number; invalidNumbers: number; queuedIds: number[] }>;
      waUpdateQueueItem: (payload: { id: number; status: string; error_message?: string; message_ref?: string; pdf_path?: string; actor_id?: string }) => Promise<{ ok: boolean }>;
      waControlQueue: (payload: { action: string; ids?: number[] }) => Promise<{ ok: boolean }>;
      waListQueue: (payload?: { status?: string }) => Promise<any[]>;
      waListHistory: (payload?: { class_name?: string; section?: string; doc_type?: string; status?: string; student?: string }) => Promise<any[]>;
      waGetConnectionStatus: () => Promise<{ status: string; ready: boolean }>;
      waAttachPdf: (payload: { filePath: string }) => Promise<{ ok: boolean; attached?: boolean; filePath?: string; status?: string; error?: string }>;
      getPrevMonthBalances: (payload: { prev_month: string; session?: string }) => Promise<Record<number, number>>;
      linkFamilySiblings: (payload: { family_no?: string; admission_nos?: number[]; unlink_admission_nos?: number[] }) => Promise<{ family_no: string; linked: number; unlinked: number }>;
      autoLinkSiblings: () => Promise<{ groupsLinked: number; studentsUpdated: number }>;
      getFamilyFeeReport: (payload: { family_no?: string; father_nic?: string; admission_no?: number; session?: string }) => Promise<any>;
      lookupFamilyDues: (payload: { family_no?: string; father_nic?: string; admission_no?: number; month_name?: string; session?: string }) => Promise<{
        found: boolean;
        family_no: string;
        father_name: string;
        father_nic: string;
        mobile: string;
        month_name: string;
        session: string;
        children: {
          admission_no: number;
          name: string;
          father_name: string;
          class_name: string;
          section: string;
          bill_id: number | null;
          bill_no: string;
          tuition_fee: number;
          discount: number;
          arrears: number;
          late_fee_fine: number;
          total_amount: number;
          paid_amount: number;
          due_amount: number;
          status: string;
          issued_date: string;
          due_date: string;
        }[];
        family_total_due: number;
        family_total_billed: number;
        family_total_paid: number;
      }>;
      collectFamilyPayment: (payload: {
        family_no?: string;
        father_nic?: string;
        admission_no?: number;
        month_name: string;
        session: string;
        amount: number;
        pay_date: string;
        payment_method: string;
        bank_name?: string;
        cheque_no?: string;
        note?: string;
        received_by?: string;
        idempotency_key?: string;
        allocations?: { admission_no: number; amount: number }[];
      }) => Promise<{ ok: boolean; idempotent: boolean; receipt: any }>;
      reverseReceipt: (payload: { id: number; reason?: string; actor_id?: string }) => Promise<{ reversed: number; reversal_invoice: string; reopened_transfers: number }>;
      editReceipt: (payload: { id: number; amount: number; payment_method?: string; pay_date?: string; note?: string; reason?: string; actor_id?: string }) => Promise<{ edited: number; transaction: any; balance: number }>;
      getReconciliationSummary: (payload?: { session?: string; month_name?: string }) => Promise<any>;
      getStudentKhata: (payload: { admission_no: number; session?: string }) => Promise<any>;
      previewSetFeeBill: (payload: {
        start_month: string;
        end_month: string;
        session: string;
        issue_date?: string;
        due_date?: string;
        expiry_date?: string;
        carry_arrears?: boolean;
        use_define_fee?: boolean;
        campus_id?: string;
      }) => Promise<any>;
      generateSetFeeBill: (payload: {
        start_month: string;
        end_month: string;
        session: string;
        issue_date: string;
        due_date: string;
        expiry_date?: string;
        carry_arrears?: boolean;
        use_define_fee?: boolean;
        campus_id?: string;
        actor_id?: string;
      }) => Promise<any>;
      findVoucherSets: (payload: {
        query?: string;
        session?: string;
        campus_id?: string;
        class_name?: string;
        section?: string;
        batch_ref?: string;
        admission_no?: number;
        family_no?: string;
        father_nic?: string;
      }) => Promise<any[]>;
      getVoucherSetDetail: (payload: { set_ref: string; session?: string; campus_id?: string }) => Promise<any>;
      previewSetAllocation: (payload: { set_ref: string; amount: number; session?: string; campus_id?: string }) => Promise<any>;
      collectSetPayment: (payload: {
        set_ref: string;
        amount: number;
        pay_date: string;
        payment_method: string;
        bank_name?: string;
        cheque_no?: string;
        note?: string;
        received_by?: string;
        idempotency_key?: string;
        allow_credit_overpay?: boolean;
        session?: string;
        campus_id?: string;
      }) => Promise<any>;
      collectFamilySetPayment: (payload: {
        family_no?: string;
        father_nic?: string;
        admission_no?: number;
        months: string[];
        session: string;
        amount: number;
        pay_date: string;
        payment_method: string;
        bank_name?: string;
        cheque_no?: string;
        note?: string;
        received_by?: string;
        idempotency_key?: string;
        allocations?: { admission_no: number; set_ref?: string; amount: number }[];
        campus_id?: string;
      }) => Promise<any>;
      getStudentVoucherSets: (payload: { admission_no: number; session?: string }) => Promise<any[]>;
      issuePdfDocument: (payload: { doc_type: string; admission_no?: number; month_name?: string; session?: string; payload?: any; actor_id?: string; preview_only?: boolean }) => Promise<{ doc_id: string; version: number; status: string; verification_hash: string; generated_at: string; superseded_previous_id: string | null; is_reprint?: boolean; is_revised?: boolean; revision_note?: string }>;
      logPdfCirculation: (payload: { doc_id: string; event_type: string; actor_id?: string }) => Promise<{ ok: boolean }>;
      getSscRegistration: (admNo: number) => Promise<any>;
      saveSscRegistration: (data: any) => Promise<any>;
      wipeAllData: (payload: { pin: string }) => Promise<{ wiped: boolean }>;
      getAppVersion: () => Promise<{ version: string; isPackaged: boolean; updateState?: any }>;
      checkForUpdates: () => Promise<{ status: string; version: string; latestVersion?: string; progress?: number; transferredBytes?: number; totalBytes?: number; remainingBytes?: number; bytesPerSecond?: number; autoUpdateEnabled?: boolean; message?: string }>;
      installUpdate: () => Promise<{ ok: boolean }>;
      setAutoUpdate: (enabled: boolean) => Promise<any>;
      notifyOnline: () => Promise<any>;
      onUpdateState: (cb: (state: any) => void) => () => void;
      getInfinityConfig: () => Promise<any>;
      saveInfinityConfig: (cfg: any) => Promise<any>;
      deployInfinitySync: (cfg?: any) => Promise<{ ok: boolean; studentCount: number; lastSyncedAt: string; config: any }>;
      pullInfinityAttendance: (cfg?: any) => Promise<{ ok: boolean; imported: number; message: string }>;
      getDataFolder: () => Promise<{ dataRoot: string; dbPath: string; dailyDir: string; isCustom: boolean }>;
      chooseDataFolder: () => Promise<{ canceled?: boolean; dataRoot?: string; dbPath?: string; dailyDir?: string; dailyPath?: string; isCustom?: boolean }>;
      backupNow: () => Promise<{ ok: boolean; error?: string; dbPath?: string; dailyDir?: string; dailyPath?: string; health?: any }>;
      getBackupHealth: () => Promise<{
        local: {
          lastStatus: 'ok' | 'error' | 'never';
          lastAttemptAt: string;
          lastSuccessAt: string;
          lastError: string;
          lastBackupFile: string;
          lastBackupSize: number;
          lastRestoreTest: {
            status: 'pass' | 'fail' | 'never';
            testedAt: string;
            backupFile: string;
            backupModifiedAt: string;
            sizeBytes: number;
            tableCount: number;
            integrityOk: boolean;
            coreTablesFound: string[];
            rowCounts: Record<string, number>;
            error: string;
          };
        };
        gdrive: GoogleDriveBackupConfig;
      }>;
      runSafeRestoreTest: (payload?: { backupFilePath?: string }) => Promise<{ ok: boolean; result: any; health: any }>;
      backupToWhatsApp: () => Promise<{ ok: boolean; filePath?: string; waWebUrl?: string }>;
      backupToGmail: () => Promise<{ ok: boolean; filePath?: string }>;
      getGoogleDriveBackup: () => Promise<{ config: GoogleDriveBackupConfig; detectedDrives: string[] }>;
      saveGoogleDriveBackupConfig: (partial: Partial<GoogleDriveBackupConfig>) => Promise<{ ok: boolean; config: GoogleDriveBackupConfig; detectedDrives: string[] }>;
      chooseGoogleDriveFolder: () => Promise<{ canceled?: boolean; config?: GoogleDriveBackupConfig; detectedDrives?: string[] }>;
      backupToGoogleDrive: () => Promise<{ ok: boolean; filePath?: string; latestPath?: string; sizeBytes?: number; error?: string; config?: GoogleDriveBackupConfig }>;
      openGoogleDriveFolder: () => Promise<{ ok: boolean; opened: 'folder' | 'web' }>;
      restoreFromGoogleDrive: () => Promise<{ canceled?: boolean; ok?: boolean; restoredFrom?: string }>;
      googleAuthGetState: () => Promise<GoogleOAuthState>;
      googleSignIn: (purpose?: 'login' | 'backup') => Promise<{ ok: boolean; isFirstTimeAccount?: boolean; state: GoogleOAuthState; switchedDataRoot?: string; needsDataFolderSelection?: boolean }>;
      googleSignOut: () => Promise<GoogleOAuthState>;
      googleAuthSaveConfig: (partial: Partial<Pick<GoogleOAuthState, 'branchName' | 'schoolName' | 'autoBackupOnClose' | 'autoBackupIntervalMin' | 'allowedEmails' | 'offlineCredsConfigured'>>) => Promise<GoogleOAuthState>;
      googleDriveBackupNow: (opts?: { forceOverwrite?: boolean }) => Promise<{ ok: boolean; conflict?: boolean; folderError?: any; remote?: GoogleRemoteBackupInfo; localVersion?: number; fileName?: string; latestName?: string; sizeBytes?: number; error?: string; state?: GoogleOAuthState }>;
      googleDriveListBackups: (folderId?: string) => Promise<GoogleDriveBackupFile[]>;
      googleDriveRestoreBackup: (payload: string | { fileId?: string; folderId?: string }) => Promise<{ ok: boolean; restoredFile?: string; dbPath?: string; state?: GoogleOAuthState }>;
      googleListDriveFolders: (search?: string) => Promise<Array<{ id: string; name: string; modifiedTime?: string }>>;
      googleCreateDriveFolder: (folderName?: string) => Promise<{ id: string; name: string }>;
      googleVerifyDriveFolder: (folderId?: string) => Promise<{ ok: boolean; reason?: string; confirmedDeleted?: boolean; transient?: boolean; folderId?: string; folderName?: string; message?: string; manifest?: any }>;
      googleRegisterDriveFolder: (payload: { folderId: string; folderName?: string; schoolName?: string; schoolId?: string; confirmCopy?: boolean }) => Promise<{ ok: boolean; state: GoogleOAuthState }>;
      googleDiscoverBackups: () => Promise<Array<{ folderId: string; folderName: string; schoolId: string; schoolName: string; dbVersion: number; modifiedTime: string; latestFile?: any }>>;
      googleStartNewSchoolDb: (payload?: { schoolName?: string; schoolId?: string }) => Promise<{ ok: boolean; dataRoot: string; state: GoogleOAuthState }>;
      googleOpenDriveFolderUrl: (folderId?: string) => Promise<{ ok: boolean }>;
      googleCheckNewerRemote: () => Promise<{ hasNewer: boolean; remote?: GoogleRemoteBackupInfo; state?: GoogleOAuthState }>;
      googleAcquireSessionLock: (opts?: { force?: boolean }) => Promise<{ ok: boolean; lockedByOther?: boolean; offline?: boolean; skipped?: boolean; lock?: GoogleSessionLockInfo; error?: string }>;
      googleHeartbeatSessionLock: () => Promise<{ ok: boolean; takenOver?: boolean; offline?: boolean; skipped?: boolean; lock?: GoogleSessionLockInfo; error?: string }>;
      googleReleaseSessionLock: () => Promise<{ ok: boolean; skipped?: boolean; offline?: boolean; error?: string }>;
      onGoogleDriveSyncStatus: (cb: (payload: { status: 'syncing' | 'closing-upload' | 'synced' | 'error'; error?: string; sizeBytes?: number; fileName?: string }) => void) => () => void;
      onGoogleNewerBackup: (cb: (remote: GoogleRemoteBackupInfo) => void) => () => void;
      onGoogleFolderHealth: (cb: (health: { ok: boolean; reason?: string; confirmedDeleted?: boolean; transient?: boolean; message?: string; folderName?: string }) => void) => () => void;
      restoreBackup: () => Promise<{ canceled?: boolean; ok?: boolean; restoredFrom?: string }>;
      restoreBackupBuffer: (payload: { base64: string; fileName?: string }) => Promise<{ ok: boolean }>;
      getExamSubjects: (payload: { session?: string; class_name?: string; section?: string; group_name?: string }) => Promise<any[]>;
      saveExamSubjects: (payload: { session?: string; class_name?: string; section?: string; group_name?: string; rows: any[] }) => Promise<{ saved: number }>;
      getExamRemarks: () => Promise<any[]>;
      saveExamRemarks: (rows: any[]) => Promise<{ saved: number }>;
      getExamGrading: () => Promise<any[]>;
      saveExamGrading: (rows: any[]) => Promise<{ saved: number }>;
      getExamDatesheet: (payload: { session?: string; class_name?: string; section?: string; group_name?: string; term_name?: string }) => Promise<{ rows: any[]; note: string; apply_all_classes: boolean; rolls: Record<number, string> }>;
      saveExamDatesheet: (payload: { session?: string; class_name?: string; section?: string; group_name?: string; term_name?: string; rows: any[]; note?: string; apply_all_classes?: boolean; rolls?: Record<number, string> }) => Promise<{ saved: number }>;
      listAllExamDatesheets: (payload: { session?: string; term_name?: string }) => Promise<any[]>;
      getExamMarksGrid: (payload: { session?: string; exam_name?: string; class_name?: string; section?: string }) => Promise<any[]>;
      saveExamMarksGrid: (payload: { session?: string; exam_name?: string; entries: any[] }) => Promise<{ saved: number }>;
      getAllSessionExamMarks: (payload: { session?: string; class_name?: string; section?: string }) => Promise<any[]>;
      getConductAssessment: (payload: { session?: string; admission_no: number }) => Promise<any>;
      saveConductAssessment: (payload: { session?: string; admission_no: number; scores: Record<string, number>; total_obtained: number; position_in_class?: string }) => Promise<{ saved: number }>;
      getMonthlyStudentAttendance: (payload: { session?: string; month_name?: string; class_name?: string; section?: string }) => Promise<{ students: any[]; marks: Record<number, Record<number, string>> }>;
      saveMonthlyStudentAttendance: (payload: { session?: string; month_name?: string; entries: any[] }) => Promise<{ saved: number }>;
      getMonthlyStaffAttendance: (payload: { session?: string; month_name?: string; designation?: string }) => Promise<{ staff: any[]; marks: Record<number, Record<number, string>> }>;
      saveMonthlyStaffAttendance: (payload: { session?: string; month_name?: string; entries: any[] }) => Promise<{ saved: number }>;
    };
  }
}

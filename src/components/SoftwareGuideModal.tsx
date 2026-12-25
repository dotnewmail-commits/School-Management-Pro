import React, { useState } from 'react';
import {
  Award,
  BookOpen,
  CalendarCheck,
  ChevronLeft,
  ChevronRight,
  Compass,
  CreditCard,
  FileSpreadsheet,
  GraduationCap,
  HelpCircle,
  Settings as SettingsIcon,
  ShieldCheck,
  TrendingUp,
  UserPlus,
  X,
} from 'lucide-react';

export interface GuideStep {
  title: string;
  description: string;
  targetTab?: string;
  targetLabel?: string;
  highlightText?: string;
  tip?: string;
}

export interface GuideTopic {
  id: string;
  title: string;
  subtitle: string;
  icon: any;
  color: string;
  steps: GuideStep[];
}

export const GUIDE_TOPICS: GuideTopic[] = [
  {
    id: 'setup',
    title: '1. Initial Setup & Session',
    subtitle: 'School logo, session, classes & fee rates',
    icon: SettingsIcon,
    color: 'text-slate-700 bg-slate-100 border-slate-200',
    steps: [
      {
        title: 'Set School Profile, Logo & Signatures',
        description: 'Open Settings to enter your School Name, Address, Phone, Principal Name, and upload your School Logo, Stamp, and Signatures. These appear on all vouchers, certificates, and reports.',
        targetTab: 'settings',
        targetLabel: 'Open Settings',
        highlightText: 'School Profile',
      },
      {
        title: 'Set Active Academic Session',
        description: 'At the top of Settings, pick your active session (e.g. 2026-2027) and click Apply Session. This updates the entire software.',
        targetTab: 'settings',
        targetLabel: 'Open Session Settings',
        highlightText: 'Academic Session',
      },
      {
        title: 'Define Classes & Fee Structure',
        description: 'Create your classes and sections, then open Define Fee to set the monthly Tuition Fee, Admission Fee, Annual Charges, and Late Fee Fine per class.',
        targetTab: 'define-fee',
        targetLabel: 'Open Define Fee',
        highlightText: 'Save',
      },
    ],
  },
  {
    id: 'admission',
    title: '2. Admission & Sibling Linking',
    subtitle: 'Admit students & link brothers/sisters',
    icon: UserPlus,
    color: 'text-blue-700 bg-blue-50 border-blue-200',
    steps: [
      {
        title: 'Add New Student Record',
        description: 'Open Add Student (or press Alt+A). Fill in Student Name, Class, Section, Admission Date, and Father CNIC.',
        targetTab: 'add-student-biodata',
        targetLabel: 'Open Add Student',
        highlightText: 'Save Record',
        tip: 'Your draft is auto-saved if you switch tabs accidentally.',
      },
      {
        title: 'Link Siblings (Family System)',
        description: 'If a brother or sister already studies in the school, click Link Sibling (or enter Father CNIC). Only Parent/Guardian details and Family No. are auto-filled—never the previous child’s name or class.',
        targetTab: 'add-student-biodata',
        targetLabel: 'Try Sibling Linker',
        highlightText: 'Link Sibling',
      },
      {
        title: 'Upload Student Photos',
        description: 'Use Add/Edit Pictures (Alt+P) to attach student photos for ID Cards and Admission Forms.',
        targetTab: 'student-pictures',
        targetLabel: 'Open Student Pictures',
        highlightText: 'Student Pictures',
      },
    ],
  },
  {
    id: 'feebills',
    title: '3. Monthly Fee Bills & Vouchers',
    subtitle: 'Generate vouchers, arrears & print PDFs',
    icon: FileSpreadsheet,
    color: 'text-emerald-700 bg-emerald-50 border-emerald-200',
    steps: [
      {
        title: 'Open Set / Print Fee Bill',
        description: 'Go to Institutions Account → Make Fee Bill (or press Alt+B). Edit any student’s tuition, discount, admission fee, or charges directly in the grid.',
        targetTab: 'make-fee-bill',
        targetLabel: 'Open Make Fee Bill',
        highlightText: 'Edit',
      },
      {
        title: 'Generate New Month (Manual or Auto)',
        description: 'Click "Make New Month / Term..." to pick Previous Month, New Month, Issued Date, and Due Date. Unpaid balances from the previous month automatically carry forward into Arrears! You can also enable Auto-Generate on a chosen day (1–28) every month.',
        targetTab: 'make-fee-bill',
        targetLabel: 'Open Make Fee Bill',
        highlightText: 'Make New Month',
      },
      {
        title: 'Print Vouchers or Family Reports',
        description: 'Right-click any student row for quick actions (Pay Fee, Single History PDF, Family PDF), or use Bulk Print to print Bank 3-Copy / 4-Copy / Family Combined Vouchers.',
        targetTab: 'make-fee-bill',
        targetLabel: 'Open Make Fee Bill',
        highlightText: 'Bulk Print',
      },
    ],
  },
  {
    id: 'collection',
    title: '4. Fee Collection & Smart Bot (F2)',
    subtitle: 'Receive full/partial fees & instant lookup',
    icon: CreditCard,
    color: 'text-indigo-700 bg-indigo-50 border-indigo-200',
    steps: [
      {
        title: 'Instant Student & Family Lookup (F2)',
        description: 'Press F2 or Ctrl+Space anywhere to open the Smart Lookup Bot. Type a Family No., Father CNIC, Adm No., or Name to see admission date, whole-year fee history, siblings, and family balance—then click Collect Fee.',
        targetTab: 'fee-collection',
        targetLabel: 'Open Fee Collection',
      },
      {
        title: 'Collect Full or Partial Payments',
        description: 'In Fee Collection (Alt+C), enter the amount received (Cash/Online/Bank) and click Save. Partial payments automatically track remaining balance and settle carried-forward arrears.',
        targetTab: 'fee-collection',
        targetLabel: 'Open Fee Collection',
      },
      {
        title: 'View Fee Register & Defaulters',
        description: 'Use Fee Register (Alt+R) for daily collection summaries and Fee Defaulters (Alt+D) to list unpaid balances and send WhatsApp reminders.',
        targetTab: 'fee-defaulters',
        targetLabel: 'Open Fee Defaulters',
      },
    ],
  },
  {
    id: 'attendance',
    title: '5. Attendance & Parent/Teacher Portal',
    subtitle: 'Monthly register, auto-pull & voice inbox',
    icon: CalendarCheck,
    color: 'text-cyan-700 bg-cyan-50 border-cyan-200',
    steps: [
      {
        title: 'Mark Monthly Attendance',
        description: 'Open Attendance (Alt+4) → Student Monthly Attendance to mark Present (P), Absent (A), or Leave (L) across all days of the month.',
        targetTab: 'attendance',
        targetLabel: 'Open Attendance',
      },
      {
        title: 'Online Teacher & Parent Portal',
        description: 'Teachers can log in at your portal with Teacher PIN (4321) to mark daily attendance and message parents. Attendance auto-pulls into your desktop register!',
        targetTab: 'settings',
        targetLabel: 'View Portal Controls',
      },
    ],
  },
  {
    id: 'exams',
    title: '6. Examinations & Result Cards',
    subtitle: 'Subjects, marks entry, % wise compile & print',
    icon: Award,
    color: 'text-amber-700 bg-amber-50 border-amber-200',
    steps: [
      {
        title: 'Configure Subjects & Max Marks',
        description: 'Open Examination Modules (Alt+5) → Settings to define subjects and maximum marks per class.',
        targetTab: 'exams',
        targetLabel: 'Open Exams',
      },
      {
        title: 'Enter Marks & Compile Results % Wise',
        description: 'Enter obtained marks, or open Compile Results per% wise to combine Monthly Tests + Term Tests with custom weights, calculate positions, and print A4 / Letter Pad result cards.',
        targetTab: 'exams',
        targetLabel: 'Open Exams',
      },
    ],
  },
  {
    id: 'promotion',
    title: '7. End-of-Year Class Promotion',
    subtitle: 'Promote class or single student to next year',
    icon: TrendingUp,
    color: 'text-violet-700 bg-violet-50 border-violet-200',
    steps: [
      {
        title: 'Promote Bulk Class or Single Student',
        description: 'Open Students Record → Promote / Transfer Class. Filter a class (or search one student), pick Target Class & New Session, and promote. Monthly fee updates from Define Fee and unpaid balances carry forward!',
        targetTab: 'promote-students',
        targetLabel: 'Open Promote Class',
        highlightText: 'Promote Selected',
      },
      {
        title: 'Switch Software to New Session',
        description: 'After promoting classes, go to Settings and click Apply Session for the new year (e.g. 2027-2028). All old session records remain safely archived.',
        targetTab: 'settings',
        targetLabel: 'Open Settings',
        highlightText: 'Apply Session',
      },
    ],
  },
  {
    id: 'leaving',
    title: '8. Leaving School & Certificates',
    subtitle: 'Withdrawals, SLC, Character & Merit certificates',
    icon: GraduationCap,
    color: 'text-rose-700 bg-rose-50 border-rose-200',
    steps: [
      {
        title: 'Mark Student Withdrawn / Passed Out',
        description: 'When a student leaves school, open Edit Students Record (Alt+E) to set status to Left/Withdrawn (or use Promote / Transfer Class → Mark Passed Out). View all leavers in Withdrawal Register.',
        targetTab: 'withdrawal-register',
        targetLabel: 'Open Withdrawal Register',
      },
      {
        title: 'Print School Leaving & Character Certificates',
        description: 'Open Certificates & Official Letters (Alt+7) to generate and print School Leaving Certificate (SLC), Character Certificate, Birth Certificate, or Certificate of Merit.',
        targetTab: 'certificates',
        targetLabel: 'Open Certificates',
      },
    ],
  },
  {
    id: 'security',
    title: '9. Backups, Security & Updates',
    subtitle: 'Ctrl+S folder, WhatsApp/Gmail backup, PIN',
    icon: ShieldCheck,
    color: 'text-emerald-700 bg-emerald-50 border-emerald-200',
    steps: [
      {
        title: 'Crash-Safe Backups (Ctrl+S, Ctrl+W, Ctrl+E)',
        description: 'Press Ctrl+S to choose your Backup Folder (saves Major school.db + Daily_Backups). Press Ctrl+W to send a daily backup via built-in WhatsApp, or Ctrl+E to email it via Gmail.',
        targetTab: 'settings',
        targetLabel: 'Open Backup Settings',
        highlightText: 'Choose Folder',
      },
      {
        title: 'Restore Database & Login PIN',
        description: 'In Settings, you can upload any .db backup file to restore your data, set your Login Security PIN, and enable Auto-Download Updates when internet connects.',
        targetTab: 'settings',
        targetLabel: 'Open Settings',
        highlightText: 'Upload Backup',
      },
    ],
  },
];

interface SoftwareGuideModalProps {
  open: boolean;
  onClose: () => void;
  onStartWalkthrough: (topic: GuideTopic, stepIndex: number) => void;
}

export const SoftwareGuideModal: React.FC<SoftwareGuideModalProps> = ({
  open,
  onClose,
  onStartWalkthrough,
}) => {
  const [selectedId, setSelectedId] = useState<string>(GUIDE_TOPICS[0].id);
  const activeTopic = GUIDE_TOPICS.find((t) => t.id === selectedId) || GUIDE_TOPICS[0];

  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-[88] bg-slate-950/65 backdrop-blur-[2px] flex items-center justify-center p-3 sm:p-5 no-print"
      onClick={onClose}
    >
      <div
        className="w-full max-w-5xl bg-white rounded-2xl border border-slate-200 shadow-2xl overflow-hidden flex flex-col max-h-[90vh]"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="bg-gradient-to-r from-indigo-700 via-blue-700 to-cyan-700 text-white px-5 py-3.5 flex items-center justify-between gap-3 shrink-0">
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-xl bg-white/15 border border-white/20 flex items-center justify-center">
              <Compass className="w-5 h-5 text-amber-300" />
            </div>
            <div>
              <h2 className="text-sm sm:text-base font-extrabold leading-tight">
                Interactive Software Guide (Admission to Leaving School)
              </h2>
              <p className="text-[11px] text-blue-100">
                Choose any functionality on the left — click &ldquo;Guide Me Here&rdquo; to open the screen with live step-by-step guidance.
              </p>
            </div>
          </div>
          <div className="flex items-center gap-2">
            <kbd className="hidden sm:inline-block px-2 py-0.5 text-[10px] font-mono font-bold bg-black/25 border border-white/20 rounded">
              F3
            </kbd>
            <button
              type="button"
              onClick={onClose}
              className="p-1.5 rounded-lg bg-white/10 hover:bg-white/20 text-white transition"
              title="Close (Esc)"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Two-Pane Body */}
        <div className="flex-1 min-h-0 flex flex-col md:flex-row overflow-hidden">
          {/* Topics Menu */}
          <div className="w-full md:w-72 bg-slate-50 border-b md:border-b-0 md:border-r border-slate-200 overflow-y-auto p-2.5 space-y-1 shrink-0 max-h-52 md:max-h-none">
            {GUIDE_TOPICS.map((topic) => {
              const Icon = topic.icon;
              const isSel = topic.id === activeTopic.id;
              return (
                <button
                  key={topic.id}
                  type="button"
                  onClick={() => setSelectedId(topic.id)}
                  className={`w-full flex items-center gap-2.5 px-3 py-2.5 rounded-xl text-left transition ${
                    isSel
                      ? 'bg-indigo-600 text-white shadow-sm'
                      : 'text-slate-700 hover:bg-white hover:shadow-xs'
                  }`}
                >
                  <Icon className={`w-4 h-4 shrink-0 ${isSel ? 'text-amber-300' : 'text-indigo-600'}`} />
                  <div className="min-w-0">
                    <div className="text-xs font-bold truncate">{topic.title}</div>
                    <div className={`text-[10px] truncate ${isSel ? 'text-indigo-100' : 'text-slate-400'}`}>
                      {topic.subtitle}
                    </div>
                  </div>
                </button>
              );
            })}
          </div>

          {/* Selected Topic Steps */}
          <div className="flex-1 overflow-y-auto p-4 sm:p-6 space-y-4 bg-white">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 pb-3">
              <div>
                <h3 className="text-base sm:text-lg font-extrabold text-slate-900">
                  {activeTopic.title}
                </h3>
                <p className="text-xs text-slate-500">{activeTopic.subtitle}</p>
              </div>
              <button
                type="button"
                onClick={() => onStartWalkthrough(activeTopic, 0)}
                className="px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold flex items-center gap-1.5 shadow-sm transition"
              >
                <BookOpen className="w-3.5 h-3.5" /> Start Guided Walkthrough
              </button>
            </div>

            <div className="space-y-3">
              {activeTopic.steps.map((step, idx) => (
                <div
                  key={idx}
                  className="p-4 rounded-2xl border border-slate-200 bg-slate-50/70 hover:border-indigo-300 transition space-y-2"
                >
                  <div className="flex items-start justify-between gap-3">
                    <div className="flex items-center gap-2.5">
                      <span className="w-6 h-6 rounded-full bg-indigo-600 text-white text-xs font-extrabold flex items-center justify-center shrink-0">
                        {idx + 1}
                      </span>
                      <h4 className="text-sm font-bold text-slate-900">{step.title}</h4>
                    </div>
                    {step.targetTab && (
                      <button
                        type="button"
                        onClick={() => onStartWalkthrough(activeTopic, idx)}
                        className="px-3 py-1.5 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white text-[11px] font-bold flex items-center gap-1 shrink-0 transition"
                      >
                        {step.targetLabel || 'Guide Me Here'} <ChevronRight className="w-3.5 h-3.5" />
                      </button>
                    )}
                  </div>
                  <p className="text-xs text-slate-600 leading-relaxed pl-8">{step.description}</p>
                  {step.tip && (
                    <div className="ml-8 px-3 py-1.5 rounded-lg bg-amber-50 border border-amber-200 text-amber-800 text-[11px] font-medium">
                      Tip: {step.tip}
                    </div>
                  )}
                </div>
              ))}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};

interface WalkthroughBarProps {
  topic: GuideTopic;
  stepIndex: number;
  onChangeStep: (idx: number) => void;
  onOpenMenu: () => void;
  onClose: () => void;
}

export const WalkthroughBar: React.FC<WalkthroughBarProps> = ({
  topic,
  stepIndex,
  onChangeStep,
  onOpenMenu,
  onClose,
}) => {
  const step = topic.steps[stepIndex];
  const [spotlightRect, setSpotlightRect] = useState<{ top: number; left: number; width: number; height: number } | null>(null);

  React.useEffect(() => {
    setSpotlightRect(null);
    if (!step?.highlightText) return;
    const needle = step.highlightText.toLowerCase();
    const timer = setTimeout(() => {
      const candidates = Array.from(document.querySelectorAll('main button, main h2, main h3, main label'));
      const found = candidates.find((el) => (el.textContent || '').toLowerCase().includes(needle)) as HTMLElement | undefined;
      if (found) {
        found.scrollIntoView({ behavior: 'smooth', block: 'center', inline: 'nearest' });
        setTimeout(() => {
          const r = found.getBoundingClientRect();
          if (r.width > 0 && r.height > 0) {
            setSpotlightRect({ top: r.top - 4, left: r.left - 4, width: r.width + 8, height: r.height + 8 });
          }
        }, 320);
      }
    }, 280);
    return () => clearTimeout(timer);
  }, [topic.id, stepIndex, step?.highlightText]);

  if (!step) return null;

  return (
    <>
      {spotlightRect && (
        <div
          className="fixed z-[73] pointer-events-none rounded-xl border-2 border-amber-400 shadow-[0_0_0_4px_rgba(251,191,36,0.35)] animate-pulse no-print"
          style={{
            top: spotlightRect.top,
            left: spotlightRect.left,
            width: spotlightRect.width,
            height: spotlightRect.height,
          }}
        >
          <span className="absolute -top-6 left-0 px-2 py-0.5 rounded-md bg-amber-400 text-slate-950 text-[10px] font-extrabold shadow">
            Step {stepIndex + 1}: Click / Use Here
          </span>
        </div>
      )}
      <div className="fixed bottom-4 left-4 z-[74] max-w-md w-[calc(100vw-2rem)] bg-slate-900 text-white rounded-2xl border border-indigo-400/40 shadow-2xl p-4 space-y-2.5 no-print">
      <div className="flex items-start justify-between gap-2">
        <div className="flex items-center gap-2 text-xs font-bold text-amber-300">
          <HelpCircle className="w-4 h-4 shrink-0" />
          <span>{topic.title} &bull; Step {stepIndex + 1}/{topic.steps.length}</span>
        </div>
        <button
          type="button"
          onClick={onClose}
          className="p-0.5 rounded text-slate-400 hover:text-white"
          title="Close Guide"
        >
          <X className="w-4 h-4" />
        </button>
      </div>
      <div className="text-sm font-extrabold">{step.title}</div>
      <p className="text-xs text-slate-300 leading-relaxed">{step.description}</p>
      <div className="flex items-center justify-between gap-2 pt-1">
        <button
          type="button"
          onClick={onOpenMenu}
          className="px-2.5 py-1.5 rounded-lg bg-white/10 hover:bg-white/20 text-[11px] font-bold"
        >
          All Topics
        </button>
        <div className="flex items-center gap-1.5">
          <button
            type="button"
            disabled={stepIndex === 0}
            onClick={() => onChangeStep(stepIndex - 1)}
            className="px-2.5 py-1.5 rounded-lg bg-white/10 hover:bg-white/20 disabled:opacity-40 text-[11px] font-bold flex items-center gap-1"
          >
            <ChevronLeft className="w-3.5 h-3.5" /> Prev
          </button>
          {stepIndex < topic.steps.length - 1 ? (
            <button
              type="button"
              onClick={() => onChangeStep(stepIndex + 1)}
              className="px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-[11px] font-bold flex items-center gap-1"
            >
              Next <ChevronRight className="w-3.5 h-3.5" />
            </button>
          ) : (
            <button
              type="button"
              onClick={onClose}
              className="px-3 py-1.5 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-[11px] font-bold"
            >
              Finish
            </button>
          )}
        </div>
      </div>
    </div>
    </>
  );
};

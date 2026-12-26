import React, { useMemo, useState } from 'react';
import {
  ArrowLeft,
  BookOpen,
  CalendarDays,
  CheckCircle2,
  ClipboardCheck,
  FileCheck2,
  FileText,
  Mail,
  Plus,
  Printer,
  RotateCcw,
  Save,
  Search,
  Trash2,
  UserCheck,
  Users,
} from 'lucide-react';
import { PageSetupBar, PrintPaperSize } from '../components/PageSetupBar';
import { OfficialSignature, useSchoolBranding } from '../components/OfficialSignature';
import { showToast } from '../utils/toast';
import { sanitizePdfFilename } from '../utils/printTitle';

type EntrySubView =
  | 'hub'
  | 'record'
  | 'interview'
  | 'call-letter'
  | 'joining'
  | 'guidelines'
  | 'rules';

type PrintSpec =
  | null
  | { kind: 'result-card'; candidate: EntryCandidate }
  | { kind: 'merit-list'; candidates: EntryCandidate[]; classFilter: string }
  | { kind: 'interview-proforma'; candidate: EntryCandidate }
  | { kind: 'call-letter'; candidate: EntryCandidate }
  | { kind: 'joining' }
  | { kind: 'guidelines' }
  | { kind: 'rules' };

interface EntryCandidate {
  id: string;
  roll_no: string;
  name: string;
  father_name: string;
  class_applied: string;
  cnic: string;
  mobile: string;
  test_date: string;
  english: number;
  math: number;
  science: number;
  gk: number;
  max_per_subject: number;
  // Interview
  interview_date: string;
  panel_board: string;
  score_confidence: number;
  score_communication: number;
  score_knowledge: number;
  score_behavior: number;
  interview_remarks: string;
  selection_status: 'Pending' | 'Selected' | 'Rejected' | 'Waitlisted';
}

interface JoiningTemplate {
  title: string;
  documents: string[];
  fee_deadline: string;
  bank_details: string;
  fee_note: string;
  uniform_details: string;
  reporting_date: string;
  reporting_time: string;
  venue: string;
  schedule_notes: string;
}

interface GuidelineSection {
  title: string;
  bullets: string;
}

interface RulesTemplate {
  doc_ref: string;
  sections: { title: string; items: string }[];
  declaration: string;
}

const STORAGE_CANDIDATES = 'smp_entry_test_candidates_v1';
const STORAGE_CALL_CFG = 'smp_entry_test_call_cfg_v1';
const STORAGE_JOINING = 'smp_entry_test_joining_v1';
const STORAGE_GUIDELINES = 'smp_entry_test_guidelines_v1';
const STORAGE_RULES = 'smp_entry_test_rules_v1';

const CLASS_OPTIONS = [
  'Play Group', 'Nursery', 'Prep', 'One', 'Two', 'Three', 'Four', 'Five',
  '6th-Boys', '6th-Girls', '7th-Boys', '7th-Girls', '8th-Boys', '8th-Girls',
  '9th-Boys', '9th-Girls', '10th-Boys', '10th-Girls',
];

const DEFAULT_JOINING: JoiningTemplate = {
  title: 'JOINING INSTRUCTIONS FOR ADMITTED CANDIDATES',
  documents: [
    'Original Previous Class Result Card / Marksheet',
    'Character / School Leaving Certificate from Previous Institution',
    '4 Passport-Sized Photographs (Blue Background)',
    "Copy of Candidate B-Form / CNIC & Father's CNIC",
    'Medical Fitness Certificate (if applicable)',
  ],
  fee_deadline: '15-Jan-2027',
  bank_details: 'Bank AL Habib Ltd. — Main Campus',
  fee_note: 'Admission dues must be deposited before the deadline to confirm the seat.',
  uniform_details:
    'Boys: White full-sleeve shirt, grey trousers, school tie, black shoes.\nGirls: White shalwar kameez, dupatta/scarf, black shoes.\nWinter: Prescribed maroon/navy sweater or blazer.',
  reporting_date: '01-Feb-2027',
  reporting_time: '08:00 AM',
  venue: 'Main Campus Auditorium',
  schedule_notes:
    '08:00 AM - Registration & Document Verification\n08:30 AM - Orientation Address by Principal\n09:15 AM - Section Allotment & Class Tour',
};

const DEFAULT_GUIDELINES: GuidelineSection[] = [
  {
    title: '1. SCHOOL TIMINGS & PUNCTUALITY',
    bullets:
      'Morning Assembly: 07:45 AM (Gates close strictly at 07:55 AM)\nRegular Classes: 08:00 AM to 01:45 PM (Monday to Thursday)\nFriday Dismissal: 12:30 PM\nLate Arrival Policy: Late students must report to the Admin Office with an explanatory note from parents.',
  },
  {
    title: '2. ATTENDANCE POLICY',
    bullets:
      'Minimum Attendance: 85% aggregate attendance is mandatory for academic eligibility and exams.\nLeave Requests: Written leave applications must be submitted in advance by parents.\nMedical Absence: A medical certificate is required for absences exceeding 3 consecutive days.',
  },
  {
    title: '3. PARENT-TEACHER MEETINGS (PTM)',
    bullets:
      'Regular PTM: Held on the last Saturday of every month (09:00 AM - 12:30 PM).\nImportance: Mandatory attendance for parents to collect progress reports and discuss academic growth.\nSpecial Appointments: Prior appointment with teachers can be requested through the school office.',
  },
  {
    title: '4. STUDENT PICK-UP RULES & SECURITY',
    bullets:
      'Authorized Pick-Up: Students will only be released to parents or registered guardians.\nLate Pick-Up: Students must wait in the designated secure waiting area after dismissal.\nEmergency Contact: Notify the school in writing of any change in phone number or authorized pick-up person.',
  },
];

const DEFAULT_RULES: RulesTemplate = {
  doc_ref: 'IR-2026/01',
  sections: [
    {
      title: '1. DISCIPLINE & CODE OF CONDUCT',
      items:
        '1.1 Students must maintain high standards of discipline, decorum, and respectful behavior toward staff and peers.\n1.2 Bullying, harassment, vandalism, or unauthorized absence is strictly prohibited and subject to disciplinary action.\n1.3 Use of mobile phones or electronic gadgets during school hours is strictly forbidden.\n1.4 Students must comply promptly with all instructions issued by the school authorities.',
    },
    {
      title: '2. UNIFORM CODE & PERSONAL GROOMING',
      items:
        '2.1 All students must wear the prescribed school uniform in clean, neat, and proper condition on all working days.\n2.2 Proper grooming standards must be maintained (neat hair, trimmed nails, polished shoes).\n2.3 Physical Education (PE) uniform is mandatory only on designated sports days.\n2.4 Non-compliance with the dress code will result in an administrative warning.',
    },
    {
      title: '3. ATTENDANCE POLICY',
      items:
        '3.1 Minimum 75%–85% attendance is required to qualify for final examinations and academic promotion.\n3.2 Leave applications must be submitted in writing by parents/guardians in advance.\n3.3 Continuous absence of more than 5 consecutive days without written notice may result in striking the student name from rolls.',
    },
    {
      title: '4. FEE POLICY',
      items:
        '4.1 All tuition and institutional fees must be paid on or before the 10th of every month or designated due date.\n4.2 A late payment fine will apply for dues cleared after the prescribed due date.\n4.3 Non-payment of fees for two consecutive months may lead to temporary suspension of enrollment.\n4.4 Examination fees and laboratory dues must be cleared before issuance of admit cards.',
    },
  ],
  declaration:
    'I hereby acknowledge that I have read, understood, and agree to ensure my ward abides by the rules and regulations of the institution.',
};

function loadJson<T>(key: string, fallback: T): T {
  try {
    const raw = localStorage.getItem(key);
    if (!raw) return fallback;
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

function saveJson(key: string, val: unknown) {
  try {
    localStorage.setItem(key, JSON.stringify(val));
  } catch {}
}

function todayIso() {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

function calcTest(c: EntryCandidate) {
  const maxEach = Math.max(1, Number(c.max_per_subject) || 100);
  const total = maxEach * 4;
  const obt = (Number(c.english) || 0) + (Number(c.math) || 0) + (Number(c.science) || 0) + (Number(c.gk) || 0);
  const pct = total > 0 ? (obt / total) * 100 : 0;
  const pass = pct >= 40;
  return { total, obt, pct, pass, maxEach };
}

function calcInterview(c: EntryCandidate) {
  const obt =
    (Number(c.score_confidence) || 0) +
    (Number(c.score_communication) || 0) +
    (Number(c.score_knowledge) || 0) +
    (Number(c.score_behavior) || 0);
  const pct = (obt / 40) * 100;
  const rating = pct >= 85 ? 'Excellent' : pct >= 70 ? 'Good' : pct >= 50 ? 'Satisfactory' : 'Needs Improvement';
  return { obt, pct, rating };
}

function scoreLabel(v: number) {
  if (v >= 9) return 'Excellent';
  if (v >= 7) return 'Good';
  if (v >= 5) return 'Average';
  return 'Fair';
}

function emptyCandidate(nextIndex: number): EntryCandidate {
  const yr = new Date().getFullYear();
  return {
    id: `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
    roll_no: `ET-${yr}-${String(nextIndex).padStart(4, '0')}`,
    name: '',
    father_name: '',
    class_applied: 'Nursery',
    cnic: '',
    mobile: '',
    test_date: todayIso(),
    english: 0,
    math: 0,
    science: 0,
    gk: 0,
    max_per_subject: 100,
    interview_date: todayIso(),
    panel_board: 'Board Panel - A',
    score_confidence: 8,
    score_communication: 8,
    score_knowledge: 8,
    score_behavior: 8,
    interview_remarks: '',
    selection_status: 'Pending',
  };
}

export const EntryTestModule: React.FC = () => {
  const branding = useSchoolBranding();
  const schoolName = branding?.school_name || 'Native Public High School';
  const schoolAddress = branding?.address || '';
  const schoolPhone = branding?.phone || '';
  const sessionLabel = branding?.session || '2026-2027';

  const [view, setView] = useState<EntrySubView>('hub');
  const [hubFilter, setHubFilter] = useState('');
  const [printSpec, setPrintSpec] = useState<PrintSpec>(null);
  const [paperSize, setPaperSize] = useState<PrintPaperSize>('A4 portrait');

  const [candidates, setCandidates] = useState<EntryCandidate[]>(() =>
    loadJson<EntryCandidate[]>(STORAGE_CANDIDATES, [])
  );
  const [form, setForm] = useState<EntryCandidate>(() =>
    emptyCandidate(loadJson<EntryCandidate[]>(STORAGE_CANDIDATES, []).length + 1)
  );
  const [searchQ, setSearchQ] = useState('');
  const [classFilter, setClassFilter] = useState('All');

  // Call Letter schedule config
  const [callCfg, setCallCfg] = useState(() =>
    loadJson(STORAGE_CALL_CFG, {
      test_date: todayIso(),
      reporting_time: '08:30 AM',
      test_time: '09:00 AM to 11:00 AM',
      interview_time: '12:00 PM (Onwards)',
      venue: 'Main Examination Hall, Block-A',
      instructions:
        '1. Please bring this original Call Letter and copy of CNIC / B-Form.\n2. Reporting time is strictly 08:30 AM. Late arrivals may not be accommodated.\n3. Bring blue/black ballpoint pens and clipboard. Mobile phones are strictly prohibited.\n4. Please preserve this Call Letter for entry verification.',
    })
  );
  const [selectedCallId, setSelectedCallId] = useState<string>('');

  // Editable policy templates
  const [joining, setJoining] = useState<JoiningTemplate>(() => loadJson(STORAGE_JOINING, DEFAULT_JOINING));
  const [newDocText, setNewDocText] = useState('');
  const [guidelines, setGuidelines] = useState<GuidelineSection[]>(() =>
    loadJson(STORAGE_GUIDELINES, DEFAULT_GUIDELINES)
  );
  const [rules, setRules] = useState<RulesTemplate>(() => loadJson(STORAGE_RULES, DEFAULT_RULES));

  const persistCandidates = (next: EntryCandidate[]) => {
    setCandidates(next);
    saveJson(STORAGE_CANDIDATES, next);
  };

  const filteredCandidates = useMemo(() => {
    const q = searchQ.trim().toLowerCase();
    return candidates.filter((c) => {
      if (classFilter !== 'All' && c.class_applied !== classFilter) return false;
      if (!q) return true;
      return `${c.roll_no} ${c.name} ${c.father_name} ${c.mobile} ${c.cnic}`.toLowerCase().includes(q);
    });
  }, [candidates, searchQ, classFilter]);

  const handleSaveCandidate = (e: React.FormEvent) => {
    e.preventDefault();
    if (!form.name.trim() || !form.roll_no.trim()) {
      showToast('Please enter Roll No and Student Name.', 'error');
      return;
    }
    const exists = candidates.findIndex((c) => c.id === form.id);
    const next =
      exists >= 0
        ? candidates.map((c) => (c.id === form.id ? { ...form } : c))
        : [{ ...form }, ...candidates];
    persistCandidates(next);
    showToast(exists >= 0 ? `Updated ${form.name} (${form.roll_no}).` : `Registered ${form.name} (${form.roll_no}).`, 'success');
  };

  const handleDeleteCandidate = (id: string) => {
    const next = candidates.filter((c) => c.id !== id);
    persistCandidates(next);
    if (form.id === id) setForm(emptyCandidate(next.length + 1));
    showToast('Candidate removed.', 'info');
  };

  const handleSaveInterview = () => {
    const exists = candidates.findIndex((c) => c.id === form.id);
    if (exists < 0) {
      showToast('Select a registered candidate first.', 'error');
      return;
    }
    const next = candidates.map((c) => (c.id === form.id ? { ...form } : c));
    persistCandidates(next);
    showToast(`Interview evaluation saved for ${form.name} (${form.selection_status}).`, 'success');
  };

  const activeCallCandidate = useMemo(() => {
    if (selectedCallId) {
      const f = candidates.find((c) => c.id === selectedCallId);
      if (f) return f;
    }
    return filteredCandidates[0] || candidates[0] || null;
  }, [selectedCallId, candidates, filteredCandidates]);

  // ===== FULL-SCREEN PRINT PREVIEW =====
  if (printSpec) {
    const docTitle = (() => {
      if (printSpec.kind === 'result-card') {
        return sanitizePdfFilename(`${printSpec.candidate.name} - ${printSpec.candidate.roll_no} - Entry Test Result Card`);
      }
      if (printSpec.kind === 'merit-list') {
        return sanitizePdfFilename(`${printSpec.classFilter === 'All' ? 'All Classes' : printSpec.classFilter} - Entry Test Summary & Merit List`);
      }
      if (printSpec.kind === 'interview-proforma') {
        return sanitizePdfFilename(`${printSpec.candidate.name} - ${printSpec.candidate.roll_no} - Interview Proforma`);
      }
      if (printSpec.kind === 'call-letter') {
        return sanitizePdfFilename(`${printSpec.candidate.name} - ${printSpec.candidate.roll_no} - Entry Test Call Letter`);
      }
      if (printSpec.kind === 'joining') return sanitizePdfFilename(`Joining Instructions - ${sessionLabel}`);
      if (printSpec.kind === 'guidelines') return sanitizePdfFilename(`Guidelines for Parents - ${sessionLabel}`);
      return sanitizePdfFilename(`Institution Rules & Regulations - ${sessionLabel}`);
    })();

    const DocHeader = ({ heading, sub }: { heading: string; sub?: string }) => (
      <div className="flex items-start justify-between gap-3 border-b-2 border-slate-900 pb-3 mb-4">
        <img
          src="/api/asset/mono.jpg"
          alt=""
          className="w-16 h-16 object-contain shrink-0"
          onError={(e) => { (e.target as HTMLImageElement).style.display = 'none'; }}
        />
        <div className="flex-1 text-center leading-tight">
          <div className="text-lg font-extrabold uppercase tracking-wide text-slate-900">{schoolName}</div>
          {schoolAddress && <div className="text-xs font-semibold text-slate-700">{schoolAddress}</div>}
          {schoolPhone && <div className="text-[11px] text-slate-600">Phone: {schoolPhone}</div>}
          <div className="text-sm font-extrabold uppercase tracking-wider text-slate-900 mt-1.5">{heading}</div>
          {sub && <div className="text-xs font-semibold text-slate-600">{sub}</div>}
        </div>
        <div className="w-16 text-right text-[10px] font-bold text-slate-500 shrink-0">
          Session<br />{sessionLabel}
        </div>
      </div>
    );

    return (
      <div className="space-y-3 p-3 bg-slate-100 h-full overflow-y-auto print:h-auto print:overflow-visible print:p-0 print:bg-white">
        <PageSetupBar
          title={docTitle}
          documentTitle={docTitle}
          defaultSize={paperSize}
          onSizeChange={setPaperSize}
          onClose={() => setPrintSpec(null)}
        />

        {/* 1A. Individual Candidate Result Card */}
        {printSpec.kind === 'result-card' && (() => {
          const c = printSpec.candidate;
          const t = calcTest(c);
          const subjects = [
            ['English', c.english],
            ['Mathematics', c.math],
            ['Science', c.science],
            ['General Knowledge', c.gk],
          ] as const;
          return (
            <div className="print-sheet bg-white mx-auto p-6 border-2 border-slate-800 shadow-sm text-black max-w-[780px]">
              <DocHeader heading="Entry Test Result Card" sub={`Academic Session: ${sessionLabel}`} />
              <div className="text-xs font-bold uppercase tracking-wider bg-slate-100 border border-black px-2 py-1 mb-0">
                Candidate Information
              </div>
              <table className="w-full border-collapse border border-black text-xs mb-4">
                <tbody>
                  <tr>
                    <td className="border border-black px-2 py-1.5 font-bold w-28">Roll No.</td>
                    <td className="border border-black px-2 py-1.5 font-mono font-bold">{c.roll_no}</td>
                    <td className="border border-black px-2 py-1.5 font-bold w-32">Student Name</td>
                    <td className="border border-black px-2 py-1.5 font-bold">{c.name}</td>
                  </tr>
                  <tr>
                    <td className="border border-black px-2 py-1.5 font-bold">Father's Name</td>
                    <td className="border border-black px-2 py-1.5">{c.father_name || '-'}</td>
                    <td className="border border-black px-2 py-1.5 font-bold">Class Applied</td>
                    <td className="border border-black px-2 py-1.5">{c.class_applied}</td>
                  </tr>
                  <tr>
                    <td className="border border-black px-2 py-1.5 font-bold">Test Date</td>
                    <td className="border border-black px-2 py-1.5 font-mono">{c.test_date}</td>
                    <td className="border border-black px-2 py-1.5 font-bold">Result Date</td>
                    <td className="border border-black px-2 py-1.5 font-mono">{todayIso()}</td>
                  </tr>
                </tbody>
              </table>

              <div className="text-xs font-bold uppercase tracking-wider bg-slate-100 border border-black px-2 py-1">
                Subject-Wise Marks Statement
              </div>
              <table className="w-full border-collapse border border-black text-xs mb-4">
                <thead>
                  <tr className="bg-slate-200 font-bold">
                    <th className="border border-black px-2 py-1.5 text-left">Subject</th>
                    <th className="border border-black px-2 py-1.5 text-center">Total Marks</th>
                    <th className="border border-black px-2 py-1.5 text-center">Obtained Marks</th>
                    <th className="border border-black px-2 py-1.5 text-center">Status</th>
                  </tr>
                </thead>
                <tbody>
                  {subjects.map(([subName, val]) => {
                    const p = Number(val) >= t.maxEach * 0.4;
                    return (
                      <tr key={subName}>
                        <td className="border border-black px-2 py-1.5 font-semibold">{subName}</td>
                        <td className="border border-black px-2 py-1.5 text-center font-mono">{t.maxEach}</td>
                        <td className="border border-black px-2 py-1.5 text-center font-mono font-bold">{val}</td>
                        <td className={`border border-black px-2 py-1.5 text-center font-bold ${p ? 'text-emerald-700' : 'text-red-700'}`}>
                          {p ? 'Pass' : 'Fail'}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
                <tfoot>
                  <tr className="bg-slate-100 font-extrabold">
                    <td className="border border-black px-2 py-1.5">Total Marks: {t.total}</td>
                    <td className="border border-black px-2 py-1.5 text-center">Obtained: {t.obt}</td>
                    <td className="border border-black px-2 py-1.5 text-center">Percentage: {t.pct.toFixed(2)}%</td>
                    <td className={`border border-black px-2 py-1.5 text-center ${t.pass ? 'bg-emerald-700 text-white' : 'bg-red-700 text-white'}`}>
                      {t.pass ? 'PASS' : 'FAIL'}
                    </td>
                  </tr>
                </tfoot>
              </table>
              <p className="text-[10px] text-center text-slate-600 italic mb-10">
                Note: This result card is an official record of the entrance examination. Admission is subject to fulfillment of final merit criteria.
              </p>
              <div className="flex items-end justify-between pt-6 px-4">
                <OfficialSignature role="accountant" label="Controller of Examinations" />
                <OfficialSignature role="principal" label="Principal" showStamp />
              </div>
            </div>
          );
        })()}

        {/* 1B. Candidates Summary Report / Merit List */}
        {printSpec.kind === 'merit-list' && (() => {
          const list = printSpec.candidates;
          const passed = list.filter((c) => calcTest(c).pass).length;
          const failed = list.length - passed;
          const passPct = list.length > 0 ? ((passed / list.length) * 100).toFixed(1) : '0.0';
          return (
            <div className="print-sheet bg-white mx-auto p-6 border border-slate-300 shadow-sm text-black max-w-[1000px]">
              <DocHeader
                heading="Entry Test Candidates Summary Report / Merit List"
                sub={`Class Filter: ${printSpec.classFilter} | Print Date: ${todayIso()}`}
              />
              <table className="w-full border-collapse border border-black text-[10.5px] mb-4">
                <thead>
                  <tr className="bg-slate-800 text-white font-bold">
                    <th className="border border-black px-1.5 py-1.5 text-center">S.No</th>
                    <th className="border border-black px-2 py-1.5 text-left">Roll No</th>
                    <th className="border border-black px-2 py-1.5 text-left">Student Name</th>
                    <th className="border border-black px-2 py-1.5 text-left">Father's Name</th>
                    <th className="border border-black px-2 py-1.5 text-center">Class Applied</th>
                    <th className="border border-black px-2 py-1.5 text-center">Test Date</th>
                    <th className="border border-black px-2 py-1.5 text-right">Obtained</th>
                    <th className="border border-black px-2 py-1.5 text-right">Total</th>
                    <th className="border border-black px-2 py-1.5 text-center">%</th>
                    <th className="border border-black px-2 py-1.5 text-center">Status</th>
                  </tr>
                </thead>
                <tbody>
                  {list.map((c, idx) => {
                    const t = calcTest(c);
                    return (
                      <tr key={c.id}>
                        <td className="border border-black px-1.5 py-1 text-center">{idx + 1}</td>
                        <td className="border border-black px-2 py-1 font-mono font-bold">{c.roll_no}</td>
                        <td className="border border-black px-2 py-1 font-semibold">{c.name}</td>
                        <td className="border border-black px-2 py-1">{c.father_name}</td>
                        <td className="border border-black px-2 py-1 text-center">{c.class_applied}</td>
                        <td className="border border-black px-2 py-1 text-center font-mono">{c.test_date}</td>
                        <td className="border border-black px-2 py-1 text-right font-mono font-bold">{t.obt}</td>
                        <td className="border border-black px-2 py-1 text-right font-mono">{t.total}</td>
                        <td className="border border-black px-2 py-1 text-center font-mono">{t.pct.toFixed(1)}%</td>
                        <td className={`border border-black px-2 py-1 text-center font-bold ${t.pass ? 'text-emerald-700' : 'text-red-700'}`}>
                          {t.pass ? 'PASS' : 'FAIL'}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
              <div className="border border-black bg-slate-50 px-4 py-2 text-xs font-bold flex flex-wrap justify-between gap-3 mb-8">
                <span>Total Candidates: {list.length}</span>
                <span className="text-emerald-700">Passed: {passed}</span>
                <span className="text-red-700">Failed: {failed}</span>
                <span>Pass Percentage: {passPct}%</span>
              </div>
              <div className="flex items-end justify-between px-4">
                <OfficialSignature role="accountant" label="Prepared By (Admissions)" />
                <OfficialSignature role="principal" label="Verified By (Principal)" showStamp />
              </div>
            </div>
          );
        })()}

        {/* 2. Candidate Interview Evaluation Proforma */}
        {printSpec.kind === 'interview-proforma' && (() => {
          const c = printSpec.candidate;
          const iv = calcInterview(c);
          const criteria = [
            ['1. Confidence & Composure', c.score_confidence],
            ['2. Communication & Expression', c.score_communication],
            ['3. Subject & Conceptual Knowledge', c.score_knowledge],
            ['4. Behavior, Attitude & Demeanor', c.score_behavior],
          ] as const;
          return (
            <div className="print-sheet bg-white mx-auto p-6 border-2 border-slate-800 shadow-sm text-black max-w-[780px]">
              <DocHeader heading="Candidate Interview Evaluation Proforma" sub={`Academic Session: ${sessionLabel}`} />
              <table className="w-full border-collapse border border-black text-xs mb-4">
                <tbody>
                  <tr>
                    <td className="border border-black px-2 py-1.5 font-bold w-28">Roll No.</td>
                    <td className="border border-black px-2 py-1.5 font-mono font-bold">{c.roll_no}</td>
                    <td className="border border-black px-2 py-1.5 font-bold w-32">Candidate Name</td>
                    <td className="border border-black px-2 py-1.5 font-bold">{c.name}</td>
                  </tr>
                  <tr>
                    <td className="border border-black px-2 py-1.5 font-bold">Father's Name</td>
                    <td className="border border-black px-2 py-1.5">{c.father_name || '-'}</td>
                    <td className="border border-black px-2 py-1.5 font-bold">Class Applied</td>
                    <td className="border border-black px-2 py-1.5">{c.class_applied}</td>
                  </tr>
                  <tr>
                    <td className="border border-black px-2 py-1.5 font-bold">Interview Date</td>
                    <td className="border border-black px-2 py-1.5 font-mono">{c.interview_date}</td>
                    <td className="border border-black px-2 py-1.5 font-bold">Panel Board</td>
                    <td className="border border-black px-2 py-1.5">{c.panel_board}</td>
                  </tr>
                </tbody>
              </table>

              <div className="text-xs font-bold uppercase tracking-wider bg-slate-100 border border-black px-2 py-1">
                Interview Assessment &amp; Scorecard (Scale: 1 – 10)
              </div>
              <table className="w-full border-collapse border border-black text-xs mb-4">
                <thead>
                  <tr className="bg-slate-200 font-bold">
                    <th className="border border-black px-2 py-1.5 text-left">Evaluation Criterion</th>
                    <th className="border border-black px-2 py-1.5 text-center">Max Marks</th>
                    <th className="border border-black px-2 py-1.5 text-center">Marks Obtained</th>
                    <th className="border border-black px-2 py-1.5 text-center">Performance Rating</th>
                  </tr>
                </thead>
                <tbody>
                  {criteria.map(([lbl, val]) => (
                    <tr key={lbl}>
                      <td className="border border-black px-2 py-1.5 font-semibold">{lbl}</td>
                      <td className="border border-black px-2 py-1.5 text-center font-mono">10</td>
                      <td className="border border-black px-2 py-1.5 text-center font-mono font-bold">{val}</td>
                      <td className="border border-black px-2 py-1.5 text-center">{scoreLabel(Number(val))}</td>
                    </tr>
                  ))}
                </tbody>
                <tfoot>
                  <tr className="bg-slate-100 font-extrabold">
                    <td className="border border-black px-2 py-1.5">TOTAL INTERVIEW SCORE: 40</td>
                    <td className="border border-black px-2 py-1.5 text-center font-mono">{iv.obt} / 40</td>
                    <td className="border border-black px-2 py-1.5 text-center font-mono">{iv.pct.toFixed(1)}%</td>
                    <td className="border border-black px-2 py-1.5 text-center">{iv.rating}</td>
                  </tr>
                </tfoot>
              </table>

              <div className="border border-black p-3 mb-4 min-h-[70px] text-xs">
                <div className="font-bold uppercase tracking-wider mb-1">Panel Remarks &amp; Observations</div>
                <p className="whitespace-pre-line">{c.interview_remarks || '—'}</p>
              </div>
              <div className="border border-black p-3 mb-8 text-xs font-bold space-y-1.5">
                <div>{c.selection_status === 'Selected' ? '☑' : '☐'} RECOMMENDED / SELECTED</div>
                <div>{c.selection_status === 'Rejected' ? '☑' : '☐'} NOT RECOMMENDED / REJECTED</div>
                <div>{c.selection_status === 'Waitlisted' ? '☑' : '☐'} WAITLISTED / HOLD</div>
              </div>
              <div className="flex items-end justify-between px-4">
                <OfficialSignature role="accountant" label="Interviewer / Subject Specialist" />
                <OfficialSignature role="principal" label="Panel Head / Principal" showStamp />
              </div>
            </div>
          );
        })()}

        {/* 3. Call Letter */}
        {printSpec.kind === 'call-letter' && (() => {
          const c = printSpec.candidate;
          return (
            <div className="print-sheet bg-white mx-auto p-6 border-2 border-slate-800 shadow-sm text-black max-w-[780px]">
              <DocHeader heading="Call Letter for Entry Test & Interview" sub={`Admissions Session: ${sessionLabel}`} />
              <div className="flex justify-between text-xs font-mono mb-3">
                <span><strong>Ref No:</strong> ET/{sessionLabel}/{c.roll_no}</span>
                <span><strong>Date:</strong> {todayIso()}</span>
              </div>
              <div className="text-xs font-bold uppercase tracking-wider bg-slate-100 border border-black px-2 py-1">
                Candidate Information
              </div>
              <table className="w-full border-collapse border border-black text-xs mb-4">
                <tbody>
                  <tr>
                    <td className="border border-black px-2 py-1.5 font-bold w-32">Roll Number</td>
                    <td className="border border-black px-2 py-1.5 font-mono font-bold">{c.roll_no}</td>
                    <td className="border border-black px-2 py-1.5 font-bold w-32">Applied Class</td>
                    <td className="border border-black px-2 py-1.5">{c.class_applied}</td>
                  </tr>
                  <tr>
                    <td className="border border-black px-2 py-1.5 font-bold">Candidate Name</td>
                    <td className="border border-black px-2 py-1.5 font-bold uppercase">{c.name}</td>
                    <td className="border border-black px-2 py-1.5 font-bold">CNIC / B-Form</td>
                    <td className="border border-black px-2 py-1.5 font-mono">{c.cnic || '-'}</td>
                  </tr>
                  <tr>
                    <td className="border border-black px-2 py-1.5 font-bold">Father's Name</td>
                    <td className="border border-black px-2 py-1.5">{c.father_name || '-'}</td>
                    <td className="border border-black px-2 py-1.5 font-bold">Mobile</td>
                    <td className="border border-black px-2 py-1.5 font-mono">{c.mobile || '-'}</td>
                  </tr>
                </tbody>
              </table>

              <div className="text-xs font-bold uppercase tracking-wider bg-slate-100 border border-black px-2 py-1">
                Test &amp; Interview Schedule
              </div>
              <table className="w-full border-collapse border border-black text-xs mb-4">
                <tbody>
                  <tr><td className="border border-black px-2 py-1.5 font-bold w-40">Entry Test Date</td><td className="border border-black px-2 py-1.5 font-semibold">{callCfg.test_date}</td></tr>
                  <tr><td className="border border-black px-2 py-1.5 font-bold">Reporting Time</td><td className="border border-black px-2 py-1.5">{callCfg.reporting_time}</td></tr>
                  <tr><td className="border border-black px-2 py-1.5 font-bold">Entry Test Time</td><td className="border border-black px-2 py-1.5">{callCfg.test_time}</td></tr>
                  <tr><td className="border border-black px-2 py-1.5 font-bold">Interview Time</td><td className="border border-black px-2 py-1.5">{callCfg.interview_time}</td></tr>
                  <tr><td className="border border-black px-2 py-1.5 font-bold">Venue</td><td className="border border-black px-2 py-1.5">{callCfg.venue}</td></tr>
                </tbody>
              </table>

              <div className="border border-black p-3 mb-8 text-xs">
                <div className="font-bold uppercase tracking-wider mb-1">Important Instructions for Candidates</div>
                <div className="whitespace-pre-line leading-relaxed">{callCfg.instructions}</div>
              </div>
              <div className="flex items-end justify-between px-4">
                <div className="border border-black w-28 h-28 flex items-center justify-center text-[10px] font-bold text-slate-500 text-center p-2">
                  CANDIDATE<br />PHOTO
                </div>
                <OfficialSignature role="principal" label="Controller of Examinations" showStamp />
              </div>
            </div>
          );
        })()}

        {/* 4. Joining Instructions */}
        {printSpec.kind === 'joining' && (
          <div className="print-sheet bg-white mx-auto p-6 border-2 border-slate-800 shadow-sm text-black max-w-[780px] space-y-4">
            <DocHeader heading={joining.title} sub={`Academic Session: ${sessionLabel}`} />
            <div className="border border-black p-3 text-xs">
              <div className="font-extrabold uppercase tracking-wide mb-1">1. Required Admission Documents for Verification</div>
              <ul className="list-disc pl-5 space-y-0.5">
                {joining.documents.map((doc, i) => <li key={i}>{doc}</li>)}
              </ul>
            </div>
            <div className="border border-black p-3 text-xs space-y-1">
              <div className="font-extrabold uppercase tracking-wide">2. Fee Submission &amp; Deadline</div>
              <div><strong>Last Date:</strong> {joining.fee_deadline}</div>
              <div><strong>Bank Payment:</strong> {joining.bank_details}</div>
              <div className="italic">{joining.fee_note}</div>
            </div>
            <div className="border border-black p-3 text-xs">
              <div className="font-extrabold uppercase tracking-wide mb-1">3. Uniform &amp; Dress Code Details</div>
              <div className="whitespace-pre-line leading-relaxed">{joining.uniform_details}</div>
            </div>
            <div className="border border-black p-3 text-xs space-y-1">
              <div className="font-extrabold uppercase tracking-wide">4. First Day Reporting Schedule</div>
              <div><strong>Date:</strong> {joining.reporting_date} &nbsp;|&nbsp; <strong>Time:</strong> {joining.reporting_time} &nbsp;|&nbsp; <strong>Venue:</strong> {joining.venue}</div>
              <div className="whitespace-pre-line leading-relaxed pt-1">{joining.schedule_notes}</div>
            </div>
            <div className="flex items-end justify-between pt-8 px-4">
              <OfficialSignature role="accountant" label="Admissions Office" />
              <OfficialSignature role="principal" label="Principal" showStamp />
            </div>
          </div>
        )}

        {/* 5. Guidelines for Parents */}
        {printSpec.kind === 'guidelines' && (
          <div className="print-sheet bg-white mx-auto p-6 border-2 border-slate-800 shadow-sm text-black max-w-[780px] space-y-3">
            <DocHeader heading="Guidelines for Parents" sub={`Academic Session: ${sessionLabel}`} />
            {guidelines.map((sec, i) => (
              <div key={i} className="border border-black p-3 text-xs">
                <div className="font-extrabold uppercase tracking-wide mb-1">{sec.title}</div>
                <ul className="list-disc pl-5 space-y-0.5">
                  {sec.bullets.split('\n').filter((l) => l.trim()).map((line, j) => (
                    <li key={j}>{line.trim()}</li>
                  ))}
                </ul>
              </div>
            ))}
            <div className="flex items-end justify-between pt-8 px-4">
              <OfficialSignature role="accountant" label="Vice Principal (Admin)" />
              <OfficialSignature role="principal" label="Principal" showStamp />
            </div>
          </div>
        )}

        {/* 6. Institution Rules */}
        {printSpec.kind === 'rules' && (
          <div className="print-sheet bg-white mx-auto p-6 border-2 border-slate-800 shadow-sm text-black max-w-[780px] space-y-3">
            <DocHeader heading="Institution Rules & Regulations" sub={`Ref: ${rules.doc_ref} | Academic Session: ${sessionLabel}`} />
            {rules.sections.map((sec, i) => (
              <div key={i} className="border border-black p-3 text-xs">
                <div className="font-extrabold uppercase tracking-wide mb-1">{sec.title}</div>
                <div className="whitespace-pre-line leading-relaxed">{sec.items}</div>
              </div>
            ))}
            <div className="border border-black bg-slate-50 p-3 text-xs space-y-3">
              <div className="font-extrabold uppercase tracking-wide">Parent / Guardian Undertaking &amp; Declaration</div>
              <div>☑ {rules.declaration}</div>
              <div className="grid grid-cols-2 gap-4 pt-2">
                <div>Student Name: ___________________________</div>
                <div>Class / Roll No: ________________________</div>
                <div>Parent / Guardian Name: _________________</div>
                <div>Contact Number: _________________________</div>
                <div>Parent / Guardian Signature: _____________</div>
                <div>Date: __________________________________</div>
              </div>
            </div>
            <div className="flex items-end justify-between pt-6 px-4">
              <OfficialSignature role="accountant" label="Controller / Admin Head" />
              <OfficialSignature role="principal" label="Principal" showStamp />
            </div>
          </div>
        )}
      </div>
    );
  }

  // ===== MODULE DIRECTORY HUB (Matches Student's Record & Examination style 1:1) =====
  if (view === 'hub') {
    const q = hubFilter.trim().toLowerCase();
    const columns = [
      {
        title: 'Pre-Admission & Evaluation',
        items: [
          { label: 'Entry Test Record', icon: ClipboardCheck, target: 'record' as EntrySubView },
          { label: 'Interview Proforma', icon: UserCheck, target: 'interview' as EntrySubView },
          { label: 'Call Letter', icon: Mail, target: 'call-letter' as EntrySubView },
        ],
      },
      {
        title: 'Onboarding & Handouts',
        items: [
          { label: 'Joining Instructions', icon: FileCheck2, target: 'joining' as EntrySubView },
          { label: 'Guidelines for Parents', icon: Users, target: 'guidelines' as EntrySubView },
          { label: 'Institution Rules', icon: BookOpen, target: 'rules' as EntrySubView },
        ],
      },
    ];
    const filteredCols = q
      ? columns
          .map((c) => ({ ...c, items: c.items.filter((i) => i.label.toLowerCase().includes(q)) }))
          .filter((c) => c.items.length > 0)
      : columns;

    return (
      <div className="space-y-5 max-w-[1500px] mx-auto">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <h1 className="text-xl font-bold text-slate-900">Entry Test — Module Directory</h1>
            <p className="text-xs text-slate-500">
              Manage pre-admission registrations, written test marks, interviews, call letters, joining checklists, and school rules separately from enrolled students.
            </p>
          </div>
          <div className="relative w-full sm:w-72">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              value={hubFilter}
              onChange={(e) => setHubFilter(e.target.value)}
              placeholder="Filter entry test modules..."
              className="w-full pl-9 pr-3 py-2 text-xs sm:text-sm bg-white border border-slate-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-blue-500/30 focus:border-blue-500"
            />
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
          {filteredCols.map((col) => (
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
                      type="button"
                      onClick={() => setView(item.target)}
                      className="w-full flex items-center gap-3 px-3 py-2.5 rounded-xl text-sm text-slate-700 hover:bg-blue-50 hover:text-blue-700 transition text-left font-medium"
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

        {/* Quick stats card */}
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
          <div className="bg-white rounded-2xl border border-slate-200 p-4">
            <div className="text-[11px] font-bold uppercase text-slate-400">Total Candidates</div>
            <div className="text-2xl font-extrabold text-slate-900 mt-1">{candidates.length}</div>
          </div>
          <div className="bg-white rounded-2xl border border-slate-200 p-4">
            <div className="text-[11px] font-bold uppercase text-emerald-600">Written Passed</div>
            <div className="text-2xl font-extrabold text-emerald-700 mt-1">{candidates.filter((c) => calcTest(c).pass).length}</div>
          </div>
          <div className="bg-white rounded-2xl border border-slate-200 p-4">
            <div className="text-[11px] font-bold uppercase text-blue-600">Selected</div>
            <div className="text-2xl font-extrabold text-blue-700 mt-1">{candidates.filter((c) => c.selection_status === 'Selected').length}</div>
          </div>
          <div className="bg-white rounded-2xl border border-slate-200 p-4">
            <div className="text-[11px] font-bold uppercase text-amber-600">Pending Review</div>
            <div className="text-2xl font-extrabold text-amber-700 mt-1">{candidates.filter((c) => c.selection_status === 'Pending').length}</div>
          </div>
        </div>
      </div>
    );
  }

  const SubHeader = ({ title, subtitle, right }: { title: string; subtitle: string; right?: React.ReactNode }) => (
    <div className="flex flex-wrap items-center justify-between gap-3">
      <div>
        <h1 className="text-xl font-bold text-slate-900">{title}</h1>
        <p className="text-xs text-slate-500">{subtitle}</p>
      </div>
      <div className="flex items-center gap-2">
        {right}
        <button
          type="button"
          onClick={() => setView('hub')}
          className="px-3.5 py-2 bg-white hover:bg-slate-50 border border-slate-200 rounded-xl text-xs font-bold text-slate-700 flex items-center gap-1.5 shadow-sm"
        >
          <ArrowLeft className="w-4 h-4 text-blue-600" /> Back to Entry Test
        </button>
      </div>
    </div>
  );

  // ===== 1. ENTRY TEST RECORD =====
  if (view === 'record') {
    const t = calcTest(form);
    return (
      <div className="space-y-4 max-w-[1500px] mx-auto">
        <SubHeader
          title="Entry Test Record"
          subtitle="Candidate registration, subject-wise marks entry, and merit list history."
          right={
            <button
              type="button"
              onClick={() => {
                setPaperSize('A4 portrait');
                setPrintSpec({ kind: 'merit-list', candidates: filteredCandidates, classFilter });
              }}
              className="px-3.5 py-2 bg-blue-600 hover:bg-blue-700 text-white rounded-xl text-xs font-bold flex items-center gap-1.5 shadow-sm"
            >
              <Printer className="w-4 h-4" /> Print Merit List ({filteredCandidates.length})
            </button>
          }
        />

        <form onSubmit={handleSaveCandidate} className="grid grid-cols-1 lg:grid-cols-2 gap-4">
          <div className="bg-white rounded-2xl border border-slate-200 shadow-sm p-4 space-y-3 text-xs">
            <div className="text-xs font-bold uppercase tracking-wider text-slate-400 border-b border-slate-100 pb-1.5">
              1. Student Registration Details
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block font-semibold text-slate-600 mb-1">Roll No.</label>
                <input value={form.roll_no} onChange={(e) => setForm({ ...form, roll_no: e.target.value })} className="w-full px-2.5 py-1.5 border border-slate-300 rounded-lg font-mono font-bold" />
              </div>
              <div>
                <label className="block font-semibold text-slate-600 mb-1">Test Date</label>
                <input type="date" value={form.test_date} onChange={(e) => setForm({ ...form, test_date: e.target.value })} className="w-full px-2.5 py-1.5 border border-slate-300 rounded-lg font-mono" />
              </div>
              <div>
                <label className="block font-semibold text-slate-600 mb-1">Student Name *</label>
                <input value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} className="w-full px-2.5 py-1.5 border border-slate-300 rounded-lg" />
              </div>
              <div>
                <label className="block font-semibold text-slate-600 mb-1">Father's Name</label>
                <input value={form.father_name} onChange={(e) => setForm({ ...form, father_name: e.target.value })} className="w-full px-2.5 py-1.5 border border-slate-300 rounded-lg" />
              </div>
              <div>
                <label className="block font-semibold text-slate-600 mb-1">Class Applied</label>
                <select value={form.class_applied} onChange={(e) => setForm({ ...form, class_applied: e.target.value })} className="w-full px-2.5 py-1.5 border border-slate-300 rounded-lg bg-white">
                  {CLASS_OPTIONS.map((cl) => <option key={cl} value={cl}>{cl}</option>)}
                </select>
              </div>
              <div>
                <label className="block font-semibold text-slate-600 mb-1">CNIC / B-Form</label>
                <input value={form.cnic} onChange={(e) => setForm({ ...form, cnic: e.target.value })} placeholder="35202-..." className="w-full px-2.5 py-1.5 border border-slate-300 rounded-lg font-mono" />
              </div>
              <div className="sm:col-span-2">
                <label className="block font-semibold text-slate-600 mb-1">Parent Mobile No.</label>
                <input value={form.mobile} onChange={(e) => setForm({ ...form, mobile: e.target.value })} placeholder="03xx-xxxxxxx" className="w-full px-2.5 py-1.5 border border-slate-300 rounded-lg font-mono" />
              </div>
            </div>
          </div>

          <div className="bg-white rounded-2xl border border-slate-200 shadow-sm p-4 space-y-3 text-xs flex flex-col">
            <div className="text-xs font-bold uppercase tracking-wider text-slate-400 border-b border-slate-100 pb-1.5">
              2. Test Marks &amp; Assessment
            </div>
            <div className="grid grid-cols-2 sm:grid-cols-5 gap-2.5">
              <div>
                <label className="block font-semibold text-slate-600 mb-1">Max / Subj</label>
                <input type="number" value={form.max_per_subject} onChange={(e) => setForm({ ...form, max_per_subject: Number(e.target.value) || 100 })} className="w-full px-2 py-1.5 border border-slate-300 rounded-lg text-right font-mono" />
              </div>
              <div>
                <label className="block font-semibold text-slate-600 mb-1">English</label>
                <input type="number" value={form.english} onFocus={(e) => e.target.select()} onChange={(e) => setForm({ ...form, english: Number(e.target.value) || 0 })} className="w-full px-2 py-1.5 border border-slate-300 rounded-lg text-right font-mono" />
              </div>
              <div>
                <label className="block font-semibold text-slate-600 mb-1">Math</label>
                <input type="number" value={form.math} onFocus={(e) => e.target.select()} onChange={(e) => setForm({ ...form, math: Number(e.target.value) || 0 })} className="w-full px-2 py-1.5 border border-slate-300 rounded-lg text-right font-mono" />
              </div>
              <div>
                <label className="block font-semibold text-slate-600 mb-1">Science</label>
                <input type="number" value={form.science} onFocus={(e) => e.target.select()} onChange={(e) => setForm({ ...form, science: Number(e.target.value) || 0 })} className="w-full px-2 py-1.5 border border-slate-300 rounded-lg text-right font-mono" />
              </div>
              <div>
                <label className="block font-semibold text-slate-600 mb-1">Gen. Know.</label>
                <input type="number" value={form.gk} onFocus={(e) => e.target.select()} onChange={(e) => setForm({ ...form, gk: Number(e.target.value) || 0 })} className="w-full px-2 py-1.5 border border-slate-300 rounded-lg text-right font-mono" />
              </div>
            </div>

            <div className="grid grid-cols-3 gap-2.5 pt-1">
              <div className="bg-slate-50 border border-slate-200 rounded-xl p-2.5 text-center">
                <div className="text-[10px] font-bold uppercase text-slate-400">Total Marks</div>
                <div className="text-lg font-extrabold font-mono text-slate-900">{t.total}</div>
              </div>
              <div className="bg-blue-50 border border-blue-200 rounded-xl p-2.5 text-center">
                <div className="text-[10px] font-bold uppercase text-blue-600">Obtained ({t.pct.toFixed(1)}%)</div>
                <div className="text-lg font-extrabold font-mono text-blue-900">{t.obt}</div>
              </div>
              <div className={`rounded-xl p-2.5 text-center border ${t.pass ? 'bg-emerald-50 border-emerald-200' : 'bg-red-50 border-red-200'}`}>
                <div className={`text-[10px] font-bold uppercase ${t.pass ? 'text-emerald-600' : 'text-red-600'}`}>Status</div>
                <div className={`text-lg font-extrabold ${t.pass ? 'text-emerald-700' : 'text-red-700'}`}>{t.pass ? 'PASS' : 'FAIL'}</div>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2 pt-2 mt-auto">
              <button type="submit" className="px-4 py-2 bg-emerald-600 hover:bg-emerald-700 text-white rounded-xl font-bold flex items-center gap-1.5">
                <Save className="w-3.5 h-3.5" /> Save Record
              </button>
              <button
                type="button"
                onClick={() => {
                  if (!form.name.trim()) { showToast('Enter or select a candidate first.', 'error'); return; }
                  setPaperSize('A4 portrait');
                  setPrintSpec({ kind: 'result-card', candidate: form });
                }}
                className="px-4 py-2 bg-blue-600 hover:bg-blue-700 text-white rounded-xl font-bold flex items-center gap-1.5"
              >
                <Printer className="w-3.5 h-3.5" /> Print Result Card
              </button>
              <button
                type="button"
                onClick={() => setForm(emptyCandidate(candidates.length + 1))}
                className="px-3.5 py-2 bg-white hover:bg-slate-50 border border-slate-300 rounded-xl font-bold flex items-center gap-1.5"
              >
                <Plus className="w-3.5 h-3.5" /> New Record
              </button>
            </div>
          </div>
        </form>

        {/* History Table */}
        <div className="bg-white rounded-2xl border border-slate-200 shadow-sm p-4 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="text-xs font-bold uppercase tracking-wider text-slate-400">
              Candidate Records &amp; Test History ({filteredCandidates.length})
            </div>
            <div className="flex items-center gap-2 text-xs">
              <div className="relative">
                <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
                <input
                  value={searchQ}
                  onChange={(e) => setSearchQ(e.target.value)}
                  placeholder="Search Roll No / Name..."
                  className="pl-8 pr-2.5 py-1.5 border border-slate-200 rounded-lg"
                />
              </div>
              <select value={classFilter} onChange={(e) => setClassFilter(e.target.value)} className="px-2.5 py-1.5 border border-slate-200 rounded-lg bg-white">
                <option value="All">All Classes</option>
                {CLASS_OPTIONS.map((cl) => <option key={cl} value={cl}>{cl}</option>)}
              </select>
            </div>
          </div>

          <div className="overflow-x-auto border border-slate-200 rounded-xl">
            <table className="w-full text-xs border-collapse whitespace-nowrap">
              <thead className="bg-slate-50 border-b border-slate-200 font-bold text-slate-700">
                <tr>
                  <th className="px-2.5 py-2 text-center">#</th>
                  <th className="px-2.5 py-2 text-left">Roll No</th>
                  <th className="px-2.5 py-2 text-left">Student Name</th>
                  <th className="px-2.5 py-2 text-left">Father's Name</th>
                  <th className="px-2.5 py-2 text-center">Class Applied</th>
                  <th className="px-2.5 py-2 text-center">Test Date</th>
                  <th className="px-2.5 py-2 text-right">Obtained / Total</th>
                  <th className="px-2.5 py-2 text-center">Status</th>
                  <th className="px-2.5 py-2 text-center">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {filteredCandidates.map((c, i) => {
                  const st = calcTest(c);
                  return (
                    <tr key={c.id} className="hover:bg-blue-50/40">
                      <td className="px-2.5 py-1.5 text-center text-slate-500">{i + 1}</td>
                      <td className="px-2.5 py-1.5 font-mono font-bold text-slate-900">{c.roll_no}</td>
                      <td className="px-2.5 py-1.5 font-semibold">{c.name}</td>
                      <td className="px-2.5 py-1.5 text-slate-600">{c.father_name || '-'}</td>
                      <td className="px-2.5 py-1.5 text-center">{c.class_applied}</td>
                      <td className="px-2.5 py-1.5 text-center font-mono">{c.test_date}</td>
                      <td className="px-2.5 py-1.5 text-right font-mono font-bold">{st.obt} / {st.total}</td>
                      <td className="px-2.5 py-1.5 text-center">
                        <span className={`px-2 py-0.5 rounded-full font-bold text-[10px] ${st.pass ? 'bg-emerald-100 text-emerald-700' : 'bg-red-100 text-red-700'}`}>
                          {st.pass ? 'PASS' : 'FAIL'}
                        </span>
                      </td>
                      <td className="px-2.5 py-1.5 text-center">
                        <div className="flex items-center justify-center gap-1">
                          <button type="button" onClick={() => setForm(c)} className="px-2 py-1 bg-slate-100 hover:bg-blue-100 rounded text-[11px] font-semibold">Edit</button>
                          <button
                            type="button"
                            onClick={() => { setPaperSize('A4 portrait'); setPrintSpec({ kind: 'result-card', candidate: c }); }}
                            className="px-2 py-1 bg-blue-50 hover:bg-blue-100 text-blue-700 rounded text-[11px] font-semibold"
                          >
                            Print
                          </button>
                          <button type="button" onClick={() => handleDeleteCandidate(c.id)} className="p-1 text-red-600 hover:bg-red-50 rounded">
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })}
                {filteredCandidates.length === 0 && (
                  <tr>
                    <td colSpan={9} className="py-8 text-center text-slate-400">No entry test candidates yet. Add one above.</td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </div>
      </div>
    );
  }

  // ===== 2. INTERVIEW PROFORMA =====
  if (view === 'interview') {
    const iv = calcInterview(form);
    return (
      <div className="space-y-4 max-w-[1100px] mx-auto">
        <SubHeader title="Interview Proforma" subtitle="Evaluate written-test candidates with interview scores, remarks, and final selection status." />

        <div className="bg-white rounded-2xl border border-slate-200 shadow-sm p-5 space-y-4 text-xs">
          <div className="grid grid-cols-1 sm:grid-cols-4 gap-3">
            <div className="sm:col-span-2">
              <label className="block font-semibold text-slate-600 mb-1">Select Registered Candidate</label>
              <select
                value={candidates.some((c) => c.id === form.id) ? form.id : ''}
                onChange={(e) => {
                  const found = candidates.find((c) => c.id === e.target.value);
                  if (found) setForm(found);
                }}
                className="w-full px-2.5 py-2 border border-slate-300 rounded-lg bg-white font-semibold"
              >
                <option value="">-- Choose Candidate --</option>
                {candidates.map((c) => (
                  <option key={c.id} value={c.id}>{c.roll_no} — {c.name} ({c.class_applied})</option>
                ))}
              </select>
            </div>
            <div>
              <label className="block font-semibold text-slate-600 mb-1">Interview Date</label>
              <input type="date" value={form.interview_date} onChange={(e) => setForm({ ...form, interview_date: e.target.value })} className="w-full px-2.5 py-2 border border-slate-300 rounded-lg font-mono" />
            </div>
            <div>
              <label className="block font-semibold text-slate-600 mb-1">Panel Board</label>
              <input value={form.panel_board} onChange={(e) => setForm({ ...form, panel_board: e.target.value })} className="w-full px-2.5 py-2 border border-slate-300 rounded-lg" />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-2 border-t border-slate-100">
            {([
              ['Confidence & Composure', 'score_confidence'],
              ['Communication & Expression', 'score_communication'],
              ['Subject Knowledge', 'score_knowledge'],
              ['Behavior & Demeanor', 'score_behavior'],
            ] as const).map(([lbl, key]) => (
              <div key={key} className="flex items-center justify-between gap-3 bg-slate-50 border border-slate-200 rounded-xl px-3 py-2">
                <span className="font-semibold text-slate-700">{lbl}</span>
                <div className="flex items-center gap-2">
                  <input
                    type="number"
                    min={0}
                    max={10}
                    value={form[key]}
                    onChange={(e) => setForm({ ...form, [key]: Math.min(10, Math.max(0, Number(e.target.value) || 0)) })}
                    className="w-16 px-2 py-1 border border-slate-300 rounded-lg bg-white text-center font-mono font-bold"
                  />
                  <span className="text-slate-500 font-semibold w-16">/ 10 ({scoreLabel(form[key])})</span>
                </div>
              </div>
            ))}
          </div>

          <div className="bg-blue-50 border border-blue-200 rounded-xl px-4 py-2.5 flex items-center justify-between font-bold text-blue-900">
            <span>Total Interview Score: {iv.obt} / 40</span>
            <span>Percentage: {iv.pct.toFixed(1)}% ({iv.rating})</span>
          </div>

          <div>
            <label className="block font-semibold text-slate-600 mb-1">Panel Remarks &amp; Observations</label>
            <textarea rows={3} value={form.interview_remarks} onChange={(e) => setForm({ ...form, interview_remarks: e.target.value })} className="w-full px-3 py-2 border border-slate-300 rounded-xl" />
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
            <div className="flex items-center gap-3 font-bold">
              {(['Selected', 'Waitlisted', 'Rejected', 'Pending'] as const).map((st) => (
                <label key={st} className="flex items-center gap-1.5 cursor-pointer">
                  <input type="radio" checked={form.selection_status === st} onChange={() => setForm({ ...form, selection_status: st })} />
                  <span className={st === 'Selected' ? 'text-emerald-700' : st === 'Rejected' ? 'text-red-700' : 'text-slate-700'}>{st}</span>
                </label>
              ))}
            </div>
            <div className="flex items-center gap-2">
              <button type="button" onClick={handleSaveInterview} className="px-4 py-2 bg-emerald-600 hover:bg-emerald-700 text-white rounded-xl font-bold flex items-center gap-1.5">
                <Save className="w-3.5 h-3.5" /> Save Evaluation
              </button>
              <button
                type="button"
                onClick={() => {
                  if (!candidates.some((c) => c.id === form.id)) { showToast('Select a candidate first.', 'error'); return; }
                  setPaperSize('A4 portrait');
                  setPrintSpec({ kind: 'interview-proforma', candidate: form });
                }}
                className="px-4 py-2 bg-blue-600 hover:bg-blue-700 text-white rounded-xl font-bold flex items-center gap-1.5"
              >
                <Printer className="w-3.5 h-3.5" /> Print Proforma
              </button>
            </div>
          </div>
        </div>
      </div>
    );
  }

  // ===== 3. CALL LETTER =====
  if (view === 'call-letter') {
    return (
      <div className="space-y-4 max-w-[1400px] mx-auto">
        <SubHeader title="Call Letter" subtitle="Schedule entry tests & interviews and print official call letters for candidates." />
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 text-xs">
          <div className="lg:col-span-5 bg-white rounded-2xl border border-slate-200 shadow-sm p-4 space-y-3">
            <div className="text-xs font-bold uppercase tracking-wider text-slate-400 border-b border-slate-100 pb-1">
              Test &amp; Interview Schedule
            </div>
            <div className="grid grid-cols-2 gap-2.5">
              <div><label className="block font-semibold text-slate-600 mb-1">Test Date</label><input type="date" value={callCfg.test_date} onChange={(e) => setCallCfg({ ...callCfg, test_date: e.target.value })} className="w-full px-2 py-1.5 border border-slate-300 rounded-lg font-mono" /></div>
              <div><label className="block font-semibold text-slate-600 mb-1">Reporting Time</label><input value={callCfg.reporting_time} onChange={(e) => setCallCfg({ ...callCfg, reporting_time: e.target.value })} className="w-full px-2 py-1.5 border border-slate-300 rounded-lg" /></div>
              <div><label className="block font-semibold text-slate-600 mb-1">Entry Test Time</label><input value={callCfg.test_time} onChange={(e) => setCallCfg({ ...callCfg, test_time: e.target.value })} className="w-full px-2 py-1.5 border border-slate-300 rounded-lg" /></div>
              <div><label className="block font-semibold text-slate-600 mb-1">Interview Time</label><input value={callCfg.interview_time} onChange={(e) => setCallCfg({ ...callCfg, interview_time: e.target.value })} className="w-full px-2 py-1.5 border border-slate-300 rounded-lg" /></div>
              <div className="col-span-2"><label className="block font-semibold text-slate-600 mb-1">Venue</label><input value={callCfg.venue} onChange={(e) => setCallCfg({ ...callCfg, venue: e.target.value })} className="w-full px-2 py-1.5 border border-slate-300 rounded-lg" /></div>
              <div className="col-span-2"><label className="block font-semibold text-slate-600 mb-1">Important Instructions</label><textarea rows={4} value={callCfg.instructions} onChange={(e) => setCallCfg({ ...callCfg, instructions: e.target.value })} className="w-full px-2.5 py-1.5 border border-slate-300 rounded-lg" /></div>
            </div>
            <button
              type="button"
              onClick={() => { saveJson(STORAGE_CALL_CFG, callCfg); showToast('Call Letter schedule saved.', 'success'); }}
              className="px-4 py-2 bg-emerald-600 hover:bg-emerald-700 text-white rounded-xl font-bold flex items-center gap-1.5"
            >
              <Save className="w-3.5 h-3.5" /> Save Schedule
            </button>
          </div>

          <div className="lg:col-span-7 bg-white rounded-2xl border border-slate-200 shadow-sm p-4 space-y-3">
            <div className="flex items-center justify-between border-b border-slate-100 pb-1">
              <div className="text-xs font-bold uppercase tracking-wider text-slate-400">Select Candidate</div>
              <button
                type="button"
                disabled={!activeCallCandidate}
                onClick={() => {
                  if (!activeCallCandidate) return;
                  saveJson(STORAGE_CALL_CFG, callCfg);
                  setPaperSize('A4 portrait');
                  setPrintSpec({ kind: 'call-letter', candidate: activeCallCandidate });
                }}
                className="px-3.5 py-1.5 bg-blue-600 hover:bg-blue-700 disabled:opacity-40 text-white rounded-lg font-bold flex items-center gap-1.5"
              >
                <Printer className="w-3.5 h-3.5" /> Print Call Letter
              </button>
            </div>
            <div className="max-h-72 overflow-y-auto divide-y divide-slate-100 border border-slate-200 rounded-xl">
              {candidates.map((c) => (
                <button
                  key={c.id}
                  type="button"
                  onClick={() => setSelectedCallId(c.id)}
                  className={`w-full px-3 py-2 flex items-center justify-between text-left transition ${
                    activeCallCandidate?.id === c.id ? 'bg-blue-50 text-blue-800 font-bold' : 'hover:bg-slate-50'
                  }`}
                >
                  <span><span className="font-mono mr-2">{c.roll_no}</span>{c.name} ({c.class_applied})</span>
                  <span className="text-[10px] px-2 py-0.5 rounded-full bg-slate-100 text-slate-600">{c.selection_status}</span>
                </button>
              ))}
              {candidates.length === 0 && (
                <div className="py-8 text-center text-slate-400">Register candidates in Entry Test Record first.</div>
              )}
            </div>
          </div>
        </div>
      </div>
    );
  }

  // ===== 4. JOINING INSTRUCTIONS =====
  if (view === 'joining') {
    return (
      <div className="space-y-4 max-w-[1100px] mx-auto">
        <SubHeader
          title="Joining Instructions"
          subtitle="Maintain the editable pre-joining checklist, fee deadline, uniform details, and first-day schedule."
          right={
            <button
              type="button"
              onClick={() => { saveJson(STORAGE_JOINING, joining); setPaperSize('A4 portrait'); setPrintSpec({ kind: 'joining' }); }}
              className="px-3.5 py-2 bg-blue-600 hover:bg-blue-700 text-white rounded-xl text-xs font-bold flex items-center gap-1.5"
            >
              <Printer className="w-4 h-4" /> Print Joining Instructions
            </button>
          }
        />
        <div className="bg-white rounded-2xl border border-slate-200 shadow-sm p-5 space-y-4 text-xs">
          <div>
            <label className="block font-bold text-slate-600 mb-1">Required Admission Documents</label>
            <div className="space-y-1.5 mb-2">
              {joining.documents.map((doc, idx) => (
                <div key={idx} className="flex items-center justify-between gap-2 bg-slate-50 border border-slate-200 rounded-lg px-3 py-1.5">
                  <span className="flex items-center gap-2"><CheckCircle2 className="w-3.5 h-3.5 text-emerald-600 shrink-0" />{doc}</span>
                  <button type="button" onClick={() => setJoining({ ...joining, documents: joining.documents.filter((_, i) => i !== idx) })} className="text-red-600 hover:bg-red-50 p-1 rounded">
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              ))}
            </div>
            <div className="flex gap-2">
              <input value={newDocText} onChange={(e) => setNewDocText(e.target.value)} placeholder="Add required document..." className="flex-1 px-2.5 py-1.5 border border-slate-300 rounded-lg" />
              <button
                type="button"
                onClick={() => {
                  if (!newDocText.trim()) return;
                  setJoining({ ...joining, documents: [...joining.documents, newDocText.trim()] });
                  setNewDocText('');
                }}
                className="px-3 py-1.5 bg-slate-800 text-white rounded-lg font-bold"
              >
                + Add
              </button>
            </div>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div><label className="block font-bold text-slate-600 mb-1">Fee Deadline</label><input value={joining.fee_deadline} onChange={(e) => setJoining({ ...joining, fee_deadline: e.target.value })} className="w-full px-2.5 py-1.5 border border-slate-300 rounded-lg" /></div>
            <div><label className="block font-bold text-slate-600 mb-1">Bank Details</label><input value={joining.bank_details} onChange={(e) => setJoining({ ...joining, bank_details: e.target.value })} className="w-full px-2.5 py-1.5 border border-slate-300 rounded-lg" /></div>
            <div className="sm:col-span-2"><label className="block font-bold text-slate-600 mb-1">Fee Note</label><input value={joining.fee_note} onChange={(e) => setJoining({ ...joining, fee_note: e.target.value })} className="w-full px-2.5 py-1.5 border border-slate-300 rounded-lg" /></div>
            <div className="sm:col-span-2"><label className="block font-bold text-slate-600 mb-1">Uniform Details</label><textarea rows={3} value={joining.uniform_details} onChange={(e) => setJoining({ ...joining, uniform_details: e.target.value })} className="w-full px-2.5 py-1.5 border border-slate-300 rounded-lg" /></div>
            <div><label className="block font-bold text-slate-600 mb-1">First Day Date</label><input value={joining.reporting_date} onChange={(e) => setJoining({ ...joining, reporting_date: e.target.value })} className="w-full px-2.5 py-1.5 border border-slate-300 rounded-lg" /></div>
            <div><label className="block font-bold text-slate-600 mb-1">Reporting Time</label><input value={joining.reporting_time} onChange={(e) => setJoining({ ...joining, reporting_time: e.target.value })} className="w-full px-2.5 py-1.5 border border-slate-300 rounded-lg" /></div>
            <div className="sm:col-span-2"><label className="block font-bold text-slate-600 mb-1">Venue</label><input value={joining.venue} onChange={(e) => setJoining({ ...joining, venue: e.target.value })} className="w-full px-2.5 py-1.5 border border-slate-300 rounded-lg" /></div>
            <div className="sm:col-span-2"><label className="block font-bold text-slate-600 mb-1">Schedule Notes</label><textarea rows={3} value={joining.schedule_notes} onChange={(e) => setJoining({ ...joining, schedule_notes: e.target.value })} className="w-full px-2.5 py-1.5 border border-slate-300 rounded-lg" /></div>
          </div>
          <div className="flex gap-2">
            <button type="button" onClick={() => { saveJson(STORAGE_JOINING, joining); showToast('Joining Instructions saved.', 'success'); }} className="px-4 py-2 bg-emerald-600 hover:bg-emerald-700 text-white rounded-xl font-bold flex items-center gap-1.5">
              <Save className="w-3.5 h-3.5" /> Save Template
            </button>
            <button type="button" onClick={() => { setJoining(DEFAULT_JOINING); saveJson(STORAGE_JOINING, DEFAULT_JOINING); showToast('Restored default template.', 'info'); }} className="px-3.5 py-2 bg-white border border-slate-300 rounded-xl font-bold flex items-center gap-1.5">
              <RotateCcw className="w-3.5 h-3.5" /> Reset Default
            </button>
          </div>
        </div>
      </div>
    );
  }

  // ===== 5. GUIDELINES FOR PARENTS =====
  if (view === 'guidelines') {
    return (
      <div className="space-y-4 max-w-[1100px] mx-auto">
        <SubHeader
          title="Guidelines for Parents"
          subtitle="Customizable parent handout covering timings, attendance, PTMs, and pick-up security rules."
          right={
            <button
              type="button"
              onClick={() => { saveJson(STORAGE_GUIDELINES, guidelines); setPaperSize('A4 portrait'); setPrintSpec({ kind: 'guidelines' }); }}
              className="px-3.5 py-2 bg-blue-600 hover:bg-blue-700 text-white rounded-xl text-xs font-bold flex items-center gap-1.5"
            >
              <Printer className="w-4 h-4" /> Print Handout
            </button>
          }
        />
        <div className="bg-white rounded-2xl border border-slate-200 shadow-sm p-5 space-y-4 text-xs">
          {guidelines.map((sec, idx) => (
            <div key={idx} className="space-y-1.5">
              <input
                value={sec.title}
                onChange={(e) => setGuidelines(guidelines.map((g, i) => (i === idx ? { ...g, title: e.target.value } : g)))}
                className="w-full px-2.5 py-1.5 border border-slate-300 rounded-lg font-bold bg-slate-50"
              />
              <textarea
                rows={4}
                value={sec.bullets}
                onChange={(e) => setGuidelines(guidelines.map((g, i) => (i === idx ? { ...g, bullets: e.target.value } : g)))}
                className="w-full px-2.5 py-1.5 border border-slate-300 rounded-lg"
              />
            </div>
          ))}
          <div className="flex gap-2">
            <button type="button" onClick={() => { saveJson(STORAGE_GUIDELINES, guidelines); showToast('Guidelines saved.', 'success'); }} className="px-4 py-2 bg-emerald-600 hover:bg-emerald-700 text-white rounded-xl font-bold flex items-center gap-1.5">
              <Save className="w-3.5 h-3.5" /> Save Changes
            </button>
            <button type="button" onClick={() => { setGuidelines(DEFAULT_GUIDELINES); saveJson(STORAGE_GUIDELINES, DEFAULT_GUIDELINES); showToast('Restored defaults.', 'info'); }} className="px-3.5 py-2 bg-white border border-slate-300 rounded-xl font-bold flex items-center gap-1.5">
              <RotateCcw className="w-3.5 h-3.5" /> Restore Default
            </button>
          </div>
        </div>
      </div>
    );
  }

  // ===== 6. INSTITUTION RULES =====
  return (
    <div className="space-y-4 max-w-[1100px] mx-auto">
      <SubHeader
        title="Institution Rules & Regulations"
        subtitle="Numbered school code of conduct with parent/guardian undertaking and signature block."
        right={
          <button
            type="button"
            onClick={() => { saveJson(STORAGE_RULES, rules); setPaperSize('A4 portrait'); setPrintSpec({ kind: 'rules' }); }}
            className="px-3.5 py-2 bg-blue-600 hover:bg-blue-700 text-white rounded-xl text-xs font-bold flex items-center gap-1.5"
          >
            <Printer className="w-4 h-4" /> Print Rules Form
          </button>
        }
      />
      <div className="bg-white rounded-2xl border border-slate-200 shadow-sm p-5 space-y-4 text-xs">
        <div className="w-52">
          <label className="block font-bold text-slate-600 mb-1">Document Ref #</label>
          <input value={rules.doc_ref} onChange={(e) => setRules({ ...rules, doc_ref: e.target.value })} className="w-full px-2.5 py-1.5 border border-slate-300 rounded-lg font-mono" />
        </div>
        {rules.sections.map((sec, idx) => (
          <div key={idx} className="space-y-1.5">
            <input
              value={sec.title}
              onChange={(e) => setRules({ ...rules, sections: rules.sections.map((s, i) => (i === idx ? { ...s, title: e.target.value } : s)) })}
              className="w-full px-2.5 py-1.5 border border-slate-300 rounded-lg font-bold bg-slate-50"
            />
            <textarea
              rows={4}
              value={sec.items}
              onChange={(e) => setRules({ ...rules, sections: rules.sections.map((s, i) => (i === idx ? { ...s, items: e.target.value } : s)) })}
              className="w-full px-2.5 py-1.5 border border-slate-300 rounded-lg"
            />
          </div>
        ))}
        <div>
          <label className="block font-bold text-slate-600 mb-1">Parent / Guardian Declaration Text</label>
          <textarea rows={2} value={rules.declaration} onChange={(e) => setRules({ ...rules, declaration: e.target.value })} className="w-full px-2.5 py-1.5 border border-slate-300 rounded-lg" />
        </div>
        <div className="flex gap-2">
          <button type="button" onClick={() => { saveJson(STORAGE_RULES, rules); showToast('Institution Rules saved.', 'success'); }} className="px-4 py-2 bg-emerald-600 hover:bg-emerald-700 text-white rounded-xl font-bold flex items-center gap-1.5">
            <Save className="w-3.5 h-3.5" /> Save Rules
          </button>
          <button type="button" onClick={() => { setRules(DEFAULT_RULES); saveJson(STORAGE_RULES, DEFAULT_RULES); showToast('Restored default rules.', 'info'); }} className="px-3.5 py-2 bg-white border border-slate-300 rounded-xl font-bold flex items-center gap-1.5">
            <RotateCcw className="w-3.5 h-3.5" /> Restore Default
          </button>
        </div>
      </div>
    </div>
  );
};

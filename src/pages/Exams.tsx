import React, { useEffect, useState } from 'react';
import {
  ArrowLeft,
  Award,
  BarChart3,
  BookOpen,
  CalendarDays,
  CheckSquare,
  ClipboardCheck,
  FileSpreadsheet,
  History,
  ListChecks,
  MessageSquareText,
  Plus,
  Printer,
  Sliders,
  Trash2,
  Trophy,
} from 'lucide-react';
import { ExamResult, Student } from '../types';
import {
  AddSubjectsMaxMarks,
  DatesheetRollNoSlipModule,
  MakeAwardListModule,
  SetGradingModule,
  SetRemarksModule,
} from './ExamSettingsModules';
import {
  CompileResultsModule,
  ConductAssessmentModule,
  PositionAndPassFailModule,
  ReportCardMarksGridModule,
  ReportGridVariant,
} from './ExamReportModules';
import { useEscapeHandler } from '../utils/shortcuts';

type ExamView =
  | 'hub'
  | 'add-subjects'
  | 'set-remarks'
  | 'set-grading'
  | 'award-list'
  | 'datesheet'
  | 'report-grid'
  | 'positions'
  | 'compile'
  | 'summary'
  | 'conduct'
  | 'marks-workbench';

export const Exams: React.FC = () => {
  const [view, setView] = useState<ExamView>('hub');
  const [gridVariant, setGridVariant] = useState<ReportGridVariant>('type1');
  const [posMode, setPosMode] = useState<'positions' | 'pass_fail' | 'history'>('positions');
  const [posTerm, setPosTerm] = useState('Term 1');
  const [results, setResults] = useState<ExamResult[]>([]);
  const [admInput, setAdmInput] = useState('');
  const [student, setStudent] = useState<Student | null>(null);
  const [examName, setExamName] = useState('Term 1');
  const [subject, setSubject] = useState('English');
  const [totalMarks, setTotalMarks] = useState('100');
  const [obtainedMarks, setObtainedMarks] = useState('85');
  const [reportAdm, setReportAdm] = useState<number | null>(null);

  useEscapeHandler(() => {
    if (view === 'marks-workbench') {
      setView('hub');
      return true;
    }
    return false;
  }, [view]);

  const loadData = async () => {
    const list = await window.api.listExams({});
    setResults(list);
  };

  useEffect(() => {
    loadData();
  }, []);

  const lookupStudent = async (val: string) => {
    setAdmInput(val);
    if (!val.trim()) { setStudent(null); return; }
    const list = await window.api.listStudents({ search: val.trim() });
    const exact = list.find((s) => String(s.admission_no) === val.trim()) || list[0] || null;
    setStudent(exact);
  };

  const handleAdd = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!student) return;
    await window.api.addExamResult({
      admission_no: student.admission_no,
      student_name: student.name,
      father_name: student.father_name,
      class_name: student.class_name,
      section: student.section,
      exam_name: examName,
      subject,
      total_marks: Number(totalMarks),
      obtained_marks: Number(obtainedMarks),
    });
    setReportAdm(student.admission_no);
    loadData();
  };

  const handleDelete = async (id: number) => {
    await window.api.deleteExamResult(id);
    loadData();
  };

  const openGrid = (term: string, variant: ReportGridVariant = 'type1') => {
    setExamName(term);
    setGridVariant(variant);
    setView('report-grid');
  };

  const openPositions = (term: string, mode: 'positions' | 'pass_fail' | 'history') => {
    setPosTerm(term);
    setPosMode(mode);
    setView('positions');
  };

  const openWorkbench = (term: string) => {
    setExamName(term);
    setView('marks-workbench');
  };

  if (view === 'add-subjects') return <AddSubjectsMaxMarks onBack={() => setView('hub')} />;
  if (view === 'set-remarks') return <SetRemarksModule onBack={() => setView('hub')} />;
  if (view === 'set-grading') return <SetGradingModule onBack={() => setView('hub')} />;
  if (view === 'award-list') return <MakeAwardListModule onBack={() => setView('hub')} />;
  if (view === 'datesheet') return <DatesheetRollNoSlipModule onBack={() => setView('hub')} />;
  if (view === 'report-grid') return <ReportCardMarksGridModule examTitle={examName} variant={gridVariant} onBack={() => setView('hub')} />;
  if (view === 'positions') return <PositionAndPassFailModule initialTerm={posTerm} initialMode={posMode} onBack={() => setView('hub')} />;
  if (view === 'compile') return <CompileResultsModule mode="compile" onBack={() => setView('hub')} />;
  if (view === 'summary') return <CompileResultsModule mode="summary" onBack={() => setView('hub')} />;
  if (view === 'conduct') return <ConductAssessmentModule onBack={() => setView('hub')} />;

  if (view === 'hub') {
    const MenuBtn = ({
      icon: Icon,
      label,
      onClick,
      accent = 'text-blue-700',
    }: {
      icon: any;
      label: string;
      onClick: () => void;
      accent?: string;
    }) => (
      <button
        type="button"
        onClick={onClick}
        className="w-full flex items-center gap-2.5 px-3 py-2 bg-white/85 hover:bg-white border border-[#c3cc78] hover:border-blue-500 rounded-lg text-left text-xs font-semibold text-slate-900 shadow-xs transition"
      >
        <Icon className={`w-4 h-4 shrink-0 ${accent}`} />
        <span className="leading-tight">{label}</span>
      </button>
    );

    return (
      <div className="bg-[#f1f6bc] border-2 border-[#b5be70] rounded-2xl p-4 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#c3cc78] pb-2.5">
          <div>
            <h1 className="text-xl font-extrabold text-slate-900 tracking-tight">Examination Modules</h1>
            <p className="text-xs text-slate-700">Subjects, Remarks, Grading, Award Lists, Datesheets, Roll No. Slips &amp; Report Cards</p>
          </div>
          <button
            type="button"
            onClick={() => openWorkbench('Term 1')}
            className="px-3.5 py-1.5 bg-blue-600 hover:bg-blue-700 text-white rounded-lg text-xs font-bold flex items-center gap-1.5 shadow-sm"
          >
            <Award className="w-4 h-4" /> Quick Marks Entry &amp; Report Card
          </button>
        </div>

        {/* Top Row: Setting + Report card (Type 1) */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-3">
          {/* Setting Column */}
          <div className="lg:col-span-4 bg-[#e8eeaa] border border-[#b5be70] rounded-xl p-3 space-y-2">
            <div className="text-xs font-extrabold text-slate-900 uppercase tracking-wide border-b border-[#c3cc78] pb-1">
              Setting
            </div>
            <MenuBtn icon={BookOpen} label="1. Add Subjects/Maximum Marks" onClick={() => setView('add-subjects')} accent="text-emerald-700" />
            <MenuBtn icon={MessageSquareText} label="2. Set Remarks" onClick={() => setView('set-remarks')} accent="text-teal-700" />
            <MenuBtn icon={Sliders} label="3. Set Grading" onClick={() => setView('set-grading')} accent="text-indigo-700" />
            <MenuBtn icon={ListChecks} label="4. Make Student's Award List" onClick={() => setView('award-list')} accent="text-amber-700" />
            <MenuBtn icon={CalendarDays} label="5. Datesheet/Roll No. Slip" onClick={() => setView('datesheet')} accent="text-blue-700" />
          </div>

          {/* Report card (Type 1) */}
          <div className="lg:col-span-8 bg-[#e8eeaa] border border-[#b5be70] rounded-xl p-3 space-y-2">
            <div className="text-xs font-extrabold text-slate-900 uppercase tracking-wide border-b border-[#c3cc78] pb-1">
              Report card (Type 1)
            </div>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
              {/* Terms */}
              <div className="space-y-2.5">
                {(['Term 1', 'Term 2', 'Term 3'] as const).map((t) => (
                  <div key={t} className="bg-white/60 border border-[#c3cc78] rounded-lg p-2 space-y-1.5">
                    <MenuBtn icon={ClipboardCheck} label={t} onClick={() => openGrid(t, 'type1')} accent="text-orange-600" />
                    <div className="grid grid-cols-2 gap-1.5 text-[11px]">
                      <button type="button" onClick={() => openPositions(t, 'positions')} className="px-2 py-1 bg-white hover:bg-blue-50 border border-slate-300 rounded font-semibold">
                        Position Holders
                      </button>
                      <button type="button" onClick={() => openPositions(t, 'pass_fail')} className="px-2 py-1 bg-white hover:bg-blue-50 border border-slate-300 rounded font-semibold">
                        List of Pass/Failure
                      </button>
                    </div>
                    {t === 'Term 3' && (
                      <div className="grid grid-cols-2 gap-1.5 text-[11px]">
                        <button type="button" onClick={() => openPositions('Overall', 'positions')} className="px-2 py-1 bg-white hover:bg-blue-50 border border-slate-300 rounded font-semibold">
                          Overall Position
                        </button>
                        <button type="button" onClick={() => openPositions('Overall', 'pass_fail')} className="px-2 py-1 bg-white hover:bg-blue-50 border border-slate-300 rounded font-semibold">
                          Pass/Failure Overall
                        </button>
                      </div>
                    )}
                  </div>
                ))}
              </div>

              {/* Compile + Monthly Tests */}
              <div className="space-y-2">
                <MenuBtn icon={BarChart3} label="Compile Results per% wise" onClick={() => setView('compile')} accent="text-slate-800" />
                <MenuBtn icon={FileSpreadsheet} label="Summary of all Terms" onClick={() => setView('summary')} accent="text-slate-800" />
                <MenuBtn icon={ClipboardCheck} label="Monthly Test 1" onClick={() => openGrid('Monthly Test 1', 'type1')} accent="text-orange-600" />
                <MenuBtn icon={ClipboardCheck} label="Monthly Test 2" onClick={() => openGrid('Monthly Test 2', 'type1')} accent="text-orange-600" />
                <MenuBtn icon={ClipboardCheck} label="Monthly Test 3" onClick={() => openGrid('Monthly Test 3', 'type1')} accent="text-orange-600" />
              </div>
            </div>
          </div>
        </div>

        {/* Middle Row: Report card (Type 2, Type 3, Type 4) */}
        <div className="grid grid-cols-1 md:grid-cols-12 gap-3">
          <div className="md:col-span-6 bg-[#e8eeaa] border border-[#b5be70] rounded-xl p-3 space-y-2">
            <div className="text-xs font-extrabold text-slate-900 uppercase tracking-wide border-b border-[#c3cc78] pb-1">
              Report card (Type 2)
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
              <MenuBtn icon={BookOpen} label="Set Terms and Subjects" onClick={() => setView('add-subjects')} accent="text-amber-700" />
              <MenuBtn icon={Trophy} label="Print Position Holders" onClick={() => openPositions('Term 1', 'positions')} accent="text-amber-600" />
              <MenuBtn icon={BarChart3} label="Progress Reports" onClick={() => openGrid('Progress Reports', 'type2')} accent="text-sky-700" />
              <MenuBtn icon={History} label="Progress Report History" onClick={() => openPositions('Overall', 'history')} accent="text-indigo-700" />
              <div className="sm:col-span-2">
                <MenuBtn icon={Printer} label="Print Progress Report Cards" onClick={() => openGrid('Term 1', 'type2')} accent="text-slate-800" />
              </div>
            </div>
          </div>

          <div className="md:col-span-3 bg-[#e8eeaa] border border-[#b5be70] rounded-xl p-3 space-y-2">
            <div className="text-xs font-extrabold text-slate-900 uppercase tracking-wide border-b border-[#c3cc78] pb-1">
              Report card (Type 3)
            </div>
            <MenuBtn icon={ClipboardCheck} label="Make Progress Reports" onClick={() => openGrid('Term 1', 'type3')} accent="text-orange-600" />
            <MenuBtn icon={BookOpen} label="Subjects/Marks" onClick={() => setView('add-subjects')} accent="text-amber-700" />
          </div>

          <div className="md:col-span-3 bg-[#e8eeaa] border border-[#b5be70] rounded-xl p-3 space-y-2">
            <div className="text-xs font-extrabold text-slate-900 uppercase tracking-wide border-b border-[#c3cc78] pb-1">
              Report card (Type 4)
            </div>
            <MenuBtn icon={ClipboardCheck} label="Quick Progress Reports" onClick={() => openGrid('Quick Progress', 'type4')} accent="text-orange-600" />
          </div>
        </div>

        {/* Bottom Row: Miscellaneous Test */}
        <div className="bg-[#e8eeaa] border border-[#b5be70] rounded-xl p-3 space-y-2">
          <div className="text-xs font-extrabold text-slate-900 uppercase tracking-wide border-b border-[#c3cc78] pb-1">
            Miscellaneous Test
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-3 lg:grid-cols-5 gap-2">
            <MenuBtn icon={CalendarDays} label="Weekly Test" onClick={() => openGrid('Weekly Test', 'weekly')} accent="text-red-700" />
            <MenuBtn icon={CheckSquare} label="General Test" onClick={() => openGrid('General Test', 'weekly')} accent="text-emerald-700" />
            <MenuBtn icon={ClipboardCheck} label="Board Result" onClick={() => openGrid('Board Result', 'board')} accent="text-orange-600" />
            <MenuBtn icon={BookOpen} label="Subject Wise Test" onClick={() => openGrid('Subject Wise Test', 'weekly')} accent="text-amber-700" />
            <MenuBtn icon={MessageSquareText} label="Conduct Assessment" onClick={() => setView('conduct')} accent="text-teal-700" />
          </div>
        </div>
      </div>
    );
  }

  const reportRows = reportAdm ? results.filter((r) => r.admission_no === reportAdm) : [];
  const sumTotal = reportRows.reduce((acc, r) => acc + r.total_marks, 0);
  const sumObt = reportRows.reduce((acc, r) => acc + r.obtained_marks, 0);
  const overallPct = sumTotal > 0 ? ((sumObt / sumTotal) * 100).toFixed(1) : '0';

  return (
    <div className="space-y-5">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-xl font-bold text-slate-900">Exams, Marks &amp; Report Cards — {examName}</h1>
          <p className="text-xs text-slate-500">Enter subject-wise marks and print student report cards</p>
        </div>
        <button
          type="button"
          onClick={() => setView('hub')}
          className="px-3.5 py-2 bg-white hover:bg-slate-50 border border-slate-300 rounded-xl text-xs font-bold flex items-center gap-1.5"
        >
          <ArrowLeft className="w-4 h-4 text-amber-600" /> Back to Examination Modules
        </button>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        {/* Entry Form */}
        <form onSubmit={handleAdd} className="bg-white rounded-2xl border border-slate-200 shadow-sm p-5 space-y-3.5 h-fit no-print">
          <h2 className="font-bold text-slate-800 text-sm">Enter Subject Marks</h2>
          <div>
            <label className="block text-xs font-medium text-slate-600 mb-1">Admission # or Name</label>
            <input type="text" value={admInput} onChange={(e) => lookupStudent(e.target.value)} placeholder="e.g. 1 or Aiman" className="w-full px-3 py-2 text-sm border border-slate-200 rounded-xl" />
          </div>
          {student && (
            <div className="p-2.5 bg-blue-50 rounded-xl text-xs text-blue-800 font-medium">
              {student.name} &bull; {student.class_name} ({student.section})
            </div>
          )}
          <div>
            <label className="block text-xs font-medium text-slate-600 mb-1">Exam Name</label>
            <input type="text" value={examName} onChange={(e) => setExamName(e.target.value)} className="w-full px-3 py-2 text-sm border border-slate-200 rounded-xl" />
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-600 mb-1">Subject</label>
            <input type="text" required value={subject} onChange={(e) => setSubject(e.target.value)} className="w-full px-3 py-2 text-sm border border-slate-200 rounded-xl" />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-medium text-slate-600 mb-1">Total Marks</label>
              <input type="number" required value={totalMarks} onChange={(e) => setTotalMarks(e.target.value)} className="w-full px-3 py-2 text-sm border border-slate-200 rounded-xl" />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-600 mb-1">Obtained</label>
              <input type="number" required value={obtainedMarks} onChange={(e) => setObtainedMarks(e.target.value)} className="w-full px-3 py-2 text-sm border border-slate-200 rounded-xl" />
            </div>
          </div>
          <button type="submit" disabled={!student} className="w-full py-2.5 bg-blue-600 hover:bg-blue-700 disabled:bg-slate-300 text-white rounded-xl text-sm font-semibold flex items-center justify-center gap-1.5">
            <Plus className="w-4 h-4" /> Save Marks
          </button>
        </form>

        {/* Results & Printable Report Card */}
        <div className="lg:col-span-2 space-y-4">
          {reportAdm && reportRows.length > 0 && (
            <div className="bg-white rounded-2xl border-2 border-slate-800 p-6 shadow-sm">
              <div className="flex items-center justify-between border-b border-slate-200 pb-3 mb-4">
                <div className="flex items-center gap-2">
                  <Award className="w-6 h-6 text-blue-700" />
                  <div>
                    <h3 className="font-bold text-slate-900">STUDENT REPORT CARD</h3>
                    <p className="text-xs text-slate-500">{reportRows[0].student_name} (Adm #{reportRows[0].admission_no}) &bull; {reportRows[0].class_name}</p>
                  </div>
                </div>
                <button onClick={() => window.api.printPage()} className="no-print px-3 py-1.5 bg-slate-900 text-white rounded-lg text-xs flex items-center gap-1.5">
                  <Printer className="w-3.5 h-3.5" /> Print Card
                </button>
              </div>
              <table className="w-full text-sm text-left">
                <thead className="text-xs uppercase bg-slate-50 text-slate-600 border-y border-slate-200">
                  <tr>
                    <th className="py-2 px-3">Subject</th>
                    <th className="py-2 px-3 text-right">Total</th>
                    <th className="py-2 px-3 text-right">Obtained</th>
                    <th className="py-2 px-3 text-right">%</th>
                    <th className="py-2 px-3 text-center">Grade</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {reportRows.map((r) => (
                    <tr key={r.id}>
                      <td className="py-2 px-3 font-medium">{r.subject}</td>
                      <td className="py-2 px-3 text-right">{r.total_marks}</td>
                      <td className="py-2 px-3 text-right font-semibold">{r.obtained_marks}</td>
                      <td className="py-2 px-3 text-right">{r.percentage}%</td>
                      <td className="py-2 px-3 text-center font-bold text-blue-700">{r.grade}</td>
                    </tr>
                  ))}
                </tbody>
                <tfoot className="bg-slate-50 font-bold border-t border-slate-300">
                  <tr>
                    <td className="py-2.5 px-3">Grand Total</td>
                    <td className="py-2.5 px-3 text-right">{sumTotal}</td>
                    <td className="py-2.5 px-3 text-right">{sumObt}</td>
                    <td className="py-2.5 px-3 text-right">{overallPct}%</td>
                    <td className="py-2.5 px-3 text-center">{Number(overallPct) >= 50 ? 'PASS' : 'FAIL'}</td>
                  </tr>
                </tfoot>
              </table>
            </div>
          )}

          <div className="bg-white rounded-2xl border border-slate-200 shadow-sm overflow-auto max-h-[420px] no-print">
            <table className="w-full text-sm text-left">
              <thead className="text-xs text-slate-500 uppercase bg-slate-50 border-b border-slate-200 sticky top-0">
                <tr>
                  <th className="py-3 px-4">Adm #</th>
                  <th className="py-3 px-4">Student</th>
                  <th className="py-3 px-4">Subject</th>
                  <th className="py-3 px-4">Marks</th>
                  <th className="py-3 px-4">Grade</th>
                  <th className="py-3 px-4 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {results.map((r) => (
                  <tr key={r.id} onClick={() => setReportAdm(r.admission_no)} className="cursor-pointer hover:bg-blue-50/50">
                    <td className="py-2 px-4 font-mono text-xs">{r.admission_no}</td>
                    <td className="py-2 px-4 font-medium">{r.student_name}</td>
                    <td className="py-2 px-4">{r.subject}</td>
                    <td className="py-2 px-4">{r.obtained_marks} / {r.total_marks} ({r.percentage}%)</td>
                    <td className="py-2 px-4 font-bold text-blue-700">{r.grade}</td>
                    <td className="py-2 px-4 text-right" onClick={(e) => e.stopPropagation()}>
                      <button onClick={() => handleDelete(r.id)} className="p-1 text-slate-400 hover:text-red-600"><Trash2 className="w-4 h-4" /></button>
                    </td>
                  </tr>
                ))}
                {results.length === 0 && (
                  <tr><td colSpan={6} className="py-10 text-center text-slate-400">No exam marks entered yet. Use the form on the left to add marks.</td></tr>
                )}
              </tbody>
            </table>
          </div>
        </div>
      </div>
    </div>
  );
};

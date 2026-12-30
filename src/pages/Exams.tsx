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
  Search,
  Sliders,
  Trash2,
  Trophy,
} from 'lucide-react';
import { ExamResult, Student } from '../types';
import { printWithTitle } from '../utils/printTitle';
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
  const [hubFilter, setHubFilter] = useState('');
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
    const q = hubFilter.trim().toLowerCase();
    const match = (label: string) => !q || label.toLowerCase().includes(q);

    const MenuBtn = ({
      icon: Icon,
      label,
      onClick,
    }: {
      icon: any;
      label: string;
      onClick: () => void;
      accent?: string;
    }) => {
      if (!match(label)) return null;
      return (
        <button
          type="button"
          onClick={onClick}
          className="w-full flex items-center gap-3 px-3 py-2 rounded-xl text-sm text-slate-700 hover:bg-blue-50 hover:text-blue-700 transition text-left font-medium"
        >
          <Icon className="w-4 h-4 text-blue-600 shrink-0" />
          <span className="leading-tight">{label}</span>
        </button>
      );
    };

    const showSetting = [
      '1. Add Subjects/Maximum Marks',
      '2. Set Remarks',
      '3. Set Grading',
      "4. Make Student's Award List",
      '5. Datesheet/Roll No. Slip',
    ].some(match);

    const showType1 = [
      'Term 1', 'Term 2', 'Term 3', 'Position Holders', 'List of Pass/Failure',
      'Overall Position', 'Pass/Failure Overall', 'Compile Results per% wise',
      'Summary of all Terms', 'Monthly Test 1', 'Monthly Test 2', 'Monthly Test 3',
    ].some(match);

    const showType2 = [
      'Set Terms and Subjects', 'Print Position Holders', 'Progress Reports',
      'Progress Report History', 'Print Progress Report Cards',
    ].some(match);

    const showType3 = ['Make Progress Reports', 'Subjects/Marks'].some(match);
    const showType4 = ['Quick Progress Reports'].some(match);
    const showMisc = [
      'Weekly Test', 'General Test', 'Board Result', 'Subject Wise Test', 'Conduct Assessment',
    ].some(match);
    const anyVisible = showSetting || showType1 || showType2 || showType3 || showType4 || showMisc;

    return (
      <div className="space-y-5 max-w-[1500px] mx-auto">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <h1 className="text-xl font-bold text-slate-900">Examination — Module Directory</h1>
            <p className="text-xs text-slate-500">
              Subjects, remarks, grading, award lists, datesheets, roll no. slips, and report cards.
            </p>
          </div>
          <div className="flex items-center gap-2.5 w-full sm:w-auto">
            <div className="relative flex-1 sm:w-64">
              <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="text"
                value={hubFilter}
                onChange={(e) => setHubFilter(e.target.value)}
                placeholder="Filter exam modules..."
                className="w-full pl-9 pr-3 py-2 text-xs sm:text-sm bg-white border border-slate-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-blue-500/30 focus:border-blue-500"
              />
            </div>
            <button
              type="button"
              onClick={() => openWorkbench('Term 1')}
              className="px-3.5 py-2 bg-blue-600 hover:bg-blue-700 text-white rounded-xl text-xs font-bold flex items-center gap-1.5 shadow-sm whitespace-nowrap shrink-0"
            >
              <Award className="w-4 h-4" /> Quick Marks Entry
            </button>
          </div>
        </div>

        {!anyVisible ? (
          <div className="bg-white rounded-2xl border border-slate-200 p-8 text-center text-xs text-slate-500">
            No exam modules match &ldquo;{hubFilter}&rdquo;.
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-3 gap-5">
            {/* Column 1: Settings + Report Card Type 3 & 4 */}
            {(showSetting || showType3 || showType4) && (
              <div className="space-y-5">
                {showSetting && (
                  <div className="bg-white rounded-2xl border border-slate-200 shadow-sm p-4 space-y-2">
                    <div className="text-xs font-bold uppercase tracking-wider text-slate-400 px-2 pb-1 border-b border-slate-100">
                      Setting &amp; Setup
                    </div>
                    <div className="space-y-1">
                      <MenuBtn icon={BookOpen} label="1. Add Subjects/Maximum Marks" onClick={() => setView('add-subjects')} />
                      <MenuBtn icon={MessageSquareText} label="2. Set Remarks" onClick={() => setView('set-remarks')} />
                      <MenuBtn icon={Sliders} label="3. Set Grading" onClick={() => setView('set-grading')} />
                      <MenuBtn icon={ListChecks} label="4. Make Student's Award List" onClick={() => setView('award-list')} />
                      <MenuBtn icon={CalendarDays} label="5. Datesheet/Roll No. Slip" onClick={() => setView('datesheet')} />
                    </div>
                  </div>
                )}

                {showType3 && (
                  <div className="bg-white rounded-2xl border border-slate-200 shadow-sm p-4 space-y-2">
                    <div className="text-xs font-bold uppercase tracking-wider text-slate-400 px-2 pb-1 border-b border-slate-100">
                      Report Card (Type 3)
                    </div>
                    <div className="space-y-1">
                      <MenuBtn icon={ClipboardCheck} label="Make Progress Reports" onClick={() => openGrid('Term 1', 'type3')} />
                      <MenuBtn icon={BookOpen} label="Subjects/Marks" onClick={() => setView('add-subjects')} />
                    </div>
                  </div>
                )}

                {showType4 && (
                  <div className="bg-white rounded-2xl border border-slate-200 shadow-sm p-4 space-y-2">
                    <div className="text-xs font-bold uppercase tracking-wider text-slate-400 px-2 pb-1 border-b border-slate-100">
                      Report Card (Type 4)
                    </div>
                    <div className="space-y-1">
                      <MenuBtn icon={ClipboardCheck} label="Quick Progress Reports" onClick={() => openGrid('Quick Progress', 'type4')} />
                    </div>
                  </div>
                )}
              </div>
            )}

            {/* Column 2: Report Card Type 1 (Terms & Monthly Tests) */}
            {showType1 && (
              <div className="bg-white rounded-2xl border border-slate-200 shadow-sm p-4 space-y-2">
                <div className="text-xs font-bold uppercase tracking-wider text-slate-400 px-2 pb-1 border-b border-slate-100">
                  Report Card (Type 1)
                </div>
                <div className="space-y-2">
                  {(['Term 1', 'Term 2', 'Term 3'] as const).map((t) => {
                    const showT = match(t) || match('Position Holders') || match('List of Pass/Failure') || (t === 'Term 3' && (match('Overall Position') || match('Pass/Failure Overall')));
                    if (!showT) return null;
                    return (
                      <div key={t} className="bg-slate-50/70 border border-slate-100 rounded-xl p-2 space-y-1.5">
                        <MenuBtn icon={ClipboardCheck} label={t} onClick={() => openGrid(t, 'type1')} />
                        <div className="grid grid-cols-2 gap-1.5 px-1 text-[11px]">
                          <button type="button" onClick={() => openPositions(t, 'positions')} className="px-2 py-1 bg-white hover:bg-blue-50 hover:text-blue-700 border border-slate-200 rounded-lg font-medium text-slate-600 transition">
                            Position Holders
                          </button>
                          <button type="button" onClick={() => openPositions(t, 'pass_fail')} className="px-2 py-1 bg-white hover:bg-blue-50 hover:text-blue-700 border border-slate-200 rounded-lg font-medium text-slate-600 transition">
                            Pass / Failure
                          </button>
                        </div>
                        {t === 'Term 3' && (
                          <div className="grid grid-cols-2 gap-1.5 px-1 text-[11px]">
                            <button type="button" onClick={() => openPositions('Overall', 'positions')} className="px-2 py-1 bg-white hover:bg-blue-50 hover:text-blue-700 border border-slate-200 rounded-lg font-medium text-slate-600 transition">
                              Overall Position
                            </button>
                            <button type="button" onClick={() => openPositions('Overall', 'pass_fail')} className="px-2 py-1 bg-white hover:bg-blue-50 hover:text-blue-700 border border-slate-200 rounded-lg font-medium text-slate-600 transition">
                              Overall Pass/Fail
                            </button>
                          </div>
                        )}
                      </div>
                    );
                  })}
                  <div className="pt-1 border-t border-slate-100 space-y-1">
                    <MenuBtn icon={BarChart3} label="Compile Results per% wise" onClick={() => setView('compile')} />
                    <MenuBtn icon={FileSpreadsheet} label="Summary of all Terms" onClick={() => setView('summary')} />
                    <MenuBtn icon={ClipboardCheck} label="Monthly Test 1" onClick={() => openGrid('Monthly Test 1', 'type1')} />
                    <MenuBtn icon={ClipboardCheck} label="Monthly Test 2" onClick={() => openGrid('Monthly Test 2', 'type1')} />
                    <MenuBtn icon={ClipboardCheck} label="Monthly Test 3" onClick={() => openGrid('Monthly Test 3', 'type1')} />
                  </div>
                </div>
              </div>
            )}

            {/* Column 3: Report Card Type 2 + Miscellaneous Tests */}
            {(showType2 || showMisc) && (
              <div className="space-y-5">
                {showType2 && (
                  <div className="bg-white rounded-2xl border border-slate-200 shadow-sm p-4 space-y-2">
                    <div className="text-xs font-bold uppercase tracking-wider text-slate-400 px-2 pb-1 border-b border-slate-100">
                      Report Card (Type 2)
                    </div>
                    <div className="space-y-1">
                      <MenuBtn icon={BookOpen} label="Set Terms and Subjects" onClick={() => setView('add-subjects')} />
                      <MenuBtn icon={Trophy} label="Print Position Holders" onClick={() => openPositions('Term 1', 'positions')} />
                      <MenuBtn icon={BarChart3} label="Progress Reports" onClick={() => openGrid('Progress Reports', 'type2')} />
                      <MenuBtn icon={History} label="Progress Report History" onClick={() => openPositions('Overall', 'history')} />
                      <MenuBtn icon={Printer} label="Print Progress Report Cards" onClick={() => openGrid('Term 1', 'type2')} />
                    </div>
                  </div>
                )}

                {showMisc && (
                  <div className="bg-white rounded-2xl border border-slate-200 shadow-sm p-4 space-y-2">
                    <div className="text-xs font-bold uppercase tracking-wider text-slate-400 px-2 pb-1 border-b border-slate-100">
                      Miscellaneous Tests
                    </div>
                    <div className="space-y-1">
                      <MenuBtn icon={CalendarDays} label="Weekly Test" onClick={() => openGrid('Weekly Test', 'weekly')} />
                      <MenuBtn icon={CheckSquare} label="General Test" onClick={() => openGrid('General Test', 'weekly')} />
                      <MenuBtn icon={ClipboardCheck} label="Board Result" onClick={() => openGrid('Board Result', 'board')} />
                      <MenuBtn icon={BookOpen} label="Subject Wise Test" onClick={() => openGrid('Subject Wise Test', 'weekly')} />
                      <MenuBtn icon={MessageSquareText} label="Conduct Assessment" onClick={() => setView('conduct')} />
                    </div>
                  </div>
                )}
              </div>
            )}
          </div>
        )}
      </div>
    );
  }

  const reportRows = reportAdm ? results.filter((r) => r.admission_no === reportAdm) : [];
  const sumTotal = reportRows.reduce((acc, r) => acc + r.total_marks, 0);
  const sumObt = reportRows.reduce((acc, r) => acc + r.obtained_marks, 0);
  const overallPct = sumTotal > 0 ? ((sumObt / sumTotal) * 100).toFixed(1) : '0';

  return (
    <div className="space-y-5 print:space-y-0">
      <style>{`@media print { @page { size: A4 portrait; margin: 8mm; } }`}</style>
      <div className="flex items-center justify-between no-print">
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

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6 print:block">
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
                <button onClick={() => printWithTitle(`Report Card - ${reportRows[0].student_name} - ${examName}`)} className="no-print px-3 py-1.5 bg-slate-900 text-white rounded-lg text-xs flex items-center gap-1.5">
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

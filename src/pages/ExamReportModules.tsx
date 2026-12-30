import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowLeft,
  Award,
  Calculator,
  Check,
  Download,
  Edit3,
  FileSpreadsheet,
  MessageCircle,
  Printer,
  RefreshCw,
  Save,
  Search,
  Trophy,
  Upload,
} from 'lucide-react';
import { ClassSection, Student } from '../types';
import { PageSetupBar, PrintPaperSize } from '../components/PageSetupBar';
import { OfficialSignature, useSchoolBranding } from '../components/OfficialSignature';
import { useEscapeHandler } from '../utils/shortcuts';

export type ReportGridVariant = 'type1' | 'type2' | 'type3' | 'type4' | 'weekly' | 'board';

// ============================================================================
// 1. UNIFIED REPORT CARD / MARKS GRID (Type 1-4, Monthly, Weekly, Board)
// ============================================================================
export const ReportCardMarksGridModule: React.FC<{
  examTitle: string;
  variant?: ReportGridVariant;
  onBack: () => void;
}> = ({ examTitle, variant = 'type1', onBack }) => {
  const branding = useSchoolBranding();
  const session = branding?.session || '2026-2027';
  const [classes, setClasses] = useState<ClassSection[]>([]);
  const [students, setStudents] = useState<Student[]>([]);
  const [className, setClassName] = useState('');
  const [section, setSection] = useState('A');
  const [examName, setExamName] = useState(examTitle);
  const [passPct, setPassPct] = useState(33);
  const [subjects, setSubjects] = useState<{ subject_name: string; max_marks: number; pass_marks: number }[]>([]);
  const [gradingRules, setGradingRules] = useState<any[]>([]);
  const [marksMap, setMarksMap] = useState<Record<number, Record<string, string>>>({});
  const [classScoreMap, setClassScoreMap] = useState<Record<number, Record<string, number>>>({});
  const [attMap, setAttMap] = useState<Record<number, number>>({});
  const [totalAtt, setTotalAtt] = useState(65);
  const [admFilter, setAdmFilter] = useState('0');
  const [selectedAdm, setSelectedAdm] = useState<number | null>(null);
  const [isEditing, setIsEditing] = useState(true);
  const [upperCase, setUpperCase] = useState(true);
  const [includeFailInTotal, setIncludeFailInTotal] = useState(true);
  const [denseRank, setDenseRank] = useState(true);
  const [pctFilterOp, setPctFilterOp] = useState<'none' | 'eq' | 'gt' | 'lt'>('none');
  const [pctFilterVal, setPctFilterVal] = useState('0');
  const [msg, setMsg] = useState('');

  // Result Card Settings
  const [cardCfg, setCardCfg] = useState({
    printOnA4: true,
    printLetterPad: false,
    printModeOpt: 'cards' as 'cards' | 'master' | 'front',
    printClassWork: true,
    printHomework: true,
    printAttitude: true,
    printAttendance: true,
    showStrength: true,
    printPosition: true,
    printStars: false,
    printPassFail: true,
    displayNote: false,
    noteText: '',
  });

  const [printView, setPrintView] = useState<null | 'cards' | 'master' | 'empty'>(null);
  const [paperSize, setPaperSize] = useState<PrintPaperSize>('A4 portrait');
  const portalFileRef = useRef<HTMLInputElement>(null);

  useEscapeHandler(() => {
    if (printView) { setPrintView(null); return true; }
    onBack();
    return true;
  }, [printView, onBack]);

  useEffect(() => {
    Promise.all([
      window.api.listClasses(),
      window.api.listStudents({ status: 'Active' }),
      window.api.getExamGrading(),
    ]).then(([cls, st, gr]) => {
      setClasses(cls);
      setStudents(st);
      setGradingRules(gr || []);
      if (cls.length > 0 && !className) {
        setClassName(cls[0].class_name);
        setSection(cls[0].section || 'A');
      }
    });
  }, []);

  useEffect(() => {
    if (!className) return;
    Promise.all([
      window.api.getExamSubjects({ session, class_name: className, section }),
      window.api.getExamMarksGrid({ session, exam_name: examName, class_name: className, section }),
    ]).then(([subjs, grid]) => {
      const activeSubjs = subjs.length > 0
        ? subjs.map((s: any) => ({ subject_name: s.subject_name, max_marks: Number(s.max_marks) || 100, pass_marks: Number(s.pass_marks) || 33 }))
        : [
            { subject_name: 'English', max_marks: 100, pass_marks: 33 },
            { subject_name: 'Urdu', max_marks: 100, pass_marks: 33 },
            { subject_name: 'Math', max_marks: 100, pass_marks: 33 },
            { subject_name: 'Science', max_marks: 100, pass_marks: 33 },
            { subject_name: 'Islamiat', max_marks: 50, pass_marks: 17 },
          ];
      setSubjects(activeSubjs);

      const mMap: Record<number, Record<string, string>> = {};
      const csMap: Record<number, Record<string, number>> = {};
      const aMap: Record<number, number> = {};
      for (const row of grid) {
        if (!mMap[row.admission_no]) mMap[row.admission_no] = {};
        if (!csMap[row.admission_no]) csMap[row.admission_no] = {};
        mMap[row.admission_no][row.subject_name] = row.obtained_marks !== undefined && row.obtained_marks !== null ? String(row.obtained_marks) : '';
        csMap[row.admission_no][row.subject_name] = Number(row.class_score) || 0;
        if (row.attendance_days) aMap[row.admission_no] = Number(row.attendance_days);
        if (row.total_attendance) setTotalAtt(Number(row.total_attendance));
      }
      setMarksMap(mMap);
      setClassScoreMap(csMap);
      setAttMap(aMap);
    });
  }, [session, examName, className, section]);

  const uniqueClasses = Array.from(new Set(classes.map((c) => c.class_name))).sort();
  const sections = Array.from(new Set(classes.filter((c) => c.class_name === className).map((c) => c.section).filter(Boolean)));
  const sectionChoices = sections.length > 0 ? sections : ['A', 'B', 'C'];

  const classStudents = useMemo(() => {
    return students.filter((s) => {
      if (className && s.class_name !== className) return false;
      if (section && s.section !== section) return false;
      if (admFilter.trim() && admFilter.trim() !== '0' && String(s.admission_no) !== admFilter.trim()) return false;
      return true;
    });
  }, [students, className, section, admFilter]);

  const getGradeInfo = (pct: number) => {
    const matched = gradingRules.find((g) => pct >= Number(g.min_pct) && pct <= Number(g.max_pct));
    if (matched) return matched;
    if (pct >= 80) return { grade: 'A+', stars: '4 Stars ****', remarks: 'Promoted', class_teacher_remarks: 'Excellent' };
    if (pct >= 60) return { grade: 'B', stars: '3 Stars ***', remarks: 'Promoted', class_teacher_remarks: 'Good' };
    if (pct >= passPct) return { grade: 'C', stars: '2 Stars **', remarks: 'Promoted', class_teacher_remarks: 'Pass' };
    return { grade: 'F', stars: 'Failed', remarks: 'Detained', class_teacher_remarks: 'Needs Improvement' };
  };

  const computedRows = useMemo(() => {
    const base = classStudents.map((st) => {
      let totalMax = 0;
      let totalObt = 0;
      let hasFail = false;
      for (const s of subjects) {
        const raw = String(marksMap[st.admission_no]?.[s.subject_name] ?? '').trim();
        const cs = Number(classScoreMap[st.admission_no]?.[s.subject_name] || 0);
        const obtNum = raw.toUpperCase() === 'A' || raw === '' ? 0 : Number(raw) || 0;
        const effectiveObt = variant === 'type2' ? Math.round((cs * 0.3) + (obtNum * 0.7)) : obtNum;
        const subjPass = s.pass_marks || Math.round((s.max_marks * passPct) / 100);
        if (raw !== '' && effectiveObt < subjPass) hasFail = true;
        if (includeFailInTotal || effectiveObt >= subjPass || raw === '') {
          totalMax += s.max_marks;
          totalObt += effectiveObt;
        }
      }
      const pct = totalMax > 0 ? Number(((totalObt / totalMax) * 100).toFixed(2)) : 0;
      const gInfo = getGradeInfo(pct);
      return {
        student: st,
        totalMax,
        totalObt,
        pct,
        hasFail,
        grade: gInfo.grade || '-',
        stars: gInfo.stars || '',
        remarks: gInfo.remarks || (pct >= passPct && !hasFail ? 'Promoted' : 'Needs Improvement'),
        teacherRemarks: gInfo.class_teacher_remarks || '',
        classWork: gInfo.class_work || '',
        homeWork: gInfo.home_work || '',
        attitude: gInfo.interest_remarks || '',
      };
    });

    // Rank / Position calculation
    const sortedPcts = [...base].map((r) => r.pct).filter((p) => p > 0).sort((a, b) => b - a);
    const uniquePcts = Array.from(new Set(sortedPcts));

    return base
      .map((r) => {
        const pos = r.pct > 0
          ? (denseRank ? uniquePcts.indexOf(r.pct) + 1 : sortedPcts.indexOf(r.pct) + 1)
          : 0;
        return { ...r, position: pos };
      })
      .filter((r) => {
        if (pctFilterOp === 'none') return true;
        const v = Number(pctFilterVal) || 0;
        if (pctFilterOp === 'eq') return Math.abs(r.pct - v) < 0.01;
        if (pctFilterOp === 'gt') return r.pct > v;
        if (pctFilterOp === 'lt') return r.pct < v;
        return true;
      });
  }, [classStudents, subjects, marksMap, classScoreMap, passPct, includeFailInTotal, denseRank, gradingRules, pctFilterOp, pctFilterVal, variant]);

  const handleSave = async () => {
    const entries: any[] = [];
    for (const st of classStudents) {
      for (const s of subjects) {
        entries.push({
          class_name: st.class_name,
          section: st.section,
          admission_no: st.admission_no,
          subject_name: s.subject_name,
          max_marks: s.max_marks,
          obtained_marks: marksMap[st.admission_no]?.[s.subject_name] ?? '',
          class_score: classScoreMap[st.admission_no]?.[s.subject_name] ?? 0,
          attendance_days: attMap[st.admission_no] ?? 0,
          total_attendance: totalAtt,
        });
      }
    }
    const res = await window.api.saveExamMarksGrid({ session, exam_name: examName, entries });
    setMsg(`Saved ${res.saved} mark entries for ${examName} (${className} ${section}).`);
    setTimeout(() => setMsg(''), 3500);
  };

  useEffect(() => {
    const onSave = () => { handleSave(); };
    window.addEventListener('app:save', onSave);
    return () => window.removeEventListener('app:save', onSave);
  });

  const exportCsv = () => {
    const headers = ['Admission No', 'Student Name', ...subjects.map((s) => `${s.subject_name} (${s.max_marks})`), 'Total', 'Max', 'Per%', 'Position', 'Grade', 'Remarks'];
    const lines = [headers.join(',')];
    for (const r of computedRows) {
      const cols = [
        r.student.admission_no,
        r.student.name,
        ...subjects.map((s) => marksMap[r.student.admission_no]?.[s.subject_name] ?? ''),
        r.totalObt,
        r.totalMax,
        r.pct,
        r.position || '-',
        r.grade,
        r.remarks,
      ];
      lines.push(cols.map((c) => `"${String(c).replace(/"/g, '""')}"`).join(','));
    }
    const blob = new Blob([lines.join('\n')], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${examName}_${className}_${section}_results.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const exportPortalJson = () => {
    const blob = new Blob([JSON.stringify({ session, examName, className, section, subjects, marksMap, attMap }, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `portal_result_${examName}_${className}_${section}.json`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const importPortalJson = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      try {
        const parsed = JSON.parse(String(reader.result || '{}'));
        if (parsed.marksMap) setMarksMap(parsed.marksMap);
        if (parsed.attMap) setAttMap(parsed.attMap);
        setMsg('Result data imported from portal JSON. Click Save to persist.');
      } catch {
        setMsg('Invalid JSON file.');
      }
    };
    reader.readAsText(file);
  };

  const sendWhatsAppResult = () => {
    const target = computedRows.find((r) => r.student.admission_no === selectedAdm) || computedRows[0];
    if (!target) return;
    const st = target.student;
    const clean = String((st as any).whatsapp_no || st.mobile || '').replace(/\D/g, '');
    const intl = clean.startsWith('0') ? `92${clean.slice(1)}` : clean;
    const txt = encodeURIComponent(
      `${branding?.school_name || 'School'}\nResult Card — ${examName} (${session})\nStudent: ${st.name} (Adm #${st.admission_no}, ${st.class_name} ${st.section})\nTotal: ${target.totalObt}/${target.totalMax} (${target.pct}%)\nGrade: ${target.grade}${target.position ? ` | Position: ${target.position}` : ''}\nRemarks: ${target.remarks}`
    );
    window.open(intl ? `https://wa.me/${intl}?text=${txt}` : `https://wa.me/?text=${txt}`, '_blank');
  };

  const fmtName = (n: string) => (upperCase ? String(n || '').toUpperCase() : String(n || ''));

  if (printView === 'master') {
    return (
      <div className="min-h-screen bg-slate-200 p-3 print:bg-white print:p-0">
        <PageSetupBar
          title={`Master Sheet — ${examName} (${className} ${section})`}
          documentTitle={`Master Sheet - ${examName} - ${className} ${section}`}
          defaultSize="A4 landscape"
          onSizeChange={setPaperSize}
          onClose={() => setPrintView(null)}
        />
        <div className="print-sheet bg-white mx-auto p-4 border border-slate-300 text-black text-xs print:border-0" style={{ maxWidth: '1080px' }}>
          <div className="flex items-center justify-between border-b-2 border-black pb-2 mb-3">
            <img src={branding?.logo_data || '/api/asset/mono.jpg'} alt="" className="w-12 h-12 object-contain" onError={(e) => { (e.target as HTMLImageElement).style.display = 'none'; }} />
            <div className="text-center flex-1">
              <div className="text-base font-extrabold uppercase">{branding?.school_name || 'School'}</div>
              <div className="text-[10.5px]">{branding?.address || ''}</div>
              <div className="text-xs font-bold mt-0.5 uppercase">MASTER RESULT SHEET — {examName} ({className} {section}, {session})</div>
            </div>
            <div className="text-[10px] font-mono text-right">
              <div>Strength: {computedRows.length}</div>
              <div>Date: {new Date().toLocaleDateString('en-GB')}</div>
            </div>
          </div>
          <table className="w-full border-collapse border border-black text-[10px]">
            <thead>
              <tr className="bg-slate-100 font-bold">
                <th className="border border-black px-1 py-1 text-center">Sr#</th>
                <th className="border border-black px-1 py-1 text-center">Adm#</th>
                <th className="border border-black px-1.5 py-1 text-left">Student's Name</th>
                {subjects.map((s, i) => (
                  <th key={i} className="border border-black px-1 py-1 text-center">{s.subject_name}<br />({s.max_marks})</th>
                ))}
                <th className="border border-black px-1 py-1 text-center">Total</th>
                <th className="border border-black px-1 py-1 text-center">Per%</th>
                <th className="border border-black px-1 py-1 text-center">Pos</th>
                <th className="border border-black px-1 py-1 text-center">Grade</th>
                <th className="border border-black px-1.5 py-1 text-left">Remarks</th>
              </tr>
            </thead>
            <tbody>
              {computedRows.map((r, idx) => (
                <tr key={r.student.admission_no}>
                  <td className="border border-black px-1 py-1 text-center">{idx + 1}</td>
                  <td className="border border-black px-1 py-1 text-center font-mono">{r.student.admission_no}</td>
                  <td className="border border-black px-1.5 py-1 font-semibold">{fmtName(r.student.name)}</td>
                  {subjects.map((s, i) => (
                    <td key={i} className="border border-black px-1 py-1 text-center font-mono">
                      {marksMap[r.student.admission_no]?.[s.subject_name] ?? '-'}
                    </td>
                  ))}
                  <td className="border border-black px-1 py-1 text-center font-mono font-bold">{r.totalObt}/{r.totalMax}</td>
                  <td className="border border-black px-1 py-1 text-center font-mono">{r.pct}%</td>
                  <td className="border border-black px-1 py-1 text-center font-bold">{r.position || '-'}</td>
                  <td className="border border-black px-1 py-1 text-center font-bold">{r.grade}</td>
                  <td className="border border-black px-1.5 py-1">{r.remarks}</td>
                </tr>
              ))}
            </tbody>
          </table>
          <div className="mt-8 flex justify-between items-end">
            <OfficialSignature role="accountant" label="Class Teacher / Exam Controller" />
            <OfficialSignature role="principal" label="Principal" />
          </div>
        </div>
      </div>
    );
  }

  if (printView === 'cards' || printView === 'empty') {
    const cardsToPrint = selectedAdm
      ? computedRows.filter((r) => r.student.admission_no === selectedAdm)
      : computedRows;
    const isEmpty = printView === 'empty';
    return (
      <div className="min-h-screen bg-slate-200 p-3 print:bg-white print:p-0">
        <PageSetupBar
          title={`Report Cards — ${examName} (${className} ${section})`}
          documentTitle={`Report Cards - ${examName} - ${className} ${section}`}
          defaultSize={paperSize}
          onSizeChange={setPaperSize}
          onClose={() => setPrintView(null)}
        />
        <div className="space-y-6 mx-auto" style={{ maxWidth: paperSize.includes('landscape') ? '1050px' : '780px' }}>
          {(isEmpty ? cardsToPrint.slice(0, 1) : cardsToPrint).map((r, idx) => (
            <div key={r.student.admission_no} className="bg-white border-2 border-black p-5 text-black text-xs" style={{ pageBreakAfter: idx < cardsToPrint.length - 1 ? 'always' : 'auto' }}>
              <div className="flex items-start justify-between border-b-2 border-black pb-2 mb-3">
                <img src={branding?.logo_data || '/api/asset/mono.jpg'} alt="" className="w-14 h-14 object-contain" onError={(e) => { (e.target as HTMLImageElement).style.display = 'none'; }} />
                <div className="flex-1 text-center">
                  <div className="text-lg font-extrabold uppercase">{branding?.school_name || 'School'}</div>
                  <div className="text-[11px]">{branding?.address || ''}</div>
                  <div className="inline-block bg-black text-white px-4 py-0.5 text-xs font-bold mt-1 uppercase">
                    PROGRESS REPORT CARD — {examName} ({session})
                  </div>
                </div>
                {!isEmpty && (
                  <img src={`/api/photo/${r.student.admission_no}`} alt="" className="w-14 h-16 border border-black object-cover" onError={(e) => { (e.target as HTMLImageElement).style.display = 'none'; }} />
                )}
              </div>

              <div className="grid grid-cols-3 gap-2 border border-black p-2 bg-slate-50 mb-3 text-[11px]">
                <div><strong>Student's Name:</strong> <span className="font-bold">{isEmpty ? '' : fmtName(r.student.name)}</span></div>
                <div><strong>Father's Name:</strong> {isEmpty ? '' : fmtName(r.student.father_name)}</div>
                <div><strong>Admission No.:</strong> <span className="font-mono font-bold">{isEmpty ? '' : r.student.admission_no}</span></div>
                <div><strong>Class &amp; Sec:</strong> {className} ({section})</div>
                {cardCfg.showStrength && <div><strong>Class Strength:</strong> {computedRows.length}</div>}
                {cardCfg.printAttendance && <div><strong>Attendance:</strong> {isEmpty ? `____ / ${totalAtt}` : `${attMap[r.student.admission_no] || 0} / ${totalAtt}`}</div>}
              </div>

              <div className="grid grid-cols-12 gap-3 mb-3">
                <div className="col-span-8">
                  <table className="w-full border-collapse border border-black text-[11px]">
                    <thead>
                      <tr className="bg-slate-100 font-bold">
                        <th className="border border-black px-2 py-1 text-left">SUBJECTS</th>
                        <th className="border border-black px-2 py-1 text-center w-16">Max Marks</th>
                        {variant === 'type2' && <th className="border border-black px-1.5 py-1 text-center w-16">Class (30%)</th>}
                        <th className="border border-black px-2 py-1 text-center w-20">Obtained</th>
                        <th className="border border-black px-2 py-1 text-center w-16">Per%</th>
                      </tr>
                    </thead>
                    <tbody>
                      {subjects.map((s, i) => {
                        const raw = isEmpty ? '' : (marksMap[r.student.admission_no]?.[s.subject_name] ?? '');
                        const cs = isEmpty ? 0 : (classScoreMap[r.student.admission_no]?.[s.subject_name] || 0);
                        const num = raw.toUpperCase() === 'A' || raw === '' ? 0 : Number(raw) || 0;
                        const eff = variant === 'type2' ? Math.round((cs * 0.3) + (num * 0.7)) : num;
                        const sp = s.max_marks > 0 && raw !== '' ? ((eff / s.max_marks) * 100).toFixed(1) : '';
                        return (
                          <tr key={i}>
                            <td className="border border-black px-2 py-1 font-semibold">{s.subject_name}</td>
                            <td className="border border-black px-2 py-1 text-center font-mono">{s.max_marks}</td>
                            {variant === 'type2' && <td className="border border-black px-1.5 py-1 text-center font-mono">{isEmpty ? '' : cs}</td>}
                            <td className="border border-black px-2 py-1 text-center font-mono font-bold">{raw}</td>
                            <td className="border border-black px-2 py-1 text-center font-mono">{sp ? `${sp}%` : ''}</td>
                          </tr>
                        );
                      })}
                    </tbody>
                    <tfoot>
                      <tr className="bg-slate-100 font-bold">
                        <td className="border border-black px-2 py-1">TOTAL MARKS</td>
                        <td className="border border-black px-2 py-1 text-center font-mono">{r.totalMax}</td>
                        {variant === 'type2' && <td className="border border-black px-1.5 py-1"></td>}
                        <td className="border border-black px-2 py-1 text-center font-mono">{isEmpty ? '' : r.totalObt}</td>
                        <td className="border border-black px-2 py-1 text-center font-mono">{isEmpty ? '' : `${r.pct}%`}</td>
                      </tr>
                    </tfoot>
                  </table>
                </div>
                <div className="col-span-4 border border-black p-2 space-y-2 text-[10.5px]">
                  <div className="font-bold text-center border-b border-black pb-1">REMARKS</div>
                  {cardCfg.printClassWork && <div><strong>Class Work:</strong> {isEmpty ? '' : r.classWork}</div>}
                  {cardCfg.printHomework && <div><strong>Home Work:</strong> {isEmpty ? '' : r.homeWork}</div>}
                  {cardCfg.printAttitude && <div><strong>Attitude:</strong> {isEmpty ? '' : r.attitude}</div>}
                  <div><strong>Teacher:</strong> {isEmpty ? '' : r.teacherRemarks}</div>
                  {cardCfg.printPassFail && <div><strong>Status:</strong> {isEmpty ? '' : r.remarks}</div>}
                  {cardCfg.printStars && <div><strong>Stars:</strong> {isEmpty ? '' : r.stars}</div>}
                </div>
              </div>

              <div className="grid grid-cols-3 gap-2 border border-black p-2 font-bold text-center bg-slate-50 mb-3">
                <div>Percentage: <span className="font-mono">{isEmpty ? '____' : `${r.pct}%`}</span></div>
                <div>Grade: <span className="font-mono">{isEmpty ? '____' : r.grade}</span></div>
                <div>{cardCfg.printPosition ? `Position: ${isEmpty ? '____' : (r.position || '-')}` : ''}</div>
              </div>

              {cardCfg.displayNote && cardCfg.noteText && (
                <div className="border border-black p-1.5 text-[10.5px] mb-3"><strong>Note:</strong> {cardCfg.noteText}</div>
              )}

              <div className="mt-8 flex justify-between items-end">
                <OfficialSignature role="accountant" label="Class Teacher" />
                {branding?.stamp_data && <img src={branding.stamp_data} alt="" className="h-12 object-contain opacity-90" />}
                <OfficialSignature role="principal" label="Principal" />
              </div>
            </div>
          ))}
        </div>
      </div>
    );
  }

  return (
    <div className="bg-[#e8eeaa] border-2 border-[#a9b35e] rounded-xl p-2.5 space-y-2 flex flex-col min-h-[540px] lg:h-[calc(100vh-110px)]">
      <input ref={portalFileRef} type="file" accept=".json" className="hidden" onChange={importPortalJson} />

      {/* Top Toolbar */}
      <div className="flex flex-wrap items-center gap-2 text-xs font-bold shrink-0">
        <div className="bg-white border border-slate-400 rounded px-2.5 py-1">
          Exam: <input value={examName} onChange={(e) => setExamName(e.target.value)} className="w-32 font-extrabold text-blue-900 focus:outline-none" />
        </div>
        <div>
          Class:
          <select value={className} onChange={(e) => setClassName(e.target.value)} className="ml-1 px-2 py-1 bg-white border border-slate-400 rounded">
            {uniqueClasses.map((c) => <option key={c} value={c}>{c}</option>)}
          </select>
        </div>
        <div>
          Sec:
          <select value={section} onChange={(e) => setSection(e.target.value)} className="ml-1 px-2 py-1 bg-white border border-slate-400 rounded">
            {sectionChoices.map((s) => <option key={s} value={s}>{s}</option>)}
          </select>
        </div>
        <div>
          Pass %:
          <input type="number" value={passPct} onChange={(e) => setPassPct(Number(e.target.value) || 0)} className="ml-1 w-14 px-1.5 py-1 bg-white border border-slate-400 rounded text-center font-mono" />
        </div>
        <div className="px-2.5 py-1 bg-white border border-red-400 rounded-full text-red-700">
          Total Students: {computedRows.length}
        </div>
        <div>
          Adm No.:
          <input value={admFilter} onChange={(e) => setAdmFilter(e.target.value)} className="ml-1 w-16 px-1.5 py-1 bg-white border border-slate-400 rounded text-center font-mono" />
        </div>
        <div className="ml-auto flex items-center gap-1.5">
          <button type="button" onClick={handleSave} className="px-3 py-1 bg-emerald-600 hover:bg-emerald-700 text-white rounded flex items-center gap-1">
            <Save className="w-3.5 h-3.5" /> Save
          </button>
          <button type="button" onClick={() => setIsEditing((v) => !v)} className={`px-3 py-1 border rounded flex items-center gap-1 ${isEditing ? 'bg-amber-400 border-amber-600' : 'bg-white border-slate-400'}`}>
            <Edit3 className="w-3.5 h-3.5" /> Edit
          </button>
          <button type="button" onClick={onBack} className="px-3 py-1 bg-white hover:bg-slate-100 border border-slate-400 rounded flex items-center gap-1">
            <ArrowLeft className="w-3.5 h-3.5 text-amber-600" /> Back
          </button>
          <div className="w-10 h-11 border border-slate-500 bg-white flex items-center justify-center overflow-hidden rounded">
            {selectedAdm ? (
              <img src={`/api/photo/${selectedAdm}`} alt="" className="w-full h-full object-cover" onError={(e) => { (e.target as HTMLImageElement).style.display = 'none'; }} />
            ) : (
              <span className="text-[9px] text-slate-400">Pic</span>
            )}
          </div>
        </div>
      </div>

      {msg && <div className="px-3 py-1 bg-emerald-100 border border-emerald-400 text-emerald-900 text-xs font-bold rounded shrink-0">{msg}</div>}

      {/* Main Marks Entry Spreadsheet */}
      <div className="flex-1 min-h-0 bg-white border border-slate-500 overflow-auto">
        <table className="w-full text-xs border-collapse whitespace-nowrap">
          <thead className="bg-[#f0f0f0] sticky top-0 z-10 border-b border-slate-400 font-bold">
            <tr>
              <th className="border-r border-slate-300 px-2 py-1.5 text-center">Admission<br />No.</th>
              <th className="border-r border-slate-300 px-2 py-1.5 text-left">Student's Name</th>
              {subjects.map((s, i) => (
                <th key={i} className="border-r border-slate-300 px-2 py-1.5 text-center">
                  {s.subject_name}<br />
                  <span className="text-[10px] font-normal text-slate-600">Max: {s.max_marks} (A=Absent)</span>
                </th>
              ))}
              <th className="border-r border-slate-300 px-2 py-1.5 text-center">Total</th>
              <th className="border-r border-slate-300 px-2 py-1.5 text-center">Per%</th>
              <th className="border-r border-slate-300 px-2 py-1.5 text-center">Position</th>
              <th className="border-r border-slate-300 px-2 py-1.5 text-center">Grade</th>
              <th className="border-r border-slate-300 px-2 py-1.5 text-center">Att</th>
              <th className="px-2 py-1.5 text-left">Remarks</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-200">
            {computedRows.map((r) => {
              const adm = r.student.admission_no;
              const isSel = selectedAdm === adm;
              return (
                <tr key={adm} onClick={() => setSelectedAdm(adm)} className={isSel ? 'bg-blue-100' : 'hover:bg-slate-50'}>
                  <td className="border-r border-slate-200 px-2 py-1 text-center font-mono font-bold">{adm}</td>
                  <td className="border-r border-slate-200 px-2 py-1 font-semibold">{fmtName(r.student.name)}</td>
                  {subjects.map((s, i) => (
                    <td key={i} className="border-r border-slate-200 p-0.5 text-center">
                      <div className="flex items-center justify-center gap-0.5">
                        {variant === 'type2' && (
                          <input
                            type="number"
                            disabled={!isEditing}
                            value={classScoreMap[adm]?.[s.subject_name] ?? ''}
                            onChange={(e) => setClassScoreMap((prev) => ({
                              ...prev,
                              [adm]: { ...(prev[adm] || {}), [s.subject_name]: Number(e.target.value) || 0 },
                            }))}
                            placeholder="CS"
                            title="Class Score (30%)"
                            className="w-11 px-1 py-0.5 border border-amber-300 rounded text-center font-mono text-[11px]"
                          />
                        )}
                        <input
                          disabled={!isEditing}
                          value={marksMap[adm]?.[s.subject_name] ?? ''}
                          onChange={(e) => setMarksMap((prev) => ({
                            ...prev,
                            [adm]: { ...(prev[adm] || {}), [s.subject_name]: e.target.value },
                          }))}
                          className="w-14 px-1 py-0.5 border border-slate-300 rounded text-center font-mono font-bold"
                        />
                      </div>
                    </td>
                  ))}
                  <td className="border-r border-slate-200 px-2 py-1 text-center font-mono font-bold">{r.totalObt}/{r.totalMax}</td>
                  <td className="border-r border-slate-200 px-2 py-1 text-center font-mono font-bold text-blue-800">{r.pct}%</td>
                  <td className="border-r border-slate-200 px-2 py-1 text-center font-bold">{r.position || '-'}</td>
                  <td className="border-r border-slate-200 px-2 py-1 text-center font-bold text-emerald-700">{r.grade}</td>
                  <td className="border-r border-slate-200 p-0.5 text-center">
                    <input
                      type="number"
                      disabled={!isEditing}
                      value={attMap[adm] ?? ''}
                      onChange={(e) => setAttMap((prev) => ({ ...prev, [adm]: Number(e.target.value) || 0 }))}
                      className="w-12 px-1 py-0.5 border border-slate-300 rounded text-center font-mono"
                    />
                  </td>
                  <td className="px-2 py-1">{r.remarks}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>

      {/* Bottom Controls matching screenshot */}
      <div className="flex flex-wrap items-center gap-2 text-[11px] font-bold shrink-0">
        <button type="button" onClick={() => setUpperCase(true)} className={`px-2 py-0.5 border rounded ${upperCase ? 'bg-blue-600 text-white' : 'bg-white'}`}>UPPER CASE</button>
        <button type="button" onClick={() => setUpperCase(false)} className={`px-2 py-0.5 border rounded ${!upperCase ? 'bg-blue-600 text-white' : 'bg-white'}`}>Lower Case</button>
        <button type="button" onClick={() => setSelectedAdm(null)} className="px-2 py-0.5 bg-white border border-slate-400 rounded">
          {selectedAdm ? `Selected: Adm #${selectedAdm} (Click to All)` : 'Printing: All Students'}
        </button>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-2 text-[11px] shrink-0">
        {/* Calculation */}
        <div className="lg:col-span-3 bg-[#cfd96b] border border-[#9ea846] rounded p-2 space-y-1">
          <div className="font-extrabold">Calculation</div>
          <label className="flex items-center gap-1 cursor-pointer">
            <input type="radio" name="incFail" checked={includeFailInTotal} onChange={() => setIncludeFailInTotal(true)} />
            Include failure subjects in total
          </label>
          <label className="flex items-center gap-1 cursor-pointer">
            <input type="radio" name="incFail" checked={!includeFailInTotal} onChange={() => setIncludeFailInTotal(false)} />
            Exclude failure subjects
          </label>
          <div className="flex items-center gap-3 pt-1">
            <label className="flex items-center gap-1 cursor-pointer font-semibold">
              <input type="radio" name="rankType" checked={denseRank} onChange={() => setDenseRank(true)} /> Dense Rank
            </label>
            <label className="flex items-center gap-1 cursor-pointer font-semibold">
              <input type="radio" name="rankType" checked={!denseRank} onChange={() => setDenseRank(false)} /> Rank
            </label>
          </div>
        </div>

        {/* Print */}
        <div className="lg:col-span-3 bg-[#cfd96b] border border-[#9ea846] rounded p-2 space-y-1.5">
          <div className="font-extrabold">Print</div>
          <div className="flex flex-wrap gap-1.5 font-bold">
            <button type="button" onClick={() => { setPaperSize('A4 portrait'); setPrintView('cards'); }} className="px-2.5 py-1 bg-white hover:bg-blue-50 border border-slate-400 rounded flex items-center gap-1">
              <Printer className="w-3.5 h-3.5 text-blue-700" /> Print Report Cards
            </button>
            <button type="button" onClick={() => { setPaperSize('A4 landscape'); setPrintView('master'); }} className="px-2.5 py-1 bg-white hover:bg-blue-50 border border-slate-400 rounded flex items-center gap-1">
              <Printer className="w-3.5 h-3.5 text-indigo-700" /> Master Sheet
            </button>
            <button type="button" onClick={() => { setPaperSize('A4 portrait'); setPrintView('empty'); }} className="px-2.5 py-1 bg-white hover:bg-blue-50 border border-slate-400 rounded">
              Print Empty
            </button>
          </div>
        </div>

        {/* SMS & Export */}
        <div className="lg:col-span-3 bg-[#cfd96b] border border-[#9ea846] rounded p-2 space-y-1.5">
          <div className="font-extrabold">SMS &amp; Export</div>
          <div className="flex flex-wrap gap-1.5 font-bold">
            <button type="button" onClick={sendWhatsAppResult} className="px-2.5 py-1 bg-white hover:bg-green-50 border border-slate-400 rounded flex items-center gap-1">
              <MessageCircle className="w-3.5 h-3.5 text-green-600" /> WhatsApp SMS
            </button>
            <button type="button" onClick={exportCsv} className="px-2.5 py-1 bg-white hover:bg-emerald-50 border border-slate-400 rounded flex items-center gap-1">
              <FileSpreadsheet className="w-3.5 h-3.5 text-emerald-700" /> Export CSV
            </button>
            <button type="button" onClick={exportPortalJson} className="px-2 py-1 bg-white hover:bg-sky-50 border border-slate-400 rounded flex items-center gap-1">
              <Upload className="w-3.5 h-3.5 text-sky-600" /> Upload Portal
            </button>
            <button type="button" onClick={() => portalFileRef.current?.click()} className="px-2 py-1 bg-white hover:bg-emerald-50 border border-slate-400 rounded flex items-center gap-1">
              <Download className="w-3.5 h-3.5 text-emerald-600" /> Download
            </button>
          </div>
        </div>

        {/* Result Card Setting + Search % */}
        <div className="lg:col-span-3 bg-[#cfd96b] border border-[#9ea846] rounded p-2 space-y-1">
          <div className="font-extrabold">Result Card Setting</div>
          <div className="grid grid-cols-2 gap-x-2 gap-y-0.5 text-[10.5px]">
            <label className="flex items-center gap-1"><input type="checkbox" checked={cardCfg.printPosition} onChange={(e) => setCardCfg((c) => ({ ...c, printPosition: e.target.checked }))} /> Print Position</label>
            <label className="flex items-center gap-1"><input type="checkbox" checked={cardCfg.printAttendance} onChange={(e) => setCardCfg((c) => ({ ...c, printAttendance: e.target.checked }))} /> Print Attendance</label>
            <label className="flex items-center gap-1"><input type="checkbox" checked={cardCfg.printClassWork} onChange={(e) => setCardCfg((c) => ({ ...c, printClassWork: e.target.checked }))} /> Class Work</label>
            <label className="flex items-center gap-1"><input type="checkbox" checked={cardCfg.printHomework} onChange={(e) => setCardCfg((c) => ({ ...c, printHomework: e.target.checked }))} /> Homework</label>
            <label className="flex items-center gap-1"><input type="checkbox" checked={cardCfg.printStars} onChange={(e) => setCardCfg((c) => ({ ...c, printStars: e.target.checked }))} /> Print Stars</label>
            <label className="flex items-center gap-1"><input type="checkbox" checked={cardCfg.showStrength} onChange={(e) => setCardCfg((c) => ({ ...c, showStrength: e.target.checked }))} /> Show Strength</label>
          </div>
          <div className="flex items-center gap-1 pt-0.5">
            <span>Att Total:</span>
            <input type="number" value={totalAtt} onChange={(e) => setTotalAtt(Number(e.target.value) || 0)} className="w-12 px-1 bg-white border border-slate-400 rounded text-center font-mono" />
            <span>% Filter:</span>
            <select value={pctFilterOp} onChange={(e) => setPctFilterOp(e.target.value as any)} className="px-1 bg-white border border-slate-400 rounded">
              <option value="none">All</option>
              <option value="gt">&gt;</option>
              <option value="lt">&lt;</option>
              <option value="eq">=</option>
            </select>
            <input value={pctFilterVal} onChange={(e) => setPctFilterVal(e.target.value)} className="w-12 px-1 bg-white border border-slate-400 rounded text-right font-mono" />
          </div>
        </div>
      </div>
    </div>
  );
};

// ============================================================================
// 2. POSITION HOLDERS / PASS-FAILURE / HISTORY
// ============================================================================
export const PositionAndPassFailModule: React.FC<{
  initialTerm: string;
  initialMode: 'positions' | 'pass_fail' | 'history';
  onBack: () => void;
}> = ({ initialTerm, initialMode, onBack }) => {
  const branding = useSchoolBranding();
  const session = branding?.session || '2026-2027';
  const [classes, setClasses] = useState<ClassSection[]>([]);
  const [students, setStudents] = useState<Student[]>([]);
  const [allMarks, setAllMarks] = useState<any[]>([]);
  const [className, setClassName] = useState('All');
  const [section, setSection] = useState('All');
  const [termName, setTermName] = useState(initialTerm);
  const [filterKind, setFilterKind] = useState<'top3' | 'top5' | 'top10' | 'pass' | 'fail' | 'all'>(
    initialMode === 'pass_fail' ? 'pass' : initialMode === 'history' ? 'all' : 'top3'
  );
  const [paperSize, setPaperSize] = useState<PrintPaperSize>('A4 portrait');

  useEscapeHandler(() => {
    onBack();
    return true;
  }, [onBack]);

  useEffect(() => {
    Promise.all([
      window.api.listClasses(),
      window.api.listStudents({ status: 'Active' }),
      window.api.getAllSessionExamMarks({ session }),
    ]).then(([cls, st, m]) => {
      setClasses(cls);
      setStudents(st);
      setAllMarks(m || []);
    });
  }, [session]);

  const uniqueClasses = Array.from(new Set(classes.map((c) => c.class_name))).sort();

  const summaryRows = useMemo(() => {
    const byAdm = new Map<number, { totalMax: number; totalObt: number }>();
    for (const m of allMarks) {
      if (termName !== 'Overall' && m.exam_name !== termName) continue;
      const cur = byAdm.get(m.admission_no) || { totalMax: 0, totalObt: 0 };
      const obt = String(m.obtained_marks || '').toUpperCase() === 'A' ? 0 : Number(m.obtained_marks) || 0;
      cur.totalMax += Number(m.max_marks) || 100;
      cur.totalObt += obt;
      byAdm.set(m.admission_no, cur);
    }

    const list = students
      .filter((s) => (className === 'All' || s.class_name === className) && (section === 'All' || s.section === section))
      .map((s) => {
        const agg = byAdm.get(s.admission_no) || { totalMax: 0, totalObt: 0 };
        const pct = agg.totalMax > 0 ? Number(((agg.totalObt / agg.totalMax) * 100).toFixed(2)) : 0;
        const passed = agg.totalMax > 0 && pct >= 33;
        return { student: s, totalMax: agg.totalMax, totalObt: agg.totalObt, pct, passed };
      })
      .sort((a, b) => b.pct - a.pct);

    const withPos = list.map((r, i) => ({ ...r, position: i + 1 }));
    if (filterKind === 'top3') return withPos.filter((r) => r.totalMax > 0).slice(0, 3);
    if (filterKind === 'top5') return withPos.filter((r) => r.totalMax > 0).slice(0, 5);
    if (filterKind === 'top10') return withPos.filter((r) => r.totalMax > 0).slice(0, 10);
    if (filterKind === 'pass') return withPos.filter((r) => r.passed);
    if (filterKind === 'fail') return withPos.filter((r) => r.totalMax > 0 && !r.passed);
    return withPos;
  }, [students, allMarks, className, section, termName, filterKind]);

  return (
    <div className="space-y-3">
      <div className="bg-[#e8eeaa] border border-[#b5be70] rounded-xl p-3 flex flex-wrap items-center gap-2 text-xs font-bold no-print">
        <Trophy className="w-4 h-4 text-amber-600" />
        <span className="text-sm font-extrabold mr-2">
          {initialMode === 'history' ? 'Progress Report History' : initialMode === 'pass_fail' ? 'Pass / Failure List' : 'Position Holders'}
        </span>
        <select value={termName} onChange={(e) => setTermName(e.target.value)} className="px-2 py-1 bg-white border border-slate-400 rounded">
          <option value="Term 1">Term 1</option>
          <option value="Term 2">Term 2</option>
          <option value="Term 3">Term 3</option>
          <option value="Overall">Overall Terms</option>
        </select>
        <select value={className} onChange={(e) => setClassName(e.target.value)} className="px-2 py-1 bg-white border border-slate-400 rounded">
          <option value="All">All Classes</option>
          {uniqueClasses.map((c) => <option key={c} value={c}>{c}</option>)}
        </select>
        <select value={section} onChange={(e) => setSection(e.target.value)} className="px-2 py-1 bg-white border border-slate-400 rounded">
          <option value="All">All Sec</option>
          <option value="A">A</option>
          <option value="B">B</option>
          <option value="C">C</option>
        </select>
        <select value={filterKind} onChange={(e) => setFilterKind(e.target.value as any)} className="px-2 py-1 bg-white border border-slate-400 rounded">
          <option value="top3">Top 3 Position Holders</option>
          <option value="top5">Top 5 Position Holders</option>
          <option value="top10">Top 10 Position Holders</option>
          <option value="pass">Pass Students Only</option>
          <option value="fail">Failure Students Only</option>
          <option value="all">All Students</option>
        </select>
        <button type="button" onClick={onBack} className="ml-auto px-3 py-1 bg-white border border-slate-400 rounded flex items-center gap-1">
          <ArrowLeft className="w-3.5 h-3.5 text-amber-600" /> Back
        </button>
      </div>

      <PageSetupBar
        title={`${termName} — ${filterKind.toUpperCase()} (${className})`}
        documentTitle={`${termName} - ${filterKind} - ${className}`}
        defaultSize={paperSize}
        onSizeChange={setPaperSize}
        onClose={onBack}
      />

      <div className="print-sheet bg-white mx-auto p-5 border border-slate-300 text-black text-xs print:border-0" style={{ maxWidth: paperSize.includes('landscape') ? '1050px' : '780px' }}>
        <div className="text-center border-b-2 border-black pb-2 mb-3">
          <div className="text-base font-extrabold uppercase">{branding?.school_name || 'School'}</div>
          <div className="text-xs font-bold uppercase mt-0.5">
            {filterKind === 'pass' ? 'LIST OF PASS STUDENTS' : filterKind === 'fail' ? 'LIST OF FAILURE STUDENTS' : 'LIST OF POSITION HOLDERS'} — {termName} ({session})
          </div>
        </div>
        <table className="w-full border-collapse border border-black text-[11px]">
          <thead>
            <tr className="bg-slate-100 font-bold">
              <th className="border border-black px-2 py-1 text-center w-14">Pos</th>
              <th className="border border-black px-2 py-1 text-center w-16">Adm#</th>
              <th className="border border-black px-2 py-1 text-left">Student's Name</th>
              <th className="border border-black px-2 py-1 text-left">Father's Name</th>
              <th className="border border-black px-2 py-1 text-center">Class</th>
              <th className="border border-black px-2 py-1 text-right">Obtained / Total</th>
              <th className="border border-black px-2 py-1 text-right">Per%</th>
              <th className="border border-black px-2 py-1 text-center">Status</th>
            </tr>
          </thead>
          <tbody>
            {summaryRows.map((r) => (
              <tr key={r.student.admission_no}>
                <td className="border border-black px-2 py-1 text-center font-bold">{r.position}</td>
                <td className="border border-black px-2 py-1 text-center font-mono">{r.student.admission_no}</td>
                <td className="border border-black px-2 py-1 font-semibold">{r.student.name}</td>
                <td className="border border-black px-2 py-1">{r.student.father_name}</td>
                <td className="border border-black px-2 py-1 text-center">{r.student.class_name} {r.student.section}</td>
                <td className="border border-black px-2 py-1 text-right font-mono">{r.totalObt} / {r.totalMax}</td>
                <td className="border border-black px-2 py-1 text-right font-mono font-bold">{r.pct}%</td>
                <td className="border border-black px-2 py-1 text-center font-bold">{r.passed ? 'PASS' : 'FAIL'}</td>
              </tr>
            ))}
            {summaryRows.length === 0 && (
              <tr><td colSpan={8} className="py-8 text-center text-slate-400">No marks recorded yet for {termName}.</td></tr>
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
};

// ============================================================================
// 3. COMPILE RESULTS PER% WISE & SUMMARY OF ALL TERMS
// ============================================================================
export const CompileResultsModule: React.FC<{
  mode: 'compile' | 'summary';
  onBack: () => void;
}> = ({ mode, onBack }) => {
  const branding = useSchoolBranding();
  const session = branding?.session || '2026-2027';
  const [classes, setClasses] = useState<ClassSection[]>([]);
  const [students, setStudents] = useState<Student[]>([]);
  const [allMarks, setAllMarks] = useState<any[]>([]);
  const [className, setClassName] = useState('All');
  const [section, setSection] = useState('All');
  const [groupFilter, setGroupFilter] = useState('');
  const [admFilter, setAdmFilter] = useState('0');
  const [examTitle, setExamTitle] = useState('');
  const [passPct, setPassPct] = useState(33);
  const [isEditing, setIsEditing] = useState(false);
  const [activePage, setActivePage] = useState<number | 'master'>('master');
  const [subjects, setSubjects] = useState<{ subject_name: string; max_marks: number }[]>([]);
  const [searchModalOpen, setSearchModalOpen] = useState(mode === 'compile');
  const [searchField, setSearchField] = useState('Class');
  const [tmpClass, setTmpClass] = useState('All');
  const [tmpSec, setTmpSec] = useState('All');
  const [tmpGroup, setTmpGroup] = useState('');

  const [weights, setWeights] = useState({ m1: 5, m2: 5, m3: 5, t1: 15, t2: 30, t3: 40 });
  const [maxes, setMaxes] = useState({ m1: 100, m2: 100, m3: 100, t1: 100, t2: 100, t3: 100 });
  const [obtMap, setObtMap] = useState<Record<number, Record<string, string>>>({});
  const [selectedAdm, setSelectedAdm] = useState<number | null>(null);
  const [msg, setMsg] = useState('');
  const [printOpen, setPrintOpen] = useState(false);
  const [paperSize, setPaperSize] = useState<PrintPaperSize>('A4 landscape');

  // Result Card Settings + % filter
  const [cfg, setCfg] = useState({
    printOnA4: true,
    printOnLetterPad: false,
    printClassWork: true,
    printHomework: true,
    printAttitude: true,
    printAttendance: false,
    showStrength: true,
    printPosition: true,
    printStars: false,
    printNothing: false,
    printCurrentPassFail: true,
    printOverallPassFail: true,
    totalAttendance: '193',
    totalPosition: '',
    displayNote: false,
    noteText: '',
  });
  const [pctEq, setPctEq] = useState('0.00');
  const [pctGt, setPctGt] = useState('0.00');
  const [pctLt, setPctLt] = useState('0.00');

  useEscapeHandler(() => {
    if (searchModalOpen) { setSearchModalOpen(false); return true; }
    if (printOpen) { setPrintOpen(false); return true; }
    if (isEditing) { setIsEditing(false); return true; }
    onBack();
    return true;
  }, [searchModalOpen, printOpen, isEditing, onBack]);

  const loadData = async () => {
    const [cls, st, m] = await Promise.all([
      window.api.listClasses(),
      window.api.listStudents({ status: 'Active' }),
      window.api.getAllSessionExamMarks({ session }),
    ]);
    setClasses(cls);
    setStudents(st);
    setAllMarks(m || []);
    const uniqueCls = Array.from(new Set(cls.map((c: any) => c.class_name))).sort();
    if (mode === 'compile' && className === 'All' && uniqueCls.length > 0) {
      setClassName(uniqueCls[0]);
      setTmpClass(uniqueCls[0]);
      const sec = cls.find((c: any) => c.class_name === uniqueCls[0])?.section || 'A';
      setSection(sec);
      setTmpSec(sec);
    }
  };

  useEffect(() => {
    loadData();
  }, [session]);

  useEffect(() => {
    if (className === 'All') return;
    window.api.getExamSubjects({ session, class_name: className, section: section === 'All' ? 'A' : section }).then((subjs) => {
      setSubjects(
        subjs.length > 0
          ? subjs.map((s: any) => ({ subject_name: s.subject_name, max_marks: Number(s.max_marks) || 100 }))
          : [
              { subject_name: 'English', max_marks: 100 },
              { subject_name: 'Urdu', max_marks: 100 },
              { subject_name: 'Math', max_marks: 100 },
              { subject_name: 'Science', max_marks: 100 },
              { subject_name: 'Islamiat', max_marks: 50 },
            ]
      );
    });
  }, [session, className, section]);

  const uniqueClasses = Array.from(new Set(classes.map((c) => c.class_name))).sort();

  const TEST_COLS: { key: 'm1' | 'm2' | 'm3' | 't1' | 't2' | 't3'; label: string; examNames: string[] }[] = [
    { key: 'm1', label: 'March Test', examNames: ['Monthly Test 1', 'March Test'] },
    { key: 'm2', label: 'May Test', examNames: ['Monthly Test 2', 'May Test'] },
    { key: 'm3', label: 'November Test', examNames: ['Monthly Test 3', 'November Test'] },
    { key: 't1', label: 'First Term', examNames: ['Term 1', 'First Term'] },
    { key: 't2', label: 'Mid Term', examNames: ['Term 2', 'Mid Term'] },
    { key: 't3', label: 'Final Term', examNames: ['Term 3', 'Final Term'] },
  ];

  const activeSubject = typeof activePage === 'number' ? subjects[activePage]?.subject_name : null;

  const filteredStudents = useMemo(() => {
    return students.filter((s) => {
      if (className !== 'All' && s.class_name !== className) return false;
      if (section !== 'All' && s.section !== section) return false;
      if (groupFilter && (s.group_name || '') !== groupFilter) return false;
      if (admFilter.trim() && admFilter.trim() !== '0' && String(s.admission_no) !== admFilter.trim()) return false;
      return true;
    });
  }, [students, className, section, groupFilter, admFilter]);

  const rows = useMemo(() => {
    const getAgg = (adm: number, examNames: string[]) => {
      const list = allMarks.filter(
        (m) => m.admission_no === adm && examNames.includes(m.exam_name) && (!activeSubject || m.subject_name === activeSubject)
      );
      if (list.length === 0) return { obt: '', max: 0, pct: 0 };
      const totMax = list.reduce((s, x) => s + (Number(x.max_marks) || 100), 0);
      const totObt = list.reduce((s, x) => s + (String(x.obtained_marks || '').toUpperCase() === 'A' ? 0 : Number(x.obtained_marks) || 0), 0);
      return { obt: String(totObt), max: totMax, pct: totMax > 0 ? (totObt / totMax) * 100 : 0 };
    };

    const mapped = filteredStudents.map((s) => {
      const vals: Record<string, { obt: string; weighted: number; rawPct: number }> = {};
      let totalWeighted = 0;

      for (const col of TEST_COLS) {
        const manual = obtMap[s.admission_no]?.[col.key];
        const agg = getAgg(s.admission_no, col.examNames);
        const obtStr = manual !== undefined ? manual : agg.obt;
        const maxVal = maxes[col.key] || agg.max || 100;
        const rawPct = obtStr !== '' && maxVal > 0 ? (Number(obtStr) / maxVal) * 100 : agg.pct;
        const wScore = (rawPct * (weights[col.key] || 0)) / 100;
        vals[col.key] = { obt: obtStr, weighted: wScore, rawPct };
        totalWeighted += wScore;
      }

      const t1 = vals.t1.rawPct;
      const t2 = vals.t2.rawPct;
      const t3 = vals.t3.rawPct;
      const termAvg = [t1, t2, t3].filter((x) => x > 0);
      const grandPct = termAvg.length > 0 ? termAvg.reduce((a, b) => a + b, 0) / termAvg.length : 0;

      return { student: s, vals, totalWeighted, t1, t2, t3, grandPct };
    });

    const eqV = Number(pctEq) || 0;
    const gtV = Number(pctGt) || 0;
    const ltV = Number(pctLt) || 0;
    return mapped.filter((r) => {
      if (eqV > 0 && Math.abs(r.totalWeighted - eqV) >= 0.05) return false;
      if (gtV > 0 && r.totalWeighted <= gtV) return false;
      if (ltV > 0 && r.totalWeighted >= ltV) return false;
      return true;
    });
  }, [filteredStudents, allMarks, activeSubject, obtMap, maxes, weights, pctEq, pctGt, pctLt]);

  const handleSaveCompile = async () => {
    const entries: any[] = [];
    const subjName = activeSubject || 'Compiled';
    for (const r of rows) {
      for (const col of TEST_COLS) {
        const manual = obtMap[r.student.admission_no]?.[col.key];
        if (manual === undefined) continue;
        entries.push({
          class_name: r.student.class_name,
          section: r.student.section,
          admission_no: r.student.admission_no,
          subject_name: subjName,
          max_marks: maxes[col.key] || 100,
          obtained_marks: manual,
        });
      }
    }
    if (entries.length > 0) {
      for (const col of TEST_COLS) {
        const colEntries = entries.filter((_e, idx) => idx % TEST_COLS.length === TEST_COLS.indexOf(col));
        if (colEntries.length > 0) {
          await window.api.saveExamMarksGrid({ session, exam_name: col.examNames[0], entries: colEntries });
        }
      }
      await loadData();
    }
    setMsg(`Compiled results saved for ${className} ${section}.`);
    setTimeout(() => setMsg(''), 3000);
  };

  useEffect(() => {
    if (mode !== 'compile') return;
    const onSave = () => { handleSaveCompile(); };
    window.addEventListener('app:save', onSave);
    return () => window.removeEventListener('app:save', onSave);
  });

  const exportCsv = () => {
    const headers = ['Adm#', "Student's Name", ...TEST_COLS.flatMap((c) => [`${c.label} Obt`, `${c.label} ${weights[c.key]}%`]), 'Total'];
    const lines = [headers.join(',')];
    for (const r of rows) {
      lines.push(
        [
          r.student.admission_no,
          r.student.name,
          ...TEST_COLS.flatMap((c) => [r.vals[c.key].obt || '', r.vals[c.key].weighted.toFixed(1)]),
          r.totalWeighted.toFixed(1),
        ]
          .map((x) => `"${String(x).replace(/"/g, '""')}"`)
          .join(',')
      );
    }
    const blob = new Blob([lines.join('\n')], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `compile_results_${className}_${section}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const exportPortalJson = () => {
    const blob = new Blob([JSON.stringify({ session, className, section, weights, rows }, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `portal_compiled_${className}_${section}.json`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const sendWhatsApp = (combine = false) => {
    const target = rows.find((r) => r.student.admission_no === selectedAdm) || rows[0];
    if (!target) return;
    const st = target.student;
    const clean = String((st as any).whatsapp_no || st.mobile || '').replace(/\D/g, '');
    const intl = clean.startsWith('0') ? `92${clean.slice(1)}` : clean;
    const breakdown = combine
      ? TEST_COLS.map((c) => `${c.label}: ${target.vals[c.key].weighted.toFixed(1)}%`).join(' | ')
      : `Compiled Total: ${target.totalWeighted.toFixed(1)}%`;
    const txt = encodeURIComponent(`${branding?.school_name || 'School'}\nCompiled Result (${session})\n${st.name} (Adm #${st.admission_no}, ${st.class_name} ${st.section})\n${breakdown}`);
    window.open(intl ? `https://wa.me/${intl}?text=${txt}` : `https://wa.me/?text=${txt}`, '_blank');
  };

  if (mode === 'summary') {
    return (
      <div className="space-y-3">
        <div className="bg-[#e8eeaa] border border-[#b5be70] rounded-xl p-3 flex flex-wrap items-center gap-2 text-xs font-bold no-print">
          <Calculator className="w-4 h-4 text-blue-700" />
          <span className="text-sm font-extrabold mr-2">Summary of All Terms</span>
          <select value={className} onChange={(e) => setClassName(e.target.value)} className="px-2 py-1 bg-white border border-slate-400 rounded">
            <option value="All">All Classes</option>
            {uniqueClasses.map((c) => <option key={c} value={c}>{c}</option>)}
          </select>
          <select value={section} onChange={(e) => setSection(e.target.value)} className="px-2 py-1 bg-white border border-slate-400 rounded">
            <option value="All">All Sec</option>
            <option value="A">A</option>
            <option value="B">B</option>
          </select>
          <button type="button" onClick={onBack} className="ml-auto px-3 py-1 bg-white border border-slate-400 rounded flex items-center gap-1">
            <ArrowLeft className="w-3.5 h-3.5 text-amber-600" /> Back
          </button>
        </div>

        <PageSetupBar title="Summary of All Terms" documentTitle="Summary of All Terms" defaultSize={paperSize} onSizeChange={setPaperSize} onClose={onBack} />

        <div className="print-sheet bg-white mx-auto p-4 border border-slate-300 text-black text-xs print:border-0" style={{ maxWidth: paperSize.includes('landscape') ? '1080px' : '780px' }}>
          <div className="text-center border-b-2 border-black pb-2 mb-3">
            <div className="text-base font-extrabold uppercase">{branding?.school_name || 'School'}</div>
            <div className="text-xs font-bold uppercase mt-0.5">SUMMARY OF ALL TERMS ({session})</div>
          </div>
          <table className="w-full border-collapse border border-black text-[10.5px]">
            <thead>
              <tr className="bg-slate-100 font-bold">
                <th className="border border-black px-1.5 py-1 text-center">Adm#</th>
                <th className="border border-black px-2 py-1 text-left">Student's Name</th>
                <th className="border border-black px-1.5 py-1 text-center">Class</th>
                <th className="border border-black px-2 py-1 text-right">1st Term Per%</th>
                <th className="border border-black px-2 py-1 text-right">Mid Term Per%</th>
                <th className="border border-black px-2 py-1 text-right">Final Per%</th>
                <th className="border border-black px-2 py-1 text-right">Grand Per%</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((r) => (
                <tr key={r.student.admission_no}>
                  <td className="border border-black px-1.5 py-1 text-center font-mono">{r.student.admission_no}</td>
                  <td className="border border-black px-2 py-1 font-semibold">{r.student.name}</td>
                  <td className="border border-black px-1.5 py-1 text-center">{r.student.class_name} {r.student.section}</td>
                  <td className="border border-black px-2 py-1 text-right font-mono">{r.t1.toFixed(1)}%</td>
                  <td className="border border-black px-2 py-1 text-right font-mono">{r.t2.toFixed(1)}%</td>
                  <td className="border border-black px-2 py-1 text-right font-mono">{r.t3.toFixed(1)}%</td>
                  <td className="border border-black px-2 py-1 text-right font-mono font-bold">{r.grandPct.toFixed(1)}%</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    );
  }

  if (printOpen) {
    return (
      <div className="min-h-screen bg-slate-200 p-3 print:bg-white print:p-0">
        <PageSetupBar
          title={`Compile Results — ${className} ${section}`}
          documentTitle={`Compiled Results - ${className} ${section}`}
          defaultSize={cfg.printOnA4 ? 'A4 landscape' : paperSize}
          onSizeChange={setPaperSize}
          onClose={() => setPrintOpen(false)}
        />
        <div className="print-sheet bg-white mx-auto p-4 border border-slate-300 text-black text-xs print:border-0" style={{ maxWidth: '1080px' }}>
          <div className="flex items-start justify-between border-b-2 border-black pb-2 mb-3">
            <div className="text-[10.5px] font-bold leading-snug w-44">
              <div>Session: {session}</div>
              <div>Class: {className} {section}</div>
              <div>Pass Marks: {passPct} %</div>
            </div>
            <div className="flex items-center gap-2 flex-1 justify-center">
              <img src={branding?.logo_data || '/api/asset/mono.jpg'} alt="" className="w-12 h-12 object-contain shrink-0" onError={(e) => { (e.target as HTMLImageElement).style.display = 'none'; }} />
              <div className="text-center">
                <div className="text-base font-extrabold uppercase">{branding?.school_name || 'School'}</div>
                <div className="text-[10px]">{branding?.address || ''} {branding?.phone ? `Ph: ${branding.phone}` : ''}</div>
                <div className="text-xs font-bold underline mt-0.5">
                  Subject: {activeSubject || 'Master Sheet (All Subjects)'}
                </div>
              </div>
            </div>
            <div className="text-[10px] font-mono text-right w-36">
              <div>Page 1 of 1</div>
              {cfg.showStrength && <div>Strength: {rows.length}</div>}
              <div>{new Date().toLocaleDateString('en-GB')}</div>
            </div>
          </div>
          <table className="w-full border-collapse border border-black text-[10px]">
            <thead>
              <tr className="bg-slate-100 font-bold">
                <th rowSpan={2} className="border border-black px-1 py-1 text-center w-8">S.No.</th>
                <th rowSpan={2} className="border border-black px-1.5 py-1 text-center w-14">Admission</th>
                <th rowSpan={2} className="border border-black px-2 py-1 text-left">Student's Name</th>
                <th colSpan={6} className="border border-black px-1 py-1 text-center">Monthly Test</th>
                <th colSpan={6} className="border border-black px-1 py-1 text-center">Term Test</th>
                <th rowSpan={2} className="border border-black px-2 py-1 text-center">Total (100%)</th>
              </tr>
              <tr className="bg-slate-50 font-bold">
                {TEST_COLS.map((c) => (
                  <React.Fragment key={c.key}>
                    <th className="border border-black px-1 py-0.5 text-center">{c.label.split(' ')[0]}</th>
                    <th className="border border-black px-1 py-0.5 text-center">{weights[c.key]}%</th>
                  </React.Fragment>
                ))}
              </tr>
            </thead>
            <tbody>
              {rows.map((r, idx) => (
                <tr key={r.student.admission_no}>
                  <td className="border border-black px-1 py-1 text-center">{idx + 1}</td>
                  <td className="border border-black px-1.5 py-1 text-center font-mono">{r.student.admission_no}</td>
                  <td className="border border-black px-2 py-1 font-semibold uppercase">
                    {r.student.name}{r.student.father_name ? ` S/D/O ${r.student.father_name}` : ''}
                  </td>
                  {TEST_COLS.map((c) => (
                    <React.Fragment key={c.key}>
                      <td className="border border-black px-1 py-1 text-center font-mono">{r.vals[c.key].obt || ''}</td>
                      <td className="border border-black px-1 py-1 text-center font-mono">{r.vals[c.key].obt ? r.vals[c.key].weighted.toFixed(1) : ''}</td>
                    </React.Fragment>
                  ))}
                  <td className="border border-black px-2 py-1 text-center font-mono font-bold">{r.totalWeighted > 0 ? r.totalWeighted.toFixed(1) : ''}</td>
                </tr>
              ))}
            </tbody>
          </table>
          {cfg.displayNote && cfg.noteText && <div className="mt-2 border border-black p-1.5 text-[10.5px]"><strong>Note:</strong> {cfg.noteText}</div>}
          <div className="mt-8 flex justify-between items-end">
            <OfficialSignature role="accountant" label="Class Teacher" />
            <OfficialSignature role="principal" label="Principal" />
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="bg-[#e8eeaa] border-2 border-[#a9b35e] rounded-xl p-2.5 space-y-2 flex flex-col min-h-[540px] lg:h-[calc(100vh-110px)]">
      {/* Top Bar matching screenshot */}
      <div className="flex flex-wrap items-center gap-2 text-xs font-bold shrink-0">
        <div>
          Exam: <input value={examTitle} onChange={(e) => setExamTitle(e.target.value)} className="w-32 px-2 py-1 bg-white border border-slate-400 rounded" />
        </div>
        <div>
          Pass % <input type="number" value={passPct} onChange={(e) => setPassPct(Number(e.target.value) || 0)} className="w-12 px-1.5 py-1 bg-white border border-slate-400 rounded text-center font-mono" />
        </div>
        <div className="px-2.5 py-1 bg-white border-2 border-red-500 rounded-full text-red-700">
          Total Students: {rows.length}
        </div>
        <div>
          Class:
          <select value={className} onChange={(e) => setClassName(e.target.value)} className="ml-1 px-2 py-1 bg-white border border-slate-400 rounded">
            <option value="All">All</option>
            {uniqueClasses.map((c) => <option key={c} value={c}>{c}</option>)}
          </select>
        </div>
        <div>
          Section:
          <select value={section} onChange={(e) => setSection(e.target.value)} className="ml-1 px-2 py-1 bg-white border border-slate-400 rounded">
            <option value="All">All</option>
            <option value="A">A</option>
            <option value="B">B</option>
            <option value="C">C</option>
          </select>
        </div>
        <div>
          Admission No. <input value={admFilter} onChange={(e) => setAdmFilter(e.target.value)} className="w-14 px-1.5 py-1 bg-white border border-slate-400 rounded text-center font-mono" />
        </div>
        <div className="ml-auto flex items-center gap-1.5">
          <button type="button" onClick={() => setSearchModalOpen(true)} className="px-2.5 py-1 bg-white hover:bg-blue-50 border border-slate-400 rounded flex items-center gap-1">
            <Search className="w-3.5 h-3.5 text-slate-700" /> Search
          </button>
          <button type="button" onClick={handleSaveCompile} className="px-3 py-1 bg-emerald-600 hover:bg-emerald-700 text-white rounded flex items-center gap-1">
            <Save className="w-3.5 h-3.5" /> Save
          </button>
          <button type="button" onClick={() => setIsEditing((v) => !v)} className={`px-3 py-1 border rounded flex items-center gap-1 ${isEditing ? 'bg-amber-400 border-amber-600' : 'bg-white border-slate-400'}`}>
            <Edit3 className="w-3.5 h-3.5 text-blue-700" /> Edit
          </button>
          <button type="button" onClick={onBack} className="px-3 py-1 bg-white hover:bg-slate-100 border border-slate-400 rounded flex items-center gap-1">
            <ArrowLeft className="w-3.5 h-3.5 text-amber-600" /> Back
          </button>
          <div className="w-10 h-11 border border-slate-500 bg-white flex items-center justify-center overflow-hidden rounded">
            {selectedAdm ? (
              <img src={`/api/photo/${selectedAdm}`} alt="" className="w-full h-full object-cover" onError={(e) => { (e.target as HTMLImageElement).style.display = 'none'; }} />
            ) : (
              <span className="text-[9px] text-slate-400">Pic</span>
            )}
          </div>
        </div>
      </div>

      {msg && <div className="px-3 py-1 bg-emerald-100 border border-emerald-400 text-emerald-900 text-xs font-bold rounded shrink-0">{msg}</div>}

      {/* Page1..Page12 + Master Sheet Tabs */}
      <div className="flex flex-wrap gap-0.5 text-[11px] font-bold shrink-0">
        {Array.from({ length: 12 }, (_, i) => (
          <button
            key={i}
            type="button"
            onClick={() => setActivePage(i)}
            className={`flex-1 min-w-[54px] py-1 border rounded-t ${
              activePage === i ? 'bg-white text-blue-800 border-slate-600' : 'bg-[#cfd96b] hover:bg-[#dce67a] border-slate-400'
            }`}
            title={subjects[i]?.subject_name || `Page ${i + 1}`}
          >
            {subjects[i] ? subjects[i].subject_name.slice(0, 7) : `Page${i + 1}`}
          </button>
        ))}
        <button
          type="button"
          onClick={() => setActivePage('master')}
          className={`px-3 py-1 border rounded-t ${
            activePage === 'master' ? 'bg-white text-red-700 border-slate-600' : 'bg-[#cfd96b] hover:bg-[#dce67a] border-slate-400'
          }`}
        >
          Master Sheet
        </button>
      </div>

      {/* Main Grouped Grid */}
      <div className="flex-1 min-h-0 bg-white border border-slate-500 overflow-auto">
        <table className="w-full text-[11px] border-collapse whitespace-nowrap">
          <thead className="sticky top-0 z-10 bg-[#cfd96b] text-slate-900 font-bold">
            <tr>
              <th rowSpan={3} className="border border-slate-400 px-2 py-1 text-center bg-[#f0f0f0]">Admission<br />No.</th>
              <th rowSpan={3} className="border border-slate-400 px-2 py-1 text-left bg-[#f0f0f0]">Student's Name</th>
              <th colSpan={6} className="border border-slate-400 px-2 py-1 text-center">Monthly Test</th>
              <th colSpan={6} className="border border-slate-400 px-2 py-1 text-center">Term Test</th>
              <th rowSpan={2} className="border border-slate-400 px-2 py-1 text-center bg-white">
                {weights.m1 + weights.m2 + weights.m3 + weights.t1 + weights.t2 + weights.t3}%
              </th>
            </tr>
            <tr>
              {TEST_COLS.map((c) => (
                <th key={c.key} colSpan={2} className="border border-slate-400 px-1 py-0.5 text-center">
                  <div>{c.label}</div>
                  <div className="flex items-center justify-center gap-1 mt-0.5">
                    <input
                      type="number"
                      value={maxes[c.key]}
                      onChange={(e) => setMaxes((m) => ({ ...m, [c.key]: Number(e.target.value) || 0 }))}
                      className="w-11 px-1 bg-white border border-slate-400 rounded text-center font-mono text-[10px]"
                      title="Max Marks"
                    />
                    <input
                      type="number"
                      value={weights[c.key]}
                      onChange={(e) => setWeights((w) => ({ ...w, [c.key]: Number(e.target.value) || 0 }))}
                      className="w-10 px-1 bg-white border border-slate-400 rounded text-center font-mono text-[10px]"
                      title="Weight %"
                    />
                    <span>%</span>
                  </div>
                </th>
              ))}
            </tr>
            <tr className="bg-[#f0f0f0]">
              {TEST_COLS.map((c) => (
                <React.Fragment key={c.key}>
                  <th className="border border-slate-400 px-1.5 py-1 text-center">Obt.</th>
                  <th className="border border-slate-400 px-1.5 py-1 text-center">{weights[c.key]}%</th>
                </React.Fragment>
              ))}
              <th className="border border-slate-400 px-2 py-1 text-center">Total</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-200">
            {rows.map((r) => {
              const adm = r.student.admission_no;
              return (
                <tr key={adm} onClick={() => setSelectedAdm(adm)} className={selectedAdm === adm ? 'bg-blue-100' : 'hover:bg-slate-50'}>
                  <td className="border-r border-slate-200 px-2 py-1 text-center font-mono font-bold">{adm}</td>
                  <td className="border-r border-slate-200 px-2 py-1 font-semibold">{r.student.name}</td>
                  {TEST_COLS.map((c) => (
                    <React.Fragment key={c.key}>
                      <td className="border-r border-slate-200 p-0.5 text-center">
                        {isEditing ? (
                          <input
                            value={r.vals[c.key].obt}
                            onChange={(e) => setObtMap((prev) => ({ ...prev, [adm]: { ...(prev[adm] || {}), [c.key]: e.target.value } }))}
                            className="w-12 px-1 py-0.5 border border-slate-300 rounded text-center font-mono"
                          />
                        ) : (
                          <span className="font-mono">{r.vals[c.key].obt}</span>
                        )}
                      </td>
                      <td className="border-r border-slate-200 px-1.5 py-1 text-center font-mono">{r.vals[c.key].weighted.toFixed(1)}</td>
                    </React.Fragment>
                  ))}
                  <td className="px-2 py-1 text-center font-mono font-extrabold text-blue-800">{Math.round(r.totalWeighted)}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>

      {/* Bottom Controls matching screenshot */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-2 text-[11px] shrink-0">
        <div className="lg:col-span-2 bg-[#cfd96b] border border-[#9ea846] rounded p-2 space-y-1.5 font-bold">
          <div>Calculation</div>
          <button type="button" onClick={loadData} className="w-full py-1.5 bg-white hover:bg-blue-50 border border-slate-400 rounded flex items-center justify-center gap-1">
            <Calculator className="w-3.5 h-3.5" /> Calculation
          </button>
          <button type="button" onClick={() => setObtMap({})} className="w-full py-1.5 bg-white hover:bg-blue-50 border border-slate-400 rounded flex items-center justify-center gap-1">
            <RefreshCw className="w-3.5 h-3.5 text-blue-600" /> Reset positions
          </button>
        </div>

        <div className="lg:col-span-2 bg-[#cfd96b] border border-[#9ea846] rounded p-2 space-y-1.5 font-bold">
          <div>Print</div>
          <div className="flex flex-wrap gap-2 text-[10.5px]">
            <label className="flex items-center gap-1"><input type="checkbox" checked={cfg.printOnA4} onChange={(e) => setCfg((c) => ({ ...c, printOnA4: e.target.checked }))} /> Print on A4</label>
            <label className="flex items-center gap-1"><input type="checkbox" checked={cfg.printOnLetterPad} onChange={(e) => setCfg((c) => ({ ...c, printOnLetterPad: e.target.checked }))} /> Letter Pad</label>
          </div>
          <button type="button" onClick={() => setPrintOpen(true)} className="w-full py-2 bg-white hover:bg-blue-50 border border-slate-400 rounded flex items-center justify-center gap-1.5">
            <Printer className="w-4 h-4 text-slate-800" /> Print
          </button>
        </div>

        <div className="lg:col-span-3 bg-[#cfd96b] border border-[#9ea846] rounded p-2 space-y-1.5 font-bold">
          <div>SMS &amp; Export</div>
          <div className="grid grid-cols-2 gap-1">
            <button type="button" onClick={() => sendWhatsApp(false)} className="py-1 bg-white hover:bg-amber-50 border border-slate-400 rounded">Send SMS</button>
            <button type="button" onClick={() => sendWhatsApp(true)} className="py-1 bg-white hover:bg-amber-50 border border-slate-400 rounded">SMS Combine</button>
            <button type="button" onClick={() => sendWhatsApp(true)} className="col-span-2 py-1 bg-white hover:bg-green-50 border border-slate-400 rounded flex items-center justify-center gap-1">
              <MessageCircle className="w-3.5 h-3.5 text-green-600" /> WhatsApp SMS
            </button>
            <button type="button" onClick={exportPortalJson} className="py-1 bg-white hover:bg-sky-50 border border-slate-400 rounded">Export Portal</button>
            <button type="button" onClick={exportCsv} className="py-1 bg-white hover:bg-emerald-50 border border-slate-400 rounded">Export CSV</button>
          </div>
        </div>

        <div className="lg:col-span-3 bg-[#cfd96b] border border-[#9ea846] rounded p-2 space-y-1">
          <div className="font-extrabold">Result Card Setting</div>
          <div className="grid grid-cols-3 gap-1 text-[10px]">
            <label className="flex items-center gap-0.5"><input type="checkbox" checked={cfg.printClassWork} onChange={(e) => setCfg((c) => ({ ...c, printClassWork: e.target.checked }))} /> Class work</label>
            <label className="flex items-center gap-0.5"><input type="checkbox" checked={cfg.printHomework} onChange={(e) => setCfg((c) => ({ ...c, printHomework: e.target.checked }))} /> Homework</label>
            <label className="flex items-center gap-0.5"><input type="checkbox" checked={cfg.printAttitude} onChange={(e) => setCfg((c) => ({ ...c, printAttitude: e.target.checked }))} /> Attitude</label>
            <label className="flex items-center gap-0.5"><input type="checkbox" checked={cfg.printAttendance} onChange={(e) => setCfg((c) => ({ ...c, printAttendance: e.target.checked }))} /> Attendance</label>
            <label className="flex items-center gap-0.5"><input type="checkbox" checked={cfg.showStrength} onChange={(e) => setCfg((c) => ({ ...c, showStrength: e.target.checked }))} /> Strength</label>
            <label className="flex items-center gap-0.5"><input type="checkbox" checked={cfg.printPosition} onChange={(e) => setCfg((c) => ({ ...c, printPosition: e.target.checked }))} /> Position</label>
            <label className="flex items-center gap-0.5"><input type="checkbox" checked={cfg.printCurrentPassFail} onChange={(e) => setCfg((c) => ({ ...c, printCurrentPassFail: e.target.checked }))} /> Curr Pass/fail</label>
            <label className="flex items-center gap-0.5"><input type="checkbox" checked={cfg.printOverallPassFail} onChange={(e) => setCfg((c) => ({ ...c, printOverallPassFail: e.target.checked }))} /> Over Pass/fail</label>
            <label className="flex items-center gap-0.5"><input type="checkbox" checked={cfg.printStars} onChange={(e) => setCfg((c) => ({ ...c, printStars: e.target.checked }))} /> Stars</label>
          </div>
          <div className="flex items-center gap-2 text-[10px]">
            <span>Att Total:</span>
            <input value={cfg.totalAttendance} onChange={(e) => setCfg((c) => ({ ...c, totalAttendance: e.target.value }))} className="w-12 px-1 bg-white border border-slate-400 rounded font-mono text-center" />
            <label className="flex items-center gap-1"><input type="checkbox" checked={cfg.displayNote} onChange={(e) => setCfg((c) => ({ ...c, displayNote: e.target.checked }))} /> Note:</label>
            <input value={cfg.noteText} onChange={(e) => setCfg((c) => ({ ...c, noteText: e.target.value }))} placeholder="Display note..." className="flex-1 px-1 bg-white border border-slate-400 rounded" />
          </div>
        </div>

        <div className="lg:col-span-2 bg-[#cfd96b] border border-[#9ea846] rounded p-2 space-y-1 font-bold">
          <div className="flex items-center justify-between">
            <span>Per% =</span>
            <input value={pctEq} onChange={(e) => setPctEq(e.target.value)} className="w-16 px-1 bg-white border border-slate-400 rounded text-right font-mono" />
          </div>
          <div className="flex items-center justify-between">
            <span>Per% &gt;</span>
            <input value={pctGt} onChange={(e) => setPctGt(e.target.value)} className="w-16 px-1 bg-white border border-slate-400 rounded text-right font-mono" />
          </div>
          <div className="flex items-center justify-between">
            <span>Per% &lt;</span>
            <input value={pctLt} onChange={(e) => setPctLt(e.target.value)} className="w-16 px-1 bg-white border border-slate-400 rounded text-right font-mono" />
          </div>
        </div>
      </div>

      {/* SEARCH RECORD Modal matching screenshot */}
      {searchModalOpen && (
        <div className="fixed inset-0 bg-slate-900/50 flex items-center justify-center z-50 p-4">
          <div className="bg-[#c9d956] border-2 border-slate-700 rounded-xl shadow-2xl w-full max-w-lg p-5 space-y-4 text-xs">
            <div className="text-center font-extrabold text-lg border-b border-slate-600 pb-2">SEARCH RECORD</div>
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 font-bold">
              <div>
                <label className="block mb-1">Select Field</label>
                <select value={searchField} onChange={(e) => setSearchField(e.target.value)} className="w-full px-2 py-1.5 bg-white border border-slate-400 rounded">
                  <option value="Class">Class</option>
                  <option value="Admission No.">Admission No.</option>
                </select>
              </div>
              <div>
                <label className="block mb-1">Select Class</label>
                <select value={tmpClass} onChange={(e) => setTmpClass(e.target.value)} className="w-full px-2 py-1.5 bg-white border border-slate-400 rounded">
                  <option value="All">All</option>
                  {uniqueClasses.map((c) => <option key={c} value={c}>{c}</option>)}
                </select>
              </div>
              <div>
                <label className="block mb-1">Section</label>
                <select value={tmpSec} onChange={(e) => setTmpSec(e.target.value)} className="w-full px-2 py-1.5 bg-white border border-slate-400 rounded">
                  <option value="All">All</option>
                  <option value="A">A</option>
                  <option value="B">B</option>
                  <option value="C">C</option>
                </select>
              </div>
              <div>
                <label className="block mb-1">Group</label>
                <select value={tmpGroup} onChange={(e) => setTmpGroup(e.target.value)} className="w-full px-2 py-1.5 bg-white border border-slate-400 rounded">
                  <option value="">All</option>
                  <option value="Science">Science</option>
                  <option value="Arts">Arts</option>
                </select>
              </div>
            </div>
            <div className="flex justify-center gap-3 pt-2 font-bold">
              <button
                type="button"
                onClick={() => {
                  setClassName(tmpClass);
                  setSection(tmpSec);
                  setGroupFilter(tmpGroup);
                  setSearchModalOpen(false);
                }}
                className="px-4 py-1.5 bg-white hover:bg-blue-50 border border-slate-500 rounded shadow-xs"
              >
                Search Current Student
              </button>
              <button
                type="button"
                onClick={() => setSearchModalOpen(false)}
                className="px-4 py-1.5 bg-white hover:bg-slate-100 border border-slate-500 rounded shadow-xs"
              >
                Cancel
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

// ============================================================================
// 4. CONDUCT ASSESSMENT (20 TRAITS = 200 MARKS)
// ============================================================================
const CONDUCT_TRAITS = [
  '1. Mannerism',
  '2. Sociability',
  '3. Obedience',
  '4. Etiquette',
  '5. Punctuality / Attendance',
  '6. Hard work',
  '7. Follows Direction',
  '8. Cleanliness of Uniform',
  '9. Cleanliness of Nails',
  '10. Cleanliness of Hairs',
  '11. Cleanliness of Teeth',
  '12. Participation in class Activities',
  '13. Participation in Games / Sports',
  '14. Care of school Property',
  '15. Care of own Property',
  '16. Sense of Responsibility',
  '17. Confidence on Stage',
  '18. Cooperation with Others',
  '19. Wishing elders on seeing them',
  '20. Respect towards teacher',
];

export const ConductAssessmentModule: React.FC<{ onBack: () => void }> = ({ onBack }) => {
  const branding = useSchoolBranding();
  const [session, setSession] = useState(branding?.session || '2026-2027');
  const [students, setStudents] = useState<Student[]>([]);
  const [idx, setIdx] = useState(0);
  const [scores, setScores] = useState<Record<string, number>>({});
  const [positionInClass, setPositionInClass] = useState('');
  const [classFilter, setClassFilter] = useState('All');
  const [msg, setMsg] = useState('');
  const [printMode, setPrintMode] = useState(false);

  useEscapeHandler(() => {
    if (printMode) { setPrintMode(false); return true; }
    onBack();
    return true;
  }, [printMode, onBack]);

  useEffect(() => {
    window.api.listStudents({ status: 'Active' }).then(setStudents);
  }, []);

  const filtered = useMemo(
    () => students.filter((s) => classFilter === 'All' || s.class_name === classFilter),
    [students, classFilter]
  );
  const currentStudent = filtered[idx] || filtered[0] || null;
  const uniqueClasses = Array.from(new Set(students.map((s) => s.class_name).filter(Boolean))).sort();

  useEffect(() => {
    if (!currentStudent) return;
    window.api.getConductAssessment({ session, admission_no: currentStudent.admission_no }).then((res) => {
      if (res) {
        try { setScores(JSON.parse(res.scores_json || '{}')); } catch { setScores({}); }
        setPositionInClass(res.position_in_class || '');
      } else {
        setScores({});
        setPositionInClass('');
      }
    });
  }, [currentStudent?.admission_no, session]);

  const totalObtained = CONDUCT_TRAITS.reduce((sum, t) => sum + (Number(scores[t]) || 0), 0);

  const handleSave = async () => {
    if (!currentStudent) return;
    await window.api.saveConductAssessment({
      session,
      admission_no: currentStudent.admission_no,
      scores,
      total_obtained: totalObtained,
      position_in_class: positionInClass,
    });
    setMsg(`Conduct Assessment saved for ${currentStudent.name}.`);
    setTimeout(() => setMsg(''), 3000);
  };

  if (printMode && currentStudent) {
    return (
      <div className="min-h-screen bg-slate-200 p-3 print:bg-white print:p-0">
        <PageSetupBar
          title={`Conduct Assessment — ${currentStudent.name}`}
          documentTitle={`Conduct Assessment - ${currentStudent.name}`}
          defaultSize="A4 portrait"
          onSizeChange={() => {}}
          onClose={() => setPrintMode(false)}
        />
        <div className="print-sheet bg-white mx-auto p-6 border border-slate-300 text-black text-xs print:border-0" style={{ maxWidth: '780px' }}>
          <div className="flex items-center justify-between border-b-2 border-black pb-2 mb-3">
            <img src={branding?.logo_data || '/api/asset/mono.jpg'} alt="" className="w-14 h-14 object-contain" onError={(e) => { (e.target as HTMLImageElement).style.display = 'none'; }} />
            <div className="text-center flex-1">
              <div className="text-lg font-extrabold uppercase">{branding?.school_name || 'School'}</div>
              <div className="text-xs font-bold mt-1">CONDUCT ASSESSMENT FOR THE SESSION {session}</div>
            </div>
            <img src={`/api/photo/${currentStudent.admission_no}`} alt="" className="w-14 h-16 border border-black object-cover" onError={(e) => { (e.target as HTMLImageElement).style.display = 'none'; }} />
          </div>
          <div className="grid grid-cols-2 gap-2 border border-black p-2 mb-3 text-[11px]">
            <div><strong>Student's Name:</strong> {currentStudent.name}</div>
            <div><strong>Admission No.:</strong> {currentStudent.admission_no}</div>
            <div><strong>Father's Name:</strong> {currentStudent.father_name}</div>
            <div><strong>Class:</strong> {currentStudent.class_name} ({currentStudent.section})</div>
          </div>
          <table className="w-full border-collapse border border-black text-[11px]">
            <thead>
              <tr className="bg-slate-100 font-bold">
                <th className="border border-black px-2 py-1 text-left">Title</th>
                <th className="border border-black px-2 py-1 text-center w-24">Max Marks</th>
                <th className="border border-black px-2 py-1 text-center w-24">Marks Obtained</th>
                <th className="border border-black px-2 py-1 text-center w-20">Per%</th>
              </tr>
            </thead>
            <tbody>
              {CONDUCT_TRAITS.map((t) => {
                const obt = Number(scores[t]) || 0;
                return (
                  <tr key={t}>
                    <td className="border border-black px-2 py-1">{t}</td>
                    <td className="border border-black px-2 py-1 text-center font-mono">10</td>
                    <td className="border border-black px-2 py-1 text-center font-mono font-bold">{obt || ''}</td>
                    <td className="border border-black px-2 py-1 text-center font-mono">{obt ? `${obt * 10}%` : ''}</td>
                  </tr>
                );
              })}
              <tr className="bg-slate-100 font-extrabold">
                <td className="border border-black px-2 py-1.5">Total</td>
                <td className="border border-black px-2 py-1.5 text-center font-mono">200</td>
                <td className="border border-black px-2 py-1.5 text-center font-mono">{totalObtained}</td>
                <td className="border border-black px-2 py-1.5 text-center font-mono">{((totalObtained / 200) * 100).toFixed(1)}%</td>
              </tr>
            </tbody>
          </table>
          <div className="mt-8 flex justify-between items-end">
            <OfficialSignature role="accountant" label="Class Teacher" />
            <OfficialSignature role="principal" label="Principal" />
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="bg-[#d7e862] border-2 border-[#a9b35e] rounded-xl p-3 space-y-3">
      {msg && <div className="px-3 py-1 bg-emerald-100 border border-emerald-400 text-emerald-900 text-xs font-bold rounded">{msg}</div>}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
        <div className="lg:col-span-7 bg-white border border-slate-400 rounded overflow-auto max-h-[540px]">
          <table className="w-full text-xs border-collapse">
            <thead className="bg-black text-white sticky top-0">
              <tr>
                <th className="px-2 py-1.5 text-left">Title</th>
                <th className="px-2 py-1.5 text-center w-24">Max Marks</th>
                <th className="px-2 py-1.5 text-center w-28">Marks Obtained</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200">
              {CONDUCT_TRAITS.map((t) => (
                <tr key={t} className="hover:bg-slate-50">
                  <td className="px-2 py-1 font-semibold">{t}</td>
                  <td className="px-2 py-1 text-center font-mono">10</td>
                  <td className="p-0.5 text-center">
                    <input
                      type="number"
                      min={0}
                      max={10}
                      value={scores[t] ?? ''}
                      onChange={(e) => setScores((prev) => ({ ...prev, [t]: Math.min(10, Math.max(0, Number(e.target.value) || 0)) }))}
                      className="w-20 px-1.5 py-0.5 border border-slate-300 rounded text-center font-mono font-bold"
                    />
                  </td>
                </tr>
              ))}
              <tr className="bg-slate-100 font-extrabold">
                <td className="px-2 py-1.5">Total</td>
                <td className="px-2 py-1.5 text-center font-mono">200</td>
                <td className="px-2 py-1.5 text-center font-mono text-blue-800">{totalObtained}</td>
              </tr>
            </tbody>
          </table>
        </div>

        <div className="lg:col-span-5 space-y-3 text-xs font-bold">
          <div className="text-center text-base font-extrabold">Conduct Assessment — Session {session}</div>
          {currentStudent && (
            <div className="bg-white/90 border border-slate-400 rounded p-3 space-y-1.5">
              <div>Name: <span className="text-blue-900">{currentStudent.name}</span></div>
              <div>Class: {currentStudent.class_name} ({currentStudent.section})</div>
              <div>Father's Name: {currentStudent.father_name}</div>
              <div>Admission No.: <span className="font-mono">{currentStudent.admission_no}</span></div>
            </div>
          )}
          <div className="grid grid-cols-2 gap-2">
            <div>
              <label className="block mb-1">Filter Class</label>
              <select value={classFilter} onChange={(e) => { setClassFilter(e.target.value); setIdx(0); }} className="w-full px-2 py-1.5 bg-white border border-slate-400 rounded">
                <option value="All">All Classes</option>
                {uniqueClasses.map((c) => <option key={c} value={c}>{c}</option>)}
              </select>
            </div>
            <div>
              <label className="block mb-1">Session</label>
              <select value={session} onChange={(e) => setSession(e.target.value)} className="w-full px-2 py-1.5 bg-white border border-slate-400 rounded">
                <option value="2026-2027">2026-2027</option>
                <option value="2025-2026">2025-2026</option>
              </select>
            </div>
            <div>
              <label className="block mb-1">Position in Class</label>
              <input value={positionInClass} onChange={(e) => setPositionInClass(e.target.value)} className="w-full px-2 py-1.5 bg-white border border-slate-400 rounded" />
            </div>
            <div className="flex items-end gap-1">
              <button type="button" onClick={() => setIdx((i) => Math.max(0, i - 1))} className="flex-1 py-1.5 bg-white border border-slate-400 rounded">Prev</button>
              <button type="button" onClick={() => setIdx((i) => Math.min(filtered.length - 1, i + 1))} className="flex-1 py-1.5 bg-white border border-slate-400 rounded">Next</button>
            </div>
          </div>
          <div className="flex flex-wrap gap-2 pt-2">
            <button type="button" onClick={() => setScores({})} className="px-4 py-2 bg-white border border-slate-400 rounded">New</button>
            <button type="button" onClick={handleSave} className="px-4 py-2 bg-emerald-600 text-white rounded flex items-center gap-1"><Save className="w-4 h-4" /> Save</button>
            <button type="button" onClick={() => setPrintMode(true)} className="px-4 py-2 bg-blue-600 text-white rounded flex items-center gap-1"><Printer className="w-4 h-4" /> Print A4 Size</button>
            <button type="button" onClick={onBack} className="px-4 py-2 bg-white border border-slate-400 rounded flex items-center gap-1"><ArrowLeft className="w-4 h-4 text-amber-600" /> Close</button>
          </div>
        </div>
      </div>
    </div>
  );
};

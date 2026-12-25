import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowLeft,
  Check,
  Download,
  FileSpreadsheet,
  MessageCircle,
  MessageSquare,
  Plus,
  Printer,
  RefreshCw,
  Save,
  Trash2,
  Upload,
} from 'lucide-react';
import { ClassSection, Student } from '../types';
import { PageSetupBar, PrintPaperSize } from '../components/PageSetupBar';
import { OfficialSignature, useSchoolBranding } from '../components/OfficialSignature';
import { useEscapeHandler } from '../utils/shortcuts';

// ============================================================================
// 1. ADD SUBJECTS / MAXIMUM MARKS
// ============================================================================
export const AddSubjectsMaxMarks: React.FC<{ onBack: () => void }> = ({ onBack }) => {
  const branding = useSchoolBranding();
  const [session, setSession] = useState('2026-2027');
  useEffect(() => {
    if (branding?.session) setSession(branding.session);
  }, [branding?.session]);
  const [classes, setClasses] = useState<ClassSection[]>([]);
  const [className, setClassName] = useState('');
  const [section, setSection] = useState('A');
  const [groupName, setGroupName] = useState('');
  const [rows, setRows] = useState<{ sr_no: number; subject_name: string; max_marks: number; pass_marks: number }[]>([]);
  const [msg, setMsg] = useState('');
  const fileRef = useRef<HTMLInputElement>(null);

  const [saving, setSaving] = useState(false);

  useEscapeHandler(() => {
    onBack();
    return true;
  }, [onBack]);

  useEffect(() => {
    window.api.listClasses().then((cls) => {
      setClasses(cls);
      const unique = Array.from(new Set(cls.map((c) => c.class_name).filter(Boolean))).sort();
      if (unique.length > 0 && !className) {
        const firstCls = unique[0];
        setClassName(firstCls);
        const firstSec = cls.find((c) => c.class_name === firstCls)?.section || 'A';
        setSection(firstSec);
      } else if (unique.length === 0 && !className) {
        setClassName('Prep');
      }
    });
  }, []);

  const uniqueClasses = Array.from(new Set([...classes.map((c) => c.class_name).filter(Boolean), ...(className ? [className] : [])])).sort();
  const sections = Array.from(new Set(classes.filter((c) => c.class_name === className).map((c) => c.section).filter(Boolean)));
  const sectionChoices = sections.length > 0 ? sections : ['A', 'B', 'C'];

  const loadSubjects = async () => {
    if (!className) return;
    const list = await window.api.getExamSubjects({ session, class_name: className, section, group_name: groupName });
    if (list.length > 0) {
      setRows(list.map((r, i) => ({
        sr_no: Number(r.sr_no) || i + 1,
        subject_name: r.subject_name || '',
        max_marks: Number(r.max_marks) || 100,
        pass_marks: Number(r.pass_marks) || 33,
      })));
    } else {
      setRows([
        { sr_no: 1, subject_name: 'English', max_marks: 100, pass_marks: 33 },
        { sr_no: 2, subject_name: 'Urdu', max_marks: 100, pass_marks: 33 },
        { sr_no: 3, subject_name: 'Mathematics', max_marks: 100, pass_marks: 33 },
        { sr_no: 4, subject_name: 'Science / G.K', max_marks: 100, pass_marks: 33 },
        { sr_no: 5, subject_name: 'Islamiat', max_marks: 50, pass_marks: 17 },
      ]);
    }
  };

  useEffect(() => {
    loadSubjects();
  }, [session, className, section, groupName]);

  const handleSave = async () => {
    if (!className) {
      setMsg('Please select a Class before saving.');
      return;
    }
    setSaving(true);
    try {
      const res = await window.api.saveExamSubjects({ session, class_name: className, section, group_name: groupName, rows });
      await loadSubjects();
      setMsg(`Saved ${res.saved} subjects for ${className} (${section}) — ${session}.`);
      setTimeout(() => setMsg(''), 3500);
    } catch (err: any) {
      setMsg(err?.message || 'Failed to save subjects.');
    } finally {
      setSaving(false);
    }
  };

  useEffect(() => {
    const onSave = () => { handleSave(); };
    window.addEventListener('app:save', onSave);
    return () => window.removeEventListener('app:save', onSave);
  });

  const exportPortal = () => {
    const blob = new Blob([JSON.stringify({ session, class_name: className, section, group_name: groupName, subjects: rows }, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `subjects_${className}_${section}_${session}.json`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const importPortal = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      try {
        const parsed = JSON.parse(String(reader.result || '{}'));
        const list = Array.isArray(parsed.subjects) ? parsed.subjects : Array.isArray(parsed) ? parsed : [];
        if (list.length > 0) {
          setRows(list.map((r: any, i: number) => ({
            sr_no: Number(r.sr_no) || i + 1,
            subject_name: String(r.subject_name || ''),
            max_marks: Number(r.max_marks) || 100,
            pass_marks: Number(r.pass_marks) || 33,
          })));
          setMsg(`Imported ${list.length} subjects from portal file. Click Save to apply.`);
        }
      } catch {
        setMsg('Invalid JSON file.');
      }
    };
    reader.readAsText(file);
  };

  return (
    <div className="bg-[#e8eeaa] border-2 border-[#a9b35e] rounded-xl p-3 space-y-3 min-h-[540px] flex flex-col">
      <input ref={fileRef} type="file" accept=".json" className="hidden" onChange={importPortal} />
      <div className="text-center font-extrabold text-lg text-slate-900">Enter Subjects and Maximum Marks</div>

      {msg && (
        <div className="px-3 py-1.5 bg-emerald-100 border border-emerald-400 text-emerald-900 text-xs font-bold rounded flex items-center gap-1.5">
          <Check className="w-4 h-4" /> {msg}
        </div>
      )}

      {/* Filter Row */}
      <div className="flex flex-wrap items-end justify-center gap-3 text-xs font-bold">
        <div>
          <label className="block mb-1">Select session</label>
          <select value={session} onChange={(e) => setSession(e.target.value)} className="px-2.5 py-1.5 bg-white border border-slate-400 rounded w-32 font-semibold">
            <option value="2026-2027">2026-2027</option>
            <option value="2025-2026">2025-2026</option>
            <option value="2027-2028">2027-2028</option>
          </select>
        </div>
        <div>
          <label className="block mb-1">Select Class</label>
          <select value={className} onChange={(e) => setClassName(e.target.value)} className="px-2.5 py-1.5 bg-white border border-slate-400 rounded w-36 font-semibold">
            {uniqueClasses.map((c) => <option key={c} value={c}>{c}</option>)}
          </select>
        </div>
        <div>
          <label className="block mb-1">Select Section</label>
          <select value={section} onChange={(e) => setSection(e.target.value)} className="px-2.5 py-1.5 bg-white border border-slate-400 rounded w-28 font-semibold">
            {sectionChoices.map((s) => <option key={s} value={s}>{s}</option>)}
          </select>
        </div>
        <div>
          <label className="block mb-1">Select Group</label>
          <select value={groupName} onChange={(e) => setGroupName(e.target.value)} className="px-2.5 py-1.5 bg-white border border-slate-400 rounded w-36 font-semibold">
            <option value="">All / General</option>
            <option value="Science">Science</option>
            <option value="Arts">Arts</option>
            <option value="Computer">Computer</option>
            <option value="Biology">Biology</option>
          </select>
        </div>
      </div>

      {/* Subjects Table */}
      <div className="flex-1 bg-white border border-slate-400 rounded overflow-auto p-2">
        <table className="w-full text-xs border-collapse">
          <thead className="bg-slate-100 border-b border-slate-300 font-bold">
            <tr>
              <th className="border border-slate-300 px-2 py-1.5 w-16 text-center">Sr#</th>
              <th className="border border-slate-300 px-2 py-1.5 text-left">Subject Name</th>
              <th className="border border-slate-300 px-2 py-1.5 w-32 text-right">Maximum Marks</th>
              <th className="border border-slate-300 px-2 py-1.5 w-32 text-right">Passing Marks</th>
              <th className="border border-slate-300 px-2 py-1.5 w-16 text-center">Del</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((r, idx) => (
              <tr key={idx} className="hover:bg-slate-50">
                <td className="border border-slate-200 px-2 py-1 text-center font-mono">{idx + 1}</td>
                <td className="border border-slate-200 px-1 py-1">
                  <input
                    value={r.subject_name}
                    onChange={(e) => setRows((prev) => prev.map((x, i) => (i === idx ? { ...x, subject_name: e.target.value } : x)))}
                    placeholder="Subject name..."
                    className="w-full px-2 py-1 border border-slate-300 rounded font-semibold"
                  />
                </td>
                <td className="border border-slate-200 px-1 py-1">
                  <input
                    type="number"
                    min={1}
                    value={r.max_marks}
                    onChange={(e) => setRows((prev) => prev.map((x, i) => (i === idx ? { ...x, max_marks: Number(e.target.value) || 0 } : x)))}
                    className="w-full px-2 py-1 border border-slate-300 rounded text-right font-mono font-bold"
                  />
                </td>
                <td className="border border-slate-200 px-1 py-1">
                  <input
                    type="number"
                    min={0}
                    value={r.pass_marks}
                    onChange={(e) => setRows((prev) => prev.map((x, i) => (i === idx ? { ...x, pass_marks: Number(e.target.value) || 0 } : x)))}
                    className="w-full px-2 py-1 border border-slate-300 rounded text-right font-mono"
                  />
                </td>
                <td className="border border-slate-200 px-1 py-1 text-center">
                  <button
                    type="button"
                    onClick={() => setRows((prev) => prev.filter((_, i) => i !== idx))}
                    className="p-1 text-red-600 hover:bg-red-50 rounded"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
        <button
          type="button"
          onClick={() => setRows((prev) => [...prev, { sr_no: prev.length + 1, subject_name: '', max_marks: 100, pass_marks: 33 }])}
          className="mt-2 px-3 py-1 bg-blue-50 hover:bg-blue-100 text-blue-700 border border-blue-300 rounded text-xs font-bold inline-flex items-center gap-1"
        >
          <Plus className="w-3.5 h-3.5" /> Add Subject Row
        </button>
      </div>

      {/* Bottom Action Bar */}
      <div className="flex flex-wrap items-center justify-center gap-2 text-xs font-bold">
        <button
          type="button"
          onClick={() => fileRef.current?.click()}
          className="px-3 py-1.5 bg-white hover:bg-emerald-50 border border-slate-400 rounded flex items-center gap-1.5"
        >
          <Download className="w-4 h-4 text-emerald-600" /> Download subjects from the webportal
        </button>
        <button
          type="button"
          onClick={exportPortal}
          className="px-3 py-1.5 bg-white hover:bg-sky-50 border border-slate-400 rounded flex items-center gap-1.5"
        >
          <Upload className="w-4 h-4 text-sky-600" /> Upload subjects to Web Portal
        </button>
        <button
          type="button"
          onClick={handleSave}
          disabled={saving}
          className="px-4 py-1.5 bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 text-white border border-emerald-700 rounded flex items-center gap-1.5"
        >
          <Save className="w-4 h-4" /> {saving ? 'Saving...' : 'Save'}
        </button>
        <button
          type="button"
          onClick={onBack}
          className="px-4 py-1.5 bg-white hover:bg-slate-100 border border-slate-400 rounded flex items-center gap-1.5"
        >
          <ArrowLeft className="w-4 h-4 text-amber-600" /> Close
        </button>
      </div>
    </div>
  );
};

// ============================================================================
// 2. SET REMARKS
// ============================================================================
export const SetRemarksModule: React.FC<{ onBack: () => void }> = ({ onBack }) => {
  const [rows, setRows] = useState<any[]>([]);
  const [msg, setMsg] = useState('');

  useEscapeHandler(() => {
    onBack();
    return true;
  }, [onBack]);

  useEffect(() => {
    window.api.getExamRemarks().then(setRows);
  }, []);

  const handleSave = async () => {
    await window.api.saveExamRemarks(rows);
    setMsg('Remarks bank saved.');
    setTimeout(() => setMsg(''), 3000);
  };

  useEffect(() => {
    const onSave = () => { handleSave(); };
    window.addEventListener('app:save', onSave);
    return () => window.removeEventListener('app:save', onSave);
  });

  const cols = [
    ['subjects_remarks', 'Subjects Remarks'],
    ['class_teacher_remarks', 'Class Teacher Remarks'],
    ['conduct', 'Conduct'],
    ['head_teacher_remarks', 'Head Teacher Remarks'],
    ['remarks', 'Remarks'],
    ['attitude', 'Attitude'],
    ['class_work', 'Class Work'],
    ['home_work', 'Home Work'],
  ];

  return (
    <div className="bg-[#e8eeaa] border-2 border-[#a9b35e] rounded-xl p-3 space-y-3 min-h-[540px] flex flex-col">
      <div className="text-center font-extrabold text-xl text-slate-900">ADD REMARKS</div>
      {msg && <div className="px-3 py-1 bg-emerald-100 border border-emerald-400 text-emerald-900 text-xs font-bold rounded">{msg}</div>}

      <div className="flex-1 bg-white border border-slate-400 overflow-auto">
        <table className="w-full text-xs border-collapse whitespace-nowrap">
          <thead className="bg-[#f3f3f3] sticky top-0 border-b border-slate-400 font-bold">
            <tr>
              <th className="border-r border-slate-300 px-2 py-1.5 w-8">#</th>
              {cols.map(([k, label]) => (
                <th key={k} className="border-r border-slate-300 px-2 py-1.5 text-left min-w-[150px]">{label}</th>
              ))}
              <th className="px-2 py-1.5 w-10"></th>
            </tr>
          </thead>
          <tbody>
            {rows.map((r, idx) => (
              <tr key={idx} className="hover:bg-slate-50 border-b border-slate-200">
                <td className="border-r border-slate-200 px-2 py-1 text-center font-mono text-slate-500">{idx + 1}</td>
                {cols.map(([k]) => (
                  <td key={k} className="border-r border-slate-200 p-0.5">
                    <input
                      value={r[k] || ''}
                      onChange={(e) => setRows((prev) => prev.map((x, i) => (i === idx ? { ...x, [k]: e.target.value } : x)))}
                      className="w-full px-1.5 py-1 text-xs focus:bg-blue-50 focus:outline-none"
                    />
                  </td>
                ))}
                <td className="px-1 text-center">
                  <button
                    type="button"
                    onClick={() => setRows((prev) => prev.filter((_, i) => i !== idx))}
                    className="p-1 text-red-600 hover:bg-red-50 rounded"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <div className="flex flex-wrap items-center justify-center gap-3 text-xs font-bold">
        <button
          type="button"
          onClick={() => setRows((prev) => [...prev, {}])}
          className="px-3 py-1.5 bg-white hover:bg-blue-50 border border-slate-400 rounded flex items-center gap-1"
        >
          <Plus className="w-3.5 h-3.5 text-blue-600" /> Add Row
        </button>
        <button
          type="button"
          onClick={handleSave}
          className="px-4 py-1.5 bg-emerald-600 hover:bg-emerald-700 text-white border border-emerald-700 rounded flex items-center gap-1"
        >
          <Save className="w-3.5 h-3.5" /> Save
        </button>
        <button
          type="button"
          onClick={onBack}
          className="px-5 py-1.5 bg-white hover:bg-slate-100 border border-slate-400 rounded flex items-center gap-1"
        >
          <ArrowLeft className="w-3.5 h-3.5 text-amber-600" /> Back
        </button>
      </div>
    </div>
  );
};

// ============================================================================
// 3. SET GRADING
// ============================================================================
export const SetGradingModule: React.FC<{ onBack: () => void }> = ({ onBack }) => {
  const [rows, setRows] = useState<any[]>([]);
  const [msg, setMsg] = useState('');

  useEscapeHandler(() => {
    onBack();
    return true;
  }, [onBack]);

  useEffect(() => {
    window.api.getExamGrading().then(setRows);
  }, []);

  const handleSave = async () => {
    await window.api.saveExamGrading(rows);
    setMsg('Grading scale and automatic remarks saved.');
    setTimeout(() => setMsg(''), 3000);
  };

  useEffect(() => {
    const onSave = () => { handleSave(); };
    window.addEventListener('app:save', onSave);
    return () => window.removeEventListener('app:save', onSave);
  });

  const upd = (idx: number, key: string, val: any) => {
    setRows((prev) => prev.map((r, i) => (i === idx ? { ...r, [key]: val } : r)));
  };

  return (
    <div className="bg-[#e8eeaa] border-2 border-[#a9b35e] rounded-xl p-3 space-y-3">
      <div className="text-center font-extrabold text-lg text-blue-900">Grading and Remarks</div>
      {msg && <div className="px-3 py-1 bg-emerald-100 border border-emerald-400 text-emerald-900 text-xs font-bold rounded">{msg}</div>}

      <div className="overflow-x-auto bg-white/80 border border-slate-400 rounded p-2">
        <table className="w-full text-[11px] border-collapse whitespace-nowrap">
          <thead className="text-blue-900 font-bold border-b border-slate-300">
            <tr>
              <th className="p-1.5 text-left">Stars</th>
              <th className="p-1.5 text-center">Grade</th>
              <th className="p-1.5 text-center">Per% From</th>
              <th className="p-1.5 text-center">Per% To</th>
              <th className="p-1.5 text-left">Subjects Remarks</th>
              <th className="p-1.5 text-left">Class Teacher Remarks</th>
              <th className="p-1.5 text-left">Conduct Remarks</th>
              <th className="p-1.5 text-left">Head Teacher's Remarks</th>
              <th className="p-1.5 text-left">Remarks</th>
              <th className="p-1.5 text-left">Interest Remarks</th>
              <th className="p-1.5 text-left">Class Work</th>
              <th className="p-1.5 text-left">Home Work</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-200">
            {rows.map((r, idx) => (
              <tr key={idx}>
                <td className="p-1"><input value={r.stars || ''} onChange={(e) => upd(idx, 'stars', e.target.value)} className="w-24 px-1.5 py-1 bg-white border border-slate-300 rounded font-semibold" /></td>
                <td className="p-1"><input value={r.grade || ''} onChange={(e) => upd(idx, 'grade', e.target.value)} className="w-14 px-1.5 py-1 bg-white border border-slate-300 rounded text-center font-bold" /></td>
                <td className="p-1"><input type="number" step="0.01" value={r.min_pct ?? 0} onChange={(e) => upd(idx, 'min_pct', e.target.value)} className="w-16 px-1 py-1 bg-white border border-slate-300 rounded text-right font-mono" /></td>
                <td className="p-1"><input type="number" step="0.01" value={r.max_pct ?? 0} onChange={(e) => upd(idx, 'max_pct', e.target.value)} className="w-16 px-1 py-1 bg-white border border-slate-300 rounded text-right font-mono" /></td>
                <td className="p-1"><input value={r.subjects_remarks || ''} onChange={(e) => upd(idx, 'subjects_remarks', e.target.value)} className="w-24 px-1.5 py-1 bg-white border border-slate-300 rounded" /></td>
                <td className="p-1"><input value={r.class_teacher_remarks || ''} onChange={(e) => upd(idx, 'class_teacher_remarks', e.target.value)} className="w-32 px-1.5 py-1 bg-white border border-slate-300 rounded" /></td>
                <td className="p-1"><input value={r.conduct_remarks || ''} onChange={(e) => upd(idx, 'conduct_remarks', e.target.value)} className="w-32 px-1.5 py-1 bg-white border border-slate-300 rounded" /></td>
                <td className="p-1"><input value={r.head_teacher_remarks || ''} onChange={(e) => upd(idx, 'head_teacher_remarks', e.target.value)} className="w-32 px-1.5 py-1 bg-white border border-slate-300 rounded" /></td>
                <td className="p-1"><input value={r.remarks || ''} onChange={(e) => upd(idx, 'remarks', e.target.value)} className="w-24 px-1.5 py-1 bg-white border border-slate-300 rounded" /></td>
                <td className="p-1"><input value={r.interest_remarks || ''} onChange={(e) => upd(idx, 'interest_remarks', e.target.value)} className="w-32 px-1.5 py-1 bg-white border border-slate-300 rounded" /></td>
                <td className="p-1"><input value={r.class_work || ''} onChange={(e) => upd(idx, 'class_work', e.target.value)} className="w-32 px-1.5 py-1 bg-white border border-slate-300 rounded" /></td>
                <td className="p-1"><input value={r.home_work || ''} onChange={(e) => upd(idx, 'home_work', e.target.value)} className="w-32 px-1.5 py-1 bg-white border border-slate-300 rounded" /></td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <div className="flex items-center justify-center gap-3">
        <button
          type="button"
          onClick={handleSave}
          className="px-6 py-1.5 bg-white hover:bg-emerald-50 border border-slate-400 rounded font-bold text-xs flex items-center gap-1.5 shadow-sm"
        >
          <Save className="w-4 h-4 text-emerald-700" /> Save Grading
        </button>
        <button
          type="button"
          onClick={onBack}
          className="px-5 py-1.5 bg-white hover:bg-slate-100 border border-slate-400 rounded font-bold text-xs flex items-center gap-1.5"
        >
          <ArrowLeft className="w-4 h-4 text-amber-600" /> Back
        </button>
      </div>
    </div>
  );
};

// ============================================================================
// 4. MAKE STUDENT'S AWARD LIST
// ============================================================================
export const MakeAwardListModule: React.FC<{ onBack: () => void }> = ({ onBack }) => {
  const branding = useSchoolBranding();
  const [classes, setClasses] = useState<ClassSection[]>([]);
  const [students, setStudents] = useState<Student[]>([]);
  const [subjects, setSubjects] = useState<any[]>([]);
  const [className, setClassName] = useState('');
  const [section, setSection] = useState('A');
  const [groupName, setGroupName] = useState('');
  const [termType, setTermType] = useState<'First Term' | 'Mid Term' | 'Final Term'>('First Term');
  const [rollWise, setRollWise] = useState(false);
  const [findMissingAdm, setFindMissingAdm] = useState('0');
  const [paperSize, setPaperSize] = useState<PrintPaperSize>('A4 landscape');
  const [showPrint, setShowPrint] = useState(false);

  useEscapeHandler(() => {
    if (showPrint) { setShowPrint(false); return true; }
    onBack();
    return true;
  }, [showPrint, onBack]);

  useEffect(() => {
    Promise.all([window.api.listClasses(), window.api.listStudents({ status: 'Active' })]).then(([cls, st]) => {
      setClasses(cls);
      setStudents(st);
      if (cls.length > 0) {
        setClassName(cls[0].class_name);
        setSection(cls[0].section || 'A');
      }
    });
  }, []);

  useEffect(() => {
    if (!className) return;
    window.api.getExamSubjects({ session: branding?.session || '2026-2027', class_name: className, section, group_name: groupName }).then(setSubjects);
  }, [className, section, groupName, branding?.session]);

  const uniqueClasses = Array.from(new Set(classes.map((c) => c.class_name))).sort();
  const sections = Array.from(new Set(classes.filter((c) => c.class_name === className).map((c) => c.section).filter(Boolean)));
  const sectionChoices = sections.length > 0 ? sections : ['A', 'B', 'C'];

  const filteredStudents = useMemo(() => {
    const list = students.filter((s) => {
      if (className && s.class_name !== className) return false;
      if (section && s.section !== section) return false;
      if (groupName && (s.group_name || '') !== groupName) return false;
      if (findMissingAdm.trim() && findMissingAdm.trim() !== '0' && String(s.admission_no) !== findMissingAdm.trim()) return false;
      return true;
    });
    if (rollWise) {
      return [...list].sort((a, b) => Number(a.admission_no) - Number(b.admission_no));
    }
    return list;
  }, [students, className, section, groupName, findMissingAdm, rollWise]);

  const activeSubjects = subjects.length > 0
    ? subjects
    : [
        { subject_name: 'English', max_marks: 100 },
        { subject_name: 'Urdu', max_marks: 100 },
        { subject_name: 'Math', max_marks: 100 },
        { subject_name: 'Science', max_marks: 100 },
        { subject_name: 'Islamiat', max_marks: 50 },
      ];

  if (showPrint) {
    return (
      <div className="min-h-screen bg-slate-200 p-3 print:bg-white print:p-0">
        <PageSetupBar
          title={`Award List - ${className} ${section} (${termType})`}
          documentTitle={`Award List - ${className} ${section} - ${termType}`}
          defaultSize={paperSize}
          onSizeChange={setPaperSize}
          onClose={() => setShowPrint(false)}
        />
        <div
          className="print-sheet bg-white mx-auto p-4 border border-slate-300 text-black text-xs print:border-0"
          style={{ maxWidth: paperSize.includes('landscape') ? '1080px' : '780px' }}
        >
          <div className="flex items-center justify-between border-b-2 border-black pb-2 mb-3">
            <img src={branding?.logo_data || '/api/asset/mono.jpg'} alt="" className="w-12 h-12 object-contain" onError={(e) => { (e.target as HTMLImageElement).style.display = 'none'; }} />
            <div className="text-center flex-1">
              <div className="text-base font-extrabold uppercase">{branding?.school_name || 'School'}</div>
              <div className="text-[11px]">{branding?.address || ''}</div>
              <div className="text-xs font-bold mt-0.5 uppercase">
                STUDENT'S AWARD LIST — {termType} ({className} {section})
              </div>
            </div>
            <div className="text-[10px] text-right font-mono">
              <div>Date: {new Date().toLocaleDateString('en-GB')}</div>
              <div>Students: {filteredStudents.length}</div>
            </div>
          </div>
          <table className="w-full border-collapse border border-black text-[10.5px]">
            <thead>
              <tr className="bg-slate-100 font-bold">
                <th className="border border-black px-1.5 py-1 text-center w-10">Sr#</th>
                <th className="border border-black px-1.5 py-1 text-center w-16">Adm #</th>
                <th className="border border-black px-2 py-1 text-left">Student's Name</th>
                <th className="border border-black px-2 py-1 text-left">Father's Name</th>
                {activeSubjects.map((s, i) => (
                  <th key={i} className="border border-black px-1.5 py-1 text-center">
                    {s.subject_name}<br />
                    <span className="text-[9px] font-normal">({s.max_marks})</span>
                  </th>
                ))}
                <th className="border border-black px-1.5 py-1 text-center w-14">Total</th>
                <th className="border border-black px-1.5 py-1 text-center w-12">%</th>
              </tr>
            </thead>
            <tbody>
              {filteredStudents.map((st, idx) => (
                <tr key={st.admission_no}>
                  <td className="border border-black px-1.5 py-1.5 text-center">{idx + 1}</td>
                  <td className="border border-black px-1.5 py-1.5 text-center font-mono">{st.admission_no}</td>
                  <td className="border border-black px-2 py-1.5 font-semibold">{st.name}</td>
                  <td className="border border-black px-2 py-1.5">{st.father_name}</td>
                  {activeSubjects.map((_, i) => (
                    <td key={i} className="border border-black px-1.5 py-1.5"></td>
                  ))}
                  <td className="border border-black px-1.5 py-1.5"></td>
                  <td className="border border-black px-1.5 py-1.5"></td>
                </tr>
              ))}
            </tbody>
          </table>
          <div className="mt-8 flex justify-between items-end">
            <OfficialSignature role="accountant" label="Class Teacher / Examiner" />
            <OfficialSignature role="principal" label="Principal" />
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="bg-[#f4f7d8] border-2 border-[#a9b35e] rounded-xl p-3 space-y-3 min-h-[540px] flex flex-col">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <label className="flex items-center gap-1.5 text-xs font-bold cursor-pointer">
          <input type="checkbox" checked={rollWise} onChange={(e) => setRollWise(e.target.checked)} />
          Print Roll No. wise
        </label>
        <div className="text-xl font-extrabold italic text-slate-900">PRINT STUDENT'S AWARD LIST</div>
        <div className="flex items-center gap-2 text-xs font-bold">
          <span>Find Miss Student</span>
          <input
            value={findMissingAdm}
            onChange={(e) => setFindMissingAdm(e.target.value)}
            className="w-16 px-2 py-1 bg-white border border-slate-400 rounded text-center text-red-700 font-bold font-mono"
          />
        </div>
      </div>

      {/* Filters & Term Radios */}
      <div className="flex flex-wrap items-end justify-end gap-3 text-xs font-bold">
        <div>
          <label className="block mb-1">Select Class</label>
          <select value={className} onChange={(e) => setClassName(e.target.value)} className="px-2.5 py-1 bg-white border border-slate-400 rounded w-32">
            {uniqueClasses.map((c) => <option key={c} value={c}>{c}</option>)}
          </select>
        </div>
        <div>
          <label className="block mb-1">Select Section</label>
          <select value={section} onChange={(e) => setSection(e.target.value)} className="px-2.5 py-1 bg-white border border-slate-400 rounded w-24">
            {sectionChoices.map((s) => <option key={s} value={s}>{s}</option>)}
          </select>
        </div>
        <div>
          <label className="block mb-1">Select Group</label>
          <select value={groupName} onChange={(e) => setGroupName(e.target.value)} className="px-2.5 py-1 bg-white border border-slate-400 rounded w-32">
            <option value="">All / General</option>
            <option value="Science">Science</option>
            <option value="Arts">Arts</option>
          </select>
        </div>
        <div className="flex flex-wrap items-center gap-3 bg-white border border-slate-400 rounded px-3 py-1.5">
          {(['First Term', 'Mid Term', 'Final Term'] as const).map((t) => (
            <label key={t} className="flex items-center gap-1 cursor-pointer">
              <input type="radio" name="awardTerm" checked={termType === t} onChange={() => setTermType(t)} />
              Print {t} List
            </label>
          ))}
        </div>
      </div>

      {/* Live Preview Grid */}
      <div className="flex-1 bg-white border border-slate-400 rounded overflow-auto">
        <table className="w-full text-xs border-collapse">
          <thead className="bg-slate-100 sticky top-0 border-b border-slate-300 font-bold">
            <tr>
              <th className="border-r border-slate-300 px-2 py-1.5 text-center w-12">Sr#</th>
              <th className="border-r border-slate-300 px-2 py-1.5 text-center w-20">Adm No.</th>
              <th className="border-r border-slate-300 px-2 py-1.5 text-left">Student's Name</th>
              <th className="border-r border-slate-300 px-2 py-1.5 text-left">Father's Name</th>
              {activeSubjects.map((s, i) => (
                <th key={i} className="border-r border-slate-300 px-2 py-1.5 text-center">
                  {s.subject_name} ({s.max_marks})
                </th>
              ))}
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-200">
            {filteredStudents.map((st, idx) => (
              <tr key={st.admission_no} className="hover:bg-slate-50">
                <td className="border-r border-slate-200 px-2 py-1 text-center">{idx + 1}</td>
                <td className="border-r border-slate-200 px-2 py-1 text-center font-mono">{st.admission_no}</td>
                <td className="border-r border-slate-200 px-2 py-1 font-semibold">{st.name}</td>
                <td className="border-r border-slate-200 px-2 py-1">{st.father_name}</td>
                {activeSubjects.map((_, i) => (
                  <td key={i} className="border-r border-slate-200 px-2 py-1 text-center text-slate-300">____</td>
                ))}
              </tr>
            ))}
            {filteredStudents.length === 0 && (
              <tr>
                <td colSpan={4 + activeSubjects.length} className="py-10 text-center text-slate-400">
                  No active students in {className} ({section}).
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>

      <div className="flex items-center justify-end gap-3 text-xs font-bold">
        <button
          type="button"
          onClick={() => setShowPrint(true)}
          className="px-5 py-1.5 bg-blue-600 hover:bg-blue-700 text-white rounded flex items-center gap-1.5"
        >
          <Printer className="w-4 h-4" /> Print Award List
        </button>
        <button
          type="button"
          onClick={onBack}
          className="px-5 py-1.5 bg-white hover:bg-slate-100 border border-slate-400 rounded flex items-center gap-1.5"
        >
          <ArrowLeft className="w-4 h-4 text-amber-600" /> Back
        </button>
      </div>
    </div>
  );
};

// ============================================================================
// 5. DATESHEET / ROLL NO. SLIP
// ============================================================================
export const DatesheetRollNoSlipModule: React.FC<{ onBack: () => void }> = ({ onBack }) => {
  const branding = useSchoolBranding();
  const session = branding?.session || '2026-2027';
  const [classes, setClasses] = useState<ClassSection[]>([]);
  const [students, setStudents] = useState<Student[]>([]);
  const [searchName, setSearchName] = useState('');
  const [className, setClassName] = useState('');
  const [section, setSection] = useState('A');
  const [groupName, setGroupName] = useState('');
  const [admFilter, setAdmFilter] = useState('0');
  const [termName, setTermName] = useState('First Term');
  const [selectedAdms, setSelectedAdms] = useState<Record<number, boolean>>({});
  const [activeAdm, setActiveAdm] = useState<number | null>(null);
  const [rolls, setRolls] = useState<Record<number, string>>({});
  const [schedule, setSchedule] = useState<{ sr_no: number; subject_name: string; exam_date: string; start_time: string; end_time: string }[]>([]);
  const [note, setNote] = useState('');
  const [applyAllClasses, setApplyAllClasses] = useState(false);
  const [upperCase, setUpperCase] = useState(false);
  const [msg, setMsg] = useState('');
  const [printMode, setPrintMode] = useState<null | 'slips' | 'class_list' | 'master'>(null);
  const [masterRows, setMasterRows] = useState<any[]>([]);
  const [paperSize, setPaperSize] = useState<PrintPaperSize>('A4 portrait');

  useEscapeHandler(() => {
    if (printMode) { setPrintMode(null); return true; }
    onBack();
    return true;
  }, [printMode, onBack]);

  useEffect(() => {
    Promise.all([window.api.listClasses(), window.api.listStudents({ status: 'Active' })]).then(([cls, st]) => {
      setClasses(cls);
      setStudents(st);
      if (cls.length > 0) {
        setClassName(cls[0].class_name);
        setSection(cls[0].section || 'A');
      }
    });
  }, []);

  const uniqueClasses = Array.from(new Set(classes.map((c) => c.class_name))).sort();
  const sections = Array.from(new Set(classes.filter((c) => c.class_name === className).map((c) => c.section).filter(Boolean)));
  const sectionChoices = sections.length > 0 ? sections : ['A', 'B', 'C'];

  const loadDatesheet = async () => {
    if (!className) return;
    const [ds, subjs] = await Promise.all([
      window.api.getExamDatesheet({ session, class_name: className, section, group_name: groupName, term_name: termName }),
      window.api.getExamSubjects({ session, class_name: className, section, group_name: groupName }),
    ]);
    setRolls(ds.rolls || {});
    setNote(ds.note || '');
    setApplyAllClasses(!!ds.apply_all_classes);
    if (ds.rows && ds.rows.length > 0) {
      setSchedule(ds.rows.map((r: any, i: number) => ({
        sr_no: Number(r.sr_no) || i + 1,
        subject_name: r.subject_name || '',
        exam_date: r.exam_date || '',
        start_time: r.start_time || '09:00 AM',
        end_time: r.end_time || '12:00 PM',
      })));
    } else if (subjs.length > 0) {
      setSchedule(subjs.map((s: any, i: number) => ({
        sr_no: i + 1,
        subject_name: s.subject_name,
        exam_date: '',
        start_time: '09:00 AM',
        end_time: '12:00 PM',
      })));
    } else {
      setSchedule([
        { sr_no: 1, subject_name: 'English', exam_date: '', start_time: '09:00 AM', end_time: '12:00 PM' },
        { sr_no: 2, subject_name: 'Urdu', exam_date: '', start_time: '09:00 AM', end_time: '12:00 PM' },
        { sr_no: 3, subject_name: 'Mathematics', exam_date: '', start_time: '09:00 AM', end_time: '12:00 PM' },
      ]);
    }
  };

  useEffect(() => {
    loadDatesheet();
  }, [session, className, section, groupName, termName]);

  const filteredStudents = useMemo(() => {
    return students.filter((s) => {
      if (className && s.class_name !== className) return false;
      if (section && s.section !== section) return false;
      if (groupName && (s.group_name || '') !== groupName) return false;
      if (admFilter.trim() && admFilter.trim() !== '0' && String(s.admission_no) !== admFilter.trim()) return false;
      if (searchName.trim()) {
        const q = searchName.trim().toLowerCase();
        if (!s.name.toLowerCase().includes(q) && !s.father_name.toLowerCase().includes(q)) return false;
      }
      return true;
    });
  }, [students, className, section, groupName, admFilter, searchName]);

  const fmtText = (t: string) => (upperCase ? String(t || '').toUpperCase() : String(t || ''));

  const handleSave = async () => {
    await window.api.saveExamDatesheet({
      session,
      class_name: className,
      section,
      group_name: groupName,
      term_name: termName,
      rows: schedule,
      note,
      apply_all_classes: applyAllClasses,
      rolls,
    });
    setMsg(`Datesheet & Roll Numbers saved for ${className} (${section}) — ${termName}.`);
    setTimeout(() => setMsg(''), 3500);
  };

  useEffect(() => {
    const onSave = () => { handleSave(); };
    window.addEventListener('app:save', onSave);
    return () => window.removeEventListener('app:save', onSave);
  });

  const exportCsv = () => {
    const lines = ['Sr#,Subject,Date,Start Time,End Time'];
    schedule.forEach((r, i) => {
      lines.push([i + 1, r.subject_name, r.exam_date, r.start_time, r.end_time].map((c) => `"${String(c || '').replace(/"/g, '""')}"`).join(','));
    });
    const blob = new Blob([lines.join('\n')], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `datesheet_${className}_${section}_${termName}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const exportPortal = () => {
    const blob = new Blob([JSON.stringify({ session, class_name: className, section, term_name: termName, schedule, note }, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `portal_datesheet_${className}_${section}.json`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const sendWhatsAppDatesheet = () => {
    const st = filteredStudents.find((s) => s.admission_no === activeAdm) || filteredStudents[0];
    const clean = String((st as any)?.whatsapp_no || st?.mobile || '').replace(/\D/g, '');
    const intl = clean.startsWith('0') ? `92${clean.slice(1)}` : clean;
    const schedLines = schedule.filter((r) => r.subject_name).map((r, i) => `${i + 1}. ${r.subject_name}: ${r.exam_date || 'TBA'} (${r.start_time}-${r.end_time})`).join('\n');
    const txt = encodeURIComponent(`${branding?.school_name || 'School'} — ${termName} Datesheet (${className} ${section})\n${st ? `Student: ${st.name} (Roll #${rolls[st.admission_no] || st.admission_no})\n` : ''}${schedLines}${note ? `\nNote: ${note}` : ''}`);
    window.open(intl ? `https://wa.me/${intl}?text=${txt}` : `https://wa.me/?text=${txt}`, '_blank');
  };

  const slipStudents = useMemo(() => {
    const checked = filteredStudents.filter((s) => selectedAdms[s.admission_no]);
    return checked.length > 0 ? checked : filteredStudents;
  }, [filteredStudents, selectedAdms]);

  if (printMode === 'slips') {
    return (
      <div className="min-h-screen bg-slate-200 p-3 print:bg-white print:p-0">
        <PageSetupBar
          title={`Roll No. Slips - ${className} ${section} (${termName})`}
          documentTitle={`Roll No Slips - ${className} ${section} - ${termName}`}
          defaultSize={paperSize}
          onSizeChange={setPaperSize}
          onClose={() => setPrintMode(null)}
        />
        <div className="space-y-4 mx-auto" style={{ maxWidth: paperSize.includes('landscape') ? '1050px' : '780px' }}>
          {slipStudents.map((st) => (
            <div key={st.admission_no} className="bg-white border-2 border-black p-4 text-black text-xs break-inside-avoid">
              <div className="flex items-start justify-between border-b-2 border-black pb-2 mb-2">
                <img src={branding?.logo_data || '/api/asset/mono.jpg'} alt="" className="w-12 h-12 object-contain" onError={(e) => { (e.target as HTMLImageElement).style.display = 'none'; }} />
                <div className="flex-1 text-center">
                  <div className="text-base font-extrabold uppercase">{branding?.school_name || 'School'}</div>
                  <div className="text-[10px]">{branding?.address || ''}</div>
                  <div className="inline-block bg-black text-white px-3 py-0.5 text-[11px] font-bold mt-1">
                    ROLL NUMBER SLIP &amp; DATESHEET — {termName.toUpperCase()} ({session})
                  </div>
                </div>
                <img src={`/api/photo/${st.admission_no}`} alt="" className="w-14 h-16 border border-black object-cover" onError={(e) => { (e.target as HTMLImageElement).style.display = 'none'; }} />
              </div>
              <div className="grid grid-cols-3 gap-2 mb-2 text-[11px] bg-slate-50 border border-black p-2">
                <div><strong>Roll No.:</strong> <span className="font-mono font-extrabold text-sm">{rolls[st.admission_no] || st.admission_no}</span></div>
                <div><strong>Admission No.:</strong> <span className="font-mono">{st.admission_no}</span></div>
                <div><strong>Class:</strong> {st.class_name} ({st.section})</div>
                <div className="col-span-2"><strong>Student's Name:</strong> <span className="font-bold">{fmtText(st.name)}</span></div>
                <div><strong>Father's Name:</strong> {fmtText(st.father_name)}</div>
              </div>
              <table className="w-full border-collapse border border-black text-[10.5px] mb-2">
                <thead>
                  <tr className="bg-slate-100 font-bold">
                    <th className="border border-black px-1.5 py-1 w-10 text-center">Sr#</th>
                    <th className="border border-black px-2 py-1 text-left">Subject</th>
                    <th className="border border-black px-2 py-1 text-center">Day / Date</th>
                    <th className="border border-black px-2 py-1 text-center">Start Time</th>
                    <th className="border border-black px-2 py-1 text-center">End Time</th>
                  </tr>
                </thead>
                <tbody>
                  {schedule.filter((r) => r.subject_name).map((r, i) => (
                    <tr key={i}>
                      <td className="border border-black px-1.5 py-1 text-center">{i + 1}</td>
                      <td className="border border-black px-2 py-1 font-semibold">{fmtText(r.subject_name)}</td>
                      <td className="border border-black px-2 py-1 text-center font-mono">{r.exam_date || '-'}</td>
                      <td className="border border-black px-2 py-1 text-center font-mono">{r.start_time}</td>
                      <td className="border border-black px-2 py-1 text-center font-mono">{r.end_time}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
              {note && <div className="text-[10.5px] border border-black p-1.5 bg-amber-50/40"><strong>Note:</strong> {note}</div>}
              <div className="mt-5 flex justify-between items-end">
                <OfficialSignature role="accountant" label="Controller of Examinations" />
                <OfficialSignature role="principal" label="Principal" />
              </div>
            </div>
          ))}
        </div>
      </div>
    );
  }

  if (printMode === 'class_list' || printMode === 'master') {
    const rowsToPrint = printMode === 'master' ? masterRows : schedule.map((s) => ({ ...s, class_name: className, section }));
    return (
      <div className="min-h-screen bg-slate-200 p-3 print:bg-white print:p-0">
        <PageSetupBar
          title={printMode === 'master' ? `Master Datesheet (${termName})` : `Class Wise Datesheet (${className} ${section})`}
          documentTitle={printMode === 'master' ? `Master Datesheet - ${termName}` : `Datesheet - ${className} ${section}`}
          defaultSize={paperSize}
          onSizeChange={setPaperSize}
          onClose={() => setPrintMode(null)}
        />
        <div className="print-sheet bg-white mx-auto p-5 border border-slate-300 text-black text-xs print:border-0" style={{ maxWidth: paperSize.includes('landscape') ? '1050px' : '780px' }}>
          <div className="text-center border-b-2 border-black pb-2 mb-3">
            <div className="text-base font-extrabold uppercase">{branding?.school_name || 'School'}</div>
            <div className="text-xs font-bold">{printMode === 'master' ? `MASTER DATESHEET — ${termName} (${session})` : `DATESHEET — ${className} (${section}) — ${termName}`}</div>
          </div>
          <table className="w-full border-collapse border border-black text-[11px]">
            <thead>
              <tr className="bg-slate-100 font-bold">
                <th className="border border-black px-2 py-1 w-10 text-center">Sr#</th>
                {printMode === 'master' && <th className="border border-black px-2 py-1 text-left">Class</th>}
                <th className="border border-black px-2 py-1 text-left">Subject</th>
                <th className="border border-black px-2 py-1 text-center">Day / Date</th>
                <th className="border border-black px-2 py-1 text-center">Start Time</th>
                <th className="border border-black px-2 py-1 text-center">End Time</th>
              </tr>
            </thead>
            <tbody>
              {rowsToPrint.map((r: any, i: number) => (
                <tr key={i}>
                  <td className="border border-black px-2 py-1 text-center">{i + 1}</td>
                  {printMode === 'master' && <td className="border border-black px-2 py-1 font-bold">{r.class_name} {r.section}</td>}
                  <td className="border border-black px-2 py-1 font-semibold">{fmtText(r.subject_name)}</td>
                  <td className="border border-black px-2 py-1 text-center font-mono">{r.exam_date || '-'}</td>
                  <td className="border border-black px-2 py-1 text-center font-mono">{r.start_time}</td>
                  <td className="border border-black px-2 py-1 text-center font-mono">{r.end_time}</td>
                </tr>
              ))}
            </tbody>
          </table>
          {note && <div className="mt-3 text-xs border border-black p-2"><strong>Note:</strong> {note}</div>}
        </div>
      </div>
    );
  }

  return (
    <div className="bg-[#e8eeaa] border-2 border-[#a9b35e] rounded-xl p-3 space-y-2.5">
      <div className="text-center font-extrabold text-lg text-slate-900">Make Datesheet/Roll No. Slip</div>
      {msg && <div className="px-3 py-1 bg-emerald-100 border border-emerald-400 text-emerald-900 text-xs font-bold rounded">{msg}</div>}

      {/* Top Filters + Photo Box */}
      <div className="flex flex-wrap items-start gap-3">
        <div className="flex-1 min-w-0 space-y-2">
          <div className="flex flex-wrap items-end gap-2 text-xs font-bold">
            <div>
              <label className="block mb-0.5">Search Name</label>
              <input value={searchName} onChange={(e) => setSearchName(e.target.value)} className="w-36 px-2 py-1 bg-white border border-slate-400 rounded" />
            </div>
            <div>
              <label className="block mb-0.5">Class</label>
              <select value={className} onChange={(e) => setClassName(e.target.value)} className="w-28 px-2 py-1 bg-white border border-slate-400 rounded">
                {uniqueClasses.map((c) => <option key={c} value={c}>{c}</option>)}
              </select>
            </div>
            <div>
              <label className="block mb-0.5">Section</label>
              <select value={section} onChange={(e) => setSection(e.target.value)} className="w-20 px-2 py-1 bg-white border border-slate-400 rounded">
                {sectionChoices.map((s) => <option key={s} value={s}>{s}</option>)}
              </select>
            </div>
            <div>
              <label className="block mb-0.5">Group</label>
              <select value={groupName} onChange={(e) => setGroupName(e.target.value)} className="w-28 px-2 py-1 bg-white border border-slate-400 rounded">
                <option value="">All</option>
                <option value="Science">Science</option>
                <option value="Arts">Arts</option>
              </select>
            </div>
            <div>
              <label className="block mb-0.5">Admission No.</label>
              <input value={admFilter} onChange={(e) => setAdmFilter(e.target.value)} className="w-20 px-2 py-1 bg-white border border-slate-400 rounded text-center font-mono" />
            </div>
            <button
              type="button"
              onClick={() => { setSearchName(''); setAdmFilter('0'); setSelectedAdms({}); }}
              className="px-3 py-1 bg-white hover:bg-blue-50 border border-slate-400 rounded flex items-center gap-1"
            >
              <RefreshCw className="w-3.5 h-3.5 text-blue-600" /> Reset
            </button>
          </div>

          {/* Student List Grid */}
          <div className="bg-white border border-slate-400 rounded max-h-44 overflow-auto">
            <table className="w-full text-[11px] border-collapse">
              <thead className="bg-slate-100 sticky top-0 border-b border-slate-300 font-bold">
                <tr>
                  <th className="border-r border-slate-300 px-1.5 py-1 w-20">Roll No.</th>
                  <th className="border-r border-slate-300 px-1.5 py-1 text-center w-20">Admission No.</th>
                  <th className="border-r border-slate-300 px-2 py-1 text-left">Name</th>
                  <th className="border-r border-slate-300 px-2 py-1 text-left">Father's Name</th>
                  <th className="border-r border-slate-300 px-1.5 py-1">Gender</th>
                  <th className="border-r border-slate-300 px-1.5 py-1">Class</th>
                  <th className="border-r border-slate-300 px-1.5 py-1 text-center">Sec</th>
                  <th className="px-1.5 py-1 text-center w-14">Select</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200">
                {filteredStudents.map((st) => (
                  <tr
                    key={st.admission_no}
                    onClick={() => setActiveAdm(st.admission_no)}
                    className={`cursor-pointer ${activeAdm === st.admission_no ? 'bg-blue-50' : 'hover:bg-slate-50'}`}
                  >
                    <td className="border-r border-slate-200 p-0.5">
                      <input
                        value={rolls[st.admission_no] ?? ''}
                        onChange={(e) => setRolls((prev) => ({ ...prev, [st.admission_no]: e.target.value }))}
                        placeholder={String(st.admission_no)}
                        className="w-full px-1 py-0.5 border border-slate-200 rounded text-center font-mono"
                      />
                    </td>
                    <td className="border-r border-slate-200 px-1.5 py-1 text-center font-mono">{st.admission_no}</td>
                    <td className="border-r border-slate-200 px-2 py-1 font-semibold">{fmtText(st.name)}</td>
                    <td className="border-r border-slate-200 px-2 py-1">{fmtText(st.father_name)}</td>
                    <td className="border-r border-slate-200 px-1.5 py-1 text-center">{st.gender}</td>
                    <td className="border-r border-slate-200 px-1.5 py-1">{st.class_name}</td>
                    <td className="border-r border-slate-200 px-1.5 py-1 text-center">{st.section}</td>
                    <td className="px-1.5 py-1 text-center">
                      <input
                        type="checkbox"
                        checked={!!selectedAdms[st.admission_no]}
                        onChange={(e) => setSelectedAdms((prev) => ({ ...prev, [st.admission_no]: e.target.checked }))}
                      />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>

        {/* Right Photo Box */}
        <div className="w-32 shrink-0 flex flex-col items-center gap-2 text-xs font-bold">
          <div className="w-28 h-32 bg-white border border-slate-500 flex items-center justify-center overflow-hidden">
            {activeAdm ? (
              <img src={`/api/photo/${activeAdm}`} alt="" className="w-full h-full object-cover" onError={(e) => { (e.target as HTMLImageElement).style.display = 'none'; }} />
            ) : (
              <span className="text-[10px] text-slate-400">Student Photo</span>
            )}
          </div>
          <div className="text-center">
            <div>Selected</div>
            <div className="px-3 py-0.5 bg-white border border-slate-400 rounded font-mono text-red-700">
              {Object.values(selectedAdms).filter(Boolean).length || filteredStudents.length}
            </div>
          </div>
        </div>
      </div>

      {/* Case Toggle + Term Selector */}
      <div className="flex flex-wrap items-center gap-2 text-xs font-bold">
        <button type="button" onClick={() => setUpperCase(true)} className={`px-2.5 py-1 border rounded ${upperCase ? 'bg-blue-600 text-white border-blue-700' : 'bg-white border-slate-400'}`}>
          aA UPPER CASE
        </button>
        <button type="button" onClick={() => setUpperCase(false)} className={`px-2.5 py-1 border rounded ${!upperCase ? 'bg-blue-600 text-white border-blue-700' : 'bg-white border-slate-400'}`}>
          Aa Lower Case
        </button>
        <span className="ml-2">Select Test/Term:</span>
        <select value={termName} onChange={(e) => setTermName(e.target.value)} className="px-2.5 py-1 bg-white border border-slate-400 rounded w-48">
          <option value="First Term">First Term</option>
          <option value="Mid Term">Mid Term</option>
          <option value="Final Term">Final Term</option>
          <option value="Monthly Test 1">Monthly Test 1</option>
          <option value="Monthly Test 2">Monthly Test 2</option>
          <option value="Monthly Test 3">Monthly Test 3</option>
        </select>
      </div>

      {/* Bottom: Schedule Table + Action Buttons */}
      <div className="flex flex-col lg:flex-row gap-3">
        <div className="flex-1 space-y-2">
          <div className="bg-white border border-slate-400 rounded overflow-auto max-h-60">
            <table className="w-full text-xs border-collapse">
              <thead className="bg-slate-100 sticky top-0 border-b border-slate-300 font-bold">
                <tr>
                  <th className="border-r border-slate-300 px-2 py-1 w-10 text-center">Sr#</th>
                  <th className="border-r border-slate-300 px-2 py-1 text-left">Subjects</th>
                  <th className="border-r border-slate-300 px-2 py-1 text-center w-36">Day/Date/Year</th>
                  <th className="border-r border-slate-300 px-2 py-1 text-center w-28">Start Time</th>
                  <th className="px-2 py-1 text-center w-28">End Time</th>
                </tr>
              </thead>
              <tbody>
                {schedule.map((r, idx) => (
                  <tr key={idx} className="border-b border-slate-200">
                    <td className="border-r border-slate-200 px-2 py-1 text-center font-mono">{idx + 1}</td>
                    <td className="border-r border-slate-200 p-0.5">
                      <input
                        value={r.subject_name}
                        onChange={(e) => setSchedule((prev) => prev.map((x, i) => (i === idx ? { ...x, subject_name: e.target.value } : x)))}
                        className="w-full px-1.5 py-1 border border-slate-200 rounded font-semibold"
                      />
                    </td>
                    <td className="border-r border-slate-200 p-0.5">
                      <input
                        type="date"
                        value={r.exam_date}
                        onChange={(e) => setSchedule((prev) => prev.map((x, i) => (i === idx ? { ...x, exam_date: e.target.value } : x)))}
                        className="w-full px-1.5 py-1 border border-slate-200 rounded font-mono"
                      />
                    </td>
                    <td className="border-r border-slate-200 p-0.5">
                      <input
                        value={r.start_time}
                        onChange={(e) => setSchedule((prev) => prev.map((x, i) => (i === idx ? { ...x, start_time: e.target.value } : x)))}
                        className="w-full px-1.5 py-1 border border-slate-200 rounded text-center font-mono"
                      />
                    </td>
                    <td className="p-0.5">
                      <input
                        value={r.end_time}
                        onChange={(e) => setSchedule((prev) => prev.map((x, i) => (i === idx ? { ...x, end_time: e.target.value } : x)))}
                        className="w-full px-1.5 py-1 border border-slate-200 rounded text-center font-mono"
                      />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          <div className="flex items-start gap-2 text-xs">
            <div className="w-32 shrink-0 space-y-1 font-bold">
              <div>Note:</div>
              <label className="flex items-start gap-1 cursor-pointer font-normal">
                <input type="checkbox" checked={applyAllClasses} onChange={(e) => setApplyAllClasses(e.target.checked)} />
                All classes have the same note.
              </label>
            </div>
            <textarea
              rows={2}
              value={note}
              onChange={(e) => setNote(e.target.value)}
              placeholder="Instructions for students (e.g. Bring geometry box, arrive 15 min early)..."
              className="flex-1 px-2.5 py-1.5 bg-white border border-slate-400 rounded"
            />
          </div>
        </div>

        {/* Right Action Buttons */}
        <div className="grid grid-cols-2 gap-1.5 text-xs font-bold shrink-0 lg:w-72 h-fit">
          <button type="button" onClick={handleSave} className="px-2.5 py-2 bg-white hover:bg-emerald-50 border border-slate-400 rounded flex items-center justify-center gap-1.5">
            <Save className="w-3.5 h-3.5 text-emerald-700" /> Save
          </button>
          <button type="button" onClick={sendWhatsAppDatesheet} className="px-2.5 py-2 bg-white hover:bg-green-50 border border-slate-400 rounded flex items-center justify-center gap-1.5">
            <MessageCircle className="w-3.5 h-3.5 text-green-600" /> WhatsApp Text
          </button>
          <button type="button" onClick={() => setPrintMode('slips')} className="px-2.5 py-2 bg-blue-600 hover:bg-blue-700 text-white border border-blue-700 rounded flex items-center justify-center gap-1.5">
            <Printer className="w-3.5 h-3.5" /> Print Slips
          </button>
          <button type="button" onClick={() => setPrintMode('slips')} className="px-2.5 py-2 bg-white hover:bg-green-50 border border-slate-400 rounded flex items-center justify-center gap-1.5">
            <MessageCircle className="w-3.5 h-3.5 text-green-600" /> Datesheet Pic
          </button>
          <button type="button" onClick={() => setPrintMode('class_list')} className="px-2.5 py-2 bg-white hover:bg-blue-50 border border-slate-400 rounded flex items-center justify-center gap-1.5">
            <Printer className="w-3.5 h-3.5 text-blue-600" /> Class Wise List
          </button>
          <button type="button" onClick={sendWhatsAppDatesheet} className="px-2.5 py-2 bg-white hover:bg-amber-50 border border-slate-400 rounded flex items-center justify-center gap-1.5">
            <MessageSquare className="w-3.5 h-3.5 text-red-600" /> Send SIM SMS
          </button>
          <button type="button" onClick={exportPortal} className="px-2.5 py-2 bg-white hover:bg-sky-50 border border-slate-400 rounded flex items-center justify-center gap-1.5">
            <Upload className="w-3.5 h-3.5 text-sky-600" /> Export Web Portal
          </button>
          <button type="button" onClick={exportCsv} className="px-2.5 py-2 bg-white hover:bg-emerald-50 border border-slate-400 rounded flex items-center justify-center gap-1.5">
            <FileSpreadsheet className="w-3.5 h-3.5 text-emerald-700" /> Export to CSV
          </button>
          <button
            type="button"
            onClick={async () => {
              const all = await window.api.listAllExamDatesheets({ session, term_name: termName });
              setMasterRows(all);
              setPrintMode('master');
            }}
            className="px-2.5 py-2 bg-white hover:bg-amber-50 border border-slate-400 rounded flex items-center justify-center gap-1.5"
          >
            <Printer className="w-3.5 h-3.5 text-amber-700" /> Master Datesheet
          </button>
          <button type="button" onClick={onBack} className="px-2.5 py-2 bg-white hover:bg-slate-100 border border-slate-400 rounded flex items-center justify-center gap-1.5">
            <ArrowLeft className="w-3.5 h-3.5 text-amber-600" /> Back
          </button>
        </div>
      </div>
    </div>
  );
};

import React, { useEffect, useState } from 'react';
import { ArrowLeft, Check, Printer, Save, Search } from 'lucide-react';
import { Student } from '../types';
import { PageSetupBar } from '../components/PageSetupBar';
import { OfficialSignature, useSchoolBranding } from '../components/OfficialSignature';
import { buildStudentDocTitle } from '../utils/printTitle';

interface Props {
  initialProforma?: boolean;
  onBack: () => void;
}

const DEFAULT_SUBJECTS = ['English', 'Urdu', 'Islamiyat', 'Pakistan Studies', 'Mathematics', 'Physics / General Science'];

export const SscHsscRegistration: React.FC<Props> = ({ initialProforma = false, onBack }) => {
  const branding = useSchoolBranding();

  // Current Student Search (Left side of SEARCH RECORD)
  const [curField, setCurField] = useState('Admission No.');
  const [curVal, setCurVal] = useState('');
  const [curSession, setCurSession] = useState('2026-2027');
  useEffect(() => {
    if (branding?.session) {
      setCurSession(branding.session);
      setReg((prev) => ({ ...prev, session: branding.session }));
    }
  }, [branding?.session]);

  // Previous Student Search (Right side of SEARCH RECORD)
  const [prevField, setPrevField] = useState('Admission No.');
  const [prevVal, setPrevVal] = useState('');
  const [prevSession, setPrevSession] = useState('2025-2026');

  const [student, setStudent] = useState<Student | null>(null);
  const [matches, setMatches] = useState<Student[]>([]);
  const [msg, setMsg] = useState('');
  const [err, setErr] = useState('');
  const [previewOpen, setPreviewOpen] = useState(false);

  const [reg, setReg] = useState({
    exam_type: 'SSC',
    session: '2026-2027',
    board_name: 'BISE Lahore',
    reg_no: '',
    board_roll_no: '',
    group_name: 'Science',
    medium: 'English',
    subjects: [...DEFAULT_SUBJECTS],
    prev_board: '',
    prev_roll_no: '',
    prev_year: '',
    prev_marks: '',
    remarks: '',
  });

  const loadStudentReg = async (s: Student, sess: string) => {
    setStudent(s);
    setMsg('');
    setErr('');
    const saved = await window.api.getSscRegistration(s.admission_no);
    if (saved) {
      let subs = [...DEFAULT_SUBJECTS];
      try {
        const parsed = JSON.parse(saved.subjects_json || '[]');
        if (Array.isArray(parsed) && parsed.length > 0) subs = parsed;
      } catch {}
      setReg({
        exam_type: saved.exam_type || 'SSC',
        session: saved.session || sess,
        board_name: saved.board_name || 'BISE Lahore',
        reg_no: saved.reg_no || '',
        board_roll_no: saved.board_roll_no || '',
        group_name: saved.group_name || (s as any).study_group || 'Science',
        medium: saved.medium || s.medium || 'English',
        subjects: subs,
        prev_board: saved.prev_board || '',
        prev_roll_no: saved.prev_roll_no || '',
        prev_year: saved.prev_year || '',
        prev_marks: saved.prev_marks || '',
        remarks: saved.remarks || '',
      });
    } else {
      setReg({
        exam_type: /11|12|hssc|inter/i.test(s.class_name || '') ? 'HSSC' : 'SSC',
        session: sess,
        board_name: 'BISE Lahore',
        reg_no: (s as any).reg_no || '',
        board_roll_no: '',
        group_name: (s as any).study_group || 'Science',
        medium: s.medium || 'English',
        subjects: [...DEFAULT_SUBJECTS],
        prev_board: '',
        prev_roll_no: '',
        prev_year: '',
        prev_marks: '',
        remarks: '',
      });
    }
    if (initialProforma) setPreviewOpen(true);
  };

  const runSearch = async (isPrevious: boolean) => {
    setErr('');
    setMsg('');
    const field = isPrevious ? prevField : curField;
    const val = (isPrevious ? prevVal : curVal).trim();
    const sess = isPrevious ? prevSession : curSession;
    if (!val) {
      setErr('Please enter a search value.');
      return;
    }
    const list = await window.api.findStudentByField({ field, value: val });
    const filtered = isPrevious
      ? list.filter((s) => (s.status || '').toLowerCase() !== 'active' || (s.session || '') === sess || list.length > 0)
      : list.filter((s) => (s.status || 'Active').toLowerCase() === 'active');

    const pool = filtered.length > 0 ? filtered : list;
    setMatches(pool);
    if (pool.length > 0) {
      await loadStudentReg(pool[0], sess);
    } else {
      setStudent(null);
      setErr(`No ${isPrevious ? 'previous' : 'current'} student matched "${val}".`);
    }
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!student) return;
    await window.api.saveSscRegistration({
      admission_no: student.admission_no,
      ...reg,
    });
    setMsg(`Saved ${reg.exam_type} Board Registration for ${student.name} (Adm #${student.admission_no}).`);
  };

  if (previewOpen && student) {
    return (
      <div className="space-y-4">
        <PageSetupBar
          title="SSC / HSSC Registration Proforma"
          documentTitle={buildStudentDocTitle(student, `${reg.exam_type} Registration Proforma`)}
          pdfMeta={{
            doc_type: 'SSC_REGISTRATION_PROFORMA',
            admission_no: student.admission_no,
            session: reg.session,
            payload: reg,
          }}
          onClose={() => setPreviewOpen(false)}
        />
        <div className="bg-white max-w-[820px] mx-auto p-6 border-2 border-black text-black text-xs space-y-4">
          <div className="flex items-start justify-between border-b-2 border-black pb-3">
            <img src="/api/asset/mono.jpg" alt="" className="w-16 h-16 object-contain" onError={(e) => { (e.target as HTMLImageElement).style.display = 'none'; }} />
            <div className="text-center flex-1">
              <div className="text-lg font-bold">{branding?.school_name || 'Native School for Girls High School'}</div>
              <div className="text-xs">{branding?.address || '34-I, A-2 Township, Lahore.'}</div>
              <div className="text-sm font-bold underline mt-1">
                {reg.exam_type} BOARD REGISTRATION PROFORMA ({reg.board_name}) — {reg.session}
              </div>
            </div>
            <img src={`/api/photo/${student.admission_no}`} alt="" className="w-16 h-20 object-cover border border-black" onError={(e) => { (e.target as HTMLImageElement).style.display = 'none'; }} />
          </div>

          <div className="grid grid-cols-2 gap-x-6 gap-y-2">
            <div><strong>Admission No.:</strong> {student.admission_no}</div>
            <div><strong>Board Reg. No.:</strong> {reg.reg_no || '________________'}</div>
            <div><strong>Student's Name:</strong> {student.name}</div>
            <div><strong>Father's Name:</strong> {student.father_name}</div>
            <div><strong>Date of Birth:</strong> {student.dob || '________________'}</div>
            <div><strong>B-Form / CNIC:</strong> {student.b_form_nic || (student as any).father_nic || '________________'}</div>
            <div><strong>Class &amp; Section:</strong> {student.class_name} {student.section}</div>
            <div><strong>Group / Medium:</strong> {reg.group_name} / {reg.medium}</div>
            <div><strong>Board Roll No.:</strong> {reg.board_roll_no || '________________'}</div>
            <div><strong>Contact Mobile:</strong> {student.mobile || student.home_tel || '________________'}</div>
            <div className="col-span-2"><strong>Home Address:</strong> {student.address || '________________'}</div>
          </div>

          <div>
            <div className="font-bold underline mb-1">Registered Subjects:</div>
            <div className="grid grid-cols-3 gap-2">
              {reg.subjects.map((sub, i) => (
                <div key={i} className="border border-black px-2 py-1">{i + 1}. {sub || '—'}</div>
              ))}
            </div>
          </div>

          {(reg.prev_board || reg.prev_roll_no || reg.prev_marks) && (
            <div className="border border-black p-2 grid grid-cols-4 gap-2">
              <div><strong>Prev Board:</strong> {reg.prev_board}</div>
              <div><strong>Prev Roll No.:</strong> {reg.prev_roll_no}</div>
              <div><strong>Year:</strong> {reg.prev_year}</div>
              <div><strong>Marks:</strong> {reg.prev_marks}</div>
            </div>
          )}

          {reg.remarks && <div><strong>Remarks:</strong> {reg.remarks}</div>}

          <div className="pt-8 flex justify-between items-end">
            <div className="text-[10px]">Printed: {new Date().toLocaleString()}</div>
            <OfficialSignature role="principal" showStamp compact />
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-4">
      {/* Legacy-faithful SEARCH RECORD Panel (matches Registration Form screenshot) */}
      <div className="bg-[#edf2ba] border-2 border-[#9ea846] rounded-xl shadow-sm p-4 max-w-4xl mx-auto">
        <div className="border border-slate-500 bg-[#edf2ba] py-1.5 text-center font-extrabold text-sm tracking-wide text-slate-900 mb-4">
          SEARCH RECORD
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
          {/* Search Current Student */}
          <div className="space-y-3">
            <div className="text-center font-extrabold text-xs text-slate-900">Search Current Student</div>
            <div className="grid grid-cols-3 gap-2 text-xs">
              <div>
                <label className="block font-bold mb-1">Select Field</label>
                <select value={curField} onChange={(e) => setCurField(e.target.value)} className="w-full px-2 py-1 border border-slate-400 bg-white rounded">
                  <option value="Admission No.">Admission No.</option>
                  <option value="Student's Name">Student's Name</option>
                  <option value="Father's Name">Father's Name</option>
                  <option value="Class">Class</option>
                </select>
              </div>
              <div>
                <label className="block font-bold mb-1">{curField}</label>
                <input
                  value={curVal}
                  onChange={(e) => setCurVal(e.target.value)}
                  onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); runSearch(false); } }}
                  className="w-full px-2 py-1 border border-slate-400 bg-white rounded"
                />
              </div>
              <div>
                <label className="block font-bold mb-1">Select Session</label>
                <select value={curSession} onChange={(e) => setCurSession(e.target.value)} className="w-full px-2 py-1 border border-slate-400 bg-white rounded">
                  <option value="2026-2027">2026-2027</option>
                  <option value="2025-2026">2025-2026</option>
                  <option value="2024-2025">2024-2025</option>
                </select>
              </div>
            </div>
            <div className="text-center">
              <button
                type="button"
                onClick={() => runSearch(false)}
                className="px-6 py-1 bg-white hover:bg-blue-50 border border-slate-500 rounded text-xs font-bold inline-flex items-center gap-1 shadow-sm"
              >
                <Search className="w-3.5 h-3.5" /> Search
              </button>
            </div>
          </div>

          {/* Search Previous Student */}
          <div className="space-y-3 md:border-l md:border-[#b5be70] md:pl-6">
            <div className="text-center font-extrabold text-xs text-slate-900">Search Previous Student</div>
            <div className="grid grid-cols-3 gap-2 text-xs">
              <div>
                <label className="block font-bold mb-1">Select Field</label>
                <select value={prevField} onChange={(e) => setPrevField(e.target.value)} className="w-full px-2 py-1 border border-slate-400 bg-white rounded">
                  <option value="Admission No.">Admission No.</option>
                  <option value="Student's Name">Student's Name</option>
                  <option value="Father's Name">Father's Name</option>
                  <option value="Class">Class</option>
                </select>
              </div>
              <div>
                <label className="block font-bold mb-1">{prevField}</label>
                <input
                  value={prevVal}
                  onChange={(e) => setPrevVal(e.target.value)}
                  onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); runSearch(true); } }}
                  className="w-full px-2 py-1 border border-slate-400 bg-white rounded"
                />
              </div>
              <div>
                <label className="block font-bold mb-1">Select Session</label>
                <select value={prevSession} onChange={(e) => setPrevSession(e.target.value)} className="w-full px-2 py-1 border border-slate-400 bg-white rounded">
                  <option value="2025-2026">2025-2026</option>
                  <option value="2024-2025">2024-2025</option>
                  <option value="2026-2027">2026-2027</option>
                </select>
              </div>
            </div>
            <div className="text-center">
              <button
                type="button"
                onClick={() => runSearch(true)}
                className="px-6 py-1 bg-white hover:bg-blue-50 border border-slate-500 rounded text-xs font-bold inline-flex items-center gap-1 shadow-sm"
              >
                <Search className="w-3.5 h-3.5" /> Search
              </button>
            </div>
          </div>
        </div>

        <div className="mt-4 text-center">
          <button
            type="button"
            onClick={onBack}
            className="px-6 py-1 bg-white hover:bg-slate-100 border border-slate-500 rounded text-xs font-bold inline-flex items-center gap-1"
          >
            <ArrowLeft className="w-3.5 h-3.5" /> Close
          </button>
        </div>
      </div>

      {err && (
        <div className="max-w-4xl mx-auto p-3 rounded-xl bg-red-50 border border-red-200 text-red-700 text-xs font-semibold">
          {err}
        </div>
      )}
      {msg && (
        <div className="max-w-4xl mx-auto p-3 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-800 text-xs font-semibold flex items-center gap-2">
          <Check className="w-4 h-4" /> {msg}
        </div>
      )}

      {matches.length > 1 && (
        <div className="max-w-4xl mx-auto bg-white rounded-xl border p-3 flex flex-wrap gap-1.5 text-xs">
          <span className="font-bold text-slate-600 mr-1">Matches ({matches.length}):</span>
          {matches.slice(0, 15).map((m) => (
            <button
              key={m.id}
              type="button"
              onClick={() => loadStudentReg(m, curSession)}
              className={`px-2.5 py-1 rounded border font-semibold ${student?.id === m.id ? 'bg-blue-600 text-white border-blue-600' : 'bg-slate-50 hover:bg-blue-50'}`}
            >
              #{m.admission_no} {m.name} ({m.class_name})
            </button>
          ))}
        </div>
      )}

      {student && (
        <form onSubmit={handleSave} className="max-w-4xl mx-auto bg-white rounded-2xl border border-slate-200 shadow-sm p-5 space-y-4 text-xs">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b pb-3">
            <div>
              <h2 className="text-base font-bold text-slate-900">
                {reg.exam_type} Registration — {student.name} (Adm #{student.admission_no})
              </h2>
              <p className="text-slate-500">Father: {student.father_name} &bull; Class: {student.class_name} {student.section}</p>
            </div>
            <div className="flex gap-2">
              <button type="submit" className="px-4 py-2 bg-emerald-600 hover:bg-emerald-700 text-white rounded-xl font-bold flex items-center gap-1.5">
                <Save className="w-4 h-4" /> Save Registration
              </button>
              <button type="button" onClick={() => setPreviewOpen(true)} className="px-4 py-2 bg-blue-600 hover:bg-blue-700 text-white rounded-xl font-bold flex items-center gap-1.5">
                <Printer className="w-4 h-4" /> Print Proforma
              </button>
            </div>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
            <div>
              <label className="block font-bold mb-1">Exam Type</label>
              <select value={reg.exam_type} onChange={(e) => setReg({ ...reg, exam_type: e.target.value })} className="w-full px-2.5 py-1.5 border rounded-lg bg-white font-semibold">
                <option value="SSC">SSC (9th / 10th)</option>
                <option value="HSSC">HSSC (11th / 12th)</option>
              </select>
            </div>
            <div>
              <label className="block font-bold mb-1">Board Name</label>
              <input value={reg.board_name} onChange={(e) => setReg({ ...reg, board_name: e.target.value })} className="w-full px-2.5 py-1.5 border rounded-lg" />
            </div>
            <div>
              <label className="block font-bold mb-1">Board Registration No.</label>
              <input value={reg.reg_no} onChange={(e) => setReg({ ...reg, reg_no: e.target.value })} className="w-full px-2.5 py-1.5 border rounded-lg font-mono" />
            </div>
            <div>
              <label className="block font-bold mb-1">Board Roll No.</label>
              <input value={reg.board_roll_no} onChange={(e) => setReg({ ...reg, board_roll_no: e.target.value })} className="w-full px-2.5 py-1.5 border rounded-lg font-mono" />
            </div>
            <div>
              <label className="block font-bold mb-1">Group</label>
              <select value={reg.group_name} onChange={(e) => setReg({ ...reg, group_name: e.target.value })} className="w-full px-2.5 py-1.5 border rounded-lg bg-white">
                <option value="Science">Science</option>
                <option value="Arts">Arts / Humanities</option>
                <option value="Computer Science">Computer Science</option>
                <option value="ICS">ICS</option>
                <option value="Pre-Medical">Pre-Medical</option>
                <option value="Pre-Engineering">Pre-Engineering</option>
              </select>
            </div>
            <div>
              <label className="block font-bold mb-1">Medium</label>
              <select value={reg.medium} onChange={(e) => setReg({ ...reg, medium: e.target.value })} className="w-full px-2.5 py-1.5 border rounded-lg bg-white">
                <option value="English">English</option>
                <option value="Urdu">Urdu</option>
              </select>
            </div>
            <div>
              <label className="block font-bold mb-1">Previous Board / Roll No.</label>
              <div className="flex gap-1">
                <input value={reg.prev_board} onChange={(e) => setReg({ ...reg, prev_board: e.target.value })} placeholder="Board" className="w-1/2 px-2 py-1.5 border rounded-lg" />
                <input value={reg.prev_roll_no} onChange={(e) => setReg({ ...reg, prev_roll_no: e.target.value })} placeholder="Roll #" className="w-1/2 px-2 py-1.5 border rounded-lg" />
              </div>
            </div>
            <div>
              <label className="block font-bold mb-1">Prev Year / Marks</label>
              <div className="flex gap-1">
                <input value={reg.prev_year} onChange={(e) => setReg({ ...reg, prev_year: e.target.value })} placeholder="Year" className="w-1/2 px-2 py-1.5 border rounded-lg" />
                <input value={reg.prev_marks} onChange={(e) => setReg({ ...reg, prev_marks: e.target.value })} placeholder="Marks" className="w-1/2 px-2 py-1.5 border rounded-lg" />
              </div>
            </div>
          </div>

          <div>
            <label className="block font-bold mb-1">Subjects (6 Subjects)</label>
            <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
              {reg.subjects.map((sub, i) => (
                <input
                  key={i}
                  value={sub}
                  onChange={(e) => {
                    const next = [...reg.subjects];
                    next[i] = e.target.value;
                    setReg({ ...reg, subjects: next });
                  }}
                  placeholder={`Subject ${i + 1}`}
                  className="px-2.5 py-1.5 border rounded-lg"
                />
              ))}
            </div>
          </div>
        </form>
      )}
    </div>
  );
};

import React, { useEffect, useRef, useState } from 'react';
import { ArrowLeft, Download, Printer, Search } from 'lucide-react';
import { Student } from '../types';
import { OfficialSignature, useSchoolBranding } from '../components/OfficialSignature';
import { buildStudentDocTitle, printWithTitle, useDocumentPrintTitle, waitForPrintReady } from '../utils/printTitle';
import { showToast } from '../utils/toast';

interface PrintableAdmissionFormProps {
  mode: 'empty' | 'filled';
  initialStudent?: any;
  autoSavePdf?: boolean;
  onBack: () => void;
}

export const PrintableAdmissionForm: React.FC<PrintableAdmissionFormProps> = ({ mode, initialStudent = null, autoSavePdf = false, onBack }) => {
  const branding = useSchoolBranding();
  const [search, setSearch] = useState('');
  const [student, setStudent] = useState<any>(initialStudent);
  const [matches, setMatches] = useState<Student[]>([]);
  const [savingPdf, setSavingPdf] = useState(false);
  const autoSavedRef = useRef(false);

  useEffect(() => {
    if (mode === 'filled') {
      window.api.listStudents({ search }).then((list) => {
        setMatches(list.slice(0, 15));
        if (!student && list.length > 0) setStudent(list[0]);
      });
    } else {
      setStudent(null);
    }
  }, [mode, search]);

  const s = mode === 'filled' ? (student || {}) : {};
  const docTitle = mode === 'empty'
    ? 'Empty Admission Form'
    : buildStudentDocTitle(student, 'Admission Form');
  useDocumentPrintTitle(docTitle);

  const handleSavePdf = async () => {
    setSavingPdf(true);
    try {
      await waitForPrintReady();
      const res = await window.api.savePdf({ title: docTitle, paperSize: 'A4 portrait', noMargin: true });
      if (res?.browserPrint) {
        showToast('Select "Save as PDF" as the destination in the print dialog.', 'info');
      } else if (res && !res.canceled && res.filePath) {
        showToast(`PDF saved to ${res.filePath}`, 'success');
      }
    } catch (err: any) {
      showToast(err?.message || 'Failed to save PDF.', 'error');
    } finally {
      setSavingPdf(false);
    }
  };

  useEffect(() => {
    if (autoSavePdf && !autoSavedRef.current && (mode === 'empty' || student)) {
      autoSavedRef.current = true;
      const t = setTimeout(() => {
        handleSavePdf();
      }, 250);
      return () => clearTimeout(t);
    }
  }, [autoSavePdf, mode, student]);

  let prevInsts: any[] = [];
  let siblings: any[] = [];
  try { prevInsts = JSON.parse(s.prev_institutions_json || '[]'); } catch {}
  try { siblings = JSON.parse(s.siblings_json || '[]'); } catch {}

  const val = (v: any) => (mode === 'filled' && v ? String(v) : '');

  const FormColGroup = () => (
    <colgroup>
      <col style={{ width: '15%' }} />
      <col style={{ width: '19%' }} />
      <col style={{ width: '14%' }} />
      <col style={{ width: '19%' }} />
      <col style={{ width: '14%' }} />
      <col style={{ width: '19%' }} />
    </colgroup>
  );

  return (
    <div className="space-y-4 print:space-y-0">
      <style>{`
        @media print {
          @page { size: A4 portrait; margin: 5mm; }
          .admission-form-sheet {
            width: 100% !important;
            max-width: 100% !important;
            margin: 0 !important;
            box-sizing: border-box !important;
          }
          .admission-form-frame {
            padding: 8px 10px !important;
            font-size: 9.2px !important;
            line-height: 1.2 !important;
          }
          .admission-form-frame table {
            margin-bottom: 5px !important;
          }
          .admission-form-frame td,
          .admission-form-frame th {
            padding: 2.5px 5px !important;
            height: auto !important;
          }
          .admission-form-header {
            margin-bottom: 6px !important;
          }
          .admission-form-logo {
            width: 66px !important;
            height: 66px !important;
          }
          .admission-form-photo {
            width: 68px !important;
            height: 82px !important;
          }
          .admission-form-sigs {
            margin-top: 8px !important;
            padding-top: 4px !important;
          }
          .admission-form-sig-gap {
            height: 24px !important;
          }
          .admission-tear-slip {
            padding-top: 5px !important;
          }
          .admission-tear-box {
            padding: 6px 8px !important;
            font-size: 9.2px !important;
          }
          .admission-tear-logo {
            width: 42px !important;
            height: 42px !important;
          }
        }
      `}</style>
      {/* Top Toolbar (Hidden on Print) */}
      <div className="bg-white rounded-2xl border border-slate-200 shadow-sm p-4 flex flex-wrap items-center justify-between gap-3 no-print">
        <div className="flex items-center gap-3">
          <button onClick={onBack} className="px-3.5 py-2 border border-slate-300 rounded-xl text-xs font-semibold flex items-center gap-1.5 hover:bg-slate-50">
            <ArrowLeft className="w-4 h-4" /> Back
          </button>
          <h1 className="font-bold text-slate-900 text-sm">
            {mode === 'empty' ? 'Print Empty Admission Form' : 'Print Filled Admission Form'}
          </h1>
        </div>

        {mode === 'filled' && (
          <div className="flex items-center gap-2 flex-1 max-w-md">
            <Search className="w-4 h-4 text-slate-400" />
            <input
              type="text"
              placeholder="Search Admission # or Student Name..."
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              className="flex-1 px-3 py-1.5 text-xs border border-slate-300 rounded-xl"
            />
            <select
              value={student?.id || ''}
              onChange={(e) => setStudent(matches.find((m) => String(m.id) === e.target.value) || null)}
              className="px-2.5 py-1.5 text-xs border border-slate-300 rounded-xl bg-white max-w-[180px]"
            >
              {matches.map((m) => (
                <option key={m.id} value={m.id}>#{m.admission_no} - {m.name}</option>
              ))}
            </select>
          </div>
        )}

        <div className="flex items-center gap-2">
          <button
            type="button"
            disabled={savingPdf || (mode === 'filled' && !student)}
            onClick={handleSavePdf}
            className="px-4 py-2 bg-emerald-600 hover:bg-emerald-700 disabled:opacity-60 text-white rounded-xl text-xs font-bold flex items-center gap-2"
          >
            <Download className="w-4 h-4" /> {savingPdf ? 'Saving...' : 'Save PDF'}
          </button>
          <button
            disabled={mode === 'filled' && !student}
            onClick={() => printWithTitle(docTitle)}
            className="px-5 py-2 bg-blue-600 hover:bg-blue-700 disabled:opacity-60 text-white rounded-xl text-xs font-bold flex items-center gap-2"
          >
            <Printer className="w-4 h-4" /> Print Form
          </button>
        </div>
      </div>

      {/* Exact 1:1 Official Admission Form Layout — aligned on a single A4 page */}
      <div className="admission-form-sheet mx-auto w-full max-w-[794px] print:max-w-full bg-white text-black">
        <div className="admission-form-frame p-4 border-4 border-double border-black text-[10.5px] leading-tight shadow-sm print:shadow-none">
          {/* Header (symmetric left/right boxes keep title perfectly centered) */}
          <div className="admission-form-header flex items-center justify-between gap-3 mb-2.5">
            <div className="admission-form-logo w-24 h-24 flex items-center justify-center shrink-0">
              <img src="/api/asset/mono.jpg" alt="Logo" className="max-w-full max-h-full object-contain" onError={(e) => { (e.target as HTMLImageElement).style.display = 'none'; }} />
            </div>
            <div className="text-center flex-1 px-2">
              <div className="text-lg font-extrabold tracking-tight">{branding?.school_name || 'Native School for Girls High School'}</div>
              <div className="text-xs font-bold">{branding?.address || '34-I, A-2 Township, Lahore.'}</div>
              <div className="text-[11px]">Ph: {branding?.phone || '04236303206'}</div>
              <div className="inline-block text-xs font-extrabold underline mt-1.5 tracking-wide">
                ADMISSION FORM FOR, {branding?.session || '2026-2027'}
              </div>
            </div>
            <div className="admission-form-photo w-24 h-28 border border-black flex items-center justify-center text-[10px] font-semibold shrink-0 overflow-hidden bg-white">
              {mode === 'filled' && s.admission_no ? (
                <img src={`/api/photo/${s.admission_no}`} alt="Photo" className="w-full h-full object-cover" onError={(e) => { (e.target as HTMLImageElement).style.display = 'none'; }} />
              ) : (
                <span className="text-slate-600">Photo</span>
              )}
            </div>
          </div>

          {/* FOR OFFICE USE ONLY */}
          <div className="flex justify-between items-end mb-0.5">
            <span className="bg-black text-white font-bold px-2 py-0.5 text-[9.5px] uppercase tracking-wide">FOR OFFICE USE ONLY</span>
            <span className="font-bold text-[10.5px]">
              Date of Admission: <span className="inline-block border-b border-black min-w-[110px] text-center px-1">{val(s.adm_date)}</span>
            </span>
          </div>
          <table className="w-full table-fixed border-collapse border border-black mb-2">
            <FormColGroup />
            <tbody>
              <tr>
                <td className="border border-black px-1.5 py-1 font-bold bg-slate-50 print:bg-transparent">Admission No.</td>
                <td className="border border-black px-1.5 py-1 font-mono break-words">{val(s.admission_no)}</td>
                <td className="border border-black px-1.5 py-1 font-bold bg-slate-50 print:bg-transparent">Admitted Class</td>
                <td className="border border-black px-1.5 py-1 break-words">{val(s.adm_class)}</td>
                <td className="border border-black px-1.5 py-1 font-bold bg-slate-50 print:bg-transparent">Current Class</td>
                <td className="border border-black px-1.5 py-1 break-words">{val(s.class_name)}</td>
              </tr>
              <tr>
                <td className="border border-black px-1.5 py-1 font-bold bg-slate-50 print:bg-transparent">Level</td>
                <td className="border border-black px-1.5 py-1 break-words">{val(s.level)}</td>
                <td className="border border-black px-1.5 py-1 font-bold bg-slate-50 print:bg-transparent">Family No.</td>
                <td className="border border-black px-1.5 py-1 font-mono break-words">{val(s.family_no)}</td>
                <td className="border border-black px-1.5 py-1 font-bold bg-slate-50 print:bg-transparent">Medium</td>
                <td className="border border-black px-1.5 py-1 break-words">{val(s.medium)}</td>
              </tr>
              <tr>
                <td className="border border-black px-1.5 py-1 font-bold bg-slate-50 print:bg-transparent">Group</td>
                <td className="border border-black px-1.5 py-1 break-words">{val(s.group_name)}</td>
                <td className="border border-black px-1.5 py-1 font-bold bg-slate-50 print:bg-transparent">Form No.</td>
                <td className="border border-black px-1.5 py-1 font-mono break-words">{val(s.form_no)}</td>
                <td className="border border-black px-1.5 py-1 font-bold bg-slate-50 print:bg-transparent">Student Status</td>
                <td className="border border-black px-1.5 py-1 break-words">{val(s.status)}</td>
              </tr>
            </tbody>
          </table>

          {/* STUDENT'S BIO DATA */}
          <div className="bg-black text-white font-bold px-2 py-0.5 text-[9.5px] uppercase tracking-wide inline-block mb-0.5">STUDENT'S BIO DATA</div>
          <table className="w-full table-fixed border-collapse border border-black mb-2">
            <FormColGroup />
            <tbody>
              <tr>
                <td className="border border-black px-1.5 py-1 font-bold bg-slate-50 print:bg-transparent">Student's Name</td>
                <td className="border border-black px-1.5 py-1 font-semibold uppercase break-words">{val(s.name)}</td>
                <td className="border border-black px-1.5 py-1 font-bold bg-slate-50 print:bg-transparent">Date of Birth</td>
                <td className="border border-black px-1.5 py-1 font-mono break-words">{val(s.dob)}</td>
                <td className="border border-black px-1.5 py-1 font-bold bg-slate-50 print:bg-transparent">Place of Birth</td>
                <td className="border border-black px-1.5 py-1 break-words">{val(s.place_of_birth)}</td>
              </tr>
              <tr>
                <td className="border border-black px-1.5 py-1 font-bold bg-slate-50 print:bg-transparent">B-Form No.</td>
                <td className="border border-black px-1.5 py-1 font-mono break-words">{val(s.b_form_nic)}</td>
                <td className="border border-black px-1.5 py-1 font-bold bg-slate-50 print:bg-transparent">Gender</td>
                <td className="border border-black px-1.5 py-1 break-words">{val(s.gender)}</td>
                <td className="border border-black px-1.5 py-1 font-bold bg-slate-50 print:bg-transparent">Blood / Religion</td>
                <td className="border border-black px-1.5 py-1 break-words">{[val(s.blood_group), val(s.religion)].filter(Boolean).join(' ')}</td>
              </tr>
              <tr>
                <td className="border border-black px-1.5 py-1 font-bold bg-slate-50 print:bg-transparent">Cell # For SMS</td>
                <td className="border border-black px-1.5 py-1 font-mono break-words">{val(s.whatsapp_no || s.mobile)}</td>
                <td className="border border-black px-1.5 py-1 font-bold bg-slate-50 print:bg-transparent">Home Tel #</td>
                <td className="border border-black px-1.5 py-1 font-mono break-words">{val(s.home_tel)}</td>
                <td className="border border-black px-1.5 py-1 font-bold bg-slate-50 print:bg-transparent">Email</td>
                <td className="border border-black px-1.5 py-1 break-all">{val(s.email)}</td>
              </tr>
              <tr>
                <td className="border border-black px-1.5 py-1 font-bold bg-slate-50 print:bg-transparent">Home Address</td>
                <td colSpan={3} className="border border-black px-1.5 py-1 break-words">{val(s.address)}</td>
                <td className="border border-black px-1.5 py-1 font-bold bg-slate-50 print:bg-transparent">Medical Problem</td>
                <td className="border border-black px-1.5 py-1 break-words">{val(s.medical_problem)}</td>
              </tr>
            </tbody>
          </table>

          {/* FATHER'S INFORMATION */}
          <div className="bg-black text-white font-bold px-2 py-0.5 text-[9.5px] uppercase tracking-wide inline-block mb-0.5">FATHER'S INFORMATION</div>
          <table className="w-full table-fixed border-collapse border border-black mb-2">
            <FormColGroup />
            <tbody>
              <tr>
                <td className="border border-black px-1.5 py-1 font-bold bg-slate-50 print:bg-transparent">Father's Name</td>
                <td className="border border-black px-1.5 py-1 font-semibold uppercase break-words">{val(s.father_name)}</td>
                <td className="border border-black px-1.5 py-1 font-bold bg-slate-50 print:bg-transparent">Father's NIC</td>
                <td className="border border-black px-1.5 py-1 font-mono break-words">{val(s.father_nic || s.b_form_nic)}</td>
                <td className="border border-black px-1.5 py-1 font-bold bg-slate-50 print:bg-transparent">Father's Cell #</td>
                <td className="border border-black px-1.5 py-1 font-mono break-words">{val(s.mobile)}</td>
              </tr>
              <tr>
                <td className="border border-black px-1.5 py-1 font-bold bg-slate-50 print:bg-transparent">F. Occupation</td>
                <td className="border border-black px-1.5 py-1 break-words">{val(s.occupation)}</td>
                <td className="border border-black px-1.5 py-1 font-bold bg-slate-50 print:bg-transparent">Monthly Income</td>
                <td className="border border-black px-1.5 py-1 font-mono break-words">{val(s.father_income)}</td>
                <td className="border border-black px-1.5 py-1 font-bold bg-slate-50 print:bg-transparent">Off. / Res. Tel</td>
                <td className="border border-black px-1.5 py-1 font-mono break-words">{val(s.father_office_tel)}</td>
              </tr>
            </tbody>
          </table>

          {/* MOTHER'S INFORMATION */}
          <div className="bg-black text-white font-bold px-2 py-0.5 text-[9.5px] uppercase tracking-wide inline-block mb-0.5">MOTHER'S INFORMATION</div>
          <table className="w-full table-fixed border-collapse border border-black mb-2">
            <FormColGroup />
            <tbody>
              <tr>
                <td className="border border-black px-1.5 py-1 font-bold bg-slate-50 print:bg-transparent">Mother's Name</td>
                <td className="border border-black px-1.5 py-1 uppercase break-words">{val(s.mother_name)}</td>
                <td className="border border-black px-1.5 py-1 font-bold bg-slate-50 print:bg-transparent">Mother's NIC</td>
                <td className="border border-black px-1.5 py-1 font-mono break-words">{val(s.mother_nic)}</td>
                <td className="border border-black px-1.5 py-1 font-bold bg-slate-50 print:bg-transparent">Mother's Cell #</td>
                <td className="border border-black px-1.5 py-1 font-mono break-words">{val(s.mother_mobile)}</td>
              </tr>
              <tr>
                <td className="border border-black px-1.5 py-1 font-bold bg-slate-50 print:bg-transparent">M. Occupation</td>
                <td className="border border-black px-1.5 py-1 break-words">{val(s.mother_occ)}</td>
                <td className="border border-black px-1.5 py-1 font-bold bg-slate-50 print:bg-transparent">Monthly Income</td>
                <td className="border border-black px-1.5 py-1 font-mono break-words">{val(s.mother_income)}</td>
                <td className="border border-black px-1.5 py-1 font-bold bg-slate-50 print:bg-transparent">Email</td>
                <td className="border border-black px-1.5 py-1 break-all">{val(s.mother_email)}</td>
              </tr>
            </tbody>
          </table>

          {/* EMERGENCY CONTACT NUMBER */}
          <div className="bg-black text-white font-bold px-2 py-0.5 text-[9.5px] uppercase tracking-wide mb-0.5">
            EMERGENCY CONTACT NUMBER (this person will be contacted if the parent or guardian is unable to be reached)
          </div>
          <table className="w-full table-fixed border-collapse border border-black mb-2">
            <colgroup>
              <col style={{ width: '50%' }} />
              <col style={{ width: '50%' }} />
            </colgroup>
            <tbody>
              <tr className="bg-slate-50 print:bg-transparent">
                <th className="border border-black px-2 py-1 text-center font-bold">Emergency Contact Person's Name</th>
                <th className="border border-black px-2 py-1 text-center font-bold">Emergency Contact Person's Mobile No.</th>
              </tr>
              <tr>
                <td className="border border-black px-2 py-1.5 h-6 text-center">{val(s.emergency_name)}</td>
                <td className="border border-black px-2 py-1.5 h-6 text-center font-mono">{val(s.emergency_mobile)}</td>
              </tr>
            </tbody>
          </table>

          {/* PREVIOUS INSTITUTIONS */}
          <div className="bg-black text-white font-bold px-2 py-0.5 text-[9.5px] uppercase tracking-wide inline-block mb-0.5">PREVIOUS INSTITUTIONS</div>
          <table className="w-full table-fixed border-collapse border border-black mb-2 text-center">
            <colgroup>
              <col style={{ width: '15%' }} />
              <col style={{ width: '12%' }} />
              <col style={{ width: '8%' }} />
              <col style={{ width: '25%' }} />
              <col style={{ width: '8%' }} />
              <col style={{ width: '10%' }} />
              <col style={{ width: '12%' }} />
              <col style={{ width: '10%' }} />
            </colgroup>
            <thead>
              <tr className="bg-slate-50 print:bg-transparent">
                <th className="border border-black p-1">Education</th>
                <th className="border border-black p-1">Adm No.</th>
                <th className="border border-black p-1">Year</th>
                <th className="border border-black p-1">Board / Institution</th>
                <th className="border border-black p-1">Grade</th>
                <th className="border border-black p-1">T.Marks</th>
                <th className="border border-black p-1">Obt. Marks</th>
                <th className="border border-black p-1">Per%</th>
              </tr>
            </thead>
            <tbody>
              {[0, 1].map((idx) => (
                <tr key={idx}>
                  <td className="border border-black p-1 h-5">{val(prevInsts[idx]?.education)}</td>
                  <td className="border border-black p-1 font-mono">{val(prevInsts[idx]?.adm_no)}</td>
                  <td className="border border-black p-1 font-mono">{val(prevInsts[idx]?.year)}</td>
                  <td className="border border-black p-1">{val(prevInsts[idx]?.board)}</td>
                  <td className="border border-black p-1">{val(prevInsts[idx]?.grade)}</td>
                  <td className="border border-black p-1 font-mono">{val(prevInsts[idx]?.t_marks)}</td>
                  <td className="border border-black p-1 font-mono">{val(prevInsts[idx]?.obt_marks)}</td>
                  <td className="border border-black p-1 font-mono">{val(prevInsts[idx]?.per)}</td>
                </tr>
              ))}
            </tbody>
          </table>

          {/* BROTHER/SISTER STUDYING */}
          <div className="bg-black text-white font-bold px-2 py-0.5 text-[9.5px] uppercase tracking-wide inline-block mb-0.5">BROTHER/SISTER STUDYING</div>
          <table className="w-full table-fixed border-collapse border border-black mb-2 text-center">
            <colgroup>
              <col style={{ width: '40%' }} />
              <col style={{ width: '20%' }} />
              <col style={{ width: '40%' }} />
            </colgroup>
            <thead>
              <tr className="bg-slate-50 print:bg-transparent">
                <th className="border border-black p-1">Student's Name</th>
                <th className="border border-black p-1">Class</th>
                <th className="border border-black p-1">School's Name</th>
              </tr>
            </thead>
            <tbody>
              {[0, 1, 2, 3].map((idx) => (
                <tr key={idx}>
                  <td className="border border-black p-1 h-5">{val(siblings[idx]?.name)}</td>
                  <td className="border border-black p-1">{val(siblings[idx]?.class_name)}</td>
                  <td className="border border-black p-1">{val(siblings[idx]?.school)}</td>
                </tr>
              ))}
            </tbody>
          </table>

          {/* Required Documents */}
          <div className="bg-black text-white font-bold px-2 py-0.5 text-[9.5px] uppercase tracking-wide inline-block mb-1">Required Documents at the time of Registration:</div>
          <div className="text-[10.5px] pl-1 min-h-[26px]">
            {val(s.required_docs) || '1. Child Passport size photographs   2. B-Form / Birth Certificate copy   3. Father CNIC copy'}
          </div>

          {/* Signatures Row — bottom-aligned cleanly across one horizontal baseline */}
          <div className="admission-form-sigs mt-4 pt-2 grid grid-cols-12 gap-2 items-end text-[9.5px] font-bold">
            <div className="col-span-3 text-center">
              <div className="admission-form-sig-gap h-10" />
              <div className="border-t border-black pt-0.5">Father's Signature</div>
            </div>
            <div className="col-span-1 text-center">
              <div className="admission-form-sig-gap h-10" />
              <div className="border-t border-black pt-0.5">Thumb</div>
            </div>
            <div className="col-span-4 text-center">
              <div className="admission-form-sig-gap h-10" />
              <div className="border-t border-black pt-0.5">Mother/Guardian's Signature</div>
            </div>
            <div className="col-span-1 text-center">
              <div className="admission-form-sig-gap h-10" />
              <div className="border-t border-black pt-0.5">Thumb</div>
            </div>
            <div className="col-span-3 flex justify-center">
              <OfficialSignature role="principal" label={branding?.admin_name || branding?.principal_name || 'Maryam Zaheer'} showStamp compact />
            </div>
          </div>
        </div>

        {/* Cut-off Tear Slip */}
        <div className="admission-tear-slip pt-2 break-inside-avoid">
          <div className="flex items-center gap-1 text-black text-xs mb-1">
            <span>✂</span>
            <div className="flex-1 border-b-2 border-dashed border-black" />
          </div>
          <div className="admission-tear-box bg-white border border-black p-2.5 flex items-center gap-3 text-black text-[10.5px]">
            <div className="admission-tear-logo w-14 h-14 flex items-center justify-center shrink-0">
              <img src="/api/asset/mono.jpg" alt="Logo" className="max-w-full max-h-full object-contain" onError={(e) => { (e.target as HTMLImageElement).style.display = 'none'; }} />
            </div>
            <div className="flex-1 space-y-1.5">
              <div className="text-center font-bold text-xs">
                {branding?.school_name || 'Native School for Girls High School'} ( {branding?.address || '34-I, A-2 Township, Lahore.'} )
              </div>
              <div className="grid grid-cols-2 gap-4">
                <div className="flex items-end gap-1">
                  <span className="font-bold whitespace-nowrap">Student's Name:</span>
                  <span className="flex-1 border-b border-black px-1 min-h-[14px]">{val(s.name)}</span>
                </div>
                <div className="flex items-end gap-1">
                  <span className="font-bold whitespace-nowrap">Father's Name:</span>
                  <span className="flex-1 border-b border-black px-1 min-h-[14px]">{val(s.father_name)}</span>
                </div>
              </div>
              <div className="grid grid-cols-2 gap-4">
                <div className="flex items-end gap-1">
                  <span className="font-bold whitespace-nowrap">Admission in class:</span>
                  <span className="flex-1 border-b border-black px-1 min-h-[14px]">{val(s.class_name)}</span>
                </div>
                <div className="flex items-end gap-1">
                  <span className="font-bold whitespace-nowrap">Adm No.:</span>
                  <span className="flex-1 border-b border-black px-1 min-h-[14px] font-mono">{val(s.admission_no)}</span>
                </div>
              </div>
              <div className="grid grid-cols-3 gap-4">
                <div className="col-span-2 flex items-end gap-1">
                  <span className="font-bold whitespace-nowrap">Application received by:</span>
                  <span className="flex-1 border-b border-black px-1 min-h-[14px]" />
                </div>
                <div className="flex items-end gap-1">
                  <span className="font-bold whitespace-nowrap">Date:</span>
                  <span className="flex-1 border-b border-black px-1 min-h-[14px] font-mono">{val(s.adm_date)}</span>
                </div>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};

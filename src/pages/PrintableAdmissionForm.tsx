import React, { useEffect, useState } from 'react';
import { ArrowLeft, Printer, Search } from 'lucide-react';
import { Student } from '../types';
import { OfficialSignature, useSchoolBranding } from '../components/OfficialSignature';
import { buildStudentDocTitle, printWithTitle } from '../utils/printTitle';

interface PrintableAdmissionFormProps {
  mode: 'empty' | 'filled';
  initialStudent?: any;
  onBack: () => void;
}

export const PrintableAdmissionForm: React.FC<PrintableAdmissionFormProps> = ({ mode, initialStudent = null, onBack }) => {
  const branding = useSchoolBranding();
  const [search, setSearch] = useState('');
  const [student, setStudent] = useState<any>(initialStudent);
  const [matches, setMatches] = useState<Student[]>([]);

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
  let prevInsts: any[] = [];
  let siblings: any[] = [];
  try { prevInsts = JSON.parse(s.prev_institutions_json || '[]'); } catch {}
  try { siblings = JSON.parse(s.siblings_json || '[]'); } catch {}

  const val = (v: any) => (mode === 'filled' && v ? String(v) : '');

  return (
    <div className="space-y-4">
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

        <button
          onClick={() =>
            printWithTitle(
              mode === 'empty'
                ? 'Empty Admission Form'
                : buildStudentDocTitle(student, 'Admission Form')
            )
          }
          className="px-5 py-2 bg-blue-600 hover:bg-blue-700 text-white rounded-xl text-xs font-bold flex items-center gap-2"
        >
          <Printer className="w-4 h-4" /> Print Form
        </button>
      </div>

      {/* Exact 1:1 Official Admission Form Layout from PDF */}
      <div className="bg-white mx-auto max-w-[820px] p-5 border-4 border-double border-black text-black text-[11px] leading-tight shadow-sm">
        {/* Header */}
        <div className="flex items-start justify-between mb-2">
          <div className="w-20 h-20 flex items-center justify-center shrink-0">
            <img src="/api/asset/mono.jpg" alt="Logo" className="max-w-full max-h-full object-contain" onError={(e) => { (e.target as HTMLImageElement).style.display = 'none'; }} />
          </div>
          <div className="text-center flex-1 px-2">
            <div className="text-lg font-extrabold tracking-tight">Native School for Girls High School</div>
            <div className="text-xs font-bold">34-I, A-2 Township, Lahore.</div>
            <div className="text-[11px]">Ph: 04236303206</div>
            <div className="text-xs font-extrabold underline mt-1">ADMISSION FORM FOR, 2026-2027</div>
          </div>
          <div className="w-24 h-28 border border-black flex items-center justify-center text-xs font-semibold shrink-0 overflow-hidden">
            {mode === 'filled' && s.admission_no ? (
              <img src={`/api/photo/${s.admission_no}`} alt="Photo" className="w-full h-full object-cover" onError={(e) => { (e.target as HTMLImageElement).style.display = 'none'; }} />
            ) : (
              <span>Photo</span>
            )}
          </div>
        </div>

        {/* FOR OFFICE USE ONLY */}
        <div className="flex justify-between items-center mb-1">
          <span className="bg-black text-white font-bold px-2 py-0.5 text-[10px] uppercase">FOR OFFICE USE ONLY</span>
          <span className="font-bold text-[11px]">Date of Admission: <span className="inline-block border-b border-black min-w-[100px] px-1">{val(s.adm_date)}</span></span>
        </div>
        <table className="w-full border-collapse border border-black mb-2">
          <tbody>
            <tr>
              <td className="border border-black px-1.5 py-1 font-bold w-24">Admission No.</td>
              <td className="border border-black px-1.5 py-1 w-24">{val(s.admission_no)}</td>
              <td className="border border-black px-1.5 py-1 font-bold w-28">Admitted Class</td>
              <td className="border border-black px-1.5 py-1 w-28">{val(s.adm_class)}</td>
              <td className="border border-black px-1.5 py-1 font-bold w-24">Current Class</td>
              <td className="border border-black px-1.5 py-1">{val(s.class_name)}</td>
            </tr>
            <tr>
              <td className="border border-black px-1.5 py-1 font-bold">Level</td>
              <td className="border border-black px-1.5 py-1">{val(s.level)}</td>
              <td className="border border-black px-1.5 py-1 font-bold">Family No.</td>
              <td className="border border-black px-1.5 py-1">{val(s.family_no)}</td>
              <td className="border border-black px-1.5 py-1 font-bold">Medium</td>
              <td className="border border-black px-1.5 py-1">{val(s.medium)}</td>
            </tr>
            <tr>
              <td className="border border-black px-1.5 py-1 font-bold">Group</td>
              <td className="border border-black px-1.5 py-1">{val(s.group_name)}</td>
              <td className="border border-black px-1.5 py-1 font-bold">Form No.</td>
              <td className="border border-black px-1.5 py-1">{val(s.form_no)}</td>
              <td className="border border-black px-1.5 py-1 font-bold">Student Status</td>
              <td className="border border-black px-1.5 py-1">{val(s.status)}</td>
            </tr>
          </tbody>
        </table>

        {/* STUDENT'S BIO DATA */}
        <div className="bg-black text-white font-bold px-2 py-0.5 text-[10px] uppercase inline-block mb-0.5">STUDENT'S BIO DATA</div>
        <table className="w-full border-collapse border border-black mb-2">
          <tbody>
            <tr>
              <td className="border border-black px-1.5 py-1 font-bold w-28">Student's Name</td>
              <td className="border border-black px-1.5 py-1 w-44">{val(s.name)}</td>
              <td className="border border-black px-1.5 py-1 font-bold w-24">Date of Birth</td>
              <td className="border border-black px-1.5 py-1 w-28">{val(s.dob)}</td>
              <td className="border border-black px-1.5 py-1 font-bold w-24">Place of Birth</td>
              <td className="border border-black px-1.5 py-1">{val(s.place_of_birth)}</td>
            </tr>
            <tr>
              <td className="border border-black px-1.5 py-1 font-bold">B-Form No.</td>
              <td className="border border-black px-1.5 py-1">{val(s.b_form_nic)}</td>
              <td className="border border-black px-1.5 py-1 font-bold">Gender</td>
              <td className="border border-black px-1.5 py-1">{val(s.gender)}</td>
              <td className="border border-black px-1.5 py-1 font-bold">Blood Group / Rel.</td>
              <td className="border border-black px-1.5 py-1">{val(s.blood_group)} {val(s.religion)}</td>
            </tr>
            <tr>
              <td className="border border-black px-1.5 py-1 font-bold">Cell # For SMS</td>
              <td className="border border-black px-1.5 py-1">{val(s.whatsapp_no || s.mobile)}</td>
              <td className="border border-black px-1.5 py-1 font-bold">Home Tel #</td>
              <td className="border border-black px-1.5 py-1">{val(s.home_tel)}</td>
              <td className="border border-black px-1.5 py-1 font-bold">Email</td>
              <td className="border border-black px-1.5 py-1">{val(s.email)}</td>
            </tr>
            <tr>
              <td className="border border-black px-1.5 py-1 font-bold">Home Address</td>
              <td colSpan={3} className="border border-black px-1.5 py-1">{val(s.address)}</td>
              <td className="border border-black px-1.5 py-1 font-bold">Medical Problem</td>
              <td className="border border-black px-1.5 py-1">{val(s.medical_problem)}</td>
            </tr>
          </tbody>
        </table>

        {/* FATHER'S INFORMATION */}
        <div className="bg-black text-white font-bold px-2 py-0.5 text-[10px] uppercase inline-block mb-0.5">FATHER'S INFORMATION</div>
        <table className="w-full border-collapse border border-black mb-2">
          <tbody>
            <tr>
              <td className="border border-black px-1.5 py-1 font-bold w-28">Father's Name</td>
              <td className="border border-black px-1.5 py-1 w-44">{val(s.father_name)}</td>
              <td className="border border-black px-1.5 py-1 font-bold w-24">Father's NIC</td>
              <td className="border border-black px-1.5 py-1 w-32">{val(s.father_nic || s.b_form_nic)}</td>
              <td className="border border-black px-1.5 py-1 font-bold w-24">Father's Cell #</td>
              <td className="border border-black px-1.5 py-1">{val(s.mobile)}</td>
            </tr>
            <tr>
              <td className="border border-black px-1.5 py-1 font-bold">F. Occupation</td>
              <td className="border border-black px-1.5 py-1">{val(s.occupation)}</td>
              <td className="border border-black px-1.5 py-1 font-bold">Monthly Income</td>
              <td className="border border-black px-1.5 py-1">{val(s.father_income)}</td>
              <td className="border border-black px-1.5 py-1 font-bold">Off. / Res. Tel</td>
              <td className="border border-black px-1.5 py-1">{val(s.father_office_tel)}</td>
            </tr>
          </tbody>
        </table>

        {/* MOTHER'S INFORMATION */}
        <div className="bg-black text-white font-bold px-2 py-0.5 text-[10px] uppercase inline-block mb-0.5">MOTHER'S INFORMATION</div>
        <table className="w-full border-collapse border border-black mb-2">
          <tbody>
            <tr>
              <td className="border border-black px-1.5 py-1 font-bold w-28">Mother's Name</td>
              <td className="border border-black px-1.5 py-1 w-44">{val(s.mother_name)}</td>
              <td className="border border-black px-1.5 py-1 font-bold w-24">Mother's NIC</td>
              <td className="border border-black px-1.5 py-1 w-32">{val(s.mother_nic)}</td>
              <td className="border border-black px-1.5 py-1 font-bold w-24">Mother's Cell #</td>
              <td className="border border-black px-1.5 py-1">{val(s.mother_mobile)}</td>
            </tr>
            <tr>
              <td className="border border-black px-1.5 py-1 font-bold">M. Occupation</td>
              <td className="border border-black px-1.5 py-1">{val(s.mother_occ)}</td>
              <td className="border border-black px-1.5 py-1 font-bold">Monthly Income</td>
              <td className="border border-black px-1.5 py-1">{val(s.mother_income)}</td>
              <td className="border border-black px-1.5 py-1 font-bold">Email</td>
              <td className="border border-black px-1.5 py-1">{val(s.mother_email)}</td>
            </tr>
          </tbody>
        </table>

        {/* EMERGENCY CONTACT NUMBER */}
        <div className="bg-black text-white font-bold px-2 py-0.5 text-[10px] uppercase mb-0.5">
          EMERGENCY CONTACT NUMBER (this person will be contacted if the parent or guardian is unable to be reached)
        </div>
        <table className="w-full border-collapse border border-black mb-2">
          <tbody>
            <tr>
              <th className="border border-black px-2 py-1 text-center w-1/2">Emergency Contact Person's Name</th>
              <th className="border border-black px-2 py-1 text-center w-1/2">Emergency Contact Person's Mobile No.</th>
            </tr>
            <tr>
              <td className="border border-black px-2 py-1.5 h-6">{val(s.emergency_name)}</td>
              <td className="border border-black px-2 py-1.5 h-6">{val(s.emergency_mobile)}</td>
            </tr>
          </tbody>
        </table>

        {/* PREVIOUS INSTITUTIONS */}
        <div className="bg-black text-white font-bold px-2 py-0.5 text-[10px] uppercase inline-block mb-0.5">PREVIOUS INSTITUTIONS</div>
        <table className="w-full border-collapse border border-black mb-2 text-center">
          <thead>
            <tr>
              <th className="border border-black p-1">Education</th>
              <th className="border border-black p-1">Admission No.</th>
              <th className="border border-black p-1">Year</th>
              <th className="border border-black p-1">Board/Institutions</th>
              <th className="border border-black p-1">Grade</th>
              <th className="border border-black p-1">T.Marks</th>
              <th className="border border-black p-1">Obtained Marks</th>
              <th className="border border-black p-1">Per%</th>
            </tr>
          </thead>
          <tbody>
            {[0, 1].map((idx) => (
              <tr key={idx}>
                <td className="border border-black p-1 h-5">{val(prevInsts[idx]?.education)}</td>
                <td className="border border-black p-1">{val(prevInsts[idx]?.adm_no)}</td>
                <td className="border border-black p-1">{val(prevInsts[idx]?.year)}</td>
                <td className="border border-black p-1">{val(prevInsts[idx]?.board)}</td>
                <td className="border border-black p-1">{val(prevInsts[idx]?.grade)}</td>
                <td className="border border-black p-1">{val(prevInsts[idx]?.t_marks)}</td>
                <td className="border border-black p-1">{val(prevInsts[idx]?.obt_marks)}</td>
                <td className="border border-black p-1">{val(prevInsts[idx]?.per)}</td>
              </tr>
            ))}
          </tbody>
        </table>

        {/* BROTHER/SISTER STUDYING */}
        <div className="bg-black text-white font-bold px-2 py-0.5 text-[10px] uppercase inline-block mb-0.5">BROTHER/SISTER STUDYING</div>
        <table className="w-full border-collapse border border-black mb-2 text-center">
          <thead>
            <tr>
              <th className="border border-black p-1 w-2/5">Student's Name</th>
              <th className="border border-black p-1 w-1/5">Class</th>
              <th className="border border-black p-1 w-2/5">School's Name</th>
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
        <div className="bg-black text-white font-bold px-2 py-0.5 text-[10px] uppercase inline-block mb-1">Required Documents at the time of Registration:</div>
        <div className="text-[11px] pl-2 min-h-[34px]">
          {val(s.required_docs) || '1. Child Passport size photographs   2. B-Form / Birth Certificate copy   3. Father CNIC copy'}
        </div>

        {/* Signatures Row inside border */}
        <div className="mt-6 pt-2 flex items-end justify-between text-[10px] font-bold">
          <div className="flex items-end gap-3">
            <div className="text-center">
              <div className="w-28 border-t border-black pt-0.5">Father's Signature</div>
            </div>
            <div className="text-center">
              <div className="w-16 border-t border-black pt-0.5">Thumb</div>
            </div>
          </div>
          <div className="flex items-end gap-3">
            <div className="text-center">
              <div className="w-36 border-t border-black pt-0.5">Mother/Guardian's Signature</div>
            </div>
            <div className="text-center">
              <div className="w-16 border-t border-black pt-0.5">Thumb</div>
            </div>
          </div>
          <div className="text-center">
            <OfficialSignature role="principal" label={branding?.admin_name || branding?.principal_name || 'Maryam Zaheer'} showStamp compact />
          </div>
        </div>
      </div>

      {/* Cut-off Tear Slip */}
      <div className="mx-auto max-w-[820px] pt-2">
        <div className="flex items-center gap-1 text-black text-xs mb-1.5">
          <span>✂</span>
          <div className="flex-1 border-b-2 border-dashed border-black" />
        </div>
        <div className="bg-white border border-black p-3 flex items-center gap-4 text-black text-[11px]">
          <div className="w-14 h-14 flex items-center justify-center shrink-0">
            <img src="/api/asset/mono.jpg" alt="Logo" className="max-w-full max-h-full object-contain" onError={(e) => { (e.target as HTMLImageElement).style.display = 'none'; }} />
          </div>
          <div className="flex-1 space-y-1.5">
            <div className="text-center font-bold text-xs">
              Native School for Girls High School ( 34-I, A-2 Township, Lahore. )
            </div>
            <div className="grid grid-cols-2 gap-4">
              <div className="flex gap-1">
                <span className="font-bold whitespace-nowrap">Student's Name:</span>
                <span className="flex-1 border-b border-black px-1">{val(s.name)}</span>
              </div>
              <div className="flex gap-1">
                <span className="font-bold whitespace-nowrap">Father's Name:</span>
                <span className="flex-1 border-b border-black px-1">{val(s.father_name)}</span>
              </div>
            </div>
            <div className="flex gap-1 max-w-xs">
              <span className="font-bold whitespace-nowrap">Admission in class:</span>
              <span className="flex-1 border-b border-black px-1">{val(s.class_name)}</span>
            </div>
            <div className="grid grid-cols-3 gap-4">
              <div className="col-span-2 flex gap-1">
                <span className="font-bold whitespace-nowrap">Application received by:</span>
                <span className="flex-1 border-b border-black px-1" />
              </div>
              <div className="flex gap-1">
                <span className="font-bold whitespace-nowrap">Date:</span>
                <span className="flex-1 border-b border-black px-1">{val(s.adm_date)}</span>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};

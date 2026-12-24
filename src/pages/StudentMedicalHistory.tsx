import React, { useState } from 'react';
import { ArrowLeft, Check, Printer, Save, Search, User } from 'lucide-react';
import { Student } from '../types';
import { buildStudentDocTitle, printWithTitle } from '../utils/printTitle';

interface Props {
  onBack: () => void;
}

const CONDITIONS = [
  { key: 'chicken_pox', label: 'Chicken Pox' },
  { key: 'diabetes', label: 'Diabetes' },
  { key: 'eczema', label: 'Eczema' },
  { key: 'no_problem', label: 'No Problem' },
  { key: 'mumps', label: 'Mumps' },
  { key: 'asthma', label: 'Asthma' },
  { key: 'rheumatic_fever', label: 'Rheumatic fever' },
  { key: 'epilepsy', label: 'Epilepsy' },
  { key: 'blood_diseases', label: 'Blood Diseases' },
  { key: 'speech_problems', label: 'Speech Problems' },
];

export const StudentMedicalHistory: React.FC<Props> = ({ onBack }) => {
  const [searchField, setSearchField] = useState('Admission No.');
  const [searchValue, setSearchValue] = useState('');
  const [student, setStudent] = useState<Student | null>(null);
  const [msg, setMsg] = useState('');
  const [printView, setPrintView] = useState(false);

  const [med, setMed] = useState<any>({
    illness_contact_name: '', illness_home_tel: '', illness_work_tel: '',
    em1_name: '', em1_tel: '', em1_mobile: '',
    em2_name: '', em2_tel: '', em2_mobile: '',
    chicken_pox: 0, mumps: 0, epilepsy: 0, diabetes: 0, asthma: 0,
    blood_diseases: 0, eczema: 0, rheumatic_fever: 0, speech_problems: 0, no_problem: 1,
    has_chronic: 'No', chronic_details: '',
    family_tb: '', family_epilepsy: '', family_diabetes: '', family_others: '',
    note: '', record_date: new Date().toISOString().slice(0, 10), signature: '',
  });

  const handleSearch = async (e: React.FormEvent) => {
    e.preventDefault();
    const list = await window.api.findStudentByField({ field: searchField, value: searchValue });
    if (list.length === 0) {
      setMsg('No student found.');
      return;
    }
    const s = list[0];
    setStudent(s);
    setMsg('');
    const existing = await window.api.getMedicalHistory(s.admission_no);
    if (existing) {
      setMed(existing);
    } else {
      setMed({
        illness_contact_name: s.father_name || '', illness_home_tel: s.home_tel || '', illness_work_tel: '',
        em1_name: (s as any).emergency_name || '', em1_tel: '', em1_mobile: (s as any).emergency_mobile || s.mobile || '',
        em2_name: '', em2_tel: '', em2_mobile: '',
        chicken_pox: 0, mumps: 0, epilepsy: 0, diabetes: 0, asthma: 0,
        blood_diseases: 0, eczema: 0, rheumatic_fever: 0, speech_problems: 0, no_problem: 1,
        has_chronic: 'No', chronic_details: '',
        family_tb: '', family_epilepsy: '', family_diabetes: '', family_others: '',
        note: '', record_date: new Date().toISOString().slice(0, 10), signature: '',
      });
    }
  };

  const handleSave = async () => {
    if (!student) return;
    await window.api.saveMedicalHistory({ ...med, admission_no: student.admission_no });
    setMsg(`Medical history saved for ${student.name} (Adm #${student.admission_no}).`);
  };

  if (printView && student) {
    return (
      <div className="space-y-4">
        <div className="bg-white rounded-2xl border border-slate-200 p-3 flex justify-between no-print">
          <button onClick={() => setPrintView(false)} className="px-4 py-1.5 border rounded-xl text-xs font-semibold">Back to Form</button>
          <button onClick={() => printWithTitle(buildStudentDocTitle(student, 'Medical History'))} className="px-5 py-1.5 bg-blue-600 text-white rounded-xl text-xs font-bold flex items-center gap-1.5"><Printer className="w-4 h-4" /> Print Medical History</button>
        </div>
        <div className="bg-white max-w-[820px] mx-auto p-6 border-2 border-black text-black text-xs">
          <div className="flex items-start justify-between mb-3">
            <img src="/api/asset/mono.jpg" alt="Logo" className="w-16 h-16 object-contain" onError={(e) => { (e.target as HTMLImageElement).style.display = 'none'; }} />
            <div className="text-center flex-1">
              <div className="text-[11px]">34-I, A-2 Township, Lahore.</div>
              <div className="text-base font-bold">Native School for Girls High School</div>
              <div className="text-[11px]">34-I, A-2 Township, Lahore. &bull; Phone: 04236303206</div>
              <div className="font-bold underline mt-1">STUDENT'S MEDICAL HISTORY</div>
            </div>
            <div className="w-20 h-24 border border-black overflow-hidden flex items-center justify-center">
              <img src={`/api/photo/${student.admission_no}`} alt="" className="w-full h-full object-cover" onError={(e) => { (e.target as HTMLImageElement).style.display = 'none'; }} />
            </div>
          </div>

          <div className="bg-black text-white font-bold px-2 py-0.5 text-[10px] inline-block">STUDENT'S DETAILS:</div>
          <table className="w-full border-collapse border border-black mb-2 text-[11px]">
            <tbody>
              <tr>
                <td className="border border-black p-1"><strong>Student Full Name:</strong> {student.name}</td>
                <td className="border border-black p-1"><strong>Father Name:</strong> {student.father_name}</td>
              </tr>
              <tr>
                <td className="border border-black p-1">
                  <strong>Admission No.</strong> {student.admission_no} &nbsp;&nbsp;
                  <strong>Sex:</strong> [ {(student.gender || '').toLowerCase() === 'male' ? '✓' : ' '} ] Male &nbsp; [ {(student.gender || '').toLowerCase() === 'female' ? '✓' : ' '} ] Female
                </td>
                <td className="border border-black p-1"><strong>Date of Birth:</strong> {student.dob || '/ /'} &nbsp;&nbsp; <strong>Religion:</strong> {student.religion}</td>
              </tr>
            </tbody>
          </table>

          <div className="bg-black text-white font-bold px-2 py-0.5 text-[10px] inline-block">CONTACT IN CASE OF ILLNESS :</div>
          <table className="w-full border-collapse border border-black mb-2 text-[11px]">
            <tbody>
              <tr><td className="border border-black p-1"><strong>Name:</strong> {med.illness_contact_name}</td></tr>
              <tr><td className="border border-black p-1"><strong>Home Tel:</strong> {med.illness_home_tel}</td></tr>
              <tr><td className="border border-black p-1"><strong>Work Tel:</strong> {med.illness_work_tel}</td></tr>
            </tbody>
          </table>

          <div className="bg-black text-white font-bold px-2 py-0.5 text-[10px] inline-block">EMERGENCY CONTACTS :</div>
          <table className="w-full border-collapse border border-black mb-2 text-[11px]">
            <tbody>
              <tr><td className="border border-black p-1"><strong>Name:</strong> {med.em1_name}</td><td className="border border-black p-1"><strong>Tel:</strong> {med.em1_tel}</td><td className="border border-black p-1"><strong>Mobile:</strong> {med.em1_mobile}</td></tr>
              <tr><td className="border border-black p-1"><strong>Name:</strong> {med.em2_name}</td><td className="border border-black p-1"><strong>Tel:</strong> {med.em2_tel}</td><td className="border border-black p-1"><strong>Mobile:</strong> {med.em2_mobile}</td></tr>
            </tbody>
          </table>

          <div className="bg-black text-white font-bold px-2 py-0.5 text-[10px] inline-block">STUDENT'S MEDICAL HISTORY :</div>
          <div className="border border-black p-2 mb-2 text-[11px]">
            <div className="font-bold mb-1">Please tick if the student has suffered from any of the following</div>
            <div className="grid grid-cols-4 gap-1 mb-2">
              {CONDITIONS.map((c) => (
                <div key={c.key}>[ {med[c.key] ? '✓' : ' '} ] {c.label}</div>
              ))}
            </div>
            <div className="font-bold mb-1">Has the student got any chronic medical problems? [ {med.has_chronic === 'Yes' ? '✓' : ' '} ] Yes &nbsp; [ {med.has_chronic === 'No' ? '✓' : ' '} ] No</div>
            <div className="border border-black p-2 min-h-[50px]">{med.chronic_details}</div>
          </div>

          <div className="bg-black text-white font-bold px-2 py-0.5 text-[10px] inline-block">FAMILY MEDICAL HISTORY :</div>
          <table className="w-full border-collapse border border-black mb-2 text-[11px]">
            <tbody>
              <tr><td className="border border-black p-1"><strong>T.B.:</strong> {med.family_tb}</td><td className="border border-black p-1"><strong>Epilepsy:</strong> {med.family_epilepsy}</td></tr>
              <tr><td className="border border-black p-1"><strong>Diabetes:</strong> {med.family_diabetes}</td><td className="border border-black p-1"><strong>Other:</strong> {med.family_others}</td></tr>
              <tr><td colSpan={2} className="border border-black p-2 min-h-[50px]"><strong>NOTE :</strong> {med.note}</td></tr>
            </tbody>
          </table>

          <div className="mt-10 flex justify-between font-bold text-[11px] px-4">
            <span>Date: {med.record_date}</span>
            <span>Signature: {med.signature || '________________'}</span>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-4 max-w-5xl">
      <div className="bg-white rounded-2xl border border-slate-200 shadow-sm p-4 flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-xl font-bold text-slate-900">STUDENT MEDICAL HISTORY</h1>
        <form onSubmit={handleSearch} className="flex items-center gap-2 text-xs">
          <select value={searchField} onChange={(e) => setSearchField(e.target.value)} className="px-2.5 py-1.5 border rounded-xl bg-white font-semibold">
            <option value="Admission No.">Admission No.</option>
            <option value="Student's Name">Student's Name</option>
          </select>
          <input value={searchValue} onChange={(e) => setSearchValue(e.target.value)} placeholder={`Enter ${searchField}...`} className="px-3 py-1.5 border rounded-xl w-44" />
          <button type="submit" className="px-3.5 py-1.5 bg-blue-600 text-white rounded-xl font-semibold flex items-center gap-1"><Search className="w-3.5 h-3.5" /> Search</button>
          <button type="button" onClick={onBack} className="px-3.5 py-1.5 border rounded-xl font-semibold flex items-center gap-1"><ArrowLeft className="w-3.5 h-3.5" /> Exit</button>
        </form>
      </div>

      {msg && <div className="p-2.5 bg-emerald-50 border border-emerald-200 text-emerald-800 text-xs font-semibold rounded-xl flex items-center gap-1.5"><Check className="w-4 h-4" /> {msg}</div>}

      {student ? (
        <div className="bg-white rounded-2xl border border-slate-200 shadow-sm p-5 space-y-4 text-xs">
          <div className="flex justify-between items-start border-b pb-3">
            <div className="space-y-1">
              <div className="font-bold text-sm text-slate-900">{student.name} (Adm #{student.admission_no})</div>
              <div className="text-slate-600">Father: {student.father_name} &bull; Gender: {student.gender} &bull; Class: {student.class_name} ({student.section})</div>
            </div>
            <div className="w-16 h-20 border rounded-lg overflow-hidden bg-slate-50 flex items-center justify-center">
              <img src={`/api/photo/${student.admission_no}`} alt="" className="w-full h-full object-cover" onError={(e) => { (e.target as HTMLImageElement).style.display = 'none'; }} />
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
            <div><label className="block font-semibold mb-1">Illness Contact Name</label><input value={med.illness_contact_name} onChange={(e) => setMed({ ...med, illness_contact_name: e.target.value })} className="w-full px-2.5 py-1.5 border rounded-lg" /></div>
            <div><label className="block font-semibold mb-1">Home Tel</label><input value={med.illness_home_tel} onChange={(e) => setMed({ ...med, illness_home_tel: e.target.value })} className="w-full px-2.5 py-1.5 border rounded-lg" /></div>
            <div><label className="block font-semibold mb-1">Work Tel</label><input value={med.illness_work_tel} onChange={(e) => setMed({ ...med, illness_work_tel: e.target.value })} className="w-full px-2.5 py-1.5 border rounded-lg" /></div>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 bg-slate-50 p-3 rounded-xl border">
            {CONDITIONS.map((c) => (
              <label key={c.key} className="flex items-center gap-2 font-medium cursor-pointer">
                <input type="checkbox" checked={!!med[c.key]} onChange={(e) => setMed({ ...med, [c.key]: e.target.checked ? 1 : 0 })} />
                {c.label}
              </label>
            ))}
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            <div>
              <label className="block font-semibold mb-1">Has chronic medical problems?</label>
              <select value={med.has_chronic} onChange={(e) => setMed({ ...med, has_chronic: e.target.value })} className="w-full px-2.5 py-1.5 border rounded-lg bg-white">
                <option value="No">No</option><option value="Yes">Yes</option>
              </select>
            </div>
            <div><label className="block font-semibold mb-1">Chronic Details</label><input value={med.chronic_details} onChange={(e) => setMed({ ...med, chronic_details: e.target.value })} className="w-full px-2.5 py-1.5 border rounded-lg" /></div>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
            <div><label className="block font-semibold mb-1">Family T.B.</label><input value={med.family_tb} onChange={(e) => setMed({ ...med, family_tb: e.target.value })} className="w-full px-2.5 py-1.5 border rounded-lg" /></div>
            <div><label className="block font-semibold mb-1">Family Epilepsy</label><input value={med.family_epilepsy} onChange={(e) => setMed({ ...med, family_epilepsy: e.target.value })} className="w-full px-2.5 py-1.5 border rounded-lg" /></div>
            <div><label className="block font-semibold mb-1">Family Diabetes</label><input value={med.family_diabetes} onChange={(e) => setMed({ ...med, family_diabetes: e.target.value })} className="w-full px-2.5 py-1.5 border rounded-lg" /></div>
            <div><label className="block font-semibold mb-1">Family Others</label><input value={med.family_others} onChange={(e) => setMed({ ...med, family_others: e.target.value })} className="w-full px-2.5 py-1.5 border rounded-lg" /></div>
          </div>

          <div><label className="block font-semibold mb-1">NOTE</label><textarea rows={2} value={med.note} onChange={(e) => setMed({ ...med, note: e.target.value })} className="w-full px-2.5 py-1.5 border rounded-lg" /></div>

          <div className="flex gap-3 pt-2">
            <button onClick={handleSave} className="px-5 py-2 bg-emerald-600 hover:bg-emerald-700 text-white rounded-xl font-bold flex items-center gap-1.5"><Save className="w-4 h-4" /> Save Record</button>
            <button onClick={() => setPrintView(true)} className="px-5 py-2 bg-blue-600 hover:bg-blue-700 text-white rounded-xl font-bold flex items-center gap-1.5"><Printer className="w-4 h-4" /> Print Record</button>
          </div>
        </div>
      ) : (
        <div className="bg-white rounded-2xl border border-slate-200 p-12 text-center text-slate-400 text-sm">
          <User className="w-10 h-10 mx-auto mb-2 opacity-40" />
          Search a student by Admission No. or Name above to view/edit their medical history.
        </div>
      )}
    </div>
  );
};

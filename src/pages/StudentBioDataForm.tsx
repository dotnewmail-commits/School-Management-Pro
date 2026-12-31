import React, { useEffect, useRef, useState } from 'react';
import { ArrowLeft, Camera, Check, DollarSign, Download, MessageSquare, Plus, Printer, Search, Trash2, Users, X } from 'lucide-react';
import { ClassSection } from '../types';
import { clearDraft, loadDraft, saveDraft, useEscapeHandler } from '../utils/shortcuts';
import { SiblingCandidate, SiblingLinkerModal } from '../components/SiblingLinkerModal';
import { useSchoolBranding } from '../components/OfficialSignature';
import { PrintableAdmissionForm } from './PrintableAdmissionForm';

const ADD_STUDENT_DRAFT_KEY = 'smp_draft_add_student';

interface StudentBioDataFormProps {
  mode: 'add' | 'edit';
  onBack: () => void;
}

const emptyInst = () => ({ education: '', adm_no: '', year: '', board: '', grade: '', t_marks: '', obt_marks: '', per: '' });
const emptySibling = () => ({ name: '', class_name: '', school: '' });

const DEFAULT_REQUIRED_DOCS =
  '1. Child Passport size photographs (4 copies)\n2. Birth Certificate / B-Form copy\n3. Father / Guardian CNIC copy\n4. Previous School Leaving Certificate (if applicable)';

function normalizeClassKey(name: string): string {
  const s = String(name || '').toLowerCase().trim();
  if (!s) return '';
  if (s.includes('play') || s === 'pg') return 'playgroup';
  if (s.includes('nur')) return 'nursery';
  if (s.includes('prep') || s === 'kg') return 'prep';
  if (s === 'one' || s === 'i' || s === '1' || s.startsWith('1st')) return 'i';
  if (s === 'two' || s === 'ii' || s === '2' || s.startsWith('2nd')) return 'ii';
  if (s === 'three' || s === 'iii' || s === '3' || s.startsWith('3rd')) return 'iii';
  if (s === 'four' || s === 'iv' || s === '4' || s.startsWith('4th')) return 'iv';
  if (s === 'five' || s === 'v' || s === '5' || s.startsWith('5th')) return 'v';
  if (s === 'six' || s === 'vi' || s === '6' || s.startsWith('6th')) return 'vi';
  if (s === 'seven' || s === 'vii' || s === '7' || s.startsWith('7th')) return 'vii';
  if (s === 'eight' || s === 'viii' || s === '8' || s.startsWith('8th')) return 'viii';
  if (s === 'nine' || s === 'ix' || s === '9' || s.startsWith('9th')) return 'ix';
  if (s === 'ten' || s === 'x' || s === '10' || s.startsWith('10th')) return 'x';
  return s;
}

export const StudentBioDataForm: React.FC<StudentBioDataFormProps> = ({ mode, onBack }) => {
  const branding = useSchoolBranding();
  const activeSession = branding?.session || '2026-2027';
  const [meta, setMeta] = useState({ totalStudents: 0, lastAdmNo: 0 });
  const [classes, setClasses] = useState<ClassSection[]>([]);
  const [defineFeeRows, setDefineFeeRows] = useState<any[]>([]);
  const [formOptions, setFormOptions] = useState<any[]>([]);
  const [msg, setMsg] = useState('');
  const [photoPreview, setPhotoPreview] = useState<string>('');
  const [photoBase64, setPhotoBase64] = useState<string>('');
  const photoInputRef = useRef<HTMLInputElement>(null);

  // Welcome message
  const [sendWelcome, setSendWelcome] = useState(false);
  const [welcomeMsg, setWelcomeMsg] = useState('Welcome to our school! Your admission has been confirmed.');
  const [showWelcomeModal, setShowWelcomeModal] = useState(false);
  const [showSubjectsModal, setShowSubjectsModal] = useState(false);
  const [showSiblingModal, setShowSiblingModal] = useState(false);
  const [pendingSiblingMembers, setPendingSiblingMembers] = useState<SiblingCandidate[]>([]);
  const [detectedSiblings, setDetectedSiblings] = useState<any[]>([]);
  const [subjectsText, setSubjectsText] = useState('English, Urdu, Mathematics, Science, Islamiat, Computer');
  const [draftRestoredAt, setDraftRestoredAt] = useState<string | null>(null);
  const draftLoadedRef = useRef(false);

  useEscapeHandler(() => {
    if (showWelcomeModal) { setShowWelcomeModal(false); return true; }
    if (showSubjectsModal) { setShowSubjectsModal(false); return true; }
    if (showSiblingModal) { setShowSiblingModal(false); return true; }
    return false;
  }, [showWelcomeModal, showSubjectsModal, showSiblingModal]);

  // Edit mode search
  const [searchField, setSearchField] = useState('Admission No.');
  const [searchValue, setSearchValue] = useState('');
  const [searchResults, setSearchResults] = useState<any[]>([]);
  const [printStudent, setPrintStudent] = useState<any>(null);
  const [autoSavePrintPdf, setAutoSavePrintPdf] = useState(false);

  const [form, setForm] = useState<any>({
    admission_no: 1,
    adm_class: '',
    class_name: '',
    section: 'A',
    level: 'Primary',
    reg_no: '',
    session: '2026-2027',
    family_no: '',
    medium: 'English',
    group_name: '',
    adm_date: new Date().toISOString().slice(0, 10),
    form_no: '0',
    status: 'Active',
    reference_by: '',
    sponsor_by: '',
    name: '',
    dob: '',
    age: '',
    place_of_birth: '',
    b_form_nic: '',
    blood_group: '',
    gender: 'Male',
    email: '',
    religion: 'Islam',
    caste: '',
    whatsapp_no: '',
    mobile: '',
    address: '',
    home_tel: '',
    hostel_stay: 'No',
    handicap: 'No',
    medical_problem: '',
    father_name: '',
    father_nic: '',
    father_income: '0',
    occupation: '',
    father_office_tel: '',
    father_res_tel: '',
    father_email: '',
    father_employer: '',
    mother_name: '',
    mother_nic: '',
    mother_mobile: '',
    mother_income: '0',
    mother_occ: '',
    mother_office_tel: '',
    mother_res_tel: '',
    mother_email: '',
    mother_employer: '',
    guardian_name: '',
    guardian_nic: '',
    guardian_cell: '',
    guardian_income: '0',
    guardian_occ: '',
    guardian_office_tel: '',
    guardian_res_tel: '',
    guardian_email: '',
    guardian_employer: '',
    emergency_name: '',
    emergency_mobile: '',
    required_docs: DEFAULT_REQUIRED_DOCS,
    monthly_fee: 0,
    discount_subsidy: 0,
    admission_fee: 0,
    annual_charges: 0,
    lab_charges: 0,
    late_fee_fine: 0,
    fee_type: 'Monthly',
  });

  const [prevInsts, setPrevInsts] = useState([emptyInst(), emptyInst(), emptyInst(), emptyInst()]);
  const [siblings, setSiblings] = useState([emptySibling(), emptySibling(), emptySibling(), emptySibling()]);

  const loadInit = async () => {
    const [m, cls, ff, nextAdm, df] = await Promise.all([
      window.api.getStudentMeta(),
      window.api.listClasses(),
      window.api.getFormFields(),
      window.api.nextAdmNo(),
      window.api.getDefineFee(),
    ]);
    setMeta(m);
    setClasses(cls);
    setFormOptions(ff?.rows || []);
    setDefineFeeRows(df?.rows || []);
    if (mode === 'add') {
      const savedDraft = loadDraft<any>(ADD_STUDENT_DRAFT_KEY);
      if (savedDraft?.form && (savedDraft.form.name || savedDraft.form.father_name || savedDraft.form.mobile || savedDraft.form.b_form_nic || savedDraft.form.address)) {
        setForm({ ...savedDraft.form, admission_no: nextAdm });
        if (Array.isArray(savedDraft.prevInsts)) setPrevInsts(savedDraft.prevInsts);
        if (Array.isArray(savedDraft.siblings)) setSiblings(savedDraft.siblings);
        if (savedDraft.photoBase64) {
          setPhotoBase64(savedDraft.photoBase64);
          setPhotoPreview(savedDraft.photoPreview || savedDraft.photoBase64);
        }
        setDraftRestoredAt(savedDraft.savedAt || 'earlier');
        draftLoadedRef.current = true;
        return;
      }
      const defCls = cls[0]?.class_name || 'Prep';
      const dfKey = normalizeClassKey(defCls);
      const matchedDf = (df?.rows || []).find((d: any) => normalizeClassKey(d.class_name) === dfKey);
      setForm((prev: any) => ({
        ...prev,
        admission_no: nextAdm,
        class_name: defCls,
        adm_class: defCls,
        section: cls[0]?.section || 'A',
        ...(matchedDf ? {
          monthly_fee: Number(matchedDf.tuition_fee) || 0,
          discount_subsidy: Math.abs(Number(matchedDf.discount_subsidy) || 0),
          admission_fee: Number(matchedDf.admission_fee) || 0,
          annual_charges: Number(matchedDf.annual_exam_charges) || 0,
          lab_charges: Number(matchedDf.annual_science_charges) || 0,
          late_fee_fine: Number(matchedDf.late_fee_fine) || 0,
        } : {}),
      }));
      draftLoadedRef.current = true;
    }
  };

  useEffect(() => {
    loadInit();
  }, [mode]);

  // Auto-save unsaved Add Student form draft so accidental Esc/close never loses typed data
  useEffect(() => {
    if (mode !== 'add' || !draftLoadedRef.current) return;
    const hasContent = Boolean(
      form.name?.trim() || form.father_name?.trim() || form.mobile?.trim() ||
      form.b_form_nic?.trim() || form.address?.trim() || photoBase64
    );
    if (!hasContent) return;
    saveDraft(ADD_STUDENT_DRAFT_KEY, {
      form,
      prevInsts,
      siblings,
      photoBase64,
      photoPreview,
      savedAt: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
    });
  }, [mode, form, prevInsts, siblings, photoBase64, photoPreview]);

  useEffect(() => {
    if (mode === 'add' && branding?.session) {
      setForm((prev: any) => ({ ...prev, session: branding.session }));
    }
  }, [mode, branding?.session]);

  const discardAddDraft = async () => {
    clearDraft(ADD_STUDENT_DRAFT_KEY);
    setDraftRestoredAt(null);
    setPhotoPreview('');
    setPhotoBase64('');
    setPrevInsts([emptyInst(), emptyInst(), emptyInst(), emptyInst()]);
    setSiblings([emptySibling(), emptySibling(), emptySibling(), emptySibling()]);
    const nextAdm = await window.api.nextAdmNo();
    setForm((prev: any) => ({
      ...prev,
      admission_no: nextAdm,
      session: activeSession,
      name: '', dob: '', age: '', place_of_birth: '', b_form_nic: '',
      whatsapp_no: '', mobile: '', address: '', father_name: '', father_nic: '',
      mother_name: '', guardian_name: '',
    }));
    setMsg('Draft discarded.');
  };

  const uniqueClasses = Array.from(new Set(classes.map((c) => c.class_name))).sort();
  const classSections = Array.from(
    new Set(classes.filter((c) => c.class_name === form.class_name).map((c) => c.section).filter(Boolean))
  );
  const sectionChoices = classSections.length > 0 ? classSections : ['A', 'B', 'C'];

  const optList = (key: string, fallback: string[]) => {
    const vals = formOptions.map((r) => r[key]).filter((v: string) => v && v.trim());
    return vals.length > 0 ? Array.from(new Set(vals)) : fallback;
  };

  // Auto-calculate Age from DOB
  const handleDobChange = (dob: string) => {
    let ageStr = '';
    if (dob) {
      const b = new Date(dob);
      const today = new Date();
      let yrs = today.getFullYear() - b.getFullYear();
      const m = today.getMonth() - b.getMonth();
      if (m < 0 || (m === 0 && today.getDate() < b.getDate())) yrs--;
      if (yrs >= 0 && yrs < 100) ageStr = `${yrs} yrs`;
    }
    setForm((prev: any) => ({ ...prev, dob, age: ageStr }));
  };

  const applyDefineFee = (className: string, rowsOverride?: any[], silent = false) => {
    const sourceRows = rowsOverride || defineFeeRows;
    const key = normalizeClassKey(className);
    const df = sourceRows.find((d) => normalizeClassKey(d.class_name) === key);
    if (!df) {
      if (!silent) setMsg(`No Define Fee template found for "${className}". Check Institution's Account -> Define Fee.`);
      return;
    }
    setForm((prev: any) => ({
      ...prev,
      monthly_fee: Number(df.tuition_fee) || 0,
      discount_subsidy: Math.abs(Number(df.discount_subsidy) || 0),
      admission_fee: Number(df.admission_fee) || 0,
      annual_charges: Number(df.annual_exam_charges) || 0,
      lab_charges: Number(df.annual_science_charges) || 0,
      late_fee_fine: Number(df.late_fee_fine) || 0,
    }));
    if (!silent) setMsg(`Applied Define Fee rates for ${className} (${df.class_name}).`);
  };

  const netTuition = Math.max(0, (Number(form.monthly_fee) || 0) - Math.abs(Number(form.discount_subsidy) || 0));
  const totalFeeBox = Math.max(
    0,
    netTuition +
      (Number(form.admission_fee) || 0) +
      (Number(form.annual_charges) || 0) +
      (Number(form.lab_charges) || 0) +
      (Number(form.late_fee_fine) || 0)
  );

  const populateStudent = (s: any) => {
    setForm({
      ...form,
      ...s,
      father_nic: s.father_nic || s.b_form_nic || '',
      monthly_fee: Number(s.monthly_fee) || 0,
      discount_subsidy: Number(s.discount_subsidy) || 0,
      admission_fee: Number(s.admission_fee) || 0,
      annual_charges: Number(s.annual_charges) || 0,
      lab_charges: Number(s.lab_charges) || 0,
      late_fee_fine: Number(s.late_fee_fine) || 0,
    });
    setPhotoPreview(`/api/photo/${s.admission_no}`);
    setPhotoBase64('');
    try {
      const pi = JSON.parse(s.prev_institutions_json || '[]');
      const padded = [...pi, emptyInst(), emptyInst(), emptyInst(), emptyInst()].slice(0, 4);
      setPrevInsts(padded);
    } catch { setPrevInsts([emptyInst(), emptyInst(), emptyInst(), emptyInst()]); }
    try {
      const sb = JSON.parse(s.siblings_json || '[]');
      const padded = [...sb, emptySibling(), emptySibling(), emptySibling(), emptySibling()].slice(0, 4);
      setSiblings(padded);
    } catch { setSiblings([emptySibling(), emptySibling(), emptySibling(), emptySibling()]); }
  };

  const handlePhotoUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      const dataUrl = String(reader.result || '');
      setPhotoPreview(dataUrl);
      setPhotoBase64(dataUrl);
    };
    reader.readAsDataURL(file);
  };

  const lookupSiblingsByCnicOrFamily = async (nicVal: string, famVal: string) => {
    if (mode !== 'add') return;
    const cleanNic = String(nicVal || '').replace(/[\s-]/g, '').trim();
    const cleanFam = String(famVal || '').trim();
    let matches: any[] = [];
    if (cleanNic.length >= 9) {
      matches = await window.api.findStudentByField({ field: 'Father CNIC', value: cleanNic });
    } else if (cleanFam.length >= 2 && cleanFam !== String(form.admission_no)) {
      matches = await window.api.findStudentByField({ field: 'Family No.', value: cleanFam });
    }
    setDetectedSiblings(Array.isArray(matches) ? matches : []);
  };

  const applyDetectedSiblings = (matches: any[]) => {
    if (!matches.length) return;
    const existingFam = matches.find((m) => m.family_no && String(m.family_no).trim() !== String(m.admission_no))?.family_no;
    const minAdm = Math.min(...matches.map((m) => Number(m.admission_no) || 999999));
    const famNo = existingFam ? String(existingFam).trim() : `FAM-${minAdm}`;
    const first = matches[0];
    setForm((prev: any) => ({
      ...prev,
      family_no: famNo,
      father_name: prev.father_name || first.father_name || '',
      father_nic: prev.father_nic || first.father_nic || '',
      mobile: prev.mobile || first.mobile || '',
      whatsapp_no: prev.whatsapp_no || first.whatsapp_no || first.mobile || '',
      home_tel: prev.home_tel || first.home_tel || '',
      mother_name: prev.mother_name || first.mother_name || '',
      mother_mobile: prev.mother_mobile || first.mother_mobile || '',
      occupation: prev.occupation || first.occupation || '',
      address: prev.address || first.address || '',
      religion: prev.religion || first.religion || '',
      caste: prev.caste || first.caste || '',
    }));
    setPendingSiblingMembers(matches);
    setSiblings((prev) => {
      const filled = matches.slice(0, 4).map((m) => ({
        name: `${m.name} (Adm #${m.admission_no})`,
        class_name: `${m.class_name || ''} ${m.section || ''}`.trim(),
        school: 'Same School',
      }));
      while (filled.length < 4) filled.push(emptySibling());
      return filled;
    });
    setMsg(`Linked ${matches.length} sibling(s) under Family ${famNo} and auto-filled parent details.`);
  };

  const handleSearch = async (e: React.FormEvent) => {
    e.preventDefault();
    const list = await window.api.findStudentByField({ field: searchField, value: searchValue });
    setSearchResults(list);
    if (list.length > 0) populateStudent(list[0]);
    else setMsg('No student matched that search.');
  };

  const handleSaveAndPrintEdit = async () => {
    if (!form.name || !form.admission_no || !form.id) return;
    const payload = {
      ...form,
      net_tuition_fee: netTuition,
      prev_institutions_json: JSON.stringify(prevInsts),
      siblings_json: JSON.stringify(siblings),
    };
    await window.api.updateStudent(payload);
    if (photoBase64) {
      await window.api.saveStudentPhoto({ admission_no: form.admission_no, dataUrl: photoBase64 });
    }
    setMsg(`Updated record for ${form.name} (Adm #${form.admission_no}).`);
    setPrintStudent({ ...payload, photo_path: photoPreview || payload.photo_path || '' });
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!form.name || !form.admission_no) return;
    const payload = {
      ...form,
      net_tuition_fee: netTuition,
      prev_institutions_json: JSON.stringify(prevInsts),
      siblings_json: JSON.stringify(siblings),
    };
    if (mode === 'edit' && form.id) {
      await window.api.updateStudent(payload);
      if (photoBase64) {
        await window.api.saveStudentPhoto({ admission_no: form.admission_no, dataUrl: photoBase64 });
      }
      setMsg(`Updated record for ${form.name} (Adm #${form.admission_no}).`);
    } else {
      await window.api.createStudent(payload);
      if (pendingSiblingMembers.length > 0) {
        const famNo = String(form.family_no || '').trim() || `FAM-${form.admission_no}`;
        const admIds = Array.from(new Set([Number(form.admission_no), ...pendingSiblingMembers.map((m) => Number(m.admission_no))]));
        await window.api.linkFamilySiblings({ family_no: famNo, admission_nos: admIds });
        setPendingSiblingMembers([]);
      }
      if (photoBase64) {
        await window.api.saveStudentPhoto({ admission_no: form.admission_no, dataUrl: photoBase64 });
      }
      if (sendWelcome && (form.whatsapp_no || form.mobile)) {
        const clean = String(form.whatsapp_no || form.mobile).replace(/\D/g, '');
        if (clean) {
          const intl = clean.startsWith('0') ? `92${clean.slice(1)}` : clean;
          const text = encodeURIComponent(`${welcomeMsg}\nStudent: ${form.name} (Adm #${form.admission_no}, Class: ${form.class_name} ${form.section})`);
          window.open(`https://wa.me/${intl}?text=${text}`, '_blank');
        }
      }
      setMsg(`Saved new admission #${form.admission_no} (${form.name}).`);
      clearDraft(ADD_STUDENT_DRAFT_KEY);
      setDraftRestoredAt(null);
      const savedForPrint = { ...payload, photo_path: photoPreview || payload.photo_path || '' };
      const nextAdm = await window.api.nextAdmNo();
      const m = await window.api.getStudentMeta();
      setMeta(m);
      setPhotoPreview('');
      setPhotoBase64('');
      setPrintStudent(savedForPrint);
      setForm((prev: any) => ({
        ...prev,
        admission_no: nextAdm,
        name: '',
        father_name: '',
        father_nic: '',
        b_form_nic: '',
        mobile: '',
        whatsapp_no: '',
      }));
    }
  };

  const handleDelete = async () => {
    if (!form.id) return;
    if (!confirm(`Delete student ${form.name} (Adm #${form.admission_no}) permanently?`)) return;
    await window.api.deleteStudent(form.id);
    setMsg('Student record deleted.');
    setForm((prev: any) => ({ ...prev, id: undefined, name: '' }));
    setSearchResults([]);
  };

  const setInstField = (idx: number, key: string, val: string) => {
    setPrevInsts((prev) =>
      prev.map((row, i) => {
        if (i !== idx) return row;
        const next = { ...row, [key]: val };
        const t = Number(next.t_marks) || 0;
        const o = Number(next.obt_marks) || 0;
        if (t > 0) next.per = ((o / t) * 100).toFixed(1) + '%';
        return next;
      })
    );
  };

  const setSiblingField = (idx: number, key: string, val: string) => {
    setSiblings((prev) => prev.map((row, i) => (i === idx ? { ...row, [key]: val } : row)));
  };

  if (printStudent) {
    return (
      <PrintableAdmissionForm
        mode="filled"
        initialStudent={printStudent}
        autoSavePdf={autoSavePrintPdf}
        onBack={() => {
          setPrintStudent(null);
          setAutoSavePrintPdf(false);
        }}
      />
    );
  }

  return (
    <form onSubmit={handleSave} className="space-y-4 pb-8">
      <input ref={photoInputRef} type="file" accept="image/*" className="hidden" onChange={handlePhotoUpload} />

      {mode === 'add' && draftRestoredAt && (
        <div className="bg-amber-50 border border-amber-300 rounded-xl px-4 py-2 flex flex-wrap items-center justify-between gap-2 text-xs text-amber-900">
          <span>
            <strong>Unsaved Draft Restored</strong> (saved at {draftRestoredAt}) — your typed student details were preserved.
          </span>
          <button
            type="button"
            onClick={discardAddDraft}
            className="px-3 py-1 bg-white hover:bg-red-50 border border-amber-400 rounded-lg font-bold text-red-700"
          >
            Discard Draft
          </button>
        </div>
      )}

      {/* Top Control Bar + Balanced Fee Structure & Photo Card */}
      <div className="bg-white rounded-2xl border border-slate-200 shadow-sm p-4 space-y-4">
        {/* Row 1: Stats / Search on Left, Primary Actions on Right */}
        <div className="flex flex-wrap items-center justify-between gap-3 pb-3 border-b border-slate-100">
          {mode === 'add' ? (
            <>
              <div className="bg-teal-800 text-white rounded-xl px-4 py-2 text-xs flex flex-wrap items-center gap-x-5 gap-y-1.5">
                <div className="flex items-center gap-2">
                  <span className="text-teal-100 font-semibold">Total Students:</span>
                  <strong className="font-mono text-sm">{meta.totalStudents}</strong>
                </div>
                <span className="text-teal-600 hidden sm:inline">|</span>
                <div className="flex items-center gap-2">
                  <span className="text-teal-100 font-semibold">Last Adm No.:</span>
                  <strong className="font-mono text-sm text-amber-300">{meta.lastAdmNo}</strong>
                </div>
                <span className="text-teal-600 hidden sm:inline">|</span>
                <div className="flex items-center gap-2">
                  <label className="flex items-center gap-1.5 cursor-pointer font-semibold">
                    <input type="checkbox" checked={sendWelcome} onChange={(e) => setSendWelcome(e.target.checked)} />
                    Send welcome message
                  </label>
                  <button
                    type="button"
                    onClick={() => setShowWelcomeModal(true)}
                    className="px-2 py-0.5 bg-white text-slate-900 rounded font-bold text-[11px] hover:bg-teal-50"
                  >
                    Edit message
                  </button>
                </div>
              </div>
              <div className="flex items-center gap-2 ml-auto">
                <button type="submit" className="px-5 py-2.5 bg-blue-600 hover:bg-blue-700 text-white rounded-xl text-xs font-bold flex items-center gap-2 shadow-sm">
                  <Plus className="w-4 h-4" /> New Record (Save)
                </button>
                <button type="button" onClick={onBack} className="px-4 py-2.5 border border-slate-300 bg-white hover:bg-slate-50 rounded-xl text-xs font-semibold flex items-center gap-1.5">
                  <ArrowLeft className="w-4 h-4" /> Back
                </button>
              </div>
            </>
          ) : (
            <div className="flex flex-wrap items-center gap-2.5 w-full">
              <select value={searchField} onChange={(e) => setSearchField(e.target.value)} className="px-3 py-2 text-xs font-semibold border border-slate-300 rounded-xl bg-white">
                {['Admission No.', 'Family No.', 'Father CNIC', 'Class', "Father's Name", 'Mobile No.', 'NIC No.', "Student's Name"].map((f) => (
                  <option key={f} value={f}>{f}</option>
                ))}
              </select>
              <input
                type="text"
                value={searchValue}
                onChange={(e) => setSearchValue(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') {
                    e.preventDefault();
                    handleSearch(e as any);
                  }
                }}
                placeholder={`Enter ${searchField}...`}
                className="px-3 py-2 text-xs border border-slate-300 rounded-xl w-56"
              />
              <button type="button" onClick={handleSearch} className="px-4 py-2 bg-blue-600 hover:bg-blue-700 text-white rounded-xl text-xs font-semibold flex items-center gap-1.5">
                <Search className="w-3.5 h-3.5" /> Search
              </button>
              <div className="flex items-center gap-2 ml-auto">
                {form.id && (
                  <>
                    <button type="submit" className="px-4 py-2 bg-emerald-600 hover:bg-emerald-700 text-white rounded-xl text-xs font-semibold">Save Changes</button>
                    <button
                      type="button"
                      onClick={handleSaveAndPrintEdit}
                      className="px-4 py-2 bg-indigo-600 hover:bg-indigo-700 text-white rounded-xl text-xs font-semibold flex items-center gap-1.5"
                    >
                      <Printer className="w-3.5 h-3.5" /> Save &amp; Print Form
                    </button>
                    <button type="button" onClick={handleDelete} className="px-3 py-2 bg-red-50 hover:bg-red-100 text-red-700 rounded-xl text-xs font-semibold flex items-center gap-1"><Trash2 className="w-3.5 h-3.5" /> Delete</button>
                  </>
                )}
                <button type="button" onClick={onBack} className="px-4 py-2 border border-slate-300 bg-white hover:bg-slate-50 rounded-xl text-xs font-semibold flex items-center gap-1.5">
                  <ArrowLeft className="w-4 h-4" /> Back
                </button>
              </div>
            </div>
          )}
        </div>

        {/* Row 2: Full-Width Balanced Fee Structure (Left) + Student Photo (Right) */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-stretch">
          <div className="lg:col-span-9 bg-teal-900/5 border border-teal-700/20 rounded-xl p-3.5 text-xs flex flex-col justify-between gap-3">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <span className="font-bold text-teal-900 text-sm">Fee Structure</span>
                <span className="text-[11px] text-slate-500">Auto-fills from class template or edit manually</span>
              </div>
              <button
                type="button"
                onClick={() => applyDefineFee(form.class_name)}
                className="px-3 py-1 bg-[#a8d82a] hover:bg-[#97c620] text-slate-900 font-bold rounded-lg border border-[#7ea81c] flex items-center gap-1 shadow-sm"
              >
                <DollarSign className="w-3.5 h-3.5" /> Define Fee
              </button>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
              <div>
                <label className="block text-slate-600 font-semibold mb-1">Tuition Fee</label>
                <input type="number" value={form.monthly_fee} onChange={(e) => setForm({ ...form, monthly_fee: Number(e.target.value) })} className="w-full px-2.5 py-1.5 border border-slate-300 rounded-lg text-right bg-white font-mono font-semibold" />
              </div>
              <div>
                <label className="block text-slate-600 font-semibold mb-1">Discount/Subsidy</label>
                <input type="number" value={form.discount_subsidy} onChange={(e) => setForm({ ...form, discount_subsidy: Number(e.target.value) })} className="w-full px-2.5 py-1.5 border border-slate-300 rounded-lg text-right bg-white font-mono font-semibold" />
              </div>
              <div>
                <label className="block text-slate-600 font-semibold mb-1">Admission Fee</label>
                <input type="number" value={form.admission_fee} onChange={(e) => setForm({ ...form, admission_fee: Number(e.target.value) })} className="w-full px-2.5 py-1.5 border border-slate-300 rounded-lg text-right bg-white font-mono font-semibold" />
              </div>
              <div>
                <label className="block text-slate-600 font-semibold mb-1">Annual Exam Charges</label>
                <input type="number" value={form.annual_charges} onChange={(e) => setForm({ ...form, annual_charges: Number(e.target.value) })} className="w-full px-2.5 py-1.5 border border-slate-300 rounded-lg text-right bg-white font-mono font-semibold" />
              </div>
              <div>
                <label className="block text-slate-600 font-semibold mb-1">Annual Science Charges</label>
                <input type="number" value={form.lab_charges} onChange={(e) => setForm({ ...form, lab_charges: Number(e.target.value) })} className="w-full px-2.5 py-1.5 border border-slate-300 rounded-lg text-right bg-white font-mono font-semibold" />
              </div>
              <div>
                <label className="block text-slate-600 font-semibold mb-1">Late Fee Fine</label>
                <input type="number" value={form.late_fee_fine} onChange={(e) => setForm({ ...form, late_fee_fine: Number(e.target.value) })} className="w-full px-2.5 py-1.5 border border-slate-300 rounded-lg text-right bg-white font-mono font-semibold" />
              </div>
            </div>

            <div className="flex items-center justify-between bg-blue-50 border border-blue-200 rounded-lg px-3 py-1.5">
              <span className="text-blue-900 font-extrabold">Total Fee Structure</span>
              <span className="font-mono font-extrabold text-sm text-blue-900">Rs. {totalFeeBox.toLocaleString()}</span>
            </div>
          </div>

          <div className="lg:col-span-3 border border-slate-200 rounded-xl bg-slate-50/70 p-3 flex flex-col items-center justify-center gap-2">
            <div
              onClick={() => photoInputRef.current?.click()}
              className="w-28 h-32 border-2 border-dashed border-slate-400 hover:border-blue-500 rounded-xl bg-white flex flex-col items-center justify-center cursor-pointer overflow-hidden shadow-sm transition"
              title="Click to upload student picture"
            >
              {photoPreview ? (
                <img src={photoPreview} alt="" className="w-full h-full object-cover" onError={() => setPhotoPreview('')} />
              ) : (
                <>
                  <Camera className="w-6 h-6 text-slate-400 mb-1" />
                  <span className="text-[11px] font-semibold text-slate-500 text-center px-2">Add Photo</span>
                </>
              )}
            </div>
            <span className="text-[10px] text-slate-500 font-medium text-center">
              Click box to upload student photo
            </span>
          </div>
        </div>

        {searchResults.length > 1 && (
          <div className="mt-3 flex flex-wrap gap-1.5 pt-2 border-t border-slate-100">
            <span className="text-xs text-slate-500 mr-1">Matches ({searchResults.length}):</span>
            {searchResults.slice(0, 12).map((s) => (
              <button key={s.id} type="button" onClick={() => populateStudent(s)} className={`px-2.5 py-1 rounded-lg text-xs border ${form.id === s.id ? 'bg-blue-600 text-white border-blue-600' : 'bg-slate-50 text-slate-700 border-slate-200'}`}>
                #{s.admission_no} {s.name}
              </button>
            ))}
          </div>
        )}

        {msg && (
          <div className="mt-3 p-2.5 bg-emerald-50 border border-emerald-200 text-emerald-800 text-xs font-semibold rounded-xl flex items-center gap-1.5">
            <Check className="w-4 h-4" /> {msg}
          </div>
        )}
      </div>

      {/* FOR OFFICE USE ONLY */}
      <div className="bg-white rounded-2xl border border-slate-200 shadow-sm p-4 space-y-3">
        <div className="text-xs font-bold uppercase tracking-wider text-slate-700 border-b border-slate-200 pb-1.5">FOR OFFICE USE ONLY</div>
        <div className="grid grid-cols-2 sm:grid-cols-5 gap-3 text-xs">
          <div><label className="block font-semibold text-slate-600 mb-1">Admission No. <span className="text-red-600">*</span></label><input type="number" required disabled={mode === 'edit'} value={form.admission_no} onChange={(e) => setForm({ ...form, admission_no: Number(e.target.value) })} className="w-full px-2.5 py-1.5 border border-slate-300 rounded-lg bg-slate-50 font-mono font-bold" /></div>
          <div>
            <label className="block font-semibold text-slate-600 mb-1">Admitted class</label>
            <select value={form.adm_class || ''} onChange={(e) => setForm({ ...form, adm_class: e.target.value })} className="w-full px-2.5 py-1.5 border border-slate-300 rounded-lg bg-white">
              <option value="">-- Select --</option>
              {form.adm_class && !uniqueClasses.includes(form.adm_class) && (
                <option value={form.adm_class}>{form.adm_class}</option>
              )}
              {uniqueClasses.map((c) => <option key={c} value={c}>{c}</option>)}
            </select>
          </div>
          <div>
            <label className="block font-semibold text-slate-600 mb-1">Current Class <span className="text-red-600">*</span></label>
            <select
              value={form.class_name}
              onChange={(e) => {
                const nextCls = e.target.value;
                setForm((prev: any) => ({ ...prev, class_name: nextCls }));
                if (mode === 'add') applyDefineFee(nextCls, undefined, false);
              }}
              className="w-full px-2.5 py-1.5 border border-slate-300 rounded-lg bg-white"
            >
              {uniqueClasses.map((c) => <option key={c} value={c}>{c}</option>)}
            </select>
          </div>
          <div>
            <label className="block font-semibold text-slate-600 mb-1">Section <span className="text-red-600">*</span></label>
            <select value={form.section} onChange={(e) => setForm({ ...form, section: e.target.value })} className="w-full px-2.5 py-1.5 border border-slate-300 rounded-lg bg-white">
              {sectionChoices.map((sec) => <option key={sec} value={sec}>{sec}</option>)}
            </select>
          </div>
          <div><label className="block font-semibold text-slate-600 mb-1">Level</label><select value={form.level} onChange={(e) => setForm({ ...form, level: e.target.value })} className="w-full px-2.5 py-1.5 border border-slate-300 rounded-lg bg-white">{optList('level_name', ['Montessori', 'Primary', 'Elementary', 'Secondary']).map((v) => <option key={v} value={v}>{v}</option>)}</select></div>

          <div><label className="block font-semibold text-slate-600 mb-1">Reg. No.</label><input type="text" value={form.reg_no} onChange={(e) => setForm({ ...form, reg_no: e.target.value })} className="w-full px-2.5 py-1.5 border border-slate-300 rounded-lg" /></div>
          <div><label className="block font-semibold text-slate-600 mb-1">Session <span className="text-red-600">*</span></label><select value={form.session} onChange={(e) => setForm({ ...form, session: e.target.value })} className="w-full px-2.5 py-1.5 border border-slate-300 rounded-lg bg-white">{Array.from(new Set([activeSession, ...optList('session_name', ['2025-2026', '2026-2027', '2027-2028', '2028-2029'])])).map((v) => <option key={v} value={v}>{v}</option>)}</select></div>
          <div>
            <label className="block font-semibold text-slate-600 mb-1">Family No.</label>
            <div className="flex gap-1.5">
              <input
                type="text"
                value={form.family_no}
                onChange={(e) => {
                  const v = e.target.value;
                  setForm({ ...form, family_no: v });
                  lookupSiblingsByCnicOrFamily(form.father_nic, v);
                }}
                placeholder="e.g. FAM-101"
                className="w-full px-2.5 py-1.5 border border-slate-300 rounded-lg font-mono"
              />
              <button
                type="button"
                onClick={() => setShowSiblingModal(true)}
                className="px-2.5 py-1.5 bg-indigo-50 hover:bg-indigo-100 border border-indigo-300 text-indigo-700 rounded-lg font-bold flex items-center gap-1 shrink-0"
                title="Link Siblings / Family No."
              >
                <Users className="w-3.5 h-3.5" /> Link
              </button>
            </div>
          </div>
          <div><label className="block font-semibold text-slate-600 mb-1">Medium</label><select value={form.medium} onChange={(e) => setForm({ ...form, medium: e.target.value })} className="w-full px-2.5 py-1.5 border border-slate-300 rounded-lg bg-white">{optList('medium', ['English', 'Urdu']).map((v) => <option key={v} value={v}>{v}</option>)}</select></div>
          <div><label className="block font-semibold text-slate-600 mb-1">Group</label><select value={form.group_name} onChange={(e) => setForm({ ...form, group_name: e.target.value })} className="w-full px-2.5 py-1.5 border border-slate-300 rounded-lg bg-white"><option value="">--</option>{optList('group_name', ['Science', 'Arts', 'General', 'Computer Science', 'Biology']).map((v) => <option key={v} value={v}>{v}</option>)}</select></div>

          <div><label className="block font-semibold text-slate-600 mb-1">Date of Admission</label><input type="date" value={form.adm_date} onChange={(e) => setForm({ ...form, adm_date: e.target.value })} className="w-full px-2.5 py-1.5 border border-slate-300 rounded-lg" /></div>
          <div><label className="block font-semibold text-slate-600 mb-1">Form No.</label><input type="text" value={form.form_no} onChange={(e) => setForm({ ...form, form_no: e.target.value })} className="w-full px-2.5 py-1.5 border border-slate-300 rounded-lg" /></div>
          <div><label className="block font-semibold text-slate-600 mb-1">Student's Status</label><select value={form.status} onChange={(e) => setForm({ ...form, status: e.target.value })} className="w-full px-2.5 py-1.5 border border-slate-300 rounded-lg bg-white">{optList('status', ['Active', 'Withdrawn', 'Expelled', 'Terminated', 'Left', 'S O R', 'Inactive']).map((v) => <option key={v} value={v}>{v}</option>)}</select></div>
          <div className="flex items-end">
            <button type="button" onClick={() => setShowSubjectsModal(true)} className="w-full px-3 py-1.5 bg-slate-100 hover:bg-slate-200 border border-slate-300 rounded-lg font-bold text-slate-800">
              Add Subjects
            </button>
          </div>
        </div>
      </div>

      {/* STUDENT'S BIO DATA */}
      <div className="bg-white rounded-2xl border border-slate-200 shadow-sm p-4 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 pb-1.5">
          <span className="text-xs font-bold uppercase tracking-wider text-slate-700">STUDENT'S BIO DATA</span>
          <div className="no-print flex items-center gap-3">
            <button
              type="button"
              onClick={() => {
                setAutoSavePrintPdf(true);
                setPrintStudent({
                  ...form,
                  class_name: form.current_class || form.adm_class || '',
                  prev_institutions_json: JSON.stringify(prevInsts),
                  siblings_json: JSON.stringify(siblings),
                });
              }}
              className="text-xs text-emerald-700 font-semibold hover:underline flex items-center gap-1"
            ><Download className="w-3.5 h-3.5" /> Save PDF</button>
            <button
              type="button"
              onClick={() => {
                setAutoSavePrintPdf(false);
                setPrintStudent({
                  ...form,
                  class_name: form.current_class || form.adm_class || '',
                  prev_institutions_json: JSON.stringify(prevInsts),
                  siblings_json: JSON.stringify(siblings),
                });
              }}
              className="text-xs text-blue-600 font-semibold hover:underline flex items-center gap-1"
            ><Printer className="w-3.5 h-3.5" /> Print Form</button>
          </div>
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-4 gap-3 text-xs">
          <div className="sm:col-span-2"><label className="block font-semibold text-slate-600 mb-1">Reference by</label><input type="text" value={form.reference_by} onChange={(e) => setForm({ ...form, reference_by: e.target.value })} className="w-full px-2.5 py-1.5 border border-slate-300 rounded-lg" /></div>
          <div className="sm:col-span-2"><label className="block font-semibold text-slate-600 mb-1">Sponsor by</label><input type="text" value={form.sponsor_by} onChange={(e) => setForm({ ...form, sponsor_by: e.target.value })} className="w-full px-2.5 py-1.5 border border-slate-300 rounded-lg" /></div>

          <div><label className="block font-semibold text-slate-600 mb-1">Student's Name <span className="text-red-600">*</span></label><input type="text" required value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} className="w-full px-2.5 py-1.5 border border-slate-300 rounded-lg" /></div>
          <div><label className="block font-semibold text-slate-600 mb-1">Date of Birth</label><input type="date" value={form.dob} onChange={(e) => handleDobChange(e.target.value)} className="w-full px-2.5 py-1.5 border border-slate-300 rounded-lg" /></div>
          <div><label className="block font-semibold text-slate-600 mb-1">Age (Auto)</label><input type="text" readOnly value={form.age} className="w-full px-2.5 py-1.5 border border-slate-200 rounded-lg bg-slate-50" /></div>
          <div><label className="block font-semibold text-slate-600 mb-1">Place of Birth</label><input type="text" value={form.place_of_birth} onChange={(e) => setForm({ ...form, place_of_birth: e.target.value })} className="w-full px-2.5 py-1.5 border border-slate-300 rounded-lg" /></div>

          <div><label className="block font-semibold text-slate-600 mb-1">B-Form No.</label><input type="text" value={form.b_form_nic} onChange={(e) => setForm({ ...form, b_form_nic: e.target.value })} className="w-full px-2.5 py-1.5 border border-slate-300 rounded-lg" /></div>
          <div><label className="block font-semibold text-slate-600 mb-1">Blood Group</label><select value={form.blood_group} onChange={(e) => setForm({ ...form, blood_group: e.target.value })} className="w-full px-2.5 py-1.5 border border-slate-300 rounded-lg bg-white"><option value="">--</option>{optList('blood_group', ['A +ve', 'A -ve', 'B +ve', 'B -ve', 'AB +ve', 'AB -ve', 'O +ve', 'O -ve']).map((v) => <option key={v} value={v}>{v}</option>)}</select></div>
          <div><label className="block font-semibold text-slate-600 mb-1">Gender</label><select value={form.gender} onChange={(e) => setForm({ ...form, gender: e.target.value })} className="w-full px-2.5 py-1.5 border border-slate-300 rounded-lg bg-white">{optList('gender', ['Male', 'Female']).map((v) => <option key={v} value={v}>{v}</option>)}</select></div>
          <div><label className="block font-semibold text-slate-600 mb-1">WhatsApp No. <span className="text-red-600">*</span></label><input type="text" value={form.whatsapp_no || form.mobile} onChange={(e) => setForm({ ...form, whatsapp_no: e.target.value, mobile: form.mobile || e.target.value })} className="w-full px-2.5 py-1.5 border border-slate-300 rounded-lg" /></div>

          <div><label className="block font-semibold text-slate-600 mb-1">Religion</label><select value={form.religion} onChange={(e) => setForm({ ...form, religion: e.target.value })} className="w-full px-2.5 py-1.5 border border-slate-300 rounded-lg bg-white">{optList('religion', ['Islam', 'Christian', 'Sikh', 'Hindu', 'Ahmadi']).map((v) => <option key={v} value={v}>{v}</option>)}</select></div>
          <div><label className="block font-semibold text-slate-600 mb-1">Caste</label><input type="text" value={form.caste} onChange={(e) => setForm({ ...form, caste: e.target.value })} className="w-full px-2.5 py-1.5 border border-slate-300 rounded-lg" /></div>
          <div><label className="block font-semibold text-slate-600 mb-1">Home Address</label><input type="text" value={form.address} onChange={(e) => setForm({ ...form, address: e.target.value })} className="w-full px-2.5 py-1.5 border border-slate-300 rounded-lg" /></div>
          <div><label className="block font-semibold text-slate-600 mb-1">Home Tel #</label><input type="text" value={form.home_tel} onChange={(e) => setForm({ ...form, home_tel: e.target.value })} className="w-full px-2.5 py-1.5 border border-slate-300 rounded-lg" /></div>

          <div><label className="block font-semibold text-slate-600 mb-1">Student will stay in Hostel</label><select value={form.hostel_stay} onChange={(e) => setForm({ ...form, hostel_stay: e.target.value })} className="w-full px-2.5 py-1.5 border border-slate-300 rounded-lg bg-white"><option value="No">No</option><option value="Yes">Yes</option></select></div>
          <div><label className="block font-semibold text-slate-600 mb-1">Physical handicaps?</label><select value={form.handicap} onChange={(e) => setForm({ ...form, handicap: e.target.value })} className="w-full px-2.5 py-1.5 border border-slate-300 rounded-lg bg-white"><option value="No">No</option><option value="Yes">Yes</option></select></div>
          <div className="sm:col-span-2"><label className="block font-semibold text-slate-600 mb-1">Medical Problem</label><input type="text" value={form.medical_problem} onChange={(e) => setForm({ ...form, medical_problem: e.target.value })} className="w-full px-2.5 py-1.5 border border-slate-300 rounded-lg" /></div>
        </div>
      </div>

      {/* FATHER'S INFORMATION */}
      <div className="bg-white rounded-2xl border border-slate-200 shadow-sm p-4 space-y-3 text-xs">
        <div className="font-bold uppercase tracking-wider text-slate-700 border-b border-slate-200 pb-1.5">FATHER'S INFORMATION</div>
        {mode === 'add' && detectedSiblings.length > 0 && (
          <div className="px-3 py-2.5 rounded-xl bg-amber-50 border border-amber-300 text-amber-950 flex flex-wrap items-center justify-between gap-2 no-print">
            <div>
              <strong>Existing Sibling(s) Detected ({detectedSiblings.length}):</strong>{' '}
              {detectedSiblings.map((s) => `#${s.admission_no} ${s.name} (${s.class_name})`).join(', ')}
            </div>
            <button
              type="button"
              onClick={() => applyDetectedSiblings(detectedSiblings)}
              className="px-3 py-1 bg-amber-600 hover:bg-amber-700 text-white rounded-lg font-bold"
            >
              Link Sibling &amp; Auto-Fill Family Info
            </button>
          </div>
        )}
        <div className="grid grid-cols-1 sm:grid-cols-4 gap-3">
          <div><label className="block font-semibold text-slate-600 mb-1">Father's Name <span className="text-red-600">*</span></label><input type="text" value={form.father_name} onChange={(e) => setForm({ ...form, father_name: e.target.value })} className="w-full px-2.5 py-1.5 border border-slate-300 rounded-lg" /></div>
          <div>
            <label className="block font-semibold text-slate-600 mb-1">Father's NIC</label>
            <input
              type="text"
              value={form.father_nic}
              onChange={(e) => {
                const v = e.target.value;
                setForm({ ...form, father_nic: v });
                lookupSiblingsByCnicOrFamily(v, form.family_no);
              }}
              placeholder="e.g. 35202-1234567-1"
              className="w-full px-2.5 py-1.5 border border-slate-300 rounded-lg font-mono"
            />
          </div>
          <div><label className="block font-semibold text-slate-600 mb-1">Father's Cell # <span className="text-red-600">*</span></label><input type="text" value={form.mobile} onChange={(e) => setForm({ ...form, mobile: e.target.value })} className="w-full px-2.5 py-1.5 border border-slate-300 rounded-lg" /></div>
          <div><label className="block font-semibold text-slate-600 mb-1">Monthly Pay/Income</label><input type="number" value={form.father_income} onChange={(e) => setForm({ ...form, father_income: e.target.value })} className="w-full px-2.5 py-1.5 border border-slate-300 rounded-lg" /></div>

          <div><label className="block font-semibold text-slate-600 mb-1">F. Occupation <span className="text-red-600">*</span></label><input type="text" value={form.occupation} onChange={(e) => setForm({ ...form, occupation: e.target.value })} className="w-full px-2.5 py-1.5 border border-slate-300 rounded-lg" /></div>
          <div><label className="block font-semibold text-slate-600 mb-1">Office Tel No.</label><input type="text" value={form.father_office_tel} onChange={(e) => setForm({ ...form, father_office_tel: e.target.value })} className="w-full px-2.5 py-1.5 border border-slate-300 rounded-lg" /></div>
          <div><label className="block font-semibold text-slate-600 mb-1">Residence Tel No.</label><input type="text" value={form.father_res_tel} onChange={(e) => setForm({ ...form, father_res_tel: e.target.value })} className="w-full px-2.5 py-1.5 border border-slate-300 rounded-lg" /></div>
          <div><label className="block font-semibold text-slate-600 mb-1">Email</label><input type="email" value={form.father_email} onChange={(e) => setForm({ ...form, father_email: e.target.value })} className="w-full px-2.5 py-1.5 border border-slate-300 rounded-lg" /></div>

          <div className="sm:col-span-4"><label className="block font-semibold text-slate-600 mb-1">Name / Address of Business / Employer</label><input type="text" value={form.father_employer} onChange={(e) => setForm({ ...form, father_employer: e.target.value })} className="w-full px-2.5 py-1.5 border border-slate-300 rounded-lg" /></div>
        </div>
      </div>

      {/* MOTHER'S INFORMATION */}
      <div className="bg-white rounded-2xl border border-slate-200 shadow-sm p-4 space-y-3 text-xs">
        <div className="font-bold uppercase tracking-wider text-slate-700 border-b border-slate-200 pb-1.5">MOTHER'S INFORMATION</div>
        <div className="grid grid-cols-1 sm:grid-cols-4 gap-3">
          <div><label className="block font-semibold text-slate-600 mb-1">Mother's Name</label><input type="text" value={form.mother_name} onChange={(e) => setForm({ ...form, mother_name: e.target.value })} className="w-full px-2.5 py-1.5 border border-slate-300 rounded-lg" /></div>
          <div><label className="block font-semibold text-slate-600 mb-1">Mother's NIC</label><input type="text" value={form.mother_nic} onChange={(e) => setForm({ ...form, mother_nic: e.target.value })} className="w-full px-2.5 py-1.5 border border-slate-300 rounded-lg" /></div>
          <div><label className="block font-semibold text-slate-600 mb-1">Mother's Cell #</label><input type="text" value={form.mother_mobile} onChange={(e) => setForm({ ...form, mother_mobile: e.target.value })} className="w-full px-2.5 py-1.5 border border-slate-300 rounded-lg" /></div>
          <div><label className="block font-semibold text-slate-600 mb-1">Monthly Pay/Income</label><input type="number" value={form.mother_income} onChange={(e) => setForm({ ...form, mother_income: e.target.value })} className="w-full px-2.5 py-1.5 border border-slate-300 rounded-lg" /></div>

          <div><label className="block font-semibold text-slate-600 mb-1">M. Occupation</label><input type="text" value={form.mother_occ} onChange={(e) => setForm({ ...form, mother_occ: e.target.value })} className="w-full px-2.5 py-1.5 border border-slate-300 rounded-lg" /></div>
          <div><label className="block font-semibold text-slate-600 mb-1">Office Tel No.</label><input type="text" value={form.mother_office_tel} onChange={(e) => setForm({ ...form, mother_office_tel: e.target.value })} className="w-full px-2.5 py-1.5 border border-slate-300 rounded-lg" /></div>
          <div><label className="block font-semibold text-slate-600 mb-1">Residence Tel No.</label><input type="text" value={form.mother_res_tel} onChange={(e) => setForm({ ...form, mother_res_tel: e.target.value })} className="w-full px-2.5 py-1.5 border border-slate-300 rounded-lg" /></div>
          <div><label className="block font-semibold text-slate-600 mb-1">Email</label><input type="email" value={form.mother_email} onChange={(e) => setForm({ ...form, mother_email: e.target.value })} className="w-full px-2.5 py-1.5 border border-slate-300 rounded-lg" /></div>

          <div className="sm:col-span-4"><label className="block font-semibold text-slate-600 mb-1">Name / Address of Business / Employer</label><input type="text" value={form.mother_employer} onChange={(e) => setForm({ ...form, mother_employer: e.target.value })} className="w-full px-2.5 py-1.5 border border-slate-300 rounded-lg" /></div>
        </div>
      </div>

      {/* GUARDIAN'S INFORMATION */}
      <div className="bg-white rounded-2xl border border-slate-200 shadow-sm p-4 space-y-3 text-xs">
        <div className="font-bold uppercase tracking-wider text-slate-700 border-b border-slate-200 pb-1.5">GUARDIAN'S INFORMATION</div>
        <div className="grid grid-cols-1 sm:grid-cols-4 gap-3">
          <div><label className="block font-semibold text-slate-600 mb-1">Guardian's Name</label><input type="text" value={form.guardian_name} onChange={(e) => setForm({ ...form, guardian_name: e.target.value })} className="w-full px-2.5 py-1.5 border border-slate-300 rounded-lg" /></div>
          <div><label className="block font-semibold text-slate-600 mb-1">Guardian's NIC</label><input type="text" value={form.guardian_nic} onChange={(e) => setForm({ ...form, guardian_nic: e.target.value })} className="w-full px-2.5 py-1.5 border border-slate-300 rounded-lg" /></div>
          <div><label className="block font-semibold text-slate-600 mb-1">Cell #</label><input type="text" value={form.guardian_cell} onChange={(e) => setForm({ ...form, guardian_cell: e.target.value })} className="w-full px-2.5 py-1.5 border border-slate-300 rounded-lg" /></div>
          <div><label className="block font-semibold text-slate-600 mb-1">Monthly Pay/Income</label><input type="number" value={form.guardian_income} onChange={(e) => setForm({ ...form, guardian_income: e.target.value })} className="w-full px-2.5 py-1.5 border border-slate-300 rounded-lg" /></div>

          <div><label className="block font-semibold text-slate-600 mb-1">G. Occupation</label><input type="text" value={form.guardian_occ} onChange={(e) => setForm({ ...form, guardian_occ: e.target.value })} className="w-full px-2.5 py-1.5 border border-slate-300 rounded-lg" /></div>
          <div><label className="block font-semibold text-slate-600 mb-1">Office Tel No.</label><input type="text" value={form.guardian_office_tel} onChange={(e) => setForm({ ...form, guardian_office_tel: e.target.value })} className="w-full px-2.5 py-1.5 border border-slate-300 rounded-lg" /></div>
          <div><label className="block font-semibold text-slate-600 mb-1">Residence Tel No.</label><input type="text" value={form.guardian_res_tel} onChange={(e) => setForm({ ...form, guardian_res_tel: e.target.value })} className="w-full px-2.5 py-1.5 border border-slate-300 rounded-lg" /></div>
          <div><label className="block font-semibold text-slate-600 mb-1">Email</label><input type="email" value={form.guardian_email} onChange={(e) => setForm({ ...form, guardian_email: e.target.value })} className="w-full px-2.5 py-1.5 border border-slate-300 rounded-lg" /></div>

          <div className="sm:col-span-4"><label className="block font-semibold text-slate-600 mb-1">Name / Address of Business / Employer</label><input type="text" value={form.guardian_employer} onChange={(e) => setForm({ ...form, guardian_employer: e.target.value })} className="w-full px-2.5 py-1.5 border border-slate-300 rounded-lg" /></div>
        </div>
      </div>

      {/* EMERGENCY & PREVIOUS INSTITUTIONS */}
      <div className="bg-white rounded-2xl border border-slate-200 shadow-sm p-4 space-y-3 text-xs">
        <div className="font-bold uppercase tracking-wider text-slate-700 border-b border-slate-200 pb-1.5">EMERGENCY CONTACT NUMBER (if parents or guardian is unable to be reached)</div>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div><label className="block font-semibold text-slate-600 mb-1">Emergency Contact Person's Name</label><input type="text" value={form.emergency_name} onChange={(e) => setForm({ ...form, emergency_name: e.target.value })} className="w-full px-2.5 py-1.5 border border-slate-300 rounded-lg" /></div>
          <div><label className="block font-semibold text-slate-600 mb-1">Emergency Contact Person's Mobile No.</label><input type="text" value={form.emergency_mobile} onChange={(e) => setForm({ ...form, emergency_mobile: e.target.value })} className="w-full px-2.5 py-1.5 border border-slate-300 rounded-lg" /></div>
        </div>

        <div className="font-bold uppercase tracking-wider text-slate-700 border-b border-slate-200 pb-1.5 pt-2">PREVIOUS INSTITUTIONS</div>
        <div className="overflow-x-auto">
          <table className="w-full border border-slate-200 text-left">
            <thead className="bg-slate-50 text-slate-600">
              <tr>
                <th className="p-2 border-b">Education</th><th className="p-2 border-b">Admission No.</th><th className="p-2 border-b">Year</th><th className="p-2 border-b">Board/Institutions</th><th className="p-2 border-b">Grade</th><th className="p-2 border-b">T.Marks</th><th className="p-2 border-b">Obtained Marks</th><th className="p-2 border-b">Per%</th>
              </tr>
            </thead>
            <tbody>
              {prevInsts.map((row, idx) => (
                <tr key={idx} className="border-b border-slate-100">
                  <td className="p-1"><input value={row.education} onChange={(e) => setInstField(idx, 'education', e.target.value)} className="w-full px-2 py-1 border rounded" /></td>
                  <td className="p-1"><input value={row.adm_no} onChange={(e) => setInstField(idx, 'adm_no', e.target.value)} className="w-20 px-2 py-1 border rounded" /></td>
                  <td className="p-1"><input value={row.year} onChange={(e) => setInstField(idx, 'year', e.target.value)} className="w-16 px-2 py-1 border rounded" /></td>
                  <td className="p-1"><input value={row.board} onChange={(e) => setInstField(idx, 'board', e.target.value)} className="w-full px-2 py-1 border rounded" /></td>
                  <td className="p-1"><input value={row.grade || ''} onChange={(e) => setInstField(idx, 'grade', e.target.value)} className="w-16 px-2 py-1 border rounded" /></td>
                  <td className="p-1"><input type="number" value={row.t_marks} onChange={(e) => setInstField(idx, 't_marks', e.target.value)} className="w-20 px-2 py-1 border rounded" /></td>
                  <td className="p-1"><input type="number" value={row.obt_marks} onChange={(e) => setInstField(idx, 'obt_marks', e.target.value)} className="w-20 px-2 py-1 border rounded" /></td>
                  <td className="p-1 font-mono font-bold text-blue-700 px-2">{row.per || '-'}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {/* BROTHER/SISTER STUDYING & REQUIRED DOCUMENTS */}
      <div className="bg-white rounded-2xl border border-slate-200 shadow-sm p-4 space-y-3 text-xs">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 pb-1.5">
          <div className="font-bold uppercase tracking-wider text-slate-700">BROTHER/SISTER STUDYING</div>
          <div className="flex items-center gap-2 no-print">
            {form.family_no && (
              <span className="px-2 py-0.5 rounded bg-indigo-50 border border-indigo-200 text-indigo-700 font-mono font-bold">
                Family: {form.family_no}
              </span>
            )}
            <button
              type="button"
              onClick={() => setShowSiblingModal(true)}
              className="px-2.5 py-1 bg-indigo-600 hover:bg-indigo-700 text-white rounded-lg font-bold flex items-center gap-1"
            >
              <Users className="w-3.5 h-3.5" /> Link Enrolled Siblings
            </button>
          </div>
        </div>
        {pendingSiblingMembers.length > 0 && (
          <div className="px-3 py-2 rounded-xl bg-indigo-50 border border-indigo-200 text-indigo-900 flex flex-wrap items-center gap-2 no-print">
            <span className="font-bold">Linked Siblings ({pendingSiblingMembers.length}):</span>
            {pendingSiblingMembers.map((m) => (
              <span key={m.admission_no} className="px-2 py-0.5 rounded bg-white border border-indigo-200 font-semibold">
                #{m.admission_no} {m.name} ({m.class_name})
              </span>
            ))}
          </div>
        )}
        <div className="overflow-x-auto">
          <table className="w-full border border-slate-200 text-left">
            <thead className="bg-slate-50 text-slate-600">
              <tr>
                <th className="p-2 border-b">Student's Name</th><th className="p-2 border-b w-40">Class</th><th className="p-2 border-b">School's Name</th>
              </tr>
            </thead>
            <tbody>
              {siblings.map((row, idx) => (
                <tr key={idx} className="border-b border-slate-100">
                  <td className="p-1"><input value={row.name} onChange={(e) => setSiblingField(idx, 'name', e.target.value)} className="w-full px-2 py-1 border rounded" /></td>
                  <td className="p-1"><input value={row.class_name} onChange={(e) => setSiblingField(idx, 'class_name', e.target.value)} className="w-full px-2 py-1 border rounded" /></td>
                  <td className="p-1"><input value={row.school} onChange={(e) => setSiblingField(idx, 'school', e.target.value)} className="w-full px-2 py-1 border rounded" /></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        <div className="pt-2">
          <label className="block font-bold text-slate-700 mb-1">Required Documents at the time of Registration:</label>
          <textarea
            rows={4}
            value={form.required_docs}
            onChange={(e) => setForm({ ...form, required_docs: e.target.value })}
            className="w-full px-3 py-2 border border-slate-300 rounded-xl font-medium"
          />
        </div>
      </div>

      <SiblingLinkerModal
        isOpen={showSiblingModal}
        onClose={() => setShowSiblingModal(false)}
        isNewStudent={mode === 'add' || !form.id}
        targetStudent={{
          admission_no: Number(form.admission_no || 0),
          name: form.name,
          class_name: form.current_class || form.class_name,
          section: form.section,
          father_name: form.father_name,
          father_nic: form.father_nic,
          b_form_nic: form.b_form_nic,
          mobile: form.mobile,
          family_no: form.family_no,
        }}
        onLinked={({ family_no, members }) => {
          const others = members.filter((m) => Number(m.admission_no) !== Number(form.admission_no));
          const first = others[0];
          setForm((prev: any) => ({
            ...prev,
            family_no,
            ...(first && mode === 'add'
              ? {
                  father_name: prev.father_name || first.father_name || '',
                  father_nic: prev.father_nic || first.father_nic || '',
                  mother_name: prev.mother_name || first.mother_name || '',
                  mobile: prev.mobile || first.mobile || '',
                  whatsapp_no: prev.whatsapp_no || first.whatsapp_no || first.mobile || '',
                  home_tel: prev.home_tel || first.home_tel || '',
                  mother_mobile: prev.mother_mobile || first.mother_mobile || '',
                  occupation: prev.occupation || first.occupation || '',
                  address: prev.address || first.address || '',
                  religion: prev.religion || first.religion || '',
                  caste: prev.caste || first.caste || '',
                }
              : {}),
          }));
          setPendingSiblingMembers(others);
          if (others.length > 0) {
            setSiblings(() => {
              const filled = others.slice(0, 4).map((m) => ({
                name: `${m.name} (Adm #${m.admission_no})`,
                class_name: `${m.class_name || ''} ${m.section || ''}`.trim(),
                school: 'Same School',
              }));
              while (filled.length < 4) filled.push(emptySibling());
              return filled;
            });
          }
          setMsg(`Linked ${members.length} sibling(s) under Family ${family_no} & auto-filled parent details only.`);
        }}
      />

      {/* Welcome Message Modal */}
      {showWelcomeModal && (
        <div className="fixed inset-0 bg-slate-900/50 flex items-center justify-center z-50 p-4">
          <div className="bg-white rounded-2xl border border-slate-200 shadow-xl w-full max-w-md p-4 space-y-3 text-xs">
            <div className="flex items-center justify-between border-b pb-2">
              <span className="font-bold text-sm flex items-center gap-1.5"><MessageSquare className="w-4 h-4 text-teal-700" /> Edit Welcome Message</span>
              <button type="button" onClick={() => setShowWelcomeModal(false)}><X className="w-4 h-4" /></button>
            </div>
            <textarea rows={4} value={welcomeMsg} onChange={(e) => setWelcomeMsg(e.target.value)} className="w-full p-2.5 border rounded-xl" />
            <button type="button" onClick={() => setShowWelcomeModal(false)} className="w-full py-2 bg-blue-600 text-white rounded-xl font-bold">Done</button>
          </div>
        </div>
      )}

      {/* Add Subjects Modal */}
      {showSubjectsModal && (
        <div className="fixed inset-0 bg-slate-900/50 flex items-center justify-center z-50 p-4">
          <div className="bg-white rounded-2xl border border-slate-200 shadow-xl w-full max-w-md p-4 space-y-3 text-xs">
            <div className="flex items-center justify-between border-b pb-2">
              <span className="font-bold text-sm">Add Subjects ({form.class_name})</span>
              <button type="button" onClick={() => setShowSubjectsModal(false)}><X className="w-4 h-4" /></button>
            </div>
            <textarea rows={4} value={subjectsText} onChange={(e) => setSubjectsText(e.target.value)} className="w-full p-2.5 border rounded-xl" />
            <button type="button" onClick={() => { setForm({ ...form, group_name: form.group_name || 'General' }); setShowSubjectsModal(false); }} className="w-full py-2 bg-blue-600 text-white rounded-xl font-bold">Save Subjects</button>
          </div>
        </div>
      )}
    </form>
  );
};

import React, { useEffect, useState } from 'react';
import {
  Search,
  UserPlus,
  Edit2,
  Trash2,
  Phone,
  MapPin,
  X,
  User,
  Users,
  Sparkles,
} from 'lucide-react';
import { ClassSection, Student } from '../types';
import { buildStudentDocTitle, printWithTitle } from '../utils/printTitle';
import { SiblingLinkerModal } from '../components/SiblingLinkerModal';

export const Students: React.FC = () => {
  const [students, setStudents] = useState<Student[]>([]);
  const [classes, setClasses] = useState<ClassSection[]>([]);
  const [search, setSearch] = useState('');
  const [classFilter, setClassFilter] = useState('All');
  const [statusFilter, setStatusFilter] = useState('Active');
  const [selected, setSelected] = useState<Student | null>(null);
  const [modalOpen, setModalOpen] = useState(false);
  const [idCardOpen, setIdCardOpen] = useState(false);
  const [editing, setEditing] = useState<Partial<Student>>({});
  const [siblingTarget, setSiblingTarget] = useState<Student | null>(null);
  const [autoLinkMsg, setAutoLinkMsg] = useState('');

  const loadData = async () => {
    const [list, clsList] = await Promise.all([
      window.api.listStudents({ search, class_name: classFilter, status: statusFilter }),
      window.api.listClasses(),
    ]);
    setStudents(list);
    setClasses(clsList);
  };

  useEffect(() => {
    loadData();
  }, [search, classFilter, statusFilter]);

  const uniqueClasses = Array.from(new Set(classes.map((c) => c.class_name))).sort();

  const openCreate = async () => {
    const nextAdmNo = await window.api.nextAdmNo();
    setEditing({
      admission_no: nextAdmNo,
      sr_no: nextAdmNo,
      name: '',
      father_name: '',
      mother_name: '',
      class_name: uniqueClasses[0] || 'Prep',
      section: 'A',
      gender: 'Male',
      dob: '',
      adm_date: new Date().toISOString().slice(0, 10),
      b_form_nic: '',
      mobile: '',
      address: '',
      occupation: '',
      religion: 'Islam',
      medium: 'English',
      status: 'Active',
      monthly_fee: 2500,
    });
    setModalOpen(true);
  };

  const openEdit = (s: Student) => {
    setEditing({ ...s });
    setModalOpen(true);
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editing.name || !editing.admission_no) return;
    if (editing.id) {
      await window.api.updateStudent(editing);
    } else {
      await window.api.createStudent(editing);
    }
    setModalOpen(false);
    setSelected(null);
    loadData();
  };

  const handleDelete = async (id: number) => {
    if (!confirm('Delete this student record permanently?')) return;
    await window.api.deleteStudent(id);
    if (selected?.id === id) setSelected(null);
    loadData();
  };

  return (
    <div className="space-y-4 h-full flex flex-col">
      {/* Header & Controls */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold text-slate-900">Students & Admissions</h1>
          <p className="text-xs text-slate-500">Showing {students.length} records</p>
        </div>
        <div className="flex items-center gap-2">
          <button
            onClick={async () => {
              const res = await window.api.autoLinkSiblings();
              setAutoLinkMsg(`Auto-linked ${res.groupsLinked} sibling group(s) (${res.studentsUpdated} students).`);
              loadData();
            }}
            className="px-3.5 py-2 bg-amber-50 hover:bg-amber-100 border border-amber-300 text-amber-900 rounded-xl text-sm font-medium flex items-center gap-2 shadow-sm"
            title="Scan all active students and group siblings by Father NIC or Father Name + Mobile"
          >
            <Sparkles className="w-4 h-4 text-amber-600" /> Auto-Link Siblings
          </button>
          <button
            onClick={openCreate}
            className="px-4 py-2 bg-blue-600 hover:bg-blue-700 text-white rounded-xl text-sm font-medium flex items-center gap-2 shadow-sm"
          >
            <UserPlus className="w-4 h-4" /> New Admission
          </button>
        </div>
      </div>

      {autoLinkMsg && (
        <div className="px-4 py-2 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-800 text-xs font-semibold flex items-center justify-between">
          <span>{autoLinkMsg}</span>
          <button onClick={() => setAutoLinkMsg('')} className="text-emerald-700 hover:text-emerald-900"><X className="w-3.5 h-3.5" /></button>
        </div>
      )}

      {/* Filters */}
      <div className="bg-white p-3.5 rounded-2xl border border-slate-200 shadow-sm flex flex-wrap gap-3 items-center">
        <div className="relative flex-1 min-w-[220px]">
          <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            placeholder="Search by Name, Father Name, Adm #, or Mobile..."
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            className="w-full pl-9 pr-3 py-2 text-sm border border-slate-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-blue-500"
          />
        </div>
        <select
          value={classFilter}
          onChange={(e) => setClassFilter(e.target.value)}
          className="px-3 py-2 text-sm border border-slate-200 rounded-xl bg-white"
        >
          <option value="All">All Classes</option>
          {uniqueClasses.map((c) => (
            <option key={c} value={c}>{c}</option>
          ))}
        </select>
        <select
          value={statusFilter}
          onChange={(e) => setStatusFilter(e.target.value)}
          className="px-3 py-2 text-sm border border-slate-200 rounded-xl bg-white"
        >
          <option value="All">All Status</option>
          <option value="Active">Active</option>
          <option value="Left">Left</option>
          <option value="Passout">Passout</option>
        </select>
      </div>

      {/* Table + Detail Split */}
      <div className="flex-1 grid grid-cols-1 lg:grid-cols-3 gap-4 min-h-0">
        <div className={`bg-white rounded-2xl border border-slate-200 shadow-sm overflow-hidden flex flex-col ${selected ? 'lg:col-span-2' : 'lg:col-span-3'}`}>
          <div className="overflow-auto flex-1">
            <table className="w-full text-sm text-left">
              <thead className="text-xs text-slate-500 uppercase bg-slate-50 border-b border-slate-200 sticky top-0">
                <tr>
                  <th className="py-3 px-4">Adm #</th>
                  <th className="py-3 px-4">Student Name</th>
                  <th className="py-3 px-4">Father Name</th>
                  <th className="py-3 px-4">Class / Sec</th>
                  <th className="py-3 px-4">Mobile</th>
                  <th className="py-3 px-4">Status</th>
                  <th className="py-3 px-4 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {students.map((s) => (
                  <tr
                    key={s.id}
                    onClick={() => setSelected(s)}
                    className={`cursor-pointer hover:bg-blue-50/50 transition ${selected?.id === s.id ? 'bg-blue-50' : ''}`}
                  >
                    <td className="py-2.5 px-4 font-mono text-xs font-semibold text-blue-700">{s.admission_no}</td>
                    <td className="py-2.5 px-4 font-medium text-slate-900">{s.name}</td>
                    <td className="py-2.5 px-4 text-slate-600">{s.father_name}</td>
                    <td className="py-2.5 px-4 text-slate-700">{s.class_name} ({s.section})</td>
                    <td className="py-2.5 px-4 text-slate-500 text-xs">{s.mobile || s.home_tel || '-'}</td>
                    <td className="py-2.5 px-4">
                      <span className={`px-2 py-0.5 text-xs rounded-full font-medium ${s.status === 'Active' ? 'bg-emerald-50 text-emerald-700' : 'bg-slate-100 text-slate-600'}`}>
                        {s.status}
                      </span>
                    </td>
                    <td className="py-2.5 px-4 text-right whitespace-nowrap" onClick={(e) => e.stopPropagation()}>
                      <button
                        onClick={() => setSiblingTarget(s)}
                        className="p-1.5 text-slate-500 hover:text-indigo-600 rounded-lg hover:bg-indigo-50"
                        title="Link Siblings / Family"
                      >
                        <Users className="w-3.5 h-3.5" />
                      </button>
                      <button onClick={() => openEdit(s)} className="p-1.5 text-slate-500 hover:text-blue-600 rounded-lg hover:bg-blue-50 ml-1">
                        <Edit2 className="w-3.5 h-3.5" />
                      </button>
                      <button onClick={() => handleDelete(s.id)} className="p-1.5 text-slate-500 hover:text-red-600 rounded-lg hover:bg-red-50 ml-1">
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </td>
                  </tr>
                ))}
                {students.length === 0 && (
                  <tr>
                    <td colSpan={7} className="py-12 text-center text-slate-400">No students match your search.</td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </div>

        {/* Profile Drawer */}
        {selected && (
          <div className="bg-white rounded-2xl border border-slate-200 shadow-sm p-5 overflow-auto">
            <div className="flex items-start justify-between mb-4">
              <div className="flex items-center gap-3">
                {selected.photo_path ? (
                  <img
                    src={`local-photo://${selected.photo_path}`}
                    alt={selected.name}
                    className="w-14 h-14 rounded-xl object-cover border border-slate-200"
                    onError={(e) => { (e.target as HTMLImageElement).style.display = 'none'; }}
                  />
                ) : (
                  <div className="w-14 h-14 rounded-xl bg-blue-50 text-blue-600 flex items-center justify-center">
                    <User className="w-7 h-7" />
                  </div>
                )}
                <div>
                  <h3 className="font-bold text-slate-900">{selected.name}</h3>
                  <p className="text-xs text-slate-500">Adm #{selected.admission_no} &bull; {selected.class_name} ({selected.section})</p>
                </div>
              </div>
              <button onClick={() => setSelected(null)} className="text-slate-400 hover:text-slate-600">
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="space-y-2.5 text-xs border-t border-slate-100 pt-4">
              <div className="flex justify-between"><span className="text-slate-500">Father Name</span><span className="font-medium text-slate-800">{selected.father_name || '-'}</span></div>
              <div className="flex justify-between"><span className="text-slate-500">Mother Name</span><span className="font-medium text-slate-800">{selected.mother_name || '-'}</span></div>
              <div className="flex justify-between"><span className="text-slate-500">Gender</span><span className="font-medium text-slate-800">{selected.gender || '-'}</span></div>
              <div className="flex justify-between"><span className="text-slate-500">Date of Birth</span><span className="font-medium text-slate-800">{selected.dob || '-'}</span></div>
              <div className="flex justify-between"><span className="text-slate-500">Admission Date</span><span className="font-medium text-slate-800">{selected.adm_date || '-'}</span></div>
              <div className="flex justify-between"><span className="text-slate-500">B-Form / CNIC</span><span className="font-medium text-slate-800 font-mono">{selected.b_form_nic || '-'}</span></div>
              <div className="flex justify-between"><span className="text-slate-500">Father Occupation</span><span className="font-medium text-slate-800">{selected.occupation || '-'}</span></div>
              <div className="flex justify-between"><span className="text-slate-500">Medium / Religion</span><span className="font-medium text-slate-800">{selected.medium} / {selected.religion || '-'}</span></div>
              <div className="flex justify-between"><span className="text-slate-500">Monthly Fee</span><span className="font-semibold text-emerald-600">PKR {Number(selected.monthly_fee || 0).toLocaleString()}</span></div>
              <div className="flex justify-between"><span className="text-slate-500">Family No.</span><span className="font-mono font-semibold text-indigo-700">{selected.family_no || '-'}</span></div>
            </div>

            <div className="mt-4 pt-4 border-t border-slate-100 space-y-2 text-xs text-slate-600">
              <div className="flex items-center gap-2"><Phone className="w-3.5 h-3.5 text-slate-400" /> {selected.mobile || selected.home_tel || 'No phone'}</div>
              <div className="flex items-start gap-2"><MapPin className="w-3.5 h-3.5 text-slate-400 mt-0.5 shrink-0" /> <span>{selected.address || 'No address recorded'}</span></div>
            </div>

            <div className="mt-5 flex gap-2">
              <button
                onClick={() => openEdit(selected)}
                className="flex-1 py-2 bg-slate-900 hover:bg-slate-800 text-white rounded-xl text-xs font-medium"
              >
                Edit Profile
              </button>
              <button
                onClick={() => setSiblingTarget(selected)}
                className="flex-1 py-2 bg-indigo-600 hover:bg-indigo-700 text-white rounded-xl text-xs font-medium"
              >
                Siblings
              </button>
              <button
                onClick={() => setIdCardOpen(true)}
                className="flex-1 py-2 bg-blue-600 hover:bg-blue-700 text-white rounded-xl text-xs font-medium"
              >
                Print ID Card
              </button>
            </div>
          </div>
        )}
      </div>

      {/* Printable Student ID Card Modal */}
      {idCardOpen && selected && (
        <div className="fixed inset-0 bg-slate-900/60 flex items-center justify-center z-50 p-4 print:static print:bg-white print:p-0">
          <div className="bg-white rounded-2xl shadow-2xl p-6 w-full max-w-sm space-y-4 print:shadow-none print:p-0">
            <div className="flex justify-between items-center no-print">
              <h3 className="font-bold text-slate-900 text-sm">Student ID Card Preview</h3>
              <button onClick={() => setIdCardOpen(false)} className="text-slate-400 hover:text-slate-600"><X className="w-4 h-4" /></button>
            </div>
            <div className="border-2 border-blue-900 rounded-xl overflow-hidden bg-white shadow-sm">
              <div className="bg-blue-900 text-white p-3 text-center">
                <div className="text-xs font-bold tracking-wider uppercase">Native Public High School</div>
                <div className="text-[10px] text-blue-200">Session 2026-2027 &bull; Student Identity Card</div>
              </div>
              <div className="p-4 flex gap-3 items-center">
                {selected.photo_path ? (
                  <img
                    src={`local-photo://${selected.photo_path}`}
                    alt={selected.name}
                    className="w-20 h-24 rounded-lg object-cover border border-slate-300 shrink-0"
                    onError={(e) => { (e.target as HTMLImageElement).style.display = 'none'; }}
                  />
                ) : (
                  <div className="w-20 h-24 rounded-lg bg-slate-100 flex items-center justify-center text-slate-400 shrink-0">
                    <User className="w-8 h-8" />
                  </div>
                )}
                <div className="text-xs space-y-1">
                  <div className="font-bold text-slate-900 text-sm">{selected.name}</div>
                  <div className="text-slate-600">S/O: {selected.father_name}</div>
                  <div className="text-slate-700 font-semibold">Class: {selected.class_name} ({selected.section})</div>
                  <div className="font-mono text-blue-700 font-bold">Adm #: {selected.admission_no}</div>
                  <div className="text-[11px] text-slate-500">Ph: {selected.mobile || selected.home_tel || '-'}</div>
                </div>
              </div>
              <div className="bg-slate-50 px-4 py-2 border-t border-slate-200 flex justify-between items-center text-[10px] text-slate-500">
                <span>Ph: 04236303206</span>
                <span className="font-semibold text-slate-800">Principal: Shazia Mohsin</span>
              </div>
            </div>
            <div className="flex gap-2 no-print">
              <button onClick={() => setIdCardOpen(false)} className="flex-1 py-2 text-xs text-slate-600 bg-slate-100 rounded-xl">Close</button>
              <button onClick={() => printWithTitle(buildStudentDocTitle(selected, 'Student ID Card'))} className="flex-1 py-2 text-xs font-semibold text-white bg-blue-600 hover:bg-blue-700 rounded-xl">Print ID Card</button>
            </div>
          </div>
        </div>
      )}

      {/* Add/Edit Modal */}
      {modalOpen && (
        <div className="fixed inset-0 bg-slate-900/50 flex items-center justify-center z-50 p-4">
          <div className="bg-white rounded-2xl shadow-xl w-full max-w-2xl max-h-[90vh] flex flex-col">
            <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between">
              <h2 className="font-bold text-slate-900">{editing.id ? 'Edit Student' : 'New Student Admission'}</h2>
              <button onClick={() => setModalOpen(false)} className="text-slate-400 hover:text-slate-600"><X className="w-5 h-5" /></button>
            </div>
            <form onSubmit={handleSave} className="p-6 overflow-auto space-y-4 text-sm">
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                <div>
                  <label className="block text-xs font-medium text-slate-600 mb-1">Admission # *</label>
                  <input type="number" required disabled={!!editing.id} value={editing.admission_no || ''} onChange={(e) => setEditing({ ...editing, admission_no: Number(e.target.value) })} className="w-full px-3 py-2 border border-slate-200 rounded-xl bg-slate-50" />
                </div>
                <div className="sm:col-span-2">
                  <label className="block text-xs font-medium text-slate-600 mb-1">Student Full Name *</label>
                  <input type="text" required value={editing.name || ''} onChange={(e) => setEditing({ ...editing, name: e.target.value })} className="w-full px-3 py-2 border border-slate-200 rounded-xl" />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-600 mb-1">Father Name</label>
                  <input type="text" value={editing.father_name || ''} onChange={(e) => setEditing({ ...editing, father_name: e.target.value })} className="w-full px-3 py-2 border border-slate-200 rounded-xl" />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-600 mb-1">Class *</label>
                  <input type="text" required value={editing.class_name || ''} onChange={(e) => setEditing({ ...editing, class_name: e.target.value })} className="w-full px-3 py-2 border border-slate-200 rounded-xl" />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-600 mb-1">Section</label>
                  <input type="text" value={editing.section || 'A'} onChange={(e) => setEditing({ ...editing, section: e.target.value })} className="w-full px-3 py-2 border border-slate-200 rounded-xl" />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-600 mb-1">Gender</label>
                  <select value={editing.gender || 'Male'} onChange={(e) => setEditing({ ...editing, gender: e.target.value })} className="w-full px-3 py-2 border border-slate-200 rounded-xl bg-white">
                    <option value="Male">Male</option>
                    <option value="Female">Female</option>
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-600 mb-1">Date of Birth</label>
                  <input type="date" value={editing.dob || ''} onChange={(e) => setEditing({ ...editing, dob: e.target.value })} className="w-full px-3 py-2 border border-slate-200 rounded-xl" />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-600 mb-1">Mobile</label>
                  <input type="text" value={editing.mobile || ''} onChange={(e) => setEditing({ ...editing, mobile: e.target.value })} className="w-full px-3 py-2 border border-slate-200 rounded-xl" />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-600 mb-1">B-Form / CNIC</label>
                  <input type="text" value={editing.b_form_nic || ''} onChange={(e) => setEditing({ ...editing, b_form_nic: e.target.value })} className="w-full px-3 py-2 border border-slate-200 rounded-xl" />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-600 mb-1">Monthly Fee (PKR)</label>
                  <input type="number" value={editing.monthly_fee ?? 0} onChange={(e) => setEditing({ ...editing, monthly_fee: Number(e.target.value) })} className="w-full px-3 py-2 border border-slate-200 rounded-xl" />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-600 mb-1">Status</label>
                  <select value={editing.status || 'Active'} onChange={(e) => setEditing({ ...editing, status: e.target.value })} className="w-full px-3 py-2 border border-slate-200 rounded-xl bg-white">
                    <option value="Active">Active</option>
                    <option value="Left">Left</option>
                    <option value="Passout">Passout</option>
                  </select>
                </div>
                <div className="sm:col-span-3">
                  <label className="block text-xs font-medium text-slate-600 mb-1">Home Address</label>
                  <input type="text" value={editing.address || ''} onChange={(e) => setEditing({ ...editing, address: e.target.value })} className="w-full px-3 py-2 border border-slate-200 rounded-xl" />
                </div>
              </div>
              <div className="pt-4 border-t border-slate-200 flex justify-end gap-3">
                <button type="button" onClick={() => setModalOpen(false)} className="px-4 py-2 text-sm text-slate-600 hover:bg-slate-100 rounded-xl">Cancel</button>
                <button type="submit" className="px-5 py-2 text-sm font-medium bg-blue-600 hover:bg-blue-700 text-white rounded-xl">Save Student</button>
              </div>
            </form>
          </div>
        </div>
      )}

      <SiblingLinkerModal
        isOpen={Boolean(siblingTarget)}
        onClose={() => setSiblingTarget(null)}
        targetStudent={siblingTarget}
        onLinked={({ family_no, members }) => {
          setAutoLinkMsg(`Linked ${members.length} student(s) under Family ${family_no}.`);
          loadData();
        }}
      />
    </div>
  );
};

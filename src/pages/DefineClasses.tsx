import React, { useEffect, useState } from 'react';
import { ArrowLeft, Plus, Save, Trash2 } from 'lucide-react';
import { ClassSection, StaffMember } from '../types';
import { showToast } from '../utils/toast';

interface DefineClassesProps {
  onBack: () => void;
}

export const DefineClasses: React.FC<DefineClassesProps> = ({ onBack }) => {
  const [tab, setTab] = useState<'list' | 'add'>('list');
  const [classes, setClasses] = useState<ClassSection[]>([]);
  const [staff, setStaff] = useState<StaffMember[]>([]);
  const [selectedId, setSelectedId] = useState<number | null>(null);

  const [className, setClassName] = useState('');
  const [classTeacher, setClassTeacher] = useState('');
  const [msg, setMsg] = useState('');

  const loadData = async () => {
    const [cls, st] = await Promise.all([window.api.listClasses(), window.api.listStaff()]);
    setClasses(cls);
    setStaff(st);
  };

  useEffect(() => {
    loadData();
  }, []);

  // Deduplicate by class_name for the Define Classes view (like Playgroup..Ten)
  const uniqueClasses = Array.from(
    new Map(classes.map((c) => [c.class_name, c])).values()
  );

  const handleAdd = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!className.trim()) return;
    await window.api.addClass({
      class_name: className.trim(),
      section: 'A',
      class_teacher: classTeacher,
    });
    setClassName('');
    setClassTeacher('');
    setMsg('Class added successfully.');
    setTab('list');
    loadData();
  };

  const handleDelete = async () => {
    if (!selectedId) {
      showToast('Please select a class row to delete.', 'warning');
      return;
    }
    if (!confirm('Delete selected class?')) return;
    await window.api.deleteClass(selectedId);
    setSelectedId(null);
    loadData();
  };

  return (
    <div className="space-y-4 max-w-4xl">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-xl font-bold text-slate-900">DEFINE CLASSES</h1>
          <p className="text-xs text-slate-500">Manage school classes and assign class teachers</p>
        </div>
        <button
          onClick={onBack}
          className="px-4 py-2 rounded-xl text-xs font-semibold border border-slate-300 bg-white hover:bg-slate-50 text-slate-700 flex items-center gap-1.5"
        >
          <ArrowLeft className="w-4 h-4" /> Back
        </button>
      </div>

      <div className="bg-white rounded-2xl border border-slate-200 shadow-sm overflow-hidden">
        {/* Tabs: List | Add */}
        <div className="flex border-b border-slate-200 bg-slate-50 px-4 pt-3 gap-2">
          <button
            onClick={() => setTab('list')}
            className={`px-5 py-2 text-xs font-bold rounded-t-xl border-t border-x transition ${
              tab === 'list' ? 'bg-white text-red-600 border-slate-200 -mb-px' : 'bg-transparent text-slate-600 border-transparent hover:text-slate-900'
            }`}
          >
            List
          </button>
          <button
            onClick={() => setTab('add')}
            className={`px-5 py-2 text-xs font-bold rounded-t-xl border-t border-x transition ${
              tab === 'add' ? 'bg-white text-red-600 border-slate-200 -mb-px' : 'bg-transparent text-slate-600 border-transparent hover:text-slate-900'
            }`}
          >
            Add
          </button>
        </div>

        {tab === 'list' ? (
          <div className="p-4 space-y-4">
            {msg && <div className="p-2.5 bg-emerald-50 text-emerald-700 text-xs rounded-xl border border-emerald-200">{msg}</div>}
            <div className="border border-slate-200 rounded-xl overflow-auto max-h-[440px]">
              <table className="w-full text-sm text-left">
                <thead className="bg-slate-100 text-slate-700 text-xs uppercase border-b border-slate-200 sticky top-0">
                  <tr>
                    <th className="py-2.5 px-4 w-16">Id</th>
                    <th className="py-2.5 px-4">Class Name</th>
                    <th className="py-2.5 px-4">Class Teacher</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {uniqueClasses.map((c, idx) => (
                    <tr
                      key={c.id}
                      onClick={() => setSelectedId(c.id)}
                      className={`cursor-pointer hover:bg-blue-50/60 ${selectedId === c.id ? 'bg-blue-100/70' : ''}`}
                    >
                      <td className="py-2 px-4 font-mono text-xs text-slate-600">{idx + 1}</td>
                      <td className="py-2 px-4 font-medium text-slate-900">{c.class_name}</td>
                      <td className="py-2 px-4 text-slate-600">{c.class_teacher || ''}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            <div className="flex justify-center gap-3 pt-2">
              <button
                onClick={handleDelete}
                className="px-5 py-2 rounded-xl text-xs font-semibold border border-slate-300 bg-white hover:bg-red-50 hover:text-red-700 text-slate-700 flex items-center gap-1.5"
              >
                <Trash2 className="w-3.5 h-3.5" /> Delete
              </button>
              <button
                onClick={() => setMsg('All changes are saved.')}
                className="px-5 py-2 rounded-xl text-xs font-semibold bg-blue-600 hover:bg-blue-700 text-white flex items-center gap-1.5"
              >
                <Save className="w-3.5 h-3.5" /> Save
              </button>
            </div>
          </div>
        ) : (
          <form onSubmit={handleAdd} className="p-8 max-w-md mx-auto space-y-5">
            <div className="text-center text-xs font-semibold text-red-600">
              Instruction: Please add Teacher before add Class.
            </div>
            <div className="space-y-3">
              <div className="flex items-center gap-3">
                <label className="w-32 text-xs font-semibold text-slate-700 text-right">Enter Class *</label>
                <input
                  type="text"
                  required
                  value={className}
                  onChange={(e) => setClassName(e.target.value)}
                  placeholder="e.g. Playgroup, One, Ten"
                  className="flex-1 px-3 py-2 text-sm border border-slate-300 rounded-xl focus:outline-none focus:ring-2 focus:ring-blue-500"
                />
              </div>
              <div className="flex items-center gap-3">
                <label className="w-32 text-xs font-semibold text-slate-700 text-right">Select Teacher</label>
                <select
                  value={classTeacher}
                  onChange={(e) => setClassTeacher(e.target.value)}
                  className="flex-1 px-3 py-2 text-sm border border-slate-300 rounded-xl bg-white"
                >
                  <option value="">-- Select Teacher --</option>
                  {staff.map((s) => (
                    <option key={s.id} value={s.name}>{s.name}</option>
                  ))}
                </select>
              </div>
            </div>
            <div className="flex justify-center pt-2">
              <button
                type="submit"
                className="px-6 py-2 bg-emerald-600 hover:bg-emerald-700 text-white rounded-xl text-xs font-bold flex items-center gap-1.5"
              >
                <Plus className="w-4 h-4" /> Add
              </button>
            </div>
          </form>
        )}
      </div>
    </div>
  );
};

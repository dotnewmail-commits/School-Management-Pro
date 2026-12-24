import React, { useEffect, useState } from 'react';
import { ArrowLeft, Plus, Save, Trash2 } from 'lucide-react';
import { ClassSection, StaffMember } from '../types';
import { showToast } from '../utils/toast';

interface DefineSectionProps {
  onBack: () => void;
}

export const DefineSection: React.FC<DefineSectionProps> = ({ onBack }) => {
  const [classes, setClasses] = useState<ClassSection[]>([]);
  const [staff, setStaff] = useState<StaffMember[]>([]);
  const [selectedId, setSelectedId] = useState<number | null>(null);

  const [sectionName, setSectionName] = useState('');
  const [className, setClassName] = useState('');
  const [teacherName, setTeacherName] = useState('');
  const [msg, setMsg] = useState('');

  const loadData = async () => {
    const [cls, st] = await Promise.all([window.api.listClasses(), window.api.listStaff()]);
    setClasses(cls);
    setStaff(st);
    if (cls.length > 0 && !className) {
      setClassName(cls[0].class_name);
    }
  };

  useEffect(() => {
    loadData();
  }, []);

  const uniqueClasses = Array.from(new Set(classes.map((c) => c.class_name))).sort();

  const handleAdd = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!sectionName.trim() || !className.trim()) return;
    await window.api.addClass({
      class_name: className.trim(),
      section: sectionName.trim(),
      class_teacher: teacherName,
    });
    setSectionName('');
    setMsg(`Added ${className.trim()} ${sectionName.trim()}.`);
    loadData();
  };

  const handleDelete = async () => {
    if (!selectedId) {
      showToast('Please select a row in the table to delete.', 'warning');
      return;
    }
    if (!confirm('Delete selected class-section?')) return;
    await window.api.deleteClass(selectedId);
    setSelectedId(null);
    loadData();
  };

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-xl font-bold text-slate-900">DEFINE SECTION</h1>
          <p className="text-xs text-slate-500">Define sections under existing classes</p>
        </div>
        <button
          onClick={onBack}
          className="px-4 py-2 rounded-xl text-xs font-semibold border border-slate-300 bg-white hover:bg-slate-50 text-slate-700 flex items-center gap-1.5"
        >
          <ArrowLeft className="w-4 h-4" /> Back
        </button>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-5">
        {/* Left Form */}
        <form onSubmit={handleAdd} className="bg-white rounded-2xl border border-slate-200 shadow-sm p-5 space-y-4 h-fit">
          <div className="text-xs font-semibold text-red-600">
            Instruction: Please add Class before add Section.
          </div>

          {msg && <div className="p-2.5 bg-emerald-50 text-emerald-700 text-xs rounded-xl border border-emerald-200">{msg}</div>}

          <div className="space-y-3">
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Enter Section *</label>
              <input
                type="text"
                required
                value={sectionName}
                onChange={(e) => setSectionName(e.target.value)}
                placeholder="e.g. A, B, Rose"
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-xl"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Enter Class *</label>
              <select
                value={className}
                onChange={(e) => setClassName(e.target.value)}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-xl bg-white"
              >
                {uniqueClasses.map((c) => (
                  <option key={c} value={c}>{c}</option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Select Teacher</label>
              <select
                value={teacherName}
                onChange={(e) => setTeacherName(e.target.value)}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-xl bg-white"
              >
                <option value="">-- Select Teacher --</option>
                {staff.map((s) => (
                  <option key={s.id} value={s.name}>{s.name}</option>
                ))}
              </select>
            </div>
          </div>

          <div className="flex gap-2 pt-2">
            <button
              type="submit"
              className="flex-1 py-2 bg-emerald-600 hover:bg-emerald-700 text-white rounded-xl text-xs font-bold flex items-center justify-center gap-1"
            >
              <Plus className="w-3.5 h-3.5" /> Add
            </button>
            <button
              type="button"
              onClick={handleDelete}
              className="flex-1 py-2 border border-slate-300 hover:bg-red-50 hover:text-red-700 text-slate-700 rounded-xl text-xs font-semibold flex items-center justify-center gap-1"
            >
              <Trash2 className="w-3.5 h-3.5" /> Delete
            </button>
            <button
              type="button"
              onClick={() => setMsg('Sections saved.')}
              className="flex-1 py-2 bg-blue-600 hover:bg-blue-700 text-white rounded-xl text-xs font-semibold flex items-center justify-center gap-1"
            >
              <Save className="w-3.5 h-3.5" /> Save
            </button>
          </div>
        </form>

        {/* Right Grid */}
        <div className="lg:col-span-2 bg-white rounded-2xl border border-slate-200 shadow-sm overflow-auto max-h-[540px]">
          <table className="w-full text-sm text-left">
            <thead className="bg-slate-100 text-slate-700 text-xs uppercase border-b border-slate-200 sticky top-0">
              <tr>
                <th className="py-2.5 px-4 w-14">Sr #</th>
                <th className="py-2.5 px-4">Class</th>
                <th className="py-2.5 px-4">Section</th>
                <th className="py-2.5 px-4">Group</th>
                <th className="py-2.5 px-4">Classes with Section</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {classes.map((c, idx) => (
                <tr
                  key={c.id}
                  onClick={() => setSelectedId(c.id)}
                  className={`cursor-pointer hover:bg-blue-50/60 ${selectedId === c.id ? 'bg-blue-100/70' : ''}`}
                >
                  <td className="py-2 px-4 font-mono text-xs text-slate-600">{idx + 1}</td>
                  <td className="py-2 px-4 font-medium text-slate-900">{c.class_name}</td>
                  <td className="py-2 px-4 text-slate-700">{c.section}</td>
                  <td className="py-2 px-4 text-slate-500"></td>
                  <td className="py-2 px-4 font-semibold text-blue-700">{c.class_name} {c.section}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
};

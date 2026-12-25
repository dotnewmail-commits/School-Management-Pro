import React, { useEffect, useMemo, useState } from 'react';
import { ArrowRight, CheckSquare, Search, Square, TrendingUp, Users } from 'lucide-react';
import { ClassSection, Student } from '../types';
import { useSchoolBranding } from '../components/OfficialSignature';
import { showToast } from '../utils/toast';

export const PromoteStudents: React.FC<{ onBack?: () => void }> = ({ onBack }) => {
  const branding = useSchoolBranding();
  const currentSession = branding?.session || '2026-2027';

  const [students, setStudents] = useState<Student[]>([]);
  const [classes, setClasses] = useState<ClassSection[]>([]);
  const [sourceClass, setSourceClass] = useState('All');
  const [sourceSection, setSourceSection] = useState('All');
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedAdms, setSelectedAdms] = useState<number[]>([]);

  const [actionType, setActionType] = useState<'promote' | 'passout'>('promote');
  const [targetClass, setTargetClass] = useState('');
  const [targetSection, setTargetSection] = useState('A');
  const [targetSession, setTargetSession] = useState(() => {
    const m = String(currentSession).match(/^(\d{4})-(\d{4})$/);
    return m ? `${Number(m[1]) + 1}-${Number(m[2]) + 1}` : '2027-2028';
  });
  const [firstMonth, setFirstMonth] = useState('April');
  const [updateFeeFromDefine, setUpdateFeeFromDefine] = useState(true);
  const [carryArrears, setCarryArrears] = useState(true);
  const [submitting, setSubmitting] = useState(false);

  const loadData = async () => {
    const [stList, clsList] = await Promise.all([
      window.api.listStudents({ status: 'Active' }),
      window.api.listClasses(),
    ]);
    const list = Array.isArray(stList) ? stList : [];
    const cList = Array.isArray(clsList) ? clsList : [];
    setStudents(list);
    setClasses(cList);
    if (!targetClass && cList.length > 0) {
      setTargetClass(cList[0].class_name);
    }
  };

  useEffect(() => {
    loadData();
  }, []);

  const uniqueClasses = useMemo(
    () => Array.from(new Set([...classes.map((c) => c.class_name), ...students.map((s) => s.class_name)].filter(Boolean))),
    [classes, students]
  );

  const uniqueSections = useMemo(
    () => Array.from(new Set(['A', ...classes.map((c) => c.section), ...students.map((s) => s.section)].filter(Boolean))),
    [classes, students]
  );

  const filtered = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return students.filter((s) => {
      if (sourceClass !== 'All' && s.class_name !== sourceClass) return false;
      if (sourceSection !== 'All' && (s.section || 'A') !== sourceSection) return false;
      if (q) {
        const hay = `${s.admission_no} ${s.name} ${s.father_name} ${s.class_name} ${s.family_no || ''}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [students, sourceClass, sourceSection, searchQuery]);

  const allFilteredSelected = filtered.length > 0 && filtered.every((s) => selectedAdms.includes(s.admission_no));

  const toggleAll = () => {
    if (allFilteredSelected) {
      const visibleIds = new Set(filtered.map((s) => s.admission_no));
      setSelectedAdms((prev) => prev.filter((id) => !visibleIds.has(id)));
    } else {
      const merged = new Set([...selectedAdms, ...filtered.map((s) => s.admission_no)]);
      setSelectedAdms(Array.from(merged));
    }
  };

  const toggleOne = (adm: number) => {
    setSelectedAdms((prev) => (prev.includes(adm) ? prev.filter((x) => x !== adm) : [...prev, adm]));
  };

  const handlePromote = async () => {
    if (selectedAdms.length === 0) {
      showToast('Select at least one student to promote or transfer.', 'error');
      return;
    }
    if (actionType === 'promote' && !targetClass.trim()) {
      showToast('Please select or enter the Target Class.', 'error');
      return;
    }
    setSubmitting(true);
    try {
      const res = await window.api.promoteStudents({
        admission_nos: selectedAdms,
        target_class: targetClass.trim(),
        target_section: targetSection.trim() || 'A',
        target_session: targetSession.trim() || currentSession,
        from_session: currentSession,
        first_month: firstMonth,
        update_fee_from_define: updateFeeFromDefine,
        carry_arrears: carryArrears,
        mark_passed_out: actionType === 'passout',
      });
      showToast(
        actionType === 'passout'
          ? `Marked ${res.updated} student(s) as Passed Out.`
          : `Promoted ${res.updated} student(s) to ${targetClass} (${targetSection})${res.carriedCount ? ` • Carried arrears for ${res.carriedCount}` : ''}!`,
        'success'
      );
      setSelectedAdms([]);
      await loadData();
    } catch (err: any) {
      showToast(err?.message || 'Promotion failed.', 'error');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="space-y-4">
      <div className="bg-white rounded-2xl border border-slate-200 shadow-sm p-5 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <div className="w-10 h-10 rounded-xl bg-indigo-50 border border-indigo-200 flex items-center justify-center text-indigo-600">
            <TrendingUp className="w-5 h-5" />
          </div>
          <div>
            <h1 className="text-base sm:text-lg font-extrabold text-slate-900">
              Promote / Transfer Students (Bulk &amp; Single)
            </h1>
            <p className="text-xs text-slate-500">
              Promote an entire class or select a single student &bull; Old session ({currentSession}) history stays safe.
            </p>
          </div>
        </div>
        {onBack && (
          <button
            type="button"
            onClick={onBack}
            className="px-3.5 py-2 rounded-xl border border-slate-300 bg-white hover:bg-slate-50 text-xs font-bold text-slate-700"
          >
            Back
          </button>
        )}
      </div>

      {/* Target Promotion Controls */}
      <div className="bg-white rounded-2xl border border-slate-200 shadow-sm p-5 space-y-4">
        <div className="flex flex-wrap items-center gap-3">
          <button
            type="button"
            onClick={() => setActionType('promote')}
            className={`px-3.5 py-2 rounded-xl text-xs font-bold border transition ${
              actionType === 'promote'
                ? 'bg-indigo-600 text-white border-indigo-600'
                : 'bg-slate-50 text-slate-700 border-slate-200'
            }`}
          >
            Promote to Next Class
          </button>
          <button
            type="button"
            onClick={() => setActionType('passout')}
            className={`px-3.5 py-2 rounded-xl text-xs font-bold border transition ${
              actionType === 'passout'
                ? 'bg-amber-600 text-white border-amber-600'
                : 'bg-slate-50 text-slate-700 border-slate-200'
            }`}
          >
            Mark as Passed Out / Graduated
          </button>
        </div>

        {actionType === 'promote' && (
          <>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 text-xs">
              <div>
                <label className="block font-bold text-slate-700 mb-1">Target Class *</label>
                <input
                  list="promote-target-classes"
                  value={targetClass}
                  onChange={(e) => setTargetClass(e.target.value)}
                  placeholder="e.g. Five"
                  className="w-full px-3 py-2 border border-slate-300 rounded-xl bg-white"
                />
                <datalist id="promote-target-classes">
                  {uniqueClasses.map((c) => (
                    <option key={c} value={c} />
                  ))}
                </datalist>
              </div>
              <div>
                <label className="block font-bold text-slate-700 mb-1">Target Section</label>
                <select
                  value={targetSection}
                  onChange={(e) => setTargetSection(e.target.value)}
                  className="w-full px-3 py-2 border border-slate-300 rounded-xl bg-white"
                >
                  {uniqueSections.map((s) => (
                    <option key={s} value={s}>{s}</option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block font-bold text-slate-700 mb-1">Target Session</label>
                <input
                  type="text"
                  value={targetSession}
                  onChange={(e) => setTargetSession(e.target.value)}
                  placeholder="2027-2028"
                  className="w-full px-3 py-2 border border-slate-300 rounded-xl font-mono"
                />
              </div>
              <div>
                <label className="block font-bold text-slate-700 mb-1">First Month (for Arrears)</label>
                <select
                  value={firstMonth}
                  onChange={(e) => setFirstMonth(e.target.value)}
                  className="w-full px-3 py-2 border border-slate-300 rounded-xl bg-white"
                >
                  {['March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December', 'January', 'February'].map((m) => (
                    <option key={m} value={m}>{m}</option>
                  ))}
                </select>
              </div>
            </div>
            <div className="flex flex-wrap gap-4 text-xs">
              <label className="flex items-center gap-2 font-semibold text-slate-700 cursor-pointer">
                <input
                  type="checkbox"
                  checked={updateFeeFromDefine}
                  onChange={(e) => setUpdateFeeFromDefine(e.target.checked)}
                  className="accent-indigo-600"
                />
                Update Monthly Fee automatically from Define Fee for target class
              </label>
              <label className="flex items-center gap-2 font-semibold text-slate-700 cursor-pointer">
                <input
                  type="checkbox"
                  checked={carryArrears}
                  onChange={(e) => setCarryArrears(e.target.checked)}
                  className="accent-indigo-600"
                />
                Carry forward unpaid balance from {currentSession} into {targetSession} ({firstMonth})
              </label>
            </div>
          </>
        )}
      </div>

      {/* Filter & Student Selection */}
      <div className="bg-white rounded-2xl border border-slate-200 shadow-sm p-5 space-y-3">
        <div className="flex flex-wrap items-center gap-3">
          <div className="relative flex-1 min-w-[220px]">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search single student by Adm #, Name, Father Name, or Family No..."
              className="w-full pl-9 pr-3 py-2 text-xs border border-slate-300 rounded-xl"
            />
          </div>
          <select
            value={sourceClass}
            onChange={(e) => setSourceClass(e.target.value)}
            className="px-3 py-2 text-xs border border-slate-300 rounded-xl bg-white font-semibold"
          >
            <option value="All">All Classes</option>
            {uniqueClasses.map((c) => (
              <option key={c} value={c}>{c}</option>
            ))}
          </select>
          <select
            value={sourceSection}
            onChange={(e) => setSourceSection(e.target.value)}
            className="px-3 py-2 text-xs border border-slate-300 rounded-xl bg-white font-semibold"
          >
            <option value="All">All Sections</option>
            {uniqueSections.map((s) => (
              <option key={s} value={s}>{s}</option>
            ))}
          </select>
          <button
            type="button"
            onClick={toggleAll}
            className="px-3 py-2 rounded-xl bg-slate-100 hover:bg-slate-200 text-xs font-bold text-slate-700 flex items-center gap-1.5"
          >
            {allFilteredSelected ? <CheckSquare className="w-3.5 h-3.5 text-indigo-600" /> : <Square className="w-3.5 h-3.5" />}
            {allFilteredSelected ? 'Deselect All' : `Select All (${filtered.length})`}
          </button>
          <button
            type="button"
            disabled={submitting || selectedAdms.length === 0}
            onClick={handlePromote}
            className="px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 text-white text-xs font-bold flex items-center gap-1.5 shadow-sm"
          >
            <Users className="w-3.5 h-3.5" />
            {submitting
              ? 'Processing...'
              : actionType === 'passout'
                ? `Mark Passed Out (${selectedAdms.length})`
                : `Promote Selected (${selectedAdms.length})`}
            <ArrowRight className="w-3.5 h-3.5" />
          </button>
        </div>

        <div className="overflow-x-auto border border-slate-200 rounded-xl max-h-[55vh] overflow-y-auto">
          <table className="w-full text-xs text-left">
            <thead className="bg-slate-50 text-slate-600 border-b border-slate-200 sticky top-0">
              <tr>
                <th className="py-2.5 px-3 w-10">
                  <input type="checkbox" checked={allFilteredSelected} onChange={toggleAll} className="accent-indigo-600" />
                </th>
                <th className="py-2.5 px-3 font-bold">Adm #</th>
                <th className="py-2.5 px-3 font-bold">Student Name</th>
                <th className="py-2.5 px-3 font-bold">Father Name</th>
                <th className="py-2.5 px-3 font-bold">Current Class</th>
                <th className="py-2.5 px-3 font-bold">Session</th>
                <th className="py-2.5 px-3 font-bold text-right">Monthly Fee</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {filtered.length === 0 ? (
                <tr>
                  <td colSpan={7} className="py-8 text-center text-slate-400">
                    No active students matched your filter.
                  </td>
                </tr>
              ) : (
                filtered.map((s) => {
                  const checked = selectedAdms.includes(s.admission_no);
                  return (
                    <tr
                      key={s.admission_no}
                      onClick={() => toggleOne(s.admission_no)}
                      className={`cursor-pointer transition ${checked ? 'bg-indigo-50/70' : 'hover:bg-slate-50'}`}
                    >
                      <td className="py-2 px-3" onClick={(e) => e.stopPropagation()}>
                        <input
                          type="checkbox"
                          checked={checked}
                          onChange={() => toggleOne(s.admission_no)}
                          className="accent-indigo-600"
                        />
                      </td>
                      <td className="py-2 px-3 font-mono font-bold text-indigo-700">#{s.admission_no}</td>
                      <td className="py-2 px-3 font-semibold text-slate-900">{s.name}</td>
                      <td className="py-2 px-3 text-slate-600">{s.father_name}</td>
                      <td className="py-2 px-3">
                        <span className="px-2 py-0.5 rounded bg-slate-100 text-slate-700 font-semibold">
                          {s.class_name} ({s.section || 'A'})
                        </span>
                      </td>
                      <td className="py-2 px-3 font-mono text-slate-500">{s.session || currentSession}</td>
                      <td className="py-2 px-3 text-right font-mono font-semibold">
                        {Number(s.monthly_fee || 0).toLocaleString()}
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
};

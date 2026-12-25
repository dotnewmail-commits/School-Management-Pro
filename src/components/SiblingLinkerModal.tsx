import React, { useEffect, useMemo, useState } from 'react';
import { Sparkles, Trash2, UserPlus, Users, X } from 'lucide-react';

export interface SiblingCandidate {
  admission_no: number;
  name: string;
  class_name?: string;
  section?: string;
  father_name?: string;
  father_nic?: string;
  b_form_nic?: string;
  mobile?: string;
  whatsapp_no?: string;
  home_tel?: string;
  mother_name?: string;
  mother_mobile?: string;
  occupation?: string;
  address?: string;
  religion?: string;
  caste?: string;
  family_no?: string;
}

interface SiblingLinkerModalProps {
  isOpen: boolean;
  onClose: () => void;
  targetStudent: SiblingCandidate | null;
  isNewStudent?: boolean;
  onLinked?: (result: { family_no: string; members: SiblingCandidate[] }) => void;
}

function norm(s?: string): string {
  return String(s || '').trim().toLowerCase().replace(/\s+/g, ' ');
}

function normPhone(s?: string): string {
  const d = String(s || '').replace(/\D/g, '');
  return d.length >= 7 ? d.slice(-10) : d;
}

function normNic(s?: string): string {
  return String(s || '').replace(/[\s-]/g, '').trim().toLowerCase();
}

export const SiblingLinkerModal: React.FC<SiblingLinkerModalProps> = ({
  isOpen,
  onClose,
  targetStudent,
  isNewStudent = false,
  onLinked,
}) => {
  const [allStudents, setAllStudents] = useState<SiblingCandidate[]>([]);
  const [familyNo, setFamilyNo] = useState('');
  const [memberAdmNos, setMemberAdmNos] = useState<number[]>([]);
  const [initialMatchedAdmNos, setInitialMatchedAdmNos] = useState<number[]>([]);
  const [search, setSearch] = useState('');
  const [saving, setSaving] = useState(false);
  const [statusMsg, setStatusMsg] = useState('');

  const loadStudents = async () => {
    const list = await window.api.listStudents({ status: 'Active' });
    setAllStudents(Array.isArray(list) ? list : []);
    return Array.isArray(list) ? list : [];
  };

  useEffect(() => {
    if (!isOpen || !targetStudent) return;
    setStatusMsg('');
    setSearch('');
    loadStudents().then((list) => {
      const targetAdm = Number(targetStudent.admission_no || 0);
      const targetFam = String(targetStudent.family_no || '').trim();
      const hasExplicitFam = targetFam !== '' && targetFam !== String(targetAdm);

      const matched = list.filter((s: SiblingCandidate) => {
        if (Number(s.admission_no) === targetAdm) return true;
        if (hasExplicitFam && String(s.family_no || '').trim() === targetFam) return true;
        return false;
      });

      const matchedIds = Array.from(
        new Set([targetAdm, ...matched.map((m: SiblingCandidate) => Number(m.admission_no))].filter((n) => n > 0))
      );
      const existingFam =
        (hasExplicitFam ? targetFam : '') ||
        matched.find((m: SiblingCandidate) => m.family_no && String(m.family_no).trim() !== String(m.admission_no))?.family_no ||
        '';
      const minAdm = matchedIds.length > 0 ? Math.min(...matchedIds) : targetAdm || 1;

      setFamilyNo(existingFam || `FAM-${minAdm}`);
      setMemberAdmNos(matchedIds);
      setInitialMatchedAdmNos(matchedIds);
    });
  }, [isOpen, targetStudent?.admission_no, targetStudent?.family_no]);

  const studentMap = useMemo(() => {
    const map = new Map<number, SiblingCandidate>();
    for (const s of allStudents) {
      map.set(Number(s.admission_no), s);
    }
    if (targetStudent && targetStudent.admission_no && !map.has(Number(targetStudent.admission_no))) {
      map.set(Number(targetStudent.admission_no), targetStudent);
    }
    return map;
  }, [allStudents, targetStudent]);

  const suggestedMatches = useMemo(() => {
    if (!targetStudent) return [];
    const targetNic = normNic(targetStudent.father_nic || targetStudent.b_form_nic);
    const targetFather = norm(targetStudent.father_name);
    const targetPhone = normPhone(targetStudent.mobile);

    return allStudents.filter((s) => {
      const adm = Number(s.admission_no);
      if (memberAdmNos.includes(adm)) return false;
      const nic = normNic(s.father_nic || s.b_form_nic);
      const father = norm(s.father_name);
      const phone = normPhone(s.mobile);
      if (targetNic.length >= 9 && nic === targetNic) return true;
      if (targetFather && targetPhone.length >= 7 && father === targetFather && phone === targetPhone) return true;
      if (targetFather && father === targetFather) return true;
      return false;
    }).slice(0, 6);
  }, [allStudents, memberAdmNos, targetStudent]);

  const searchResults = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return [];
    return allStudents
      .filter((s) => {
        if (memberAdmNos.includes(Number(s.admission_no))) return false;
        return (
          String(s.name || '').toLowerCase().includes(q) ||
          String(s.admission_no || '').includes(q) ||
          String(s.father_name || '').toLowerCase().includes(q) ||
          String(s.mobile || '').toLowerCase().includes(q) ||
          String(s.family_no || '').toLowerCase().includes(q)
        );
      })
      .slice(0, 10);
  }, [allStudents, memberAdmNos, search]);

  if (!isOpen || !targetStudent) return null;

  const addMember = (cand: SiblingCandidate) => {
    const adm = Number(cand.admission_no);
    if (!memberAdmNos.includes(adm)) {
      setMemberAdmNos((prev) => [...prev, adm]);
    }
    const candFam = String(cand.family_no || '').trim();
    if (candFam && candFam !== String(cand.admission_no) && (!familyNo || familyNo.startsWith(`FAM-${targetStudent.admission_no}`))) {
      setFamilyNo(candFam);
    }
    setSearch('');
  };

  const removeMember = (admNo: number) => {
    if (admNo === Number(targetStudent.admission_no)) return;
    setMemberAdmNos((prev) => prev.filter((id) => id !== admNo));
  };

  const handleAutoDetectAll = async () => {
    setSaving(true);
    setStatusMsg('');
    try {
      const res = await window.api.autoLinkSiblings();
      const updatedList = await loadStudents();
      const me = updatedList.find((s: SiblingCandidate) => Number(s.admission_no) === Number(targetStudent.admission_no));
      if (me && me.family_no && String(me.family_no).trim() !== String(me.admission_no)) {
        const fam = String(me.family_no).trim();
        const famMembers = updatedList.filter((s: SiblingCandidate) => String(s.family_no || '').trim() === fam);
        setFamilyNo(fam);
        setMemberAdmNos(famMembers.map((m: SiblingCandidate) => Number(m.admission_no)));
        setInitialMatchedAdmNos(famMembers.map((m: SiblingCandidate) => Number(m.admission_no)));
      }
      setStatusMsg(`Auto-linked ${res.groupsLinked} family group(s) across ${res.studentsUpdated} students.`);
    } catch (err: any) {
      setStatusMsg(err?.message || 'Auto-detect failed.');
    } finally {
      setSaving(false);
    }
  };

  const handleSave = async () => {
    const fam = familyNo.trim();
    if (!fam) {
      setStatusMsg('Please enter a Family No. (e.g., FAM-101).');
      return;
    }
    setSaving(true);
    setStatusMsg('');
    try {
      const members = memberAdmNos
        .map((id) => studentMap.get(id))
        .filter((x): x is SiblingCandidate => Boolean(x));

      if (!isNewStudent) {
        const unlinkIds = initialMatchedAdmNos.filter((id) => !memberAdmNos.includes(id));
        await window.api.linkFamilySiblings({
          family_no: fam,
          admission_nos: memberAdmNos,
          unlink_admission_nos: unlinkIds,
        });
      }

      onLinked?.({ family_no: fam, members });
      onClose();
    } catch (err: any) {
      setStatusMsg(err?.message || 'Failed to save sibling links.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 bg-slate-900/50 backdrop-blur-[1px] flex items-center justify-center p-4">
      <div className="bg-white rounded-2xl border border-slate-200 shadow-2xl w-full max-w-2xl overflow-hidden text-xs">
        <div className="px-4 py-3 bg-indigo-700 text-white flex items-center justify-between">
          <div className="flex items-center gap-2 font-bold text-sm">
            <Users className="w-4 h-4" />
            <span>Sibling & Family Linking — {targetStudent.name || `Adm #${targetStudent.admission_no}`}</span>
          </div>
          <button type="button" onClick={onClose} className="p-1 rounded-lg hover:bg-white/20">
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-4 space-y-3.5 max-h-[78vh] overflow-y-auto">
          {statusMsg && (
            <div className="px-3 py-2 rounded-lg bg-emerald-50 border border-emerald-200 text-emerald-800 font-semibold">
              {statusMsg}
            </div>
          )}

          <div className="flex flex-wrap items-end justify-between gap-2 bg-slate-50 p-3 rounded-xl border border-slate-200">
            <div>
              <label className="block font-bold text-slate-700 mb-1">Shared Family No.</label>
              <input
                type="text"
                value={familyNo}
                onChange={(e) => setFamilyNo(e.target.value)}
                placeholder="e.g. FAM-101"
                className="w-44 px-2.5 py-1.5 bg-white border border-slate-300 rounded-lg font-mono font-bold"
              />
            </div>
            <button
              type="button"
              onClick={handleAutoDetectAll}
              disabled={saving}
              className="px-3 py-1.5 bg-amber-50 hover:bg-amber-100 border border-amber-300 text-amber-900 rounded-lg font-bold flex items-center gap-1.5 transition"
              title="Automatically link all active students sharing Father NIC or Father Name + Mobile"
            >
              <Sparkles className="w-3.5 h-3.5 text-amber-600" />
              Auto-Detect All Siblings (School-Wide)
            </button>
          </div>

          <div>
            <div className="font-bold text-slate-800 mb-1.5">
              Linked Family Members ({memberAdmNos.length})
            </div>
            <div className="border border-slate-200 rounded-xl overflow-hidden max-h-44 overflow-y-auto">
              <table className="w-full text-left border-collapse">
                <thead className="bg-slate-100 text-slate-600 border-b border-slate-200">
                  <tr>
                    <th className="py-1.5 px-2.5">Adm #</th>
                    <th className="py-1.5 px-2.5">Student Name</th>
                    <th className="py-1.5 px-2.5">Class</th>
                    <th className="py-1.5 px-2.5">Father Name</th>
                    <th className="py-1.5 px-2.5">Mobile</th>
                    <th className="py-1.5 px-2.5 w-10"></th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {memberAdmNos.map((admNo) => {
                    const st = studentMap.get(admNo);
                    if (!st) return null;
                    const isSelf = admNo === Number(targetStudent.admission_no);
                    return (
                      <tr key={admNo} className={isSelf ? 'bg-indigo-50/60' : 'hover:bg-slate-50'}>
                        <td className="py-1.5 px-2.5 font-mono font-bold">#{st.admission_no}</td>
                        <td className="py-1.5 px-2.5 font-semibold">
                          {st.name || '(New Admission)'}
                          {isSelf && <span className="ml-1.5 text-[10px] px-1.5 py-0.5 rounded bg-indigo-100 text-indigo-700 font-bold">Current</span>}
                        </td>
                        <td className="py-1.5 px-2.5">{st.class_name || '--'}</td>
                        <td className="py-1.5 px-2.5 text-slate-500">{st.father_name || '--'}</td>
                        <td className="py-1.5 px-2.5 text-slate-500 font-mono">{st.mobile || '--'}</td>
                        <td className="py-1.5 px-2.5 text-right">
                          {!isSelf && (
                            <button
                              type="button"
                              onClick={() => removeMember(admNo)}
                              className="p-1 text-rose-500 hover:bg-rose-50 rounded"
                              title="Unlink from family"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          )}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>

          {suggestedMatches.length > 0 && (
            <div className="space-y-1.5">
              <div className="font-bold text-amber-800">Suggested Siblings (Same Father / Mobile / NIC)</div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5">
                {suggestedMatches.map((cand) => (
                  <button
                    key={cand.admission_no}
                    type="button"
                    onClick={() => addMember(cand)}
                    className="flex items-center justify-between px-2.5 py-1.5 bg-amber-50/70 hover:bg-amber-100 border border-amber-200 rounded-lg text-left"
                  >
                    <span className="truncate">
                      <strong className="font-mono">#{cand.admission_no}</strong> {cand.name} ({cand.class_name})
                    </span>
                    <span className="inline-flex items-center gap-1 text-amber-900 font-bold shrink-0 ml-2">
                      <UserPlus className="w-3.5 h-3.5" /> Link
                    </span>
                  </button>
                ))}
              </div>
            </div>
          )}

          <div className="space-y-1.5">
            <label className="block font-bold text-slate-700">Search & Link Another Enrolled Student</label>
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search by Name, Adm #, Father Name, Mobile, or Family No..."
              className="w-full px-3 py-1.5 border border-slate-300 rounded-lg"
            />
            {searchResults.length > 0 && (
              <div className="border border-slate-200 rounded-xl max-h-40 overflow-y-auto divide-y divide-slate-100">
                {searchResults.map((cand) => (
                  <button
                    key={cand.admission_no}
                    type="button"
                    onClick={() => addMember(cand)}
                    className="w-full flex items-center justify-between px-3 py-1.5 hover:bg-indigo-50 text-left"
                  >
                    <span>
                      <strong className="font-mono">#{cand.admission_no}</strong> {cand.name} ({cand.class_name}) &bull;{' '}
                      <span className="text-slate-500">{cand.father_name}</span>
                      {cand.family_no && (
                        <span className="ml-1.5 px-1.5 py-0.5 rounded bg-slate-100 text-slate-600 font-mono text-[10px]">
                          {cand.family_no}
                        </span>
                      )}
                    </span>
                    <span className="inline-flex items-center gap-1 text-indigo-700 font-bold shrink-0 ml-2">
                      <UserPlus className="w-3.5 h-3.5" /> Link
                    </span>
                  </button>
                ))}
              </div>
            )}
          </div>
        </div>

        <div className="px-4 py-3 bg-slate-50 border-t border-slate-200 flex items-center justify-end gap-2">
          <button
            type="button"
            onClick={onClose}
            className="px-3.5 py-1.5 rounded-lg border border-slate-300 bg-white hover:bg-slate-100 font-semibold text-slate-700"
          >
            Cancel
          </button>
          <button
            type="button"
            onClick={handleSave}
            disabled={saving}
            className="px-4 py-1.5 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white font-bold shadow-sm disabled:opacity-50"
          >
            {saving ? 'Saving...' : isNewStudent ? 'Apply Sibling Link' : 'Save Sibling Links'}
          </button>
        </div>
      </div>
    </div>
  );
};

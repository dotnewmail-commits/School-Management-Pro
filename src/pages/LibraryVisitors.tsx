import React, { useEffect, useState } from 'react';
import { BookOpen, LogIn, LogOut, Plus } from 'lucide-react';
import { BookIssue, LibraryBook, VisitorRecord } from '../types';

export const LibraryVisitors: React.FC<{ mode: 'library' | 'visitors' }> = ({ mode }) => {
  const [books, setBooks] = useState<LibraryBook[]>([]);
  const [issues, setIssues] = useState<BookIssue[]>([]);
  const [visitors, setVisitors] = useState<VisitorRecord[]>([]);

  // Book form
  const [bTitle, setBTitle] = useState('');
  const [bAuthor, setBAuthor] = useState('');
  const [bCopies, setBCopies] = useState('5');

  // Issue form
  const [issueBookId, setIssueBookId] = useState('');
  const [issueAdm, setIssueAdm] = useState('');
  const [issueName, setIssueName] = useState('');

  // Visitor form
  const [vName, setVName] = useState('');
  const [vPhone, setVPhone] = useState('');
  const [vNic, setVNic] = useState('');
  const [vTo, setVTo] = useState('Principal Office');
  const [vPurpose, setVPurpose] = useState('');

  const loadData = async () => {
    if (mode === 'library') {
      const [b, i] = await Promise.all([window.api.listBooks(), window.api.listBookIssues()]);
      setBooks(b);
      setIssues(i);
      if (b.length > 0 && !issueBookId) setIssueBookId(String(b[0].id));
    } else {
      const v = await window.api.listVisitors();
      setVisitors(v);
    }
  };

  useEffect(() => {
    loadData();
  }, [mode]);

  const handleAddBook = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!bTitle) return;
    await window.api.addBook({ title: bTitle, author: bAuthor, total_copies: Number(bCopies) });
    setBTitle(''); setBAuthor('');
    loadData();
  };

  const handleIssueBook = async (e: React.FormEvent) => {
    e.preventDefault();
    const book = books.find((b) => String(b.id) === issueBookId);
    if (!book || !issueAdm) return;
    await window.api.issueBook({ book_id: book.id, book_title: book.title, admission_no: Number(issueAdm), student_name: issueName || `Adm #${issueAdm}` });
    setIssueAdm(''); setIssueName('');
    loadData();
  };

  const handleAddVisitor = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!vName) return;
    await window.api.addVisitor({ visitor_name: vName, phone: vPhone, nic: vNic, visit_to: vTo, purpose: vPurpose });
    setVName(''); setVPhone(''); setVNic(''); setVPurpose('');
    loadData();
  };

  if (mode === 'library') {
    return (
      <div className="space-y-4">
        <div>
          <h1 className="text-xl font-bold text-slate-900">School Library Management</h1>
          <p className="text-xs text-slate-500">Catalog books, track copies, and manage student book issues/returns</p>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
          <div className="space-y-4">
            <form onSubmit={handleAddBook} className="bg-white rounded-2xl border border-slate-200 shadow-sm p-5 space-y-3">
              <h2 className="font-bold text-slate-800 text-sm flex items-center gap-2"><BookOpen className="w-4 h-4 text-blue-600" /> Add Book</h2>
              <input type="text" required placeholder="Book Title *" value={bTitle} onChange={(e) => setBTitle(e.target.value)} className="w-full px-3 py-2 text-sm border border-slate-200 rounded-xl" />
              <input type="text" placeholder="Author" value={bAuthor} onChange={(e) => setBAuthor(e.target.value)} className="w-full px-3 py-2 text-sm border border-slate-200 rounded-xl" />
              <input type="number" placeholder="Copies" value={bCopies} onChange={(e) => setBCopies(e.target.value)} className="w-full px-3 py-2 text-sm border border-slate-200 rounded-xl" />
              <button type="submit" className="w-full py-2 bg-blue-600 hover:bg-blue-700 text-white rounded-xl text-sm font-semibold">Add to Catalog</button>
            </form>

            <form onSubmit={handleIssueBook} className="bg-white rounded-2xl border border-slate-200 shadow-sm p-5 space-y-3">
              <h2 className="font-bold text-slate-800 text-sm">Issue Book to Student</h2>
              <select value={issueBookId} onChange={(e) => setIssueBookId(e.target.value)} className="w-full px-3 py-2 text-sm border border-slate-200 rounded-xl bg-white">
                {books.map((b) => <option key={b.id} value={b.id}>{b.title} ({b.available_copies} avail)</option>)}
              </select>
              <input type="number" required placeholder="Student Adm # *" value={issueAdm} onChange={(e) => setIssueAdm(e.target.value)} className="w-full px-3 py-2 text-sm border border-slate-200 rounded-xl" />
              <input type="text" placeholder="Student Name" value={issueName} onChange={(e) => setIssueName(e.target.value)} className="w-full px-3 py-2 text-sm border border-slate-200 rounded-xl" />
              <button type="submit" disabled={books.length === 0} className="w-full py-2 bg-emerald-600 hover:bg-emerald-700 disabled:bg-slate-300 text-white rounded-xl text-sm font-semibold">Issue Book</button>
            </form>
          </div>

          <div className="lg:col-span-2 space-y-4">
            <div className="bg-white rounded-2xl border border-slate-200 shadow-sm overflow-auto max-h-[270px]">
              <table className="w-full text-sm text-left">
                <thead className="text-xs text-slate-500 uppercase bg-slate-50 border-b border-slate-200 sticky top-0">
                  <tr><th className="py-2.5 px-4">Title</th><th className="py-2.5 px-4">Author</th><th className="py-2.5 px-4 text-right">Available / Total</th></tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {books.map((b) => (
                    <tr key={b.id}><td className="py-2 px-4 font-medium">{b.title}</td><td className="py-2 px-4 text-slate-600">{b.author}</td><td className="py-2 px-4 text-right font-semibold">{b.available_copies} / {b.total_copies}</td></tr>
                  ))}
                  {books.length === 0 && <tr><td colSpan={3} className="py-8 text-center text-slate-400">No books in catalog yet.</td></tr>}
                </tbody>
              </table>
            </div>

            <div className="bg-white rounded-2xl border border-slate-200 shadow-sm overflow-auto max-h-[280px]">
              <table className="w-full text-sm text-left">
                <thead className="text-xs text-slate-500 uppercase bg-slate-50 border-b border-slate-200 sticky top-0">
                  <tr><th className="py-2.5 px-4">Book</th><th className="py-2.5 px-4">Student</th><th className="py-2.5 px-4">Issue Date</th><th className="py-2.5 px-4">Status</th><th className="py-2.5 px-4 text-right">Action</th></tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {issues.map((i) => (
                    <tr key={i.id}>
                      <td className="py-2 px-4 font-medium">{i.book_title}</td>
                      <td className="py-2 px-4">{i.student_name} (#{i.admission_no})</td>
                      <td className="py-2 px-4 text-xs text-slate-500">{i.issue_date}</td>
                      <td className="py-2 px-4"><span className={`px-2 py-0.5 text-xs rounded-full ${i.status === 'Returned' ? 'bg-emerald-50 text-emerald-700' : 'bg-amber-50 text-amber-700'}`}>{i.status}</span></td>
                      <td className="py-2 px-4 text-right">
                        {i.status === 'Issued' && (
                          <button onClick={async () => { await window.api.returnBook({ issue_id: i.id, book_id: i.book_id }); loadData(); }} className="px-2.5 py-1 bg-slate-900 text-white rounded-lg text-xs">Return</button>
                        )}
                      </td>
                    </tr>
                  ))}
                  {issues.length === 0 && <tr><td colSpan={5} className="py-8 text-center text-slate-400">No book issues recorded.</td></tr>}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-4">
      <div>
        <h1 className="text-xl font-bold text-slate-900">Gate & Visitor Register</h1>
        <p className="text-xs text-slate-500">Log campus visitors with check-in and check-out times</p>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        <form onSubmit={handleAddVisitor} className="bg-white rounded-2xl border border-slate-200 shadow-sm p-5 space-y-3 h-fit">
          <h2 className="font-bold text-slate-800 text-sm flex items-center gap-2"><LogIn className="w-4 h-4 text-blue-600" /> Check-In Visitor</h2>
          <input type="text" required placeholder="Visitor Name *" value={vName} onChange={(e) => setVName(e.target.value)} className="w-full px-3 py-2 text-sm border border-slate-200 rounded-xl" />
          <input type="text" placeholder="Phone #" value={vPhone} onChange={(e) => setVPhone(e.target.value)} className="w-full px-3 py-2 text-sm border border-slate-200 rounded-xl" />
          <input type="text" placeholder="CNIC #" value={vNic} onChange={(e) => setVNic(e.target.value)} className="w-full px-3 py-2 text-sm border border-slate-200 rounded-xl" />
          <input type="text" placeholder="Meeting / Visiting To" value={vTo} onChange={(e) => setVTo(e.target.value)} className="w-full px-3 py-2 text-sm border border-slate-200 rounded-xl" />
          <input type="text" placeholder="Purpose" value={vPurpose} onChange={(e) => setVPurpose(e.target.value)} className="w-full px-3 py-2 text-sm border border-slate-200 rounded-xl" />
          <button type="submit" className="w-full py-2.5 bg-blue-600 hover:bg-blue-700 text-white rounded-xl text-sm font-semibold flex items-center justify-center gap-1.5">
            <Plus className="w-4 h-4" /> Check-In Visitor
          </button>
        </form>

        <div className="lg:col-span-2 bg-white rounded-2xl border border-slate-200 shadow-sm overflow-auto max-h-[550px]">
          <table className="w-full text-sm text-left">
            <thead className="text-xs text-slate-500 uppercase bg-slate-50 border-b border-slate-200 sticky top-0">
              <tr><th className="py-3 px-4">Visitor</th><th className="py-3 px-4">Phone / CNIC</th><th className="py-3 px-4">Visit To</th><th className="py-3 px-4">In / Out</th><th className="py-3 px-4 text-right">Action</th></tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {visitors.map((v) => (
                <tr key={v.id}>
                  <td className="py-2.5 px-4 font-medium">{v.visitor_name}</td>
                  <td className="py-2.5 px-4 text-xs text-slate-600">{v.phone} {v.nic ? `/ ${v.nic}` : ''}</td>
                  <td className="py-2.5 px-4">{v.visit_to}</td>
                  <td className="py-2.5 px-4 text-xs">{v.visit_date} &bull; {v.time_in} - {v.time_out || 'Inside'}</td>
                  <td className="py-2.5 px-4 text-right">
                    {!v.time_out && (
                      <button onClick={async () => { await window.api.checkoutVisitor(v.id); loadData(); }} className="px-2.5 py-1 bg-slate-900 text-white rounded-lg text-xs inline-flex items-center gap-1">
                        <LogOut className="w-3 h-3" /> Check Out
                      </button>
                    )}
                  </td>
                </tr>
              ))}
              {visitors.length === 0 && <tr><td colSpan={5} className="py-12 text-center text-slate-400">No visitors logged yet.</td></tr>}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
};

import React, { useEffect, useState } from 'react';
import { PageSetupBar, PrintPaperSize } from './PageSetupBar';
import { OfficialSignature, useSchoolBranding } from './OfficialSignature';
import { buildStudentDocTitle } from '../utils/printTitle';
import { FindSetReprintModal, SetReprintLaunch } from './FindSetReprintModal';
import { FeeBillPrintView } from './FeeBillPrintView';

interface StudentPaymentHistoryPrintViewProps {
  admissionNo: number;
  studentInfo?: {
    admission_no: number;
    name: string;
    father_name?: string;
    class_name?: string;
    section?: string;
    family_no?: string;
    mobile?: string;
  };
  session?: string;
  onBack: () => void;
}

function fmtDate(d?: string) {
  if (!d) return '-';
  const s = String(d).slice(0, 10);
  if (/^\d{4}-\d{2}-\d{2}$/.test(s)) {
    const [y, m, dd] = s.split('-');
    return `${dd}/${m}/${y}`;
  }
  return s;
}

function fmtDateTime(payDate?: string, createdAt?: string): string {
  const datePart = fmtDate(payDate);
  if (!createdAt) return datePart;
  const parsed = new Date(createdAt.includes('T') ? createdAt : createdAt.replace(' ', 'T'));
  if (!Number.isNaN(parsed.getTime())) {
    const timePart = parsed.toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit', hour12: true });
    return `${datePart} ${timePart}`;
  }
  const timeMatch = String(createdAt).match(/(\d{1,2}:\d{2})/);
  return timeMatch ? `${datePart} ${timeMatch[1]}` : datePart;
}

export const StudentPaymentHistoryPrintView: React.FC<StudentPaymentHistoryPrintViewProps> = ({
  admissionNo,
  studentInfo,
  session = '2026-2027',
  onBack,
}) => {
  const branding = useSchoolBranding();
  const [paperSize, setPaperSize] = useState<PrintPaperSize>('A4 portrait');
  const [khata, setKhata] = useState<any>(null);
  const [student, setStudent] = useState<any>(studentInfo || null);
  const [docMeta, setDocMeta] = useState<{ doc_id: string; version: number } | null>(null);
  const [loading, setLoading] = useState(true);
  const [showFindSet, setShowFindSet] = useState(false);
  const [reprintLaunch, setReprintLaunch] = useState<SetReprintLaunch | null>(null);

  useEffect(() => {
    let active = true;
    (async () => {
      setLoading(true);
      try {
        const [k, sList] = await Promise.all([
          window.api.getStudentKhata({ admission_no: admissionNo, session }),
          studentInfo ? Promise.resolve([]) : window.api.listStudents({ search: String(admissionNo) }),
        ]);
        if (!active) return;
        setKhata(k);
        if (!studentInfo && sList.length > 0) {
          const found = sList.find((x: any) => Number(x.admission_no) === Number(admissionNo)) || sList[0];
          setStudent(found);
        }
        try {
          const doc = await window.api.issuePdfDocument({
            doc_type: 'STUDENT_KHATA',
            admission_no: admissionNo,
            month_name: '',
            session,
            payload: { txCount: k?.transactions?.length || 0 },
            actor_id: branding?.admin_name || 'Admin',
          });
          if (active && doc?.doc_id) setDocMeta({ doc_id: doc.doc_id, version: doc.version });
        } catch {
          // non-blocking
        }
      } finally {
        if (active) setLoading(false);
      }
    })();
    return () => { active = false; };
  }, [admissionNo, session]);

  const txs: any[] = khata?.transactions || [];
  const bills: any[] = khata?.bills || [];

  const activeTxs = txs.filter((t) => Number(t.is_reversed) !== 1 && t.entry_type !== 'REVERSAL');
  const totalPaidAll = activeTxs.reduce((s, t) => s + (Number(t.amount) || 0), 0);
  const totalBilledAll = bills.reduce((s, b) => s + (Number(b.total_amount) || 0), 0);
  const totalBalanceAll = bills.reduce((s, b) => s + (Number(b.balance) || 0), 0);

  // Group counts per month so we can highlight when a parent paid multiple times in a month
  const monthPayCounts: Record<string, number> = {};
  for (const t of activeTxs) {
    const m = t.month_name || 'General';
    monthPayCounts[m] = (monthPayCounts[m] || 0) + 1;
  }

  const sName = student?.name || activeTxs[0]?.student_name || `Admission #${admissionNo}`;
  const fName = student?.father_name || activeTxs[0]?.father_name || '';
  const clsName = student?.class_name || activeTxs[0]?.class_name || '';
  const sec = student?.section || activeTxs[0]?.section || '';
  const docTitle = buildStudentDocTitle(
    { admission_no: admissionNo, name: sName, class_name: clsName, section: sec },
    `Payment History (${session})`
  );

  if (reprintLaunch) {
    return (
      <FeeBillPrintView
        printType={reprintLaunch.printType}
        month={reprintLaunch.monthLabel}
        session={session}
        schoolName={branding?.school_name || 'School Management Pro'}
        schoolAddress={branding?.address || ''}
        schoolPhone={branding?.phone || ''}
        bankAccountNo=""
        secondaryBankText=""
        expiryDate=""
        settings={{
          bill_heading: 'Fee Bill',
          secondary_bank_text: '',
          bottom_note: '',
          print_new_voucher: false,
          print_picture: true,
          print_family_no: false,
          auto_save: false,
          upload_copies: 3,
          expiry_date: '',
          custom_months: [],
        }}
        rows={reprintLaunch.rows}
        activeRow={reprintLaunch.rows[0]}
        bulkRows={reprintLaunch.rows}
        isReceipt={Boolean(reprintLaunch.isReceipt)}
        onClose={() => setReprintLaunch(null)}
      />
    );
  }

  return (
    <div className="min-h-screen bg-slate-200 p-3 print:bg-white print:p-0">
      <PageSetupBar
        title={docTitle}
        documentTitle={docTitle}
        defaultSize={paperSize}
        onSizeChange={setPaperSize}
        loading={loading}
        extraPrintActions={
          <button
            type="button"
            onClick={() => setShowFindSet(true)}
            className="px-2.5 py-1 bg-amber-100 hover:bg-amber-200 border border-amber-400 text-amber-950 rounded-lg text-xs font-bold"
          >
            Find Set / Reprint
          </button>
        }
        onClose={onBack}
      />
      {showFindSet && (
        <FindSetReprintModal
          session={session}
          initialAdmissionNo={admissionNo}
          initialTitle={`Saved Voucher Sets — Student #${admissionNo}`}
          onLaunchReprint={(payload) => {
            setShowFindSet(false);
            setReprintLaunch(payload);
          }}
          onClose={() => setShowFindSet(false)}
        />
      )}

      <div
        className="print-sheet bg-white mx-auto p-5 border border-slate-300 shadow-sm text-black text-xs print:border-0 print:shadow-none"
        style={{ maxWidth: paperSize.includes('landscape') ? '1050px' : '780px' }}
      >
        {/* Header */}
        <div className="flex items-start justify-between gap-3 border-b-2 border-black pb-2.5 mb-3">
          <img
            src={branding?.logo_data || '/api/asset/mono.jpg'}
            alt=""
            className="w-14 h-14 object-contain shrink-0"
            onError={(e) => { (e.target as HTMLImageElement).style.display = 'none'; }}
          />
          <div className="flex-1 text-center leading-tight">
            <div className="text-lg font-extrabold uppercase tracking-wide">
              {branding?.school_name || 'Native School For Girls High School'}
            </div>
            <div className="text-[11px] font-semibold text-slate-700">
              {branding?.address || '34-I, A-2 Township, Lahore.'}
              {branding?.phone ? ` • Ph: ${branding.phone}` : ''}
            </div>
            <div className="mt-1 inline-block bg-black text-white px-3 py-0.5 text-[11px] font-bold uppercase tracking-wider">
              Student Fee Payment History &amp; Ledger ({session})
            </div>
          </div>
          <div className="text-right text-[10px] font-mono shrink-0 leading-snug">
            <div><strong>Printed:</strong> {new Date().toLocaleDateString('en-GB')}</div>
            {docMeta && <div><strong>Doc:</strong> {docMeta.doc_id}</div>}
          </div>
        </div>

        {/* Student Info */}
        <div className="grid grid-cols-2 sm:grid-cols-3 gap-x-4 gap-y-1.5 bg-slate-50 border border-black p-2.5 mb-3 text-[11px]">
          <div><strong>Admission No.:</strong> <span className="font-mono font-bold">{admissionNo}</span></div>
          <div><strong>Student's Name:</strong> <span className="font-bold uppercase">{sName}</span></div>
          <div><strong>Father's Name:</strong> <span className="uppercase">{fName || '-'}</span></div>
          <div><strong>Class &amp; Section:</strong> {clsName ? `${clsName} ${sec}` : '-'}</div>
          <div><strong>Family No.:</strong> <span className="font-mono">{student?.family_no || String(admissionNo)}</span></div>
          <div><strong>Mobile:</strong> <span className="font-mono">{student?.mobile || activeTxs[0]?.mobile || '-'}</span></div>
        </div>

        {/* Summary Strip */}
        <div className="grid grid-cols-3 gap-2 mb-3 text-center">
          <div className="border border-black p-2 bg-slate-50">
            <div className="text-[10px] uppercase font-bold text-slate-600">Total Billed ({session})</div>
            <div className="text-sm font-extrabold font-mono">Rs. {totalBilledAll.toLocaleString()}</div>
          </div>
          <div className="border border-black p-2 bg-emerald-50">
            <div className="text-[10px] uppercase font-bold text-emerald-800">Total Paid ({activeTxs.length} Payments)</div>
            <div className="text-sm font-extrabold font-mono text-emerald-900">Rs. {totalPaidAll.toLocaleString()}</div>
          </div>
          <div className="border border-black p-2 bg-red-50">
            <div className="text-[10px] uppercase font-bold text-red-800">Current Balance Due</div>
            <div className="text-sm font-extrabold font-mono text-red-900">Rs. {totalBalanceAll.toLocaleString()}</div>
          </div>
        </div>

        {loading ? (
          <div className="py-10 text-center text-slate-500">Loading student payment history...</div>
        ) : (
          <>
            {/* Chronological Payment Transactions (Date-wise, shows multiple payments per month) */}
            <div className="font-bold text-[11px] uppercase tracking-wide mb-1">
              1. Date-Wise Fee Payment Transactions (Every Receipt &amp; Installment)
            </div>
            <table className="w-full border-collapse border border-black text-[10.5px] mb-4">
              <thead>
                <tr className="bg-slate-100 font-bold">
                  <th className="border border-black px-1.5 py-1 text-center w-8">Sr#</th>
                  <th className="border border-black px-1.5 py-1 text-center w-36">Date &amp; Time Paid</th>
                  <th className="border border-black px-1.5 py-1 text-center w-28">Receipt #</th>
                  <th className="border border-black px-1.5 py-1 text-center w-24">Month</th>
                  <th className="border border-black px-1.5 py-1 text-center w-20">Method</th>
                  <th className="border border-black px-2 py-1 text-right w-24">Amount Paid</th>
                  <th className="border border-black px-2 py-1 text-left">Remarks / Status</th>
                </tr>
              </thead>
              <tbody>
                {txs.map((t, idx) => {
                  const isRev = Number(t.is_reversed) === 1 || t.entry_type === 'REVERSAL';
                  const mName = t.month_name || 'General';
                  const multiInMonth = !isRev && (monthPayCounts[mName] || 0) > 1;
                  return (
                    <tr key={t.id} className={isRev ? 'bg-red-50/70 text-slate-500 line-through' : ''}>
                      <td className="border border-black px-1.5 py-1 text-center">{idx + 1}</td>
                      <td className="border border-black px-1.5 py-1 text-center font-mono font-bold whitespace-nowrap">{fmtDateTime(t.pay_date, t.created_at)}</td>
                      <td className="border border-black px-1.5 py-1 text-center font-mono">{t.invoice_id || `#${t.id}`}</td>
                      <td className="border border-black px-1.5 py-1 text-center font-semibold">
                        {mName}
                        {multiInMonth && <span className="ml-1 text-[9px] text-blue-700 font-bold">(Installment)</span>}
                      </td>
                      <td className="border border-black px-1.5 py-1 text-center">{t.payment_method || 'Cash'}</td>
                      <td className="border border-black px-2 py-1 text-right font-mono font-bold">
                        {Number(t.amount || 0).toLocaleString()}
                      </td>
                      <td className="border border-black px-2 py-1 text-[10px]">
                        {t.entry_type === 'REVERSAL'
                          ? `REVERSAL (${t.note || ''})`
                          : isRev
                          ? `REVERSED — ${t.note || ''}`
                          : t.note || (t.received_by ? `Received by ${t.received_by}` : 'Received')}
                      </td>
                    </tr>
                  );
                })}
                {txs.length === 0 && (
                  <tr>
                    <td colSpan={7} className="border border-black py-4 text-center text-slate-500">
                      No payment transactions recorded for {session}.
                    </td>
                  </tr>
                )}
              </tbody>
              {activeTxs.length > 0 && (
                <tfoot>
                  <tr className="bg-slate-100 font-extrabold">
                    <td colSpan={5} className="border border-black px-2 py-1 text-right">Total Received ({activeTxs.length} active receipts):</td>
                    <td className="border border-black px-2 py-1 text-right font-mono">Rs. {totalPaidAll.toLocaleString()}</td>
                    <td className="border border-black px-2 py-1"></td>
                  </tr>
                </tfoot>
              )}
            </table>

            {/* Monthly Bill Breakdown */}
            <div className="font-bold text-[11px] uppercase tracking-wide mb-1">
              2. Monthly Fee Bill &amp; Carry-Forward Summary
            </div>
            <table className="w-full border-collapse border border-black text-[10.5px] mb-6">
              <thead>
                <tr className="bg-slate-100 font-bold">
                  <th className="border border-black px-2 py-1 text-left">Month</th>
                  <th className="border border-black px-2 py-1 text-right">Billed Total</th>
                  <th className="border border-black px-2 py-1 text-right">Paid</th>
                  <th className="border border-black px-2 py-1 text-right">Arrears Moved</th>
                  <th className="border border-black px-2 py-1 text-right">Open Balance</th>
                  <th className="border border-black px-2 py-1 text-left">Date &amp; Time Paid</th>
                  <th className="border border-black px-2 py-1 text-center">Status</th>
                </tr>
              </thead>
              <tbody>
                {bills.map((b) => {
                  const monthTxs = activeTxs.filter(
                    (tx) => String(tx.month_name || '').toLowerCase() === String(b.month_name || '').toLowerCase()
                  );
                  return (
                    <tr key={b.id}>
                      <td className="border border-black px-2 py-1 font-bold">{b.month_name}</td>
                      <td className="border border-black px-2 py-1 text-right font-mono">{Number(b.total_amount || 0).toLocaleString()}</td>
                      <td className="border border-black px-2 py-1 text-right font-mono text-emerald-800 font-bold">{Number(b.paid_amount || 0).toLocaleString()}</td>
                      <td className="border border-black px-2 py-1 text-right font-mono">{Number(b.arrears_transferred || 0).toLocaleString()}</td>
                      <td className="border border-black px-2 py-1 text-right font-mono text-red-700 font-bold">{Number(b.balance || 0).toLocaleString()}</td>
                      <td className="border border-black px-2 py-1 font-mono text-[9.5px] whitespace-nowrap">
                        {monthTxs.length > 0 ? (
                          <div className="space-y-0.5">
                            {monthTxs.map((tx, i) => (
                              <div key={`${tx.id || i}`}>
                                {fmtDateTime(tx.pay_date, tx.created_at)}
                                {monthTxs.length > 1 && (
                                  <span className="ml-1 text-emerald-700 font-bold">(Rs. {Number(tx.amount || 0).toLocaleString()})</span>
                                )}
                              </div>
                            ))}
                          </div>
                        ) : (
                          <span className="text-slate-400">-</span>
                        )}
                      </td>
                      <td className="border border-black px-2 py-1 text-center font-semibold">
                        {b.settlement_state || b.status || 'Unpaid'}
                        {b.settled_in_period ? ` (${b.settled_in_period})` : ''}
                      </td>
                    </tr>
                  );
                })}
                {bills.length === 0 && (
                  <tr>
                    <td colSpan={7} className="border border-black py-4 text-center text-slate-500">
                      No monthly fee bills generated for {session}.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </>
        )}

        {/* Signatures */}
        <div className="mt-8 pt-4 flex items-end justify-between gap-6">
          <OfficialSignature role="accountant" label="Accountant / Cashier" />
          {branding?.stamp_data && (
            <img src={branding.stamp_data} alt="Official Stamp" className="h-14 object-contain opacity-90" />
          )}
          <OfficialSignature role="principal" label="Principal" />
        </div>
      </div>
    </div>
  );
};

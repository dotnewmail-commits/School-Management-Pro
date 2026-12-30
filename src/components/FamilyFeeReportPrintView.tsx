import React, { useEffect, useState } from 'react';
import { ArrowLeft, MessageCircle, Printer, Users } from 'lucide-react';
import { OfficialSignature, useSchoolBranding } from './OfficialSignature';
import { printWithTitle, waitForPrintReady } from '../utils/printTitle';

interface FamilyFeeReportPrintViewProps {
  familyNo?: string;
  fatherNic?: string;
  admissionNo?: number;
  session: string;
  onBack: () => void;
}

function fmtDateTime(payDate?: string, createdAt?: string): string {
  const rawD = String(payDate || '').trim().slice(0, 10);
  const datePart = /^\d{4}-\d{2}-\d{2}$/.test(rawD)
    ? (() => { const [y, m, dd] = rawD.split('-'); return `${dd}/${m}/${y}`; })()
    : (rawD || '-');
  if (!createdAt) return datePart;
  const parsed = new Date(createdAt.includes('T') ? createdAt : createdAt.replace(' ', 'T'));
  if (!Number.isNaN(parsed.getTime())) {
    const timePart = parsed.toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit', hour12: true });
    return `${datePart} ${timePart}`;
  }
  const timeMatch = String(createdAt).match(/(\d{1,2}:\d{2})/);
  return timeMatch ? `${datePart} ${timeMatch[1]}` : datePart;
}

export const FamilyFeeReportPrintView: React.FC<FamilyFeeReportPrintViewProps> = ({
  familyNo,
  fatherNic,
  admissionNo,
  session,
  onBack,
}) => {
  const branding = useSchoolBranding();
  const [report, setReport] = useState<any>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  useEffect(() => {
    let active = true;
    setLoading(true);
    setError('');
    window.api
      .getFamilyFeeReport({
        family_no: familyNo,
        father_nic: fatherNic,
        admission_no: admissionNo,
        session,
      })
      .then((res: any) => {
        if (!active) return;
        setReport(res);
      })
      .catch((err: any) => {
        if (!active) return;
        setError(err?.message || 'Failed to load family fee report.');
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [familyNo, fatherNic, admissionNo, session]);

  const printDate = new Date().toLocaleDateString('en-GB', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  });

  const allTransactions = (report?.siblings || [])
    .flatMap((sib: any) =>
      (sib.transactions || []).map((tx: any) => ({
        ...tx,
        sibling_name: sib.name,
        sibling_class: `${sib.class_name || ''} ${sib.section || ''}`.trim(),
        admission_no: sib.admission_no,
      }))
    )
    .sort((a: any, b: any) => {
      const d = String(a.pay_date || '').localeCompare(String(b.pay_date || ''));
      return d !== 0 ? d : Number(a.id || 0) - Number(b.id || 0);
    });

  const docTitle = `Family_Fee_Report_${report?.family_no || familyNo || admissionNo || 'Family'}_${session}`;

  return (
    <div className="h-full overflow-y-auto bg-slate-100 p-3 print:h-auto print:overflow-visible print:bg-white print:p-0">
      <style>{`@media print { @page { size: A4 portrait; margin: 8mm; } tfoot { display: table-row-group; } }`}</style>
      {/* Toolbar */}
      <div className="no-print max-w-[210mm] mx-auto mb-3 bg-white border border-slate-300 rounded-xl px-4 py-2.5 flex flex-wrap items-center justify-between gap-2 shadow-sm">
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={onBack}
            className="px-3 py-1.5 rounded-lg border border-slate-300 bg-white hover:bg-slate-50 text-xs font-bold flex items-center gap-1.5"
          >
            <ArrowLeft className="w-3.5 h-3.5" /> Back
          </button>
          <span className="text-sm font-bold text-slate-800 flex items-center gap-1.5">
            <Users className="w-4 h-4 text-indigo-600" />
            Family Siblings Fee &amp; Payment History Report
          </span>
        </div>
        <div className="flex items-center gap-2">
          <button
            type="button"
            disabled={loading || !report}
            onClick={async () => {
              await waitForPrintReady();
              await window.api.exportPdfForWhatsApp({
                title: docTitle,
                paperSize: 'A4 portrait',
                noMargin: true,
                phone: report?.mobile || '',
                text: `Assalam-o-Alaikum, please find attached Family Fee Statement (${report?.family_no || ''}, Total Paid: Rs. ${Number(report?.totals?.total_paid || 0).toLocaleString()}, Balance Due: Rs. ${Number(report?.totals?.current_due || 0).toLocaleString()}).`,
              });
            }}
            className="px-3.5 py-1.5 rounded-lg bg-green-600 hover:bg-green-700 text-white text-xs font-bold flex items-center gap-1.5 shadow-sm disabled:opacity-50"
          >
            <MessageCircle className="w-3.5 h-3.5" /> WhatsApp PDF
          </button>
          <button
            type="button"
            onClick={() => printWithTitle(docTitle)}
            disabled={loading || !report}
            className="px-4 py-1.5 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-bold flex items-center gap-1.5 shadow-sm disabled:opacity-50"
          >
            <Printer className="w-3.5 h-3.5" /> Print / Save PDF
          </button>
        </div>
      </div>

      {/* A4 Sheet */}
      <div className="max-w-[210mm] mx-auto bg-white border border-slate-300 shadow-sm p-6 print:border-0 print:shadow-none print:p-4 text-[11px] text-slate-900">
        {loading ? (
          <div className="py-12 text-center text-slate-500 font-semibold">Loading family fee statement...</div>
        ) : error ? (
          <div className="py-12 text-center text-red-600 font-semibold">{error}</div>
        ) : !report || (report.siblings || []).length === 0 ? (
          <div className="py-12 text-center text-slate-500 font-semibold">
            No students found for this Family No. or Father CNIC.
          </div>
        ) : (
          <div className="space-y-4">
            {/* School Header */}
            <div className="flex items-center justify-between border-b-2 border-slate-800 pb-3">
              <div className="flex items-center gap-3">
                <img
                  src="/api/asset/mono.jpg"
                  alt=""
                  className="w-14 h-14 object-contain shrink-0"
                  onError={(e) => { (e.target as HTMLImageElement).style.display = 'none'; }}
                />
                <div>
                  <h1 className="text-lg font-extrabold uppercase tracking-wide text-slate-900">
                    {branding?.school_name || 'School Management Pro'}
                  </h1>
                  <div className="text-[11px] text-slate-600 font-medium">{branding?.address || ''}</div>
                  <div className="text-[10px] text-slate-500">{branding?.phone || ''}</div>
                </div>
              </div>
              <div className="text-right">
                <div className="text-sm font-extrabold uppercase text-indigo-800">
                  Family Siblings Fee Report
                </div>
                <div className="text-[11px] font-semibold text-slate-700">Session: {report.session}</div>
                <div className="text-[10px] text-slate-500">Print Date: {printDate}</div>
              </div>
            </div>

            {/* Family Info & KPI Strip */}
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 bg-slate-50 border border-slate-300 rounded-lg p-2.5">
              <div>
                <div className="text-[10px] text-slate-500 uppercase font-bold">Family No.</div>
                <div className="font-mono font-extrabold text-indigo-800 text-xs">{report.family_no}</div>
              </div>
              <div>
                <div className="text-[10px] text-slate-500 uppercase font-bold">Father's Name</div>
                <div className="font-bold text-slate-900">{report.father_name || '--'}</div>
              </div>
              <div>
                <div className="text-[10px] text-slate-500 uppercase font-bold">Father CNIC</div>
                <div className="font-mono font-semibold text-slate-800">{report.father_nic || '--'}</div>
              </div>
              <div>
                <div className="text-[10px] text-slate-500 uppercase font-bold">Contact / Siblings</div>
                <div className="font-semibold text-slate-800">
                  {report.mobile || '--'} &bull; <strong>{report.totals.sibling_count} Sibling(s)</strong>
                </div>
              </div>
            </div>

            <div className="grid grid-cols-4 gap-2 text-center">
              <div className="border border-slate-300 rounded-lg p-2 bg-white">
                <div className="text-[10px] uppercase font-bold text-slate-500">Total Net Billed</div>
                <div className="text-sm font-extrabold font-mono text-slate-900">
                  Rs. {Number(report.totals.total_billed || 0).toLocaleString()}
                </div>
              </div>
              <div className="border border-amber-300 rounded-lg p-2 bg-amber-50/60">
                <div className="text-[10px] uppercase font-bold text-amber-800">Total Family Discount</div>
                <div className="text-sm font-extrabold font-mono text-amber-800">
                  Rs. {Number(report.totals.total_discount || 0).toLocaleString()}
                </div>
              </div>
              <div className="border border-emerald-300 rounded-lg p-2 bg-emerald-50/60">
                <div className="text-[10px] uppercase font-bold text-emerald-800">Total Paid</div>
                <div className="text-sm font-extrabold font-mono text-emerald-800">
                  Rs. {Number(report.totals.total_paid || 0).toLocaleString()}
                </div>
              </div>
              <div className="border border-rose-300 rounded-lg p-2 bg-rose-50/60">
                <div className="text-[10px] uppercase font-bold text-rose-800">Remaining Due</div>
                <div className="text-sm font-extrabold font-mono text-rose-700">
                  Rs. {Number(report.totals.current_due || 0).toLocaleString()}
                </div>
              </div>
            </div>

            {/* Section 1: Siblings Breakdown */}
            <div>
              <h2 className="text-xs font-extrabold uppercase tracking-wider text-slate-800 mb-1.5">
                1. Siblings Fee &amp; Discount Breakdown
              </h2>
              <table className="w-full border-collapse border border-slate-400 text-[10.5px]">
                <thead className="bg-slate-100 font-bold text-slate-800">
                  <tr>
                    <th className="border border-slate-400 px-2 py-1 text-center">Adm #</th>
                    <th className="border border-slate-400 px-2 py-1 text-left">Student Name</th>
                    <th className="border border-slate-400 px-2 py-1 text-left">Class</th>
                    <th className="border border-slate-400 px-2 py-1 text-center">Status</th>
                    <th className="border border-slate-400 px-2 py-1 text-right">Tuition</th>
                    <th className="border border-slate-400 px-2 py-1 text-right">Discount</th>
                    <th className="border border-slate-400 px-2 py-1 text-right">Other/Fine</th>
                    <th className="border border-slate-400 px-2 py-1 text-right">Net Billed</th>
                    <th className="border border-slate-400 px-2 py-1 text-right">Paid</th>
                    <th className="border border-slate-400 px-2 py-1 text-right">Due Balance</th>
                  </tr>
                </thead>
                <tbody>
                  {report.siblings.map((sib: any) => (
                    <tr key={sib.admission_no}>
                      <td className="border border-slate-300 px-2 py-1 text-center font-mono font-bold">{sib.admission_no}</td>
                      <td className="border border-slate-300 px-2 py-1 font-semibold">{sib.name}</td>
                      <td className="border border-slate-300 px-2 py-1">{sib.class_name} {sib.section}</td>
                      <td className="border border-slate-300 px-2 py-1 text-center">{sib.status}</td>
                      <td className="border border-slate-300 px-2 py-1 text-right font-mono">{Number(sib.totals?.total_tuition ?? 0).toLocaleString()}</td>
                      <td className="border border-slate-300 px-2 py-1 text-right font-mono text-red-700">{Number(sib.totals?.total_discount ?? 0).toLocaleString()}</td>
                      <td className="border border-slate-300 px-2 py-1 text-right font-mono">{(Number(sib.totals?.total_other_charges ?? 0) + Number(sib.totals?.total_late_fine ?? 0)).toLocaleString()}</td>
                      <td className="border border-slate-300 px-2 py-1 text-right font-mono font-bold">{Number(sib.totals?.total_billed ?? 0).toLocaleString()}</td>
                      <td className="border border-slate-300 px-2 py-1 text-right font-mono font-bold text-emerald-700">{Number(sib.totals?.total_paid ?? 0).toLocaleString()}</td>
                      <td className="border border-slate-300 px-2 py-1 text-right font-mono font-bold text-rose-700">{Number(sib.totals?.current_due ?? 0).toLocaleString()}</td>
                    </tr>
                  ))}
                </tbody>
                <tfoot className="bg-slate-100 font-extrabold">
                  <tr>
                    <td colSpan={4} className="border border-slate-400 px-2 py-1 text-right uppercase">Family Total</td>
                    <td className="border border-slate-400 px-2 py-1 text-right font-mono">{report.totals.total_tuition.toLocaleString()}</td>
                    <td className="border border-slate-400 px-2 py-1 text-right font-mono text-red-700">{report.totals.total_discount.toLocaleString()}</td>
                    <td className="border border-slate-400 px-2 py-1 text-right font-mono">{(report.totals.total_other_charges + report.totals.total_late_fine).toLocaleString()}</td>
                    <td className="border border-slate-400 px-2 py-1 text-right font-mono">{report.totals.total_billed.toLocaleString()}</td>
                    <td className="border border-slate-400 px-2 py-1 text-right font-mono text-emerald-800">{report.totals.total_paid.toLocaleString()}</td>
                    <td className="border border-slate-400 px-2 py-1 text-right font-mono text-rose-800">{report.totals.current_due.toLocaleString()}</td>
                  </tr>
                </tfoot>
              </table>
            </div>

            {/* Section 2: Date-wise Payment Transactions */}
            <div>
              <h2 className="text-xs font-extrabold uppercase tracking-wider text-slate-800 mb-1.5">
                2. Payment Transactions History (Date-wise / Installments)
              </h2>
              <table className="w-full border-collapse border border-slate-400 text-[10.5px]">
                <thead className="bg-slate-100 font-bold text-slate-800">
                  <tr>
                    <th className="border border-slate-400 px-2 py-1 text-left">Date &amp; Time Paid</th>
                    <th className="border border-slate-400 px-2 py-1 text-left">Receipt #</th>
                    <th className="border border-slate-400 px-2 py-1 text-center">Adm #</th>
                    <th className="border border-slate-400 px-2 py-1 text-left">Student Name</th>
                    <th className="border border-slate-400 px-2 py-1 text-left">Month</th>
                    <th className="border border-slate-400 px-2 py-1 text-left">Method</th>
                    <th className="border border-slate-400 px-2 py-1 text-left">Received By</th>
                    <th className="border border-slate-400 px-2 py-1 text-right">Amount Paid</th>
                  </tr>
                </thead>
                <tbody>
                  {allTransactions.map((tx: any, idx: number) => (
                    <tr key={`${tx.id || tx.invoice_id}-${idx}`}>
                      <td className="border border-slate-300 px-2 py-1 font-mono whitespace-nowrap">{fmtDateTime(tx.pay_date, tx.created_at)}</td>
                      <td className="border border-slate-300 px-2 py-1 font-mono">{tx.invoice_id}</td>
                      <td className="border border-slate-300 px-2 py-1 text-center font-mono font-bold">{tx.admission_no}</td>
                      <td className="border border-slate-300 px-2 py-1 font-semibold">{tx.sibling_name} ({tx.sibling_class})</td>
                      <td className="border border-slate-300 px-2 py-1">{tx.month_name}</td>
                      <td className="border border-slate-300 px-2 py-1">{tx.payment_method || 'Cash'}</td>
                      <td className="border border-slate-300 px-2 py-1">{tx.received_by || 'Admin'}</td>
                      <td className="border border-slate-300 px-2 py-1 text-right font-mono font-bold text-emerald-700">
                        {Number(tx.amount || 0).toLocaleString()}
                      </td>
                    </tr>
                  ))}
                  {allTransactions.length === 0 && (
                    <tr>
                      <td colSpan={8} className="border border-slate-300 px-2 py-4 text-center text-slate-500">
                        No payments recorded yet for this family in {report.session}.
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>

            {/* Section 3: Month-wise Bill Ledger per Sibling */}
            <div>
              <h2 className="text-xs font-extrabold uppercase tracking-wider text-slate-800 mb-1.5">
                3. Month-wise Voucher &amp; Arrears Ledger by Sibling
              </h2>
              <div className="space-y-2.5">
                {report.siblings.map((sib: any) => (
                  <div key={sib.admission_no} className="border border-slate-300 rounded overflow-hidden">
                    <div className="bg-slate-100 px-2.5 py-1 font-bold text-slate-900 flex justify-between">
                      <span>#{sib.admission_no} &mdash; {sib.name} ({sib.class_name} {sib.section})</span>
                      <span>Current Due: Rs. {sib.totals.current_due.toLocaleString()}</span>
                    </div>
                    <table className="w-full border-collapse text-[10px]">
                      <thead className="bg-slate-50 border-t border-b border-slate-300">
                        <tr>
                          <th className="px-2 py-1 text-left">Month</th>
                          <th className="px-2 py-1 text-left">Voucher #</th>
                          <th className="px-2 py-1 text-right">Tuition</th>
                          <th className="px-2 py-1 text-right">Discount</th>
                          <th className="px-2 py-1 text-right">Arrears</th>
                          <th className="px-2 py-1 text-right">Total Due</th>
                          <th className="px-2 py-1 text-right">Paid</th>
                          <th className="px-2 py-1 text-right">Balance</th>
                          <th className="px-2 py-1 text-left">Date &amp; Time Paid</th>
                          <th className="px-2 py-1 text-center">Status</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-200">
                        {(sib.bills || []).map((b: any) => {
                          const monthTxs = (sib.transactions || []).filter(
                            (tx: any) =>
                              Number(tx.is_reversed) !== 1 &&
                              tx.entry_type !== 'REVERSAL' &&
                              String(tx.month_name || '').toLowerCase() === String(b.month_name || '').toLowerCase()
                          );
                          return (
                            <tr key={b.id}>
                              <td className="px-2 py-1 font-semibold">{b.month_name}</td>
                              <td className="px-2 py-1 font-mono">{b.bill_no || '-'}</td>
                              <td className="px-2 py-1 text-right font-mono">{Number(b.tuition_fee || 0).toLocaleString()}</td>
                              <td className="px-2 py-1 text-right font-mono text-red-700">{Math.abs(Number(b.discount || 0)).toLocaleString()}</td>
                              <td className="px-2 py-1 text-right font-mono">{Number(b.arrears || 0).toLocaleString()}</td>
                              <td className="px-2 py-1 text-right font-mono font-bold">{Number(b.total_amount || 0).toLocaleString()}</td>
                              <td className="px-2 py-1 text-right font-mono text-emerald-700">{Number(b.paid_amount || 0).toLocaleString()}</td>
                              <td className="px-2 py-1 text-right font-mono font-bold text-rose-700">{Number(b.balance || 0).toLocaleString()}</td>
                              <td className="px-2 py-1 font-mono text-[9.5px] whitespace-nowrap">
                                {monthTxs.length > 0 ? (
                                  <div className="space-y-0.5">
                                    {monthTxs.map((tx: any, i: number) => (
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
                              <td className="px-2 py-1 text-center">{b.settlement_state || b.status}</td>
                            </tr>
                          );
                        })}
                        {(sib.bills || []).length === 0 && (
                          <tr>
                            <td colSpan={9} className="px-2 py-2 text-center text-slate-400">No monthly bills generated yet.</td>
                          </tr>
                        )}
                      </tbody>
                    </table>
                  </div>
                ))}
              </div>
            </div>

            <div className="pt-4 border-t border-slate-300 flex items-end justify-between">
              <div className="text-[10px] text-slate-500">
                Generated by School Management Pro &bull; Print Date: {printDate}
              </div>
              <OfficialSignature label="Accountant / Principal Signature" />
            </div>
          </div>
        )}
      </div>
    </div>
  );
};

function runFinancialHealthCheck(db, payload = {}) {
  const session = String(payload.session || '').trim();
  const issues = [];
  const addIssue = (severity, module, recordRef, expectedAmount, actualAmount, reason, recommendedAction) => {
    issues.push({
      severity, // 'RED' | 'AMBER'
      module,
      recordRef,
      expectedAmount: Math.round(Number(expectedAmount) || 0),
      actualAmount: Math.round(Number(actualAmount) || 0),
      difference: Math.round((Number(actualAmount) || 0) - (Number(expectedAmount) || 0)),
      reason,
      recommendedAction,
    });
  };

  // 1. Duplicate active fee bills
  const dupBills = db.queryAll(
    `SELECT admission_no, month_name, session, COUNT(*) AS c
     FROM fee_bills
     WHERE COALESCE(is_withdrawn, 0) = 0 ${session ? 'AND session = ?' : ''}
     GROUP BY admission_no, month_name, session
     HAVING c > 1`,
    session ? [session] : []
  );
  for (const d of dupBills) {
    addIssue('RED', 'Fee Bills', `Adm #${d.admission_no} • ${d.month_name} (${d.session})`, 1, d.c, 'Duplicate active fee bills for same student/month/session', 'Review and withdraw duplicate unpaid bill via Manage Fee Bills → Undo.');
  }

  // 2. Negative outstanding balances or balance formula mismatch
  const activeBills = db.queryAll(
    `SELECT id, admission_no, student_name, month_name, session, bill_no, total_amount, paid_amount, balance, COALESCE(arrears_transferred, 0) AS arrears_transferred
     FROM fee_bills
     WHERE COALESCE(is_withdrawn, 0) = 0 ${session ? 'AND session = ?' : ''}`,
    session ? [session] : []
  );
  let totalBilled = 0;
  let totalPaidOnBills = 0;
  let totalOutstanding = 0;
  for (const b of activeBills) {
    const tot = Math.round(Number(b.total_amount) || 0);
    const paid = Math.round(Number(b.paid_amount) || 0);
    const tr = Math.round(Number(b.arrears_transferred) || 0);
    const bal = Math.round(Number(b.balance) || 0);
    totalBilled += tot;
    totalPaidOnBills += paid;
    totalOutstanding += Math.max(0, bal);

    if (bal < 0) {
      addIssue('RED', 'Fee Bills', `Bill #${b.bill_no || b.id} (${b.student_name})`, 0, bal, 'Negative outstanding balance', 'Inspect receipt allocations and credit balance.');
    } else {
      const expectedBal = Math.max(0, tot - paid - tr);
      if (bal !== expectedBal) {
        addIssue('RED', 'Fee Bills', `Bill #${b.bill_no || b.id} (${b.student_name})`, expectedBal, bal, 'Bill balance does not match Total - Paid - Transferred', 'Run reconciliation audit or inspect bill ledger.');
      }
    }
  }

  // 3. Duplicate receipt numbers (invoice_id) & missing bill references
  const activeTxs = db.queryAll(
    `SELECT id, invoice_id, admission_no, bill_id, month_name, session, amount, payment_method, note
     FROM fee_transactions
     WHERE COALESCE(is_reversed, 0) = 0
       AND COALESCE(entry_type, 'PAYMENT') = 'PAYMENT'
       AND COALESCE(amount, 0) > 0
       ${session ? 'AND session = ?' : ''}`,
    session ? [session] : []
  );
  const invCounts = new Map();
  let totalCollectedTx = 0;
  let cashCollectedTx = 0;
  for (const tx of activeTxs) {
    const amt = Math.round(Number(tx.amount) || 0);
    totalCollectedTx += amt;
    const m = String(tx.payment_method || 'Cash').toLowerCase();
    if (!m.includes('bank') && !m.includes('online') && !m.includes('cheque')) {
      cashCollectedTx += amt;
    }
    const inv = String(tx.invoice_id || '').trim();
    if (inv) invCounts.set(inv, (invCounts.get(inv) || 0) + 1);
    if (!tx.bill_id && String(tx.note || '').toLowerCase().includes('fee collection')) {
      addIssue('AMBER', 'Fee Transactions', `Receipt ${inv || tx.id} (Adm #${tx.admission_no})`, 1, 0, 'Fee collection transaction missing bill_id link', 'Run ledger reconciliation to link receipt to bill.');
    }
  }
  for (const [inv, count] of invCounts.entries()) {
    if (count > 1) {
      addIssue('RED', 'Fee Collection', `Receipt ${inv}`, 1, count, 'Duplicate active receipt number found', 'Inspect duplicate receipt and reverse erroneous entry if duplicated.');
    }
  }

  // 4. Carry-forward transfer consistency
  try {
    const badTransfers = db.queryAll(
      `SELECT id, admission_no, from_month, to_month, amount, settled_amount
       FROM carry_forward_transfers
       WHERE settled_amount > amount ${session ? 'AND session = ?' : ''}`,
      session ? [session] : []
    );
    for (const tr of badTransfers) {
      addIssue('RED', 'Carry-Forward Ledger', `Transfer #${tr.id} (Adm #${tr.admission_no} ${tr.from_month}->${tr.to_month})`, tr.amount, tr.settled_amount, 'Settled carry-forward amount exceeds transferred amount', 'Audit carry-forward allocations and receipt reversals.');
    }
  } catch {}

  // 5. Payroll check (if module_store has staff_payroll_db)
  try {
    const row = db.queryOne(`SELECT data_json FROM module_store WHERE store_key = 'staff_payroll_db'`);
    if (row?.data_json) {
      const payroll = JSON.parse(row.data_json);
      const runs = Array.isArray(payroll?.payrollRuns) ? payroll.payrollRuns : [];
      const seenPaid = new Map();
      for (const pr of runs) {
        if (String(pr.status || '').toLowerCase() !== 'paid') continue;
        const k = `${pr.empId || pr.staffId}:${pr.month}`;
        seenPaid.set(k, (seenPaid.get(k) || 0) + 1);
      }
      for (const [k, cnt] of seenPaid.entries()) {
        if (cnt > 1) {
          addIssue('RED', 'Staff Payroll', `Staff/Month ${k}`, 1, cnt, 'Duplicate paid salary run for same staff and month', 'Verify payroll disbursement history.');
        }
      }
    }
  } catch {}

  const redCount = issues.filter((i) => i.severity === 'RED').length;
  const amberCount = issues.filter((i) => i.severity === 'AMBER').length;
  const overallStatus = redCount > 0 ? 'RED' : amberCount > 0 ? 'AMBER' : 'GREEN';

  return {
    checkedAt: new Date().toISOString(),
    session: session || 'All Sessions',
    overallStatus, // GREEN | AMBER | RED
    redCount,
    amberCount,
    summary: {
      totalActiveBills: activeBills.length,
      totalBilled,
      totalPaidOnBills,
      totalOutstanding,
      totalActiveReceipts: activeTxs.length,
      totalCollectedTx,
      cashCollectedTx,
    },
    issues,
  };
}

module.exports = {
  runFinancialHealthCheck,
};

const crypto = require('crypto');

const DEFAULT_MONTHS = [
  'March', 'April', 'May', 'June', 'July', 'August',
  'September', 'October', 'November', 'December', 'January', 'February',
];

function toInt(val) {
  const n = Number(val);
  if (!Number.isFinite(n)) return 0;
  return Math.round(n);
}

function clampNonNegInt(val) {
  return Math.max(0, toInt(val));
}

function nowIso() {
  return new Date().toISOString();
}

function ensureLedgerTables(db) {
  const feeCols = new Set(db.queryAll('PRAGMA table_info(fee_bills)').map((r) => r.name));
  const extraFeeCols = [
    ['original_total', 'INTEGER DEFAULT 0'],
    ['carry_forward_in', 'INTEGER DEFAULT 0'],
    ['carry_forward_out', 'INTEGER DEFAULT 0'],
    ['settlement_state', "TEXT DEFAULT 'UNPAID'"],
    ['settled_by_receipt_id', "TEXT DEFAULT ''"],
    ['settled_in_period', "TEXT DEFAULT ''"],
    ['version', 'INTEGER DEFAULT 1'],
  ];
  for (const [col, def] of extraFeeCols) {
    if (!feeCols.has(col)) {
      db.getDb().run(`ALTER TABLE fee_bills ADD COLUMN ${col} ${def}`);
    }
  }

  const txCols = new Set(db.queryAll('PRAGMA table_info(fee_transactions)').map((r) => r.name));
  const extraTxCols = [
    ['idempotency_key', 'TEXT'],
    ['entry_type', "TEXT DEFAULT 'PAYMENT'"],
    ['reversed_tx_id', 'INTEGER'],
    ['is_reversed', 'INTEGER DEFAULT 0'],
    ['actor_id', "TEXT DEFAULT 'Admin'"],
    ['set_ref', "TEXT DEFAULT ''"],
    ['bill_no_snapshot', "TEXT DEFAULT ''"],
  ];
  for (const [col, def] of extraTxCols) {
    if (!txCols.has(col)) {
      db.getDb().run(`ALTER TABLE fee_transactions ADD COLUMN ${col} ${def}`);
    }
  }
  db.getDb().run(
    "CREATE UNIQUE INDEX IF NOT EXISTS idx_fee_tx_idem ON fee_transactions(idempotency_key) WHERE idempotency_key IS NOT NULL AND idempotency_key <> ''"
  );

  db.getDb().run(`
    CREATE TABLE IF NOT EXISTS carry_forward_transfers (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      idempotency_key TEXT UNIQUE,
      admission_no INTEGER NOT NULL,
      session TEXT NOT NULL,
      from_bill_id INTEGER NOT NULL,
      from_month TEXT NOT NULL,
      to_bill_id INTEGER,
      to_month TEXT NOT NULL,
      amount INTEGER NOT NULL CHECK (amount >= 0),
      settled_amount INTEGER NOT NULL DEFAULT 0 CHECK (settled_amount >= 0),
      status TEXT NOT NULL DEFAULT 'OPEN',
      settled_by_receipt_id TEXT DEFAULT '',
      settled_in_period TEXT DEFAULT '',
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    )
  `);

  db.getDb().run(`
    CREATE TABLE IF NOT EXISTS settlement_allocations (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      idempotency_key TEXT,
      receipt_tx_id INTEGER,
      invoice_id TEXT NOT NULL,
      admission_no INTEGER NOT NULL,
      target_bill_id INTEGER,
      target_month TEXT NOT NULL,
      transfer_id INTEGER,
      allocation_type TEXT NOT NULL,
      amount INTEGER NOT NULL,
      cash_applied INTEGER DEFAULT 0,
      target_bill_no TEXT DEFAULT '',
      created_at TEXT NOT NULL
    )
  `);
  const allocCols = new Set(db.queryAll('PRAGMA table_info(settlement_allocations)').map((r) => r.name));
  if (!allocCols.has('cash_applied')) {
    db.getDb().run('ALTER TABLE settlement_allocations ADD COLUMN cash_applied INTEGER DEFAULT 0');
  }
  if (!allocCols.has('target_bill_no')) {
    db.getDb().run("ALTER TABLE settlement_allocations ADD COLUMN target_bill_no TEXT DEFAULT ''");
  }

  db.getDb().run(`
    CREATE TABLE IF NOT EXISTS ledger_audit_logs (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      entity_type TEXT NOT NULL,
      entity_id TEXT NOT NULL,
      action TEXT NOT NULL,
      actor_id TEXT NOT NULL DEFAULT 'Admin',
      reason TEXT DEFAULT '',
      before_snapshot TEXT DEFAULT '',
      after_snapshot TEXT DEFAULT '',
      timestamp TEXT NOT NULL
    )
  `);

  db.getDb().run(`
    CREATE TABLE IF NOT EXISTS pdf_documents (
      doc_id TEXT PRIMARY KEY,
      doc_type TEXT NOT NULL,
      admission_no INTEGER DEFAULT 0,
      month_name TEXT DEFAULT '',
      session TEXT DEFAULT '2026-2027',
      version INTEGER NOT NULL DEFAULT 1,
      status TEXT NOT NULL DEFAULT 'ISSUED',
      superseded_by_id TEXT DEFAULT '',
      verification_hash TEXT NOT NULL,
      payload_snapshot TEXT DEFAULT '',
      generated_at TEXT NOT NULL,
      actor_id TEXT DEFAULT 'Admin'
    )
  `);

  db.getDb().run(`
    CREATE TABLE IF NOT EXISTS pdf_circulation_logs (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      doc_id TEXT NOT NULL,
      event_type TEXT NOT NULL,
      actor_id TEXT DEFAULT 'Admin',
      timestamp TEXT NOT NULL
    )
  `);
}

function writeAuditLog(db, { entity_type, entity_id, action, actor_id = 'Admin', reason = '', before_snapshot = null, after_snapshot = null }) {
  db.getDb().run(
    `INSERT INTO ledger_audit_logs (entity_type, entity_id, action, actor_id, reason, before_snapshot, after_snapshot, timestamp)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
    [
      String(entity_type),
      String(entity_id),
      String(action),
      String(actor_id || 'Admin'),
      String(reason || ''),
      before_snapshot ? JSON.stringify(before_snapshot) : '',
      after_snapshot ? JSON.stringify(after_snapshot) : '',
      nowIso(),
    ]
  );
}

function deriveSettlementState(billRow, openTransferOut, openTransferIn) {
  const total = clampNonNegInt(billRow.total_amount);
  const paid = clampNonNegInt(billRow.paid_amount);
  const transferred = clampNonNegInt(billRow.arrears_transferred);
  const bal = clampNonNegInt(billRow.balance);

  if (total === 0 && paid === 0) return 'UNPAID';
  if (bal === 0 && transferred > 0 && billRow.settled_by_receipt_id) return 'SETTLED_LATER';
  if (bal === 0) return 'PAID_IN_FULL';
  if (openTransferOut && openTransferOut.status === 'OPEN') return 'CARRIED_FORWARD_OUT';
  if (paid > 0 && openTransferIn) return 'PARTIALLY_PAID';
  if (paid > 0) return 'PARTIALLY_PAID';
  if (openTransferIn) return 'CARRIED_FORWARD_IN';
  return 'UNPAID';
}

function buildTransferNote(billRow, state, openOut, openIn, settledTransfer) {
  const fmt = (n) => toInt(n).toLocaleString('en-US');
  if (state === 'SETTLED_LATER' && settledTransfer) {
    return `Originally ${fmt(settledTransfer.amount)} pending -> Settled via ${settledTransfer.settled_in_period} Receipt #${settledTransfer.settled_by_receipt_id} | Current Due: 0`;
  }
  if (state === 'CARRIED_FORWARD_OUT' && openOut) {
    return `${fmt(openOut.amount)} transferred to ${openOut.to_month} Voucher`;
  }
  if (openIn && clampNonNegInt(billRow.arrears) > 0) {
    return `Includes ${fmt(billRow.arrears)} carried forward from ${openIn.from_month}`;
  }
  if (state === 'PARTIALLY_PAID') {
    return `Paid: ${fmt(billRow.paid_amount)} | Remaining Balance: ${fmt(billRow.balance)}`;
  }
  if (state === 'PAID_IN_FULL') {
    return 'Current Due: 0';
  }
  return '';
}

function recordCarryForwardLink(db, { admission_no, session, from_bill, to_bill_id, to_month, amount, actor_id = 'Admin' }) {
  const amt = clampNonNegInt(amount);
  if (!from_bill || amt <= 0) return null;
  const idem = `cf:${admission_no}:${session}:${from_bill.month_name}->${to_month}`;
  const existing = db.queryOne('SELECT * FROM carry_forward_transfers WHERE idempotency_key = ?', [idem]);
  const ts = nowIso();
  if (existing) {
    if (existing.status === 'OPEN' && toInt(existing.amount) !== amt) {
      db.getDb().run(
        'UPDATE carry_forward_transfers SET amount=?, to_bill_id=COALESCE(?, to_bill_id), updated_at=? WHERE id=?',
        [amt, to_bill_id || null, ts, existing.id]
      );
      db.getDb().run(
        "UPDATE fee_bills SET carry_forward_out=?, settlement_state='CARRIED_FORWARD_OUT' WHERE id=?",
        [amt, from_bill.id]
      );
    }
    return db.queryOne('SELECT * FROM carry_forward_transfers WHERE id = ?', [existing.id]);
  }

  db.getDb().run(
    `INSERT INTO carry_forward_transfers (
      idempotency_key, admission_no, session, from_bill_id, from_month, to_bill_id, to_month,
      amount, settled_amount, status, created_at, updated_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, 0, 'OPEN', ?, ?)`,
    [idem, Number(admission_no), session, from_bill.id, from_bill.month_name, to_bill_id || null, to_month, amt, ts, ts]
  );
  db.getDb().run(
    "UPDATE fee_bills SET carry_forward_out=?, settlement_state='CARRIED_FORWARD_OUT' WHERE id=?",
    [amt, from_bill.id]
  );
  if (to_bill_id) {
    db.getDb().run('UPDATE fee_bills SET carry_forward_in=? WHERE id=?', [amt, to_bill_id]);
  }
  const created = db.queryOne('SELECT * FROM carry_forward_transfers WHERE idempotency_key = ?', [idem]);
  writeAuditLog(db, {
    entity_type: 'carry_forward_transfer',
    entity_id: created ? created.id : idem,
    action: 'CARRY_FORWARD_CREATED',
    actor_id,
    after_snapshot: created,
  });
  return created;
}

function settleCarryForwardsFifo(db, { admission_no, session, target_bill, payment_amount, receipt_tx_id, invoice_id, actor_id = 'Admin' }) {
  const payAmt = clampNonNegInt(payment_amount);
  const carried = clampNonNegInt(target_bill ? target_bill.arrears : 0);
  if (!target_bill || payAmt <= 0 || carried <= 0) return { settled_transfers: [] };

  const curIdx = DEFAULT_MONTHS.indexOf(target_bill.month_name);
  if (curIdx <= 0) return { settled_transfers: [] };

  // Track both remaining new cash available for prior months' OWN unpaid charges
  // and cumulative arrears settled across the chain so multi-month chained arrears
  // (e.g., May -> June -> July) never double-count May's arrears against June.
  let remainingNewCash = Math.min(carried, payAmt);
  let settledInChain = 0;
  const settledTransfers = [];
  const ts = nowIso();

  // FIFO: oldest unpaid earlier month first
  for (let pi = 0; pi < curIdx; pi++) {
    if (remainingNewCash <= 0 && settledInChain <= 0) break;
    const prevM = DEFAULT_MONTHS[pi];
    const prevBill = db.queryOne(
      'SELECT * FROM fee_bills WHERE admission_no = ? AND month_name = ? AND session = ?',
      [Number(admission_no), prevM, session]
    );
    if (!prevBill) continue;

    const prevTotal = clampNonNegInt(prevBill.total_amount);
    const prevPaid = clampNonNegInt(prevBill.paid_amount);
    const prevTransferred = clampNonNegInt(prevBill.arrears_transferred);
    const prevRem = Math.max(0, prevTotal - prevPaid - prevTransferred);
    if (prevRem <= 0) continue;

    const prevArrears = clampNonNegInt(prevBill.arrears);
    const chainCovered = Math.min(prevArrears, settledInChain, prevRem);
    const ownRem = Math.max(0, prevRem - chainCovered);
    const cashForOwn = Math.min(remainingNewCash, ownRem);
    const settleAmt = Math.min(prevRem, chainCovered + cashForOwn);
    if (settleAmt <= 0) continue;

    const nextTransferred = prevTransferred + settleAmt;
    const nextPrevBal = Math.max(0, prevTotal - prevPaid - nextTransferred);
    const nextPrevStatus = nextPrevBal === 0 ? 'Paid' : 'Partial';
    const nextPrevState = nextPrevBal === 0 ? 'SETTLED_LATER' : 'CARRIED_FORWARD_OUT';

    const beforeSnap = { id: prevBill.id, month: prevM, balance: prevBill.balance, status: prevBill.status, arrears_transferred: prevTransferred };

    // Ensure carry_forward_transfers record exists & settle it
    let transfer = db.queryOne(
      "SELECT * FROM carry_forward_transfers WHERE from_bill_id = ? AND status IN ('OPEN', 'PARTIALLY_SETTLED') ORDER BY id ASC LIMIT 1",
      [prevBill.id]
    );
    if (!transfer) {
      transfer = recordCarryForwardLink(db, {
        admission_no,
        session,
        from_bill: prevBill,
        to_bill_id: target_bill.id,
        to_month: target_bill.month_name,
        amount: prevRem,
        actor_id,
      });
    }

    if (transfer) {
      const nextSettled = clampNonNegInt(transfer.settled_amount) + settleAmt;
      const tStatus = nextSettled >= toInt(transfer.amount) ? 'SETTLED' : 'PARTIALLY_SETTLED';
      db.getDb().run(
        'UPDATE carry_forward_transfers SET settled_amount=?, status=?, settled_by_receipt_id=?, settled_in_period=?, to_bill_id=COALESCE(to_bill_id, ?), updated_at=? WHERE id=?',
        [nextSettled, tStatus, invoice_id, target_bill.month_name, target_bill.id, ts, transfer.id]
      );
    }

    db.getDb().run(
      `UPDATE fee_bills
       SET arrears_transferred=?, balance=?, status=?, fee_status=?, settlement_state=?, settled_by_receipt_id=?, settled_in_period=?
       WHERE id=?`,
      [
        nextTransferred,
        nextPrevBal,
        nextPrevStatus,
        nextPrevStatus,
        nextPrevState,
        nextPrevBal === 0 ? invoice_id : (prevBill.settled_by_receipt_id || ''),
        nextPrevBal === 0 ? target_bill.month_name : (prevBill.settled_in_period || ''),
        prevBill.id,
      ]
    );

    db.getDb().run(
      `INSERT INTO settlement_allocations (
        idempotency_key, receipt_tx_id, invoice_id, admission_no, target_bill_id, target_month, transfer_id, allocation_type, amount, cash_applied, target_bill_no, created_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, 'CARRY_FORWARD_SETTLEMENT', ?, ?, ?, ?)`,
      [
        `alloc:${invoice_id}:cf:${prevBill.id}`,
        receipt_tx_id || null,
        invoice_id,
        Number(admission_no),
        prevBill.id,
        prevM,
        transfer ? transfer.id : null,
        settleAmt,
        cashForOwn,
        String(prevBill.bill_no || ''),
        ts,
      ]
    );

    writeAuditLog(db, {
      entity_type: 'fee_bill',
      entity_id: prevBill.id,
      action: 'FIFO_CARRY_FORWARD_SETTLED',
      actor_id,
      reason: `Settled ${settleAmt} (cash ${cashForOwn}) via ${target_bill.month_name} receipt ${invoice_id}`,
      before_snapshot: beforeSnap,
      after_snapshot: { id: prevBill.id, month: prevM, balance: nextPrevBal, status: nextPrevStatus, settlement_state: nextPrevState },
    });

    settledTransfers.push({ from_month: prevM, bill_id: prevBill.id, bill_no: String(prevBill.bill_no || ''), amount: settleAmt, cash_applied: cashForOwn, remaining: nextPrevBal });
    remainingNewCash -= cashForOwn;
    settledInChain = chainCovered + cashForOwn;
  }

  return { settled_transfers: settledTransfers };
}

function supersedePdfsForScope(db, { admission_no, month_name, session, reason = 'Ledger updated' }) {
  const rows = db.queryAll(
    "SELECT doc_id FROM pdf_documents WHERE admission_no = ? AND session = ? AND status = 'ISSUED' AND (month_name = ? OR month_name = '')",
    [Number(admission_no), session || '2026-2027', month_name || '']
  );
  if (rows.length === 0) return 0;
  db.getDb().run(
    "UPDATE pdf_documents SET status = 'SUPERSEDED' WHERE admission_no = ? AND session = ? AND status = 'ISSUED' AND (month_name = ? OR month_name = '')",
    [Number(admission_no), session || '2026-2027', month_name || '']
  );
  for (const r of rows) {
    writeAuditLog(db, {
      entity_type: 'pdf_document',
      entity_id: r.doc_id,
      action: 'PDF_SUPERSEDED',
      reason,
    });
  }
  return rows.length;
}

function cascadeArrearsForward(db, admissionNo, fromMonth, session, startBalance, actor_id = 'Admin') {
  const idx = DEFAULT_MONTHS.indexOf(fromMonth);
  if (idx < 0 || idx >= DEFAULT_MONTHS.length - 1) return;
  const admNo = Number(admissionNo);
  const sess = session || '2026-2027';
  const ts = nowIso();
  let prevMonth = fromMonth;
  let carried = clampNonNegInt(startBalance);

  for (let i = idx + 1; i < DEFAULT_MONTHS.length; i++) {
    const nextMonth = DEFAULT_MONTHS[i];
    const nextBill = db.queryOne(
      'SELECT * FROM fee_bills WHERE admission_no = ? AND month_name = ? AND session = ?',
      [admNo, nextMonth, sess]
    );
    if (!nextBill) continue;

    // For months beyond the immediate next month, only cascade if a carry-forward link exists or the bill already carries arrears
    // (preserving Option B advance batches where later months intentionally hold only their own monthly fee).
    if (i > idx + 1) {
      const hasLink = db.queryOne(
        'SELECT id FROM carry_forward_transfers WHERE admission_no = ? AND session = ? AND from_month = ? AND to_month = ?',
        [admNo, sess, prevMonth, nextMonth]
      );
      if (!hasLink && clampNonNegInt(nextBill.arrears) === 0) {
        prevMonth = nextMonth;
        carried = clampNonNegInt(nextBill.balance);
        continue;
      }
    }

    // Preserve any carry-forward amount from prevMonth that was ALREADY settled by nextMonth's receipt
    // so editing prevMonth never shrinks nextMonth's total_amount below what was already paid in nextMonth.
    const existingTr = db.queryOne(
      'SELECT settled_amount FROM carry_forward_transfers WHERE admission_no = ? AND session = ? AND from_month = ? AND to_month = ?',
      [admNo, sess, prevMonth, nextMonth]
    );
    const alreadySettledCarry = existingTr ? clampNonNegInt(existingTr.settled_amount) : 0;
    const effectiveArrears = carried + alreadySettledCarry;

    const tuition = toInt(nextBill.tuition_fee);
    const discount = toInt(nextBill.discount);
    const other = toInt(nextBill.other_charges);
    const admFee = toInt(nextBill.admission_fee);
    const examCharges = toInt(nextBill.annual_exam_charges);
    const scienceCharges = toInt(nextBill.annual_science_charges);
    const lateFine = toInt(nextBill.late_fee_fine);
    const paid = clampNonNegInt(nextBill.paid_amount);
    const transferred = clampNonNegInt(nextBill.arrears_transferred);

    const payableBefore = Math.max(0, tuition + discount + other + admFee + examCharges + scienceCharges + effectiveArrears);
    const payableAfter = Math.max(0, payableBefore + lateFine);
    const nextBal = Math.max(0, payableBefore - paid - transferred);
    const nextStatus = nextBal === 0 && payableBefore > 0 ? 'Paid' : (paid > 0 ? 'Partial' : 'Unpaid');
    const nextFeeStatus = nextStatus === 'Paid' ? 'Paid' : (paid > 0 ? 'Partial' : (nextBill.fee_status || 'Full'));
    const nextState = nextBal === 0 && payableBefore > 0 ? 'PAID_IN_FULL' : (paid > 0 ? 'PARTIALLY_PAID' : 'UNPAID');

    db.getDb().run(
      'UPDATE fee_bills SET arrears=?, total_amount=?, balance=?, payable_after_due=?, status=?, fee_status=?, settlement_state=? WHERE id=?',
      [effectiveArrears, payableBefore, nextBal, payableAfter, nextStatus, nextFeeStatus, nextState, nextBill.id]
    );

    if (effectiveArrears > 0) {
      const prevBill = db.queryOne(
        'SELECT * FROM fee_bills WHERE admission_no = ? AND month_name = ? AND session = ?',
        [admNo, prevMonth, sess]
      );
      if (prevBill) {
        recordCarryForwardLink(db, {
          admission_no: admNo,
          session: sess,
          from_bill: prevBill,
          to_bill_id: nextBill.id,
          to_month: nextMonth,
          amount: effectiveArrears,
          actor_id,
        });
      }
    } else {
      db.getDb().run(
        "UPDATE carry_forward_transfers SET amount = 0, status = 'SETTLED', updated_at = ? WHERE admission_no = ? AND session = ? AND from_month = ? AND to_month = ?",
        [ts, admNo, sess, prevMonth, nextMonth]
      );
    }

    supersedePdfsForScope(db, {
      admission_no: admNo,
      month_name: nextMonth,
      session: sess,
      reason: 'Cascaded balance recalculation',
    });

    prevMonth = nextMonth;
    carried = nextBal;
  }
}

function reverseSingleTransactionCore(db, tx, reason, actor_id) {
  const ts = nowIso();
  const revAmt = -Math.abs(toInt(tx.amount));
  const revInv = `REV-${tx.invoice_id || tx.id}`;
  const admNo = Number(tx.admission_no);
  const sess = tx.session || '2026-2027';

  // 1. Mark original immutable row as reversed & insert linked REVERSAL entry
  db.getDb().run('UPDATE fee_transactions SET is_reversed = 1 WHERE id = ?', [tx.id]);
  db.getDb().run(
    `INSERT INTO fee_transactions (
      invoice_id, admission_no, student_name, father_name, class_name, section,
      mobile, amount, total, balance, payment_method, pay_date, paid_status,
      received_by, bank_name, cheque_no, note, bill_id, month_name, session,
      idempotency_key, entry_type, reversed_tx_id, is_reversed, actor_id
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'Reversed', ?, ?, ?, ?, ?, ?, ?, ?, 'REVERSAL', ?, 1, ?)`,
    [
      revInv, admNo, tx.student_name || '', tx.father_name || '', tx.class_name || '', tx.section || 'A',
      tx.mobile || '', revAmt, toInt(tx.total), toInt(tx.total), tx.payment_method || 'Cash',
      ts.slice(0, 10), actor_id, tx.bank_name || '', tx.cheque_no || '',
      `REVERSAL of ${tx.invoice_id}: ${reason}`, tx.bill_id || null, tx.month_name || '', sess,
      `rev:${tx.id}`, tx.id, actor_id,
    ]
  );

  // If this was an advance-credit row (paid_status='Credit' and no bill_id), reverse student's credit_balance
  if (!tx.bill_id && String(tx.paid_status || '').toLowerCase() === 'credit') {
    db.getDb().run(
      'UPDATE students SET credit_balance = MAX(0, COALESCE(credit_balance, 0) - ?) WHERE admission_no = ?',
      [Math.abs(toInt(tx.amount)), admNo]
    );
    writeAuditLog(db, {
      entity_type: 'fee_transaction',
      entity_id: tx.id,
      action: 'CREDIT_RECEIPT_REVERSED',
      actor_id,
      reason,
      before_snapshot: tx,
      after_snapshot: { reversed_tx_id: tx.id, reversal_invoice: revInv, credit_deducted: Math.abs(toInt(tx.amount)) },
    });
    return { revInv, reopened: 0 };
  }

  // 2. Reopen any carry-forward settlements created by this receipt
  const cfAllocs = db.queryAll(
    "SELECT * FROM settlement_allocations WHERE invoice_id = ? AND allocation_type = 'CARRY_FORWARD_SETTLEMENT'",
    [tx.invoice_id]
  );
  for (const alloc of cfAllocs) {
    const prevBill = db.queryOne('SELECT * FROM fee_bills WHERE id = ?', [alloc.target_bill_id]);
    if (prevBill) {
      const nextTransferred = Math.max(0, clampNonNegInt(prevBill.arrears_transferred) - clampNonNegInt(alloc.amount));
      const prevTotal = clampNonNegInt(prevBill.total_amount);
      const prevPaid = clampNonNegInt(prevBill.paid_amount);
      const nextBal = Math.max(0, prevTotal - prevPaid - nextTransferred);
      const nextStatus = nextBal === 0 && prevTotal > 0 ? 'Paid' : (prevPaid > 0 ? 'Partial' : 'Unpaid');
      const nextState = nextBal > 0 && nextTransferred === 0 ? 'CARRIED_FORWARD_OUT' : (nextBal > 0 ? 'PARTIALLY_PAID' : 'PAID_IN_FULL');
      db.getDb().run(
        "UPDATE fee_bills SET arrears_transferred=?, balance=?, status=?, fee_status=?, settlement_state=?, settled_by_receipt_id='', settled_in_period='' WHERE id=?",
        [nextTransferred, nextBal, nextStatus, nextStatus === 'Paid' ? 'Paid' : (prevPaid > 0 ? 'Partial' : 'Full'), nextState, prevBill.id]
      );
    }
    if (alloc.transfer_id) {
      const tr = db.queryOne('SELECT * FROM carry_forward_transfers WHERE id = ?', [alloc.transfer_id]);
      if (tr) {
        const nextSettled = Math.max(0, clampNonNegInt(tr.settled_amount) - clampNonNegInt(alloc.amount));
        const nextTrStatus = nextSettled === 0 ? 'OPEN' : 'PARTIALLY_SETTLED';
        db.getDb().run(
          "UPDATE carry_forward_transfers SET settled_amount=?, status=?, settled_by_receipt_id='', settled_in_period='', updated_at=? WHERE id=?",
          [nextSettled, nextTrStatus, ts, tr.id]
        );
      }
    }
    supersedePdfsForScope(db, { admission_no: admNo, month_name: alloc.target_month, session: sess, reason });
  }

  // 3. Recompute the target bill's paid/balance from active non-reversed bill-linked transactions
  let bill = tx.bill_id
    ? db.queryOne('SELECT * FROM fee_bills WHERE id = ?', [Number(tx.bill_id)])
    : db.queryOne('SELECT * FROM fee_bills WHERE admission_no = ? AND month_name = ? AND session = ?', [admNo, tx.month_name || '', sess]);

  if (bill) {
    const sumRow = db.queryOne(
      "SELECT COALESCE(SUM(amount), 0) as s FROM fee_transactions WHERE admission_no = ? AND month_name = ? AND session = ? AND COALESCE(is_reversed, 0) = 0 AND COALESCE(entry_type, 'PAYMENT') = 'PAYMENT' AND COALESCE(paid_status, '') != 'Credit'",
      [admNo, bill.month_name, sess]
    );
    const newPaid = clampNonNegInt(sumRow ? sumRow.s : 0);
    const total = clampNonNegInt(bill.total_amount);
    const transferred = clampNonNegInt(bill.arrears_transferred);
    const newBal = Math.max(0, total - newPaid - transferred);
    const st = newBal === 0 && total > 0 ? 'Paid' : (newPaid > 0 ? 'Partial' : 'Unpaid');
    const state = newBal === 0 && total > 0 ? 'PAID_IN_FULL' : (newPaid > 0 ? 'PARTIALLY_PAID' : 'UNPAID');
    db.getDb().run(
      'UPDATE fee_bills SET paid_amount=?, balance=?, status=?, fee_status=?, settlement_state=? WHERE id=?',
      [newPaid, newBal, st, st === 'Paid' ? 'Paid' : (newPaid > 0 ? 'Partial' : 'Full'), state, bill.id]
    );
    cascadeArrearsForward(db, admNo, bill.month_name, sess, newBal, actor_id);
    supersedePdfsForScope(db, { admission_no: admNo, month_name: bill.month_name, session: sess, reason });

    // Keep any persisted voucher_sets status synced with live balance after reversal
    try {
      const hasSetsTable = db.queryOne("SELECT name FROM sqlite_master WHERE type='table' AND name='voucher_sets'");
      if (hasSetsTable) {
        const sets = db.queryAll(
          "SELECT id, status FROM voucher_sets WHERE admission_no = ? AND session = ? AND status NOT IN ('INCOMPLETE', 'VOID')",
          [admNo, sess]
        );
        for (const sRow of sets) {
          const nextSetStatus = newBal === 0 && total > 0 ? 'PAID' : (newPaid > 0 ? 'PARTIAL' : 'COMPLETE');
          db.getDb().run('UPDATE voucher_sets SET status = ?, updated_at = ? WHERE id = ?', [nextSetStatus, ts, sRow.id]);
        }
      }
    } catch {}
  }

  writeAuditLog(db, {
    entity_type: 'fee_transaction',
    entity_id: tx.id,
    action: 'RECEIPT_REVERSED',
    actor_id,
    reason,
    before_snapshot: tx,
    after_snapshot: { reversed_tx_id: tx.id, reversal_invoice: revInv, reopened_transfers: cfAllocs.length },
  });

  return { revInv, reopened: cfAllocs.length };
}

function reverseReceiptTransaction(db, id, reason = 'Manual receipt reversal', actor_id = 'Admin') {
  ensureLedgerTables(db);
  return db.runBatch(() => {
    const tx = db.queryOne('SELECT * FROM fee_transactions WHERE id = ?', [Number(id)]);
    if (!tx) throw new Error('Receipt transaction not found');
    if (Number(tx.is_reversed) === 1 || tx.entry_type === 'REVERSAL') {
      throw new Error('This receipt has already been reversed.');
    }

    // If reversing a parent multi-month payment (INV-xxx), also reverse its auto-settled child rows (INV-xxx-C*, INV-xxx-ADV) in reverse order
    const inv = String(tx.invoice_id || '').trim();
    let totalReversed = 0;
    let totalReopened = 0;
    if (inv && !/-C\d+$/.test(inv) && !/-ADV$/.test(inv)) {
      const children = db.queryAll(
        "SELECT * FROM fee_transactions WHERE admission_no = ? AND (invoice_id LIKE ? OR invoice_id = ?) AND COALESCE(is_reversed, 0) = 0 AND COALESCE(entry_type, 'PAYMENT') = 'PAYMENT' ORDER BY id DESC",
        [Number(tx.admission_no), `${inv}-C%`, `${inv}-ADV`]
      );
      for (const child of children) {
        const cr = reverseSingleTransactionCore(db, child, `Linked to ${inv}: ${reason}`, actor_id);
        totalReversed++;
        totalReopened += cr.reopened;
      }
    }

    const mainRes = reverseSingleTransactionCore(db, tx, reason, actor_id);
    totalReversed++;
    totalReopened += mainRes.reopened;

    return { reversed: totalReversed, reversal_invoice: mainRes.revInv, reopened_transfers: totalReopened };
  });
}

function editReceiptTransaction(db, { id, amount, payment_method, pay_date, note, reason = 'Edited from Fee Collection', actor_id = 'Admin' }) {
  ensureLedgerTables(db);
  return db.runBatch(() => {
    const tx = db.queryOne('SELECT * FROM fee_transactions WHERE id = ?', [Number(id)]);
    if (!tx) throw new Error('Receipt transaction not found');
    if (Number(tx.is_reversed) === 1 || tx.entry_type === 'REVERSAL') {
      throw new Error('Cannot edit a reversed receipt or reversal entry.');
    }

    const nextAmount = clampNonNegInt(amount);
    const nextMethod = String(payment_method || tx.payment_method || 'Cash').trim() || 'Cash';
    const nextDate = String(pay_date || tx.pay_date || nowIso().slice(0, 10)).trim();
    const nextNote = note !== undefined ? String(note) : (tx.note || '');
    const ts = nowIso();
    const admNo = Number(tx.admission_no);
    const sess = tx.session || '2026-2027';

    // 1. Reopen any carry-forward settlements previously allocated by this receipt
    const cfAllocs = db.queryAll(
      "SELECT * FROM settlement_allocations WHERE invoice_id = ? AND allocation_type = 'CARRY_FORWARD_SETTLEMENT'",
      [tx.invoice_id]
    );
    for (const alloc of cfAllocs) {
      const prevBill = db.queryOne('SELECT * FROM fee_bills WHERE id = ?', [alloc.target_bill_id]);
      if (prevBill) {
        const nextTransferred = Math.max(0, clampNonNegInt(prevBill.arrears_transferred) - clampNonNegInt(alloc.amount));
        const prevTotal = clampNonNegInt(prevBill.total_amount);
        const prevPaid = clampNonNegInt(prevBill.paid_amount);
        const nextBal = Math.max(0, prevTotal - prevPaid - nextTransferred);
        const nextStatus = nextBal === 0 && prevTotal > 0 ? 'Paid' : (prevPaid > 0 ? 'Partial' : 'Unpaid');
        const nextState = nextBal > 0 && nextTransferred === 0 ? 'CARRIED_FORWARD_OUT' : (nextBal > 0 ? 'PARTIALLY_PAID' : 'PAID_IN_FULL');
        db.getDb().run(
          "UPDATE fee_bills SET arrears_transferred=?, balance=?, status=?, fee_status=?, settlement_state=?, settled_by_receipt_id='', settled_in_period='' WHERE id=?",
          [nextTransferred, nextBal, nextStatus, nextStatus, nextState, prevBill.id]
        );
      }
      if (alloc.transfer_id) {
        const tr = db.queryOne('SELECT * FROM carry_forward_transfers WHERE id = ?', [alloc.transfer_id]);
        if (tr) {
          const nextSettled = Math.max(0, clampNonNegInt(tr.settled_amount) - clampNonNegInt(alloc.amount));
          const nextTrStatus = nextSettled === 0 ? 'OPEN' : 'PARTIALLY_SETTLED';
          db.getDb().run(
            "UPDATE carry_forward_transfers SET settled_amount=?, status=?, settled_by_receipt_id='', settled_in_period='', updated_at=? WHERE id=?",
            [nextSettled, nextTrStatus, ts, tr.id]
          );
        }
      }
      supersedePdfsForScope(db, { admission_no: admNo, month_name: alloc.target_month, session: sess, reason });
    }
    if (cfAllocs.length > 0) {
      db.getDb().run(
        "DELETE FROM settlement_allocations WHERE invoice_id = ? AND allocation_type = 'CARRY_FORWARD_SETTLEMENT'",
        [tx.invoice_id]
      );
    }

    // 2. Update the receipt transaction row
    db.getDb().run(
      'UPDATE fee_transactions SET amount = ?, payment_method = ?, pay_date = ?, note = ?, actor_id = ? WHERE id = ?',
      [nextAmount, nextMethod, nextDate, nextNote, actor_id, tx.id]
    );

    // 3. Recompute linked bill totals and re-run FIFO carry-forward settlement if applicable
    const bill = tx.bill_id
      ? db.queryOne('SELECT * FROM fee_bills WHERE id = ?', [Number(tx.bill_id)])
      : db.queryOne('SELECT * FROM fee_bills WHERE admission_no = ? AND month_name = ? AND session = ?', [admNo, tx.month_name || '', sess]);

    let newBal = Math.max(0, toInt(tx.total) - nextAmount);
    if (bill) {
      const sumRow = db.queryOne(
        "SELECT COALESCE(SUM(amount), 0) as s FROM fee_transactions WHERE admission_no = ? AND month_name = ? AND session = ? AND COALESCE(is_reversed, 0) = 0 AND COALESCE(entry_type, 'PAYMENT') = 'PAYMENT' AND COALESCE(paid_status, '') != 'Credit'",
        [admNo, bill.month_name, sess]
      );
      const newPaid = clampNonNegInt(sumRow ? sumRow.s : 0);
      const total = clampNonNegInt(bill.total_amount);
      const transferred = clampNonNegInt(bill.arrears_transferred);
      newBal = Math.max(0, total - newPaid - transferred);
      const st = newBal === 0 && total > 0 ? 'Paid' : (newPaid > 0 ? 'Partial' : 'Unpaid');
      const state = newBal === 0 && total > 0 ? 'PAID_IN_FULL' : (newPaid > 0 ? 'PARTIALLY_PAID' : 'UNPAID');
      db.getDb().run(
        'UPDATE fee_bills SET paid_amount=?, balance=?, status=?, fee_status=?, settlement_state=? WHERE id=?',
        [newPaid, newBal, st, st === 'Paid' ? 'Paid' : (newPaid > 0 ? 'Partial' : 'Full'), state, bill.id]
      );

      db.getDb().run(
        'UPDATE fee_transactions SET balance = ?, paid_status = ? WHERE id = ?',
        [newBal, newBal === 0 ? 'Paid' : 'Partial', tx.id]
      );

      if (nextAmount > 0 && clampNonNegInt(bill.arrears) > 0) {
        settleCarryForwardsFifo(db, {
          admission_no: admNo,
          session: sess,
          target_bill: bill,
          receipt_tx_id: tx.id,
          invoice_id: tx.invoice_id,
          payment_amount: nextAmount,
          actor_id,
        });
      }
      supersedePdfsForScope(db, { admission_no: admNo, month_name: bill.month_name, session: sess, reason });
      cascadeArrearsForward(db, admNo, bill.month_name, sess, newBal, actor_id);
    } else {
      db.getDb().run(
        'UPDATE fee_transactions SET balance = ?, paid_status = ? WHERE id = ?',
        [newBal, newBal === 0 ? 'Paid' : 'Partial', tx.id]
      );
    }

    const updatedTx = db.queryOne('SELECT * FROM fee_transactions WHERE id = ?', [tx.id]);
    writeAuditLog(db, {
      entity_type: 'fee_transaction',
      entity_id: tx.id,
      action: 'RECEIPT_EDITED',
      actor_id,
      reason,
      before_snapshot: tx,
      after_snapshot: updatedTx,
    });

    return { edited: 1, transaction: updatedTx, balance: newBal };
  });
}

function issuePdfDocument(db, { doc_type, admission_no = 0, month_name = '', session = '2026-2027', payload = {}, actor_id = 'Admin', preview_only = false }) {
  ensureLedgerTables(db);
  return db.runBatch(() => {
    const adm = Number(admission_no) || 0;
    const mName = String(month_name || '');
    const sess = String(session || '2026-2027');

    const prevLatest = db.queryOne(
      'SELECT * FROM pdf_documents WHERE doc_type = ? AND admission_no = ? AND month_name = ? AND session = ? ORDER BY version DESC LIMIT 1',
      [doc_type, adm, mName, sess]
    );

    if (preview_only) {
      let isRevised = false;
      let revisionNote = '';
      if (adm > 0) {
        try {
          const editAudit = db.queryOne(
            "SELECT action, reason, timestamp FROM ledger_audit_logs WHERE action IN ('EDIT_RECEIPT', 'REVERSE_RECEIPT', 'EDIT_PAID_BILL', 'RECEIPT_EDITED', 'RECEIPT_REVERSED') AND (after_snapshot LIKE ? OR before_snapshot LIKE ?) ORDER BY id DESC LIMIT 1",
            [`%"admission_no":${adm}%`, `%"admission_no":${adm}%`]
          );
          if (editAudit) {
            isRevised = true;
            const dStr = String(editAudit.timestamp || '').slice(0, 10);
            revisionNote = editAudit.reason ? `${editAudit.reason}${dStr ? ` (${dStr})` : ''}` : `Modified ${dStr}`;
          }
        } catch {}
      }
      if (prevLatest) {
        return {
          doc_id: prevLatest.doc_id,
          version: Number(prevLatest.version) || 1,
          status: prevLatest.status || 'ISSUED',
          verification_hash: prevLatest.verification_hash || '',
          is_reprint: Number(prevLatest.version) > 1,
          is_revised: isRevised,
          revision_note: revisionNote,
        };
      }
      return {
        doc_id: '',
        version: 1,
        status: 'PREVIEW',
        verification_hash: 'PENDING',
        is_reprint: false,
        is_revised: isRevised,
        revision_note: revisionNote,
      };
    }

    const nextVersion = prevLatest ? Number(prevLatest.version) + 1 : 1;
    const docId = `DOC-${doc_type.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 8)}-${adm || 'ALL'}-V${nextVersion}-${Date.now().toString(36).toUpperCase()}`;
    const ts = nowIso();
    const snap = JSON.stringify(payload || {});
    const hash = crypto.createHash('sha256').update(`${docId}|${snap}|${ts}`).digest('hex').slice(0, 16).toUpperCase();

    if (prevLatest && prevLatest.status === 'ISSUED') {
      db.getDb().run(
        "UPDATE pdf_documents SET status = 'SUPERSEDED', superseded_by_id = ? WHERE doc_id = ?",
        [docId, prevLatest.doc_id]
      );
    }

    db.getDb().run(
      `INSERT INTO pdf_documents (
        doc_id, doc_type, admission_no, month_name, session, version, status,
        superseded_by_id, verification_hash, payload_snapshot, generated_at, actor_id
      ) VALUES (?, ?, ?, ?, ?, ?, 'ISSUED', '', ?, ?, ?, ?)`,
      [docId, doc_type, adm, mName, sess, nextVersion, hash, snap, ts, actor_id || 'Admin']
    );

    db.getDb().run(
      'INSERT INTO pdf_circulation_logs (doc_id, event_type, actor_id, timestamp) VALUES (?, ?, ?, ?)',
      [docId, 'VIEW', actor_id || 'Admin', ts]
    );

    let isRevised = false;
    let revisionNote = '';
    if (adm > 0) {
      try {
        const editAudit = db.queryOne(
          "SELECT action, reason, before_snapshot, after_snapshot, timestamp FROM ledger_audit_logs WHERE action IN ('EDIT_RECEIPT', 'REVERSE_RECEIPT', 'EDIT_PAID_BILL') AND (after_snapshot LIKE ? OR before_snapshot LIKE ?) ORDER BY id DESC LIMIT 1",
          [`%"admission_no":${adm}%`, `%"admission_no":${adm}%`]
        );
        if (editAudit) {
          isRevised = true;
          const dStr = String(editAudit.timestamp || '').slice(0, 10);
          revisionNote = editAudit.reason ? `${editAudit.reason}${dStr ? ` (${dStr})` : ''}` : `Modified ${dStr}`;
        }
      } catch {
        // Ignore if audit query fails
      }
    }
    if (!isRevised && prevLatest && prevLatest.payload_snapshot && prevLatest.payload_snapshot !== snap) {
      isRevised = true;
      revisionNote = `Updated on ${ts.slice(0, 10)}`;
    }

    return {
      doc_id: docId,
      doc_type,
      version: nextVersion,
      status: 'ISSUED',
      verification_hash: hash,
      generated_at: ts,
      superseded_previous_id: prevLatest ? prevLatest.doc_id : null,
      is_reprint: nextVersion > 1,
      is_revised: isRevised,
      revision_note: revisionNote,
    };
  });
}

function logPdfCirculation(db, { doc_id, event_type, actor_id = 'Admin' }) {
  ensureLedgerTables(db);
  if (!doc_id) return { ok: false };
  db.runSql(
    'INSERT INTO pdf_circulation_logs (doc_id, event_type, actor_id, timestamp) VALUES (?, ?, ?, ?)',
    [String(doc_id), String(event_type || 'PRINT'), String(actor_id || 'Admin'), nowIso()]
  );
  return { ok: true };
}

function getReconciliationSummary(db, { session = '2026-2027', month_name = '' } = {}) {
  ensureLedgerTables(db);
  const billWhere = month_name ? 'WHERE session = ? AND month_name = ?' : 'WHERE session = ?';
  const billParams = month_name ? [session, month_name] : [session];
  const bills = db.queryAll(`SELECT * FROM fee_bills ${billWhere}`, billParams);

  const txWhere = month_name ? "WHERE session = ? AND month_name = ? AND COALESCE(is_reversed, 0) = 0 AND COALESCE(entry_type, 'PAYMENT') = 'PAYMENT'" : "WHERE session = ? AND COALESCE(is_reversed, 0) = 0 AND COALESCE(entry_type, 'PAYMENT') = 'PAYMENT'";
  const txs = db.queryAll(`SELECT * FROM fee_transactions ${txWhere}`, billParams);

  const transfers = db.queryAll(
    month_name ? 'SELECT * FROM carry_forward_transfers WHERE session = ? AND (from_month = ? OR to_month = ?)' : 'SELECT * FROM carry_forward_transfers WHERE session = ?',
    month_name ? [session, month_name, month_name] : [session]
  );

  let totalBilled = 0;
  let totalCashCollected = 0;
  let totalOpenCarryOut = 0;
  let totalSettledCarryOut = 0;
  let totalOpenDue = 0;
  const invariantMismatches = [];

  for (const b of bills) {
    const orig = clampNonNegInt(b.total_amount);
    const paid = clampNonNegInt(b.paid_amount);
    const transferred = clampNonNegInt(b.arrears_transferred);
    const bal = clampNonNegInt(b.balance);
    totalBilled += orig;
    totalOpenDue += bal;
    if (orig !== paid + transferred + bal) {
      invariantMismatches.push({ bill_id: b.id, admission_no: b.admission_no, month: b.month_name, orig, paid, transferred, bal });
    }
  }

  for (const t of txs) {
    // Credit-applied bill rows (payment_method='Credit') draw from previously collected advance cash (-ADV);
    // do not double-count them in cash_bank_collections.
    if (String(t.payment_method || '').toLowerCase() === 'credit') continue;
    totalCashCollected += clampNonNegInt(t.amount);
  }
  for (const tr of transfers) {
    if (tr.status === 'OPEN' || tr.status === 'PARTIALLY_SETTLED') {
      totalOpenCarryOut += Math.max(0, clampNonNegInt(tr.amount) - clampNonNegInt(tr.settled_amount));
    } else if (tr.status === 'SETTLED') {
      totalSettledCarryOut += clampNonNegInt(tr.settled_amount);
    }
  }

  return {
    session,
    month_name: month_name || 'All',
    total_billed: totalBilled,
    cash_bank_collections: totalCashCollected,
    carry_forward_open: totalOpenCarryOut,
    carry_forward_settled: totalSettledCarryOut,
    remaining_open_due: totalOpenDue,
    invariant_ok: invariantMismatches.length === 0,
    invariant_mismatches: invariantMismatches,
  };
}

function getStudentKhata(db, { admission_no, session = '2026-2027' }) {
  ensureLedgerTables(db);
  const adm = Number(admission_no);
  const bills = db.queryAll('SELECT * FROM fee_bills WHERE admission_no = ? AND session = ? ORDER BY id ASC', [adm, session]);
  const txs = db.queryAll('SELECT * FROM fee_transactions WHERE admission_no = ? AND session = ? ORDER BY id ASC', [adm, session]);
  const transfers = db.queryAll('SELECT * FROM carry_forward_transfers WHERE admission_no = ? AND session = ? ORDER BY id ASC', [adm, session]);
  const allocations = db.queryAll('SELECT * FROM settlement_allocations WHERE admission_no = ? ORDER BY id ASC', [adm]);
  const auditLogs = db.queryAll("SELECT * FROM ledger_audit_logs WHERE entity_id IN (SELECT CAST(id AS TEXT) FROM fee_bills WHERE admission_no = ? AND session = ?) OR entity_id IN (SELECT CAST(id AS TEXT) FROM fee_transactions WHERE admission_no = ? AND session = ?) ORDER BY id DESC LIMIT 50", [adm, session, adm, session]);
  return { admission_no: adm, session, bills, transactions: txs, transfers, allocations, audit_logs: auditLogs };
}

module.exports = {
  DEFAULT_MONTHS,
  toInt,
  clampNonNegInt,
  ensureLedgerTables,
  writeAuditLog,
  deriveSettlementState,
  buildTransferNote,
  recordCarryForwardLink,
  settleCarryForwardsFifo,
  cascadeArrearsForward,
  recalculateSubsequentMonths: cascadeArrearsForward,
  supersedePdfsForScope,
  reverseReceiptTransaction,
  editReceiptTransaction,
  issuePdfDocument,
  logPdfCirculation,
  getReconciliationSummary,
  getStudentKhata,
};

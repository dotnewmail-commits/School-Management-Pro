# Financial Accuracy Audit & Hardening Checklist (21 Phases)

## Module-by-Module Audit Summary (40 Modules)
1. **Make Fee Bill** (`MakeFeeBill.tsx`, `fee-bill-queries.cjs`): Net Total sticky footer present; uses `calcRow` integer math; protected against duplicates via `idx_fee_bills_unique_active`.
2. **Set Fee Bill / Bulk Advance / Summer** (`MakeFeeBill.tsx`, `combinedVoucher.ts`, `voucher-sets-service.cjs`): Separate monthly records, FIFO carry-forward, combined total counted once.
3. **Single Month & Auto Generation** (`fee-generation-manager.cjs`, `fee-bill-queries.cjs`): Safe withdrawal, pause-on-undo, missing-bills-only, duplicate prevention.
4. **Fee Collection (Due & Received)** (`FeeCollection.tsx`, `fee-bill-queries.cjs`): Atomic `collectFeePaymentCore` + idempotency; **Gap fixed**: added sticky `<tfoot>` Grand Total rows on screen Due & Received tables.
5. **Fee Registers & Defaulters** (`FeeRegister.tsx`, `FeeDefaulters.tsx`): Sticky `<tfoot>` Net Total + Print Grand Total + Principal's Signature verified.
6. **Master Fee Bill / Master Family / Family Reports** (`FeeBillPrintView.tsx`, `FamilyFeeReportPrintView.tsx`): Reconciles with `fee_bills` and `fee_transactions`.
7. **Family Fee Collection** (`FeeCollection.tsx`, `collectFamilyFeePayment`): Single parent receipt + per-child allocations; cash counted once.
8. **Student Statement & Payment History** (`StudentPaymentHistoryPrintView.tsx`, `getStudentPaymentHistory`): Excludes withdrawn bills & reversed transactions.
9. **Discounts, Admission, Exam, Science, Other, Late Fee, Arrears, Credit, Reversals, Receipt Edit**: Integer PKR math in `ledger-service.cjs` & `fee-bill-queries.cjs`.
10. **Daily Collection, Cash Book, Income & Expenses, Institutional & Bank Accounts** (`AccountingSuite.tsx`, `accountingEngine.ts`, `BudgetingSuite.tsx`): **Defects fixed** in `accountingEngine.ts`: (a) removed hardcoded `'December'` / `'2026-2027'`, now uses dynamic session & current month; (b) excluded `is_reversed` / `REVERSAL` transactions from Cash/Bank debits.
11. **Staff Salaries, Payroll, Advances, Deductions** (`StaffPayrollPage.tsx`, `PayrollPDFDocuments.tsx`, `module_store`): Audited via Financial Health Check.
12. **Bookshop / Kitab POS** (`kitabpos_db`, `module-queries.cjs`): Integrated in double-entry ledger & Financial Health Check.
13. **Dashboard Financial Statistics** (`getDashboardStats`): Reconciled against `fee_bills` and active `fee_transactions`.
14. **Financial Reconciliation Centre**: Added **Accounts → Financial Health Check** (`electron/financial-reconciliation.cjs` + `AccountingSuite.tsx`).

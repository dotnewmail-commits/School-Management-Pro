# School Management Pro — 3-Phase Implementation & Acceptance Checklist

Created: 2026-12-30  
Completed & Verified: 2026-12-30  
Scope: Local implementation & verification with synthetic data and disposable databases only.  
Guardrails: No live DB edits, no real school data, no physical printing, no sending, no release/deployment. Preserved all prior PDF/payroll fixes, single-month workflows, and unrelated edits.

---

## Phase 1: Bulk Print, Performance & Consistent Bill Numbers
- [x] Consolidate redundant standalone bulk voucher buttons in `MakeFeeBill.tsx` under the single `Bulk Print` dialog (kept filters, individual printing, and unrelated reports).
- [x] Support academic session, any selected months, editable Summer Holidays shortcut, fee status, current filtered results, one or multiple classes/sections (e.g., `Prep A+B`), or Whole School within authorized campus.
- [x] Preserve separate monthly vouchers and combined per-student sets.
- [x] Offer Preview, Print, Separate Class PDFs, and Single Ordered PDF with class page ranges.
- [x] Show per-class student/voucher counts, estimated sheets, and missing bills.
- [x] Print ready classes immediately and support `Next Class` without losing selected months/filters.
- [x] Deterministic academic class rank sorting (`Playgroup`, `Kindergarten`/`KG`, `Nursery`, `Prep`, `1`–`12` + aliases + deterministic fallback for unknown classes) -> section (`A/B/C`) -> natural numeric admission/roll no. -> chronological academic month (`March`..`February`), preserved across preview, print, reprints, and parallel processing (`src/utils/academicSort.ts`, `electron/academic-sort.cjs`).
- [x] Profiled on **430 synthetic students × 3 months = 1,290 monthly bills** (and **430 combined sets**): batch reads, bounded rendering, on-demand visible page preview (`visibleSheetsInWindow: 1`), early first class availability (`firstReadyClassPreviewMs: 1.95–2.12s`, `openAndLoad3MonthsMs: 1.49s`, `wholeSchool430PreviewMs: 1.27s`), progress, cancel, retry without duplicates.
- [x] Verified print options control output (1/2/3/4 copies, portrait vs landscape, separate vs combined, class-by-class vs single ordered PDF).
- [x] Display original saved `Bill No.` consistently in `MakeFeeBill`, `FeeCollection` (Fee Due & Fee Received lists + detail box), vouchers, family receipts, POS A4 side-by-side PDFs, and reprints (per student/month for combined sets), preserving distinct `Receipt #` (`invoice_id`), history, thermal formats, and existing numbers.

## Phase 2: Set Fee Bill, Monthly Arrears & Last Month
- [x] Added clear `Set Fee Bill (2–3 Mos / Range)` option in `New Month/Term` advance workflow for 2 or 3 months and any consecutive academic range, including cross-year `Dec–Jan`.
- [x] Read-only preview (`voucherSets:preview`); ONLY explicit confirmed generation (`voucherSets:generate`) creates missing monthly bills in order. Never generates on open, search, preview, print, or reprint.
- [x] Preserves manually entered opening arrears, existing and paid bills, and carry-forward transfers; idempotent retries.
- [x] Every month shown in its own tab and table; auto-opens final month after generation; `View Set` shows selected student's complete history from first to last month.
- [x] Class totals count each final balance once (no summing rolling balances).
- [x] Ruled 6-column monthly breakdown on every combined copy and in-app: Month, Bill#, Opening Arrears & Source, Current Net Fees, Payments/Credits Allocated, Informational Closing Balance (`Bal.*`).
- [x] Labels earlier rolling balances as informational; last month opening arrears = all prior unpaid debt once; highlights ONE final amount due including last month's own fee; preserves single combined late fine and before/after due amounts.
- [x] Reconciles actual ledger links & manual openings; detects/flags discrepancies (gaps, nonconsecutive selections, disabled carry, missing bills, overlapping sets, invariant mismatches), offers separate bills or verified breakdown, and blocks unsafe combined collection.

## Phase 3: Saved Sets, Collection, Reprints, Siblings & All PDFs
- [x] Backward-compatible idempotent schema migration (`voucher_sets`, `voucher_set_items`, `voucher_set_snapshots`, `fee_transactions.set_ref/bill_no_snapshot`, `settlement_allocations.cash_applied/target_bill_no`) + SHA-256 verified backup & exact rollback (`createSchemaBackup` / `rollbackSchemaFromBackup`).
- [x] Persists stable per-student `set_ref` (`SET-...`), distinct from `batch_ref`; atomic `SAVEPOINT`-nested transactions (`electron/db.cjs`); versioned issue snapshots.
- [x] Added `Find Set / Reprint` (`FindSetReprintModal.tsx`) in `StudentPaymentHistoryPrintView`, `MakeFeeBill`, and `FeeCollection`, persisting across restart; reprints selected student, class/section, or original batch in academic order.
- [x] Distinguishes **Original Copy (`REPRINT (V1)`)** from **Current Outstanding Statement (`CURRENT STATEMENT` / `PAID STATEMENT`)**; strictly read-only.
- [x] Added **Combined / Summer Voucher** search & payment (`CombinedSetPaymentModal.tsx`) alongside single-month Fee Collection: search by barcode/set ref, original Bill No., admission no., or linked family; live balance even for old prints; FIFO allocation preview before commit.
- [x] Reuses `settleCarryForwardsFifo` / `collectFeePaymentCore`: oldest eligible unpaid debt first (including earlier linked opening dues like May), never collects unrelated months, avoids duplicate settlement, records one receipt with linked cash-matching allocation lines, atomic commit + idempotency, blocks overpayment unless explicit credit flow, preserves audited reversals restoring balances/allocations & syncing set status.
- [x] Explicit sibling links only (never merges by similar name/phone); per-child split review before confirmation; oldest-first within each selected child; tested paid, unselected, unlinked siblings, partial payments, and reversals.
- [x] Approved branding & layouts verified at 100%: A4 margins `0.3 in` (`7.62 mm`) once on all 4 sides, fixed-width landscape 1/2 (`68.06 mm`), full-width 3 (`91.74 mm`) and 4 (`68.06 mm`), centered single portrait at exact `68.19 × 194.16 mm` (`x=70.90 mm, y=51.12 mm`).
- [x] Readable 12-month March–February payment amounts & dates grid (`.vhistory`) rendered on **EVERY A4 voucher copy** (1–4, portrait, combined, reprints, zero & stacked partial cases).
- [x] Reserved `1 inch` (`25.4 mm`) stamp area (`.vstamp-slot`), enlarged signatures, scannable barcode with digits, zero overlap & zero clipping.
- [x] Completed populated synthetic PDF verification including Student Payment History, Family Fee Reports, Exams Report Cards (3 pages, fixed `raw.toUpperCase()` crash & defensive `FamilyFeeReportPrintView` totals), POS Side-by-Side A4 (distinct `Bill No.` + `Receipt #`), POS 80mm thermal, ordered 6-class combined batch (6 pages), REPRINT vs Current Statement, plus previously verified Payroll (5 & 40), Admissions (1 page), Certificates, and Student Reports.

---

## Acceptance Tests Matrix
- [x] **A1**: May unpaid `3,000` + Jun–Aug `3,000` net each -> openings `3,000 / 6,000 / 9,000`; 2-month total `9,000`; 3-month total `12,000` before fine. (`PASS`)
- [x] **A2**: June payment `2,000` BEFORE July generation -> July opening `4,000`, August final `10,000`. (`PASS`)
- [x] **A3**: Separate unpaid fixture -> collect `7,000` after generation -> allocates `3,000` May, `3,000` June, `1,000` July -> leaves July `2,000`, August `3,000`. (`PASS`)
- [x] **A4**: Second payment `5,000` clears all -> total cash = `12,000` (unrelated Sep untouched). (`PASS`)
- [x] **A5**: Reverse second payment -> `5,000` reopens accurately across July (`2,000`) & August (`3,000`), cash = `7,000`. (`PASS`)
- [x] **A6**: Restart & reprint (both `REPRINT` snapshot and `Current Outstanding Statement`) -> zero ledger changes. (`PASS`)
- [x] **A7**: Manual openings, cleared accounts, earlier single-month payments, retries/idempotency, duplicate scans, family split (explicit-only, paid/unselected/unlinked siblings + partial + reversal), missing/discrepant chains blocked, cross-year `Dec–Jan`. (`PASS`)
- [x] **A8**: Schema upgrade, SHA-256 backup, and exact rollback test on disposable fixture. (`PASS`)
- [x] **A9**: 430 × 3 (1,290 bills / 430 combined sets) timing profile & ordered multi-class batch PDF verified. (`PASS`)
- [x] **A10**: Full `verify`, all accounting/acceptance suites, `tsc --noEmit`, `vite build`, and visual inspection of real synthetic PDFs (first, middle, last pages). (`PASS`)

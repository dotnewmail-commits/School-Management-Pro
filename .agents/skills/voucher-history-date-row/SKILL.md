---
name: voucher-history-date-row
description: Adds a Payment Date row underneath the 12-month Paid Amount row on Fee Vouchers (including stacked partial/split payments in the same month) in School Management Pro. Use when the user asks to apply the "voucher history date row" or add payment dates under the 12-month fee voucher strip.
---

# Fee Voucher 12-Month Amount + Date Strip

This skill implements the 3-row 12-month payment history strip at the bottom of fee vouchers in `src/components/FeeBillPrintView.tsx`.

## Target Design
For each month column (`Mar` through `Feb`) in `renderVoucherCopy` (`variant`: `'single'`, `'two'`, `'bank3'`):

1. **Row 1 (Header):** Month short name (`Mar`, `Apr`, ..., `Feb`).
2. **Row 2 (Paid Amount Box):**
   - Show **only actual paid amounts** (leave unpaid months blank so parents do not confuse unpaid current dues with already-paid amounts).
   - **Single payment:** e.g., `3400`.
   - **Multiple partial payments in the same month:** Stack each installment amount vertically inside the cell (`<div>2000</div><div>1000</div>`).
3. **Row 3 (Payment Date Box underneath Amount):**
   - Enable this row for `'single'`, `'two'`, and `'bank3'` (previously only `'bank3'` rendered a date row).
   - **Single payment:** Show short date `DD/MM` (e.g., `05/01`).
   - **Multiple partial payments in the same month:** Stack each payment date vertically in the same order as the amounts (`<div>05/01</div><div>18/01</div>`).
   - **Unpaid month:** Show `/` or leave blank cleanly.

## Implementation Steps
1. Inspect how `historyByAdm` is populated in `src/pages/FeeCollection.tsx` (or wherever `FeeBillPrintView` receives `historyByAdm`) and ensure each month entry preserves an array of individual payments `{ amount: number; date: string }[]` alongside `paid` and `pay_date`.
2. Update `src/components/FeeBillPrintView.tsx` around the 12-month strip (`!isBank4`) to:
   - Render Row 2 with actual paid amounts (stacked if `payments.length > 1`).
   - Render Row 3 for all non-`bank4` variants (`single`, `two`, `bank3`) with payment dates (stacked if `payments.length > 1`), matching the `single` variant's 2 extra trailing empty `<td>` cells so borders stay aligned.
3. Run `npx tsc --noEmit` and `npm run build` to verify zero errors.

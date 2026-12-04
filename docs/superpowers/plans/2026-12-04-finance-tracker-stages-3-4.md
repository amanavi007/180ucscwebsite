# Finance Tracker, Stages 3 and 4 Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: superpowers:executing-plans (native execution chosen by the user).

**Goal:** Collections (member dues, jacket orders) and the monthly money check: reconciliation with a second exec's sign-off, a monthly report, quarter budgets, CSV export, and a way to set up the Official pool.

**Architecture:** Same as stages 1 and 2: pure logic in `src/lib/finance/` (tested), thin server actions, Server Component pages, exec-only RLS. Marking a collection row paid creates a normal income ledger entry, so balances never need a second entry.

**Spec:** `docs/superpowers/specs/2026-12-03-finance-tracker-design.md` (Collections, Monthly check and reports, Attention items). Earlier plans: stage 1, stage 2.

## Global Constraints

- All earlier constraints hold (exec-only via RLS + `isExec`, integer cents, no hard deletes, `logAudit` on every write, theme tokens only, one lime button per page, status as a word in a chip, details in a side panel, dialogs/textareas cap height and scroll, no `.in()` on growable lists, no Claude attribution in commits).
- Collection amount is a per-collection setting, never hard-coded; the same amount for every row of a collection. Statuses: `owed`, `paid`, `waived`. A waiver records who and why. Members never see any of this.
- Marking paid creates one income entry (category Dues or Merch, pool Unofficial by default, payer named). Marking unpaid voids that entry (reason "Marked unpaid") and reopens the row. A row whose entry was voided in the ledger counts as owed again.
- Reconciliation records the real balance you read from Venmo/Zelle (or the SOMeCA ledger), the balance the tracker computed as of that date, and the difference. Sign-off must come from an exec who is **not the current holder** of that pool. Never edit past reconciliations.
- Attention items added: a pool not reconciled in 30 days (counted from the pool's opening date when it was never reconciled), a reconciliation waiting for sign-off, unpaid collection rows.
- Finance becomes six views (Overview, Ledger, Reimbursements, Planned, Collections, Reports). This is a second documented exception to the four-view limit (People is the first); the rulebook is updated in the same change.
- Budgets are per quarter and per category; "actual" is non-voided expenses (club-paid or fronted) dated inside the quarter. Income and paybacks are not spending.

## Review Focus

1. Marking a row paid twice, or marking a waived/paid row paid: refused, never two income entries.
2. Unmarking a payment, then marking it again: one live income entry at a time.
3. A reconciliation for a pool that was never set up, a date before the pool opened, or a future date: refused with a plain message.
4. A holder signing off their own pool's reconciliation, or signing twice: refused.
5. A quarter with no budget, a budget for a category with no spending, and spending in a category with no budget.

## File structure

| File | Responsibility |
| --- | --- |
| `src/lib/finance/collections.ts` (+test) | row status, totals, roster building, income entry fields |
| `src/lib/finance/reconcile.ts` (+test) | balance as of a date, difference, staleness, sign-off rule |
| `src/lib/finance/report.ts` (+test) | monthly report, budget progress, CSV rows |
| `supabase/migrations/20261204000001_finance_stage3_4.sql` | collections, items, reconciliations, budgets |
| `src/lib/data/finance.ts`, `src/actions/finance.ts` | extended snapshot and actions |
| `finance/collections/`, `finance/reports/` | the two new views |

---

### Task 1: Collections logic
**Files:** Create `src/lib/finance/collections.ts`, test `collections.test.ts`
**Interfaces:** `interface CollectionItem { id: string; collection_id: string; member_id: string | null; name: string; amount: number; status: "owed" | "paid" | "waived"; entry_id: string | null; waived_reason: string | null }`; `effectiveStatus(item: CollectionItem, entries: LedgerEntry[]): "owed" | "paid" | "waived"` (a `paid` row whose entry is missing or voided is `owed`); `collectionStats(items: CollectionItem[], entries: LedgerEntry[]): { paidCount: number; owedCount: number; waivedCount: number; collectedCents: number; outstandingCents: number }`; `buildRoster(members: { id: string; name: string }[], extraNames: string[], amount: number): { member_id: string | null; name: string; amount: number }[]` (members first, then extra names, trimmed, empty and duplicate names dropped case-insensitively); `incomeFieldsFor(item: CollectionItem, collection: { name: string; kind: "dues" | "merch" | "other" }, paid: { date: string; method: string | null; pool: Pool | null }): EntryInput` (type income, category Dues/Merch/Other, description `<collection name>: <person>`, counterparty name, amount from the item).
- [ ] Failing tests for each (including: paid row with a voided entry is owed; waived rows add nothing to outstanding; duplicate "kai hay"/"Kai Hay" dropped; merch gives category Merch), implement, pass, commit.

### Task 2: Reconciliation logic
**Files:** Create `src/lib/finance/reconcile.ts`, test `reconcile.test.ts`; modify `balances.ts` (optional `asOf` argument)
**Interfaces:** `computePoolBalance(pool, config, entries, asOf?: string)` counts only entries dated on or before `asOf` when given (existing behavior unchanged without it); `interface Reconciliation { id: string; pool: Pool; as_of: string; actual_balance: number; computed_balance: number; difference: number; note: string | null; reconciled_by: string | null; signed_off_by: string | null; signed_off_at: string | null; created_at: string }`; `checkReconcileInput(args: { config: PoolConfig | undefined; asOf: string; today: string; actual: number }): { ok: true } | { ok: false; error: string }` (needs a set-up pool, `asOf` not before `counts_from` and not after `today`, actual a finite number with at most 2 decimals); `daysSinceReconciled(config: PoolConfig, recs: Reconciliation[], today: string): number` (days since the newest reconciliation's `as_of`, or since `counts_from` if none); `canSignOff(args: { signerId: string; holderId: string | null; rec: Reconciliation }): { ok: true } | { ok: false; error: string }` (refuses the holder, refuses an already signed record).
- [ ] Failing tests (asOf boundary inclusive; never-reconciled counts from counts_from; holder refused; second signature refused; no holder recorded allows any exec), implement, pass, commit.

### Task 3: Monthly report and budgets logic
**Files:** Create `src/lib/finance/report.ts`, test `report.test.ts`
**Interfaces:** `monthlyReport(args: { pool: Pool; config: PoolConfig; entries: LedgerEntry[]; month: string /* YYYY-MM */ }): { startCents: number; endCents: number; incomeCents: number; spentCents: number; paybackCents: number; transferInCents: number; transferOutCents: number; byCategory: { category: string; cents: number }[] }` (start = balance on the last day of the previous month, end = balance on the last day of the month; counts only entries on or after `counts_from`; `start + income - spent - payback + in - out = end` always holds); `budgetProgress(args: { budgets: { category: string; amount: number }[]; entries: LedgerEntry[]; start: string; end: string }): { category: string; budgetCents: number; actualCents: number; remainingCents: number }[]` (union of budgeted and spent categories, spending from non-voided expenses dated in range, sorted by category); `ledgerCsvRows(entries: LedgerEntry[], names: (id: string | null) => string | null): { headers: string[]; rows: (string | number)[][] }`.
- [ ] Failing tests (identity holds for a month with income, club expense, payback and a transfer; fronted expense adds no `spentCents` until paid back because the payback is the cash movement; categories with no budget appear with budget 0; voided ignored), implement, pass, commit.

### Task 4: Migration, types, audit labels
**Files:** Create `supabase/migrations/20261204000001_finance_stage3_4.sql`; modify `database.types.ts`, `audit-labels.ts`
**Interfaces:** `finance_collections(id, name, kind 'dues'|'merch'|'other', amount numeric(12,2) > 0, quarter_id references quarters on delete set null, pool finance_pool default 'unofficial', closed boolean default false, created_by, created_at)`; `finance_collection_items(id, collection_id references finance_collections on delete cascade, member_id references profiles on delete set null, name text not null, amount numeric(12,2) > 0, status text check in (owed,paid,waived) default owed, entry_id references finance_entries on delete set null, paid_date date, waived_reason text, waived_by references profiles, created_at)`; `finance_reconciliations(...)` per the logic type; `finance_budgets(id, quarter_id references quarters on delete cascade, category text, amount numeric(12,2) >= 0, unique (quarter_id, category))`. RLS exec-only on all four. Audit labels: `finance.collection_created`, `finance.collection_paid`, `finance.collection_unpaid`, `finance.collection_waived`, `finance.reconciled`, `finance.signed_off`, `finance.budget_saved`, `finance.pool_setup`.
- [ ] Write SQL, types, typecheck, commit. The user applies it in the Supabase SQL editor (`pbcopy`), never `supabase db push`.

### Task 5: Data layer and actions
**Files:** Modify `src/lib/data/finance.ts`, `src/actions/finance.ts`
**Interfaces:** snapshot gains `collections`, `collectionItems`, `reconciliations` (newest first), `budgets`. Actions (all `requireExec`, `logAudit`, revalidate): `createCollection(input: { name; kind; amount; quarter_id: string | null; member_ids: string[]; extra_names: string[] })` (uses `buildRoster`, amount above 0 with at most 2 decimals, at least one row); `markCollectionPaid(input: { item_ids: string[]; date: string; method: string | null })` (bulk; refuses rows not `owed` and rows whose collection is closed; one income entry per row via `incomeFieldsFor`; if any entry insert fails, the entries created in this call are deleted); `markCollectionUnpaid(item_id: string)` (voids the entry with reason "Marked unpaid" and reopens); `waiveCollectionItem(item_id: string, reason: string)`; `addCollectionRows(collection_id: string, member_ids: string[], extra_names: string[])`; `closeCollection(id: string, closed: boolean)`; `reconcilePool(input: { pool; as_of; actual_balance; note })` (uses `checkReconcileInput`, computes the balance as of that date from the snapshot); `signOffReconciliation(id: string)` (uses `canSignOff` with the current holder); `saveBudgets(input: { quarter_id: string; budgets: { category: string; amount: number }[] })` (upsert; amount 0 deletes the row); `setupPool(input: { pool: "official"; opening_balance: number; counts_from: string })` (only when that pool has no row).
- [ ] Implement, `npm run typecheck && npx vitest run src/lib/finance`, commit.

### Task 6: Collections view
**Files:** Create `finance/collections/page.tsx`, `collections-view.tsx`, `collection-dialog.tsx`
Behavior: quarter-scoped (`?quarter=`). One card per collection (name, amount each, a "12 of 40 paid" word, collected and outstanding totals). A card opens a side panel with the roster: checkbox per row, status chip (Owed / Paid / Waived), search, filter chips (Owed, Paid, Waived). Select rows then "Mark paid" (date and method) records them in one go; a paid row has "Mark unpaid"; an owed row has "Waive" (reason required). "New collection" is the page's one main button (dialog: name, kind, amount, who is on it: everyone active by default with the option to untick, plus a box for extra names one per line). Empty state explains dues and jackets.
- [ ] Implement, typecheck, lint, commit.

### Task 7: Reports view
**Files:** Create `finance/reports/page.tsx`, `reports-view.tsx`, `reconcile-dialog.tsx`, `setup-pool-dialog.tsx`; modify `pool-card.tsx`
Behavior: quarter-scoped; three tabs via `UrlTabs` (`?tab=`): **Monthly check** (per pool: "Reconcile now" dialog with the real balance, date, note; list of past reconciliations with difference chip Matches / Off by $X and sign-off state with "Sign off" button for an eligible exec), **Report** (pick a month and a pool, see start, income, spent, paid back, transfers, end, by category; "Download CSV" for the report and "Download full ledger CSV"), **Budgets** (the quarter's categories with an amount input each, planned against actual with a bar and a word chip Under / Close / Over; one Save button). An un-set-up Official pool shows "Set up Official" with opening balance and start date. Pool cards on Overview show "Last reconciled N days ago" (or "Never").
- [ ] Implement, typecheck, lint, commit.

### Task 8: Navigation, rulebook, attention
**Files:** Modify `nav-links.ts` (Collections and Reports, both `quarterScoped`), `admin-nav.test.ts`, `docs/ui-rulebook.md`, `admin-attention.ts` (+test), `data/admin-attention.ts`, `hub/attention-list.tsx`, `data/finance.ts` (`getFinanceAttentionCounts` adds `financeStale`, `financeUnsigned`, `financeUnpaid`)
- [ ] Failing tests first: six siblings for Finance; attention items `finance-stale` ("The Unofficial pool hasn't been checked in N days"), `finance-unsigned`, `finance-unpaid`; omitted for zero/null. Implement, pass, typecheck, commit.

### Task 9: Final checks
- [ ] `npm run test && npm run typecheck && npm run lint`; rulebook section 10 checks on `finance/`; `npx next build`; update `docs/architecture.md` only if needed; commit. The user applies the migration and runs the merge.

---

## Self-review

Spec coverage: collections (T1, T4-T6), monthly reconcile with last-reconciled and second-exec sign-off (T2, T5, T7), report and CSV (T3, T7), quarter budgets (T3, T7), attention items (T8), Official pool setup (T5, T7). Not built: a separate end-of-term handoff file (the full ledger CSV plus the custody history cover it), Venmo CSV matching (deferred by the user).

# Finance Tracker, Stage 1 Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** An exec-only Finance area in the portal with a two-pool ledger (Unofficial/Official), custody handoffs, easy reimbursements, and a one-time import of the old Venmo spreadsheet.

**Architecture:** All money logic is pure TypeScript in `src/lib/finance/` (integer cents, unit-tested); pool balances and owed amounts are always computed from ledger rows, never stored. Supabase tables with exec-only RLS; server actions are thin (auth check, validate, write, `logAudit`, revalidate). Pages are Server Components under `/portal/admin/finance/*` following `docs/ui-rulebook.md`.

**Tech Stack:** Next.js 16 App Router, Supabase (Postgres + RLS), vitest, existing shadcn-style `src/components/ui`.

**Spec:** `docs/superpowers/specs/2026-12-03-finance-tracker-design.md` (this plan is stage 1 only: ledger, pools, custody/handoffs, reimbursements, sheet import. Receipts, AI, planned expenses, projects, collections/dues, reconciliation and reports are stages 2 to 4 and are NOT built here.)

## Global Constraints

- Access: all six exec roles (`is_exec()`) can view and edit everything; enforced in RLS and in each server action (`isExec`). Non-exec members never see finance data.
- Balances and owed amounts are computed from entries; no stored or hand-typed balance. Money math is in integer cents.
- Unofficial opens at **$1,981.00**, counting entries dated on or after **2026-12-03**; earlier (imported history) entries are reporting-only. Official has no opening row until set up later.
- An entry in the unknown pool ("Not sure", `pool = null`) counts as spending but is excluded from both balances until a pool is assigned.
- Transfers between pools are never income or expense. Nothing is hard-deleted: entries are voided (`voided_at`, `voided_by`, `void_reason`), stay visible, and are excluded from sums. Every write calls `logAudit`.
- Reimbursement payback defaults to the **Unofficial** pool; the user can pick Official or **Not sure**. The pool balance drops only when the payback is recorded. Missing receipts never block (receipts themselves are stage 2).
- An expense fronted by the current Unofficial holder is stored as paid from club funds (no reimbursement step).
- UI: theme tokens only, one lime button per page, status as a word in a chip, details in a side panel (row click does not navigate), `PageHeader` title, view and filters in the URL, every page in `nav-links.ts` so ⌘K finds it. Textareas/dialogs cap height and scroll. Read the relevant guide in `node_modules/next/dist/docs/` before writing Next.js code (AGENTS.md).
- `.in(column, list)` is forbidden on growable lists (`src/lib/in-filter-guard.test.ts`); fetch whole tables instead.
- Commit messages carry no Claude/Co-Authored-By line (user rule).

## Review Focus

1. A payback larger than what is owed to that person: rejected, never creates negative owed.
2. Voiding a payback re-opens the expenses it had settled; voiding an expense removes it from owed and balances.
3. Float traps: `0.1 + 0.2`, `$1,169.00`, `-$22.63` must come out exact in cents.
4. Boundary: an entry dated exactly 2026-12-03 counts toward the Unofficial balance; 2026-12-02 does not.
5. Sheet rows with `N/A` dates, blank rows, an amount-less "Funds Transfer: X to Y" row, and CSV cells containing commas: never crash, never silently invent an entry.

---

## File structure

| File | Responsibility |
| --- | --- |
| `src/lib/finance/types.ts` | Shared row/domain types |
| `src/lib/finance/money.ts` (+test) | cents parsing, math, formatting |
| `src/lib/finance/balances.ts` (+test) | pool balances, unassigned total |
| `src/lib/finance/owed.ts` (+test) | owed per person, payback allocation |
| `src/lib/finance/sheet-import.ts` (+test) | CSV to entry drafts, year inference |
| `src/lib/finance/validate.ts` (+test) | input validation for actions |
| `supabase/migrations/20261203000001_finance.sql` | tables, enums, RLS, seed |
| `src/lib/supabase/database.types.ts` | hand-add the new tables (file is hand-maintained) |
| `src/lib/data/finance.ts` | server-only fetchers |
| `src/actions/finance.ts` | server actions |
| `src/app/portal/(app)/admin/finance/` | `page.tsx` (Overview), `ledger/`, `reimbursements/`, shared dialogs/panel |

---

### Task 1: Types and money helpers

**Files:**
- Create: `src/lib/finance/types.ts`, `src/lib/finance/money.ts`
- Test: `src/lib/finance/money.test.ts`

**Interfaces:**
- Produces (`types.ts`):
  `type Pool = "unofficial" | "official"`; `type EntryType = "income" | "expense" | "payback" | "transfer"`;
  `interface LedgerEntry { id: string; date: string /* YYYY-MM-DD */; type: EntryType; pool: Pool | null; to_pool: Pool | null; amount: number /* dollars, > 0 */; fronted_by: string | null; counterparty_member_id: string | null; counterparty_name: string | null; method: "venmo"|"zelle"|"cash"|"other"|null; category: string | null; description: string; voided_at: string | null; created_at: string }`;
  `interface Allocation { payback_id: string; expense_id: string; amount: number }`;
  `interface PoolConfig { pool: Pool; opening_balance: number; counts_from: string }`;
  `const FINANCE_CATEGORIES: readonly string[]` = Food, Supplies, Merch, Printing, Fundraiser, Donation, Dues, Services, Gifts, Fees, Other.
- Produces (`money.ts`): `parseMoney(s: string): number | null` (cents, handles `$`, commas, leading `-`, parentheses negatives, blanks and `N/A` give null); `toCents(dollars: number): number`; `fromCents(c: number): number`; `formatMoney(cents: number): string` (e.g. `-$22.63`, `$1,981.00`).

- [ ] **Step 1: Write failing tests** in `money.test.ts`: `parseMoney("$1,169.00") === 116900`, `parseMoney("-$22.63") === -2263`, `parseMoney("(25.00)") === -2500`, `parseMoney("N/A") === null`, `parseMoney("") === null`, `toCents(0.1 + 0.2) === 30`, `formatMoney(198100) === "$1,981.00"`, `formatMoney(-2263) === "-$22.63"`.
- [ ] **Step 2: Run** `npx vitest run src/lib/finance/money.test.ts`. Expected: FAIL (module not found).
- [ ] **Step 3: Implement** `types.ts` and `money.ts` as specified; `toCents` uses `Math.round(x * 100)`.
- [ ] **Step 4: Run** the same command. Expected: PASS.
- [ ] **Step 5: Commit** `git add src/lib/finance && git commit -m "finance: types and money helpers"`

---

### Task 2: Pool balances

**Files:**
- Create: `src/lib/finance/balances.ts`
- Test: `src/lib/finance/balances.test.ts`

**Interfaces:**
- Consumes: `LedgerEntry`, `PoolConfig`, `toCents`.
- Produces: `computePoolBalance(pool: Pool, config: PoolConfig, entries: LedgerEntry[]): number` (cents); `computeUnassignedSpend(entries: LedgerEntry[], counts_from: string): number` (cents, non-voided club-paid expenses with `pool === null`).

Rules: skip voided entries and entries with `date < config.counts_from`. Effect on pool P: income into P adds; club-paid expense (`fronted_by === null`) from P subtracts; payback from P subtracts; transfer subtracts from `pool` and adds to `to_pool`. Fronted expenses (`fronted_by !== null`) have no pool effect. Entries with `pool === null` affect no balance.

- [ ] **Step 1: Write failing tests**: opening 198100 with no entries returns 198100; income $40 on 2026-12-03 adds 4000 (boundary, Review Focus 4); same income on 2026-12-02 adds 0; a voided expense is ignored; a fronted expense does not change the balance, but a payback of it reduces by its amount; a $100 transfer unofficial to official moves 10000 from one to the other and changes neither side's income/expense (assert the sum of both pools is unchanged); a `pool: null` expense changes neither balance but shows in `computeUnassignedSpend`.
- [ ] **Step 2: Run** `npx vitest run src/lib/finance/balances.test.ts`. Expected: FAIL.
- [ ] **Step 3: Implement** both functions with the rules above (sum in cents).
- [ ] **Step 4: Run** the test. Expected: PASS.
- [ ] **Step 5: Commit** `git commit -am "finance: pool balance computation"` (add new files first).

---

### Task 3: Owed amounts and payback allocation

**Files:**
- Create: `src/lib/finance/owed.ts`
- Test: `src/lib/finance/owed.test.ts`

**Interfaces:**
- Consumes: `LedgerEntry`, `Allocation`, `toCents`.
- Produces: `interface OwedExpense { expense: LedgerEntry; owedCents: number }`; `computeOwed(entries: LedgerEntry[], allocations: Allocation[]): Map<string /* member id */, OwedExpense[]>` (only non-voided fronted expenses with `owedCents > 0`, oldest date first; an allocation counts only if its payback entry is non-voided); `allocatePayback(owed: OwedExpense[], amountCents: number): { allocations: { expense_id: string; amount: number }[] } | { error: string }` (oldest first, partial allowed, error when amount is not positive or exceeds the total owed, Review Focus 1).

- [ ] **Step 1: Write failing tests**: an $86.40 expense fronted by Priya with no paybacks shows owed 8640; a payback allocating $50 leaves 3640; voiding that payback restores 8640 (Review Focus 2); voiding the expense removes it; `allocatePayback` of $100 across owed [$86.40 older, $22.00] gives 8640 then 1360; paying more than the total returns `{ error }`; paying exactly the total returns allocations that sum to it; amount 0 returns `{ error }`.
- [ ] **Step 2: Run** `npx vitest run src/lib/finance/owed.test.ts`. Expected: FAIL.
- [ ] **Step 3: Implement** `computeOwed` and `allocatePayback` per the contract.
- [ ] **Step 4: Run** the test. Expected: PASS.
- [ ] **Step 5: Commit** `git add src/lib/finance && git commit -m "finance: owed amounts and payback allocation"`

---

### Task 4: Sheet import parsing

**Files:**
- Create: `src/lib/finance/sheet-import.ts`
- Test: `src/lib/finance/sheet-import.test.ts` (inline a few CSV rows copied from `/Users/amanavi/Downloads/180 Venmo_Payment Tracker - Payment Tracker.csv`, including the multi-line Costco cell, the `N/A` rows, `"$1,169.00"`, the blank balance-only row and `Funds Transfer: Natalie to Harshi`)

**Interfaces:**
- Consumes: `parseCsvText` (`src/lib/csv-parse.ts`), `parseMoney`.
- Produces:
  `interface SheetRow { rawDate: string; who: string; cents: number | null; details: string }`;
  `parseSheet(csvText: string): SheetRow[]` (skips the header row);
  `inferYears(rows: SheetRow[], lastRowYear: number): (string | null)[]` (ISO date per row, null when unusable): works backward from the last row; a month that increases going backward means a year boundary; `N/A` date inherits the first dated row's date;
  `interface ImportDraft { date: string; type: "income" | "expense"; amount: number; counterparty_name: string | null; description: string; method: "venmo"|"zelle"|null; category: "Other" }`;
  `toDrafts(rows: SheetRow[], dates: (string | null)[]): { drafts: ImportDraft[]; skipped: { row: number; reason: string }[] }` (positive cents become income, negative become club-paid expense in `unofficial`; rows without an amount are skipped with a reason that keeps the "Funds Transfer: A to B" text so the user can record handoffs; `Venmo`/`Zelle` in details sets `method`).

- [ ] **Step 1: Write failing tests**: parsing the sample yields the Costco row with a two-line description and `-9210` cents; `inferYears(rows, 2026)` on the real date sequence gives the last row (`11/6`) `2026-11-06`, the `03/04` row `2025-03-04`, the first dated row (`10/6`) `2024-10-06`; the two `N/A` rows get `2024-10-06`; `toDrafts` makes `$1,169.00` an income of 1169 and `-$22.63` an expense of 22.63; the balance-only row and the amount-less transfer row land in `skipped`, no drafts are invented (Review Focus 5); an empty string input returns empty arrays without throwing.
- [ ] **Step 2: Run** `npx vitest run src/lib/finance/sheet-import.test.ts`. Expected: FAIL.
- [ ] **Step 3: Implement** the four functions per the contracts.
- [ ] **Step 4: Run** the test. Expected: PASS.
- [ ] **Step 5: Commit** `git add src/lib/finance && git commit -m "finance: spreadsheet import parser"`

---

### Task 5: Migration, DB types, audit labels

**Files:**
- Create: `supabase/migrations/20261203000001_finance.sql`
- Modify: `src/lib/supabase/database.types.ts` (add the tables; the file is hand-maintained, copy the shape of `exec_todos`), `src/lib/audit-labels.ts` (labels: `finance.entry_created`, `finance.entry_voided`, `finance.payback_recorded`, `finance.handoff_recorded`, `finance.imported`)

**Interfaces:**
- Produces tables (all RLS enabled, one `for all to authenticated using (public.is_exec()) with check (public.is_exec())` policy each, same style as `20261104000001_onboarding_attendance.sql`):
  - enums `finance_pool ('unofficial','official')`, `finance_entry_type ('income','expense','payback','transfer')`, `finance_method ('venmo','zelle','cash','other')`.
  - `finance_pools(pool finance_pool primary key, opening_balance numeric(12,2) not null, counts_from date not null)`; seed **only** `('unofficial', 1981.00, '2026-12-03')`.
  - `finance_entries(id uuid pk default gen_random_uuid(), date date not null, type, pool finance_pool null, to_pool finance_pool null, amount numeric(12,2) not null check (amount > 0), fronted_by uuid null references profiles on delete set null, counterparty_member_id uuid null references profiles on delete set null, counterparty_name text, method finance_method null, category text, description text not null default '', voided_at timestamptz, voided_by uuid references profiles on delete set null, void_reason text, created_by uuid references profiles on delete set null, created_at timestamptz default now())` with checks: `(fronted_by is null or (type = 'expense' and pool is null))`; `(type = 'transfer') = (to_pool is not null)`; `(to_pool is null or (pool is not null and to_pool <> pool))`; index on `(date)`.
  - `finance_payback_allocations(payback_id uuid references finance_entries on delete cascade, expense_id uuid references finance_entries on delete cascade, amount numeric(12,2) not null check (amount > 0), primary key (payback_id, expense_id))`.
  - `finance_custody(id uuid pk, pool finance_pool not null, holder_id uuid not null references profiles, from_date date not null, note text, created_at timestamptz default now())`; no seed (the first holder is recorded in the UI).

- [ ] **Step 1: Write the migration** exactly as above.
- [ ] **Step 2: Add types** to `database.types.ts` (Row/Insert/Update/Relationships per existing pattern) and the five audit labels.
- [ ] **Step 3: Verify** `npm run typecheck` passes.
- [ ] **Step 4: Commit** `git add supabase src && git commit -m "finance: schema, RLS and types"`
- [ ] **Step 5: Ask the user to apply it** (`supabase db push`, changes the live database; do not run it yourself). Until applied, pages below cannot be exercised live. The migration has not run against a real database; if it errors, fix the SQL and commit again.

---

### Task 6: Data layer and server actions

**Files:**
- Create: `src/lib/data/finance.ts`, `src/lib/finance/validate.ts`, `src/actions/finance.ts`
- Test: `src/lib/finance/validate.test.ts`

**Interfaces:**
- Consumes: Tasks 1 to 5; `getCurrentProfile`, `isExec`, `logAudit`, `createClient` (pattern from `src/actions/exec-todos.ts`).
- Produces (`data/finance.ts`, server-only, throws on error): `getFinanceSnapshot(): Promise<{ configs: PoolConfig[]; entries: LedgerEntry[]; allocations: Allocation[]; custody: { id: string; pool: Pool; holder_id: string; holder_name: string; from_date: string; note: string | null }[]; members: { id: string; name: string }[] }>` (whole tables; club-scale).
- Produces (`validate.ts`): `validateEntryInput(input: EntryInput): { ok: true; value: EntryInput } | { ok: false; error: string }` where `EntryInput` is `{ type: EntryType; date: string; amount: number; pool: Pool | null; to_pool: Pool | null; fronted_by: string | null; counterparty_name: string | null; method: string | null; category: string | null; description: string }` (amount > 0 with at most 2 decimals; valid date; transfer needs two different pools; fronted only on expense; description required for expense/income).
- Produces (`actions/finance.ts`, all `"use server"`, return `{ error?: string }`, all call `requireExec`, `logAudit`, `revalidatePath("/portal/admin/finance", "layout")`): `createEntry(input: EntryInput)` (when `fronted_by` equals the current holder of the `unofficial` pool, store it as `fronted_by: null, pool: "unofficial"` per the spec); `voidEntry(id: string, reason: string)` (reason required; voiding an expense that has live allocations is refused with a message to void the payback first); `recordPayback(input: { member_id: string; pool: Pool | null; date: string; method: string | null; note: string; amount: number })` (loads the snapshot, uses `computeOwed` + `allocatePayback`, inserts the payback entry and its allocations; on an allocation insert failure, delete the just-created payback entry); `recordHandoff(input: { pool: Pool; holder_id: string; from_date: string; note: string })`; `importEntries(drafts: ImportDraft[])` (inserts as club-paid, `pool: 'unofficial'`, `created_by` set).

- [ ] **Step 1: Write failing tests** for `validateEntryInput`: rejects amount 0, negative, 12.345; rejects a transfer with equal pools; rejects `fronted_by` on income; rejects an empty description on an expense; accepts a valid fronted expense with `pool: null`.
- [ ] **Step 2: Run** `npx vitest run src/lib/finance/validate.test.ts`. Expected: FAIL.
- [ ] **Step 3: Implement** `validate.ts`, then `data/finance.ts` and `actions/finance.ts` per the contracts.
- [ ] **Step 4: Run** `npx vitest run src/lib/finance src/lib/in-filter-guard.test.ts && npm run typecheck`. Expected: PASS.
- [ ] **Step 5: Commit** `git add src && git commit -m "finance: data layer and actions"`

---

### Task 7: Navigation, layout, rulebook, attention

**Files:**
- Modify: `src/components/layout/nav-links.ts` (add `"admin-finance"` to `AdminGroup`; add a Finance place to `ADMIN_PLACES` with the `Wallet` icon and href `/portal/admin/finance`; add three `ADMIN_NAV_LINKS`: Overview `/portal/admin/finance`, Ledger `/portal/admin/finance/ledger`, Reimbursements `/portal/admin/finance/reimbursements`, each `execOnly`, with keywords such as "money funds balance venmo zelle someca expenses reimburse owed paid back"), `src/lib/admin-nav.ts` (`ADMIN_AREA_LABELS["admin-finance"] = "Finance"`), `docs/ui-rulebook.md` section 7 (admin rail now has Finance; written reason: exec asked for a standalone money area that is checked often and has its own views; list its views; note the view switch will exceed four once stages 2 to 4 land and that Planned/Projects/Collections/Reports should then be tabs inside pages or an exception decided at that time), `src/lib/admin-attention.ts` (+ its test): new optional counts `financeNeedsPool: number | null` and `financeOwedOld: number | null` producing items linking to the Ledger filter and Reimbursements; omitted when null
- Test: `src/lib/admin-nav.test.ts`, `src/lib/admin-attention.test.ts` (extend)

**Interfaces:**
- Produces: `getFinanceAttentionCounts(): Promise<{ financeNeedsPool: number; financeOwedOld: number }>` in `src/lib/data/finance.ts` (needs-pool = non-voided club-paid expenses with `pool === null`; owed-old = owed expenses older than 14 days).

- [ ] **Step 1: Read** the relevant `node_modules/next/dist/docs/` page for App Router layouts/pages and `searchParams` (AGENTS.md rule), then extend the two existing tests: `getAdminLocation("/portal/admin/finance/ledger", ...)` returns area "Finance" with 3 siblings; the attention list includes a "needs a pool" item when `financeNeedsPool` is 2 and omits it when null or 0.
- [ ] **Step 2: Run** `npx vitest run src/lib/admin-nav.test.ts src/lib/admin-attention.test.ts`. Expected: FAIL.
- [ ] **Step 3: Implement** the nav entries, label, attention fields and `getFinanceAttentionCounts`; wire it into whichever page builds the attention list (`src/app/portal/(app)/admin/page.tsx`), wrapping the call so a failure yields null counts; update the rulebook.
- [ ] **Step 4: Run** the two tests plus `npm run typecheck`. Expected: PASS.
- [ ] **Step 5: Commit** `git add -A && git commit -m "finance: nav, rulebook and attention items"`

---

### Task 8: Overview page (pools, owed, custody)

**Files:**
- Create: `src/app/portal/(app)/admin/finance/page.tsx`, `src/app/portal/(app)/admin/finance/pool-card.tsx`, `src/app/portal/(app)/admin/finance/handoff-dialog.tsx`

**Interfaces:**
- Consumes: `getFinanceSnapshot`, `computePoolBalance`, `computeUnassignedSpend`, `computeOwed`, `formatMoney`, `recordHandoff`, `PageHeader`.

Behavior: `PageHeader` title "Finance". One pool card per pool: balance (or "Not set up yet" for Official with no config row), the current holder and since-date (or "No holder recorded" with the handoff button), and for Unofficial the line "Owed to members: $X, after paying: $Y" (my call: owed is shown against Unofficial because paybacks default there). A "Needs a pool" callout with the unassigned total links to `ledger?filter=needs-pool`. A custody history list (a side panel opened from the card, not a page). The single main (lime) button on this page is "Add entry" (opens the Task 9 dialog via link to `ledger?new=1`); "Record handoff" is secondary.

- [ ] **Step 1: Implement** the three files to the behavior above using theme tokens only; status words in chips ("Needs a pool").
- [ ] **Step 2: Verify** `npm run typecheck && npm run lint`. Expected: clean.
- [ ] **Step 3: Commit** `git add -A && git commit -m "finance: overview page"`

---

### Task 9: Ledger page, add-entry dialog, side panel, void

**Files:**
- Create: `src/app/portal/(app)/admin/finance/ledger/page.tsx`, `ledger-view.tsx` (client: filter chips, table, row panel), `entry-dialog.tsx`

**Interfaces:**
- Consumes: `getFinanceSnapshot`, `createEntry`, `voidEntry`, `validateEntryInput`, `FINANCE_CATEGORIES`, `useConfirm`, `FilterChip`, `Sheet`/panel pattern used on other admin pages.

Behavior: table of entries (date, description, counterparty, category, amount with sign, pool chip, status chip "Voided"/"Needs a pool"/"Owed"); filter chips for pool (Unofficial, Official, Not sure), type, and Needs a pool in the URL (`?pool=&type=&filter=`); search box. Row click opens a side panel with all fields and a "Void" action (confirm, reason required). `entry-dialog.tsx` has an Expense / Income / Transfer switch; expense asks "Who paid?" (Club funds or a member picker) and, for club funds, the pool (Unofficial default, Official, **Not sure**); fronted expenses show "Priya will be owed $X" before saving. `?new=1` opens the dialog. Main lime button: "Add entry". Dialog and panel cap height and scroll.

- [ ] **Step 1: Implement** the three files to the behavior above.
- [ ] **Step 2: Verify** `npm run typecheck && npm run lint`. Expected: clean.
- [ ] **Step 3: Commit** `git add -A && git commit -m "finance: ledger page and entry dialog"`

---

### Task 10: Reimbursements page and Pay back dialog

**Files:**
- Create: `src/app/portal/(app)/admin/finance/reimbursements/page.tsx`, `reimbursements-view.tsx`, `payback-dialog.tsx`

**Interfaces:**
- Consumes: `getFinanceSnapshot`, `computeOwed`, `allocatePayback`, `recordPayback`, `PersonAvatar`.

Behavior: one row per person (avatar, name, "N expenses", total owed in dollars, an "Oldest: N days" chip that turns to the warn status over 14 days); empty state "Nobody is owed anything." Row click opens a side panel listing that person's owed expenses and past paybacks. "Pay back" opens `payback-dialog.tsx`: amount (defaults to the full owed total), pool (Unofficial default, Official, Not sure), date (today), method (Venmo/Zelle/Other), note; shows "$X still owed after this" for partial payments and refuses more than owed with plain-language text. The page's only main button is none; "Pay back" per row is secondary (rulebook: at most one loud button).

- [ ] **Step 1: Implement** the three files to the behavior above.
- [ ] **Step 2: Verify** `npm run typecheck && npm run lint`. Expected: clean.
- [ ] **Step 3: Commit** `git add -A && git commit -m "finance: reimbursements page"`

---

### Task 11: Sheet import dialog

**Files:**
- Create: `src/app/portal/(app)/admin/finance/ledger/import-dialog.tsx`
- Modify: `ledger-view.tsx` (secondary "Import from sheet" button)

**Interfaces:**
- Consumes: `parseSheet`, `inferYears`, `toDrafts`, `importEntries`.

Behavior: choose a CSV file, ask "What year is the last row in?" (default current year), show a preview table (date as an editable `YYYY-MM-DD` per row, description, amount) plus a "Skipped" list with reasons (including the transfer text) and a note that imported rows are history and do not change the $1,981.00 opening balance. Confirm calls `importEntries`. Warn if any date is on or after 2026-12-03 (it would change the balance).

- [ ] **Step 1: Implement** the dialog and the button.
- [ ] **Step 2: Verify** `npm run typecheck && npm run lint`. Expected: clean.
- [ ] **Step 3: Commit** `git add -A && git commit -m "finance: sheet import dialog"`

---

### Task 12: Final checks and docs

**Files:**
- Modify: `docs/architecture.md` (one line: `lib/finance/` money logic)

- [ ] **Step 1: Run** `npm run test && npm run typecheck && npm run lint`. Expected: all pass.
- [ ] **Step 2: Run** the section 10 checks of `docs/ui-rulebook.md` against the new folder. Expected: no output from checks 1, 2, 3, 6; check 4 prints nothing for the three new pages; check 5 prints nothing new.
- [ ] **Step 3: After the user applies the migration**, run `npm run dev` and, with Playwright, view each of the three pages at desktop width: confirm one lime button, chips for status, panel on row click, the Unofficial card reads $1,981.00; import the real CSV with last-row year 2026 and confirm the balance stays $1,981.00; add a fronted expense, pay it back partially, then void the payback and confirm it is owed again. Report what was and wasn't checked.
- [ ] **Step 4: Commit** `git add -A && git commit -m "finance: docs"`; push to main only when the user says it works (they test the live site).

---

## Self-review notes

- Spec coverage for stage 1: pools and computed balances (T2), custody and handoffs (T5, T8), entry types and transfers (T2, T9), expenses with two independent questions (T6, T9), reimbursements (T3, T10), import (T4, T11), attention items (T7), nav and rulebook (T7), audit and no hard delete (T5, T6). Deferred and intentionally absent: receipts, AI, planned, projects, collections, reconciliation, reports, budgets.
- Calls made here that the spec left open: void flag instead of a mirror reversal entry (still visible and excluded from sums); expense pool is null until payback; owed shown against Unofficial; categories are a code constant; handoff first holder is recorded in the UI, not seeded.
- Known tension: the rulebook caps a view switch at four; stage 1 has three views, stages 2 to 4 add more (flagged in T7 for a decision then).

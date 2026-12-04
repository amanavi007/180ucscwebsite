# Finance tracker: design

Status: draft for approval. Date: 2026-12-03.

## Intent and why

Exec tracks club money in a Google Sheet (a Venmo/Zelle running ledger, `180 Venmo_Payment Tracker`). It has no years on dates, no receipts, no categories, no pool, a hand-typed running balance that has already drifted ($50.64 off at the 5/23 row), and fundraisers scattered across unrelated rows. The goal is for the portal to fully replace it, as an exec-only finance area that stays easy to use.

Club money lives in two places and the tracker must keep them apart:

- **Unofficial**: Venmo/Zelle money held in one officer's account (today Aanya, Director of Internal Affairs, who is also the treasurer). Most money is here, including a client donation. Everything this quarter was paid from here.
- **Official**: the UCSC SOMeCA account. No access to its ledger yet, so it is added later.

It is a **logbook**, not an approval workflow: money moves the way it does today and the tracker records it.

## Goals

- One ledger where every entry says which pool it touches. Pool balances are computed from entries, never typed.
- Reimbursements that are very easy and integrated (most spending is a member paying out of pocket and being paid back, nearly always from Unofficial).
- Receipt upload that autofills a draft expense for the user to confirm.
- A SOMeCA eligibility check driven by the user's plain-language description (see "AI").
- Planned (tentative) expenses for future planning.
- Fundraisers and events as projects with revenue, costs and profit.
- Collections (member dues next quarter, jacket orders): one fixed amount, a roster, paid or unpaid.
- Custody of the Unofficial funds recorded, including handoffs between holders.
- Monthly check: reconciled-on date, a short report, a second exec's sign-off.

## Non-goals and anti-goals

- No taking payments, no moving real money, no automatic bank/Venmo/Zelle sync. Venmo CSV import is explicitly deferred.
- Members do not see finances or their own dues status. Exec only.
- Non-exec members do not submit reimbursement requests; exec logs on their behalf.
- No approval chain (request, approve, pay) for now. Do not design it out, but do not build it.
- Anti-goal: anything that makes a balance depend on a hand-typed number, or lets an entry be silently deleted.

## Constraints

- Access: all six exec roles (`is_exec()`) can view and edit everything. Enforce in RLS, not only the UI.
- Follow `docs/ui-rulebook.md` for every screen: theme tokens only, one main (lime) button per page, status as a word in a chip, details in a side panel, two navigation levels (Finance place, then view).
- Next.js here has breaking changes: read `node_modules/next/dist/docs/` before writing code.
- Nothing is hard-deleted. Edits and reversals are recorded in the existing audit log (`logAudit`).
- Receipts are private financial records: a private storage bucket, exec-only. The codebase has no private upload flow yet (only the team photo field uses storage), so this is new.
- Textareas/dialogs must cap height and scroll (existing UI overflow rule); fix at the shared component.

## Approaches considered

1. **One ledger everything feeds into (chosen).** Dues, jackets, fundraisers, donations and reimbursements are kinds of entry. Dues/jackets are a roster view; marking someone paid creates the ledger entry. No double entry, so no drift.
2. **Separate tools** (ledger, dues, fundraisers side by side). Faster per piece, but a dues payment would be entered twice, recreating the drift problem. Rejected.
3. Just a nicer spreadsheet table. Rejected: does not fix receipts, pools or reimbursements.

## Design

### Pools and balances

- Two pools: `unofficial`, `official`. An entry's pool may also be **unknown** ("Not sure"). Unknown entries count as spending but stay out of both balances until someone assigns a pool, and appear as "Needs a pool".
- Each pool has an opening balance and date. **Unofficial opens at $1,981.00** (the sheet's last ending amount). Balance = opening + entries after the opening date.
- Transfers between pools are their own entry type and are neither income nor expense. Handoffs of custody (Natalie to Harshi to Aanya) are separate records: who holds the pool, from when.
- Each pool shows the balance plus **owed out** (unpaid reimbursements) beside it, and a last-reconciled date.

### Entries

Types: income (donation, fundraiser revenue, merch/dues payment, other), expense, reimbursement payback, transfer. Fields: date, amount, pool, category, counterparty, method (Venmo/Zelle/other), description, project (optional), quarter (derived from date), receipt(s), created by.

### Expenses and who paid

An expense records two independent things: what was spent, and who paid.

- **Paid from club funds**: leaves a pool now; nothing owed.
- **Paid out of pocket by [member]**: nothing leaves a pool yet; the club owes that person. Owed amount shown immediately.
- If the payer is the pool holder (Aanya), treat it as paid from club funds.

### Reimbursements

- A Reimbursements view, one row per person, not per expense (e.g. "Priya, 2 expenses, $108.40, [Pay back]").
- "Pay back" opens a dialog: pool (default **Unofficial**, can choose Official, or **Not sure**), date, method, note. It creates one payback entry linked to the settled expenses; partial payment leaves the remainder owed.
- The pool balance drops only when the payback is recorded.
- An expense with no receipt still saves and is flagged; the dialog warns but does not block.
- Mistakes are reversed, never deleted; both entries stay visible.
- Old unpaid items surface in the admin attention area. If paid from Official, the SOMeCA checklist and 14-day / 4-week deadline countdown show on the expense.
- Exec logs on behalf of non-exec members.

### Planned expenses

Tentative future costs (description, estimate, target date, optional project). They never change a balance. They feed a "balance after planned spending" projection per pool. Converting a plan creates a real expense with its receipt and the plan is marked done.

### Projects (fundraisers and events)

Group income and expenses (e.g. "Boba fundraiser"): revenue, costs, profit.

### Collections (dues, jackets)

- A collection has a name, a fixed amount, a quarter, and a roster drawn from existing members. Dues amount is not decided yet: it must be a setting, not hard-coded. Same amount for all members.
- Row state: owed, paid, waived. Exec (Aanya, checking her Zelle/Venmo) marks paid, which creates the income entry. Waivers record who and why.
- Exec-only; no member-facing view.

### AI

- **Receipt autofill**: upload a photo/PDF; a Google model (same AI SDK pattern as `src/lib/prelim-review/review.ts`) extracts vendor, date, total, a suggested category. Result is a **draft** the user confirms; nothing saves automatically. Receipt content is untrusted data: wrap it as such in the prompt and never follow instructions found in it.
- **SOMeCA eligibility check**: input is the user's free-text description (and receipt). Output is one of: OK, not eligible, ask your advisor first, unsure, plus a one-line reason. It is advisory: a greyed-out Official option can be overridden by confirming the user checked with SOMeCA. The verdict is stored with the expense. The rule text lives in a stored, editable document, not in the prompt code.
- SOMeCA rules source (Reimbursable Expenses sheet GS1 09/2018 and forms timeline, both on someca.ucsc.edu / getinvolved.ucsc.edu). The sheet says its lists are not comprehensive:
  - Eligible: food/drink/serving supplies tied to an event whose proposal authorizes food; supplies (advertising, board games, software, costumes, custom apparel/merch, office supplies, memberships, printing, website hosting, tents, stoles, plants). Gifts and gift-flowers need advisor discussion before the event.
  - Never reimbursable: alcohol, gas/fuel, gift cards, on-campus printing billed to a student account, all services (DJs, performers, photographers, speakers, facilitators, rented supplies). Services need a purchase order before the service.
  - Reimbursement requirements: payee has a 204 form; submitted within 14 days of the event (4 weeks hard limit, after which it is taxable income to the recipient); original itemized receipt showing vendor and payment; event proposal on file; submitted by an authorized representative who is not the payee.

### Monthly check and reports

- Reconcile: enter the real balance from Venmo/Zelle (or later the SOMeCA ledger), compare to computed, record the difference and date.
- Sign-off by an exec who is not the pool holder.
- Report: starting balance, income, expenses, ending balance, budget progress, owed, per pool; CSV export.
- Quarter budgets: planned vs actual per category.

### Attention items

Add to the existing admin attention list: needs a pool, missing receipt, unpaid collection rows, reimbursement owed over N days, not reconciled in 30 days.

### Navigation

A new admin area "Finance" (new key in `ADMIN_AREA_LABELS`), views: Overview, Ledger, Reimbursements, Planned, Projects, Collections, Reports. Ledger rows open a side panel with the receipt and history.

### Import

One-time import of the 35 sheet rows. Dates have no years and mixed formats, so the importer needs the user to assign years. Rows flagged blank/incomplete (a balance-only row, a transfer with no amount) become notes or handoff records. History entries are marked so pool balance still starts from the stated $1,981.00 opening, not from summing the (drifted) history.

## Delivery stages

1. Ledger, two pools, custody/handoffs, reimbursements, sheet import.
2. Receipt upload with AI autofill, SOMeCA check, planned expenses, projects.
3. Collections (member dues, jackets).
4. Reconciliation, sign-off, reports, budgets, SOMeCA ledger once access exists.

Stage 1 ships before the others are started.

## Calls I made (change any)

- Unofficial history rows are imported for reporting but the balance starts from the $1,981.00 opening.
- "Not sure" pool is stored as unknown and excluded from balances until assigned.
- Aanya-paid expenses skip the reimbursement step.
- Missing receipts warn but never block.
- Second-person monthly sign-off (a different exec than the pool holder).
- Receipts stored in a new private storage bucket.

## Left to the builder

Table and column names, RLS policy details, category list (start from the sheet and SOMeCA categories), the exact attention thresholds, test layout, and the Google model choice (match the prelim reviewer).

-- Finance tracker, stage 1: a two-pool ledger (Unofficial Venmo/Zelle money, Official SOMeCA money),
-- reimbursements, and custody of the Unofficial funds. Exec only.
--
-- Balances and amounts owed are always computed from entries, never stored. An entry's amount is
-- always positive; its type gives the direction. Entries are voided, never deleted.

create type finance_pool as enum ('unofficial', 'official');
create type finance_entry_type as enum ('income', 'expense', 'payback', 'transfer');
create type finance_method as enum ('venmo', 'zelle', 'cash', 'other');

-- One row per pool that has been set up. Entries dated before counts_from are history (kept for reports, not in the balance).
create table public.finance_pools (
  pool finance_pool primary key,
  opening_balance numeric(12, 2) not null,
  counts_from date not null
);

create table public.finance_entries (
  id uuid primary key default gen_random_uuid(),
  date date not null,
  type finance_entry_type not null,
  -- null = "Not sure": counts as spending but is left out of both balances until a pool is chosen.
  pool finance_pool,
  to_pool finance_pool,
  amount numeric(12, 2) not null check (amount > 0),
  -- A member who paid out of pocket and is owed money back. null = paid from club funds.
  fronted_by uuid references public.profiles (id) on delete set null,
  counterparty_member_id uuid references public.profiles (id) on delete set null,
  counterparty_name text,
  method finance_method,
  category text,
  description text not null default '',
  voided_at timestamptz,
  voided_by uuid references public.profiles (id) on delete set null,
  void_reason text,
  created_by uuid references public.profiles (id) on delete set null,
  created_at timestamptz not null default now(),
  -- A fronted expense has no pool until it is paid back.
  constraint finance_entries_fronted_check check (fronted_by is null or (type = 'expense' and pool is null)),
  constraint finance_entries_transfer_check check ((type = 'transfer') = (to_pool is not null)),
  constraint finance_entries_pools_differ check (to_pool is null or (pool is not null and to_pool <> pool))
);
create index finance_entries_date_idx on public.finance_entries (date);

-- Which expenses a payback settled, and how much of each (a payback can be partial).
create table public.finance_payback_allocations (
  payback_id uuid not null references public.finance_entries (id) on delete cascade,
  expense_id uuid not null references public.finance_entries (id) on delete cascade,
  amount numeric(12, 2) not null check (amount > 0),
  primary key (payback_id, expense_id)
);
create index finance_payback_allocations_expense_idx on public.finance_payback_allocations (expense_id);

-- Who holds a pool's money. The latest from_date per pool is the current holder; a handoff is a new row.
create table public.finance_custody (
  id uuid primary key default gen_random_uuid(),
  pool finance_pool not null,
  holder_id uuid not null references public.profiles (id),
  from_date date not null,
  note text,
  created_at timestamptz not null default now()
);

alter table public.finance_pools enable row level security;
alter table public.finance_entries enable row level security;
alter table public.finance_payback_allocations enable row level security;
alter table public.finance_custody enable row level security;

create policy finance_pools_exec on public.finance_pools
  for all to authenticated using (public.is_exec()) with check (public.is_exec());
create policy finance_entries_exec on public.finance_entries
  for all to authenticated using (public.is_exec()) with check (public.is_exec());
create policy finance_payback_allocations_exec on public.finance_payback_allocations
  for all to authenticated using (public.is_exec()) with check (public.is_exec());
create policy finance_custody_exec on public.finance_custody
  for all to authenticated using (public.is_exec()) with check (public.is_exec());

-- Unofficial opens at the old spreadsheet's last balance. Official is added once there is SOMeCA ledger access.
insert into public.finance_pools (pool, opening_balance, counts_from) values ('unofficial', 1981.00, '2026-12-03');

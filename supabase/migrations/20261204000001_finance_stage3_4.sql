-- Finance tracker, stages 3 and 4: collections (member dues, jacket orders), reconciliations with a second
-- exec's sign-off, and quarter budgets. Exec only.

create table public.finance_collections (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  kind text not null default 'dues' check (kind in ('dues', 'merch', 'other')),
  -- Everyone in a collection owes the same amount.
  amount numeric(12, 2) not null check (amount > 0),
  quarter_id uuid references public.quarters (id) on delete set null,
  pool finance_pool default 'unofficial',
  closed boolean not null default false,
  created_by uuid references public.profiles (id) on delete set null,
  created_at timestamptz not null default now()
);
create index finance_collections_quarter_idx on public.finance_collections (quarter_id);

-- One row per person. member_id is null for someone with no portal account (a new JC, say).
create table public.finance_collection_items (
  id uuid primary key default gen_random_uuid(),
  collection_id uuid not null references public.finance_collections (id) on delete cascade,
  member_id uuid references public.profiles (id) on delete set null,
  name text not null,
  amount numeric(12, 2) not null check (amount > 0),
  status text not null default 'owed' check (status in ('owed', 'paid', 'waived')),
  -- The income entry created when the row was marked paid.
  entry_id uuid references public.finance_entries (id) on delete set null,
  paid_date date,
  waived_reason text,
  waived_by uuid references public.profiles (id) on delete set null,
  created_at timestamptz not null default now()
);
create index finance_collection_items_collection_idx on public.finance_collection_items (collection_id);

-- A check of the tracker against the real balance. Rows are never edited, except to add the sign-off.
create table public.finance_reconciliations (
  id uuid primary key default gen_random_uuid(),
  pool finance_pool not null,
  as_of date not null,
  actual_balance numeric(12, 2) not null,
  computed_balance numeric(12, 2) not null,
  difference numeric(12, 2) not null,
  note text,
  reconciled_by uuid references public.profiles (id) on delete set null,
  signed_off_by uuid references public.profiles (id) on delete set null,
  signed_off_at timestamptz,
  created_at timestamptz not null default now()
);
create index finance_reconciliations_pool_idx on public.finance_reconciliations (pool, as_of);

create table public.finance_budgets (
  id uuid primary key default gen_random_uuid(),
  quarter_id uuid not null references public.quarters (id) on delete cascade,
  category text not null,
  amount numeric(12, 2) not null check (amount >= 0),
  unique (quarter_id, category)
);

alter table public.finance_collections enable row level security;
alter table public.finance_collection_items enable row level security;
alter table public.finance_reconciliations enable row level security;
alter table public.finance_budgets enable row level security;

create policy finance_collections_exec on public.finance_collections
  for all to authenticated using (public.is_exec()) with check (public.is_exec());
create policy finance_collection_items_exec on public.finance_collection_items
  for all to authenticated using (public.is_exec()) with check (public.is_exec());
create policy finance_reconciliations_exec on public.finance_reconciliations
  for all to authenticated using (public.is_exec()) with check (public.is_exec());
create policy finance_budgets_exec on public.finance_budgets
  for all to authenticated using (public.is_exec()) with check (public.is_exec());

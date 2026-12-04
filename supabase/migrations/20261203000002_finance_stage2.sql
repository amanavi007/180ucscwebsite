-- Finance tracker, stage 2: receipts (private storage), projects (fundraisers/events), planned expenses,
-- and the SOMeCA eligibility verdict stored with an expense. Exec only.

create table public.finance_projects (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  kind text not null default 'fundraiser' check (kind in ('fundraiser', 'event', 'other')),
  event_date date,
  closed boolean not null default false,
  created_by uuid references public.profiles (id) on delete set null,
  created_at timestamptz not null default now()
);

alter table public.finance_entries
  add column project_id uuid references public.finance_projects (id) on delete set null,
  add column someca_verdict text check (someca_verdict in ('ok', 'not_eligible', 'ask_advisor', 'unsure')),
  add column someca_reason text,
  add column someca_override boolean not null default false;
create index finance_entries_project_idx on public.finance_entries (project_id);

create table public.finance_receipts (
  id uuid primary key default gen_random_uuid(),
  entry_id uuid not null references public.finance_entries (id) on delete cascade,
  path text not null unique,
  file_name text not null,
  mime text not null,
  size_bytes integer not null,
  uploaded_by uuid references public.profiles (id) on delete set null,
  created_at timestamptz not null default now()
);
create index finance_receipts_entry_idx on public.finance_receipts (entry_id);

-- A tentative future cost. It never changes a balance; converting it creates a real expense.
create table public.finance_planned (
  id uuid primary key default gen_random_uuid(),
  description text not null,
  amount numeric(12, 2) not null check (amount > 0),
  target_date date,
  pool finance_pool default 'unofficial',
  project_id uuid references public.finance_projects (id) on delete set null,
  category text,
  status text not null default 'planned' check (status in ('planned', 'done', 'dropped')),
  converted_entry_id uuid references public.finance_entries (id) on delete set null,
  created_by uuid references public.profiles (id) on delete set null,
  created_at timestamptz not null default now()
);

alter table public.finance_projects enable row level security;
alter table public.finance_receipts enable row level security;
alter table public.finance_planned enable row level security;

create policy finance_projects_exec on public.finance_projects
  for all to authenticated using (public.is_exec()) with check (public.is_exec());
create policy finance_receipts_exec on public.finance_receipts
  for all to authenticated using (public.is_exec()) with check (public.is_exec());
create policy finance_planned_exec on public.finance_planned
  for all to authenticated using (public.is_exec()) with check (public.is_exec());

-- Private bucket for receipt photos and PDFs: 4 MB, exec only.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('finance-receipts', 'finance-receipts', false, 4194304, array['image/jpeg', 'image/png', 'image/webp', 'application/pdf'])
on conflict (id) do update
  set public = excluded.public,
      file_size_limit = excluded.file_size_limit,
      allowed_mime_types = excluded.allowed_mime_types;

create policy finance_receipts_storage_select on storage.objects
  for select to authenticated using (bucket_id = 'finance-receipts' and public.is_exec());
create policy finance_receipts_storage_insert on storage.objects
  for insert to authenticated with check (bucket_id = 'finance-receipts' and public.is_exec());
create policy finance_receipts_storage_delete on storage.objects
  for delete to authenticated using (bucket_id = 'finance-receipts' and public.is_exec());

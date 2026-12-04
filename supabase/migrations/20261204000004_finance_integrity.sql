-- Finance integrity: every multi-step write is one database function (so it commits whole or not at all), the ledger
-- can no longer drift from the balance, audit rows point at the thing they describe, and a quarter can be closed.
--
--   1. audit_log gets entity_type / entity_id / changes, so "show me everything that happened to this entry" is one indexed query.
--   2. Guards: ledger entries are never deleted, amount/type/who-paid never change, past checks never change, and paybacks
--      always add up to the expenses they settle.
--   3. finance_pool_balance() is the single definition of a balance. Checks store what it returns.
--   4. Quarter close: a checklist, a close row with a snapshot, and a lock on entries dated inside a closed quarter.
--   5. Functions for each multi-step write (create entry, payback, collections, imports, void, edit, check, close).

-- ---------------------------------------------------------------------------------------------------------------------
-- 1. Audit trail that can be queried
-- ---------------------------------------------------------------------------------------------------------------------
alter table public.audit_log
  add column entity_type text,
  add column entity_id uuid,
  add column changes jsonb;

create index audit_log_entity_idx on public.audit_log (entity_type, entity_id, created_at desc) where entity_id is not null;

create or replace function public.finance_require_exec() returns void
language plpgsql stable security invoker set search_path = public as $$
begin
  if not public.is_exec() then
    raise exception 'Only exec can do that.';
  end if;
end $$;

-- Written inside the same transaction as the change it describes, so a change can never exist without its audit row.
create or replace function public.finance_audit(
  p_action text, p_label text, p_detail text,
  p_entity_type text default null, p_entity_id uuid default null, p_changes jsonb default null
) returns void
language sql security invoker set search_path = public as $$
  insert into public.audit_log (actor_id, action, target_label, detail, entity_type, entity_id, changes)
  values (auth.uid(), p_action, p_label, p_detail, p_entity_type, p_entity_id, p_changes);
$$;

-- ---------------------------------------------------------------------------------------------------------------------
-- 2. Guards
-- ---------------------------------------------------------------------------------------------------------------------
alter table public.finance_entries
  add column updated_at timestamptz,
  add column updated_by uuid references public.profiles (id) on delete set null;

create or replace function public.finance_entries_guard() returns trigger
language plpgsql set search_path = public as $$
begin
  if tg_op = 'DELETE' then
    raise exception 'Ledger entries are never deleted. Void the entry instead.';
  end if;
  -- Nulling a person (their account was removed) is allowed; changing the money is not.
  if new.amount is distinct from old.amount
     or new.type is distinct from old.type
     or new.to_pool is distinct from old.to_pool
     or new.external_id is distinct from old.external_id
     or new.is_history is distinct from old.is_history
     or new.created_at is distinct from old.created_at
     or (new.fronted_by is distinct from old.fronted_by and new.fronted_by is not null) then
    raise exception 'Amount, type and who paid can''t be changed. Void the entry and enter it again.';
  end if;
  if old.voided_at is not null
     and (new.voided_at is distinct from old.voided_at or new.date is distinct from old.date or new.pool is distinct from old.pool) then
    raise exception 'A voided entry can''t be changed.';
  end if;
  new.updated_at := now();
  new.updated_by := auth.uid();
  return new;
end $$;

create trigger finance_entries_guard before update or delete on public.finance_entries
  for each row execute function public.finance_entries_guard();

create or replace function public.finance_frozen() returns trigger
language plpgsql as $$
begin
  raise exception 'This record can''t be changed or deleted.';
end $$;

create trigger finance_allocations_frozen before update or delete on public.finance_payback_allocations
  for each row execute function public.finance_frozen();

create or replace function public.finance_reconciliations_guard() returns trigger
language plpgsql as $$
begin
  if tg_op = 'DELETE' then
    raise exception 'A check is never deleted.';
  end if;
  if (new.pool, new.as_of, new.actual_balance, new.computed_balance, new.difference, new.note, new.created_at)
     is distinct from (old.pool, old.as_of, old.actual_balance, old.computed_balance, old.difference, old.note, old.created_at) then
    raise exception 'A past check can''t be edited. Record a new one.';
  end if;
  if old.signed_off_at is not null and new.signed_off_at is distinct from old.signed_off_at then
    raise exception 'That check was already signed off.';
  end if;
  return new;
end $$;

create trigger finance_reconciliations_guard before update or delete on public.finance_reconciliations
  for each row execute function public.finance_reconciliations_guard();

-- A payback must add up to the expenses it settles, only settle that member's out-of-pocket expenses, and never pay
-- back more than an expense cost. Checked at the end of the transaction, after the payback and its rows both exist.
create or replace function public.finance_check_payback() returns trigger
language plpgsql set search_path = public as $$
declare
  v_payback uuid;
  v_amount numeric;
  v_alloc numeric;
  r record;
begin
  -- (An if, not a case: plpgsql resolves every field named in an expression, and each table lacks the other's column.)
  if tg_table_name = 'finance_entries' then
    v_payback := new.id;
  else
    v_payback := new.payback_id;
  end if;
  select amount into v_amount from finance_entries where id = v_payback and type = 'payback';
  if v_amount is null then return null; end if;

  select coalesce(sum(amount), 0) into v_alloc from finance_payback_allocations where payback_id = v_payback;
  if v_alloc <> v_amount then
    raise exception 'A payback has to be fully assigned to the expenses it pays for (assigned %, paid %).', v_alloc, v_amount;
  end if;

  for r in
    select a.expense_id, e.amount, e.type, e.fronted_by, e.voided_at, p.counterparty_member_id
    from finance_payback_allocations a
    join finance_entries e on e.id = a.expense_id
    join finance_entries p on p.id = a.payback_id
    where a.payback_id = v_payback
  loop
    if r.type <> 'expense' or r.fronted_by is null or r.voided_at is not null or r.fronted_by is distinct from r.counterparty_member_id then
      raise exception 'A payback can only settle that member''s own out-of-pocket expenses.';
    end if;
    -- Two paybacks for the same expense queue here, so the second sees the first.
    perform 1 from finance_entries where id = r.expense_id for update;
    if (select coalesce(sum(a2.amount), 0)
        from finance_payback_allocations a2
        join finance_entries pb on pb.id = a2.payback_id and pb.voided_at is null
        where a2.expense_id = r.expense_id) > r.amount then
      raise exception 'That would pay back more than the expense cost.';
    end if;
  end loop;
  return null;
end $$;

create constraint trigger finance_entries_payback_check after insert on public.finance_entries
  deferrable initially deferred for each row when (new.type = 'payback')
  execute function public.finance_check_payback();
create constraint trigger finance_allocations_check after insert on public.finance_payback_allocations
  deferrable initially deferred for each row
  execute function public.finance_check_payback();

-- ---------------------------------------------------------------------------------------------------------------------
-- 3. One definition of a balance
-- ---------------------------------------------------------------------------------------------------------------------
-- Opening balance plus every live, non-history entry (dated on or before p_as_of when given). null if the pool isn't set up.
-- src/lib/finance/balances.ts says the same thing in TypeScript; a test runs both on the same ledger and compares.
create or replace function public.finance_pool_balance(p_pool finance_pool, p_as_of date default null) returns numeric
language sql stable security invoker set search_path = public as $$
  select p.opening_balance + coalesce(sum(
    case e.type
      when 'income' then case when e.pool = p_pool then e.amount else 0 end
      when 'expense' then case when e.fronted_by is null and e.pool = p_pool then -e.amount else 0 end
      when 'payback' then case when e.pool = p_pool then -e.amount else 0 end
      when 'transfer' then (case when e.pool = p_pool then -e.amount else 0 end) + (case when e.to_pool = p_pool then e.amount else 0 end)
    end), 0)
  from finance_pools p
  left join finance_entries e
    on e.voided_at is null and not e.is_history and (p_as_of is null or e.date <= p_as_of)
  where p.pool = p_pool
  group by p.opening_balance;
$$;

-- The newest check per pool, when the ledger no longer adds up to what that check recorded (something dated before it changed).
create or replace function public.finance_ledger_drift()
returns table (reconciliation_id uuid, pool finance_pool, as_of date, recorded numeric, now_computed numeric)
language sql stable security invoker set search_path = public as $$
  select r.id, r.pool, r.as_of, r.computed_balance, public.finance_pool_balance(r.pool, r.as_of)
  from finance_reconciliations r
  where r.id = (select r2.id from finance_reconciliations r2 where r2.pool = r.pool order by r2.as_of desc, r2.created_at desc limit 1)
    and public.finance_pool_balance(r.pool, r.as_of) is distinct from r.computed_balance;
$$;

-- ---------------------------------------------------------------------------------------------------------------------
-- 4. Quarter close
-- ---------------------------------------------------------------------------------------------------------------------
create table public.finance_quarter_closes (
  id uuid primary key default gen_random_uuid(),
  quarter_id uuid not null references public.quarters (id) on delete restrict,
  closed_at timestamptz not null default now(),
  closed_by uuid references public.profiles (id) on delete set null,
  note text,
  -- Balances at quarter end, income and spending, and the warnings that were open when it was closed.
  snapshot jsonb not null,
  reopened_at timestamptz,
  reopened_by uuid references public.profiles (id) on delete set null,
  reopen_reason text
);
-- A quarter can be closed once at a time; reopening frees it, and closing again adds a new row (the old one stays as history).
create unique index finance_quarter_closes_one_open on public.finance_quarter_closes (quarter_id) where reopened_at is null;

alter table public.finance_quarter_closes enable row level security;
create policy finance_quarter_closes_exec on public.finance_quarter_closes
  for all to authenticated using (public.is_exec()) with check (public.is_exec());

create or replace function public.finance_quarter_closes_guard() returns trigger
language plpgsql as $$
begin
  if tg_op = 'DELETE' then
    raise exception 'A quarter close is never deleted. Reopen it instead.';
  end if;
  if (new.quarter_id, new.closed_at, new.note, new.snapshot) is distinct from (old.quarter_id, old.closed_at, old.note, old.snapshot)
     or (old.reopened_at is not null and new.reopened_at is distinct from old.reopened_at) then
    raise exception 'A quarter close can only be reopened, not edited.';
  end if;
  return new;
end $$;

create trigger finance_quarter_closes_guard before update or delete on public.finance_quarter_closes
  for each row execute function public.finance_quarter_closes_guard();

-- The name of the closed quarter a date falls in, or null.
create or replace function public.finance_locked_quarter(p_date date) returns text
language sql stable security invoker set search_path = public as $$
  select q.name
  from finance_quarter_closes c
  join quarters q on q.id = c.quarter_id
  where c.reopened_at is null and p_date between q.start_date and q.end_date
  limit 1;
$$;

-- Inside a closed quarter nothing that changes a balance or a total can be added, moved, categorized or voided.
-- Imported history never counts, so it is exempt.
create or replace function public.finance_entries_period_lock() returns trigger
language plpgsql set search_path = public as $$
declare
  v_name text;
begin
  if tg_op = 'INSERT' then
    if new.is_history then return new; end if;
    v_name := public.finance_locked_quarter(new.date);
  else
    if old.is_history
       or not (new.date is distinct from old.date or new.pool is distinct from old.pool
               or new.voided_at is distinct from old.voided_at or new.category is distinct from old.category) then
      return new;
    end if;
    v_name := coalesce(public.finance_locked_quarter(old.date), public.finance_locked_quarter(new.date));
  end if;
  if v_name is not null then
    raise exception '% is closed. Reopen it on Reports > Close quarter first.', v_name;
  end if;
  return new;
end $$;

create trigger finance_entries_period_lock before insert or update on public.finance_entries
  for each row execute function public.finance_entries_period_lock();

-- Each item: key, label, blocking (must be fixed to close), ok, count (how many things are wrong), detail.
create or replace function public.finance_close_checklist(p_quarter uuid, p_today date) returns jsonb
language plpgsql stable security invoker set search_path = public as $$
declare
  q quarters%rowtype;
  v jsonb := '[]'::jsonb;
  n int;
  n_missing int;
  n_unexplained int;
  n_drift int;
  v_names text;
begin
  select * into q from quarters where id = p_quarter;
  if not found then raise exception 'That quarter doesn''t exist.'; end if;

  v := v || jsonb_build_array(jsonb_build_object(
    'key', 'ended', 'label', 'The quarter is over', 'blocking', true, 'ok', p_today > q.end_date,
    'count', case when p_today > q.end_date then 0 else 1 end,
    'detail', case when p_today > q.end_date then 'It ended ' || q.end_date else 'It ends ' || q.end_date || '. Close it after that.' end));

  select count(*) into n from finance_entries e
  where e.date between q.start_date and q.end_date and e.voided_at is null and not e.is_history
    and e.pool is null and e.fronted_by is null and e.type <> 'transfer';
  v := v || jsonb_build_array(jsonb_build_object(
    'key', 'needs_pool', 'label', 'Every entry says which pool it belongs to', 'blocking', true, 'ok', n = 0, 'count', n,
    'detail', case when n = 0 then 'All entries have a pool.' else n || ' still marked "Not sure".' end));

  select count(*) into n
  from finance_collection_items i
  join finance_collections c on c.id = i.collection_id and not c.closed and c.quarter_id = p_quarter
  left join finance_entries en on en.id = i.entry_id
  where i.status = 'owed' or (i.status = 'paid' and (en.id is null or en.voided_at is not null));
  v := v || jsonb_build_array(jsonb_build_object(
    'key', 'collections', 'label', 'Dues and orders are paid or waived', 'blocking', true, 'ok', n = 0, 'count', n,
    'detail', case when n = 0 then 'Nothing is still owed.' else n || ' still owed. Mark them paid, waive them, or close the collection.' end));

  -- The newest signed check taken on or after the last day of the quarter, per pool that was open by then.
  with chosen as (
    select distinct on (p.pool) p.pool, r.id, r.as_of, r.computed_balance, r.difference, r.note
    from finance_pools p
    left join finance_reconciliations r on r.pool = p.pool and r.signed_off_by is not null and r.as_of >= q.end_date
    where p.counts_from <= q.end_date
    order by p.pool, r.as_of desc nulls last, r.created_at desc
  )
  select count(*) filter (where id is null),
         string_agg(pool::text, ', ') filter (where id is null),
         count(*) filter (where id is not null and difference <> 0 and coalesce(btrim(note), '') = ''),
         count(*) filter (where id is not null and public.finance_pool_balance(pool, as_of) is distinct from computed_balance)
  into n_missing, v_names, n_unexplained, n_drift
  from chosen;

  v := v || jsonb_build_array(jsonb_build_object(
    'key', 'checked', 'label', 'Each pool was checked against the real balance and signed off', 'blocking', true,
    'ok', n_missing = 0, 'count', n_missing,
    'detail', case when n_missing = 0 then 'Checked and signed off.' else 'No signed check on or after ' || q.end_date || ' for: ' || v_names || '.' end));
  v := v || jsonb_build_array(jsonb_build_object(
    'key', 'explained', 'label', 'Any difference in a check has a note', 'blocking', true,
    'ok', n_unexplained = 0, 'count', n_unexplained,
    'detail', case when n_unexplained = 0 then 'Nothing unexplained.' else n_unexplained || ' check(s) were off with no note.' end));
  v := v || jsonb_build_array(jsonb_build_object(
    'key', 'drift', 'label', 'The ledger still adds up to what each check recorded', 'blocking', true,
    'ok', n_drift = 0, 'count', n_drift,
    'detail', case when n_drift = 0 then 'Nothing changed since the checks.' else 'Something dated before a check was changed. Record a new check.' end));

  select count(*) into n from finance_entries e
  where e.type = 'expense' and e.fronted_by is not null and e.voided_at is null and not e.is_history
    and e.date between q.start_date and q.end_date
    and e.amount > coalesce((
      select sum(a.amount) from finance_payback_allocations a
      join finance_entries pb on pb.id = a.payback_id and pb.voided_at is null
      where a.expense_id = e.id), 0);
  v := v || jsonb_build_array(jsonb_build_object(
    'key', 'owed', 'label', 'Members are paid back', 'blocking', false, 'ok', n = 0, 'count', n,
    'detail', case when n = 0 then 'Nobody is owed for this quarter.' else n || ' out-of-pocket expense(s) still owed. They carry into next quarter.' end));

  select count(*) into n from finance_entries e
  where e.type = 'expense' and e.voided_at is null and not e.is_history
    and e.date between q.start_date and q.end_date
    and not exists (select 1 from finance_receipts r where r.entry_id = e.id);
  v := v || jsonb_build_array(jsonb_build_object(
    'key', 'receipts', 'label', 'Expenses have receipts', 'blocking', false, 'ok', n = 0, 'count', n,
    'detail', case when n = 0 then 'Every expense has a receipt.' else n || ' expense(s) have no receipt. You can still close.' end));

  return v;
end $$;

create or replace function public.finance_close_quarter(p_quarter uuid, p_today date, p_note text default null) returns uuid
language plpgsql security invoker set search_path = public as $$
declare
  q quarters%rowtype;
  v_list jsonb;
  v_blockers text;
  v_snapshot jsonb;
  v_id uuid;
begin
  perform public.finance_require_exec();
  select * into q from quarters where id = p_quarter;
  if not found then raise exception 'That quarter doesn''t exist.'; end if;
  if exists (select 1 from finance_quarter_closes where quarter_id = p_quarter and reopened_at is null) then
    raise exception '% is already closed.', q.name;
  end if;

  v_list := public.finance_close_checklist(p_quarter, p_today);
  select string_agg(i->>'label', '; ') into v_blockers
  from jsonb_array_elements(v_list) i
  where (i->>'blocking')::boolean and not (i->>'ok')::boolean;
  if v_blockers is not null then
    raise exception 'Not ready to close: %', v_blockers;
  end if;

  v_snapshot := jsonb_build_object(
    'pools', (select coalesce(jsonb_object_agg(p.pool, jsonb_build_object('balance_at_end', public.finance_pool_balance(p.pool, q.end_date))), '{}'::jsonb)
              from finance_pools p where p.counts_from <= q.end_date),
    'income_total', (select coalesce(sum(amount), 0) from finance_entries
                     where type = 'income' and voided_at is null and not is_history and date between q.start_date and q.end_date),
    'expense_total', (select coalesce(sum(amount), 0) from finance_entries
                      where type = 'expense' and voided_at is null and not is_history and date between q.start_date and q.end_date),
    'entry_count', (select count(*) from finance_entries
                    where voided_at is null and not is_history and date between q.start_date and q.end_date),
    'warnings', (select coalesce(jsonb_agg(i), '[]'::jsonb) from jsonb_array_elements(v_list) i
                 where not (i->>'blocking')::boolean and not (i->>'ok')::boolean));

  insert into finance_quarter_closes (quarter_id, closed_by, note, snapshot)
  values (p_quarter, auth.uid(), nullif(btrim(coalesce(p_note, '')), ''), v_snapshot)
  returning id into v_id;

  perform public.finance_audit('finance.quarter_closed', q.name, nullif(btrim(coalesce(p_note, '')), ''), 'finance_quarter', p_quarter, v_snapshot);
  return v_id;
end $$;

create or replace function public.finance_reopen_quarter(p_quarter uuid, p_reason text) returns void
language plpgsql security invoker set search_path = public as $$
declare
  q quarters%rowtype;
begin
  perform public.finance_require_exec();
  if coalesce(btrim(p_reason), '') = '' then raise exception 'Say why you''re reopening it.'; end if;
  select * into q from quarters where id = p_quarter;
  if not found then raise exception 'That quarter doesn''t exist.'; end if;
  update finance_quarter_closes
  set reopened_at = now(), reopened_by = auth.uid(), reopen_reason = btrim(p_reason)
  where quarter_id = p_quarter and reopened_at is null;
  if not found then raise exception '% isn''t closed.', q.name; end if;
  perform public.finance_audit('finance.quarter_reopened', q.name, btrim(p_reason), 'finance_quarter', p_quarter, null);
end $$;

-- ---------------------------------------------------------------------------------------------------------------------
-- 5. Multi-step writes, each one transaction
-- ---------------------------------------------------------------------------------------------------------------------
-- An entry with its receipts, the planned expense it fulfils, and its audit rows. Field checks stay in the app
-- (src/lib/finance/validate.ts); the table's own constraints still apply here.
create or replace function public.finance_create_entry(p jsonb) returns uuid
language plpgsql security invoker set search_path = public as $$
declare
  v_id uuid;
  v_desc text := btrim(coalesce(p->>'description', ''));
  v_amount numeric := (p->>'amount')::numeric;
  v_type text := p->>'type';
  r jsonb;
  n_receipts int := 0;
begin
  perform public.finance_require_exec();

  insert into finance_entries (
    date, type, pool, to_pool, amount, fronted_by, counterparty_name, method, category, description, project_id,
    someca_verdict, someca_reason, someca_override, created_by
  ) values (
    (p->>'date')::date, v_type::finance_entry_type, (p->>'pool')::finance_pool, (p->>'to_pool')::finance_pool, v_amount,
    (p->>'fronted_by')::uuid, p->>'counterparty_name', (p->>'method')::finance_method, p->>'category', v_desc,
    (p->>'project_id')::uuid, p->>'someca_verdict', p->>'someca_reason', coalesce((p->>'someca_override')::boolean, false), auth.uid()
  ) returning id into v_id;

  for r in select * from jsonb_array_elements(coalesce(p->'receipts', '[]'::jsonb)) loop
    insert into finance_receipts (entry_id, path, file_name, mime, size_bytes, uploaded_by)
    values (v_id, r->>'path', left(r->>'file_name', 200), r->>'mime', (r->>'size_bytes')::int, auth.uid());
    n_receipts := n_receipts + 1;
  end loop;

  if p->>'planned_id' is not null then
    update finance_planned set status = 'done', converted_entry_id = v_id
    where id = (p->>'planned_id')::uuid and status = 'planned';
    if not found then
      raise exception 'That planned expense was just used or dropped. Nothing was saved.';
    end if;
    perform public.finance_audit('finance.planned_converted', v_desc, '$' || to_char(v_amount, 'FM999999990.00'), 'finance_entry', v_id, null);
  end if;

  perform public.finance_audit('finance.entry_created', coalesce(nullif(v_desc, ''), v_type),
    v_type || ' $' || to_char(v_amount, 'FM999999990.00') || coalesce(' (' || (p->>'via') || ')', ''), 'finance_entry', v_id, null);
  if n_receipts > 0 then
    perform public.finance_audit('finance.receipt_uploaded', v_desc, n_receipts || ' file(s)', 'finance_entry', v_id, null);
  end if;
  return v_id;
end $$;

-- Many simple entries at once (the assistant's "add these to the ledger"). All or none.
create or replace function public.finance_create_entries(p_rows jsonb, p_via text default null) returns int
language plpgsql security invoker set search_path = public as $$
declare
  r jsonb;
  n int := 0;
begin
  perform public.finance_require_exec();
  for r in select * from jsonb_array_elements(p_rows) loop
    perform public.finance_create_entry(r || jsonb_build_object('via', p_via));
    n := n + 1;
  end loop;
  return n;
end $$;

create or replace function public.finance_record_payback(p jsonb) returns uuid
language plpgsql security invoker set search_path = public as $$
declare
  v_id uuid;
  v_amount numeric := (p->>'amount')::numeric;
  r jsonb;
begin
  perform public.finance_require_exec();

  insert into finance_entries (date, type, pool, amount, counterparty_member_id, method, category, description, created_by)
  values ((p->>'date')::date, 'payback', (p->>'pool')::finance_pool, v_amount, (p->>'member_id')::uuid,
          (p->>'method')::finance_method, null, p->>'description', auth.uid())
  returning id into v_id;

  for r in select * from jsonb_array_elements(p->'allocations') loop
    insert into finance_payback_allocations (payback_id, expense_id, amount)
    values (v_id, (r->>'expense_id')::uuid, (r->>'amount')::numeric);
  end loop;

  -- Run the add-up checks now, so a mistake comes back as a clear error from this call.
  set constraints public.finance_entries_payback_check, public.finance_allocations_check immediate;
  set constraints public.finance_entries_payback_check, public.finance_allocations_check deferred;

  perform public.finance_audit('finance.payback_recorded', p->>'name',
    '$' || to_char(v_amount, 'FM999999990.00') || ' from ' || coalesce(p->>'pool', 'unknown pool'), 'finance_entry', v_id, null);
  return v_id;
end $$;

create or replace function public.finance_void_entry(p_id uuid, p_reason text) returns void
language plpgsql security invoker set search_path = public as $$
declare
  e finance_entries%rowtype;
begin
  perform public.finance_require_exec();
  if coalesce(btrim(p_reason), '') = '' then raise exception 'Say why you''re voiding it.'; end if;
  select * into e from finance_entries where id = p_id for update;
  if not found then raise exception 'That entry doesn''t exist.'; end if;
  if e.voided_at is not null then raise exception 'That entry is already voided.'; end if;

  if e.type = 'expense' and exists (
    select 1 from finance_payback_allocations a
    join finance_entries pb on pb.id = a.payback_id and pb.voided_at is null
    where a.expense_id = p_id
  ) then
    raise exception 'Part of this was already paid back. Void that payback first.';
  end if;

  update finance_entries set voided_at = now(), voided_by = auth.uid(), void_reason = btrim(p_reason) where id = p_id;
  perform public.finance_audit('finance.entry_voided', coalesce(nullif(e.description, ''), e.type::text),
    '$' || to_char(e.amount, 'FM999999990.00') || ': ' || btrim(p_reason), 'finance_entry', p_id,
    jsonb_build_object('void_reason', btrim(p_reason)));
end $$;

-- p_changes holds only the fields to change, from: date, description, counterparty_name, category, method, pool.
-- The audit row records each field's old and new value.
create or replace function public.finance_update_entry(p_id uuid, p_changes jsonb, p_summary text default null) returns void
language plpgsql security invoker set search_path = public as $$
declare
  o finance_entries%rowtype;
  n finance_entries%rowtype;
  v_changes jsonb := '{}'::jsonb;
begin
  perform public.finance_require_exec();
  select * into o from finance_entries where id = p_id for update;
  if not found then raise exception 'That entry doesn''t exist.'; end if;
  if o.voided_at is not null then raise exception 'A voided entry can''t be edited.'; end if;

  update finance_entries set
    date = case when p_changes ? 'date' then (p_changes->>'date')::date else date end,
    description = case when p_changes ? 'description' then p_changes->>'description' else description end,
    counterparty_name = case when p_changes ? 'counterparty_name' then p_changes->>'counterparty_name' else counterparty_name end,
    category = case when p_changes ? 'category' then p_changes->>'category' else category end,
    method = case when p_changes ? 'method' then (p_changes->>'method')::finance_method else method end,
    pool = case when p_changes ? 'pool' then (p_changes->>'pool')::finance_pool else pool end
  where id = p_id
  returning * into n;

  if o.date is distinct from n.date then v_changes := v_changes || jsonb_build_object('date', jsonb_build_object('from', o.date, 'to', n.date)); end if;
  if o.description is distinct from n.description then v_changes := v_changes || jsonb_build_object('description', jsonb_build_object('from', o.description, 'to', n.description)); end if;
  if o.counterparty_name is distinct from n.counterparty_name then v_changes := v_changes || jsonb_build_object('counterparty_name', jsonb_build_object('from', o.counterparty_name, 'to', n.counterparty_name)); end if;
  if o.category is distinct from n.category then v_changes := v_changes || jsonb_build_object('category', jsonb_build_object('from', o.category, 'to', n.category)); end if;
  if o.method is distinct from n.method then v_changes := v_changes || jsonb_build_object('method', jsonb_build_object('from', o.method, 'to', n.method)); end if;
  if o.pool is distinct from n.pool then v_changes := v_changes || jsonb_build_object('pool', jsonb_build_object('from', o.pool, 'to', n.pool)); end if;

  if v_changes <> '{}'::jsonb then
    perform public.finance_audit('finance.entry_edited', coalesce(nullif(o.description, ''), o.type::text), p_summary, 'finance_entry', p_id, v_changes);
  end if;
end $$;

create or replace function public.finance_create_collection(p jsonb) returns uuid
language plpgsql security invoker set search_path = public as $$
declare
  v_id uuid;
  n int;
begin
  perform public.finance_require_exec();
  insert into finance_collections (name, kind, amount, quarter_id, created_by)
  values (p->>'name', p->>'kind', (p->>'amount')::numeric, (p->>'quarter_id')::uuid, auth.uid())
  returning id into v_id;

  insert into finance_collection_items (collection_id, member_id, name, amount)
  select v_id, x.member_id, x.name, x.amount
  from jsonb_to_recordset(p->'roster') as x(member_id uuid, name text, amount numeric);
  get diagnostics n = row_count;

  perform public.finance_audit('finance.collection_created', p->>'name',
    n || ' people at $' || to_char((p->>'amount')::numeric, 'FM999999990.00'), 'finance_collection', v_id, null);
  return v_id;
end $$;

-- p_rows: one object per collection row being marked paid: item_id, date, pool, amount, counterparty_member_id,
-- counterparty_name, method, category, description. Each row is locked, so two people can't both mark it paid.
create or replace function public.finance_mark_collection_paid(p_collection uuid, p_rows jsonb) returns int
language plpgsql security invoker set search_path = public as $$
declare
  c finance_collections%rowtype;
  it finance_collection_items%rowtype;
  r jsonb;
  v_entry uuid;
  n int := 0;
begin
  perform public.finance_require_exec();
  select * into c from finance_collections where id = p_collection;
  if not found then raise exception 'That collection doesn''t exist.'; end if;
  if c.closed then raise exception 'That collection is closed. Reopen it first.'; end if;

  for r in select * from jsonb_array_elements(p_rows) loop
    select * into it from finance_collection_items where id = (r->>'item_id')::uuid and collection_id = p_collection for update;
    if not found then raise exception 'One of those rows no longer exists.'; end if;
    -- A row whose payment was voided counts as owed again.
    if not (it.status = 'owed' or (it.status = 'paid' and (it.entry_id is null
        or exists (select 1 from finance_entries e where e.id = it.entry_id and e.voided_at is not null)))) then
      raise exception '% is already %.', it.name, it.status;
    end if;
    if (r->>'amount')::numeric <> it.amount then
      raise exception 'The amount for % changed. Reload and try again.', it.name;
    end if;

    insert into finance_entries (date, type, pool, amount, counterparty_member_id, counterparty_name, method, category, description, created_by)
    values ((r->>'date')::date, 'income', (r->>'pool')::finance_pool, it.amount, it.member_id, r->>'counterparty_name',
            (r->>'method')::finance_method, r->>'category', r->>'description', auth.uid())
    returning id into v_entry;

    update finance_collection_items set status = 'paid', entry_id = v_entry, paid_date = (r->>'date')::date where id = it.id;
    perform public.finance_audit('finance.entry_created', r->>'description', 'income $' || to_char(it.amount, 'FM999999990.00') || ' (' || c.name || ')', 'finance_entry', v_entry, null);
    n := n + 1;
  end loop;

  perform public.finance_audit('finance.collection_paid', c.name, n || ' paid', 'finance_collection', c.id, null);
  return n;
end $$;

create or replace function public.finance_mark_collection_unpaid(p_item uuid) returns void
language plpgsql security invoker set search_path = public as $$
declare
  it finance_collection_items%rowtype;
begin
  perform public.finance_require_exec();
  select * into it from finance_collection_items where id = p_item for update;
  if not found then raise exception 'That row doesn''t exist.'; end if;
  if it.status <> 'paid' then raise exception 'That row isn''t marked paid.'; end if;

  if it.entry_id is not null then
    update finance_entries set voided_at = now(), voided_by = auth.uid(), void_reason = 'Marked unpaid'
    where id = it.entry_id and voided_at is null;
    if found then
      perform public.finance_audit('finance.entry_voided', it.name, 'Marked unpaid', 'finance_entry', it.entry_id, jsonb_build_object('void_reason', 'Marked unpaid'));
    end if;
  end if;
  update finance_collection_items set status = 'owed', entry_id = null, paid_date = null where id = p_item;
  perform public.finance_audit('finance.collection_unpaid', it.name, null, 'finance_collection', it.collection_id, null);
end $$;

-- The spreadsheet import: rows are { date, type, amount, counterparty_name, method, category, description, is_history }.
create or replace function public.finance_import_entries(p_rows jsonb) returns int
language plpgsql security invoker set search_path = public as $$
declare
  n int;
begin
  perform public.finance_require_exec();
  insert into finance_entries (date, type, pool, amount, counterparty_name, method, category, description, is_history, created_by)
  select x.date, x.type, 'unofficial', x.amount, x.counterparty_name, x.method, x.category, x.description, coalesce(x.is_history, false), auth.uid()
  from jsonb_to_recordset(p_rows) as x(date date, type finance_entry_type, amount numeric, counterparty_name text, method finance_method,
                                         category text, description text, is_history boolean);
  get diagnostics n = row_count;
  perform public.finance_audit('finance.imported', 'Venmo sheet', n || ' rows', null, null, null);
  return n;
end $$;

-- Venmo rows: external_id, date, type, amount, counterparty_name, category, description, is_history, collection_item_id.
-- A row already imported is skipped. A row matched to an unpaid collection row marks it paid in the same transaction.
create or replace function public.finance_import_venmo(p_pool finance_pool, p_rows jsonb) returns jsonb
language plpgsql security invoker set search_path = public as $$
declare
  x record;
  v_id uuid;
  v_imported int := 0;
  v_skipped int := 0;
  v_dues int := 0;
begin
  perform public.finance_require_exec();
  for x in
    select * from jsonb_to_recordset(p_rows) as t(external_id text, date date, type finance_entry_type, amount numeric,
      counterparty_name text, category text, description text, is_history boolean, collection_item_id uuid)
  loop
    v_id := null;
    insert into finance_entries (external_id, date, type, pool, amount, counterparty_name, method, category, description, is_history, created_by)
    values (x.external_id, x.date, x.type, p_pool, x.amount, x.counterparty_name, 'venmo', x.category, x.description, coalesce(x.is_history, false), auth.uid())
    on conflict (external_id) do nothing
    returning id into v_id;

    if v_id is null then
      v_skipped := v_skipped + 1;
      continue;
    end if;
    v_imported := v_imported + 1;
    perform public.finance_audit('finance.entry_created', x.description, x.type || ' $' || to_char(x.amount, 'FM999999990.00') || ' (Venmo import)', 'finance_entry', v_id, null);

    if x.collection_item_id is not null then
      update finance_collection_items i set status = 'paid', entry_id = v_id, paid_date = x.date
      from finance_collections c
      where i.id = x.collection_item_id and c.id = i.collection_id and not c.closed and i.amount = x.amount
        and (i.status = 'owed' or (i.status = 'paid' and (i.entry_id is null
             or exists (select 1 from finance_entries e where e.id = i.entry_id and e.voided_at is not null))));
      if found then v_dues := v_dues + 1; end if;
    end if;
  end loop;

  perform public.finance_audit('finance.venmo_imported', 'Venmo statement',
    v_imported || ' rows' || case when v_dues > 0 then ', ' || v_dues || ' dues marked paid' else '' end, null, null, null);
  return jsonb_build_object('imported', v_imported, 'skipped', v_skipped, 'dues_marked', v_dues);
end $$;

-- The tracker's balance is computed here, never sent by the browser, so a check can't record a number the ledger doesn't produce.
create or replace function public.finance_reconcile(p_pool finance_pool, p_as_of date, p_actual numeric, p_note text default null) returns jsonb
language plpgsql security invoker set search_path = public as $$
declare
  cfg finance_pools%rowtype;
  v_computed numeric;
  v_diff numeric;
  v_id uuid;
begin
  perform public.finance_require_exec();
  select * into cfg from finance_pools where pool = p_pool;
  if not found then raise exception 'Set that pool up first.'; end if;
  if p_as_of < cfg.counts_from then raise exception 'That''s before the pool opened (%).', cfg.counts_from; end if;

  v_computed := public.finance_pool_balance(p_pool, p_as_of);
  v_diff := p_actual - v_computed;
  insert into finance_reconciliations (pool, as_of, actual_balance, computed_balance, difference, note, reconciled_by)
  values (p_pool, p_as_of, p_actual, v_computed, v_diff, left(nullif(btrim(coalesce(p_note, '')), ''), 300), auth.uid())
  returning id into v_id;

  perform public.finance_audit('finance.reconciled', p_pool::text, case when v_diff = 0 then 'matches' else 'off by $' || to_char(abs(v_diff), 'FM999999990.00') end,
    'finance_reconciliation', v_id, null);
  return jsonb_build_object('id', v_id, 'computed', v_computed, 'difference', v_diff);
end $$;

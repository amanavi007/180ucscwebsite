-- Lets an exec fix WHO PAID on an expense after it was saved (for example, saved as club-paid when a member fronted it).
-- Still never changes the amount or type. Three changes:
--   1. finance_entries_guard allows a change of payer, but only inside finance_update_entry (it sets a transaction-local flag).
--   2. finance_entries_period_lock treats a change of payer like a change to a balance: blocked inside a closed quarter.
--   3. finance_update_entry accepts fronted_by (and pool, which must go with it) and refuses if a payback already settles the expense.

create or replace function public.finance_entries_guard() returns trigger
language plpgsql set search_path = public as $$
begin
  if tg_op = 'DELETE' then
    raise exception 'Ledger entries are never deleted. Void the entry instead.';
  end if;
  -- Nulling a person (their account was removed) is allowed; changing the money is not.
  -- Changing who paid is allowed only through finance_update_entry, which sets finance.payer_change for its own transaction.
  if new.amount is distinct from old.amount
     or new.type is distinct from old.type
     or new.to_pool is distinct from old.to_pool
     or new.external_id is distinct from old.external_id
     or new.is_history is distinct from old.is_history
     or new.created_at is distinct from old.created_at
     or (new.fronted_by is distinct from old.fronted_by and new.fronted_by is not null
         and coalesce(current_setting('finance.payer_change', true), '') <> 'on') then
    raise exception 'Amount and type can''t be changed. Void the entry and enter it again.';
  end if;
  if old.voided_at is not null
     and (new.voided_at is distinct from old.voided_at or new.date is distinct from old.date or new.pool is distinct from old.pool
          or new.fronted_by is distinct from old.fronted_by) then
    raise exception 'A voided entry can''t be changed.';
  end if;
  new.updated_at := now();
  new.updated_by := auth.uid();
  return new;
end $$;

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
               or new.voided_at is distinct from old.voided_at or new.category is distinct from old.category
               or new.fronted_by is distinct from old.fronted_by) then
      return new;
    end if;
    v_name := coalesce(public.finance_locked_quarter(old.date), public.finance_locked_quarter(new.date));
  end if;
  if v_name is not null then
    raise exception '% is closed. Reopen it on Reports > Close quarter first.', v_name;
  end if;
  return new;
end $$;

-- p_changes holds only the fields to change, from: date, description, counterparty_name, category, method, pool, fronted_by.
-- fronted_by = a member id (they paid out of pocket, so pool must be null) or JSON null (the club paid, so send a pool).
-- The audit row records each field's old and new value.
create or replace function public.finance_update_entry(p_id uuid, p_changes jsonb, p_summary text default null) returns void
language plpgsql security invoker set search_path = public as $$
declare
  o finance_entries%rowtype;
  n finance_entries%rowtype;
  v_changes jsonb := '{}'::jsonb;
  v_payer boolean := p_changes ? 'fronted_by';
  v_new_payer uuid := nullif(p_changes->>'fronted_by', '')::uuid;
begin
  perform public.finance_require_exec();
  select * into o from finance_entries where id = p_id for update;
  if not found then raise exception 'That entry doesn''t exist.'; end if;
  if o.voided_at is not null then raise exception 'A voided entry can''t be edited.'; end if;

  if v_payer then
    if o.type <> 'expense' then raise exception 'Only an expense has someone who paid.'; end if;
    if exists (
      select 1 from finance_payback_allocations a
      join finance_entries pb on pb.id = a.payback_id and pb.voided_at is null
      where a.expense_id = p_id
    ) then
      raise exception 'Someone has already been paid back for this. Void that payback first, then change who paid.';
    end if;
    if v_new_payer is null and not (p_changes ? 'pool') then
      raise exception 'Pick which pool paid.';
    end if;
    perform set_config('finance.payer_change', 'on', true);
  end if;

  update finance_entries set
    date = case when p_changes ? 'date' then (p_changes->>'date')::date else date end,
    description = case when p_changes ? 'description' then p_changes->>'description' else description end,
    counterparty_name = case when p_changes ? 'counterparty_name' then p_changes->>'counterparty_name' else counterparty_name end,
    category = case when p_changes ? 'category' then p_changes->>'category' else category end,
    method = case when p_changes ? 'method' then (p_changes->>'method')::finance_method else method end,
    fronted_by = case when v_payer then v_new_payer else fronted_by end,
    pool = case
      when v_payer and v_new_payer is not null then null
      when p_changes ? 'pool' then (p_changes->>'pool')::finance_pool
      else pool end
  where id = p_id
  returning * into n;

  perform set_config('finance.payer_change', 'off', true);

  if o.date is distinct from n.date then v_changes := v_changes || jsonb_build_object('date', jsonb_build_object('from', o.date, 'to', n.date)); end if;
  if o.description is distinct from n.description then v_changes := v_changes || jsonb_build_object('description', jsonb_build_object('from', o.description, 'to', n.description)); end if;
  if o.counterparty_name is distinct from n.counterparty_name then v_changes := v_changes || jsonb_build_object('counterparty_name', jsonb_build_object('from', o.counterparty_name, 'to', n.counterparty_name)); end if;
  if o.category is distinct from n.category then v_changes := v_changes || jsonb_build_object('category', jsonb_build_object('from', o.category, 'to', n.category)); end if;
  if o.method is distinct from n.method then v_changes := v_changes || jsonb_build_object('method', jsonb_build_object('from', o.method, 'to', n.method)); end if;
  if o.pool is distinct from n.pool then v_changes := v_changes || jsonb_build_object('pool', jsonb_build_object('from', o.pool, 'to', n.pool)); end if;
  if o.fronted_by is distinct from n.fronted_by then v_changes := v_changes || jsonb_build_object('fronted_by', jsonb_build_object('from', o.fronted_by, 'to', n.fronted_by)); end if;

  if v_changes <> '{}'::jsonb then
    perform public.finance_audit('finance.entry_edited', coalesce(nullif(o.description, ''), o.type::text), p_summary, 'finance_entry', p_id, v_changes);
  end if;
end $$;

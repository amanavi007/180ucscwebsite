-- Finance: Venmo statement import (an id per imported payment so re-importing never doubles it),
-- "client" as a project kind, and the attention counts computed in the database instead of in the app.

-- Venmo's own transaction id, stored as "venmo:<id>". Hand-entered rows leave it empty (nulls never collide).
alter table public.finance_entries add column external_id text unique;

alter table public.finance_projects drop constraint if exists finance_projects_kind_check;
alter table public.finance_projects
  add constraint finance_projects_kind_check check (kind in ('fundraiser', 'event', 'client', 'other'));

-- The five numbers behind the admin "needs attention" list. Runs as the caller, so the exec-only RLS applies
-- (anyone else just gets zeros). Same rules the app used to compute from the whole ledger:
--   needs_pool: club-paid entries with no pool       owed_old: out-of-pocket expenses older than p_owed_days still owed
--   stale:      pools not checked in p_stale_days    unsigned: checks waiting for a second exec
--   unpaid:     collection rows still owed (a paid row whose income entry was voided counts as owed again)
create or replace function public.finance_attention_counts(p_today date, p_owed_days int default 14, p_stale_days int default 30)
returns jsonb
language sql
stable
security invoker
set search_path = public
as $$
  select jsonb_build_object(
    'needs_pool', (
      select count(*) from finance_entries e
      where e.voided_at is null and e.pool is null and e.fronted_by is null and e.type <> 'transfer'
    ),
    'owed_old', (
      select count(*) from finance_entries e
      where e.type = 'expense' and e.voided_at is null and e.fronted_by is not null
        and e.date < p_today - p_owed_days
        and e.amount > coalesce((
          select sum(a.amount)
          from finance_payback_allocations a
          join finance_entries pb on pb.id = a.payback_id and pb.voided_at is null
          where a.expense_id = e.id
        ), 0)
    ),
    'stale', (
      select count(*) from finance_pools p
      where coalesce((select max(r.as_of) from finance_reconciliations r where r.pool = p.pool), p.counts_from) < p_today - p_stale_days
    ),
    'unsigned', (select count(*) from finance_reconciliations where signed_off_by is null),
    'unpaid', (
      select count(*)
      from finance_collection_items i
      join finance_collections c on c.id = i.collection_id and not c.closed
      left join finance_entries en on en.id = i.entry_id
      where i.status = 'owed' or (i.status = 'paid' and (en.id is null or en.voided_at is not null))
    )
  );
$$;

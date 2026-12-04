-- Only imported spreadsheet rows are history (already inside the opening balance). Entries typed in by hand always
-- count toward the balance, whatever their date.
alter table public.finance_entries add column is_history boolean not null default false;

-- Backfill: rows from an earlier import (inserted in one batch, so 3 or more share a created_at) dated before the pool's counts_from.
update public.finance_entries e
set is_history = true
from public.finance_pools p
where p.pool = e.pool
  and e.date < p.counts_from
  and (select count(*) from public.finance_entries x where x.created_at = e.created_at) >= 3;

-- Per-user state for the guided tutorial (welcome seen, Slack joined, tours seen, checklist finished/hidden).
-- profiles_update already lets a user update their own row, so no policy change is needed.
alter table public.profiles
  add column tutorial_state jsonb not null default '{}'::jsonb;

-- Members who already finished the old sidebar tour should not see the new welcome or checklist.
update public.profiles
  set tutorial_state = jsonb_build_object('hidden_at', now())
  where onboarding_completed_at is not null;

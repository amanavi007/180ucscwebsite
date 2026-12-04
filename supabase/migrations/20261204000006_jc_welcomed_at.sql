-- When the consultant welcome email (login + profile walkthrough) was sent to a promoted JC.
alter table public.onboarding_jcs add column if not exists welcomed_at timestamptz;

-- JC roster: the chapter (@180dc.org) address once it exists, and when the JC was made a consultant.
alter table public.onboarding_jcs
  add column if not exists chapter_email text,
  add column if not exists promoted_at timestamptz,
  add column if not exists promoted_user_id uuid references public.profiles(id) on delete set null;

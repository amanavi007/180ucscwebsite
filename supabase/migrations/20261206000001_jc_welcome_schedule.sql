-- Scheduled consultant welcome email: when to send it, and why the last scheduled send failed (if it did).
-- The welcome-emails schedule (vercel.json) sends rows whose welcome_send_at has passed, then clears it.
alter table public.onboarding_jcs add column if not exists welcome_send_at timestamptz;
alter table public.onboarding_jcs add column if not exists welcome_error text;
create index if not exists onboarding_jcs_welcome_due on public.onboarding_jcs (welcome_send_at) where welcome_send_at is not null;

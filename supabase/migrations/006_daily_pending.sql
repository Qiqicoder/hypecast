-- Pending daily episodes. Idempotent.
-- Live columns stay in place until script and audio both succeed.
-- Apply in the Supabase SQL editor. Do not schedule pg_cron from this file.

alter table public.daily_episodes add column if not exists pending_stage text;
alter table public.daily_episodes add column if not exists pending_title text;
alter table public.daily_episodes add column if not exists pending_subtitle text;
alter table public.daily_episodes add column if not exists pending_script jsonb;
alter table public.daily_episodes add column if not exists pending_chapters jsonb;
alter table public.daily_episodes add column if not exists pending_stories jsonb;
alter table public.daily_episodes add column if not exists pending_audio_url text;
alter table public.daily_episodes add column if not exists pending_error text;
alter table public.daily_episodes add column if not exists pending_claimed_at timestamptz;
alter table public.daily_episodes add column if not exists pending_voiced_at timestamptz;

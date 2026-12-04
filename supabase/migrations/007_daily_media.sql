-- Daily language, sample rows, duration, and cover.
-- Apply in the Supabase SQL editor. Do not schedule pg_cron from this file.
-- date is no longer unique across samples. Live episodes stay one per date.

alter table public.daily_episodes add column if not exists lang text not null default 'en';
alter table public.daily_episodes add column if not exists slug text;
alter table public.daily_episodes add column if not exists is_sample boolean not null default false;
alter table public.daily_episodes add column if not exists duration_seconds numeric;
alter table public.daily_episodes add column if not exists cover_url text;
alter table public.daily_episodes add column if not exists pending_duration_seconds numeric;
alter table public.daily_episodes add column if not exists pending_cover_url text;

alter table public.daily_episodes drop constraint if exists daily_episodes_date_key;

create unique index if not exists daily_episodes_live_date_idx
  on public.daily_episodes (date)
  where is_sample = false;

create unique index if not exists daily_episodes_slug_idx
  on public.daily_episodes (slug)
  where slug is not null;

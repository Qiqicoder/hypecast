-- Public daily episodes. Idempotent. The personal `episodes` table stays per X account.
-- Apply in the Supabase SQL editor. Do not schedule pg_cron from this file.

create table if not exists public.daily_episodes (
  id text primary key,
  date date not null unique,
  status text not null,
  title text,
  subtitle text,
  script jsonb,
  chapters jsonb not null default '[]'::jsonb,
  stories jsonb not null default '[]'::jsonb,
  audio_url text,
  transcript_only boolean not null default false,
  error text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  ready_at timestamptz,
  claimed_at timestamptz,
  voiced_at timestamptz
);

create index if not exists daily_episodes_status_idx on public.daily_episodes (status, date desc);

alter table public.daily_episodes enable row level security;

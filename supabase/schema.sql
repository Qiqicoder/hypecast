-- HypeCast schema. Optional for milestone 1.
-- The app keeps working on local /tmp storage when these vars are unset:
--   SUPABASE_URL
--   SUPABASE_SERVICE_ROLE_KEY
-- Run this in the Supabase SQL editor, then create a private storage bucket
-- named hypecast-audio (or whatever SUPABASE_AUDIO_BUCKET is set to).

create table if not exists public.stories (
  id text primary key,
  source text not null check (source in ('hn', 'rss', 'x', 'sample')),
  title text not null,
  url text not null,
  discussion_url text,
  body text not null default '',
  brief_en text not null default '',
  brief_zh text not null default '',
  pros_en jsonb not null default '[]'::jsonb,
  cons_en jsonb not null default '[]'::jsonb,
  pros_zh jsonb not null default '[]'::jsonb,
  cons_zh jsonb not null default '[]'::jsonb,
  points integer,
  author text,
  brief_source text not null default 'template',
  collected_at timestamptz not null default now()
);

create index if not exists stories_collected_at_idx on public.stories (collected_at desc);
create index if not exists stories_source_idx on public.stories (source);

create table if not exists public.podcast_jobs (
  id text primary key,
  status text not null check (status in ('queued', 'scripting', 'voicing', 'ready', 'error')),
  language text not null check (language in ('en', 'zh')),
  title text not null,
  source_url text,
  source_text text not null default '',
  story_id text references public.stories (id) on delete set null,
  script jsonb,
  progress integer not null default 0,
  stage_detail text not null default '',
  voiced_lines integer not null default 0,
  total_lines integer not null default 0,
  audio_path text,
  audio_bytes integer,
  provider text not null,
  mock boolean not null default false,
  error text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists podcast_jobs_status_idx on public.podcast_jobs (status, updated_at desc);
create index if not exists podcast_jobs_story_idx on public.podcast_jobs (story_id);

create or replace view public.podcasts as
  select *
  from public.podcast_jobs
  where status = 'ready';

alter table public.stories enable row level security;
alter table public.podcast_jobs enable row level security;

-- No anon policies. The Next.js server uses the service role key, which bypasses RLS.
-- Do not put SUPABASE_SERVICE_ROLE_KEY in a NEXT_PUBLIC_ variable.

-- Storage (run once in the dashboard or via the storage API):
-- insert into storage.buckets (id, name, public)
-- values ('hypecast-audio', 'hypecast-audio', false)
-- on conflict (id) do nothing;

-- v1.1: X mentions and personal episodes.
-- The same records live in the local store (HYPECAST_DATA_DIR or /tmp/hypecast)
-- when Supabase is not configured.

create table if not exists public.x_users (
  x_user_id text primary key,
  handle text not null,
  plan text not null default 'free',
  unsubscribed_at timestamptz,
  created_at timestamptz not null default now()
);

create index if not exists x_users_handle_idx on public.x_users (lower(handle));

create table if not exists public.mentions (
  post_id text primary key,
  x_user_id text not null references public.x_users (x_user_id),
  conversation_id text not null,
  status text not null,
  ack_text text,
  created_at timestamptz not null default now()
);

create index if not exists mentions_user_created_idx on public.mentions (x_user_id, created_at desc);
create index if not exists mentions_status_idx on public.mentions (status, created_at);

create table if not exists public.episodes (
  id text primary key,
  x_user_id text not null references public.x_users (x_user_id),
  date date not null,
  audio_url text,
  transcript_json jsonb not null,
  unique (x_user_id, date)
);

create index if not exists episodes_user_date_idx on public.episodes (x_user_id, date desc);

create table if not exists public.x_bot_state (
  id text primary key,
  mentions_since_id text
);

-- OAuth 2.0 user tokens for the bot. Production applies
-- supabase/migrations/002_x_oauth2.sql instead of re-running this file.
create table if not exists public.x_bot_tokens (
  id text primary key,
  access_token text not null,
  refresh_token text not null,
  expires_at timestamptz not null,
  updated_at timestamptz not null default now()
);

alter table public.x_users enable row level security;
alter table public.mentions enable row level security;
alter table public.episodes enable row level security;
alter table public.x_bot_state enable row level security;
alter table public.x_bot_tokens enable row level security;

-- Flash takes. Production applies supabase/migrations/003_flashes.sql.
create table if not exists public.flashes (
  id uuid primary key,
  mention_id text not null unique,
  x_user_id text not null,
  handle text not null,
  conversation_id text,
  root_post_id text,
  status text not null,
  template text,
  reply_post_id text,
  error text,
  attempts integer not null default 0,
  mention_created_at timestamptz,
  received_at timestamptz not null default now(),
  ready_at timestamptz,
  replied_at timestamptz,
  claimed_at timestamptz,
  cached_text jsonb not null default '{}'::jsonb
);

create table if not exists public.alerts (
  id uuid primary key,
  day date not null,
  kind text not null,
  message text not null,
  created_at timestamptz not null default now(),
  unique (day, kind)
);

alter table public.flashes add column if not exists ack_reply_post_id text;
alter table public.flashes add column if not exists ready_reply_post_id text;
alter table public.flashes add column if not exists updated_at timestamptz;

create table if not exists public.flash_usage (
  day date primary key,
  replies integer not null default 0,
  reads integer not null default 0,
  audio integer not null default 0,
  users jsonb not null default '[]'::jsonb,
  alerted jsonb not null default '[]'::jsonb
);

alter table public.flashes enable row level security;
alter table public.alerts enable row level security;
alter table public.flash_usage enable row level security;

-- Public daily episodes. Production applies supabase/migrations/005_daily.sql.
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

alter table public.daily_episodes add column if not exists lang text not null default 'en';
alter table public.daily_episodes add column if not exists slug text;
alter table public.daily_episodes add column if not exists is_sample boolean not null default false;
alter table public.daily_episodes add column if not exists duration_seconds numeric;
alter table public.daily_episodes add column if not exists cover_url text;
alter table public.daily_episodes add column if not exists pending_duration_seconds numeric;
alter table public.daily_episodes add column if not exists pending_cover_url text;
alter table public.daily_episodes add column if not exists transcript_segments jsonb;
alter table public.daily_episodes add column if not exists chapter_timings jsonb;
alter table public.daily_episodes add column if not exists pending_transcript_segments jsonb;
alter table public.daily_episodes add column if not exists pending_chapter_timings jsonb;

alter table public.daily_episodes drop constraint if exists daily_episodes_date_key;

create unique index if not exists daily_episodes_live_date_idx
  on public.daily_episodes (date)
  where is_sample = false;

create unique index if not exists daily_episodes_slug_idx
  on public.daily_episodes (slug)
  where slug is not null;

alter table public.daily_episodes enable row level security;

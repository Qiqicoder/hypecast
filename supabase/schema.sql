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

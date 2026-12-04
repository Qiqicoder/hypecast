-- Per-user stack for @HypeCastAI save / later / mix / drop (specs 04 §4.1, 2026-12-04).
-- Idempotent. Apply after 008_daily_timeline.sql. Do not schedule pg_cron from this file.
-- angle_text is an internal script input only; it is never rendered on the site or in replies.

create table if not exists public.flash_stack_items (
  id uuid primary key,
  x_user_id text not null,
  handle text not null default '',
  post_id text not null,
  url text not null default '',
  author text not null default '',
  excerpt text not null default '',
  lens text,
  angle_text text,
  saved_at timestamptz not null default now(),
  expires_at timestamptz not null,
  unique (x_user_id, post_id)
);

create index if not exists flash_stack_user_saved_idx on public.flash_stack_items (x_user_id, saved_at);
create index if not exists flash_stack_expires_idx on public.flash_stack_items (expires_at);

alter table public.flash_stack_items enable row level security;

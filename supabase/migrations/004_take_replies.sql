-- Two reply ids, daily usage, and a claim that starts in `reading`.
-- Idempotent. Apply after 003_flashes.sql. Do not schedule pg_cron from this file.

alter table public.flashes add column if not exists ack_reply_post_id text;
alter table public.flashes add column if not exists ready_reply_post_id text;
alter table public.flashes add column if not exists updated_at timestamptz;

create index if not exists flashes_handle_idx on public.flashes (handle);

create table if not exists public.flash_usage (
  day date primary key,
  replies integer not null default 0,
  reads integer not null default 0,
  audio integer not null default 0,
  users jsonb not null default '[]'::jsonb,
  alerted jsonb not null default '[]'::jsonb
);

alter table public.flash_usage enable row level security;

create or replace function public.claim_flash_job()
returns setof public.flashes
language plpgsql
as $$
declare
  claimed public.flashes;
begin
  update public.flashes
  set status = 'queued'
  where status in ('reading', 'writing', 'voicing', 'almost_ready')
    and claimed_at < now() - interval '3 minutes';

  select * into claimed
  from public.flashes
  where status = 'queued'
  order by received_at
  for update skip locked
  limit 1;

  if claimed.id is null then
    return;
  end if;

  update public.flashes
  set status = 'reading',
      attempts = claimed.attempts + 1,
      claimed_at = now(),
      updated_at = now()
  where id = claimed.id
  returning * into claimed;

  return next claimed;
end;
$$;

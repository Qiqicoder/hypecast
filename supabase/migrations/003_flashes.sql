-- Flash takes. Apply in the Supabase SQL editor. Do not schedule pg_cron from this file.
-- claimed_at is extra so a worker that dies can return the row to queued after 3 minutes.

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

create index if not exists flashes_status_received_idx on public.flashes (status, received_at);
create index if not exists flashes_user_received_idx on public.flashes (x_user_id, received_at desc);

create table if not exists public.alerts (
  id uuid primary key,
  day date not null,
  kind text not null,
  message text not null,
  created_at timestamptz not null default now(),
  unique (day, kind)
);

alter table public.flashes enable row level security;
alter table public.alerts enable row level security;

create or replace function public.claim_flash_job()
returns setof public.flashes
language plpgsql
as $$
declare
  claimed public.flashes;
begin
  update public.flashes
  set status = 'queued'
  where status in ('writing', 'voicing')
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
  set status = 'writing',
      attempts = claimed.attempts + 1,
      claimed_at = now()
  where id = claimed.id
  returning * into claimed;

  return next claimed;
end;
$$;

-- One public reply per mention (Ziying, 2026-12-07). Idempotent.
-- A row is inserted (claimed) before any X reply to that mention is posted. The primary key makes a
-- second claim fail, so retries, re-polls, held-reply sweeps and in-place redos can never post twice.
-- A claim whose post failed is released (deleted) only while reply_post_id is still null.

create table if not exists public.flash_replies (
  mention_id text primary key,
  kind text not null,
  reply_post_id text,
  claimed_at timestamptz not null default now(),
  posted_at timestamptz
);

alter table public.flash_replies enable row level security;

-- Backfill: every mention that already got any reply (ack, ready or a notice) is closed.
insert into public.flash_replies (mention_id, kind, reply_post_id, claimed_at, posted_at)
select mention_id,
       'backfill',
       coalesce(ready_reply_post_id, ack_reply_post_id),
       coalesce(replied_at, received_at, now()),
       coalesce(replied_at, received_at, now())
from public.flashes
where ready_reply_post_id is not null
   or ack_reply_post_id is not null
   or (template is not null and template <> 't1' and replied_at is not null)
on conflict (mention_id) do nothing;

-- Durable rotation of ready-reply frames (Ziying, 2026-12-07). Idempotent.
alter table public.flash_replies add column if not exists frame smallint;
comment on column public.flash_replies.frame is 'Ready-reply frame index (0-based) used for this mention; the next ready reply uses the next frame.';

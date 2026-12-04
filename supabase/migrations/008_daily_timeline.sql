-- Measured audio timeline for daily episodes: per-part / per-line transcript segments
-- and chapter start times. Written to the pending columns and swapped onto the live
-- columns together with the audio. Additive only.

alter table public.daily_episodes add column if not exists transcript_segments jsonb;
alter table public.daily_episodes add column if not exists chapter_timings jsonb;
alter table public.daily_episodes add column if not exists pending_transcript_segments jsonb;
alter table public.daily_episodes add column if not exists pending_chapter_timings jsonb;

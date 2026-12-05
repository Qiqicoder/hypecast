-- Spend tracking (2026-12-05). Idempotent. Production applies this file.
-- 1. flash_usage gets the last X balance snapshot (from GET /2/usage/credits, written by the worker).
-- 2. public.spend_log: one row per day with ESTIMATED spend and an `alert` column for the daily digest.
--    Prices: X posts read $0.005, summoned reply $0.01 (docs.x.com pricing), Gemini about $0.20 per voice run
--    (estimate, see docs/spend-estimates.md). `reads` is POSTS READ (X bills per post returned).
alter table public.flash_usage add column if not exists x_balance_usd numeric;
alter table public.flash_usage add column if not exists x_balance_at timestamptz;

create or replace view public.spend_log with (security_invoker = true) as
select
  day,
  jsonb_array_length(users) as users,
  audio as voice_runs,
  replies,
  reads as posts_read,
  round(reads * 0.005, 2) as est_x_reads_usd,
  round(replies * 0.01, 2) as est_x_replies_usd,
  round(audio * 0.20, 2) as est_gemini_usd,
  round(reads * 0.005 + replies * 0.01 + audio * 0.20, 2) as est_total_usd,
  x_balance_usd,
  to_char(x_balance_at at time zone 'America/Los_Angeles', 'MM-DD HH24:MI') as x_balance_checked_pt,
  concat_ws('; ',
    case when x_balance_usd is not null and x_balance_usd <= 0.5 then 'X BALANCE EMPTY: top up now' end,
    case when x_balance_usd is not null and x_balance_usd > 0.5 and x_balance_usd < 3 then 'X balance low (< $3)' end,
    case when reads * 0.005 + replies * 0.01 + audio * 0.20 >= 2 then 'Estimated spend today >= $2' end
  ) as alert
from public.flash_usage
order by day desc;

revoke all on public.spend_log from anon, authenticated;

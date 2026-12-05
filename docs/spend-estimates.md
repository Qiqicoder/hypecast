# HypeCast spend estimates (2026-12-05)

Every number here is an **estimate** unless it says "measured". Token counts are not logged per job, so Gemini is modelled from stored script length, research text length and audio duration. Re-run `/workspace/hypecast-notes/cost/cost_model.py` after changing models.

## Prices used
- X API pay-per-use (docs.x.com/x-api/getting-started/pricing.md): Posts read **$0.005 per post returned** (deduplicated per UTC day), owned mentions read $0.001, Post create (summoned reply) **$0.010**, Post create with URL **$0.200**. The docs do not say which line applies to a summoned reply that contains a link. Our estimates use $0.01; if X bills $0.20, X cost per take is about $0.51 and per X-tag mix about $1.23. Settle it from the Console usage breakdown or from the balance delta around one reply (`/2/usage/credits`).
- Gemini API (ai.google.dev/gemini-api/docs/pricing): `gemini-3-flash-preview` $0.50/M text in, $3.00/M out (incl. thinking), $1.00/M audio in; `gemini-3.1-flash-tts-preview` $1.00/M text in, $20.00/M audio out (25 audio tokens per second); `gemini-3.1-flash-lite-image` about $0.0336 per 1K image.

## Per job (estimate)
| | 1-post take | 3-post mix (via X tags) | 3-post mix (web, no replies) |
|---|---|---|---|
| X posts read (current code) | ~22 | ~45 | ~45 |
| X reads | $0.11 | $0.23 | $0.23 |
| X replies | 2 × $0.01 | 5 × $0.01 (3 saves, start, ready) | 0 |
| **X total** | **~$0.13** (up to $0.51 if link replies bill at $0.20) | **~$0.28** (up to $1.23) | **~$0.23** |
| Gemini script | $0.01 to $0.05 | $0.01 to $0.06 | $0.01 to $0.06 |
| Gemini TTS | $0.08 | $0.20 | $0.20 |
| Gemini align + intent + vision | $0.01 | $0.02 | $0.02 |
| Gemini cover image | $0.03 | $0.03 | $0.03 |
| **Gemini total** | **$0.13 to $0.17** | **$0.26 to $0.31** | **$0.26 to $0.31** |
| **All-in** | **~$0.28** | **~$0.56** | **~$0.51** |

Stored jobs, before the 4f502eb read cut (measured posts read): take b0948142 61 posts, 2-post mix 816cfe64 122, 3-post web mix dd2fffdc 184. At $0.005 that was $0.31, $0.61 and $0.92 of reads per job.

Daily episode (made off-server, X reads free): Gemini TTS about $0.26, align about $0.02, cover about $0.03, so about **$0.31 per day**. X is $0 unless a paid post is made.

## Balances (12/5)
X: $9.94 prepaid (measured, GET /2/usage/credits). Gemini: about $10 (topped up; no balance API).
Daily spend per provider that lasts 14 days is about $0.71 before dailies. After the daily episode (about $0.31/day) Gemini has about $0.40/day for takes, which is about **2 voice runs per day** at the $0.20 average.

## Alerts
`checkSpend()` runs from the flash-worker cron (at most every 10 min per instance). It reads the X balance, stores it on today's `flash_usage` row, and writes `alerts` rows (once per kind per day): `x_balance_low` (< $3, env `X_BALANCE_ALERT_USD`), `x_balance_empty` (<= $0.50), `spend_high` (estimated spend today >= $2, env `DAILY_SPEND_ALERT_USD`). The view `public.spend_log` has one row per day with estimated spend, the last X balance and an `alert` text. Note: `flash_usage.reads` was counted in calls until this change (Dec 4 shows 58; the Usage API measured 661 posts that UTC day).

Digest queries:
```sql
select * from public.spend_log order by day desc limit 3;
select day, kind, message from public.alerts where day >= (now() at time zone 'America/Los_Angeles')::date - 1 order by created_at desc;
```

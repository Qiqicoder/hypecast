# Web takes: anonymous submissions without accounts

`/make` lets anyone paste up to three X post links and get one merged take. There is no login, so the endpoint (`POST /api/takes`) carries its own abuse controls. They are layered, cost-aware, privacy-preserving and free to run.

## Request path

```
browser ── Turnstile token ──▶ POST /api/takes
  1. feature flag            WEB_TAKES_ENABLED
  2. same-origin check       Origin host must equal this host
  3. input validation        zod body; X post URLs only; ≤ 3 unique posts
  4. bot check               Cloudflare Turnstile, verified server-side
                             (single-use token, action "make-take", expected hostname)
  5. pause switch            HYPECAST_PAUSED
  6. dedupe                  sha256(sorted post ids) + Pacific day → existing take (no cost)
  7. cost admission          today's X read budget must cover 2 reads per link
  8. quota                   admit_web_take(): all-or-nothing over four windows
  9. insert + kick worker    same queue and worker as mention takes; never replies on X
```

Steps 6 and 7 run before step 8 on purpose: a repeat submission or a day that is already out of budget costs the user nothing.

## Quota

| Rule | Bucket | Window | Default |
|---|---|---|---|
| `burst` | HMAC(ip) | 1 minute | 1 |
| `ip` | HMAC(ip) | Pacific day | 3 |
| `network` | HMAC(/24 or /48) | Pacific day | 8 |
| `global` | all | Pacific day | 20 |

- **All-or-nothing.** A request is admitted only if every rule has room. Then all rules are charged together. A rejection charges nothing, so hitting the burst limit does not burn the daily quota.
- **Atomic across instances.** `admit_web_take` (migration 009) takes one transaction-scoped advisory lock per `(bucket, window)`, always in sorted order. Two serverless instances racing for the last slot serialize on the same lock. The fixed order prevents deadlocks between requests that share buckets.
- **Network bucket.** Rotating addresses inside one /24 (IPv4) or /48 (IPv6) still hits one shared limit.
- **Retry-After.** Every 429 carries the seconds until the blocking window resets. Daily windows reset at midnight Pacific time, and that is computed with DST in mind.

## Privacy

No raw IP is stored. Buckets are `HMAC-SHA256(WEB_TAKE_SALT | day, ip)`, truncated. Because the day is part of the key, today's bucket cannot be linked to yesterday's. Rows expire with their window, and the function sweeps them.

The client IP comes from `x-vercel-forwarded-for`, then `x-real-ip`. Both are set by Vercel's edge and cannot be supplied by the client. The first hop of `x-forwarded-for` is only a fallback for other hosts.

## Merged threads

The worker reads each submitted post like a mention thread:

- A link that is deleted, protected or not English is dropped, and the take goes ahead with the rest.
- The 10-reply budget is shared across the threads.
- The script prompt receives the threads as labelled blocks.

Web takes are marked `origin: "web"`. The worker never sends an ack, ready or failure reply for them, and the held-reply sweep skips them.

## Tests

`tests/web-takes.test.ts`:

- **Link parsing:** variants of X post URLs, including rejected ones.
- **Privacy:** HMAC buckets rotate daily, and IPv4/IPv6 network grouping is correct.
- **Concurrency:** 50 parallel admits against a limit of 20 admit exactly 20. A rejection does not charge the other rules.
- **SQL:** `admit_web_take` runs in Postgres compiled to WASM (PGlite) and matches the local semantics, including "a rejected call charges nothing".
- **Turnstile verification:** missing token, duplicate token, wrong action, wrong hostname.
- **Route behaviour:** origin check, validation, 201 → reuse in any order (200), burst 429 with `Retry-After`, and the feature flag.
- **Daily limit:** resets at Pacific midnight, and a different network is unaffected.
- **Worker:** three links with one non-English link → one merged take with zero X replies.

## Setup

1. Apply `supabase/migrations/010_web_takes.sql`.
2. In Cloudflare (free), create a Turnstile widget for the site's hostnames. Set `NEXT_PUBLIC_TURNSTILE_SITE_KEY` and `TURNSTILE_SECRET_KEY` in Vercel.
3. Optionally set `WEB_TAKE_SALT`. It falls back to `CRON_SECRET`.
4. Set `WEB_TAKES_ENABLED=true`.

On the production deployment the endpoint refuses to run without Turnstile. Preview deployments rely on the quota alone, so they can be tested before the keys exist.

## Known limits and next steps

- The burst rule uses fixed minute windows, so two requests can land on either side of a minute boundary. A sliding-window log or GCRA would close that gap.
- Dedupe scans the takes table. That is fine at this volume; at scale, index `cached_text->>'webKey'`.
- Turnstile is the only defence against distributed bots on many networks. The global cap bounds cost even then.

## Review notes (Builder, 2026-12-04)

- The migration is `010_web_takes.sql`. `009_flash_stack.sql` (branch `builder/at-interaction`) lands first. They touch different tables, so the order does not matter for correctness.
- `admit_web_take` is `SECURITY DEFINER` with `search_path = public, pg_temp`. Execute is revoked from `public`, `anon` and `authenticated`, and granted to `service_role` only.
- The same-origin check now rejects a missing or unparsable `Origin` header. The expected host is the `Host` header.
- Turnstile: a successful response must carry `action = "make-take"` and a `hostname` equal to this host. There is no `localhost` exception (local dev uses the same host the page is served from).
- Web takes (pseudo-user `web`) no longer count toward `FLASH_MAX_USERS_PER_DAY`.

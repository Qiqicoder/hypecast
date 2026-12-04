# AGENTS.md

Guidance for Codex and other coding agents working in this repository.

## Ownership

- **Codex owns** UI, pages, and components: `app/**/page.tsx`, `app/layout.tsx`, `app/globals.css`, `app/error.tsx`, `app/opengraph-image.tsx`, `app/icon.svg`, and everything under `components/`.
- **Builder owns** the backend and pipeline: `lib/` and `app/api/`. Ask before changing those paths, including cron routes, X posting, audio storage, and secrets handling.
- Shared config at the repo root (`package.json`, `next.config.ts`, `middleware.ts`, `tsconfig.json`, Tailwind/ESLint) can be edited for UI work, but do not weaken auth in `middleware.ts`.

## Stack

- **Next.js 15** (App Router, TypeScript, Tailwind 4) on **Vercel**. Live site: https://hypecast-zeta.vercel.app. Deploys from `Qiqicoder/hypecast` `main`.
- **Supabase** (Postgres + Storage). Project data is server-side via the service role. Local demo can run without it, using JSON files under `HYPECAST_DATA_DIR` (default `/tmp/hypecast`).
- **Gemini** is the default script and TTS provider when `GEMINI_API_KEY` is set (script model + one multi-speaker TTS request). **OpenAI** is the fallback provider. Qwen and MiniMax TTS are configured stubs and are not called until those files are finished.
- **X API v2** with an app-only bearer for reads and OAuth 2.0 user tokens for @HypeCastAI replies.
- **pg_cron** + `pg_net` (or any external cron) hits the `/api/cron/*` routes about once a minute. Vercel Hobby cron is too slow for mentions.

## Directory map

```
app/                  App Router pages and API routes
  api/cron/           poll-mentions, flash-worker, daily-episodes, daily-publish
  api/admin/          daily publish + admin session (CRON_SECRET cookie)
  api/e/              public take JSON
  api/episodes/       daily/personal episode audio (supports ?v= version)
  api/jobs/           studio jobs
  e/[id]/             take page (queue, then player)
  d/[date]/           public daily episode
  u/[handle]/         personal page and dated / flash redirects
  stories/            editorial desk
  admin/              ops counters and daily desk
components/           UI, including the daily and take players
lib/
  flash/              mention ingest, caps, worker, take store
  daily/              public daily script, pending stages, swap, store
  x/                  X client, poll, replies, OAuth, cron auth
  script/             Gemini/OpenAI script generation and prompts
  tts/                speech providers and episode assembly
  audio/              WAV helpers and concat (ffmpeg or byte concat)
  stories/            desk feed and briefs
  jobs/               studio job + local/versioned audio store
  supabase.ts         server client, audio upload/download
  config.ts           provider and model selection
assets/tones/         short demo beeps for Fern, Sisyphus, and pauses (not BGM)
scripts/              x:oauth PKCE helper, story import
supabase/
  schema.sql          full schema for a new database
  migrations/         incremental SQL already applied in production (002–006)
tests/                tsx tests for the pipeline, flash store, daily, X flow
```

## Local setup, test, and build

```bash
npm install
cp .env.example .env.local
npm run dev
```

Open http://localhost:3000. The desk is at `/stories`. With no API keys the app stays in demo mode: a template script, tone audio, and fixture mentions from `lib/x/fixtures/mentions.json`.

```bash
npm test
npm run build
```

`npm run x:oauth` runs a localhost PKCE flow for a fresh bot token pair. `npm run import:stories -- ./stories.json` loads an editorial import onto the desk (separate from the mention bot). To walk the mention path locally, set `CRON_SECRET` and call the cron routes with that secret in a header, never a query string.

## Environment variable names

Names only. Values live in `.env.local` or Vercel, never in git. `.env.example` already lists defaults for models, caps, and public URLs.

### Providers and models

| Name | Purpose |
| --- | --- |
| `GEMINI_API_KEY` | Default script and TTS key. Empty falls through to OpenAI, then demo mode. |
| `LLM_PROVIDER` | `gemini` or `openai`. Defaults to Gemini when its key is set. |
| `TTS_PROVIDER` | `gemini`, `openai`, `qwen`, or `minimax`. Qwen and MiniMax are stubs. |
| `GEMINI_MODEL` | Script model. |
| `GEMINI_MODEL_FALLBACK` | Legacy single fallback script model name (see `lib/config.ts`). |
| `GEMINI_FALLBACK_MODELS` | Comma-separated script models tried after 429 or 503. |
| `GEMINI_TTS_MODEL` | Multi-speaker speech model. |
| `GEMINI_TTS_FALLBACK_MODEL` | TTS model used when the primary returns 429, 503, or is missing. |
| `GEMINI_TTS_VOICE_FERN` | Fern's Gemini voice (mira). Falls back to `GEMINI_TTS_VOICE_HOST`. |
| `GEMINI_TTS_VOICE_SISYPHUS` | Sisyphus's Gemini voice (ren). Falls back to `GEMINI_TTS_VOICE_SKEPTIC`. |
| `OPENAI_API_KEY` | Used when a provider is `openai`, or when no Gemini key is set. |
| `OPENAI_MODEL` | OpenAI chat/script model. |
| `OPENAI_BASE_URL` | OpenAI API origin. |
| `OPENAI_TTS_MODEL` | OpenAI speech model. |
| `OPENAI_TTS_VOICE_FERN` | Fern, when OpenAI speaks. Falls back to `OPENAI_TTS_VOICE_HOST`. |
| `OPENAI_TTS_VOICE_SISYPHUS` | Sisyphus, when OpenAI speaks. Falls back to `OPENAI_TTS_VOICE_SKEPTIC`. |
| `DASHSCOPE_API_KEY` | Reserved for Qwen3-TTS. |
| `DASHSCOPE_TTS_ENDPOINT` | Qwen TTS endpoint. |
| `QWEN_TTS_MODEL` | Qwen speech model name. |
| `QWEN_TTS_VOICE_FERN` | Qwen Fern voice. Falls back to `QWEN_TTS_VOICE_HOST`. |
| `QWEN_TTS_VOICE_SISYPHUS` | Qwen Sisyphus voice. Falls back to `QWEN_TTS_VOICE_SKEPTIC`. |
| `MINIMAX_API_KEY` | Reserved for MiniMax T2A. |
| `MINIMAX_TTS_ENDPOINT` | MiniMax TTS endpoint. |
| `MINIMAX_TTS_MODEL` | MiniMax speech model name. |
| `MINIMAX_TTS_VOICE_FERN` | MiniMax Fern voice. Falls back to `MINIMAX_TTS_VOICE_HOST`. |
| `MINIMAX_TTS_VOICE_SISYPHUS` | MiniMax Sisyphus voice. Falls back to `MINIMAX_TTS_VOICE_SKEPTIC`. |

### Supabase, URLs, and local store

| Name | Purpose |
| --- | --- |
| `SUPABASE_URL` | Postgres and Storage origin. Required for the live bot so jobs and tokens survive across instances. |
| `SUPABASE_SERVICE_ROLE_KEY` | Server-only service role. Never expose it to the browser. |
| `SUPABASE_AUDIO_BUCKET` | Private bucket for episode and take audio. |
| `APP_URL` | Public origin, no trailing slash. Written into X ack replies. |
| `NEXT_PUBLIC_APP_URL` | Optional public origin fallback used in `app/layout.tsx` metadata. |
| `HYPECAST_MOCK` | `1` forces template scripts and tones; `0` forbids demo mode. |
| `HYPECAST_DATA_DIR` | Local JSON/audio store when Supabase is unset. Defaults to `/tmp/hypecast`. |
| `FFMPEG_PATH` | Optional absolute ffmpeg path for pauses between lines. |
| `HYPECAST_DEMO_HANDLE` | Homepage demo episode handle (fixture user is `alice`). |
| `PERSONAL_EPISODE_LANGUAGE` | Ignored. Personal episodes are English only. |

### X bot

| Name | Purpose |
| --- | --- |
| `X_MOCK` | `1` forces fixture mentions and no network. On by default if the bearer is empty. |
| `X_API_BASE_URL` | X API origin. |
| `X_BEARER_TOKEN` | App-only bearer for mention and thread reads. |
| `X_BOT_USER_ID` | Numeric id of @HypeCastAI. |
| `X_CLIENT_ID` | OAuth 2.0 client id, used to refresh the user token. |
| `X_CLIENT_SECRET` | OAuth 2.0 client secret. |
| `X_ACCESS_TOKEN` | Initial user access token; seeds `x_bot_tokens` on first run. |
| `X_REFRESH_TOKEN` | Initial refresh token. X rotates it; the stored pair wins after that. |
| `X_OAUTH_PORT` | Local port for `npm run x:oauth`. |
| `X_REPLIES_ENABLED` | `false` logs a reply and does not post it. Default is to post. |
| `READY_REPLY_ENABLED` | `false` keeps the instant ack (R0) and skips the ready ping (R1). |
| `HYPECAST_PAUSED` | `true` stops reads and replies, keeps the queue, and shows a site banner. |

### Caps, cron, and alerts

Counts reset at midnight America/Los_Angeles.

| Name | Purpose |
| --- | --- |
| `CRON_SECRET` | Protects `/api/cron/*` and `/admin`. Header only (`Authorization: Bearer` or `x-cron-secret`). If unset, cron routes return 401. Also used as the admin cookie. |
| `FREE_FLASHES_PER_DAY` | Takes per account per Pacific day. |
| `FLASH_AUDIO_DAILY_CAP` | Global voiced takes per Pacific day. Past this, the take is transcript-only. |
| `DAILY_AUDIO_CAP` | Voiced public daily episodes per Pacific day. Separate from takes. |
| `X_REPLY_DAILY_CAP` | Global X replies per Pacific day. Ack and ready each count; only a successful post counts. |
| `X_READ_DAILY_CAP` | Read budget used for the 70% cap alert. |
| `FLASH_MAX_USERS_PER_DAY` | Distinct accounts that may start a take today. Others are logged and skipped. |
| `DAILY_PERSONAL_ENABLED` | `true` turns on next-morning personal episodes (`/api/cron/daily-episodes`). Off otherwise. |
| `DAILY_SCRIPT_FAIL` | Test hook that forces the daily script stage to fail. |
| `RESEND_API_KEY` | With `ALERT_EMAIL`, sends one cap-alert email. Otherwise the alert is stored for `/admin`. |
| `ALERT_EMAIL` | Cap-alert recipient. Both this and `RESEND_API_KEY` are required for email. |
| `NODE_ENV` | Standard Node environment. Used by the admin session cookie flags. |

## Key flows

### Mention take: poll → flash worker → `/e` page

1. **`/api/cron/poll-mentions`** (about every minute, GET or POST). Auth is `cronAuthorized`. Each run dwells about 45 seconds and rechecks every 15 seconds. `lib/x/poll.ts` reads new mentions, applies skip rules (not a reply, too young, no avatar, duplicate, quota, pause), and `lib/flash/ingest.ts` inserts a take when it should.
2. If a pass queues at least one take, the route kicks **`/api/cron/flash-worker`**. The worker also runs on its own cron schedule. `lib/flash/worker.ts` claims one job, writes the script, synthesizes audio when the daily voice cap allows, and stores the take.
3. As soon as the take exists, an **ack reply (R0)** links to `/e/<id>`. That page (`app/e/[id]/page.tsx`, data from `/api/e/[id]`) shows queue/status first and becomes the player when ready. A **ready reply (R1)** is sent when speech (or a transcript-only fallback) is done, unless `READY_REPLY_ENABLED=false`. `/u/<handle>/f/<id>` redirects to the take page.
4. Replies go through `lib/flash/replies.ts` and the caps in `lib/flash/limits.ts`. `X_REPLIES_ENABLED=false` logs and does not post. Failed, protected, deleted, or non-English threads get one reply and do not use a take.

This path does **not** post the public Daily episode to X.

### Public Daily: admin POST → pending stages → swap

1. **`POST /api/admin/daily`** (cron header or the admin cookie) calls `acceptDaily` in `lib/daily/publish.ts`. `"dryRun": true` returns the script and skips speech. `"overwrite": true` replaces that date. `"fallback": true` keeps the top stories by debate score. Live title, transcript, and audio are left in place.
2. The row is saved with `pendingStage` starting at `script` (or `tts` if a script was provided). Pending columns hold the replacement.
3. **`/api/cron/daily-publish`** (about every two minutes) claims the oldest pending row and runs **one** stage via `advanceDaily`:
   - `script` — Gemini writes the episode script and chapters, then moves to `tts`.
   - `tts` — synthesize, write a versioned audio object (`{id}-{version}.mp3`), set `pendingAudioUrl` to `/api/episodes/<id>/audio?v=<version>`, then move to `upload`.
   - `upload` — `swapPending` copies pending title, subtitle, script, chapters, stories, and audio URL onto the live columns, sets `status=ready`, and clears `pendingStage`.
   - On error, `pendingStage` becomes `failed` and the live episode is unchanged.
4. The public page is `/d/YYYY-MM-DD`. `/d` opens the latest ready episode. The homepage Daily entry reads the same store.

## Supabase tables and migrations

`supabase/schema.sql` is the full schema for a new database (tables + RLS enabled; the service role bypasses RLS). Incremental files already applied in production:

| Migration | What it added |
| --- | --- |
| `002_x_oauth2.sql` | `x_bot_tokens` (rotated access and refresh tokens). |
| `003_flashes.sql` | `flashes`, `alerts`. |
| `004_take_replies.sql` | `flash_usage`; ack/ready reply ids and `updated_at` on `flashes`. |
| `005_daily.sql` | `daily_episodes`. |
| `006_daily_pending.sql` | Pending columns on `daily_episodes` so a redo cannot blank the live row. |

Tables (also created in `schema.sql`):

- `stories`, `podcast_jobs` — editorial desk and studio jobs.
- `x_users`, `mentions`, `episodes`, `x_bot_state`, `x_bot_tokens` — X identities, mention log, personal dated episodes, poll cursor, bot tokens.
- `flashes`, `flash_usage`, `alerts` — takes, Pacific-day counters, cap alerts.
- `daily_episodes` — public daily episode, including `pending_*` columns for a safe swap.

When Supabase is configured it is the only store for takes, daily counters, the stop list, and mention dedupe. JSON files are for local demo mode. Do not schedule pg_cron from the migration files; that is configured in the Supabase dashboard.

Audio lives in the private `SUPABASE_AUDIO_BUCKET` bucket. Takes use `{id}.mp3`. Daily replacements use `{id}-{version}.mp3` and are served from `/api/episodes/[id]/audio?v=`.

## DO-NOT-TOUCH

Ask Builder before changing any of the following:

- **Migrations already applied** (`supabase/migrations/002_*.sql` through `006_*.sql`, and the corresponding live tables). Add a new forward migration if the schema must change; do not rewrite applied files.
- **Cron routes and their auth** (`app/api/cron/*`, `lib/x/cron.ts`). Secrets stay in headers, never in the query string. `CRON_SECRET` must remain required. Timing-safe compare stays.
- **X posting guardrails and caps** (`lib/flash/limits.ts`, `lib/flash/replies.ts`, `lib/x/*` client/post paths). Do not raise caps, auto-post, or bypass `X_REPLIES_ENABLED` / `HYPECAST_PAUSED`. The app must not post to X from the Daily admin route.
- **Audio storage and versioning** (`lib/supabase.ts` upload helpers, `lib/jobs/store.ts` versioned reads/writes, the pending-audio URL scheme, and the live-vs-pending swap). Never delete or overwrite the live object until a pending build has succeeded and swapped.
- **Secrets handling**. Do not commit `.env*`, tokens, or key material. Do not print `process.env` values, cron secrets, or service-role keys. Do not move `SUPABASE_SERVICE_ROLE_KEY` or X tokens into client components.

## License

AGPL-3.0. See `LICENSE` and `NOTICE`.
---

# HypeCast agent notes

Backend and pipeline notes. Page layout is owned separately. Do not restyle the player to change these.

## Swap the music

No code change. Upload MP3s to the Supabase Storage bucket `hypecast-audio` (override the bucket with `SUPABASE_AUDIO_BUCKET`):

- `music/intro.mp3` — bed before the open
- `music/sting.mp3` — short sting between voiced groups
- `music/outro.mp3` — bed after the last line

The next daily voice stage reads those objects. If an object is missing, the worker uses the committed placeholders `public/audio/intro.mp3`, `public/audio/sting.mp3`, and `public/audio/outro.mp3`. Licenses for the placeholders are in `MUSIC_LICENSES.md`. They are original CC0 sine beds.

Volume, ducking, and fade live in `config/podcast-format.json` under `mix`. Env overrides, without editing the file:

- `MIX_INTRO_GAIN` (default 0.22)
- `MIX_STING_GAIN` (default 0.35)
- `MIX_OUTRO_GAIN` (default 0.2)
- `MIX_DUCK` (default 0.85) — multiplied into each bed gain so the beds stay under the speech
- `MIX_FADE_MS` (default 40) — fade in and out on each bed

Speech is left at full level. Beds are bumpers, not a bed under the whole episode.

## Hosts, personalities, and length

One file: `config/podcast-format.json`. Env overrides win.

| Host | Speaker id | Default voice | Env |
| --- | --- | --- | --- |
| Fern — story, why it matters, clarifying or counter questions | `mira` | Schedar | `DAILY_HOST_FERN`, `GEMINI_TTS_VOICE_FERN`, `DAILY_HOST_FERN_PERSONALITY` (PRO / HOST names still work as fallbacks) |
| Sisyphus — technical, what's actually new, calm and measured | `ren` | Sadaltager | `DAILY_HOST_SISYPHUS`, `GEMINI_TTS_VOICE_SISYPHUS`, `DAILY_HOST_SISYPHUS_PERSONALITY` (CON / SKEPTIC names still work as fallbacks) |

Personalities in that file are copied into the daily and flash script prompts. Do not model the hosts as pro vs con. `pro_angle` / `con_angle` on a story are material only and are never assigned to a person. Catchphrases, at most once per host per episode: Sisyphus "Here's what's actually new." Fern "Here's why this matters." Do not use he or she in prompts or copy.

Word bounds, also in that file:

- Flash: 75–120 seconds. Validator `FLASH_WORDS_MIN`–`FLASH_WORDS_MAX` (180–320). Target 200–280.
- Daily: 8–10 minutes. Validator `DAILY_WORDS_MIN`–`DAILY_WORDS_MAX` (1100–1700). Target 1200–1500.

Scripts are English only. Word counts are English word counts.

## Voices

Gemini's prebuilt voices publish a style label, not a gender. The old pair was Kore (Firm) and Puck (Upbeat), which listeners hear as a female/male contrast. That mapping is dropped.

- Fern uses **Schedar**. Google's label is "Even", which fits an unhurried, logical storyteller.
- Sisyphus uses **Sadaltager**. Google's label is "Knowledgeable", which fits a calm, measured technical read.

The styles are distinct. Neither label is a gender. Both are official prebuilt names on `gemini-3.1-flash-tts-preview`. Change them with `GEMINI_TTS_VOICE_FERN` and `GEMINI_TTS_VOICE_SISYPHUS` (HOST / SKEPTIC still work as fallbacks).

TTS still addresses the model as `Host` and `Skeptic`. Those are the multi-speaker labels, not the names the audience hears.

## TTS calls

Do not voice line by line. Each call is one Gemini multi-speaker request (`speechConfig.multiSpeakerVoiceConfig`) over a whole segment.

- **Flash: 1 call** per take (`FLASH_TTS_MAX_CALLS`). A 180–320 word script fits in one request.
- **Daily: 1 call when the script fits in `TTS_MAX_CHUNK_CHARS` (4500).** A 1200–1500 word episode is longer than that, so the worker groups chapters into **2 or 3 calls, hard cap 4** (`DAILY_TTS_MAX_CALLS`). Stings sit between those groups, on chapter boundaries when the budget allows. A 4-story show is not seven separate calls.
- **Retries:** 429 and 503 sleep 5s, then 15s, then 30s, then the fallback TTS model (`GEMINI_TTS_FALLBACK_MODEL`). Every HTTP try counts toward `TTS_MAX_ATTEMPTS` (default 8) for the whole daily voice stage. A flash uses the same fallback path inside its single call, and `synthesizeGeminiEpisodeBudget` still stops at `FLASH_TTS_MAX_CALLS`.

Expected successful calls per episode: **1 for a flash, 2–3 for a full daily, never more than 4.** Worst case including retries is 8 HTTP attempts for a daily, then the stage fails and the cron can resume it. The live episode is not swapped until audio exists.

## Languages

English only. Scripts, audio, and transcripts are English. A `lang: "zh"` on `POST /api/admin/daily` is ignored and still produces English, including the CTA: `Reply @HypeCastAI under any thread.`

Flash: only an English thread gets a take. Chinese and other non-English threads get the T4 `non_english` reply.

Cover art fields `cover_hook`, `cover_motif` and `cover_image_url` (nullable PNG cover URL) are documented in `docs/cover-art-style.md` and returned by `GET /api/episodes/:id` and `GET /api/e/:id`. The v4 cover renderer (bright blend, charcoal Roboto Serif ExtraBold 800 title, cut-paper motif; `lib/cover/v4-renderer.ts`) is registered on the seam in `lib/cover/renderer.ts` by the daily publish path and stores `{id}-cover.png` (1600×1600), `{id}-thumb.png` (400×400) and `{id}-og.png` (1200×630). `cover_motif` uses Ziying's enum: launch, debate, agents, compute, open, policy, research, business.

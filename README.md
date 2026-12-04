# HypeCast

HypeCast turns an X thread into a short two-host podcast. Sisyphus explains what is actually new. Fern tells the story and why it matters. Every claim in the transcript links to the post it came from.

Designed and built by [Ziying Qi](https://ziyingqi.framer.website/). [X](https://x.com/ziying_qi).

## How it works

Reply or quote-post [@HypeCastAI](https://x.com/HypeCastAI) under a thread.

1. A poll sees the mention. It does not reply yet.
2. A worker claims one take, reads the root post and up to ten replies, and writes a 75–120 second conversation. Sisyphus explains what is actually new. Fern tells the story and why it matters.
3. As soon as the take exists, one reply links to `/e/<id>`. The same page shows the queue, then becomes the player. A second reply lands when it is ready. `/u/<handle>/f/<id>` redirects there.

A free account gets 3 takes a day. The count resets at midnight Pacific Time. The 3rd reply says so when the line still fits. A 4th mention that day gets one limit reply, then silence until tomorrow. A bare @ with no thread gets one explanation, ever. `stop` gets one reply and then silence. A duplicate thread points at the take already made. A failed, protected, deleted, or non-English thread gets one reply and does not use a take.

There is no signup. The page is the X account that mentioned the bot. The next-morning personal episode stays off unless `DAILY_PERSONAL_ENABLED=true`. Dated episodes that already exist stay at `/u/<handle>/<date>`.

The homepage says you can get a short take minutes after you reply @HypeCastAI. The studio still accepts a pasted story or a link and builds an English episode on the spot. Scripts, audio, and transcripts are English only. Finished audio is labeled as an AI-generated voice. The product name on the page is HypeCast. The bot is @HypeCastAI. A take is a take. The interface does not say flash.

## Stack

Next.js 15 (App Router, TypeScript, Tailwind), Supabase (Postgres and Storage), Google Gemini on the free tier (`gemini-3.5-flash-lite` for the script, `gemini-3.1-flash-tts-preview` for both voices in one request), with OpenAI as the other provider (`gpt-4o-mini` and `gpt-4o-mini-tts`), the X API v2 with OAuth 2.0 user tokens, and Vercel.

Gemini is the default when `GEMINI_API_KEY` is set. Otherwise the app uses OpenAI. `gpt-4o-mini-tts` retires on 2027-01-06. `gpt-4o-mini` retires on 2027-01-14. Model names are environment variables.

## Local setup

```bash
npm install
cp .env.example .env.local
npm run dev
```

Open [http://localhost:3000](http://localhost:3000). The desk is at `/stories`. With no API keys the app stays in demo mode: a template script, tone audio, and fixture mentions from `lib/x/fixtures/mentions.json`.

```bash
npm test
npm run build
```

To walk the mention path locally, set `CRON_SECRET` and call the cron routes below. `npm run x:oauth` runs a localhost PKCE flow if you need a fresh bot token pair. `npm run import:stories -- ./stories.json` loads an editorial X import onto the desk. That import is separate from the mention bot.

## Environment

Required on Vercel for the live bot. Leave the X and OpenAI values empty for local demo mode.

| Variable | Required | Role |
| --- | --- | --- |
| `GEMINI_API_KEY` | Live speech | Default script and voice provider. Empty falls through to OpenAI, then demo mode. |
| `OPENAI_API_KEY` | Live speech | Used when Gemini is unset, or when a provider is set to `openai`. |
| `SUPABASE_URL` | Live bot | Postgres and Storage. Jobs, episodes, and rotated X tokens survive across instances. |
| `SUPABASE_SERVICE_ROLE_KEY` | Live bot | Server only. Never expose it to the browser. |
| `APP_URL` | Live bot | Public origin, no trailing slash. Written into the ack. |
| `CRON_SECRET` | Live bot | Protects the cron routes. |
| `X_BEARER_TOKEN` | Live bot | App-only bearer for mention and thread reads. |
| `X_BOT_USER_ID` | Live bot | Numeric id of @HypeCastAI. |
| `X_CLIENT_ID` | Live bot | OAuth 2.0 client id. Used to refresh the user token. |
| `X_CLIENT_SECRET` | Live bot | OAuth 2.0 client secret. |
| `X_ACCESS_TOKEN` | Live bot | Initial user access token. Seeds `x_bot_tokens` on first run. |
| `X_REFRESH_TOKEN` | Live bot | Initial refresh token. X rotates it. The stored pair replaces this. |

Optional. Defaults are in `.env.example`.

| Variable | Default | Role |
| --- | --- | --- |
| `LLM_PROVIDER` | `gemini` if `GEMINI_API_KEY` is set, else `openai` | `gemini` or `openai`. |
| `TTS_PROVIDER` | same rule as `LLM_PROVIDER` | `gemini`, `openai`, `qwen`, or `minimax`. Qwen and MiniMax are stubs. |
| `GEMINI_MODEL` | `gemini-3.5-flash-lite` | Script model. `gemini-3.5-flash` was returning 503. |
| `GEMINI_FALLBACK_MODELS` | `gemini-2.5-flash` | Tried after the primary model returns 429 or 503 three times. |
| `GEMINI_TTS_MODEL` | `gemini-3.1-flash-tts-preview` | Multi-speaker speech. Falls back to `gemini-2.5-flash-preview-tts` on 429, 503, or a missing model. |
| `FREE_FLASHES_PER_DAY` | `3` | Takes per account. Resets at midnight Pacific. |
| `FLASH_AUDIO_DAILY_CAP` | `8` | Global voiced takes per Pacific day. Past this, the take is transcript-only. |
| `DAILY_AUDIO_CAP` | `2` | Voiced public daily episodes per Pacific day. Separate from takes. Past this, the pending stage fails and the live episode stays. |
| `DAILY_HOST_FERN` | `Fern` | Display name for speaker id `mira`. `DAILY_HOST_PRO` is still read as a fallback. |
| `DAILY_HOST_SISYPHUS` | `Sisyphus` | Display name for speaker id `ren`. `DAILY_HOST_CON` is still read as a fallback. |
| `X_REPLY_DAILY_CAP` | `60` | Global replies per Pacific day. An ack and a ready reply each count. Only a successful post counts. |
| `READY_REPLY_ENABLED` | on | `false` keeps the instant reply and skips the ready ping. |
| `X_READ_DAILY_CAP` | `100` | Read budget used for the 70% alert. |
| `FLASH_MAX_USERS_PER_DAY` | `5` | Distinct accounts that can start a take today. Others are logged and skipped. |
| `X_REPLIES_ENABLED` | `true` | `false` logs the reply and does not post it. |
| `HYPECAST_PAUSED` | unset | `true` stops reads and replies, keeps the queue, and shows a site banner. |
| `AT_INTERACTION_V2` | on | `false` / `0` / `off` restores the pre-12/4 mention behavior: keywords are ignored (every mention under a post is an instant take), no stack writes, and the legacy R0/R1/T2/T3/D1/S1 reply texts (without host names). Read per request; on Vercel change the variable and redeploy the same commit. |
| `INTENT_CLASSIFIER_MODEL` | `grok-4-fast-non-reasoning` | xAI model for the one-call mention intent/lens classifier (spec 08). Without `XAI_API_KEY`, Gemini is used; if the call fails, the deterministic fallback applies (shortcut, else take_now / help, lens none). |
| `DAILY_PERSONAL_ENABLED` | unset | `true` turns the next-morning personal episode back on. |
| `RESEND_API_KEY` | unset | With `ALERT_EMAIL`, sends one cap email. Otherwise the alert is stored for `/admin`. |
| `GEMINI_TTS_VOICE_FERN` | `Schedar` | Fern (`mira`). Even, gender-neutral. `GEMINI_TTS_VOICE_HOST` is still read as a fallback. |
| `GEMINI_TTS_VOICE_SISYPHUS` | `Sadaltager` | Sisyphus (`ren`). Knowledgeable, gender-neutral. `GEMINI_TTS_VOICE_SKEPTIC` is still read as a fallback. |
| `OPENAI_MODEL` | `gpt-4o-mini` | Chat model. |
| `OPENAI_BASE_URL` | `https://api.openai.com/v1` | API origin. |
| `OPENAI_TTS_MODEL` | `gpt-4o-mini-tts` | Speech model. |
| `OPENAI_TTS_VOICE_FERN` | `coral` | Fern, when OpenAI speaks. `OPENAI_TTS_VOICE_HOST` is still read as a fallback. |
| `OPENAI_TTS_VOICE_SISYPHUS` | `ash` | Sisyphus, when OpenAI speaks. `OPENAI_TTS_VOICE_SKEPTIC` is still read as a fallback. |
| `SUPABASE_AUDIO_BUCKET` | `hypecast-audio` | Private bucket for MP3s. |
| `HYPECAST_DEMO_HANDLE` | `alice` | Homepage demo episode. |
| `PERSONAL_EPISODE_LANGUAGE` | `en` | Ignored. Episodes built from X are English only. |
| `X_API_BASE_URL` | `https://api.x.com` | X API origin. |
| `X_MOCK` | on, if no bearer token | `1` forces the fixture. Leave unset in production. |
| `HYPECAST_MOCK` | on, if neither Gemini nor OpenAI key is set | `1` forces template scripts and tones. |
| `HYPECAST_DATA_DIR` | `/tmp/hypecast` | Local store when Supabase is unset. |
| `FFMPEG_PATH` | `ffmpeg` on `PATH` | Inserts pauses. Without it, MP3s are concatenated as bytes. |
| `DASHSCOPE_API_KEY` and `QWEN_TTS_*` | | Reserved for Qwen3-TTS. |
| `MINIMAX_API_KEY` and `MINIMAX_TTS_*` | | Reserved for MiniMax. |

User access tokens expire in about two hours. Before expiry, and once after a 401, the app posts to `https://api.x.com/2/oauth2/token` with `grant_type=refresh_token` and HTTP Basic auth (`X_CLIENT_ID`:`X_CLIENT_SECRET`). Both the new access token and the rotated refresh token are saved. Apply `supabase/migrations/002_x_oauth2.sql` before the first live reply, `supabase/migrations/003_flashes.sql` before the first take, `supabase/migrations/004_take_replies.sql` before the two-reply flow, and `supabase/migrations/005_daily.sql` before the first public daily episode. When Supabase is configured it is the only store for takes, daily counters, the stop list, and mention dedupe. The JSON files are for local demo mode. A new database can run `supabase/schema.sql` instead. The claim function in that migration is the production lock. Local demo mode uses a JSON file.

## Cron

Both routes accept GET and POST.

- `/api/cron/poll-mentions` every minute. Each run also rechecks every 15 seconds for about 45 seconds, and starts the worker as soon as it inserts a take.
- `/api/cron/flash-worker` every minute
- `/api/cron/daily-episodes` once a day, only if `DAILY_PERSONAL_ENABLED=true`

`CRON_SECRET` is a header, not a query parameter. If it is unset, both routes return 401. Send either of these:

```bash
curl -H "Authorization: Bearer $CRON_SECRET" https://YOUR_APP/api/cron/poll-mentions
curl -H "x-cron-secret: $CRON_SECRET" https://YOUR_APP/api/cron/daily-episodes
```

To build one person's episode immediately, including threads queued today, pass the handle as a query parameter. The secret stays in the header.

```bash
curl -H "Authorization: Bearer $CRON_SECRET" \
  "https://YOUR_APP/api/cron/daily-episodes?handle=ziying_qi&includeToday=1"
```

Vercel Hobby cron runs once a day, which is too slow for mentions and takes. Use Supabase `pg_cron` with `pg_net`, or any external cron, once a minute. Set a spending limit on the X app and the Gemini account before `X_MOCK` is turned off.

```sql
select cron.schedule(
  'hypecast-flash-worker',
  '* * * * *',
  $$ select net.http_get(
    url := 'https://YOUR_APP/api/cron/flash-worker',
    headers := jsonb_build_object('Authorization', 'Bearer YOUR_CRON_SECRET')
  ); $$
);
```

`/api/admin/daily` publishes one public episode for a date. It does not post to X. `"dryRun": true` returns the script and skips speech. `"overwrite": true` replaces that date. `"fallback": true` keeps the top 4 by debate score. `/d` opens the latest episode, and `/admin/daily` lists the submitted stories.

```bash
curl -X POST https://YOUR_APP/api/admin/daily \
  -H "Authorization: Bearer $CRON_SECRET" \
  -H "Content-Type: application/json" \
  -d '{"date":"2026-12-02","dryRun":true,"stories":[{"title":"Dots go global","why_today":"Plus rollout this morning.","pro":"A default-on assistant can finish work before you ask.","con":"Enabled by default is the permission fight.","story_score":80.6,"primary_source_url":"https://openai.com/index/bringing-dots-to-more-people-in-chatgpt/"},{"title":"Open weights","why_today":"The weights shipped.","pro":"Anyone can check the model.","con":"Open weights are not an open eval.","story_score":70,"primary_source_url":"https://example.com/weights"}]}'
```

`/admin` shows today's reply, read, and audio counts plus cap alerts. It asks for `CRON_SECRET` once and stores it in an httpOnly cookie. The secret is not accepted in the query string. An alert is written at 70% of the reply cap or the read cap, once per day. Email goes out only when `RESEND_API_KEY` and `ALERT_EMAIL` are both set.

## Deploy

The app is a Next.js project. On Vercel, use the Next.js preset, the repository root, `npm install`, and `npm run build` (`next build --turbopack`). No custom output directory. ffmpeg is not on the default image. Gemini audio is WAV and does not need it. OpenAI pauses between lines are omitted and the MP3 still plays. `/tmp` is local to one instance. Use Supabase before you expect a job or a refreshed X token to survive the next request.

## License and credits

HypeCast is licensed under the GNU Affero General Public License v3.0. See `LICENSE` and `NOTICE`.

The pipeline shape comes from [hacker-podcast](https://github.com/miantiao-me/hacker-podcast) by miantiao-me (AGPL-3.0): collect, write a script, synthesize each line, concatenate, publish. This project reimplements that flow for Next.js and Vercel.

Dialogue patterns come from [podcastfy](https://github.com/souzatharsis/podcastfy) by Tharsis Souza and [open-notebooklm](https://github.com/gabrielchua/open-notebooklm) by Gabriel Chua, both Apache-2.0. The prompt in `lib/script/prompts.ts` was written for HypeCast. It follows those patterns. It does not copy their prompt text.

Qwen3-TTS and MiniMax are stubbed. Scripts, audio, and transcripts are English only. There is no Stripe, Sign in with X, DMs, likes, or bookmarks.

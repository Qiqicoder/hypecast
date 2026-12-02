# HypeCast

HypeCast turns an X thread into a short two-host podcast. Mira makes the case. Ren pushes back. Every claim in the transcript links to the post it came from.

Designed and built by [Ziying Qi](https://ziyingqi.framer.website/). [X](https://x.com/ziying_qi).

## How it works

Reply or quote-post [@HypeCastAI](https://x.com/HypeCastAI) under a thread.

1. A poll sees the mention and sends one template ack. No model writes that reply. It names how many threads are queued and links to your page.
2. The next day, a job collects yesterday's queue for your account: the root post and up to ten replies.
3. Mira and Ren record a both-sides episode. It is published at `/u/<handle>`. A dated copy lives at `/u/<handle>/<date>`.

There is no signup. The page is the X account that mentioned the bot. Say `stop` in a reply to pause. A free account can queue three threads a day. Accounts younger than 30 days, or without a profile photo, are skipped.

The homepage plays a daily hot-topics demo above the studio, for the handle in `HYPECAST_DEMO_HANDLE`. The studio still accepts a pasted story or a link and builds an English or Chinese episode on the spot. The EN / 中文 control switches generated copy. The rest of the interface stays in English. Finished audio is labeled as an AI-generated voice.

## Stack

Next.js 15 (App Router, TypeScript, Tailwind), Supabase (Postgres and Storage), Google Gemini on the free tier (`gemini-3.5-flash` for the script, `gemini-3.8-flash-tts` for both voices in one request), with OpenAI as the other provider (`gpt-4o-mini` and `gpt-4o-mini-tts`), the X API v2 with OAuth 2.0 user tokens, and Vercel.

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
| `GEMINI_MODEL` | `gemini-3.5-flash` | Script model. Unavailable models fall back to `gemini-3.5-flash-lite`. |
| `GEMINI_TTS_MODEL` | `gemini-3.8-flash-tts` | Multi-speaker speech. Falls back to `gemini-3.8-flash-lite-tts`. |
| `GEMINI_TTS_VOICE_HOST` | `Kore` | Mira. |
| `GEMINI_TTS_VOICE_SKEPTIC` | `Puck` | Ren. |
| `OPENAI_MODEL` | `gpt-4o-mini` | Chat model. |
| `OPENAI_BASE_URL` | `https://api.openai.com/v1` | API origin. |
| `OPENAI_TTS_MODEL` | `gpt-4o-mini-tts` | Speech model. |
| `OPENAI_TTS_VOICE_HOST` | `coral` | Mira, when OpenAI speaks. |
| `OPENAI_TTS_VOICE_SKEPTIC` | `ash` | Ren, when OpenAI speaks. |
| `SUPABASE_AUDIO_BUCKET` | `hypecast-audio` | Private bucket for MP3s. |
| `HYPECAST_DEMO_HANDLE` | `alice` | Homepage demo episode. |
| `PERSONAL_EPISODE_LANGUAGE` | `en` | Language of episodes built from X. `en` or `zh`. |
| `X_API_BASE_URL` | `https://api.x.com` | X API origin. |
| `X_MOCK` | on, if no bearer token | `1` forces the fixture. Leave unset in production. |
| `HYPECAST_MOCK` | on, if neither Gemini nor OpenAI key is set | `1` forces template scripts and tones. |
| `HYPECAST_DATA_DIR` | `/tmp/hypecast` | Local store when Supabase is unset. |
| `FFMPEG_PATH` | `ffmpeg` on `PATH` | Inserts pauses. Without it, MP3s are concatenated as bytes. |
| `DASHSCOPE_API_KEY` and `QWEN_TTS_*` | | Reserved for Qwen3-TTS. |
| `MINIMAX_API_KEY` and `MINIMAX_TTS_*` | | Reserved for MiniMax. |

User access tokens expire in about two hours. Before expiry, and once after a 401, the app posts to `https://api.x.com/2/oauth2/token` with `grant_type=refresh_token` and HTTP Basic auth (`X_CLIENT_ID`:`X_CLIENT_SECRET`). Both the new access token and the rotated refresh token are saved. Apply `supabase/migrations/002_x_oauth2.sql` before the first live reply. A new database can run `supabase/schema.sql` instead.

## Cron

Both routes accept GET and POST.

- `/api/cron/poll-mentions` every 2–5 minutes
- `/api/cron/daily-episodes` once a day, after midnight UTC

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

Vercel Hobby cron runs once a day, which covers the episode job and not the mention poll. Use Supabase `pg_cron` with `pg_net`, or any external cron, for the 2–5 minute poll. Set a spending limit on the X app and the OpenAI account before `X_MOCK` is turned off.

## Deploy

The app is a Next.js project. On Vercel, use the Next.js preset, the repository root, `npm install`, and `npm run build` (`next build --turbopack`). No custom output directory. ffmpeg is not on the default image. Gemini audio is WAV and does not need it. OpenAI pauses between lines are omitted and the MP3 still plays. `/tmp` is local to one instance. Use Supabase before you expect a job or a refreshed X token to survive the next request.

## License and credits

HypeCast is licensed under the GNU Affero General Public License v3.0. See `LICENSE` and `NOTICE`.

The pipeline shape comes from [hacker-podcast](https://github.com/miantiao-me/hacker-podcast) by miantiao-me (AGPL-3.0): collect, write a script, synthesize each line, concatenate, publish. This project reimplements that flow for Next.js and Vercel.

Dialogue patterns come from [podcastfy](https://github.com/souzatharsis/podcastfy) by Tharsis Souza and [open-notebooklm](https://github.com/gabrielchua/open-notebooklm) by Gabriel Chua, both Apache-2.0. The prompt in `lib/script/prompts.ts` was written for HypeCast. It follows those patterns. It does not copy their prompt text.

Qwen3-TTS and MiniMax are stubbed so a later Chinese voice can replace OpenAI. The studio can still generate Chinese with the current OpenAI voices. There is no Stripe, Sign in with X, DMs, likes, or bookmarks.

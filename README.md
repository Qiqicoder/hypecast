# HypeCast

HypeCast turns one AI news story into a short two-host podcast. Mira hosts. Ren pushes back. You can generate the episode in English or Chinese, read the transcript, and play or download the MP3.

It is a portfolio studio by Ziying Qi. The interface copy is English. The EN / 中文 control switches generated content: episode language, transcript, and the briefs on the desk.

## What works

Milestone 1 runs end to end:

1. Paste a title plus the story, or paste a URL.
2. Pick English or Chinese.
3. The app creates a job and returns immediately.
4. The page polls. The job moves through scripting, voicing, and ready.
5. The transcript appears as soon as the script exists. The MP3 plays in the browser, with a download.
6. Finished audio is labeled as an AI-generated voice.

Without `OPENAI_API_KEY`, the same path runs in demo mode. The script is a template that still names the story, and the audio is a pair of tones so the player works. Set `HYPECAST_MOCK=1` to force that mode.

Milestone 2 is scaffolded:

- Today's desk shows story cards with a brief, the case for, the case against, a source link, and **Make it a podcast**.
- A Hacker News collector and an RSS collector fill the desk. If they come back short, editorial sample cards fill the rest.
- An X source accepts a JSON import. It does not scrape X. A local Agent-Reach process can post to `POST /api/stories/import` or run `npm run import:stories -- ./stories.json`.
- `supabase/schema.sql` defines `stories`, `podcast_jobs`, and a `podcasts` view of finished episodes.

## Run it

```bash
npm install
cp .env.example .env.local
npm run dev
```

Open [http://localhost:3000](http://localhost:3000). The desk is at `/stories`.

```bash
npm test          # mocked pipeline, no API key required
npm run build
npm run import:stories -- ./stories.json
```

An X import file looks like this:

```json
{
  "source": "x",
  "stories": [
    {
      "title": "A lab thread on evals",
      "text": "One chart, no failed runs.",
      "url": "https://x.com/example/status/1",
      "author": "ada"
    }
  ]
}
```

## Environment

| Variable | Role |
| --- | --- |
| `OPENAI_API_KEY` | Script generation, and OpenAI speech. Empty means demo mode. |
| `OPENAI_MODEL` | Chat model. Default `gpt-4o-mini`. |
| `OPENAI_BASE_URL` | Default `https://api.openai.com/v1`. |
| `TTS_PROVIDER` | `openai` (implemented), `qwen`, or `minimax` (stubs). |
| `OPENAI_TTS_MODEL` | Default `gpt-4o-mini-tts`. |
| `OPENAI_TTS_VOICE_HOST` | Mira. Default `coral`. |
| `OPENAI_TTS_VOICE_SKEPTIC` | Ren. Default `ash`. |
| `DASHSCOPE_API_KEY` | Reserved for Qwen3-TTS. |
| `MINIMAX_API_KEY` | Reserved for MiniMax. |
| `SUPABASE_URL` | Optional. With the service role key, jobs and stories are mirrored. |
| `SUPABASE_SERVICE_ROLE_KEY` | Server only. Never expose it to the browser. |
| `SUPABASE_AUDIO_BUCKET` | Default `hypecast-audio`. |
| `HYPECAST_MOCK` | `1` forces demo mode. `0` refuses it. |
| `HYPECAST_DATA_DIR` | Local store. Default is `/tmp/hypecast`. |
| `FFMPEG_PATH` | Optional. Otherwise `ffmpeg` on `PATH` is used to insert pauses. |

Qwen and MiniMax request bodies live in `lib/tts/qwen.ts` and `lib/tts/minimax.ts`. Selecting them fails with a clear error until those functions are finished. That is deliberate: Chinese voices can replace OpenAI later without changing the job runner.

## Architecture

```mermaid
flowchart LR
  studio["Studio UI"] -->|POST /api/jobs| api["Job API"]
  api --> store["File store or Supabase"]
  api -->|after and poll| runner["advanceJob"]
  runner --> script["OpenAI script"]
  runner --> tts["TTS provider"]
  tts --> openai["OpenAI TTS"]
  tts --> qwen["Qwen3-TTS stub"]
  tts --> minimax["MiniMax stub"]
  runner --> stitch["ffmpeg or MP3 concat"]
  stitch --> audio["Episode MP3"]
  studio -->|GET /api/jobs/id| api
  studio -->|audio element| audio

  desk["Today's desk"] --> collectors["Collectors"]
  collectors --> hn["Hacker News"]
  collectors --> rss["RSS"]
  collectors --> x["X JSON import"]
```

Generation does not sit inside one long HTTP request. `POST /api/jobs` stores the job and schedules `advanceJob` with Next.js `after()`. The browser polls `GET /api/jobs/:id`, and that request continues the job for a short budget if nobody else holds the lock. Each spoken line is saved, so a poll can resume mid-episode.

`advanceJob` in `lib/jobs/process.ts` is the seam for a durable runner. Inngest or Trigger.dev would call it once per step instead of the poll loop:

```ts
await step.run("script", () => advanceJob(id, { phase: "script", budgetMs: 50_000 }))
let job = await getJob(id)
while (job?.status === "voicing") {
  job = await step.run(`voice-${job.voicedLines}`, () =>
    advanceJob(id, { phase: "voice", budgetMs: 20_000 }),
  )
}
```

On Vercel, set the route `maxDuration` to match your plan. Script generation is one model call. Voicing is chunked so a single invocation stays bounded. Supabase is the durable store when the env vars are set. Without them, jobs and MP3s live under `/tmp/hypecast` (or `HYPECAST_DATA_DIR`). The dev server reads audio back through `/api/jobs/:id/audio`.

Pauses between lines are inserted with ffmpeg when it is on `PATH`. If it is not, segments are concatenated as MP3 bytes. The demo tones were encoded with the same frame format so that fallback still plays.

## Deploy

The app is a Next.js App Router project and can deploy to Vercel.

1. Set the env vars above. `OPENAI_API_KEY` is the one that leaves demo mode.
2. Run `supabase/schema.sql` if you want Postgres and Storage. Create a private bucket named `hypecast-audio`.
3. ffmpeg is not on Vercel's default image. Install is not required: byte concat still produces an MP3, without the short pauses. A custom build with ffmpeg, or `FFMPEG_PATH`, adds the pauses.
4. `/tmp` on Vercel is local to one instance. Use Supabase before you expect jobs to survive across instances.
5. A daily desk can be a Vercel Cron hitting `GET /api/stories?refresh=1`. That route is ready. The cron entry is not added yet.

## Credits and license

HypeCast is licensed under the GNU Affero General Public License v3.0. See `LICENSE` and `NOTICE`.

The pipeline shape comes from [hacker-podcast](https://github.com/miantiao-me/hacker-podcast) by miantiao-me, which is also AGPL-3.0: collect the day's tech stories, write a script, synthesize each line, concatenate, publish. This repo reimplements that flow for Next.js and Vercel rather than shipping the Cloudflare worker.

Two-host dialogue patterns come from:

- [podcastfy](https://github.com/souzatharsis/podcastfy) by Tharsis Souza, Apache-2.0. A summarizer and a questioner, a welcome and a goodbye, short turns for speech, and a required challenge.
- [open-notebooklm](https://github.com/gabrielchua/open-notebooklm) by Gabriel Chua, Apache-2.0. A JSON script, the host opens and closes, spoken line length, and a takeaway in the ending.

The prompt in `lib/script/prompts.ts` was written for HypeCast. It follows those patterns. It does not copy their prompt text.

## Gaps

- Qwen3-TTS and MiniMax are configured and not implemented. OpenAI `gpt-4o-mini-tts` is the voice that actually speaks. It is usable in Chinese and not the best Chinese voice. That is why the other two providers are stubbed.
- Demo mode does not call a model. The template is shorter than the 4–6 minutes the live prompt asks for.
- Live desk cards use a written brief template. The six sample cards are editorial. Neither path calls the model to write pros and cons. A later pass can add that beside `templateCard`.
- There is no public RSS feed for finished episodes yet.
- There is no scheduled daily run until a cron hits the stories route.
- Article fetching is a direct HTML read with a private-network block. It is not a full reader. Paste the text when a page refuses.
- The X collector only stores what you import.

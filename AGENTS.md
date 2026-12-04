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

| Role | Speaker id | Default name | Default voice | Env |
| --- | --- | --- | --- | --- |
| Pro, makes the case | `mira` | Fern | Schedar | `DAILY_HOST_PRO`, `GEMINI_TTS_VOICE_HOST`, `DAILY_HOST_PRO_PERSONALITY` |
| Con, pushes back | `ren` | Sisyphus | Sadaltager | `DAILY_HOST_CON`, `GEMINI_TTS_VOICE_SKEPTIC`, `DAILY_HOST_CON_PERSONALITY` |

Personalities in that file are copied into the daily and flash script prompts. Fern is unhurried, logical, and the stronger storyteller. Sisyphus knows AI and tech deeply and stays calm.

Word bounds, also in that file:

- Flash: 75–120 seconds. Validator `FLASH_WORDS_MIN`–`FLASH_WORDS_MAX` (180–320). Target 200–280.
- Daily: 8–10 minutes. Validator `DAILY_WORDS_MIN`–`DAILY_WORDS_MAX` (1100–1700). Target 1200–1500.

Chinese counts each Han character as one word, so the same numbers apply to `lang: "zh"`.

## Voices

Gemini's prebuilt voices publish a style label, not a gender. The old pair was Kore (Firm) and Puck (Upbeat), which listeners hear as a female/male contrast. That mapping is dropped.

- Fern uses **Schedar**. Google's label is "Even", which fits an unhurried, logical storyteller.
- Sisyphus uses **Sadaltager**. Google's label is "Knowledgeable", which fits a calm, technical pushback.

The styles are distinct. Neither label is a gender. Both are official prebuilt names on `gemini-3.1-flash-tts-preview`. Change them with `GEMINI_TTS_VOICE_HOST` and `GEMINI_TTS_VOICE_SKEPTIC`.

TTS still addresses the model as `Host` and `Skeptic`. Those are the multi-speaker labels, not the names the audience hears.

## TTS calls

Do not voice line by line. Each call is one Gemini multi-speaker request (`speechConfig.multiSpeakerVoiceConfig`) over a whole segment.

- **Flash: 1 call** per take (`FLASH_TTS_MAX_CALLS`). A 180–320 word script fits in one request.
- **Daily: 1 call when the script fits in `TTS_MAX_CHUNK_CHARS` (4500).** A 1200–1500 word episode is longer than that, so the worker groups chapters into **2 or 3 calls, hard cap 4** (`DAILY_TTS_MAX_CALLS`). Stings sit between those groups, on chapter boundaries when the budget allows. A 4-story show is not seven separate calls.
- **Retries:** 429 and 503 sleep 5s, then 15s, then 30s, then the fallback TTS model (`GEMINI_TTS_FALLBACK_MODEL`). Every HTTP try counts toward `TTS_MAX_ATTEMPTS` (default 8) for the whole daily voice stage. A flash uses the same fallback path inside its single call, and `synthesizeGeminiEpisodeBudget` still stops at `FLASH_TTS_MAX_CALLS`.

Expected successful calls per episode: **1 for a flash, 2–3 for a full daily, never more than 4.** Worst case including retries is 8 HTTP attempts for a daily, then the stage fails and the cron can resume it. The live episode is not swapped until audio exists.

## Languages

Daily: `lang: "en"` or `lang: "zh"` on `POST /api/admin/daily`. Chinese CTA: `想做一期自己的，在任意帖子下回复 @HypeCastAI。`

Flash: an English thread and a Chinese thread both get a take. Other languages get the T4 `non_english` reply.

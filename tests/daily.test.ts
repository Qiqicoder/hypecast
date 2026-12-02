import assert from "node:assert/strict"
import { mkdtempSync } from "node:fs"
import { tmpdir } from "node:os"
import path from "node:path"
import { createElement } from "react"
import { renderToStaticMarkup } from "react-dom/server"
import test from "node:test"
import { DailyHome } from "../components/daily-home"
import { POST } from "../app/api/admin/daily/route"
import { composeDailyScript, dailyOgTitle, wordCount } from "../lib/daily/script"
import { processDailyEpisode } from "../lib/daily/publish"
import { getDailyByDate } from "../lib/daily/store"
import { synthesizeGeminiEpisodeBudget } from "../lib/tts/gemini"
import type { Script } from "../lib/types"

process.env.X_MOCK = "1"
process.env.HYPECAST_MOCK = "1"
process.env.CRON_SECRET = "test-secret"
process.env.APP_URL = "http://localhost:3000"
process.env.HYPECAST_DATA_DIR = mkdtempSync(path.join(tmpdir(), "hypecast-daily-"))
delete process.env.HYPECAST_PAUSED
delete process.env.DAILY_AUDIO_CAP

const stories = [
  {
    title: "OpenAI brings Dots to ChatGPT Plus worldwide",
    why_today: "Official Plus rollout this morning.",
    pro: "A default-on assistant can finish work before you ask.",
    con: "Enabled by default is the permission fight.",
    story_score: 80.6,
    debate_worthiness: 70,
    est_minutes: 1.5,
    engagement: "X 13,168 likes",
    primary_source_url: "https://openai.com/index/bringing-dots-to-more-people-in-chatgpt/",
  },
  {
    title: "Amazon ships open weights",
    why_today: "The weights are public.",
    pro: "Anyone can check the model.",
    con: "Open weights are not an open eval.",
    story_score: 74,
    debate_worthiness: 88,
    primary_source_url: "https://example.com/weights",
    supporting_urls: ["https://example.com/weights-note"],
  },
]

test("daily script, publish, caps, and the homepage card", async () => {
  const composed = composeDailyScript(
    [
      {
        title: stories[1]!.title,
        summary: "",
        debate: "",
        whyToday: stories[1]!.why_today,
        pro: stories[1]!.pro,
        con: stories[1]!.con,
        engagement: "",
        storyScore: 74,
        debateWorthiness: 88,
        estMinutes: 1.5,
        urls: ["https://example.com/weights", "https://example.com/weights-note"],
      },
      {
        title: stories[0]!.title,
        summary: "",
        debate: "",
        whyToday: stories[0]!.why_today,
        pro: stories[0]!.pro,
        con: stories[0]!.con,
        engagement: "X 13,168 likes",
        storyScore: 80.6,
        debateWorthiness: 70,
        estMinutes: 1.5,
        urls: ["https://openai.com/index/bringing-dots-to-more-people-in-chatgpt/"],
      },
    ],
    "2026-12-02",
  )
  assert.ok(composed.title.length <= 60)
  assert.equal(composed.title.includes("2026"), false)
  assert.match(composed.subtitle, /HypeCast Daily · December 2, 2026/)
  assert.match(dailyOgTitle(composed.title, "2026-12-02"), /— HypeCast Daily, Dec 2/)
  assert.ok(wordCount(composed.script) <= 1200)
  assert.equal(composed.script.lines.at(-1)?.text, "Reply @HypeCastAI under any thread.")
  assert.deepEqual(
    composed.chapters.map((chapter) => chapter.label),
    ["Open", "Amazon ships open weights", "OpenAI brings Dots to ChatGPT Plus worldwide", "What connects these", "Outro"],
  )
  const sourced = composed.script.lines.filter((line) => line.sourceUrl)
  assert.ok(sourced.length >= 4)
  for (const line of sourced) {
    assert.ok(line.sourceUrl === "https://example.com/weights" || line.sourceUrl?.includes("openai.com"))
  }

  const denied = await POST(new Request("http://localhost/api/admin/daily", { method: "POST", body: "{}" }))
  assert.equal(denied.status, 401)

  const dry = await post({ date: "2026-12-02", dryRun: true, stories })
  assert.equal(dry.status, 200)
  const dryBody = await dry.json()
  assert.equal(dryBody.dryRun, true)
  assert.equal(dryBody.script.lines.at(-1).text, "Reply @HypeCastAI under any thread.")
  assert.equal(await getDailyByDate("2026-12-02"), null)

  const queued = await post({ date: "2026-12-02", stories })
  assert.equal(queued.status, 200)
  const body = await queued.json()
  assert.equal(body.status, "queued")
  const ready = await processDailyEpisode(body.id)
  assert.equal(ready?.status, "ready")
  assert.equal(ready?.transcriptOnly, false)
  assert.match(ready?.audioUrl ?? "", /\/api\/episodes\//)

  const again = await post({ date: "2026-12-02", stories })
  const againBody = await again.json()
  assert.equal(againBody.id, body.id)
  assert.equal(againBody.status, "ready")

  process.env.DAILY_AUDIO_CAP = "0"
  const capped = await post({ date: "2026-12-03", overwrite: false, stories })
  const cappedBody = await capped.json()
  const textOnly = await processDailyEpisode(cappedBody.id)
  delete process.env.DAILY_AUDIO_CAP
  assert.equal(textOnly?.transcriptOnly, true)
  assert.equal(textOnly?.audioUrl, null)
  assert.equal(textOnly?.status, "ready")

  process.env.HYPECAST_PAUSED = "true"
  const paused = await post({ date: "2026-12-04", stories })
  delete process.env.HYPECAST_PAUSED
  assert.equal(paused.status, 423)

  const html = renderToStaticMarkup(createElement(DailyHome, { episode: ready! }))
  assert.match(html, /Today on HypeCast/)
  assert.match(html, /\/d\/2026-12-02/)
})

test("daily speech starts as one call and stops at four", async () => {
  const previous = process.env.GEMINI_API_KEY
  process.env.GEMINI_API_KEY = "test-key"
  let calls = 0
  const script: Script = {
    title: "Daily",
    language: "en",
    lines: [
      { speaker: "mira", text: "Hype opens." },
      { speaker: "ren", text: "Hold on answers." },
      { speaker: "mira", text: "Hype closes." },
    ],
  }
  const fetchImpl = async () => {
    calls += 1
    if (calls === 1) return new Response("payload too long", { status: 400 })
    return new Response(
      JSON.stringify({
        candidates: [{ content: { parts: [{ inlineData: { mimeType: "audio/L16;rate=24000", data: Buffer.from([1, 2]).toString("base64") } }] } }],
      }),
      { status: 200 },
    )
  }
  const audio = await synthesizeGeminiEpisodeBudget(script, 4, fetchImpl as typeof fetch)
  if (previous === undefined) delete process.env.GEMINI_API_KEY
  else process.env.GEMINI_API_KEY = previous
  assert.ok(calls >= 2 && calls <= 4)
  assert.ok(audio.length > 40)
})

function post(body: unknown) {
  return POST(
    new Request("http://localhost/api/admin/daily", {
      method: "POST",
      headers: { Authorization: "Bearer test-secret", "Content-Type": "application/json" },
      body: JSON.stringify(body),
    }),
  )
}

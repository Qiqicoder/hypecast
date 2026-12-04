import assert from "node:assert/strict"
import { mkdtempSync } from "node:fs"
import { tmpdir } from "node:os"
import path from "node:path"
import { createElement } from "react"
import { renderToStaticMarkup } from "react-dom/server"
import test from "node:test"
import { Home } from "../components/hc/home"
import { toHome } from "../components/hc/home-data"
import { POST } from "../app/api/admin/daily/route"
import { podcastFormat } from "../lib/format"
import { generateDailyScript, validateDraft } from "../lib/daily/generate"
import { dailyOgTitle, wordCount } from "../lib/daily/script"
import { extractMainText } from "../lib/fetch-article"
import { advanceDaily, processDailyEpisode } from "../lib/daily/publish"
import { getDaily, getDailyByDate, saveDaily } from "../lib/daily/store"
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
  const composed = await generateDailyScript(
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
  assert.match(composed.subtitle, /HypeCast Daily · Dec 2, 2026 · 2 stories/)
  assert.match(dailyOgTitle(composed.title, "2026-12-02"), /— HypeCast Daily, Dec 2/)
  // v2 bounds: 1100-1700 words. The mock script is short, so check the validator enforces the band.
  const band = podcastFormat().lengths.daily
  assert.equal(band.minWords, 1100)
  assert.equal(band.maxWords, 1700)
  const short = validateDraft(composed, [], "en")
  assert.match(short ?? "", /Under 1100/)
  assert.equal(composed.script.lines[0]?.speaker, "ren")
  assert.equal(composed.script.lines[1]?.speaker, "mira")
  assert.ok(composed.script.coverHook)
  assert.ok(composed.script.coverMotif)
  assert.equal(composed.script.lines.some((line) => /there are \d+ stories|today's lead is|13,168 likes/i.test(line.text)), false)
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
  assert.match(ready?.audioUrl ?? "", /\/api\/episodes\/.+\/audio\?v=/)
  const liveUrl = ready?.audioUrl
  const liveTitle = ready?.title
  process.env.DAILY_SCRIPT_FAIL = "1"
  const overwrite = await post({ date: "2026-12-02", overwrite: true, stories })
  assert.equal(overwrite.status, 200)
  const broken = await processDailyEpisode((await overwrite.json()).id)
  delete process.env.DAILY_SCRIPT_FAIL
  assert.equal(broken?.status, "ready")
  assert.equal(broken?.audioUrl, liveUrl)
  assert.equal(broken?.title, liveTitle)
  assert.equal(broken?.pendingStage, "failed")
  assert.match(broken?.pendingError ?? "", /script failed/)

  const again = await post({ date: "2026-12-02", stories })
  const againBody = await again.json()
  assert.equal(againBody.id, body.id)
  assert.equal(againBody.status, "ready")

  process.env.DAILY_AUDIO_CAP = "0"
  const capped = await post({ date: "2026-12-03", stories })
  const cappedBody = await capped.json()
  const held = await processDailyEpisode(cappedBody.id)
  delete process.env.DAILY_AUDIO_CAP
  assert.equal(held?.status, "queued")
  assert.equal(held?.audioUrl, null)
  assert.equal(held?.pendingStage, "failed")
  assert.match(held?.pendingError ?? "", /audio cap/)

  process.env.HYPECAST_PAUSED = "true"
  const paused = await post({ date: "2026-12-04", stories })
  delete process.env.HYPECAST_PAUSED
  assert.equal(paused.status, 423)

  const html = renderToStaticMarkup(createElement(Home, { latest: toHome(ready!), archive: [], notice: null }))
  assert.match(html, /Latest episode/)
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

test("page chrome is stripped before it can reach the model", () => {
  const text = extractMainText(
    `<html><body><nav>01 How are Claude users doing?</nav><article><p>${"Claude users who reflect on hard conversations report a small lift in how they feel afterward. ".repeat(3)}</p><aside class="related">Related articles Introducing a way to reflect on chats. View more</aside></article></body></html>`,
  )
  assert.match(text, /Claude users who reflect/)
  assert.equal(/related articles|view more|01 How are/i.test(text), false)
  assert.ok(text.length <= 1500)
})

test("a bad Gemini draft is rejected and the retry is kept", async () => {
  const dots = "https://openai.com/index/bringing-dots-to-more-people-in-chatgpt/"
  const weights = "https://example.com/weights"
  let calls = 0
  const fetchImpl = async (input: string) => {
    calls += 1
    assert.match(String(input), /gemini-3\.5-flash-lite:generateContent/)
    const body = calls === 1 ? badDraft(dots) : goodDraft(dots, weights)
    return new Response(JSON.stringify({ candidates: [{ content: { parts: [{ text: JSON.stringify(body) }] } }] }), { status: 200 })
  }
  const episode = await generateDailyScript(
    [
      {
        title: "Amazon ships open weights",
        summary: "The weights are public.",
        debate: "",
        whyToday: "The weights are public.",
        pro: "Anyone can check the model.",
        con: "Open weights are not an open eval.",
        engagement: "X 13,168 likes",
        storyScore: 74,
        debateWorthiness: 88,
        estMinutes: 1.5,
        urls: [weights],
      },
      {
        title: "OpenAI brings Dots to ChatGPT Plus worldwide",
        summary: "Plus rollout this morning.",
        debate: "",
        whyToday: "Plus rollout this morning.",
        pro: "A default-on assistant can finish work before you ask.",
        con: "Enabled by default is the permission fight.",
        engagement: "",
        storyScore: 80.6,
        debateWorthiness: 70,
        estMinutes: 1.5,
        urls: [dots],
      },
    ],
    "2026-12-02",
    { fetchImpl: fetchImpl as typeof fetch, skipFetch: true },
  )
  assert.equal(calls, 2)
  assert.ok(episode.title.length <= 60)
  assert.equal(episode.title.endsWith("…"), false)
  assert.match(episode.subtitle, /HypeCast Daily · Dec 2, 2026 · 2 stories/)
  assert.equal(episode.script.lines.at(-1)?.text, "Reply @HypeCastAI under any thread.")
  assert.ok(wordCount(episode.script) >= 1100 && wordCount(episode.script) <= 1700)
  assert.equal(episode.script.lines.every((line) => line.sourceUrl === dots || line.sourceUrl === weights), true)
  assert.equal(/there are \d+ stories|today's lead is/i.test(episode.script.lines.map((line) => line.text).join(" ")), false)
})

function badDraft(url: string) {
  return {
    title: "Today's lead is Anthropic studies how Claude use tracks wellbeing, Dots to…",
    lines: [
      { speaker: "mira", text: "Today's lead is Anthropic studies how Claude use tracks wellbeing.", sourceUrl: url, chapter: "open" },
      { speaker: "mira", text: "There are 4 stories today.", sourceUrl: url, chapter: "open" },
      { speaker: "ren", text: "1,352 likes in about five hours.", sourceUrl: url, chapter: "open" },
    ],
  }
}

function goodDraft(dots: string, weights: string) {
  const line = (speaker: "mira" | "ren", text: string, sourceUrl: string, chapter: string) => ({ speaker, text, sourceUrl, chapter })
  const words = (count: number) => Array.from({ length: count }, () => "word").join(" ")
  const lines = [
    line("mira", words(40), weights, "open"),
    line("ren", words(40), weights, "open"),
    line("mira", words(30), weights, "open"),
  ]
  for (let i = 0; i < 8; i += 1) {
    lines.push(line(i % 2 === 0 ? "mira" : "ren", words(70), weights, "story-0"))
  }
  for (let i = 0; i < 8; i += 1) {
    lines.push(line(i % 2 === 0 ? "mira" : "ren", words(70), dots, "story-1"))
  }
  lines.push(line("mira", words(20), weights, "connect"))
  lines.push(line("ren", words(20), weights, "connect"))
  lines.push(line("mira", "Reply @HypeCastAI under any thread.", weights, "outro"))
  return { title: "Open weights and always-on assistants", lines }
}

test("a stale daily claim is picked up and a supplied script skips Gemini", async () => {
  const queued = await post({ date: "2026-12-06", stories })
  const body = await queued.json()
  const row = await getDaily(body.id)
  assert.ok(row)
  row.pendingClaimedAt = new Date(Date.now() - 10 * 60 * 1000).toISOString()
  await saveDaily(row)
  const moved = await advanceDaily(body.id)
  assert.equal(moved?.pendingStage, "tts")
  assert.equal(moved?.title, "")

  const source = stories[0]!.primary_source_url!
  const sentence = (speaker: "mira" | "ren", count: number) => ({
    speaker,
    text: Array.from({ length: count }, () => "source").join(" "),
    sourceUrl: source,
  })
  const lines = [
    ...Array.from({ length: 12 }, (_, index) => sentence(index % 2 === 0 ? "mira" : "ren", 100)),
    { speaker: "mira" as const, text: "Reply @HypeCastAI under any thread.", sourceUrl: source },
  ]
  const approved = await post({
    date: "2026-12-07",
    stories,
    script: { title: "Approved open weights", lines },
  })
  const approvedBody = await approved.json()
  assert.equal(approvedBody.pendingStage, "tts")
  const voiced = await processDailyEpisode(approvedBody.id)
  assert.equal(voiced?.status, "ready")
  assert.equal(voiced?.title, "Approved open weights")
  assert.match(voiced?.audioUrl ?? "", /\?v=/)
  assert.equal(voiced?.script?.lines.some((line) => line.text.startsWith("source source")), true)
})

test("script 503s fall through to the next Gemini model", async () => {
  const dots = "https://openai.com/index/bringing-dots-to-more-people-in-chatgpt/"
  const weights = "https://example.com/weights"
  let calls = 0
  const fetchImpl = async (input: string) => {
    calls += 1
    if (calls < 4) return new Response("overloaded", { status: 503 })
    assert.match(String(input), /gemini-2\.5-flash:generateContent/)
    return new Response(
      JSON.stringify({ candidates: [{ content: { parts: [{ text: JSON.stringify(goodDraft(dots, weights)) }] } }] }),
      { status: 200 },
    )
  }
  const episode = await generateDailyScript(
    [
      {
        title: "Amazon ships open weights",
        summary: "The weights are public.",
        debate: "",
        whyToday: "The weights are public.",
        pro: "Anyone can check the model.",
        con: "Open weights are not an open eval.",
        engagement: "",
        storyScore: 74,
        debateWorthiness: 88,
        estMinutes: 1.5,
        urls: [weights],
      },
      {
        title: "OpenAI brings Dots to ChatGPT Plus worldwide",
        summary: "Plus rollout this morning.",
        debate: "",
        whyToday: "Plus rollout this morning.",
        pro: "A default-on assistant can finish work before you ask.",
        con: "Enabled by default is the permission fight.",
        engagement: "",
        storyScore: 80.6,
        debateWorthiness: 70,
        estMinutes: 1.5,
        urls: [dots],
      },
    ],
    "2026-12-02",
    { fetchImpl: fetchImpl as typeof fetch, skipFetch: true, sleep: async () => undefined },
  )
  assert.equal(calls, 4)
  assert.equal(episode.script.lines.at(-1)?.text, "Reply @HypeCastAI under any thread.")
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

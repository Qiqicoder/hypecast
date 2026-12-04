import assert from "node:assert/strict"
import { mkdtempSync } from "node:fs"
import { tmpdir } from "node:os"
import path from "node:path"
import test from "node:test"
import { POST } from "../app/api/admin/daily/route"
import { generateDailyScript } from "../lib/daily/generate"
import { processDailyEpisode } from "../lib/daily/publish"
import { dailyCta } from "../lib/daily/script"
import { getDailyByDate, getDailyBySlug, getLatestReadyDaily } from "../lib/daily/store"

process.env.X_MOCK = "1"
process.env.HYPECAST_MOCK = "1"
process.env.CRON_SECRET = "test-secret"
process.env.APP_URL = "http://localhost:3000"
process.env.HYPECAST_DATA_DIR = mkdtempSync(path.join(tmpdir(), "hypecast-sample-"))
delete process.env.HYPECAST_PAUSED
delete process.env.DAILY_AUDIO_CAP
delete process.env.DAILY_SCRIPT_FAIL

const stories = [
  {
    title: "OpenAI brings Dots to ChatGPT Plus worldwide",
    why_today: "Official Plus rollout this morning.",
    pro: "A default-on assistant can finish work before you ask.",
    con: "Enabled by default is the permission fight.",
    story_score: 80.6,
    debate_worthiness: 70,
    est_minutes: 1.5,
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
  },
]

test("a sample stays off the live date and the homepage, and zh requests come out in English", async () => {
  const zh = await generateDailyScript(
    [
      {
        title: stories[1]!.title,
        summary: "Weights are public.",
        debate: "Open weights are not an open eval.",
        whyToday: stories[1]!.why_today,
        pro: stories[1]!.pro!,
        con: stories[1]!.con!,
        engagement: "",
        storyScore: 74,
        debateWorthiness: 88,
        estMinutes: 1.5,
        urls: ["https://example.com/weights"],
      },
      {
        title: stories[0]!.title,
        summary: "Plus rollout.",
        debate: "Enabled by default is the permission fight.",
        whyToday: stories[0]!.why_today,
        pro: stories[0]!.pro!,
        con: stories[0]!.con!,
        engagement: "",
        storyScore: 80.6,
        debateWorthiness: 70,
        estMinutes: 1.5,
        urls: ["https://openai.com/index/bringing-dots-to-more-people-in-chatgpt/"],
      },
    ],
    "2026-12-03",
    { lang: "zh" },
  )
  // Output is English only: a zh request is ignored.
  assert.equal(zh.script.language, "en")
  assert.equal(zh.script.lines.at(-1)?.text, dailyCta("en"))
  assert.match(zh.script.lines[0]?.text ?? "", /Sisyphus/)
  assert.match(zh.script.lines[1]?.text ?? "", /Fern/)
  assert.ok(zh.script.coverHook)
  assert.ok(zh.script.coverMotif)

  const live = await post({ date: "2026-12-03", stories })
  const liveBody = await live.json()
  await processDailyEpisode(liveBody.id)

  const queued = await post({ date: "2026-12-03", lang: "zh", sample: true, slug: "sample-2026-12-03-requested-zh", stories })
  assert.equal(queued.status, 200)
  const body = await queued.json()
  assert.equal(body.sample, true)
  assert.equal(body.url, "http://localhost:3000/d/sample-2026-12-03-requested-zh")
  const ready = await processDailyEpisode(body.id)
  assert.equal(ready?.status, "ready")
  assert.equal(ready?.isSample, true)
  assert.equal(ready?.lang, "en")
  assert.equal(ready?.script?.lines.at(-1)?.text, dailyCta("en"))
  assert.equal(ready?.coverUrl, `/api/episodes/${body.id}/cover`)
  assert.ok((ready?.durationSeconds ?? 0) > 0)
  assert.equal((await getDailyByDate("2026-12-03"))?.id, liveBody.id)
  const homepage = await getLatestReadyDaily()
  assert.equal(homepage?.id, liveBody.id)
  assert.equal(homepage?.isSample, false)
  assert.equal((await getDailyBySlug("sample-2026-12-03-requested-zh"))?.id, body.id)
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

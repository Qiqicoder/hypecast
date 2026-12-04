import assert from "node:assert/strict"
import { mkdtempSync } from "node:fs"
import { tmpdir } from "node:os"
import path from "node:path"
import test from "node:test"
import { byteConcat } from "../lib/audio/concat"
import { isAiRelated } from "../lib/collectors/ai"
import { parseFeed } from "../lib/collectors/rss"
import { ingestXStories, readImportedStories } from "../lib/collectors/x"
import { articleTextFromHtml, assertPublicHttpUrl } from "../lib/fetch-article"
import { advanceJob, createJob } from "../lib/jobs/process"
import { readEpisodeAudio } from "../lib/jobs/store"
import { buildMockScript } from "../lib/script/mock"
import { parseScript } from "../lib/script/parse"
import { systemPrompt } from "../lib/script/prompts"
import { loadTone } from "../lib/tts/tones"
import { synthesizeQwen } from "../lib/tts/qwen"
import { synthesizeMinimax } from "../lib/tts/minimax"

process.env.HYPECAST_MOCK = "1"
process.env.HYPECAST_DATA_DIR = mkdtempSync(path.join(tmpdir(), "hypecast-test-"))

test("mock pipeline writes a playable English MP3, even if zh is requested", async () => {
  for (const language of ["en", "zh"] as const) {
    const created = await createJob({
      title: "CellGemma aims at cancer-therapy search",
      text: "DeepMind described CellGemma as a model that proposes biological leads for cancer therapies. It is a hypothesis generator, not a clinical result, and the launch note is thin on failed runs.",
      language,
      url: "https://deepmind.google/models/gemma/cellgemma/",
    })
    assert.equal(created.status, "queued")
    assert.equal(created.mock, true)
    assert.equal(created.language, "en")

    const ready = await advanceJob(created.id, { budgetMs: 60_000 })
    assert.equal(ready.status, "ready", ready.error)
    assert.ok(ready.script)
    assert.equal(ready.script.language, "en")
    assert.equal(ready.script.lines[0]?.speaker, "ren")
    assert.equal(ready.script.lines.at(-1)?.speaker, "mira")
    assert.ok(ready.script.lines.some((line) => line.speaker === "mira"))
    assert.ok(ready.script.lines.some((line) => line.text.includes("CellGemma")))
    assert.equal(/[\u4e00-\u9fff]/.test(ready.script.lines.map((line) => line.text).join("")), false)
    assert.ok(ready.script.coverHook)
    assert.equal(ready.script.coverMotif, "launch")
    assert.equal(ready.progress, 100)
    assert.equal(ready.audioUrl, `/api/jobs/${created.id}/audio`)

    const audio = await readEpisodeAudio(created.id)
    assert.ok(audio)
    assert.ok(audio.length > 4_000)
    const header = audio.subarray(0, 3).toString("utf8")
    assert.ok(audio[0] === 0xff || header === "ID3")
  }
})

test("script phase stops before voicing when asked", async () => {
  const created = await createJob({
    title: "Org design, not another model",
    text: "The bottleneck is who may change a process and who owns the failure after the demo, not which model is currently fashionable.",
    language: "en",
  })
  const scripted = await advanceJob(created.id, { phase: "script", budgetMs: 20_000 })
  assert.equal(scripted.status, "voicing")
  assert.equal(scripted.voicedLines, 0)
  assert.ok(scripted.script && scripted.script.lines.length >= 8)
})

test("parseScript accepts fenced JSON and speaker aliases", () => {
  const script = parseScript(
    "```json\n" +
      JSON.stringify({
        title: "Alias check",
        language: "en",
        lines: [
          { speaker: "Host", text: "Welcome to HypeCast." },
          { speaker: "skeptic", text: "Show me the number." },
          { speaker: "Person1", text: "The source is one post." },
          { speaker: "Person2", text: "Then it is a claim, not a result." },
          { speaker: "mira", text: "Who is worse off if we believe it?" },
          { speaker: "ren", text: "Anyone who cannot check the work." },
          { speaker: "fern", text: "That is the smaller version." },
          { speaker: "mira", text: "See you next time." },
        ],
      }) +
      "\n```",
    "en",
  )
  assert.deepEqual(script.lines.map((line) => line.speaker), [
    "mira",
    "ren",
    "mira",
    "ren",
    "mira",
    "ren",
    "mira",
    "mira",
  ])
})

test("parseScript rejects a monologue", () => {
  assert.throws(() =>
    parseScript(
      JSON.stringify({
        title: "Nope",
        lines: Array.from({ length: 8 }, () => ({ speaker: "mira", text: "Only Mira." })),
      }),
      "en",
    ),
  )
})

test("system prompt keeps the two-host contract", () => {
  const prompt = systemPrompt("zh")
  assert.match(prompt, /mira/)
  assert.match(prompt, /ren/)
  assert.match(prompt, /JSON/)
  assert.match(prompt, /Sisyphus/)
  assert.match(prompt, /Fern/)
  assert.match(prompt, /English/)
  assert.match(prompt, /Do not describe either host with he or she/)
  assert.equal(/Simplified Chinese/.test(prompt), false)
})

test("mock script names the story", () => {
  const script = buildMockScript({
    title: "Amazon Ergo",
    text: "Amazon introduced Ergo as a fast open-weights model with a cost story attached.",
    language: "en",
  })
  assert.ok(script.lines.some((line) => line.text.includes("Amazon Ergo")))
})

test("AI filter keeps model news and drops a CI post", () => {
  assert.equal(isAiRelated("Gemini 4 Live and Gemini 4 Live Translate"), true)
  assert.equal(isAiRelated("CellGemma – Model built to help accelerate discovery"), true)
  assert.equal(isAiRelated("The end of freelance web development", "", "https://example.com/ai-and-me"), true)
  assert.equal(isAiRelated("Subminute CI"), false)
  assert.equal(isAiRelated("Zig gets improved float parser"), false)
})

test("RSS parser keeps AI items", () => {
  const stories = parseFeed(
    `<?xml version="1.0"?>
    <rss><channel>
      <item><title>Gemini 4 Live ships</title><link>https://example.com/gemini</link><description>Voice stays on.</description></item>
      <item><title>Subminute CI</title><link>https://example.com/ci</link><description>Builds are faster.</description></item>
    </channel></rss>`,
    "https://example.com/feed",
  )
  assert.equal(stories.length, 1)
  assert.equal(stories[0]?.title, "Gemini 4 Live ships")
})

test("article text keeps a space between adjacent elements", () => {
  const { text } = articleTextFromHtml(
    "<html><body><article><span>E4B</span><span>New</span><p>Built on the Gemma architecture. It proposes leads for labs.</p></article></body></html>",
  )
  assert.match(text, /E4B New/)
  assert.match(text, /Built on the Gemma architecture/)
})

test("private URLs are refused", async () => {
  await assert.rejects(() => assertPublicHttpUrl("http://127.0.0.1/latest"), /not allowed/)
  await assert.rejects(() => assertPublicHttpUrl("http://169.254.169.254/"), /not allowed/)
  await assert.rejects(() => assertPublicHttpUrl("http://localhost/secret"), /not allowed/)
  await assert.rejects(() => assertPublicHttpUrl("not a url"), /not a valid URL/)
})

test("X import round-trips", async () => {
  const imported = await ingestXStories([
    {
      title: "A lab thread on evals",
      text: "The thread shows one chart and no failed runs.",
      url: "https://x.com/example/status/1",
      author: "ada",
    },
  ])
  assert.equal(imported.length, 1)
  assert.equal(imported[0]?.source, "x")
  const stored = await readImportedStories()
  assert.ok(stored.some((story) => story.title === "A lab thread on evals"))
})

test("Qwen and MiniMax stay stubbed", async () => {
  process.env.DASHSCOPE_API_KEY = "test-key"
  process.env.MINIMAX_API_KEY = "test-key"
  await assert.rejects(() => synthesizeQwen("hello", "mira"), /stubbed/)
  await assert.rejects(() => synthesizeMinimax("hello", "ren"), /stubbed/)
  delete process.env.DASHSCOPE_API_KEY
  delete process.env.MINIMAX_API_KEY
  await assert.rejects(() => synthesizeQwen("hello", "mira"), /DASHSCOPE_API_KEY/)
  await assert.rejects(() => synthesizeMinimax("hello", "ren"), /MINIMAX_API_KEY/)
})

test("byte concat keeps a frame sync and inserts the pause", async () => {
  const mira = await loadTone("mira")
  const pause = await loadTone("pause")
  const joined = byteConcat([mira, mira], pause)
  assert.equal(joined[0], 0xff)
  assert.equal(joined.length, mira.length * 2 + pause.length)
})

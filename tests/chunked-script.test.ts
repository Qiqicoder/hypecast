import assert from "node:assert/strict"
import { mkdtempSync } from "node:fs"
import { tmpdir } from "node:os"
import path from "node:path"
import test from "node:test"
import { advanceScriptBuild, readBuild, withBuild, type ScriptBuildState } from "../lib/daily/chunked-script"
import { wordCount } from "../lib/daily/script"
import type { DailyStory } from "../lib/daily/types"

process.env.HYPECAST_DATA_DIR = mkdtempSync(path.join(tmpdir(), "hypecast-chunked-"))

const weights = "https://example.com/weights"
const dots = "https://openai.com/index/dots/"

const stories: DailyStory[] = [
  { title: "Amazon ships open weights", summary: "Weights are public.", debate: "", whyToday: "Today.", pro: "Check it.", con: "Not an eval.", engagement: "", storyScore: 74, debateWorthiness: 88, estMinutes: 1.5, urls: [weights] },
  { title: "OpenAI brings Dots to ChatGPT Plus", summary: "Plus rollout.", debate: "", whyToday: "Today.", pro: "Helpful.", con: "Permissions.", engagement: "", storyScore: 80, debateWorthiness: 70, estMinutes: 1.5, urls: [dots] },
]

const words = (count: number, url: string, speaker: "mira" | "ren") => ({
  speaker,
  text: Array.from({ length: count }, () => "word").join(" "),
  sourceUrl: url,
})

function chapterLines(chapterId: string) {
  const url = chapterId === "story-1" ? dots : weights
  if (chapterId === "outro") {
    return [words(30, url, "mira"), { speaker: "mira", text: "Reply @HypeCastAI under any thread.", sourceUrl: url }]
  }
  const count = chapterId === "open" ? 60 : chapterId === "connect" ? 50 : 150
  return [words(count, url, "mira"), words(count, url, "ren"), words(count, url, "mira"), words(count, url, "ren")]
}

function fakeGemini(options: { timeoutOnChapter?: string } = {}) {
  const seen: string[] = []
  const fetchImpl = async (_input: string, init?: RequestInit) => {
    const body = JSON.parse(String(init?.body)) as { systemInstruction: { parts: { text: string }[] } }
    const system = body.systemInstruction.parts[0]!.text
    const chapter = /Chapter "([^"]+)"/.exec(system)?.[1]
    seen.push(chapter ?? "outline")
    if (chapter && chapter === options.timeoutOnChapter) {
      throw new DOMException("The operation was aborted due to timeout", "TimeoutError")
    }
    const payload = chapter
      ? { lines: chapterLines(chapter) }
      : { title: "Open weights and always-on assistants", chapters: [] }
    return new Response(JSON.stringify({ candidates: [{ content: { parts: [{ text: JSON.stringify(payload) }] } }] }), { status: 200 })
  }
  return { fetchImpl: fetchImpl as typeof fetch, seen }
}

test("script builds as outline plus one call per chapter, persisting progress between ticks", async () => {
  const gemini = fakeGemini()
  let saved: ScriptBuildState | null = null
  const ticks: number[] = []
  for (let tick = 0; tick < 5; tick += 1) {
    const result = await advanceScriptBuild(saved, stories, "2026-12-03", { fetchImpl: gemini.fetchImpl, maxCalls: 2 })
    assert.equal(result.error, undefined)
    // Round-trip through the stored pending_script shape.
    const stored = JSON.parse(JSON.stringify(withBuild(result.build, "en")))
    saved = readBuild(stored)
    ticks.push(gemini.seen.length)
    if (result.done) {
      const wordsTotal = wordCount(result.script!.script)
      assert.ok(wordsTotal >= 1100 && wordsTotal <= 1700, `words ${wordsTotal}`)
      assert.equal(result.script!.script.lines.at(-1)?.text, "Reply @HypeCastAI under any thread.")
      assert.equal((result.script!.script as { build?: unknown }).build, undefined)
      assert.deepEqual(
        result.script!.chapters.map((chapter) => chapter.label),
        ["Open", "Amazon ships open weights", "OpenAI brings Dots to ChatGPT Plus", "What connects these", "Outro"],
      )
      break
    }
  }
  assert.deepEqual(gemini.seen, ["outline", "open", "story-0", "story-1", "connect", "outro"])
  assert.deepEqual(ticks, [2, 4, 6])
})

test("a timed-out chapter keeps finished chapters and stays resumable", async () => {
  const failing = fakeGemini({ timeoutOnChapter: "story-1" })
  const first = await advanceScriptBuild(null, stories, "2026-12-03", { fetchImpl: failing.fetchImpl, maxCalls: 10 })
  assert.equal(first.done, false)
  assert.equal(first.timedOut, true)
  assert.equal(first.build.next, 2) // open, story-0 done; story-1 failed
  const linesBefore = first.build.lines.length
  assert.ok(linesBefore > 0)

  const ok = fakeGemini()
  const second = await advanceScriptBuild(readBuild(JSON.parse(JSON.stringify(withBuild(first.build, "en")))), stories, "2026-12-03", {
    fetchImpl: ok.fetchImpl,
    maxCalls: 10,
  })
  assert.equal(second.done, true)
  assert.deepEqual(ok.seen, ["story-1", "connect", "outro"])
})

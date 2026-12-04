import assert from "node:assert/strict"
import { mkdtempSync } from "node:fs"
import { tmpdir } from "node:os"
import path from "node:path"
import test from "node:test"
import { clipHook, isBannedCoverHook, normalizeCoverHook } from "../lib/cover-art"
import { coverImagePath, parseCoverFormat, coverPngObjectPath, renderAndStoreCover, renderCover, setCoverRenderer, storedCoverImageUrl } from "../lib/cover/renderer"

process.env.HYPECAST_DATA_DIR = mkdtempSync(path.join(tmpdir(), "hypecast-cover-"))
delete process.env.SUPABASE_URL
delete process.env.SUPABASE_SERVICE_ROLE_KEY
;(globalThis as { __hypecastSupabase?: null }).__hypecastSupabase = null

test("clipHook keeps ':' and '?'", () => {
  assert.equal(clipHook("MedGemma 2: who decides?"), "MedGemma 2: who decides?")
  assert.equal(clipHook("Claude study: real signal?"), "Claude study: real signal?")
  assert.equal(clipHook("AI data centers in orbit?"), "AI data centers in orbit?")
  // Other punctuation is still dropped.
  assert.equal(clipHook("Orbital compute, and open weights"), "Orbital compute and open")
  assert.equal(clipHook("“Gemini 4 Live”: talk back."), "Gemini 4 Live: talk back")
})

test("clipHook allows 5 words and 28 characters", () => {
  const five = clipHook("one two three four five")
  assert.equal(five, "one two three four five")
  assert.equal(clipHook("one two three four five six"), "one two three four five")
  const exactly28 = "MedGemma 2: who decides now?"
  assert.equal(exactly28.length, 28)
  assert.equal(clipHook(exactly28), exactly28)
  const over = clipHook("MiniMax M4: where are the weights?")
  assert.ok(over.length <= 28)
  assert.equal(over, "MiniMax M4: where are the")
})

test("banned generic teasers are rejected and replaced by a subject fallback", () => {
  for (const banned of ["Hear me out.", "What if?", "Who's in control?", "Who\u2019s in control?", "WHAT IF the model", "Plot twist", "Hot take!"]) {
    assert.equal(isBannedCoverHook(banned), true, banned)
  }
  assert.equal(isBannedCoverHook("MedGemma 2: who decides?"), false)
  assert.equal(normalizeCoverHook("What if?", "Google releases MedGemma 2 for clinical tools"), "Google releases MedGemma 2")
  assert.equal(normalizeCoverHook("Hear me out.", "Claude Use Wellbeing Study"), "Claude Use Wellbeing Study")
  assert.equal(normalizeCoverHook("MedGemma 2: who decides?", "ignored"), "MedGemma 2: who decides?")
})

test("cover storage paths and public route paths", () => {
  assert.equal(coverPngObjectPath("abc-123"), "abc-123-cover.png")
  assert.equal(coverPngObjectPath("abc-123", "thumb"), "abc-123-thumb.png")
  assert.equal(coverPngObjectPath("abc-123", "og"), "abc-123-og.png")
  assert.equal(coverImagePath("abc-123"), "/api/covers/abc-123")
  assert.equal(coverImagePath("abc-123", "og"), "/api/covers/abc-123?format=og")
  assert.equal(parseCoverFormat("wide"), "og")
  assert.equal(parseCoverFormat("square"), "cover")
  assert.equal(parseCoverFormat(null), "cover")
})

test("cover seam renders nothing until a renderer is registered", async () => {
  setCoverRenderer(null)
  const input = { episodeId: "ep-none", hook: "MedGemma 2: who decides?", motif: null, date: "2026-12-03" } as const
  assert.equal(await renderCover({ ...input, format: "cover" }), null)
  assert.deepEqual(await renderAndStoreCover(input), { cover: false, thumb: false, og: false })
  assert.equal(await storedCoverImageUrl("ep-none"), null)

  const png = Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), Buffer.from("fake")])
  const calls: string[] = []
  setCoverRenderer({
    name: "test",
    async render(i) {
      calls.push(i.format)
      return { png, width: 1, height: 1 }
    },
  })
  assert.deepEqual(await renderAndStoreCover({ ...input, episodeId: "ep-test" }), { cover: true, thumb: true, og: true })
  assert.deepEqual(calls, ["cover", "thumb", "og"])
  assert.equal(await storedCoverImageUrl("ep-test"), "/api/covers/ep-test")

  setCoverRenderer({
    name: "broken",
    async render() {
      throw new Error("boom")
    },
  })
  assert.deepEqual(await renderAndStoreCover({ ...input, episodeId: "ep-broken" }), { cover: false, thumb: false, og: false })
  setCoverRenderer(null)
})

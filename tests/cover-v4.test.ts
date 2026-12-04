import assert from "node:assert/strict"
import { test } from "node:test"
import sharp from "sharp"
import { existsSync } from "node:fs"
import path from "node:path"
import { COVER_MOTIFS, LEGACY_COVER_MOTIFS, normalizeCoverMotif } from "../lib/cover-art"
import { layoutHook } from "../lib/cover/hook-layout"
import { backgroundForDate } from "../lib/cover/palette-rotation"
import { COVER_SIZES, coverPngObjectPath } from "../lib/cover/renderer"
import { V4CoverRenderer, dateLabel } from "../lib/cover/v4-renderer"

test("cover_motif enum matches Ziying's section 3 list and maps legacy values", () => {
  assert.deepEqual([...COVER_MOTIFS], ["launch", "debate", "agents", "compute", "open", "policy", "research", "business"])
  assert.deepEqual(LEGACY_COVER_MOTIFS, {
    model: "launch",
    chip: "compute",
    open_source: "open",
    agent: "agents",
    robot: "agents",
    compute: "compute",
    policy: "policy",
    data: "research",
  })
  assert.equal(normalizeCoverMotif("robot", ""), "agents")
  assert.equal(normalizeCoverMotif("data", ""), "research")
})

test("v4 export sizes and storage names", () => {
  assert.deepEqual(COVER_SIZES.cover, { width: 1600, height: 1600 })
  assert.deepEqual(COVER_SIZES.thumb, { width: 400, height: 400 })
  assert.deepEqual(COVER_SIZES.og, { width: 1200, height: 630 })
  assert.equal(coverPngObjectPath("ep1"), "ep1-cover.png")
  assert.equal(coverPngObjectPath("ep1", "thumb"), "ep1-thumb.png")
  assert.equal(coverPngObjectPath("ep1", "og"), "ep1-og.png")
})

test("hook layout splits at the colon and italicizes one word", () => {
  assert.deepEqual(layoutHook("Claude study: real signal?"), [
    [{ text: "Claude study:" }],
    [{ text: "real", italic: true }, { text: " signal?" }],
  ])
  assert.deepEqual(layoutHook("MedGemma 2: who decides?"), [
    [{ text: "MedGemma 2:" }],
    [{ text: "who", italic: true }, { text: " decides?" }],
  ])
})

test("background rotation: approved sample colors, neighbors differ", () => {
  assert.deepEqual(backgroundForDate("2026-12-02").colors, ["#E7ED72", "#86BCA3"])
  assert.deepEqual(backgroundForDate("2026-12-03").colors, ["#668CF5", "#668CF5"])
  const days = ["2026-12-01", "2026-12-02", "2026-12-03", "2026-12-04", "2026-12-05"]
  for (let i = 1; i < days.length; i += 1) {
    assert.notEqual(backgroundForDate(days[i - 1]!).main, backgroundForDate(days[i]!).main)
  }
  assert.equal(dateLabel("2026-12-03"), "DEC 3, 2026")
})

test("v4 renderer renders cover, thumb and og with the static fallback motif", async () => {
  const r = new V4CoverRenderer({ staticOnly: true })
  const base = {
    episodeId: "test-v4-dec2",
    hook: "Claude study: real signal?",
    motif: "research" as const,
    date: "2026-12-02",
    title: "Claude Use Wellbeing Study",
  }
  for (const format of ["cover", "thumb", "og"] as const) {
    const out = await r.render({ ...base, format })
    const meta = await sharp(out.png).metadata()
    assert.equal(meta.format, "png")
    assert.equal(meta.width, COVER_SIZES[format].width)
    assert.equal(meta.height, COVER_SIZES[format].height)
  }
  // Deterministic: same input renders identical bytes.
  const a = await r.render({ ...base, format: "cover" })
  const b = await new V4CoverRenderer({ staticOnly: true }).render({ ...base, format: "cover" })
  assert.ok(a.png.equals(b.png))
})

test("title fonts are the bundled Roboto Serif ExtraBold OFL files, not Bodoni", () => {
  const dir = path.join(process.cwd(), "assets", "fonts")
  assert.ok(existsSync(path.join(dir, "RobotoSerif-Cover-ExtraBold.ttf")))
  assert.ok(existsSync(path.join(dir, "RobotoSerif-Cover-ExtraBoldItalic.ttf")))
  assert.ok(existsSync(path.join(dir, "OFL-RobotoSerif.txt")))
  assert.equal(existsSync(path.join(dir, "BodoniModa-Cover-Bold.ttf")), false)
})

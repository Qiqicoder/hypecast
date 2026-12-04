import assert from "node:assert/strict"
import test from "node:test"
import { buildTranscriptTimeline, findPauses, lineBoundariesFromPauses, snapStartsToPauses, type TimelinePart } from "../lib/audio/timeline"
import { alignChunkLines } from "../lib/audio/align"
import { pcmToWav } from "../lib/audio/wav"
import { takeToEpisode } from "../components/hc/build-episode"

const RATE = 24000
/** Speech-like tone blocks separated by silences: [tone s, silence s, tone s, ...]. */
function synth(pattern: number[]): Buffer {
  const total = Math.round(pattern.reduce((a, b) => a + b, 0) * RATE)
  const pcm = Buffer.alloc(total * 2)
  let i = 0
  pattern.forEach((seconds, k) => {
    const n = Math.round(seconds * RATE)
    for (let j = 0; j < n; j += 1, i += 1) pcm.writeInt16LE(k % 2 === 0 ? Math.round(8000 * Math.sin((2 * Math.PI * 220 * i) / RATE)) : 0, i * 2)
  })
  return pcmToWav(pcm, RATE)
}

test("snap: model estimates move to the pause before each line", () => {
  const pauses = [{ start: 2.0, end: 2.4 }, { start: 3.1, end: 3.2 }, { start: 6.0, end: 6.5 }]
  assert.deepEqual(snapStartsToPauses([0, 3.0, 7.2], pauses, { firstStart: 0, windowS: 1.5 }), [0, 2.35, 6.45])
})

test("pause DP picks one pause per line boundary in order", () => {
  // Lines of 10, 30, 10 chars over 10 s: expected cuts at 2 s and 8 s.
  const pauses = [{ start: 1.8, end: 2.2 }, { start: 4.9, end: 5.0 }, { start: 7.9, end: 8.3 }]
  const cuts = lineBoundariesFromPauses(pauses, [10, 30, 10], 10)!
  assert.ok(Math.abs(cuts[0]! - 2.12) < 0.01 && Math.abs(cuts[1]! - 8.22) < 0.01)
})

test("line starts include the intro music offset and come from the measured chunk", async () => {
  // Three lines: 1.0 s, 2.0 s, 1.5 s of speech with 0.4 s pauses.
  const chunk = synth([1.0, 0.4, 2.0, 0.4, 1.5])
  assert.equal(findPauses(chunk, { minPauseMs: 120 }).length, 2)
  const lines = ["Short one.", "A much longer second line with more words in it.", "Third line here."]
  const { offsets } = await alignChunkLines(chunk, lines, { useModel: false })
  assert.ok(Math.abs(offsets[1]! - 1.32) < 0.1, `line 2 at ${offsets[1]}`)
  assert.ok(Math.abs(offsets[2]! - 3.72) < 0.1, `line 3 at ${offsets[2]}`)
  const parts: TimelinePart[] = [
    { kind: "intro", wav: synth([10.1]), startSeconds: 0 },
    { kind: "speech", wav: chunk, lineStart: 0, lineEnd: 3, startSeconds: 6.3, lineOffsets: offsets },
  ]
  const script = lines.map((text, i) => ({ speaker: (i % 2 ? "mira" : "ren") as "mira" | "ren", text }))
  const tl = buildTranscriptTimeline(parts, script, [{ id: "intro", label: "Intro", lineStart: 0 }, { id: "story-1", label: "S", lineStart: 2 }])
  const speech = tl.segments.filter((s) => s.kind === "speech")
  assert.equal(speech.length, 3)
  assert.equal(speech[0]!.start_seconds, 6.3)
  assert.ok(Math.abs(speech[2]!.start_seconds - (6.3 + 3.72)) < 0.1)
  assert.equal(tl.chapters[1]!.start_seconds, speech[2]!.start_seconds)

  // The episode view uses these times; a chapter starts at its first line.
  const ep = takeToEpisode({
    id: "t",
    kind: "mix",
    script: { title: "x", lines: script.map((l) => ({ speaker: l.speaker === "ren" ? "hold" : "hype", text: l.text })) },
    chapters: [{ id: "intro", kind: "intro", title: "Intro", line_start: 0 }, { id: "story-1", kind: "story", title: "S", line_start: 2 }],
    duration_seconds: 12,
    transcript_segments: tl.segments,
  } as never)
  assert.equal(ep.timingEstimated, false)
  assert.equal(ep.lines[2]!.start, speech[2]!.start_seconds)
  assert.equal(ep.chapters[1]!.start, speech[2]!.start_seconds)
})

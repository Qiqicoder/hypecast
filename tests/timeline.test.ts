import assert from "node:assert/strict"
import test from "node:test"
import { pcmToWav } from "../lib/audio/wav"
import { buildTranscriptTimeline, findPauses, type TimelinePart } from "../lib/audio/timeline"

const RATE = 24_000

function tone(seconds: number, amplitude = 8000): Buffer {
  const samples = Math.round(seconds * RATE)
  const pcm = Buffer.alloc(samples * 2)
  for (let i = 0; i < samples; i += 1) pcm.writeInt16LE(Math.round(amplitude * Math.sin((2 * Math.PI * 220 * i) / RATE)), i * 2)
  return pcm
}

function silence(seconds: number): Buffer {
  return Buffer.alloc(Math.round(seconds * RATE) * 2)
}

test("part boundaries are measured from decoded PCM and lines split on real pauses", () => {
  const intro = pcmToWav(tone(2, 1000))
  // Three lines separated by two 0.5 s pauses.
  const speech = pcmToWav(Buffer.concat([tone(3), silence(0.5), tone(2), silence(0.5), tone(4)]))
  const outro = pcmToWav(tone(1, 1000))
  const parts: TimelinePart[] = [
    { kind: "intro", wav: intro },
    { kind: "speech", wav: speech, lineStart: 0, lineEnd: 3 },
  ]
  parts.push({ kind: "outro", wav: outro })
  const lines = [
    { speaker: "mira" as const, text: "I'm Fern." },
    { speaker: "ren" as const, text: "I'm Sisyphus." },
    { speaker: "mira" as const, text: "Reply @HypeCastAI under any thread." },
  ]
  const timeline = buildTranscriptTimeline(parts, lines, [
    { id: "ch-0", label: "Open", lineStart: 0 },
    { id: "ch-1", label: "Outro", lineStart: 2 },
  ])
  assert.equal(timeline.durationSeconds, 13)
  assert.deepEqual(
    timeline.segments.map((s) => [s.kind, s.line_start, s.start_seconds, s.end_seconds, s.timing]),
    [
      ["intro", null, 0, 2, "measured"],
      ["speech", 0, 2, 5.25, "pause_split"],
      ["speech", 1, 5.25, 7.75, "pause_split"],
      ["speech", 2, 7.75, 12, "pause_split"],
      ["outro", null, 12, 13, "measured"],
    ],
  )
  assert.equal(timeline.chapters[0]!.start_seconds, 2)
  assert.equal(timeline.chapters[1]!.start_seconds, 7.75)
})

test("a group without enough pauses keeps one group-level segment", () => {
  const speech = pcmToWav(Buffer.concat([tone(3), silence(0.5), tone(3)]))
  assert.equal(findPauses(speech).length, 1)
  const timeline = buildTranscriptTimeline(
    [{ kind: "speech", wav: speech, lineStart: 0, lineEnd: 3 }],
    [
      { speaker: "mira", text: "a" },
      { speaker: "ren", text: "b" },
      { speaker: "mira", text: "c" },
    ],
    [],
  )
  assert.equal(timeline.segments.length, 1)
  assert.equal(timeline.segments[0]!.timing, "group")
  assert.equal(timeline.segments[0]!.line_end, 3)
})

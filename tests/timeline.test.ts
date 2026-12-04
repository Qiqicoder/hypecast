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
      // A line starts just before its first sound (end of the preceding pause, 80 ms lead-in).
      ["speech", 0, 2, 5.42, "pause_split"],
      ["speech", 1, 5.42, 7.92, "pause_split"],
      ["speech", 2, 7.92, 12, "pause_split"],
      ["outro", null, 12, 13, "measured"],
    ],
  )
  assert.equal(timeline.chapters[0]!.start_seconds, 2)
  assert.equal(timeline.chapters[1]!.start_seconds, 7.92)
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

import { applyEnvelope, planMixParts } from "../lib/audio/deliver"
import { buildMixedWav } from "../lib/audio/timeline"
import { selectDefaults } from "../lib/audio/music-pack"
import { wavDurationSeconds } from "../lib/audio/wav"

test("voice comes in over the intro tail and the timeline records the overlap", async () => {
  // No Supabase in tests: the committed placeholders are used, so force the pack path by
  // checking placement math directly with explicit startSeconds.
  const intro = pcmToWav(tone(10, 4000))
  const speech = pcmToWav(tone(20))
  const outro = pcmToWav(tone(8, 4000))
  const parts: TimelinePart[] = [
    { kind: "intro", wav: intro, startSeconds: 0 },
    { kind: "speech", wav: speech, lineStart: 0, lineEnd: 1, startSeconds: 6.3 },
    { kind: "outro", wav: outro, startSeconds: 6.3 + 20 - 3 },
  ]
  const mixed = buildMixedWav(parts)
  assert.equal(Math.round(wavDurationSeconds(mixed) * 10) / 10, 31.3)
  const timeline = buildTranscriptTimeline(parts, [{ speaker: "mira", text: "I'm Fern." }], [{ id: "ch-0", label: "Open", lineStart: 0 }])
  assert.deepEqual(
    timeline.segments.map((s) => [s.kind, s.start_seconds, s.end_seconds]),
    [
      ["intro", 0, 10],
      ["speech", 6.3, 26.3],
      ["outro", 23.3, 31.3],
    ],
  )
  assert.equal(timeline.durationSeconds, 31.3)
  assert.equal(timeline.chapters[0]!.start_seconds, 6.3)
})

test("envelope ramps between breakpoints", () => {
  const wav = pcmToWav(tone(2, 10000))
  const shaped = applyEnvelope(wav, 1, [
    [0, 1],
    [1, 0.5],
  ])
  const rms = (buf: Buffer, from: number, to: number) => {
    let sum = 0
    let n = 0
    for (let i = Math.round(from * RATE); i < Math.round(to * RATE); i += 1) {
      const v = buf.readInt16LE(44 + i * 2)
      sum += v * v
      n += 1
    }
    return Math.sqrt(sum / n)
  }
  assert.ok(Math.abs(rms(shaped, 1.2, 1.9) / rms(wav, 1.2, 1.9) - 0.5) < 0.02)
  assert.ok(Math.abs(rms(shaped, 0, 0.05) / rms(wav, 0, 0.05) - 1) < 0.02)
})

test("manifest defaults resolve the Warm intro voice-in point", () => {
  const manifest = {
    defaults: { intro: "music/intro.mp3" },
    music: { intros: [{ path: "music/intro.mp3", voice_in_at_s: 6.3, duration_s: 10.11, family: "warm" }] },
  }
  const picked = selectDefaults(manifest)
  assert.equal(picked.intro.voiceInAtS, 6.3)
  assert.equal(selectDefaults(null).intro.voiceInAtS, 6.3)
  void planMixParts
})

import assert from "node:assert/strict"
import { mkdtempSync } from "node:fs"
import { tmpdir } from "node:os"
import path from "node:path"
import test from "node:test"
import { pcmToWav } from "../lib/audio/wav"
import { advanceLineVoice, newVoiceBuild, readVoice, stripVoice, withVoice } from "../lib/tts/line-voice"
import type { ScriptLine } from "../lib/types"

process.env.HYPECAST_DATA_DIR = mkdtempSync(path.join(tmpdir(), "hypecast-line-voice-"))
process.env.VOICESTUDIO_TTS_API_KEY = "test-key"
delete process.env.SUPABASE_URL

function clip(seconds: number): Buffer {
  return pcmToWav(Buffer.alloc(Math.round(seconds * 24_000) * 2), 24_000)
}

const lines: ScriptLine[] = [
  { speaker: "mira", text: "Fern opens." },
  { speaker: "ren", text: "Sisyphus answers." },
  { speaker: "mira", text: "Fern closes." },
]

function fakeVoiceStudio(options: { status?: number; throwName?: string } = {}) {
  const voices: string[] = []
  const fetchImpl = (async (_url: string, init?: RequestInit) => {
    const body = JSON.parse(String(init?.body)) as { voice: string; language: string }
    voices.push(body.voice)
    assert.equal(body.language, "en")
    if (options.throwName) {
      const error = new Error("aborted")
      error.name = options.throwName
      throw error
    }
    if (options.status) return new Response("busy", { status: options.status })
    return new Response(new Uint8Array(clip(2)), {
      status: 200,
      headers: { "content-type": "audio/wav", "x-audio-duration-seconds": "2.0" },
    })
  }) as unknown as typeof fetch
  return { fetchImpl, voices }
}

test("line voicing maps Fern to fern and Sisyphus to sisyphus, saves clips, and resumes", async () => {
  const fake = fakeVoiceStudio()
  let clock = 0
  const now = () => clock
  const state = newVoiceBuild(lines.length)
  // Budget only fits one line: deadline = 0 + 70s - 40s reserve = 30s, estimate 30s -> one line, then clock jumps.
  process.env.VOICESTUDIO_TICK_BUDGET_MS = "70000"
  process.env.VOICESTUDIO_LINE_ESTIMATE_MS = "30000"
  const saved: number[] = []
  const first = await advanceLineVoice(state, lines, {
    kind: "daily",
    id: "ep1",
    tickStartedAt: 0,
    fetchImpl: (async (url: string, init?: RequestInit) => {
      clock += 5_000
      return fake.fetchImpl(url, init)
    }) as unknown as typeof fetch,
    now,
    onLine: async (progress) => {
      saved.push(progress.clips.filter(Boolean).length)
    },
  })
  assert.equal(first.linesThisTick, 1)
  assert.equal(first.outcome, "progress")
  assert.deepEqual(saved, [1])

  clock = 0
  process.env.VOICESTUDIO_TICK_BUDGET_MS = "240000"
  const second = await advanceLineVoice(first.state, lines, { kind: "daily", id: "ep1", tickStartedAt: 0, fetchImpl: fake.fetchImpl, now })
  assert.equal(second.outcome, "complete")
  assert.equal(second.linesDone, 3)
  assert.deepEqual(fake.voices, ["fern", "sisyphus", "fern"])
  assert.equal(second.state.clips[1]?.durationSeconds, 2)
  delete process.env.VOICESTUDIO_TICK_BUDGET_MS
  delete process.env.VOICESTUDIO_LINE_ESTIMATE_MS
})

test("429 ends the tick without counting a failed tick", async () => {
  const fake = fakeVoiceStudio({ status: 429 })
  const result = await advanceLineVoice(newVoiceBuild(3), lines, { kind: "daily", id: "ep2", tickStartedAt: Date.now(), fetchImpl: fake.fetchImpl })
  assert.equal(result.outcome, "busy")
  assert.equal(result.state.failedTicks, 0)
  assert.equal(result.state.busyTicks, 1)
  assert.equal(fake.voices.length, 1)
})

test("falls back to Gemini only after N consecutive failed ticks", async () => {
  process.env.VOICESTUDIO_FALLBACK_TICKS = "3"
  const fake = fakeVoiceStudio({ throwName: "TimeoutError" })
  let state = newVoiceBuild(3)
  const outcomes: string[] = []
  for (let tick = 0; tick < 3; tick += 1) {
    const result = await advanceLineVoice(state, lines, { kind: "daily", id: "ep3", tickStartedAt: Date.now(), fetchImpl: fake.fetchImpl })
    state = result.state
    outcomes.push(result.outcome)
  }
  assert.deepEqual(outcomes, ["error", "error", "fallback"])
  assert.equal(state.provider, "gemini")
  assert.match(state.fallbackReason ?? "", /3 consecutive ticks/)
  delete process.env.VOICESTUDIO_FALLBACK_TICKS
})

test("voice progress round-trips through pending_script and is stripped before publishing", () => {
  const script = { title: "T", language: "en" as const, lines }
  const state = newVoiceBuild(3)
  const stored = JSON.parse(JSON.stringify(withVoice(script, state)))
  assert.equal(readVoice(stored)?.runId, state.runId)
  assert.deepEqual(stripVoice(stored), script)
})

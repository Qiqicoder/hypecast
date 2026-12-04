import { randomUUID } from "node:crypto"
import { decodeAudioToWav } from "@/lib/audio/concat"
import { canonicalWav, concatWav, wavDurationSeconds } from "@/lib/audio/wav"
import { shouldMock } from "@/lib/config"
import { lineClipPath, readLineClip, writeLineClip } from "@/lib/tts/line-clips"
import { synthesizeVoiceStudioLine, VoiceStudioError, voiceStudioConfigured } from "@/lib/tts/voicestudio"
import type { ScriptLine } from "@/lib/types"

/**
 * Line-by-line VoiceStudio voicing across cron ticks.
 *
 * Progress lives in a small jsonb object (`voice` inside daily `pending_script`, or
 * `cached_text.voice` for flash). Each finished line's clip is stored in Storage under
 * a pending path. One tick synthesizes lines sequentially until its time budget is
 * used up, and never starts a line unless the remaining budget covers the per-line
 * estimate. 429 (queue full) ends the tick without counting as a failure.
 * VoiceStudio failures are counted per tick; after VOICESTUDIO_FALLBACK_TICKS
 * consecutive failed ticks the whole episode switches to Gemini (never mixed).
 */

export interface VoiceClipRecord {
  path: string
  durationSeconds: number
  headerDurationSeconds: number | null
  elapsedMs: number
  voice: "sisyphus" | "fern"
}

export interface VoiceBuildState {
  version: 1
  runId: string
  provider: "voicestudio" | "gemini"
  lineCount: number
  clips: (VoiceClipRecord | null)[]
  /** Consecutive ticks that ended on a VoiceStudio timeout/unreachable/error. */
  failedTicks: number
  busyTicks: number
  voicestudioMs: number
  fallbackReason: string | null
  lastError: string | null
  /** Longest VoiceStudio line call so far; raises the per-line estimate for later lines. */
  maxLineMs?: number
}

export function newVoiceBuild(lineCount: number): VoiceBuildState {
  return {
    version: 1,
    runId: randomUUID().slice(0, 8),
    provider: "voicestudio",
    lineCount,
    clips: Array.from({ length: lineCount }, () => null),
    failedTicks: 0,
    busyTicks: 0,
    voicestudioMs: 0,
    fallbackReason: null,
    lastError: null,
  }
}

function envNumber(name: string, fallback: number): number {
  const value = Number(process.env[name])
  return Number.isFinite(value) && value > 0 ? value : fallback
}

/** Time budget per cron tick for line voicing. Default 240 s (function limit is 300 s). */
export function tickBudgetMs(): number {
  return envNumber("VOICESTUDIO_TICK_BUDGET_MS", 240_000)
}

/** Time kept free at the end of a tick for mixing, encoding, and saving. */
export function mixReserveMs(): number {
  return envNumber("VOICESTUDIO_MIX_RESERVE_MS", 40_000)
}

/** Minimum remaining budget before starting a line. Remy measured ~9 s per line; docs say 15-120 s. */
export function lineEstimateMs(): number {
  return envNumber("VOICESTUDIO_LINE_ESTIMATE_MS", 30_000)
}

export function fallbackTicks(): number {
  return envNumber("VOICESTUDIO_FALLBACK_TICKS", 5)
}

/** VoiceStudio is the primary voice unless TTS_PROVIDER=gemini or HYPECAST_MOCK=1. */
export function voiceStudioPrimary(): boolean {
  if (shouldMock()) return false
  if (process.env.TTS_PROVIDER?.trim().toLowerCase() === "gemini") return false
  return voiceStudioConfigured()
}

export type TickOutcome = "progress" | "complete" | "budget" | "busy" | "error" | "fallback"

export interface TickResult {
  state: VoiceBuildState
  outcome: TickOutcome
  linesDone: number
  linesThisTick: number
}

export interface TickOptions {
  kind: "daily" | "flash"
  id: string
  /** Epoch ms when this tick started. */
  tickStartedAt: number
  budgetMs?: number
  fetchImpl?: typeof fetch
  now?: () => number
  /** Called after each finished line so progress survives a killed function. */
  onLine?: (state: VoiceBuildState) => Promise<void>
}

export function linesDone(state: VoiceBuildState): number {
  let count = 0
  while (count < state.lineCount && state.clips[count]) count += 1
  return count
}

export async function advanceLineVoice(state: VoiceBuildState, lines: ScriptLine[], options: TickOptions): Promise<TickResult> {
  const now = options.now ?? Date.now
  const budget = options.budgetMs ?? tickBudgetMs()
  const deadline = options.tickStartedAt + budget - mixReserveMs()
  const estimate = Math.max(lineEstimateMs(), Math.round((state.maxLineMs ?? 0) * 1.25))
  let made = 0
  let next = linesDone(state)

  const finish = (outcome: TickOutcome): TickResult => ({ state, outcome, linesDone: linesDone(state), linesThisTick: made })

  if (state.provider === "gemini") return finish("fallback")

  while (next < state.lineCount) {
    const remaining = deadline - now()
    if (remaining < estimate) return finish(made ? "progress" : "budget")
    const line = lines[next]!
    try {
      const clip = await synthesizeVoiceStudioLine(line.text, line.speaker, { timeoutMs: remaining, fetchImpl: options.fetchImpl })
      const wav = await toCanonicalWav(clip.audio)
      const objectPath = lineClipPath(options.kind, options.id, state.runId, next)
      await writeLineClip(objectPath, wav)
      state.clips[next] = {
        path: objectPath,
        durationSeconds: wavDurationSeconds(wav),
        headerDurationSeconds: clip.headerDurationSeconds,
        elapsedMs: clip.elapsedMs,
        voice: line.speaker === "ren" ? "sisyphus" : "fern",
      }
      state.voicestudioMs += clip.elapsedMs
      state.maxLineMs = Math.max(state.maxLineMs ?? 0, clip.elapsedMs)
      made += 1
      next += 1
      if (options.onLine) await options.onLine(state)
    } catch (error) {
      const kind = error instanceof VoiceStudioError ? error.kind : "error"
      state.lastError = (error instanceof Error ? error.message : "VoiceStudio failed.").slice(0, 300)
      if (kind === "busy") {
        state.busyTicks += 1
        return finish("busy")
      }
      if (made > 0) {
        // Some lines finished this tick, so VoiceStudio is reachable.
        state.failedTicks = 0
        return finish("progress")
      }
      state.failedTicks += 1
      if (state.failedTicks >= fallbackTicks()) {
        state.provider = "gemini"
        state.fallbackReason = `VoiceStudio failed on ${state.failedTicks} consecutive ticks: ${state.lastError}`
        return finish("fallback")
      }
      return finish("error")
    }
  }
  state.failedTicks = 0
  return finish("complete")
}

async function toCanonicalWav(audio: Buffer): Promise<Buffer> {
  if (audio.subarray(0, 4).toString("ascii") === "RIFF") return canonicalWav(audio)
  const decoded = await decodeAudioToWav(audio)
  if (!decoded) throw new VoiceStudioError("Could not decode the VoiceStudio clip (ffmpeg missing?).", "error")
  return canonicalWav(decoded)
}

/** Load every finished line clip, in order. Throws if one is missing. */
export async function loadLineClips(state: VoiceBuildState): Promise<Buffer[]> {
  const out: Buffer[] = []
  for (let index = 0; index < state.lineCount; index += 1) {
    const record = state.clips[index]
    if (!record) throw new Error(`Line clip ${index} is missing.`)
    const audio = await readLineClip(record.path)
    if (!audio) throw new Error(`Line clip ${index} could not be read from Storage.`)
    out.push(canonicalWav(audio))
  }
  return out
}

export function concatLineClips(clips: Buffer[]): Buffer {
  return clips.length === 1 ? clips[0]! : concatWav(clips)
}

type ScriptWithVoice = { build?: unknown; voice?: VoiceBuildState } & Record<string, unknown>

export function readVoice<T>(script: T): VoiceBuildState | null {
  const voice = (script as ScriptWithVoice | null)?.voice
  return voice && voice.version === 1 ? voice : null
}

export function withVoice<T>(script: T, voice: VoiceBuildState): T {
  return { ...(script as object), voice } as T
}

export function stripVoice<T>(script: T): T {
  if (!script || typeof script !== "object") return script
  const { voice, build, ...rest } = script as ScriptWithVoice
  void voice
  void build
  return rest as T
}

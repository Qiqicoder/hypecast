import { execFile } from "node:child_process"
import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises"
import os from "node:os"
import path from "node:path"
import { promisify } from "node:util"
import { resolveFfmpeg } from "@/lib/audio/concat"
import { canonicalWav } from "@/lib/audio/wav"

const execFileAsync = promisify(execFile)

/**
 * Default 1 = normal speed (Ziying, 12:42 AM PT Dec 4: the slowdown didn't sound good; restore the original speed).
 * Set TTS_SPEED to change the tempo; pitch is unchanged.
 */
export const DEFAULT_TTS_SPEED = 1
const MIN_SPEED = 0.5
const MAX_SPEED = 2

/**
 * Playback tempo for Gemini speech, from `TTS_SPEED` (default 1, normal speed).
 * 1 leaves the audio untouched. Values outside 0.5–2 or non-numbers fall back to the default.
 */
export function ttsSpeed(): number {
  const raw = process.env.TTS_SPEED?.trim()
  if (!raw) return DEFAULT_TTS_SPEED
  const value = Number(raw)
  if (!Number.isFinite(value) || value < MIN_SPEED || value > MAX_SPEED) return DEFAULT_TTS_SPEED
  return value
}

export type SpeedRunner = (ffmpeg: string, input: string, output: string, speed: number) => Promise<void>

const runAtempo: SpeedRunner = async (ffmpeg, input, output, speed) => {
  await execFileAsync(ffmpeg, ["-y", "-i", input, "-af", `atempo=${speed}`, "-c:a", "pcm_s16le", output], {
    timeout: 120_000,
    maxBuffer: 64 * 1024 * 1024,
  })
}

/**
 * Slow (or speed up) a Gemini WAV with ffmpeg `atempo`, which keeps the pitch.
 * Gemini speaks a whole group in one call, so the pauses between lines are scaled by the
 * same factor (about 8% longer at 0.92). If ffmpeg is missing or fails, the original audio
 * is returned unchanged so voicing never fails because of the speed step.
 */
export async function applyTtsSpeed(
  wav: Buffer,
  speed = ttsSpeed(),
  deps: { ffmpeg?: string | null; run?: SpeedRunner } = {},
): Promise<Buffer> {
  if (Math.abs(speed - 1) < 1e-6) return wav
  if (wav.subarray(0, 4).toString("ascii") !== "RIFF") return wav
  const ffmpeg = deps.ffmpeg === undefined ? await resolveFfmpeg() : deps.ffmpeg
  if (!ffmpeg) {
    console.warn("TTS_SPEED skipped: ffmpeg is not available.")
    return wav
  }
  const dir = await mkdtemp(path.join(os.tmpdir(), "hypecast-speed-"))
  try {
    const input = path.join(dir, "in.wav")
    const output = path.join(dir, "out.wav")
    await writeFile(input, wav)
    await (deps.run ?? runAtempo)(ffmpeg, input, output, speed)
    return canonicalWav(await readFile(output))
  } catch (error) {
    console.error("TTS_SPEED failed, keeping the original pace", error)
    return wav
  } finally {
    await rm(dir, { recursive: true, force: true })
  }
}

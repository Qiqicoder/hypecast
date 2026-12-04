import { execFile } from "node:child_process"
import { existsSync } from "node:fs"
import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises"
import os from "node:os"
import path from "node:path"
import { promisify } from "node:util"

const execFileAsync = promisify(execFile)

let ffmpegPath: string | null | undefined

export async function concatMp3(segments: Buffer[], pause: Buffer | null): Promise<Buffer> {
  if (!segments.length) throw new Error("No audio segments to stitch.")
  const ffmpeg = await resolveFfmpeg()
  if (ffmpeg) {
    try {
      return await concatWithFfmpeg(ffmpeg, segments, pause)
    } catch (error) {
      console.error("ffmpeg concat failed, using MP3 byte concat", error)
    }
  }
  return byteConcat(segments, pause)
}

export function byteConcat(segments: Buffer[], pause: Buffer | null): Buffer {
  const parts: Buffer[] = []
  segments.forEach((segment, index) => {
    if (index > 0 && pause) parts.push(pause)
    parts.push(segment)
  })
  return Buffer.concat(parts)
}

async function ffmpegStaticPath(): Promise<string | null> {
  try {
    const { createRequire } = await import("node:module")
    const required = createRequire(path.join(process.cwd(), "package.json"))("ffmpeg-static")
    return typeof required === "string" && required.length > 0 ? required : null
  } catch {
    return null
  }
}

/** The traced binary may lose its exec bit; copy it to /tmp with 0755 when needed. */
async function executableCopy(binary: string): Promise<string> {
  const { access, copyFile, chmod } = await import("node:fs/promises")
  const { constants } = await import("node:fs")
  try {
    await access(binary, constants.X_OK)
    return binary
  } catch {
    const target = path.join(os.tmpdir(), "hypecast-ffmpeg")
    if (!existsSync(target)) {
      await copyFile(binary, target)
      await chmod(target, 0o755)
    }
    return target
  }
}

export async function resolveFfmpeg(): Promise<string | null> {
  if (ffmpegPath !== undefined) return ffmpegPath
  if (process.env.FFMPEG_PATH?.trim()) {
    ffmpegPath = process.env.FFMPEG_PATH.trim()
    return ffmpegPath
  }
  const bundled = await ffmpegStaticPath()
  if (bundled && existsSync(bundled)) {
    ffmpegPath = bundled
    return ffmpegPath
  }
  // On Vercel only the traced binary ships (outputFileTracingIncludes), not ffmpeg-static's
  // index.js, so require("ffmpeg-static") fails there. Use the binary path directly.
  const traced = path.join(process.cwd(), "node_modules", "ffmpeg-static", "ffmpeg")
  if (existsSync(traced)) {
    ffmpegPath = await executableCopy(traced)
    return ffmpegPath
  }
  try {
    const { stdout } = await execFileAsync("which", ["ffmpeg"])
    ffmpegPath = stdout.trim() || null
  } catch {
    ffmpegPath = null
  }
  return ffmpegPath
}

/** Decode an MP3 bed, or pass a WAV through, as 24 kHz mono PCM. */
export async function decodeAudioToWav(audio: Buffer): Promise<Buffer | null> {
  if (audio.subarray(0, 4).toString("ascii") === "RIFF") return audio
  const ffmpeg = await resolveFfmpeg()
  if (!ffmpeg) return null
  const dir = await mkdtemp(path.join(os.tmpdir(), "hypecast-bed-"))
  try {
    const input = path.join(dir, "in.bin")
    const out = path.join(dir, "out.wav")
    await writeFile(input, audio)
    await execFileAsync(ffmpeg, ["-y", "-i", input, "-ac", "1", "-ar", "24000", "-c:a", "pcm_s16le", out], {
      timeout: 30_000,
      maxBuffer: 16 * 1024 * 1024,
    })
    return await readFile(out)
  } catch (error) {
    console.error("Bed decode failed", error)
    return null
  } finally {
    await rm(dir, { recursive: true, force: true })
  }
}

/** Constant-bitrate MP3 so players can seek without a VBR header. */
export async function encodeWavToCbrMp3(wav: Buffer): Promise<Buffer | null> {
  const ffmpeg = await resolveFfmpeg()
  if (!ffmpeg) return null
  const dir = await mkdtemp(path.join(os.tmpdir(), "hypecast-mp3-"))
  try {
    const input = path.join(dir, "in.wav")
    const out = path.join(dir, "out.mp3")
    await writeFile(input, wav)
    await execFileAsync(
      ffmpeg,
      ["-y", "-i", input, "-c:a", "libmp3lame", "-b:a", "128k", "-write_xing", "0", out],
      { timeout: 60_000, maxBuffer: 16 * 1024 * 1024 },
    )
    return await readFile(out)
  } catch (error) {
    console.error("MP3 encode failed, keeping WAV", error)
    return null
  } finally {
    await rm(dir, { recursive: true, force: true })
  }
}

async function concatWithFfmpeg(bin: string, segments: Buffer[], pause: Buffer | null): Promise<Buffer> {
  const dir = await mkdtemp(path.join(os.tmpdir(), "hypecast-concat-"))
  try {
    const files: string[] = []
    for (let index = 0; index < segments.length; index += 1) {
      const segmentPath = path.join(dir, `seg-${index}.mp3`)
      await writeFile(segmentPath, segments[index]!)
      files.push(segmentPath)
      if (pause && index < segments.length - 1) {
        const gapPath = path.join(dir, `gap-${index}.mp3`)
        await writeFile(gapPath, pause)
        files.push(gapPath)
      }
    }
    const out = path.join(dir, "episode.mp3")
    const args = ["-y"]
    for (const file of files) args.push("-i", file)
    const labels = files.map((_, index) => `[${index}:a]`).join("")
    args.push(
      "-filter_complex",
      `${labels}concat=n=${files.length}:v=0:a=1[a]`,
      "-map",
      "[a]",
      "-c:a",
      "libmp3lame",
      "-b:a",
      "96k",
      out,
    )
    await execFileAsync(bin, args, { timeout: 60_000, maxBuffer: 8 * 1024 * 1024 })
    return await readFile(out)
  } finally {
    await rm(dir, { recursive: true, force: true })
  }
}

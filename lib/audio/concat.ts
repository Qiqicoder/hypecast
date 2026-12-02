import { execFile } from "node:child_process"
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

async function resolveFfmpeg(): Promise<string | null> {
  if (ffmpegPath !== undefined) return ffmpegPath
  if (process.env.FFMPEG_PATH?.trim()) {
    ffmpegPath = process.env.FFMPEG_PATH.trim()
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

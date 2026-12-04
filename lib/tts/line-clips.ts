import { mkdir, readFile, writeFile } from "node:fs/promises"
import path from "node:path"
import { audioDir } from "@/lib/paths"
import { audioBucket, getSupabase } from "@/lib/supabase"

/** Pending per-line clips: `pending-lines/{kind}/{id}/{runId}/line-000.wav` in the audio bucket (or local data dir). */

export function lineClipPath(kind: "daily" | "flash", id: string, runId: string, index: number): string {
  const safe = (value: string) => value.replace(/[^a-zA-Z0-9_-]/g, "")
  return `pending-lines/${kind}/${safe(id)}/${safe(runId)}/line-${String(index).padStart(3, "0")}.wav`
}

export async function writeLineClip(objectPath: string, audio: Buffer): Promise<void> {
  const supabase = getSupabase()
  if (supabase) {
    const { error } = await supabase.storage.from(audioBucket()).upload(objectPath, audio, {
      contentType: audio.subarray(0, 4).toString("ascii") === "RIFF" ? "audio/wav" : "audio/mpeg",
      upsert: true,
    })
    if (error) throw new Error(`Line clip upload failed: ${error.message}`)
    return
  }
  const file = path.join(audioDir(), objectPath)
  await mkdir(path.dirname(file), { recursive: true })
  await writeFile(file, audio)
}

export async function readLineClip(objectPath: string): Promise<Buffer | null> {
  const supabase = getSupabase()
  if (supabase) {
    const { data, error } = await supabase.storage.from(audioBucket()).download(objectPath)
    if (error || !data) return null
    return Buffer.from(await data.arrayBuffer())
  }
  try {
    return await readFile(path.join(audioDir(), objectPath))
  } catch {
    return null
  }
}

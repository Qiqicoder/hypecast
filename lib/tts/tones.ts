import { readFile } from "node:fs/promises"
import path from "node:path"
import type { Speaker } from "@/lib/types"

const cache = new Map<string, Buffer>()

export async function loadTone(name: Speaker | "pause"): Promise<Buffer> {
  const cached = cache.get(name)
  if (cached) return cached
  const file = path.join(process.cwd(), "assets", "tones", `${name}.mp3`)
  const data = await readFile(file)
  cache.set(name, data)
  return data
}

export async function mockSpeech(text: string, speaker: Speaker): Promise<Buffer> {
  const tone = await loadTone(speaker)
  const repeats = Math.min(3, Math.max(1, Math.round(text.length / 140)))
  return Buffer.concat(Array.from({ length: repeats }, () => tone))
}

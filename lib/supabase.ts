import { createClient, type SupabaseClient } from "@supabase/supabase-js"
import type { Job, StoryCard } from "@/lib/types"

let client: SupabaseClient | null | undefined

export function getSupabase(): SupabaseClient | null {
  const injected = (globalThis as { __hypecastSupabase?: SupabaseClient | null }).__hypecastSupabase
  if (injected !== undefined) return injected
  if (client !== undefined) return client
  const url = process.env.SUPABASE_URL?.trim()
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY?.trim()
  if (!url || !key) {
    client = null
    return client
  }
  client = createClient(url, key, { auth: { persistSession: false } })
  return client
}

export function audioBucket(): string {
  return process.env.SUPABASE_AUDIO_BUCKET?.trim() || "hypecast-audio"
}

export async function downloadStorageObject(objectPath: string): Promise<Buffer | null> {
  const supabase = getSupabase()
  if (!supabase) return null
  const { data, error } = await supabase.storage.from(audioBucket()).download(objectPath)
  if (error || !data) return null
  return Buffer.from(await data.arrayBuffer())
}

export async function mirrorJob(job: Job, audio?: Buffer): Promise<void> {
  const supabase = getSupabase()
  if (!supabase) return
  const { error } = await supabase.from("podcast_jobs").upsert({
    id: job.id,
    status: job.status,
    language: job.language,
    title: job.title,
    source_url: job.sourceUrl ?? null,
    source_text: job.sourceText,
    story_id: job.storyId ?? null,
    script: job.script ?? null,
    progress: job.progress,
    stage_detail: job.stageDetail,
    voiced_lines: job.voicedLines,
    total_lines: job.totalLines,
    audio_path: job.audioUrl ?? null,
    audio_bytes: job.audioBytes ?? null,
    provider: job.provider,
    mock: job.mock,
    error: job.error ?? null,
    created_at: job.createdAt,
    updated_at: job.updatedAt,
  })
  if (error) console.error("Supabase job mirror failed:", error.message)
  if (!audio) return
  const uploaded = await supabase.storage.from(audioBucket()).upload(`${job.id}.mp3`, audio, {
    contentType: "audio/mpeg",
    upsert: true,
  })
  if (uploaded.error) console.error("Supabase audio upload failed:", uploaded.error.message)
}

export async function mirrorStories(stories: StoryCard[]): Promise<void> {
  const supabase = getSupabase()
  if (!supabase || !stories.length) return
  const rows = stories.map((story) => ({
    id: story.id,
    source: story.source,
    title: story.title,
    url: story.url,
    discussion_url: story.discussionUrl ?? null,
    body: story.text,
    brief_en: story.brief.en,
    brief_zh: story.brief.zh,
    pros_en: story.pros.en,
    cons_en: story.cons.en,
    pros_zh: story.pros.zh,
    cons_zh: story.cons.zh,
    points: story.points ?? null,
    author: story.author ?? null,
    brief_source: story.briefSource,
    collected_at: story.collectedAt,
  }))
  const { error } = await supabase.from("stories").upsert(rows)
  if (error) console.error("Supabase story mirror failed:", error.message)
}

export async function downloadMirroredAudio(id: string): Promise<Buffer | null> {
  const supabase = getSupabase()
  if (!supabase) return null
  const { data, error } = await supabase.storage.from(audioBucket()).download(`${id}.mp3`)
  if (error || !data) return null
  return Buffer.from(await data.arrayBuffer())
}

export async function uploadEpisodeCover(id: string, svg: string): Promise<void> {
  const supabase = getSupabase()
  const { mkdir, writeFile } = await import("node:fs/promises")
  const path = await import("node:path")
  const { dataDir } = await import("@/lib/paths")
  const file = path.join(dataDir(), "covers", `${id}.svg`)
  await mkdir(path.dirname(file), { recursive: true })
  await writeFile(file, svg)
  if (!supabase) return
  const uploaded = await supabase.storage.from(audioBucket()).upload(`${id}-cover.svg`, Buffer.from(svg), {
    contentType: "image/svg+xml",
    upsert: true,
  })
  if (uploaded.error) throw new Error(`Supabase cover upload failed: ${uploaded.error.message}`)
}

export async function downloadEpisodeCover(id: string): Promise<string | null> {
  const { readFile } = await import("node:fs/promises")
  const path = await import("node:path")
  const { dataDir } = await import("@/lib/paths")
  try {
    return await readFile(path.join(dataDir(), "covers", `${id}.svg`), "utf8")
  } catch {
    const supabase = getSupabase()
    if (!supabase) return null
    const { data, error } = await supabase.storage.from(audioBucket()).download(`${id}-cover.svg`)
    if (error || !data) return null
    return await data.text()
  }
}

export type CoverPngFormat = "cover" | "thumb" | "og"

function coverPngName(id: string, format: CoverPngFormat): string {
  const safe = id.replace(/[^a-zA-Z0-9_-]/g, "")
  return format === "cover" ? `${safe}-cover.png` : `${safe}-${format}.png`
}

/**
 * Stores a rendered PNG cover: `{id}-cover.png` (1600x1600), `{id}-thumb.png`
 * (400x400) or `{id}-og.png` (1200x630). Local copy under data/covers, plus
 * Supabase Storage (audio bucket) when configured.
 */
export async function uploadEpisodeCoverPng(id: string, png: Buffer, format: CoverPngFormat = "cover"): Promise<void> {
  const { mkdir, writeFile } = await import("node:fs/promises")
  const path = await import("node:path")
  const { dataDir } = await import("@/lib/paths")
  const name = coverPngName(id, format)
  const file = path.join(dataDir(), "covers", name)
  await mkdir(path.dirname(file), { recursive: true })
  await writeFile(file, png)
  const supabase = getSupabase()
  if (!supabase) return
  const uploaded = await supabase.storage.from(audioBucket()).upload(name, png, {
    contentType: "image/png",
    upsert: true,
  })
  if (uploaded.error) throw new Error(`Supabase cover upload failed: ${uploaded.error.message}`)
}

export async function downloadEpisodeCoverPng(id: string, format: CoverPngFormat = "cover"): Promise<Buffer | null> {
  const { readFile } = await import("node:fs/promises")
  const path = await import("node:path")
  const { dataDir } = await import("@/lib/paths")
  const name = coverPngName(id, format)
  try {
    return await readFile(path.join(dataDir(), "covers", name))
  } catch {
    return downloadStorageObject(name)
  }
}

/**
 * Cached motif illustration (transparent PNG) for the v4 cover: `{id}-motif.png`,
 * plus `{id}-motif.json` with the prompt, model and style version.
 */
function motifName(id: string, ext: "png" | "json"): string {
  return `${id.replace(/[^a-zA-Z0-9_-]/g, "")}-motif.${ext}`
}

export async function uploadCoverMotif(id: string, data: Buffer, ext: "png" | "json" = "png"): Promise<void> {
  const { mkdir, writeFile } = await import("node:fs/promises")
  const path = await import("node:path")
  const { dataDir } = await import("@/lib/paths")
  const name = motifName(id, ext)
  const file = path.join(dataDir(), "covers", name)
  await mkdir(path.dirname(file), { recursive: true })
  await writeFile(file, data)
  const supabase = getSupabase()
  if (!supabase) return
  const uploaded = await supabase.storage.from(audioBucket()).upload(name, data, {
    contentType: ext === "png" ? "image/png" : "application/json",
    upsert: true,
  })
  if (uploaded.error) throw new Error(`Supabase motif upload failed: ${uploaded.error.message}`)
}

export async function downloadCoverMotif(id: string, ext: "png" | "json" = "png"): Promise<Buffer | null> {
  const { readFile } = await import("node:fs/promises")
  const path = await import("node:path")
  const { dataDir } = await import("@/lib/paths")
  try {
    return await readFile(path.join(dataDir(), "covers", motifName(id, ext)))
  } catch {
    return downloadStorageObject(motifName(id, ext))
  }
}

export async function uploadEpisodeAudio(id: string, audio: Buffer, version?: string): Promise<void> {
  const supabase = getSupabase()
  if (!supabase) return
  const safe = version?.replace(/[^a-zA-Z0-9_-]/g, "")
  const uploaded = await supabase.storage.from(audioBucket()).upload(safe ? `${id}-${safe}.mp3` : `${id}.mp3`, audio, {
    contentType: audio.subarray(0, 4).toString("ascii") === "RIFF" ? "audio/wav" : "audio/mpeg",
    upsert: true,
  })
  if (uploaded.error) throw new Error(`Supabase audio upload failed: ${uploaded.error.message}`)
}

/** Size and mime type of a stored audio object, without downloading it. Null when it is not in the bucket. */
export async function audioObjectInfo(objectName: string): Promise<{ size: number; mimeType: string } | null> {
  const supabase = getSupabase()
  if (!supabase) return null
  const { data, error } = await supabase.storage.from(audioBucket()).list("", { search: objectName, limit: 5 })
  if (error || !data) return null
  const hit = data.find((item) => item.name === objectName)
  const meta = hit?.metadata as { size?: number; mimetype?: string } | null | undefined
  if (!hit || !meta?.size) return null
  return { size: Number(meta.size), mimeType: String(meta.mimetype ?? "") }
}

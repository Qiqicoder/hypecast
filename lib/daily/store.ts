import type { ChapterTiming, TranscriptSegment } from "@/lib/audio/timeline"
import { mkdir, readFile, rename, writeFile } from "node:fs/promises"
import path from "node:path"
import type { DailyEpisode } from "@/lib/daily/types"
import { pacificDay } from "@/lib/flash/limits"
import { dataDir } from "@/lib/paths"
import { getSupabase } from "@/lib/supabase"
import { unholdStage } from "@/lib/daily/preview-hold"

interface DbError {
  message: string
}
interface DbResult {
  data: unknown
  error: DbError | null
}
interface DbQuery extends PromiseLike<DbResult> {
  select(columns?: string): DbQuery
  eq(column: string, value: unknown): DbQuery
  insert(row: Record<string, unknown>): DbQuery
  upsert(row: Record<string, unknown>, options?: { onConflict?: string }): DbQuery
  maybeSingle(): Promise<DbResult>
}
interface Db {
  from(table: string): DbQuery
}

function database(): Db | null {
  return getSupabase() as Db | null
}

export async function listDailyEpisodes(): Promise<DailyEpisode[]> {
  const db = database()
  if (!db) return (await readLocal()).map(normalize)
  const { data, error } = await db.from("daily_episodes").select("*")
  if (error) throw new Error(`Supabase daily read failed: ${error.message}`)
  return ((data as Record<string, unknown>[]) ?? []).map(fromRow)
}

export async function getDaily(id: string): Promise<DailyEpisode | null> {
  const db = database()
  if (!db) return (await readLocal()).map(normalize).find((episode) => episode.id === id) ?? null
  const { data, error } = await db.from("daily_episodes").select("*").eq("id", id).maybeSingle()
  if (error) throw new Error(`Supabase daily read failed: ${error.message}`)
  return data ? fromRow(data as Record<string, unknown>) : null
}

export async function getDailyByDate(date: string): Promise<DailyEpisode | null> {
  const db = database()
  if (!db) {
    return (await readLocal()).map(normalize).find((episode) => episode.date === date && !episode.isSample) ?? null
  }
  const { data, error } = await db.from("daily_episodes").select("*").eq("date", date).eq("is_sample", false).maybeSingle()
  if (error) throw new Error(`Supabase daily read failed: ${error.message}`)
  const episode = data ? fromRow(data as Record<string, unknown>) : null
  return episode && !episode.isSample ? episode : null
}

export async function getDailyBySlug(slug: string): Promise<DailyEpisode | null> {
  const db = database()
  if (!db) return (await readLocal()).map(normalize).find((episode) => episode.slug === slug) ?? null
  const { data, error } = await db.from("daily_episodes").select("*").eq("slug", slug).maybeSingle()
  if (error) throw new Error(`Supabase daily read failed: ${error.message}`)
  return data ? fromRow(data as Record<string, unknown>) : null
}

export async function getLatestReadyDaily(): Promise<DailyEpisode | null> {
  const ready = (await listDailyEpisodes()).filter((episode) => episode.status === "ready" && !episode.isSample)
  ready.sort((a, b) => (a.date < b.date ? 1 : -1))
  return ready[0] ?? null
}

export async function saveDaily(episode: DailyEpisode): Promise<void> {
  episode.updatedAt = new Date().toISOString()
  const db = database()
  if (!db) {
    const all = await readLocal()
    const index = all.findIndex(
      (item) => item.id === episode.id || (episode.slug && item.slug === episode.slug) || (!episode.isSample && !item.isSample && item.date === episode.date),
    )
    if (index >= 0) all[index] = episode
    else all.push(episode)
    await writeLocal(all)
    return
  }
  const { error } = await db.from("daily_episodes").upsert(toRow(episode), { onConflict: "id" })
  if (error) throw new Error(`Supabase daily write failed: ${error.message}`)
}

export async function dailyVoicesUsed(day: string): Promise<number> {
  return (await listDailyEpisodes()).filter((episode) => episode.voicedAt && pacificDay(new Date(episode.voicedAt)) === day).length
}

// A voicing tick can run up to the 300 s function limit, so a claim is only stale after 7 minutes.
const STALE_MS = 7 * 60 * 1000

/** Claim the pending stage. A claim older than 3 minutes can be taken again. Live fields stay put. */
export async function claimDaily(id: string, now = new Date()): Promise<DailyEpisode | null> {
  const episode = await getDaily(id)
  if (!episode?.pendingStage || unholdStage(episode.pendingStage) === "failed") return null
  const fresh = episode.pendingClaimedAt && now.getTime() - Date.parse(episode.pendingClaimedAt) < STALE_MS
  if (fresh) return null
  episode.pendingClaimedAt = now.toISOString()
  await saveDaily(episode)
  return episode
}

async function readLocal(): Promise<DailyEpisode[]> {
  try {
    const parsed = JSON.parse(await readFile(filePath(), "utf8")) as DailyEpisode[]
    return Array.isArray(parsed) ? parsed : []
  } catch {
    return []
  }
}

async function writeLocal(episodes: DailyEpisode[]): Promise<void> {
  const file = filePath()
  await mkdir(path.dirname(file), { recursive: true })
  const tmp = `${file}.${process.pid}.tmp`
  await writeFile(tmp, JSON.stringify(episodes))
  await rename(tmp, file)
}

function filePath(): string {
  return path.join(dataDir(), "daily-episodes.json")
}

function toRow(episode: DailyEpisode): Record<string, unknown> {
  return {
    id: episode.id,
    date: episode.date,
    status: episode.status,
    title: episode.title,
    subtitle: episode.subtitle,
    script: episode.script,
    chapters: episode.chapters,
    stories: episode.stories,
    audio_url: episode.audioUrl,
    transcript_only: episode.transcriptOnly,
    error: episode.error,
    created_at: episode.createdAt,
    updated_at: episode.updatedAt,
    ready_at: episode.readyAt,
    claimed_at: episode.claimedAt,
    voiced_at: episode.voicedAt,
    lang: episode.lang,
    slug: episode.slug,
    is_sample: episode.isSample,
    duration_seconds: episode.durationSeconds,
    cover_url: episode.coverUrl,
    pending_stage: episode.pendingStage,
    pending_title: episode.pendingTitle,
    pending_subtitle: episode.pendingSubtitle,
    pending_script: episode.pendingScript,
    pending_chapters: episode.pendingChapters,
    pending_stories: episode.pendingStories,
    pending_audio_url: episode.pendingAudioUrl,
    pending_error: episode.pendingError,
    pending_claimed_at: episode.pendingClaimedAt,
    pending_voiced_at: episode.pendingVoicedAt,
    pending_duration_seconds: episode.pendingDurationSeconds,
    pending_cover_url: episode.pendingCoverUrl,
    transcript_segments: episode.transcriptSegments,
    chapter_timings: episode.chapterTimings,
    pending_transcript_segments: episode.pendingTranscriptSegments,
    pending_chapter_timings: episode.pendingChapterTimings,
  }
}

function fromRow(row: Record<string, unknown>): DailyEpisode {
  return normalize({
    id: String(row.id),
    date: String(row.date).slice(0, 10),
    status: row.status as DailyEpisode["status"],
    title: String(row.title ?? ""),
    subtitle: String(row.subtitle ?? ""),
    script: (row.script as DailyEpisode["script"]) ?? null,
    chapters: (row.chapters as DailyEpisode["chapters"]) ?? [],
    stories: (row.stories as DailyEpisode["stories"]) ?? [],
    audioUrl: row.audio_url ? String(row.audio_url) : null,
    transcriptOnly: Boolean(row.transcript_only),
    error: row.error ? String(row.error) : null,
    createdAt: String(row.created_at),
    updatedAt: String(row.updated_at ?? row.created_at),
    readyAt: row.ready_at ? String(row.ready_at) : null,
    claimedAt: row.claimed_at ? String(row.claimed_at) : null,
    voicedAt: row.voiced_at ? String(row.voiced_at) : null,
    pendingStage: (row.pending_stage as DailyEpisode["pendingStage"]) ?? null,
    pendingTitle: String(row.pending_title ?? ""),
    pendingSubtitle: String(row.pending_subtitle ?? ""),
    pendingScript: (row.pending_script as DailyEpisode["pendingScript"]) ?? null,
    pendingChapters: (row.pending_chapters as DailyEpisode["pendingChapters"]) ?? [],
    pendingStories: (row.pending_stories as DailyEpisode["pendingStories"]) ?? [],
    pendingAudioUrl: row.pending_audio_url ? String(row.pending_audio_url) : null,
    pendingError: row.pending_error ? String(row.pending_error) : null,
    pendingClaimedAt: row.pending_claimed_at ? String(row.pending_claimed_at) : null,
    pendingVoicedAt: row.pending_voiced_at ? String(row.pending_voiced_at) : null,
    lang: row.lang === "zh" ? "zh" : "en",
    slug: row.slug ? String(row.slug) : null,
    isSample: Boolean(row.is_sample),
    durationSeconds: row.duration_seconds == null ? null : Number(row.duration_seconds),
    coverUrl: row.cover_url ? String(row.cover_url) : null,
    pendingDurationSeconds: row.pending_duration_seconds == null ? null : Number(row.pending_duration_seconds),
    pendingCoverUrl: row.pending_cover_url ? String(row.pending_cover_url) : null,
    transcriptSegments: Array.isArray(row.transcript_segments) ? (row.transcript_segments as TranscriptSegment[]) : null,
    chapterTimings: Array.isArray(row.chapter_timings) ? (row.chapter_timings as ChapterTiming[]) : null,
    pendingTranscriptSegments: Array.isArray(row.pending_transcript_segments)
      ? (row.pending_transcript_segments as TranscriptSegment[])
      : null,
    pendingChapterTimings: Array.isArray(row.pending_chapter_timings) ? (row.pending_chapter_timings as ChapterTiming[]) : null,
  })
}

function normalize(episode: DailyEpisode): DailyEpisode {
  return {
    ...episode,
    pendingStage: episode.pendingStage ?? null,
    pendingTitle: episode.pendingTitle ?? "",
    pendingSubtitle: episode.pendingSubtitle ?? "",
    pendingScript: episode.pendingScript ?? null,
    pendingChapters: episode.pendingChapters ?? [],
    pendingStories: episode.pendingStories ?? [],
    pendingAudioUrl: episode.pendingAudioUrl ?? null,
    pendingError: episode.pendingError ?? null,
    pendingClaimedAt: episode.pendingClaimedAt ?? null,
    pendingVoicedAt: episode.pendingVoicedAt ?? null,
    lang: episode.lang === "zh" ? "zh" : "en",
    slug: episode.slug ?? null,
    isSample: Boolean(episode.isSample),
    durationSeconds: episode.durationSeconds ?? null,
    coverUrl: episode.coverUrl ?? null,
    pendingDurationSeconds: episode.pendingDurationSeconds ?? null,
    pendingCoverUrl: episode.pendingCoverUrl ?? null,
    transcriptSegments: episode.transcriptSegments ?? null,
    chapterTimings: episode.chapterTimings ?? null,
    pendingTranscriptSegments: episode.pendingTranscriptSegments ?? null,
    pendingChapterTimings: episode.pendingChapterTimings ?? null,
  }
}

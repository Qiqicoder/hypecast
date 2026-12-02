import { mkdir, readFile, rename, writeFile } from "node:fs/promises"
import path from "node:path"
import type { DailyEpisode } from "@/lib/daily/types"
import { pacificDay } from "@/lib/flash/limits"
import { dataDir } from "@/lib/paths"
import { getSupabase } from "@/lib/supabase"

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
  if (!db) return readLocal()
  const { data, error } = await db.from("daily_episodes").select("*")
  if (error) throw new Error(`Supabase daily read failed: ${error.message}`)
  return ((data as Record<string, unknown>[]) ?? []).map(fromRow)
}

export async function getDaily(id: string): Promise<DailyEpisode | null> {
  const db = database()
  if (!db) return (await readLocal()).find((episode) => episode.id === id) ?? null
  const { data, error } = await db.from("daily_episodes").select("*").eq("id", id).maybeSingle()
  if (error) throw new Error(`Supabase daily read failed: ${error.message}`)
  return data ? fromRow(data as Record<string, unknown>) : null
}

export async function getDailyByDate(date: string): Promise<DailyEpisode | null> {
  const db = database()
  if (!db) return (await readLocal()).find((episode) => episode.date === date) ?? null
  const { data, error } = await db.from("daily_episodes").select("*").eq("date", date).maybeSingle()
  if (error) throw new Error(`Supabase daily read failed: ${error.message}`)
  return data ? fromRow(data as Record<string, unknown>) : null
}

export async function getLatestReadyDaily(): Promise<DailyEpisode | null> {
  const ready = (await listDailyEpisodes()).filter((episode) => episode.status === "ready")
  ready.sort((a, b) => (a.date < b.date ? 1 : -1))
  return ready[0] ?? null
}

export async function saveDaily(episode: DailyEpisode): Promise<void> {
  episode.updatedAt = new Date().toISOString()
  const db = database()
  if (!db) {
    const all = await readLocal()
    const index = all.findIndex((item) => item.id === episode.id || item.date === episode.date)
    if (index >= 0) all[index] = episode
    else all.push(episode)
    await writeLocal(all)
    return
  }
  const { error } = await db.from("daily_episodes").upsert(toRow(episode), { onConflict: "date" })
  if (error) throw new Error(`Supabase daily write failed: ${error.message}`)
}

export async function dailyVoicesUsed(day: string): Promise<number> {
  return (await listDailyEpisodes()).filter((episode) => episode.voicedAt && pacificDay(new Date(episode.voicedAt)) === day).length
}

/** Take a queued episode, or one stuck in writing/voicing for 3 minutes. */
export async function claimDaily(id: string, now = new Date()): Promise<DailyEpisode | null> {
  const episode = await getDaily(id)
  if (!episode || episode.status === "ready" || episode.status === "failed") return null
  const fresh =
    (episode.status === "writing" || episode.status === "voicing") &&
    episode.claimedAt &&
    now.getTime() - Date.parse(episode.claimedAt) < 3 * 60 * 1000
  if (fresh) return null
  episode.status = "writing"
  episode.claimedAt = now.toISOString()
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
  }
}

function fromRow(row: Record<string, unknown>): DailyEpisode {
  return {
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
  }
}

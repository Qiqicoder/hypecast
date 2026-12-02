import { mkdir, readFile, rename, writeFile } from "node:fs/promises"
import path from "node:path"
import { dataDir } from "@/lib/paths"
import { getSupabase } from "@/lib/supabase"
import type { AlertRow, FlashJob, UsageDay } from "@/lib/flash/types"

interface FlashState {
  flashes: FlashJob[]
  usage: UsageDay[]
  alerts: AlertRow[]
}

interface DbError {
  code?: string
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
  upsert(row: Record<string, unknown>): DbQuery
  maybeSingle(): Promise<DbResult>
}

interface Db {
  from(table: string): DbQuery
  rpc(fn: string, args?: Record<string, unknown>): Promise<DbResult>
}

const STALE_MS = 3 * 60 * 1000
const IN_PROGRESS = new Set(["reading", "writing", "voicing", "almost_ready"])

function database(): Db | null {
  return getSupabase() as Db | null
}

export async function listFlashes(): Promise<FlashJob[]> {
  const db = database()
  if (!db) return (await readState()).flashes.map(normalize)
  const { data, error } = await db.from("flashes").select("*")
  if (error) throw new Error(`Supabase flash read failed: ${error.message}`)
  return ((data as Record<string, unknown>[]) ?? []).map(fromRow)
}

export async function getFlash(id: string): Promise<FlashJob | null> {
  const db = database()
  if (!db) return (await listFlashes()).find((job) => job.id === id) ?? null
  const { data, error } = await db.from("flashes").select("*").eq("id", id).maybeSingle()
  if (error) throw new Error(`Supabase flash read failed: ${error.message}`)
  return data ? fromRow(data as Record<string, unknown>) : null
}

export async function insertFlash(job: FlashJob): Promise<FlashJob | null> {
  job.updatedAt = new Date().toISOString()
  const db = database()
  if (!db) {
    const state = await readState()
    if (state.flashes.some((item) => item.mentionId === job.mentionId)) return null
    state.flashes.push(normalize(job))
    await writeState(state)
    return job
  }
  const { error } = await db.from("flashes").insert(toRow(job))
  if (error?.code === "23505") return null
  if (error) throw new Error(`Supabase flash insert failed: ${error.message}`)
  return job
}

export async function saveFlash(job: FlashJob): Promise<void> {
  job.updatedAt = new Date().toISOString()
  const db = database()
  if (!db) {
    const state = await readState()
    const index = state.flashes.findIndex((item) => item.id === job.id)
    if (index >= 0) state.flashes[index] = normalize(job)
    else state.flashes.push(normalize(job))
    await writeState(state)
    return
  }
  const { error } = await db.from("flashes").upsert(toRow(job))
  if (error) throw new Error(`Supabase flash write failed: ${error.message}`)
}

/** Release claims older than 3 minutes, then lock the oldest queued job. */
export async function claimFlash(now = new Date()): Promise<FlashJob | null> {
  const db = database()
  if (db) {
    const { data, error } = await db.rpc("claim_flash_job")
    if (error) throw new Error(`claim_flash_job failed: ${error.message}`)
    const row = Array.isArray(data) ? data[0] : data
    return row ? fromRow(row as Record<string, unknown>) : null
  }
  const state = await readState()
  for (const job of state.flashes) {
    if (
      IN_PROGRESS.has(job.status) &&
      job.claimedAt &&
      now.getTime() - Date.parse(job.claimedAt) > STALE_MS
    ) {
      job.status = "queued"
    }
  }
  const next = state.flashes
    .filter((job) => job.status === "queued")
    .sort((a, b) => a.receivedAt.localeCompare(b.receivedAt))[0]
  if (!next) {
    await writeState(state)
    return null
  }
  next.status = "reading"
  next.attempts += 1
  next.claimedAt = now.toISOString()
  next.updatedAt = now.toISOString()
  await writeState(state)
  return normalize(next)
}

export async function usageFor(day: string): Promise<UsageDay> {
  const db = database()
  if (!db) {
    return (await readState()).usage.find((item) => item.day === day) ?? emptyUsage(day)
  }
  const { data, error } = await db.from("flash_usage").select("*").eq("day", day).maybeSingle()
  if (error) throw new Error(`Supabase usage read failed: ${error.message}`)
  return data ? usageFromRow(data as Record<string, unknown>) : emptyUsage(day)
}

export async function bumpUsage(day: string, change: (usage: UsageDay) => void): Promise<UsageDay> {
  const usage = await usageFor(day)
  change(usage)
  const db = database()
  if (!db) {
    const state = await readState()
    const index = state.usage.findIndex((item) => item.day === day)
    if (index >= 0) state.usage[index] = usage
    else state.usage.push(usage)
    await writeState(state)
    return usage
  }
  const { error } = await db.from("flash_usage").upsert({
    day: usage.day,
    replies: usage.replies,
    reads: usage.reads,
    audio: usage.audio,
    users: usage.users,
    alerted: usage.alerted,
  })
  if (error) throw new Error(`Supabase usage write failed: ${error.message}`)
  return usage
}

export async function listAlerts(): Promise<AlertRow[]> {
  const db = database()
  if (!db) return (await readState()).alerts
  const { data, error } = await db.from("alerts").select("*")
  if (error) throw new Error(`Supabase alert read failed: ${error.message}`)
  return ((data as Record<string, unknown>[]) ?? []).map(alertFromRow)
}

export async function addAlert(day: string, kind: string, message: string): Promise<AlertRow | null> {
  const db = database()
  if (!db) {
    const state = await readState()
    if (state.alerts.some((alert) => alert.day === day && alert.kind === kind)) return null
    const alert: AlertRow = { id: crypto.randomUUID(), day, kind, message, createdAt: new Date().toISOString() }
    state.alerts.push(alert)
    const usage = state.usage.find((item) => item.day === day)
    if (usage && !usage.alerted.includes(kind)) usage.alerted.push(kind)
    await writeState(state)
    return alert
  }
  const existing = await usageFor(day)
  if (existing.alerted.includes(kind)) return null
  const alert: AlertRow = { id: crypto.randomUUID(), day, kind, message, createdAt: new Date().toISOString() }
  const { error } = await db.from("alerts").insert({
    id: alert.id,
    day,
    kind,
    message,
    created_at: alert.createdAt,
  })
  if (error?.code === "23505") return null
  if (error) throw new Error(`Supabase alert write failed: ${error.message}`)
  await bumpUsage(day, (usage) => {
    if (!usage.alerted.includes(kind)) usage.alerted.push(kind)
  })
  return alert
}

function emptyUsage(day: string): UsageDay {
  return { day, replies: 0, reads: 0, audio: 0, users: [], alerted: [] }
}

async function readState(): Promise<FlashState> {
  try {
    const parsed = JSON.parse(await readFile(filePath(), "utf8")) as FlashState
    return {
      flashes: parsed.flashes ?? [],
      usage: parsed.usage ?? [],
      alerts: parsed.alerts ?? [],
    }
  } catch {
    return { flashes: [], usage: [], alerts: [] }
  }
}

async function writeState(state: FlashState): Promise<void> {
  const file = filePath()
  await mkdir(path.dirname(file), { recursive: true })
  const tmp = `${file}.${process.pid}.tmp`
  await writeFile(tmp, JSON.stringify(state))
  await rename(tmp, file)
}

function filePath(): string {
  return path.join(dataDir(), "flashes.json")
}

function normalize(job: FlashJob): FlashJob {
  return {
    ...job,
    ackReplyPostId: job.ackReplyPostId ?? null,
    readyReplyPostId: job.readyReplyPostId ?? null,
    updatedAt: job.updatedAt ?? job.receivedAt,
    cachedText: job.cachedText ?? {},
  }
}

function toRow(job: FlashJob): Record<string, unknown> {
  return {
    id: job.id,
    mention_id: job.mentionId,
    x_user_id: job.xUserId,
    handle: job.handle,
    conversation_id: job.conversationId,
    root_post_id: job.rootPostId,
    status: job.status,
    template: job.template,
    ack_reply_post_id: job.ackReplyPostId,
    ready_reply_post_id: job.readyReplyPostId,
    error: job.error,
    attempts: job.attempts,
    mention_created_at: job.mentionCreatedAt,
    received_at: job.receivedAt,
    ready_at: job.readyAt,
    replied_at: job.repliedAt,
    claimed_at: job.claimedAt,
    updated_at: job.updatedAt,
    cached_text: job.cachedText,
  }
}

function fromRow(row: Record<string, unknown>): FlashJob {
  const cached = (row.cached_text as FlashJob["cachedText"]) ?? {}
  return normalize({
    id: String(row.id),
    mentionId: String(row.mention_id),
    xUserId: String(row.x_user_id),
    handle: String(row.handle),
    conversationId: String(row.conversation_id ?? ""),
    rootPostId: row.root_post_id ? String(row.root_post_id) : null,
    status: row.status as FlashJob["status"],
    template: (row.template as FlashJob["template"]) ?? null,
    ackReplyPostId: row.ack_reply_post_id ? String(row.ack_reply_post_id) : null,
    readyReplyPostId: row.ready_reply_post_id
      ? String(row.ready_reply_post_id)
      : row.reply_post_id
        ? String(row.reply_post_id)
        : null,
    error: row.error ? String(row.error) : null,
    attempts: Number(row.attempts ?? 0),
    mentionCreatedAt: String(row.mention_created_at ?? row.received_at),
    receivedAt: String(row.received_at),
    readyAt: row.ready_at ? String(row.ready_at) : null,
    repliedAt: row.replied_at ? String(row.replied_at) : null,
    claimedAt: row.claimed_at ? String(row.claimed_at) : null,
    updatedAt: String(row.updated_at ?? row.received_at),
    cachedText: cached,
  })
}

function usageFromRow(row: Record<string, unknown>): UsageDay {
  return {
    day: String(row.day).slice(0, 10),
    replies: Number(row.replies ?? 0),
    reads: Number(row.reads ?? 0),
    audio: Number(row.audio ?? 0),
    users: asStrings(row.users),
    alerted: asStrings(row.alerted),
  }
}

function alertFromRow(row: Record<string, unknown>): AlertRow {
  return {
    id: String(row.id),
    day: String(row.day).slice(0, 10),
    kind: String(row.kind),
    message: String(row.message),
    createdAt: String(row.created_at),
  }
}

function asStrings(value: unknown): string[] {
  if (Array.isArray(value)) return value.map(String)
  return []
}

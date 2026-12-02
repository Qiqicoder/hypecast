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

const STALE_MS = 3 * 60 * 1000

export async function listFlashes(): Promise<FlashJob[]> {
  return (await readState()).flashes
}

export async function getFlash(id: string): Promise<FlashJob | null> {
  return (await listFlashes()).find((job) => job.id === id) ?? null
}

export async function insertFlash(job: FlashJob): Promise<FlashJob | null> {
  const state = await readState()
  if (state.flashes.some((item) => item.mentionId === job.mentionId)) return null
  state.flashes.push(job)
  await writeState(state)
  await mirrorFlash(job)
  return job
}

export async function saveFlash(job: FlashJob): Promise<void> {
  const state = await readState()
  const index = state.flashes.findIndex((item) => item.id === job.id)
  if (index >= 0) state.flashes[index] = job
  else state.flashes.push(job)
  await writeState(state)
  await mirrorFlash(job)
}

/** Release claims older than 3 minutes, then lock the oldest queued job. */
export async function claimFlash(now = new Date()): Promise<FlashJob | null> {
  const supabase = getSupabase()
  if (supabase) {
    const { data, error } = await supabase.rpc("claim_flash_job")
    if (!error && data) {
      const row = Array.isArray(data) ? data[0] : data
      if (row) return fromRow(row as Record<string, unknown>)
      return null
    }
    if (error) console.error("claim_flash_job failed, using the local queue:", error.message)
  }
  const state = await readState()
  for (const job of state.flashes) {
    if (
      (job.status === "writing" || job.status === "voicing") &&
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
  next.status = "writing"
  next.attempts += 1
  next.claimedAt = now.toISOString()
  await writeState(state)
  await mirrorFlash(next)
  return next
}

export async function usageFor(day: string): Promise<UsageDay> {
  const state = await readState()
  return state.usage.find((item) => item.day === day) ?? { day, replies: 0, reads: 0, audio: 0, users: [], alerted: [] }
}

export async function bumpUsage(day: string, change: (usage: UsageDay) => void): Promise<UsageDay> {
  const state = await readState()
  let usage = state.usage.find((item) => item.day === day)
  if (!usage) {
    usage = { day, replies: 0, reads: 0, audio: 0, users: [], alerted: [] }
    state.usage.push(usage)
  }
  change(usage)
  await writeState(state)
  return usage
}

export async function listAlerts(): Promise<AlertRow[]> {
  return (await readState()).alerts
}

export async function addAlert(day: string, kind: string, message: string): Promise<AlertRow | null> {
  const state = await readState()
  if (state.alerts.some((alert) => alert.day === day && alert.kind === kind)) return null
  const alert: AlertRow = { id: crypto.randomUUID(), day, kind, message, createdAt: new Date().toISOString() }
  state.alerts.push(alert)
  const usage = state.usage.find((item) => item.day === day)
  if (usage && !usage.alerted.includes(kind)) usage.alerted.push(kind)
  await writeState(state)
  const supabase = getSupabase()
  if (supabase) {
    const { error } = await supabase.from("alerts").upsert({
      id: alert.id,
      day,
      kind,
      message,
      created_at: alert.createdAt,
    })
    if (error) console.error("Supabase alert insert failed:", error.message)
  }
  return alert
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

async function mirrorFlash(job: FlashJob): Promise<void> {
  const supabase = getSupabase()
  if (!supabase) return
  const { error } = await supabase.from("flashes").upsert({
    id: job.id,
    mention_id: job.mentionId,
    x_user_id: job.xUserId,
    handle: job.handle,
    conversation_id: job.conversationId,
    root_post_id: job.rootPostId,
    status: job.status,
    template: job.template,
    reply_post_id: job.replyPostId,
    error: job.error,
    attempts: job.attempts,
    mention_created_at: job.mentionCreatedAt,
    received_at: job.receivedAt,
    ready_at: job.readyAt,
    replied_at: job.repliedAt,
    claimed_at: job.claimedAt,
    cached_text: job.cachedText,
  })
  if (error) console.error("Supabase flash mirror failed:", error.message)
}

function fromRow(row: Record<string, unknown>): FlashJob {
  return {
    id: String(row.id),
    mentionId: String(row.mention_id),
    xUserId: String(row.x_user_id),
    handle: String(row.handle),
    conversationId: String(row.conversation_id),
    rootPostId: row.root_post_id ? String(row.root_post_id) : null,
    status: row.status as FlashJob["status"],
    template: (row.template as FlashJob["template"]) ?? null,
    replyPostId: row.reply_post_id ? String(row.reply_post_id) : null,
    error: row.error ? String(row.error) : null,
    attempts: Number(row.attempts ?? 0),
    mentionCreatedAt: String(row.mention_created_at ?? row.received_at),
    receivedAt: String(row.received_at),
    readyAt: row.ready_at ? String(row.ready_at) : null,
    repliedAt: row.replied_at ? String(row.replied_at) : null,
    claimedAt: row.claimed_at ? String(row.claimed_at) : null,
    cachedText: (row.cached_text as FlashJob["cachedText"]) ?? {},
  }
}

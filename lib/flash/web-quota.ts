import { mkdir, readFile, rename, writeFile } from "node:fs/promises"
import path from "node:path"
import { dataDir } from "@/lib/paths"
import { getSupabase } from "@/lib/supabase"

/**
 * All-or-nothing admission against several fixed windows at once.
 *
 * A request is admitted only if *every* rule still has room; then every rule is
 * charged together. A rejected request charges nothing, so a client stuck on its
 * burst limit does not also burn its daily quota.
 *
 * Production: one Postgres function call (`admit_web_take`, migration 010) that takes
 * transaction-scoped advisory locks in a fixed order, so concurrent requests on many
 * serverless instances cannot both slip through the last slot, and cannot deadlock.
 * Local demo mode: the same semantics behind an in-process mutex over a JSON file.
 */
export interface QuotaRule {
  /** Short label returned on rejection: "burst", "ip", "network", "global". */
  name: string
  /** What is being counted, already anonymised (e.g. "ip:<hmac>"). */
  bucket: string
  /** Window identity, e.g. "day:2026-12-04" or "min:29421337". */
  window: string
  limit: number
  /** When this window resets, for Retry-After. */
  resetsAt: Date
}

export type Admission = { ok: true } | { ok: false; rule: string; retryAfterSeconds: number }

interface QuotaRow {
  bucket: string
  window: string
  hits: number
  expiresAt: string
}

export async function admit(rules: QuotaRule[], now = new Date()): Promise<Admission> {
  if (!rules.length) return { ok: true }
  const db = getSupabase() as { rpc(fn: string, args: Record<string, unknown>): Promise<{ data: unknown; error: { message: string } | null }> } | null
  if (db) {
    const { data, error } = await db.rpc("admit_web_take", {
      rules: rules.map((rule) => ({
        name: rule.name,
        bucket: rule.bucket,
        window: rule.window,
        limit: rule.limit,
        expires_at: rule.resetsAt.toISOString(),
      })),
    })
    if (error) throw new Error(`admit_web_take failed: ${error.message}`)
    const result = (Array.isArray(data) ? data[0] : data) as { ok: boolean; rule?: string } | null
    if (result?.ok) return { ok: true }
    return rejection(rules, result?.rule ?? rules[0]!.name, now)
  }
  return withLocalLock(async () => {
    const rows = (await readLocal()).filter((row) => Date.parse(row.expiresAt) > now.getTime())
    for (const rule of rules) {
      const row = rows.find((item) => item.bucket === rule.bucket && item.window === rule.window)
      if ((row?.hits ?? 0) >= rule.limit) return rejection(rules, rule.name, now)
    }
    for (const rule of rules) {
      const row = rows.find((item) => item.bucket === rule.bucket && item.window === rule.window)
      if (row) row.hits += 1
      else rows.push({ bucket: rule.bucket, window: rule.window, hits: 1, expiresAt: rule.resetsAt.toISOString() })
    }
    await writeLocal(rows)
    return { ok: true } as const
  })
}

function rejection(rules: QuotaRule[], name: string, now: Date): Admission {
  const rule = rules.find((item) => item.name === name) ?? rules[0]!
  return { ok: false, rule: rule.name, retryAfterSeconds: Math.max(1, Math.ceil((rule.resetsAt.getTime() - now.getTime()) / 1000)) }
}

// ---- local demo store -------------------------------------------------------

let chain: Promise<unknown> = Promise.resolve()

/** Serialise read-modify-write on the JSON file within this process. */
function withLocalLock<T>(work: () => Promise<T>): Promise<T> {
  const run = chain.then(work, work)
  chain = run.catch(() => undefined)
  return run
}

function localPath(): string {
  return path.join(dataDir(), "web-quota.json")
}

async function readLocal(): Promise<QuotaRow[]> {
  try {
    return JSON.parse(await readFile(localPath(), "utf8")) as QuotaRow[]
  } catch {
    return []
  }
}

async function writeLocal(rows: QuotaRow[]): Promise<void> {
  const file = localPath()
  await mkdir(path.dirname(file), { recursive: true })
  const temp = `${file}.${process.pid}.tmp`
  await writeFile(temp, JSON.stringify(rows))
  await rename(temp, file)
}

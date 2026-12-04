/**
 * Per-user stack for save / later / mix / drop (specs/04 §4.1, 2026-12-04).
 * Max 5 items, free (never a take), kept until mixed or 7 days after saving.
 * `angleText` is internal only and is never returned by publicStackItems.
 */
import { mkdir, readFile, rename, writeFile } from "node:fs/promises"
import path from "node:path"
import { isLens, type Lens } from "@/lib/flash/angle"
import { dataDir } from "@/lib/paths"
import { getSupabase } from "@/lib/supabase"

export const STACK_MAX = 5
export const STACK_TTL_MS = 7 * 24 * 60 * 60 * 1000

export interface StackItem {
  id: string
  xUserId: string
  handle: string
  postId: string
  url: string
  author: string
  excerpt: string
  lens: Lens | null
  /** Internal script input. Never exposed publicly. */
  angleText: string | null
  savedAt: string
  expiresAt: string
}

export type SaveOutcome =
  | { result: "saved"; count: number; item: StackItem }
  | { result: "already"; count: number }
  | { result: "full"; count: number }

export interface StackStore {
  /** Active (unexpired) items for a user, oldest first. */
  list(xUserId: string, now: Date): Promise<StackItem[]>
  insert(item: StackItem): Promise<void>
  remove(xUserId: string, postId: string): Promise<boolean>
  removeMany(xUserId: string, postIds: string[]): Promise<number>
  /**
   * Optional atomic capped insert (race-safe 5-item cap). When present, saveToStack uses it instead
   * of check-then-insert.
   */
  insertCapped?(item: StackItem, now: Date): Promise<SaveOutcome>
}

export function expiresAtFor(savedAt: Date): string {
  return new Date(savedAt.getTime() + STACK_TTL_MS).toISOString()
}

export function excerptOf(text: string, max = 140): string {
  const clean = (text ?? "").replace(/https?:\/\/\S+/g, "").replace(/\s+/g, " ").trim()
  return clean.length > max ? `${clean.slice(0, max - 1).trimEnd()}…` : clean
}

/* ---------------- file store (local demo / tests) ---------------- */

class FileStackStore implements StackStore {
  private file(): string {
    return path.join(dataDir(), "flash-stack.json")
  }
  private async read(): Promise<StackItem[]> {
    try {
      const parsed = JSON.parse(await readFile(this.file(), "utf8")) as { items?: StackItem[] }
      return parsed.items ?? []
    } catch {
      return []
    }
  }
  private async write(items: StackItem[]): Promise<void> {
    await mkdir(path.dirname(this.file()), { recursive: true })
    const tmp = `${this.file()}.${process.pid}.tmp`
    await writeFile(tmp, JSON.stringify({ items }))
    await rename(tmp, this.file())
  }
  async list(xUserId: string, now: Date): Promise<StackItem[]> {
    const all = await this.read()
    const live = all.filter((item) => Date.parse(item.expiresAt) > now.getTime())
    if (live.length !== all.length) await this.write(live)
    return live.filter((item) => item.xUserId === xUserId).sort(bySaved)
  }
  async insert(item: StackItem): Promise<void> {
    const all = await this.read()
    if (all.some((row) => row.xUserId === item.xUserId && row.postId === item.postId)) return
    all.push(item)
    await this.write(all)
  }
  async remove(xUserId: string, postId: string): Promise<boolean> {
    return (await this.removeMany(xUserId, [postId])) > 0
  }
  async removeMany(xUserId: string, postIds: string[]): Promise<number> {
    const all = await this.read()
    const ids = new Set(postIds)
    const kept = all.filter((row) => !(row.xUserId === xUserId && ids.has(row.postId)))
    if (kept.length !== all.length) await this.write(kept)
    return all.length - kept.length
  }
}

/* ---------------- Supabase store (table flash_stack_items, migration 009) ---------------- */

class SupabaseStackStore implements StackStore {
  constructor(private readonly db: NonNullable<ReturnType<typeof getSupabase>>) {}
  async list(xUserId: string, now: Date): Promise<StackItem[]> {
    // Expired rows are removed silently (no reply).
    await this.db.from("flash_stack_items").delete().lte("expires_at", now.toISOString())
    const { data, error } = await this.db
      .from("flash_stack_items")
      .select("*")
      .eq("x_user_id", xUserId)
      .order("saved_at", { ascending: true })
    if (error) throw new Error(`Supabase stack read failed: ${error.message}`)
    return ((data as Record<string, unknown>[]) ?? []).map(fromRow)
  }
  async insert(item: StackItem): Promise<void> {
    const { error } = await this.db.from("flash_stack_items").insert(toRow(item))
    if (error && error.code !== "23505") throw new Error(`Supabase stack insert failed: ${error.message}`)
  }
  /**
   * Atomic save via save_flash_stack_item() (migration 011). Falls back to the plain insert when the
   * RPC is missing (011 not applied yet): the 011 trigger still caps, and a cap rejection is
   * reported as "full".
   */
  async insertCapped(item: StackItem, now: Date): Promise<SaveOutcome> {
    const row = toRow(item)
    const { data, error } = await this.db.rpc("save_flash_stack_item", {
      p_id: row.id,
      p_x_user_id: row.x_user_id,
      p_handle: row.handle,
      p_post_id: row.post_id,
      p_url: row.url,
      p_author: row.author,
      p_excerpt: row.excerpt,
      p_lens: row.lens,
      p_angle_text: row.angle_text,
      p_saved_at: row.saved_at,
      p_expires_at: row.expires_at,
    })
    if (!error) {
      const first = (Array.isArray(data) ? data[0] : data) as { result?: string; item_count?: number } | null
      const result = first?.result
      const count = Number(first?.item_count ?? 0)
      if (result === "saved") return { result: "saved", count, item }
      if (result === "already" || result === "full") return { result, count }
      throw new Error(`Supabase stack save returned an unknown result`)
    }
    const missingRpc = error.code === "PGRST202" || /could not find the function/i.test(error.message ?? "")
    if (!missingRpc) throw new Error(`Supabase stack save failed: ${error.message}`)
    const before = await this.list(item.xUserId, now)
    if (before.some((row) => row.postId === item.postId)) return { result: "already", count: before.length }
    if (before.length >= STACK_MAX) return { result: "full", count: before.length }
    const inserted = await this.db.from("flash_stack_items").insert(row)
    if (inserted.error) {
      if (isStackFullError(inserted.error)) return { result: "full", count: STACK_MAX }
      if (inserted.error.code !== "23505") throw new Error(`Supabase stack insert failed: ${inserted.error.message}`)
    }
    const after = await this.list(item.xUserId, now)
    return { result: "saved", count: Math.min(STACK_MAX, after.length), item }
  }
  async remove(xUserId: string, postId: string): Promise<boolean> {
    return (await this.removeMany(xUserId, [postId])) > 0
  }
  async removeMany(xUserId: string, postIds: string[]): Promise<number> {
    if (!postIds.length) return 0
    const { data, error } = await this.db
      .from("flash_stack_items")
      .delete()
      .eq("x_user_id", xUserId)
      .in("post_id", postIds)
      .select("post_id")
    if (error) throw new Error(`Supabase stack delete failed: ${error.message}`)
    return Array.isArray(data) ? data.length : 0
  }
}

function isStackFullError(error: { message?: string; details?: string | null }): boolean {
  return /flash_stack_full/.test(`${error.message ?? ""} ${error.details ?? ""}`)
}

function bySaved(a: StackItem, b: StackItem): number {
  return a.savedAt.localeCompare(b.savedAt)
}

function toRow(item: StackItem): Record<string, unknown> {
  return {
    id: item.id,
    x_user_id: item.xUserId,
    handle: item.handle,
    post_id: item.postId,
    url: item.url,
    author: item.author,
    excerpt: item.excerpt,
    lens: item.lens,
    angle_text: item.angleText,
    saved_at: item.savedAt,
    expires_at: item.expiresAt,
  }
}

function fromRow(row: Record<string, unknown>): StackItem {
  return {
    id: String(row.id),
    xUserId: String(row.x_user_id),
    handle: String(row.handle ?? ""),
    postId: String(row.post_id),
    url: String(row.url ?? ""),
    author: String(row.author ?? ""),
    excerpt: String(row.excerpt ?? ""),
    lens: isLens(row.lens) ? row.lens : null,
    angleText: row.angle_text ? String(row.angle_text) : null,
    savedAt: String(row.saved_at),
    expiresAt: String(row.expires_at),
  }
}

let override: StackStore | null = null

export function setStackStore(store: StackStore | null): void {
  override = store
}

export function stackStore(): StackStore {
  if (override) return override
  const db = getSupabase()
  return db ? new SupabaseStackStore(db) : new FileStackStore()
}

export function memoryStackStore(): StackStore & { all(): StackItem[] } {
  let items: StackItem[] = []
  return {
    all: () => items.slice(),
    async list(xUserId, now) {
      items = items.filter((item) => Date.parse(item.expiresAt) > now.getTime())
      return items.filter((item) => item.xUserId === xUserId).sort(bySaved)
    },
    async insert(item) {
      if (!items.some((row) => row.xUserId === item.xUserId && row.postId === item.postId)) items.push(item)
    },
    async remove(xUserId, postId) {
      return (await this.removeMany(xUserId, [postId])) > 0
    },
    async removeMany(xUserId, postIds) {
      const ids = new Set(postIds)
      const before = items.length
      items = items.filter((row) => !(row.xUserId === xUserId && ids.has(row.postId)))
      return before - items.length
    },
  }
}

/* ---------------- operations ---------------- */

export async function saveToStack(
  input: {
    xUserId: string
    handle: string
    post: { id: string; url: string; author: string; text: string }
    lens: Lens | null
    angleText: string | null
  },
  now: Date,
  store = stackStore(),
): Promise<SaveOutcome> {
  const item: StackItem = {
    id: crypto.randomUUID(),
    xUserId: input.xUserId,
    handle: input.handle,
    postId: input.post.id,
    url: input.post.url,
    author: input.post.author,
    excerpt: excerptOf(input.post.text),
    lens: input.lens,
    angleText: input.angleText,
    savedAt: now.toISOString(),
    expiresAt: expiresAtFor(now),
  }
  if (store.insertCapped) return store.insertCapped(item, now)
  // Stores without an atomic insert (memory) serialize per process below.
  return withStackLock(input.xUserId, async () => {
    const current = await store.list(input.xUserId, now)
    if (current.some((row) => row.postId === input.post.id)) return { result: "already", count: current.length }
    if (current.length >= STACK_MAX) return { result: "full", count: current.length }
    await store.insert(item)
    const after = await store.list(input.xUserId, now)
    return { result: "saved", count: Math.min(STACK_MAX, after.length), item }
  })
}

/* Per-process, per-user mutex for stores that cannot insert atomically (file / memory). */
const stackLocks = new Map<string, Promise<unknown>>()

async function withStackLock<T>(xUserId: string, fn: () => Promise<T>): Promise<T> {
  const prev = stackLocks.get(xUserId) ?? Promise.resolve()
  let release: () => void = () => {}
  const gate = new Promise<void>((resolve) => {
    release = resolve
  })
  const chained = prev.then(() => gate)
  stackLocks.set(xUserId, chained)
  await prev.catch(() => undefined)
  try {
    return await fn()
  } finally {
    release()
    if (stackLocks.get(xUserId) === chained) stackLocks.delete(xUserId)
  }
}

export async function dropFromStack(
  xUserId: string,
  postId: string,
  now: Date,
  store = stackStore(),
): Promise<{ removed: boolean; count: number }> {
  const current = await store.list(xUserId, now)
  if (!current.some((item) => item.postId === postId)) return { removed: false, count: current.length }
  await store.remove(xUserId, postId)
  return { removed: true, count: current.length - 1 }
}

export interface PublicStackItem {
  post_id: string
  url: string
  author: string
  excerpt: string
  saved_at: string
  expires_at: string
  lens: Lens | null
}

/** Public view: labels only, never the angle wording. */
export function publicStackItems(items: StackItem[]): PublicStackItem[] {
  return items.map((item) => ({
    post_id: item.postId,
    url: item.url,
    author: item.author,
    excerpt: item.excerpt,
    saved_at: item.savedAt,
    expires_at: item.expiresAt,
    lens: item.lens,
  }))
}

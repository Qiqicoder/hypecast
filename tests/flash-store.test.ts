import assert from "node:assert/strict"
import { mkdtempSync, rmSync } from "node:fs"
import { tmpdir } from "node:os"
import path from "node:path"
import { pathToFileURL } from "node:url"
import test from "node:test"
import { readEpisodeAudio } from "../lib/jobs/store"
import type { FlashJob } from "../lib/flash/types"
import { saveUser, getUserById } from "../lib/x/store"

const dir = mkdtempSync(path.join(tmpdir(), "hypecast-remote-"))
process.env.HYPECAST_DATA_DIR = dir
process.env.X_MOCK = "1"
delete process.env.SUPABASE_URL
delete process.env.SUPABASE_SERVICE_ROLE_KEY

const tables: Record<string, Array<Record<string, unknown>>> = {
  flashes: [],
  flash_usage: [],
  alerts: [],
  x_users: [],
  mentions: [],
  x_bot_state: [],
}
const audio = new Map<string, Buffer>()
const keys: Record<string, string> = {
  flashes: "id",
  flash_usage: "day",
  alerts: "id",
  x_users: "x_user_id",
  mentions: "post_id",
  x_bot_state: "id",
}

class Query implements PromiseLike<{ data: unknown; error: { code?: string; message: string } | null }> {
  private filters: Array<[string, unknown]> = []
  private mode: "select" | "insert" | "upsert" = "select"
  private payload: Record<string, unknown> | null = null

  constructor(private table: string) {}

  select() {
    return this
  }

  eq(column: string, value: unknown) {
    this.filters.push([column, value])
    return this
  }

  insert(row: Record<string, unknown>) {
    this.mode = "insert"
    this.payload = { ...row }
    return this
  }

  upsert(row: Record<string, unknown>) {
    this.mode = "upsert"
    this.payload = { ...row }
    return this
  }

  maybeSingle() {
    return Promise.resolve(this.run(true))
  }

  then<T = { data: unknown; error: { code?: string; message: string } | null }, R = never>(
    resolve?: ((value: { data: unknown; error: { code?: string; message: string } | null }) => T | PromiseLike<T>) | null,
    reject?: ((reason: unknown) => R | PromiseLike<R>) | null,
  ): Promise<T | R> {
    try {
      const value = this.run(false)
      return Promise.resolve(resolve ? resolve(value) : (value as unknown as T))
    } catch (error) {
      if (reject) return Promise.resolve(reject(error))
      return Promise.reject(error)
    }
  }

  private run(single: boolean) {
    const rows = tables[this.table] ?? (tables[this.table] = [])
    if (this.mode === "insert" && this.payload) {
      if (this.table === "flashes" && rows.some((row) => row.mention_id === this.payload?.mention_id)) {
        return { data: null, error: { code: "23505", message: "duplicate mention" } }
      }
      if (this.table === "alerts" && rows.some((row) => row.day === this.payload?.day && row.kind === this.payload?.kind)) {
        return { data: null, error: { code: "23505", message: "duplicate alert" } }
      }
      rows.push(this.payload)
      return { data: single ? this.payload : [this.payload], error: null }
    }
    if (this.mode === "upsert" && this.payload) {
      const key = keys[this.table] ?? "id"
      const index = rows.findIndex((row) => row[key] === this.payload?.[key])
      if (index >= 0) rows[index] = { ...rows[index], ...this.payload }
      else rows.push(this.payload)
      return { data: this.payload, error: null }
    }
    const matched = rows.filter((row) => this.filters.every(([column, value]) => row[column] === value))
    return { data: single ? (matched[0] ?? null) : matched, error: null }
  }
}

const fake = {
  from(table: string) {
    return new Query(table)
  },
  storage: {
    from() {
      return {
        async download(name: string) {
          const file = audio.get(name)
          if (!file) return { data: null, error: { message: "missing" } }
          return { data: new Blob([new Uint8Array(file)]), error: null }
        },
      }
    },
  },
}

;(globalThis as { __hypecastSupabase?: unknown }).__hypecastSupabase = fake

async function loadStore(salt: string) {
  const href = pathToFileURL(path.resolve("lib/flash/store.ts")).href
  return import(`${href}?salt=${salt}`)
}

test("a fresh module reads takes from Supabase when /tmp is empty", async () => {
  const id = "5f9f30f8-725b-4828-83d9-2b85b4a75f40"
  const job: FlashJob = {
    id,
    mentionId: "2128261779855733081",
    xUserId: "7",
    handle: "ziying_qi",
    conversationId: "900",
    rootPostId: "900",
    status: "queued",
    template: null,
    ackReplyPostId: "ack",
    readyReplyPostId: null,
    error: null,
    attempts: 0,
    mentionCreatedAt: "2026-12-02T18:00:00.000Z",
    receivedAt: "2026-12-02T18:00:00.000Z",
    readyAt: null,
    repliedAt: null,
    claimedAt: null,
    updatedAt: "2026-12-02T18:00:00.000Z",
    cachedText: { audioUrl: `/api/episodes/${id}/audio` },
  }
  const first = await loadStore("1")
  assert.ok(await first.insertFlash(job))
  await first.bumpUsage("2026-12-02", (usage: { reads: number }) => {
    usage.reads += 1
  })
  await first.addAlert("2026-12-02", "replies", "replies are high")
  await saveUser({
    xUserId: "7",
    handle: "ziying_qi",
    plan: "free",
    createdAt: "2020-01-01T00:00:00.000Z",
    unsubscribedAt: "2026-12-02T18:00:00.000Z",
  })

  rmSync(dir, { recursive: true, force: true })
  const second = await loadStore("2")
  const loaded = await second.getFlash(id)
  assert.equal(loaded?.handle, "ziying_qi")
  assert.equal(loaded?.cachedText.audioUrl, `/api/episodes/${id}/audio`)
  assert.equal((await second.usageFor("2026-12-02")).reads, 1)
  assert.equal((await second.listAlerts()).length, 1)
  const stopped = await getUserById("7")
  assert.ok(stopped?.unsubscribedAt)

  const row = tables.flashes[0]
  assert.ok(row)
  row.status = "ready"
  const reread = await second.getFlash(id)
  assert.equal(reread?.status, "ready")

  audio.set(`${id}.mp3`, Buffer.from("RIFFremote-audio"))
  const bytes = await readEpisodeAudio(id)
  assert.equal(bytes?.toString(), "RIFFremote-audio")
})

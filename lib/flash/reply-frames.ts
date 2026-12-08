/**
 * Rotating ready-reply frames (Ziying, 2026-12-07). Built around the takeaway and the one episode link.
 * The "Automated · built by @ziying_qi" footer stays the fixed closing line under every frame.
 *
 * Rotation is durable: the frame index is stored on the mention's `flash_replies` ledger row
 * (column `frame`, chosen when the reply is claimed), so the next ready reply continues from the
 * last frame used even across cold starts. Falls back to a local file without Supabase.
 */
import { mkdir, readFile, rename, writeFile } from "node:fs/promises"
import path from "node:path"
import { dataDir } from "@/lib/paths"
import { getSupabase } from "@/lib/supabase"

export interface ReplyFrame {
  /** Text before the takeaway (after "@handle "). May be empty. */
  pre: string
  /** Text after the takeaway, same line. May be empty. */
  post: string
}

export const READY_FRAMES: ReplyFrame[] = [
  { pre: "", post: "" },
  { pre: "Here's your take in one line: ", post: "" },
  { pre: "Your episode is ready. The takeaway: ", post: "" },
  { pre: "", post: " That's the short version; the full episode is below." },
  { pre: "We made your take. Bottom line: ", post: "" },
  { pre: "Quick takeaway from your episode: ", post: "" },
  { pre: "Your take is ready to listen to. In short: ", post: "" },
  { pre: "", post: " Your full episode is ready below." },
]

export function frameCount(): number {
  return READY_FRAMES.length
}

export function frameLead(handle: string, frame: number, takeaway: string, suffix = ""): string {
  const f = READY_FRAMES[((frame % READY_FRAMES.length) + READY_FRAMES.length) % READY_FRAMES.length]!
  return `@${handle} ${f.pre}${takeaway}${f.post}${suffix}`
}

export function nextFrameIndex(last: number | null): number {
  return last === null ? 0 : (last + 1) % READY_FRAMES.length
}

/** Frame already assigned to this mention (retries reuse it), else the next one after the last used. */
export async function frameForMention(mentionId: string): Promise<number> {
  const db = getSupabase()
  if (!db) {
    const state = await readState()
    const own = state.assigned[mentionId]
    if (own !== undefined) return own
    const frame = nextFrameIndex(state.last)
    state.assigned[mentionId] = frame
    state.last = frame
    await writeState(state)
    return frame
  }
  const own = await db.from("flash_replies").select("frame").eq("mention_id", mentionId).maybeSingle()
  if (own.error) throw new Error(`Reply frame read failed: ${own.error.message}`)
  if (own.data && typeof own.data.frame === "number") return own.data.frame
  const last = await db
    .from("flash_replies")
    .select("frame, claimed_at")
    .not("frame", "is", null)
    .order("claimed_at", { ascending: false })
    .limit(1)
    .maybeSingle()
  if (last.error) throw new Error(`Reply frame read failed: ${last.error.message}`)
  const frame = nextFrameIndex(last.data && typeof last.data.frame === "number" ? last.data.frame : null)
  const upd = await db.from("flash_replies").update({ frame }).eq("mention_id", mentionId).is("frame", null)
  if (upd.error) console.error("Reply frame write failed", upd.error.message)
  return frame
}

interface FileState {
  last: number | null
  assigned: Record<string, number>
}

function file(): string {
  return path.join(dataDir(), "flash-reply-frames.json")
}

async function readState(): Promise<FileState> {
  try {
    return JSON.parse(await readFile(file(), "utf8")) as FileState
  } catch {
    return { last: null, assigned: {} }
  }
}

async function writeState(state: FileState): Promise<void> {
  await mkdir(path.dirname(file()), { recursive: true })
  const tmp = `${file()}.${process.pid}.tmp`
  await writeFile(tmp, JSON.stringify(state))
  await rename(tmp, file())
}

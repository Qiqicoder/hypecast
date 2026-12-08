/**
 * One public reply per mention (Ziying, 2026-12-07).
 *
 * Before any reply to a mention is posted, the mention id is claimed in `flash_replies`
 * (primary key). A second claim fails, so retries, re-polls, the held-reply sweep, and in-place
 * redos can never post a second reply to the same mention. A claim is released only when the post
 * itself failed and no reply id was recorded.
 */
import { mkdir, readFile, rename, writeFile } from "node:fs/promises"
import path from "node:path"
import { dataDir } from "@/lib/paths"
import { getSupabase } from "@/lib/supabase"

interface LedgerRow {
  mention_id: string
  kind: string
  reply_post_id: string | null
  claimed_at: string
  posted_at: string | null
}

/** True when this caller now owns the single reply for `mentionId`. */
export async function claimReply(mentionId: string, kind: string): Promise<boolean> {
  const db = getSupabase()
  const row: LedgerRow = { mention_id: mentionId, kind, reply_post_id: null, claimed_at: new Date().toISOString(), posted_at: null }
  if (!db) {
    const rows = await readRows()
    if (rows.some((item) => item.mention_id === mentionId)) return false
    rows.push(row)
    await writeRows(rows)
    return true
  }
  const { error } = await db.from("flash_replies").insert(row)
  if (error?.code === "23505") return false
  if (error) throw new Error(`Reply ledger claim failed: ${error.message}`)
  return true
}

export async function confirmReply(mentionId: string, replyPostId: string): Promise<void> {
  const db = getSupabase()
  const posted = new Date().toISOString()
  if (!db) {
    const rows = await readRows()
    const item = rows.find((entry) => entry.mention_id === mentionId)
    if (item) {
      item.reply_post_id = replyPostId
      item.posted_at = posted
      await writeRows(rows)
    }
    return
  }
  const { error } = await db.from("flash_replies").update({ reply_post_id: replyPostId, posted_at: posted }).eq("mention_id", mentionId)
  if (error) console.error("Reply ledger confirm failed", error.message)
}

/** Free the claim after a failed post, so a later retry of the same single reply may run. */
export async function releaseReply(mentionId: string): Promise<void> {
  const db = getSupabase()
  if (!db) {
    const rows = await readRows()
    await writeRows(rows.filter((entry) => !(entry.mention_id === mentionId && !entry.reply_post_id)))
    return
  }
  const { error } = await db.from("flash_replies").delete().eq("mention_id", mentionId).is("reply_post_id", null)
  if (error) console.error("Reply ledger release failed", error.message)
}

export async function hasReplied(mentionId: string): Promise<boolean> {
  const db = getSupabase()
  if (!db) return (await readRows()).some((entry) => entry.mention_id === mentionId)
  const { data, error } = await db.from("flash_replies").select("mention_id").eq("mention_id", mentionId).maybeSingle()
  if (error) throw new Error(`Reply ledger read failed: ${error.message}`)
  return Boolean(data)
}

function file(): string {
  return path.join(dataDir(), "flash-replies.json")
}

async function readRows(): Promise<LedgerRow[]> {
  try {
    return JSON.parse(await readFile(file(), "utf8")) as LedgerRow[]
  } catch {
    return []
  }
}

async function writeRows(rows: LedgerRow[]): Promise<void> {
  const target = file()
  await mkdir(path.dirname(target), { recursive: true })
  const tmp = `${target}.${process.pid}.tmp`
  await writeFile(tmp, JSON.stringify(rows))
  await rename(tmp, target)
}

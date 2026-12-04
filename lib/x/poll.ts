import { ingestFlash } from "@/lib/flash/ingest"
import { parseMentionCommand } from "@/lib/flash/commands"
import { hypecastPaused } from "@/lib/flash/limits"
import { wantsStop } from "@/lib/x/ack"
import { createXClient } from "@/lib/x/client"
import {
  getMention,
  getSinceId,
  getUserById,
  listMentions,
  saveMention,
  saveUser,
  setSinceId,
} from "@/lib/x/store"
import type { MentionRecord, MentionStatus, XClient, XPost, XUser, XUserRecord } from "@/lib/x/types"

const FREE_DAILY_CAP = 3
const MIN_ACCOUNT_AGE_MS = 30 * 24 * 60 * 60 * 1000

export interface PollResult {
  scanned: number
  queued: number
  skipped: number
  replies: number
  sinceId: string | null
}

export async function pollMentions(options: { client?: XClient; now?: Date } = {}): Promise<PollResult> {
  const now = options.now ?? new Date()
  if (hypecastPaused()) {
    return { scanned: 0, queued: 0, skipped: 0, replies: 0, sinceId: await getSinceId() }
  }
  const client = options.client ?? createXClient(now)
  const sinceId = await getSinceId()
  const page = await client.getMentions(sinceId ?? undefined)
  const users = new Map(page.users.map((user) => [user.id, user]))
  const posts = [...page.posts].sort((a, b) => (BigInt(a.id) < BigInt(b.id) ? -1 : 1))
  const result: PollResult = { scanned: posts.length, queued: 0, skipped: 0, replies: 0, sinceId }
  let cursor = sinceId

  for (const post of posts) {
    const existing = await getMention(post.id)
    if (existing) {
      cursor = post.id
      continue
    }
    const author = post.author ?? users.get(post.authorId)
    const outcome = await processMention(post, author, client, now)
    if (outcome.queued) result.queued += 1
    else result.skipped += 1
    if (outcome.replied) result.replies += 1
    cursor = post.id
  }

  if (cursor && cursor !== sinceId) await setSinceId(cursor)
  result.sinceId = cursor
  return result
}

async function processMention(
  post: XPost,
  author: XUser | undefined,
  client: XClient,
  now: Date,
): Promise<{ queued: boolean; replied: boolean }> {
  const createdAt = post.createdAt || now.toISOString()
  const flash = author ? await ingestFlash(post, author, client, now) : { queued: false, replied: false }
  await rememberDaily(post, author, createdAt, now)
  return flash
}

/** Keeps yesterday's personal-episode queue. Flash owns every public reply. */
async function rememberDaily(post: XPost, author: XUser | undefined, createdAt: string, now: Date): Promise<void> {
  if (!isReplyOrQuote(post)) {
    await remember(post, author, "skipped_not_reply", createdAt)
    return
  }
  // Stack commands (save / later / mix / drop) belong to the flash stack, not the personal-episode queue.
  if (parseMentionCommand(post.text).command !== "take") {
    await remember(post, author, "skipped_not_reply", createdAt)
    return
  }
  if (wantsStop(post.text)) {
    await remember(post, author, "unsubscribed", createdAt, undefined, now)
    return
  }
  if (!author || accountTooYoung(author, now)) {
    await remember(post, author, "skipped_young", createdAt)
    return
  }
  if (!hasAvatar(author)) {
    await remember(post, author, "skipped_no_avatar", createdAt)
    return
  }
  const mentions = await listMentions()
  const duplicate = mentions.some(
    (mention) =>
      mention.xUserId === author.id &&
      mention.conversationId === post.conversationId &&
      (mention.status === "queued" || mention.status === "built"),
  )
  if (duplicate) {
    await remember(post, author, "skipped_duplicate", createdAt)
    return
  }
  const day = utcDay(createdAt)
  const used = mentions.filter(
    (mention) =>
      mention.xUserId === author.id &&
      utcDay(mention.createdAt) === day &&
      (mention.status === "queued" || mention.status === "built"),
  ).length
  if (used >= FREE_DAILY_CAP) {
    await remember(post, author, "skipped_quota", createdAt)
    return
  }
  await remember(post, author, "queued", createdAt)
}

async function remember(
  post: XPost,
  author: XUser | undefined,
  status: MentionStatus,
  createdAt: string,
  ackText?: string,
  now?: Date,
): Promise<void> {
  if (author) await ensureUser(author, status === "unsubscribed" ? (now ?? new Date()).toISOString() : undefined)
  const mention: MentionRecord = {
    postId: post.id,
    xUserId: author?.id ?? post.authorId,
    conversationId: post.conversationId,
    status,
    createdAt,
    ackText,
  }
  await saveMention(mention)
}

async function ensureUser(author: XUser, unsubscribedAt?: string): Promise<XUserRecord> {
  const existing = await getUserById(author.id)
  const user: XUserRecord = {
    xUserId: author.id,
    handle: author.username.replace(/^@/, ""),
    plan: "free",
    createdAt: existing?.createdAt ?? new Date().toISOString(),
    unsubscribedAt: unsubscribedAt ?? existing?.unsubscribedAt,
  }
  if (unsubscribedAt) user.unsubscribedAt = unsubscribedAt
  await saveUser(user)
  return user
}

function isReplyOrQuote(post: XPost): boolean {
  return Boolean(post.referencedTweets?.some((ref) => ref.type === "replied_to" || ref.type === "quoted"))
}

function accountTooYoung(author: XUser, now: Date): boolean {
  if (!author.createdAt) return true
  const created = Date.parse(author.createdAt)
  if (Number.isNaN(created)) return true
  return now.getTime() - created < MIN_ACCOUNT_AGE_MS
}

function hasAvatar(author: XUser): boolean {
  const url = author.profileImageUrl?.trim()
  if (!url) return false
  return !url.includes("default_profile")
}

export function utcDay(iso: string): string {
  const date = new Date(iso)
  const year = date.getUTCFullYear()
  const month = String(date.getUTCMonth() + 1).padStart(2, "0")
  const day = String(date.getUTCDate()).padStart(2, "0")
  return `${year}-${month}-${day}`
}

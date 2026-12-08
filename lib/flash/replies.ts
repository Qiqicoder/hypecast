import { pacificDay, readyReplyEnabled, repliesEnabled, replyCap } from "@/lib/flash/limits"
import { claimReply, confirmReply, releaseReply } from "@/lib/flash/reply-ledger"
import { bumpUsage, usageFor } from "@/lib/flash/store"
import { textForXReply } from "@/lib/flash/templates"
import type { XClient } from "@/lib/x/types"

const BACKOFF_MS = [5_000, 15_000, 45_000, 120_000, 300_000]

/** HTTP status from an error thrown by the X client ("X reply failed (403). ..."), or null (timeout, network). */
export function replyErrorStatus(error: unknown): number | null {
  const message = error instanceof Error ? error.message : String(error)
  const match = message.match(/\((\d{3})\)/)
  return match ? Number(match[1]) : null
}

/** A 4xx other than 408/429 is X refusing this reply. Retrying the same request cannot succeed. */
export function isPermanentReplyError(status: number | null): boolean {
  return status !== null && status >= 400 && status < 500 && status !== 408 && status !== 429
}

/** Short, secret-free description of a failed reply for the job record. */
export function describeReplyError(error: unknown): string {
  const message = error instanceof Error ? error.message : String(error)
  return message.replace(/\s+/g, " ").slice(0, 240)
}

export interface ReplyAttempt {
  id: string | null
  /** Last failure, kept on the job so a held reply can be explained later. */
  error?: string
  /** True when the reply was posted under the fallback post, not the mention. */
  usedFallback?: boolean
  attempts: number
  nextReplyAt: string | null
  gaveUp: boolean
  /** True when this mention already has its one reply (ledger claim refused). Nothing was posted. */
  alreadyReplied?: boolean
}

/**
 * Post one reply. Only a successful X post counts against the daily cap.
 * Failures retry up to 3 times (5s, 15s, 45s). Held replies wait for cap room
 * and only on the same Pacific day as `receivedAt`.
 */
export async function deliverReply(options: {
  client: XClient
  mentionId: string
  text: string
  handle: string
  now: Date
  receivedAt: string
  attempts: number
  nextReplyAt: string | null
  /**
   * When X refuses the reply to `mentionId` with a 4xx (self-serve API only allows replies to a post
   * that mentions us), try once as a reply to this post instead, normally our own earlier reply in
   * the same thread. A reply to our own post is always allowed.
   */
  fallbackReplyTo?: string | null
  /** Total attempts for transient errors (429, 5xx, timeouts). Default 3. */
  maxAttempts?: number
  /** Ledger label for this mention's single reply ("ready", "failure", ...). */
  kind?: string
  /**
   * Builds the reply text after this mention's single reply is claimed (and before posting), e.g. to
   * pick the next rotating ready frame durably. Falls back to `text` if it throws.
   */
  prepare?: () => Promise<string>
}): Promise<ReplyAttempt> {
  const { client, mentionId, text, handle, now, receivedAt } = options
  const maxAttempts = Math.max(1, options.maxAttempts ?? 3)
  let attempts = options.attempts
  if (options.nextReplyAt && Date.parse(options.nextReplyAt) > now.getTime()) {
    return { id: null, attempts, nextReplyAt: options.nextReplyAt, gaveUp: false }
  }
  if (pacificDay(now) !== pacificDay(new Date(receivedAt)) && attempts > 0) {
    return { id: null, attempts, nextReplyAt: null, gaveUp: true }
  }
  const day = pacificDay(now)
  const usage = await usageFor(day)
  if (usage.replies >= replyCap()) {
    return { id: null, attempts, nextReplyAt: null, gaveUp: false }
  }
  let outbound = textForXReply(text, handle)
  if (!repliesEnabled()) {
    console.info(`Dry-run reply to ${mentionId}: ${outbound}`)
    return { id: "dry-run", attempts, nextReplyAt: null, gaveUp: false }
  }
  // One reply per mention, enforced in the database before anything is posted.
  if (!(await claimReply(mentionId, options.kind ?? "reply"))) {
    console.info(`Mention ${mentionId} already has its reply. Not posting again.`)
    return { id: null, attempts, nextReplyAt: null, gaveUp: true, alreadyReplied: true, error: "Mention already has its one reply." }
  }
  if (options.prepare) {
    try {
      outbound = textForXReply(await options.prepare(), handle)
    } catch (error) {
      console.error("Reply prepare failed, using the default text", error)
    }
  }
  let lastError: unknown
  try {
    const reply = await client.replyTo(mentionId, outbound)
    await confirmReply(mentionId, reply.id)
    await bumpUsage(day, (row) => {
      row.replies += 1
    })
    return { id: reply.id, attempts, nextReplyAt: null, gaveUp: false }
  } catch (error) {
    lastError = error
    console.error(`Reply to ${mentionId} failed`, describeReplyError(error))
  }
  const status = replyErrorStatus(lastError)
  const permanent = isPermanentReplyError(status)
  if (permanent && options.fallbackReplyTo && options.fallbackReplyTo !== mentionId) {
    try {
      const reply = await client.replyTo(options.fallbackReplyTo, outbound)
      await confirmReply(mentionId, reply.id)
      await bumpUsage(day, (row) => {
        row.replies += 1
      })
      return { id: reply.id, attempts, nextReplyAt: null, gaveUp: false, usedFallback: true }
    } catch (error) {
      lastError = error
      console.error(`Fallback reply for ${mentionId} failed`, describeReplyError(error))
    }
  }
  attempts += 1
  const error = describeReplyError(lastError)
  // A refusal (403 and friends) will not change on retry: give up now instead of burning attempts.
  if (permanent || attempts >= maxAttempts) return { id: null, attempts: Math.max(attempts, permanent ? maxAttempts : attempts), nextReplyAt: null, gaveUp: true, error }
  // Retry later only when X clearly answered with an error status (429, 5xx): nothing was posted, so the
  // claim is freed. A timeout or network error may hide a posted reply, so the claim stays and this
  // mention is never replied to again.
  if (status === null) return { id: null, attempts, nextReplyAt: null, gaveUp: true, error }
  await releaseReply(mentionId)
  const wait = BACKOFF_MS[Math.min(attempts - 1, BACKOFF_MS.length - 1)] ?? 300_000
  return { id: null, attempts, nextReplyAt: new Date(now.getTime() + wait).toISOString(), gaveUp: false, error }
}

/** The ready (or failure) reply is the only reply. Kept for the READY_REPLY_ENABLED kill switch. */
export function secondReplyAllowed(): boolean {
  return readyReplyEnabled()
}

import { pacificDay, readyReplyEnabled, repliesEnabled, replyCap } from "@/lib/flash/limits"
import { bumpUsage, usageFor } from "@/lib/flash/store"
import { textForXReply } from "@/lib/flash/templates"
import type { XClient } from "@/lib/x/types"

const BACKOFF_MS = [5_000, 15_000, 45_000]

export interface ReplyAttempt {
  id: string | null
  attempts: number
  nextReplyAt: string | null
  gaveUp: boolean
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
}): Promise<ReplyAttempt> {
  const { client, mentionId, text, handle, now, receivedAt } = options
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
  const outbound = textForXReply(text, handle)
  if (!repliesEnabled()) {
    console.info(`Dry-run reply to ${mentionId}: ${outbound}`)
    return { id: "dry-run", attempts, nextReplyAt: null, gaveUp: false }
  }
  try {
    const reply = await client.replyTo(mentionId, outbound)
    await bumpUsage(day, (row) => {
      row.replies += 1
    })
    return { id: reply.id, attempts, nextReplyAt: null, gaveUp: false }
  } catch (error) {
    attempts += 1
    console.error(`Reply to ${mentionId} failed (${attempts}/3)`, error)
    if (attempts >= 3) return { id: null, attempts, nextReplyAt: null, gaveUp: true }
    const wait = BACKOFF_MS[Math.min(attempts - 1, BACKOFF_MS.length - 1)] ?? 45_000
    return { id: null, attempts, nextReplyAt: new Date(now.getTime() + wait).toISOString(), gaveUp: false }
  }
}

export function secondReplyAllowed(): boolean {
  return readyReplyEnabled()
}

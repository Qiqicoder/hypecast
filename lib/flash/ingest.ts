import {
  flashesPerDay,
  hypecastPaused,
  maxUsersPerDay,
  pacificDay,
  readCap,
  repliesEnabled,
  replyCap,
} from "@/lib/flash/limits"
import { deliverReply } from "@/lib/flash/replies"
import { addAlert, bumpUsage, insertFlash, listFlashes, saveFlash, usageFor } from "@/lib/flash/store"
import {
  pageUrl,
  takeUrl,
  templateD1,
  templateR0,
  templateS1,
  templateT2,
  templateT3,
  textForXReply,
} from "@/lib/flash/templates"
import type { FlashJob } from "@/lib/flash/types"
import { wantsStop } from "@/lib/x/ack"
import { getUserById, saveUser } from "@/lib/x/store"
import type { XClient, XPost, XUser } from "@/lib/x/types"

export async function ingestFlash(
  post: XPost,
  author: XUser | undefined,
  client: XClient,
  now: Date,
): Promise<{ queued: boolean; replied: boolean }> {
  if (hypecastPaused()) return { queued: false, replied: false }
  if (!author) return { queued: false, replied: false }
  const handle = author.username.replace(/^@/, "")
  const day = pacificDay(now)
  await bumpUsage(day, (usage) => {
    usage.reads += 1
  })
  await maybeAlert(day)

  const existingUser = await getUserById(author.id)
  if (existingUser?.unsubscribedAt) return { queued: false, replied: false }

  if (wantsStop(post.text)) {
    await saveUser({
      xUserId: author.id,
      handle,
      plan: "free",
      createdAt: existingUser?.createdAt ?? now.toISOString(),
      unsubscribedAt: now.toISOString(),
    })
    const sent = await sendTemplate(client, post.id, templateS1(handle, pageUrl(handle)), "s1", day, handle)
    return { queued: false, replied: sent }
  }

  const flashes = await listFlashes()
  if (flashes.some((job) => job.mentionId === post.id)) return { queued: false, replied: false }
  if (!isReplyOrQuote(post)) {
    if (flashes.some((job) => job.xUserId === author.id && job.template === "t2")) {
      return { queued: false, replied: false }
    }
    const sent = await sendTemplate(client, post.id, templateT2(handle, pageUrl(handle)), "t2", day, handle)
    if (sent) await insertNotice(post, author, handle, "t2", now)
    return { queued: false, replied: sent }
  }

  const thread = await resolveThread(post, client)
  if (thread.bare) {
    if (flashes.some((job) => job.xUserId === author.id && job.template === "t2")) {
      return { queued: false, replied: false }
    }
    const sent = await sendTemplate(client, post.id, templateT2(handle, pageUrl(handle)), "t2", day, handle)
    if (sent) await insertNotice(post, author, handle, "t2", now)
    return { queued: false, replied: sent }
  }

  const prior = flashes.find(
    (job) => job.xUserId === author.id && job.conversationId === post.conversationId && countsAsTake(job),
  )
  if (prior) {
    const sent = await sendTemplate(client, post.id, templateD1(handle, takeUrl(prior.id)), "d1", day, handle)
    return { queued: false, replied: sent }
  }

  const used = flashes.filter((job) => job.xUserId === author.id && pacificDay(new Date(job.receivedAt)) === day && countsAsTake(job)).length
  if (used >= flashesPerDay()) {
    const alreadyTold = flashes.some(
      (job) => job.xUserId === author.id && job.template === "t3" && pacificDay(new Date(job.receivedAt)) === day,
    )
    if (alreadyTold) return { queued: false, replied: false }
    const sent = await sendTemplate(client, post.id, templateT3(handle, pageUrl(handle)), "t3", day, handle)
    if (sent) await insertNotice(post, author, handle, "t3", now)
    return { queued: false, replied: sent }
  }

  const usersToday = new Set(
    flashes
      .filter((job) => job.cachedText.origin !== "web" && pacificDay(new Date(job.receivedAt)) === day && countsAsTake(job))
      .map((job) => job.xUserId),
  )
  if (!usersToday.has(author.id) && usersToday.size >= maxUsersPerDay()) {
    console.info(`Flash user cap reached. No job for @${handle}.`)
    return { queued: false, replied: false }
  }

  const usage = await usageFor(day)
  if (usage.replies >= replyCap()) {
    console.info(`Reply cap reached. No take started for @${handle}.`)
    return { queued: false, replied: false }
  }

  const job: FlashJob = {
    id: crypto.randomUUID(),
    mentionId: post.id,
    xUserId: author.id,
    handle,
    conversationId: post.conversationId,
    rootPostId: thread.rootId,
    status: "queued",
    template: null,
    ackReplyPostId: null,
    readyReplyPostId: null,
    error: null,
    attempts: 0,
    mentionCreatedAt: post.createdAt || now.toISOString(),
    receivedAt: now.toISOString(),
    readyAt: null,
    repliedAt: null,
    claimedAt: null,
    updatedAt: now.toISOString(),
    cachedText: {},
  }
  const inserted = await insertFlash(job)
  if (!inserted) return { queued: false, replied: false }
  await bumpUsage(day, (row) => {
    if (!row.users.includes(author.id)) row.users.push(author.id)
  })
  const ack = await deliverReply({
    client,
    mentionId: post.id,
    text: templateR0(handle, takeUrl(job.id)),
    handle,
    now,
    receivedAt: job.receivedAt,
    attempts: 0,
    nextReplyAt: null,
  })
  if (ack.id) job.ackReplyPostId = ack.id
  else {
    job.cachedText.ackAttempts = ack.attempts
    job.cachedText.ackNextAt = ack.nextReplyAt
  }
  await saveFlash(job)
  return { queued: true, replied: Boolean(ack.id) }
}

export async function sendTemplate(
  client: XClient,
  postId: string,
  text: string,
  template: FlashJob["template"],
  day: string,
  handle?: string,
): Promise<boolean> {
  const usage = await usageFor(day)
  if (usage.replies >= replyCap()) {
    console.info(`Reply cap reached. Held template ${template} for ${postId}.`)
    return false
  }
  const outbound = handle ? textForXReply(text, handle) : text
  if (!repliesEnabled()) {
    console.info(`Dry-run reply ${template} to ${postId}: ${outbound}`)
    return true
  }
  await client.replyTo(postId, outbound)
  await bumpUsage(day, (row) => {
    row.replies += 1
  })
  await maybeAlert(day)
  return true
}

async function insertNotice(post: XPost, author: XUser, handle: string, template: "t2" | "t3", now: Date): Promise<void> {
  await insertFlash({
    id: crypto.randomUUID(),
    mentionId: post.id,
    xUserId: author.id,
    handle,
    conversationId: post.conversationId,
    rootPostId: rootId(post),
    status: "skipped",
    template,
    ackReplyPostId: null,
    readyReplyPostId: null,
    error: null,
    attempts: 0,
    mentionCreatedAt: post.createdAt || now.toISOString(),
    receivedAt: now.toISOString(),
    readyAt: null,
    repliedAt: now.toISOString(),
    claimedAt: null,
    updatedAt: now.toISOString(),
    cachedText: {},
  })
}

/** Walk past the bot's own replies to the original post. A standalone bot post is a bare @. */
async function resolveThread(post: XPost, client: XClient): Promise<{ bare: boolean; rootId: string | null }> {
  const parent = post.referencedTweets?.find((ref) => ref.type === "replied_to" || ref.type === "quoted")
  if (!parent) return { bare: true, rootId: null }
  const bot = process.env.X_BOT_USER_ID?.trim()
  if (!bot) return { bare: false, rootId: parent.id }
  let current = parent.id
  for (let hop = 0; hop < 5; hop += 1) {
    const ancestor = await client.getPost(current)
    await bumpUsage(pacificDay(new Date()), (usage) => {
      usage.reads += 1
    })
    if (!ancestor) return { bare: false, rootId: current }
    if (ancestor.authorId !== bot) {
      const root = ancestor.conversationId || ancestor.id
      return { bare: false, rootId: root }
    }
    const up = ancestor.referencedTweets?.find((ref) => ref.type === "replied_to" || ref.type === "quoted")
    if (!up) return { bare: true, rootId: null }
    current = up.id
  }
  return { bare: false, rootId: current }
}

function countsAsTake(job: FlashJob): boolean {
  if (job.template === "t2" || job.template === "t3" || job.template === "t4" || job.template === "d1" || job.template === "s1") {
    return false
  }
  return job.status !== "skipped" && job.status !== "failed"
}

function isReplyOrQuote(post: XPost): boolean {
  return Boolean(post.referencedTweets?.some((ref) => ref.type === "replied_to" || ref.type === "quoted"))
}

function rootId(post: XPost): string | null {
  const parent = post.referencedTweets?.find((ref) => ref.type === "replied_to" || ref.type === "quoted")
  return parent?.id ?? post.conversationId ?? null
}

async function maybeAlert(day: string): Promise<void> {
  const usage = await usageFor(day)
  const checks: Array<[string, number, number]> = [
    ["replies", usage.replies, replyCap()],
    ["reads", usage.reads, readCap()],
  ]
  for (const [kind, used, cap] of checks) {
    if (cap > 0 && used >= Math.ceil(cap * 0.7) && !usage.alerted.includes(kind)) {
      const message = `${kind} reached ${used} of ${cap} today.`
      await addAlert(day, kind, message)
      await sendAlertEmail(message)
    }
  }
}

async function sendAlertEmail(message: string): Promise<void> {
  const key = process.env.RESEND_API_KEY?.trim()
  const to = process.env.ALERT_EMAIL?.trim()
  if (!key || !to) return
  await fetch("https://api.resend.com/emails", {
    method: "POST",
    headers: { Authorization: `Bearer ${key}`, "Content-Type": "application/json" },
    body: JSON.stringify({
      from: "HypeCast <alerts@hypecast.ai>",
      to,
      subject: "HypeCast is near a daily cap",
      text: message,
    }),
  }).catch((error: unknown) => console.error("Alert email failed", error))
}

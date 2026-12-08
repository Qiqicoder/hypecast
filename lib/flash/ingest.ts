import {
  contentLanguage,
  flashesPerDay,
  hypecastPaused,
  maxUsersPerDay,
  pacificDay,
  readCap,
  repliesEnabled,
  replyCap,
} from "@/lib/flash/limits"
import { classifyAngle, type Lens } from "@/lib/flash/angle"
import { parseMentionCommand } from "@/lib/flash/commands"
import { includeParentInMix, mixStoriesFromStack, type MixStory } from "@/lib/flash/mix"
import { atInteractionV2Enabled } from "@/lib/flash/flags"
import { classifyMention, type IntentResult } from "@/lib/flash/intent"
import { claimReply, confirmReply, releaseReply } from "@/lib/flash/reply-ledger"
import { replyErrorStatus } from "@/lib/flash/replies"
import { renderReply, r0ForAngle, type ReplyTemplateId } from "@/lib/flash/reply-templates"
import { dropFromStack, excerptOf, saveToStack, stackStore } from "@/lib/flash/stack"
import { addAlert, bumpUsage, insertFlash, listFlashes, usageFor } from "@/lib/flash/store"
import {
  pageUrl,
  takeUrl,
  templateD1,
  templateS1,
  templateT2,
  templateT3,
  templateT4,
  textForXReply,
  type FailReason,
} from "@/lib/flash/templates"
import type { FlashJob } from "@/lib/flash/types"
import { wantsStop } from "@/lib/x/ack"
import { getUserById, saveUser } from "@/lib/x/store"
import { postUrl } from "@/lib/x/fixture"
import { billedPosts, type XClient, type XPost, type XUser } from "@/lib/x/types"

export async function ingestFlash(
  post: XPost,
  author: XUser | undefined,
  client: XClient,
  now: Date,
): Promise<{ queued: boolean; replied: boolean }> {
  if (hypecastPaused()) return { queued: false, replied: false }
  if (!author) return { queued: false, replied: false }
  // Only explicit requests (Ziying, 2026-12-07): never our own posts, never retweets.
  const bot = process.env.X_BOT_USER_ID?.trim()
  if (bot && (author.id === bot || post.authorId === bot)) return { queued: false, replied: false }
  if (author.username.replace(/^@/, "").toLowerCase() === botHandle().toLowerCase()) return { queued: false, replied: false }
  if (post.referencedTweets?.some((ref) => ref.type === "retweeted")) return { queued: false, replied: false }
  const handle = author.username.replace(/^@/, "")
  const day = pacificDay(now)
  // The mention itself is one post returned by the mentions timeline (billed as an owned read).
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
    const stopText = atInteractionV2Enabled() ? renderReply("stop", post.id, { handle, url: pageUrl(handle) }) : templateS1(handle, pageUrl(handle))
    const sent = await sendTemplate(client, post.id, stopText, "s1", day, handle)
    return { queued: false, replied: sent }
  }

  const flashes = await listFlashes()
  if (flashes.some((job) => job.mentionId === post.id)) return { queued: false, replied: false }

  // A reply to one of our own posts carries an auto-filled @HypeCastAI: not a request.
  if (await repliesToOurPost(post, client)) return { queued: false, replied: false }
  // A quote of one of our own posts: no job and no how-to reply.
  if (await quotesOurPost(post, client)) return { queued: false, replied: false }

  const v2 = atInteractionV2Enabled()
  const parsed = parseMentionCommand(post.text)
  let resolvedIntent: IntentResult | null = null
  if (v2) {
    const intent = await resolveIntent(post, parsed)
    if (intent.intent === "help") return bareHowTo(post, author, handle, client, now, flashes, day)
    if (intent.intent === "save" || intent.intent === "remove" || intent.intent === "mix") {
      const command = intent.intent === "save" ? "save" : intent.intent === "remove" ? "drop" : "mix"
      return handleStackCommand(command, parsed.angleText, post, author, handle, client, now, flashes, day, intent)
    }
    // take_now continues below with the classified lens.
    resolvedIntent = intent
  }

  if (!isReplyOrQuote(post)) {
    if (flashes.some((job) => job.xUserId === author.id && job.template === "t2")) {
      return { queued: false, replied: false }
    }
    const sent = await sendTemplate(client, post.id, bareHowtoText(post.id, handle), "t2", day, handle)
    if (sent) await insertNotice(post, author, handle, "t2", now)
    return { queued: false, replied: sent }
  }

  const thread = await resolveThread(post, client)
  if (thread.bare) {
    if (flashes.some((job) => job.xUserId === author.id && job.template === "t2")) {
      return { queued: false, replied: false }
    }
    const sent = await sendTemplate(client, post.id, bareHowtoText(post.id, handle), "t2", day, handle)
    if (sent) await insertNotice(post, author, handle, "t2", now)
    return { queued: false, replied: sent }
  }

  const prior = flashes.find(
    (job) => job.xUserId === author.id && job.conversationId === post.conversationId && countsAsTake(job),
  )
  if (prior) {
    const dupText = v2 ? renderReply("duplicate", post.id, { handle, url: takeUrl(prior.id) }) : templateD1(handle, takeUrl(prior.id))
    const sent = await sendTemplate(client, post.id, dupText, "d1", day, handle)
    return { queued: false, replied: sent }
  }

  const used = flashes.filter((job) => job.xUserId === author.id && pacificDay(new Date(job.receivedAt)) === day && countsAsTake(job)).length
  if (used >= flashesPerDay()) {
    const alreadyTold = flashes.some(
      (job) => job.xUserId === author.id && job.template === "t3" && pacificDay(new Date(job.receivedAt)) === day,
    )
    if (alreadyTold) return { queued: false, replied: false }
    const limitText = v2 ? renderReply("limit", post.id, { handle, url: pageUrl(handle) }) : templateT3(handle, pageUrl(handle))
    const sent = await sendTemplate(client, post.id, limitText, "t3", day, handle)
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

  const angle = v2
    ? resolvedIntent
      ? { status: resolvedIntent.lens ? ("lens" as const) : resolvedIntent.lensFallback ? ("fallback" as const) : ("none" as const), lens: resolvedIntent.lens ?? undefined }
      : { status: "none" as const, lens: undefined }
    : ({ status: "none" } as ReturnType<typeof classifyAngle>)
  const lens: Lens | null = angle.status === "lens" && angle.lens ? angle.lens : null
  const r0 = r0ForAngle(angle)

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
    cachedText: {
      kind: "take",
      lens,
      lenses: lensesFor(lens, resolvedIntent),
      angleFallback: angle.status === "fallback",
      // Internal lens_note (08): kept whenever the user gave an angle. Never public.
      angleText: resolvedIntent?.lensNote ?? (angle.status === "none" ? null : parseMentionCommand(post.text).angleText || null),
      r0,
    },
  }
  const inserted = await insertFlash(job)
  if (!inserted) return { queued: false, replied: false }
  await bumpUsage(day, (row) => {
    if (!row.users.includes(author.id)) row.users.push(author.id)
  })
  // No acknowledgement reply (Ziying, 2026-12-07): the ready reply, or one failure reply, is the only reply.
  return { queued: true, replied: false }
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
  if (!(await claimReply(postId, template ?? "notice"))) {
    console.info(`Mention ${postId} already has its reply. Held template ${template}.`)
    return false
  }
  try {
    const reply = await client.replyTo(postId, outbound)
    await confirmReply(postId, reply.id)
  } catch (error) {
    // Same rule as deliverReply: free the claim only when X answered with an error status.
    if (replyErrorStatus(error) !== null) await releaseReply(postId)
    throw error
  }
  await bumpUsage(day, (row) => {
    row.replies += 1
  })
  await maybeAlert(day)
  return true
}

type ParentRead =
  | { ok: true; post: XPost; author: string }
  | { ok: false; reason: FailReason }

/** The post this mention replies to or quotes (walking past the bot's own replies). */
async function readParent(post: XPost, client: XClient): Promise<ParentRead> {
  const thread = await resolveThread(post, client)
  if (thread.bare || !thread.rootId) return { ok: false, reason: "deleted" }
  const parent = await client.getPost(thread.rootId)
  const posts = billedPosts(client, parent ? 1 : 0)
  await bumpUsage(pacificDay(new Date()), (usage) => {
    usage.reads += posts
  })
  if (!parent) return { ok: false, reason: "deleted" }
  if (parent.visibility === "protected") return { ok: false, reason: "protected" }
  if (!contentLanguage(parent.text)) return { ok: false, reason: "non_english" }
  return { ok: true, post: parent, author: parent.author?.username ?? "unknown" }
}

async function resolveIntent(post: XPost, parsed: ReturnType<typeof parseMentionCommand>): Promise<IntentResult> {
  const hasParent = isReplyOrQuote(post)
  if (!atInteractionV2Enabled()) return { intent: "take_now", lens: null, lenses: [], lensNote: null, lensFallback: false, shortcut: null, source: "empty", mixRequested: false }
  return classifyMention(post.text, hasParent)
}

async function handleStackCommand(
  command: "save" | "drop" | "mix",
  angleText: string,
  post: XPost,
  author: XUser,
  handle: string,
  client: XClient,
  now: Date,
  flashes: FlashJob[],
  day: string,
  intent?: IntentResult,
): Promise<{ queued: boolean; replied: boolean }> {
  const parentRef = post.referencedTweets?.find((ref) => ref.type === "replied_to" || ref.type === "quoted")
  const hasParent = Boolean(parentRef)
  const page = pageUrl(handle)

  if (command === "drop") {
    // 04 §5.5: a drop with no parent post is ignored.
    if (!hasParent) return { queued: false, replied: false }
    const thread = await resolveThread(post, client)
    if (thread.bare || !thread.rootId) return { queued: false, replied: false }
    const dropped = await dropFromStack(author.id, thread.rootId, now)
    const text = dropped.removed
      ? renderReply("drop_removed", post.id, { handle, url: page, n: dropped.count })
      : renderReply("drop_not_in_stack", post.id, { handle, url: page })
    const sent = await sendTemplate(client, post.id, text, "dr", day, handle)
    await insertNotice(post, author, handle, "dr", now)
    return { queued: false, replied: sent }
  }

  if (command === "save") {
    if (!hasParent) {
      // 04 §4.1: no parent → not saved, how-to reply (once per person).
      return bareHowTo(post, author, handle, client, now, flashes, day)
    }
    const parent = await readParent(post, client)
    if (!parent.ok) {
      const sent = await sendTemplate(client, post.id, templateT4(handle, parent.reason, page), "t4", day, handle)
      await insertNotice(post, author, handle, "t4", now)
      return { queued: false, replied: sent }
    }
    const savedLens: Lens | null = intent
      ? intent.lens
      : (() => {
          const a = classifyAngle(angleText)
          return a.status === "lens" ? a.lens : null
        })()
    const saved = await saveToStack(
      {
        xUserId: author.id,
        handle,
        post: { id: parent.post.id, url: postUrl(parent.post.id), author: parent.author, text: parent.post.text },
        lens: savedLens,
        // Internal lens_note (08) for custom angles; never public.
        angleText: savedLens ? (intent ? intent.lensNote : angleText || null) : null,
      },
      now,
    )
    const id: ReplyTemplateId = saved.result === "saved" ? "saved" : saved.result === "already" ? "already_saved" : "stack_full"
    const template: FlashJob["template"] = saved.result === "saved" ? "sv" : saved.result === "already" ? "as" : "sf"
    const sent = await sendTemplate(
      client,
      post.id,
      renderReply(id, post.id, { handle, url: page, n: saved.count }),
      template,
      day,
      handle,
    )
    await insertNotice(post, author, handle, template, now)
    return { queued: false, replied: sent }
  }

  // mix
  const stack = mixStoriesFromStack(await stackStore().list(author.id, now))
  if (!stack.length) {
    const sent = await sendTemplate(
      client,
      post.id,
      renderReply("mix_empty", post.id, { handle }),
      "mxe",
      day,
      handle,
    )
    await insertNotice(post, author, handle, "mxe", now)
    return { queued: false, replied: sent }
  }

  const used = flashes.filter(
    (job) => job.xUserId === author.id && pacificDay(new Date(job.receivedAt)) === day && countsAsTake(job),
  ).length
  if (used >= flashesPerDay()) {
    const alreadyTold = flashes.some(
      (job) => job.xUserId === author.id && job.template === "t3" && pacificDay(new Date(job.receivedAt)) === day,
    )
    if (alreadyTold) return { queued: false, replied: false }
    const limitText = atInteractionV2Enabled() ? renderReply("limit", post.id, { handle, url: page }) : templateT3(handle, page)
    const sent = await sendTemplate(client, post.id, limitText, "t3", day, handle)
    if (sent) await insertNotice(post, author, handle, "t3", now)
    return { queued: false, replied: sent }
  }

  let parentStory: MixStory | null = null
  if (hasParent) {
    const parent = await readParent(post, client)
    if (parent.ok) {
      parentStory = {
        postId: parent.post.id,
        url: postUrl(parent.post.id),
        author: parent.author,
        text: excerptOf(parent.post.text),
        lens: null,
        angleText: null,
        fromStack: false,
      }
    }
  }
  const stories = includeParentInMix(stack, parentStory)
  const angle = intent
    ? { status: intent.lens ? "lens" : intent.lensFallback ? "fallback" : "none", lens: intent.lens }
    : classifyAngle(angleText)
  const lens: Lens | null = angle.status === "lens" ? (angle.lens as Lens | null) : null
  const r0: ReplyTemplateId = lens ? "mix_started_angle" : "mix_started"

  const job: FlashJob = {
    id: crypto.randomUUID(),
    mentionId: post.id,
    xUserId: author.id,
    handle,
    conversationId: post.conversationId,
    rootPostId: stories[0]?.postId ?? null,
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
    cachedText: {
      kind: "mix",
      lens,
      angleFallback: angle.status === "fallback",
      lenses: lensesFor(lens, intent),
      angleText: intent ? intent.lensNote : angle.status === "none" ? null : angleText || null,
      r0,
      mixStories: stories,
      stackConsume: stories.filter((story) => story.fromStack).map((story) => story.postId),
    },
  }
  const inserted = await insertFlash(job)
  if (!inserted) return { queued: false, replied: false }
  // No acknowledgement reply: the ready reply is the only reply.
  return { queued: true, replied: false }
}

function bareHowtoText(mentionId: string, handle: string): string {
  return atInteractionV2Enabled()
    ? renderReply("bare_howto", mentionId, { handle })
    : templateT2(handle)
}

async function bareHowTo(
  post: XPost,
  author: XUser,
  handle: string,
  client: XClient,
  now: Date,
  flashes: FlashJob[],
  day: string,
): Promise<{ queued: boolean; replied: boolean }> {
  if (flashes.some((job) => job.xUserId === author.id && job.template === "t2")) {
    return { queued: false, replied: false }
  }
  const sent = await sendTemplate(
    client,
    post.id,
    bareHowtoText(post.id, handle),
    "t2",
    day,
    handle,
  )
  if (sent) await insertNotice(post, author, handle, "t2", now)
  return { queued: false, replied: sent }
}

async function insertNotice(
  post: XPost,
  author: XUser,
  handle: string,
  template: "t2" | "t3" | "t4" | "sv" | "as" | "sf" | "mxe" | "dr",
  now: Date,
): Promise<void> {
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
    const posts = billedPosts(client, ancestor ? 1 : 0)
    await bumpUsage(pacificDay(new Date()), (usage) => {
      usage.reads += posts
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
  if (job.template !== null && job.template !== "t1") {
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

/** Up to two lenses for the job: the classifier's list when it has them, else the single lens. */
function lensesFor(lens: Lens | null, intent: IntentResult | null | undefined): Lens[] {
  const list = (intent?.lenses ?? []).filter((l) => l)
  if (lens && !list.includes(lens)) list.unshift(lens)
  return list.slice(0, 2)
}

/**
 * Explicit requests only (Ziying, 2026-12-07). When someone replies to one of our posts, X fills in
 * @HypeCastAI at the start for them, so such a reply is part of a conversation with us, not a new
 * request. Skipped silently, also when they typed @HypeCastAI again: we cannot tell the two apart.
 * Quotes and replies under someone else's post still count, because there the @HypeCastAI was typed.
 */
export async function repliesToOurPost(post: XPost, client: XClient): Promise<boolean> {
  const replied = post.referencedTweets?.find((ref) => ref.type === "replied_to")
  if (!replied) return false
  const parent = await client.getPost(replied.id)
  const posts = billedPosts(client, parent ? 1 : 0)
  await bumpUsage(pacificDay(new Date()), (usage) => {
    usage.reads += posts
  })
  if (!parent) return false
  const bot = process.env.X_BOT_USER_ID?.trim()
  if (bot && parent.authorId === bot) return true
  return Boolean(parent.author?.username && parent.author.username.toLowerCase() === botHandle())
}

export async function quotesOurPost(post: XPost, client: XClient): Promise<boolean> {
  const quoted = post.referencedTweets?.find((ref) => ref.type === "quoted")
  if (!quoted) return false
  const target = await client.getPost(quoted.id)
  const posts = billedPosts(client, target ? 1 : 0)
  await bumpUsage(pacificDay(new Date()), (usage) => {
    usage.reads += posts
  })
  if (!target) return false
  const bot = process.env.X_BOT_USER_ID?.trim()
  if (bot && target.authorId === bot) return true
  return Boolean(target.author?.username && target.author.username.toLowerCase() === botHandle())
}

function botHandle(): string {
  return (process.env.X_BOT_USERNAME?.trim() || "hypecastai").replace(/^@/, "").toLowerCase()
}

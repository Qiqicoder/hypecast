import { deliverAudio } from "@/lib/audio/deliver"
import { shouldMock } from "@/lib/config"
import { podcastFormat } from "@/lib/format"
import { audioCap, contentLanguage, pacificDay } from "@/lib/flash/limits"
import { deliverReply, secondReplyAllowed } from "@/lib/flash/replies"
import { generateFlashScript } from "@/lib/flash/generate"
import { buildFlashScript } from "@/lib/flash/script"
import { bumpUsage, claimFlash, listFlashes, saveFlash, usageFor } from "@/lib/flash/store"
import {
  readyTakeUrl,
  takeUrl,
  templateR0,
  templateR1,
  templateR1Text,
  templateT4,
  type FailReason,
} from "@/lib/flash/templates"
import type { CachedPost, FlashJob } from "@/lib/flash/types"
import { writeEpisodeAudio } from "@/lib/jobs/store"
import { uploadEpisodeAudio } from "@/lib/supabase"
import { synthesizeEpisode } from "@/lib/tts/episode"
import { concatLineClips, advanceLineVoice, loadLineClips, newVoiceBuild, voiceStudioPrimary } from "@/lib/tts/line-voice"
import { synthesizeGeminiEpisodeBudget } from "@/lib/tts/gemini"
import { createXClient } from "@/lib/x/client"
import { postUrl } from "@/lib/x/fixture"
import { getUserById } from "@/lib/x/store"
import type { XClient, XPost } from "@/lib/x/types"

const TEN_MINUTES = 10 * 60 * 1000
const MAX_ATTEMPTS = 2

export async function runFlashWorker(options: { client?: XClient; now?: Date } = {}): Promise<FlashJob | null> {
  const now = options.now ?? new Date()
  const client = options.client ?? createXClient(now)
  const job = await claimFlash(now)
  if (!job) return deliverHeld(client, now)
  await ensureAck(job, client, now)
  const voicing = voiceInProgress(job)
  if (timedOut(job, now) && !voicing) {
    await timeoutJob(job, client, now)
    return job
  }
  if (job.attempts > MAX_ATTEMPTS && !voicing) {
    if (job.cachedText.script) await shipText(job, client, now)
    else await finishFailed(job, client, now, "failed")
    return job
  }
  try {
    await readThread(job, client)
    if (job.cachedText.reason) {
      await finishSkipped(job, client, now, job.cachedText.reason)
      return job
    }
    await writeScript(job)
    const voiced = await voice(job, now)
    if (!voiced) {
      // Line voicing is not finished; the next flash-worker tick continues it.
      job.status = "queued"
      await saveFlash(job)
      return job
    }
    await markReady(job, client, now)
    return job
  } catch (error) {
    job.error = error instanceof Error ? error.message : "Flash failed."
    if (job.attempts < MAX_ATTEMPTS && !timedOut(job, now)) {
      job.status = "queued"
      await saveFlash(job)
      return job
    }
    if (job.cachedText.script) await shipText(job, client, now)
    else await finishFailed(job, client, now, "failed")
    return job
  }
}

async function ensureAck(job: FlashJob, client: XClient, now: Date): Promise<void> {
  if (job.cachedText.origin === "web") return
  if (job.ackReplyPostId || (job.cachedText.ackAttempts ?? 0) >= 3) return
  if (await stopped(job)) return
  const sent = await deliverReply({
    client,
    mentionId: job.mentionId,
    text: templateR0(job.handle, takeUrl(job.id)),
    handle: job.handle,
    now,
    receivedAt: job.receivedAt,
    attempts: job.cachedText.ackAttempts ?? 0,
    nextReplyAt: job.cachedText.ackNextAt ?? null,
  })
  job.cachedText.ackAttempts = sent.attempts
  if (sent.id) {
    job.ackReplyPostId = sent.id
    job.cachedText.ackNextAt = null
  } else if (sent.gaveUp) {
    job.cachedText.ackAttempts = 3
    job.cachedText.ackNextAt = null
  } else {
    job.cachedText.ackNextAt = sent.nextReplyAt
  }
  await saveFlash(job)
}

async function readThread(job: FlashJob, client: XClient): Promise<void> {
  if (job.cachedText.root || job.cachedText.reason) return
  if (job.cachedText.origin === "web") return readWebThreads(job, client)
  job.status = "reading"
  await saveFlash(job)
  const root = await client.getPost(job.rootPostId ?? job.conversationId)
  await bumpUsage(pacificDay(new Date(job.receivedAt)), (usage) => {
    usage.reads += 1
  })
  if (!root) {
    job.cachedText.reason = "deleted"
    return
  }
  if (root.visibility === "protected") {
    job.cachedText.reason = "protected"
    return
  }
  const language = contentLanguage(root.text)
  if (!language) {
    job.cachedText.reason = "non_english"
    return
  }
  job.cachedText.language = language
  const replies = await client.searchConversation(job.conversationId, 10)
  job.cachedText.root = toCached(root)
  job.cachedText.replies = replies.slice(0, 10).map(toCached)
  await saveFlash(job)
}

/**
 * Web takes may carry up to three links. Each is read like a mention thread; a link that is
 * deleted, protected or not English is dropped, and the take goes ahead with the rest.
 * Replies are shared out so the script input stays about the size of a single thread.
 */
async function readWebThreads(job: FlashJob, client: XClient): Promise<void> {
  job.status = "reading"
  await saveFlash(job)
  const ids = job.cachedText.webPosts?.length ? job.cachedText.webPosts : [job.rootPostId ?? job.conversationId]
  const perThread = Math.max(3, Math.floor(10 / ids.length))
  const threads: Array<{ root: CachedPost; replies: CachedPost[] }> = []
  let firstReason: FailReason | null = null
  for (const id of ids) {
    const post = await client.getPost(id)
    await bumpUsage(pacificDay(new Date(job.receivedAt)), (usage) => {
      usage.reads += 1
    })
    const reason: FailReason | null = !post ? "deleted" : post.visibility === "protected" ? "protected" : contentLanguage(post.text) ? null : "non_english"
    if (reason || !post) {
      firstReason = firstReason ?? reason
      continue
    }
    const replies = await client.searchConversation(post.conversationId || post.id, perThread)
    await bumpUsage(pacificDay(new Date(job.receivedAt)), (usage) => {
      usage.reads += 1
    })
    threads.push({ root: toCached(post), replies: replies.filter((reply) => reply.id !== post.id).slice(0, perThread).map(toCached) })
  }
  if (!threads.length) {
    job.cachedText.reason = firstReason ?? "deleted"
    return
  }
  job.cachedText.language = "en"
  job.cachedText.root = threads[0]!.root
  job.cachedText.replies = threads[0]!.replies
  job.cachedText.extraThreads = threads.slice(1)
  job.conversationId = threads[0]!.root.id
  await saveFlash(job)
}

async function writeScript(job: FlashJob): Promise<void> {
  if (job.cachedText.script) return
  job.status = "writing"
  const sources = sourcesOf(job)
  const title = job.cachedText.root?.text.slice(0, 80) ?? "this thread"
  // Scripts are English only. Non-English threads were already skipped as non_english.
  const language = "en" as const
  const extra = job.cachedText.extraThreads ?? []
  const thread = extra.length
    ? threadBlocks(job)
        .map((block, index) => `Thread ${index + 1} of ${extra.length + 1}:\n${block.map((source) => `${source.author}: ${source.text}`).join("\n")}`)
        .join("\n\n")
    : sources.map((source) => `${source.author}: ${source.text}`).join("\n")
  job.cachedText.script = shouldMock()
    ? buildFlashScript({ title, sources, language })
    : await generateFlashScript({ title, text: thread, language, sources })
  await saveFlash(job)
}

const VOICE_WINDOW_MS = 60 * 60 * 1000

/** True while VoiceStudio line clips are partly done and the voice window is open. */
function voiceInProgress(job: FlashJob, now = new Date()): boolean {
  const voice = job.cachedText.voice
  if (!voice || job.cachedText.audioUrl || job.cachedText.transcriptOnly) return false
  return now.getTime() - Date.parse(job.receivedAt) < VOICE_WINDOW_MS
}

/** Returns false when line voicing should continue on a later tick. */
async function voice(job: FlashJob, now: Date): Promise<boolean> {
  if (job.cachedText.audioUrl || job.cachedText.transcriptOnly || !job.cachedText.script) return true
  const day = pacificDay(now)
  const usage = await usageFor(day)
  if (usage.audio >= audioCap()) {
    job.cachedText.transcriptOnly = true
    return true
  }
  job.status = "voicing"
  await saveFlash(job)
  try {
    let spoken: Buffer
    if (shouldMock()) {
      spoken = await synthesizeEpisode(job.cachedText.script, true)
    } else if (voiceStudioPrimary() && job.cachedText.voice?.provider !== "gemini") {
      const state = job.cachedText.voice ?? newVoiceBuild(job.cachedText.script.lines.length)
      const result = await advanceLineVoice(state, job.cachedText.script.lines, {
        kind: "flash",
        id: job.id,
        tickStartedAt: now.getTime(),
        onLine: async (progress) => {
          job.cachedText.voice = progress
          job.claimedAt = new Date().toISOString()
          await saveFlash(job)
        },
      })
      job.cachedText.voice = result.state
      if (result.outcome !== "complete") {
        if (result.outcome === "fallback") job.error = result.state.fallbackReason
        await saveFlash(job)
        return false
      }
      spoken = concatLineClips(await loadLineClips(result.state))
    } else {
      spoken = await synthesizeGeminiEpisodeBudget(job.cachedText.script, podcastFormat().tts.flashMaxCalls)
    }
    const delivered = await deliverAudio(spoken)
    await writeEpisodeAudio(job.id, delivered.audio)
    await uploadEpisodeAudio(job.id, delivered.audio)
    job.cachedText.audioUrl = `/api/episodes/${job.id}/audio`
    job.cachedText.durationSeconds = delivered.durationSeconds
    job.status = "almost_ready"
    await saveFlash(job)
    await bumpUsage(day, (row) => {
      row.audio += 1
    })
  } catch (error) {
    if (job.attempts < MAX_ATTEMPTS && !timedOut(job, now)) throw error
    job.cachedText.transcriptOnly = true
    job.cachedText.audioUrl = undefined
    job.error = error instanceof Error ? error.message : "Voice failed."
  }
  return true
}

async function markReady(job: FlashJob, client: XClient, now: Date): Promise<void> {
  job.status = "ready"
  job.template = "t1"
  job.readyAt = job.readyAt ?? now.toISOString()
  await saveFlash(job)
  await sendReady(job, client, now)
}

async function shipText(job: FlashJob, client: XClient, now: Date): Promise<void> {
  job.cachedText.transcriptOnly = true
  job.cachedText.audioUrl = undefined
  await markReady(job, client, now)
}

async function sendReady(job: FlashJob, client: XClient, now: Date): Promise<void> {
  if (job.readyReplyPostId || job.cachedText.suppressReady || job.cachedText.origin === "web") return
  if (await stopped(job)) {
    job.cachedText.suppressReady = true
    await saveFlash(job)
    return
  }
  if (!secondReplyAllowed()) {
    job.cachedText.suppressReady = true
    await saveFlash(job)
    return
  }
  const url = readyTakeUrl(job.id)
  const text = job.cachedText.transcriptOnly
    ? templateR1Text(job.handle, url)
    : templateR1(job.handle, url, await takeNumber(job))
  await rememberSecond(job, client, now, text)
}

async function finishSkipped(job: FlashJob, client: XClient, now: Date, reason: FailReason): Promise<void> {
  job.status = "skipped"
  job.template = "t4"
  job.cachedText.reason = reason
  job.readyAt = job.readyAt ?? now.toISOString()
  await saveFlash(job)
  await sendNotice(job, client, now, reason)
}

async function finishFailed(job: FlashJob, client: XClient, now: Date, reason: FailReason): Promise<void> {
  job.status = "failed"
  job.template = "t4"
  job.cachedText.reason = reason
  job.readyAt = job.readyAt ?? now.toISOString()
  await saveFlash(job)
  await sendNotice(job, client, now, reason)
}

async function timeoutJob(job: FlashJob, client: XClient, now: Date): Promise<void> {
  if (job.cachedText.script) {
    await shipText(job, client, now)
    return
  }
  await finishFailed(job, client, now, "timeout")
}

async function sendNotice(job: FlashJob, client: XClient, now: Date, reason: FailReason): Promise<void> {
  if (job.readyReplyPostId || job.cachedText.origin === "web") return
  if (await stopped(job)) {
    job.cachedText.suppressReady = true
    await saveFlash(job)
    return
  }
  const text = templateT4(job.handle, reason, takeUrl(job.id))
  await rememberSecond(job, client, now, text)
}

async function rememberSecond(job: FlashJob, client: XClient, now: Date, text: string): Promise<void> {
  const sent = await deliverReply({
    client,
    mentionId: job.mentionId,
    text,
    handle: job.handle,
    now,
    receivedAt: job.receivedAt,
    attempts: job.cachedText.readyAttempts ?? 0,
    nextReplyAt: job.cachedText.readyNextAt ?? null,
  })
  job.cachedText.readyAttempts = sent.attempts
  if (sent.id) {
    job.readyReplyPostId = sent.id
    job.repliedAt = now.toISOString()
    job.status = "replied"
    job.cachedText.readyNextAt = null
  } else if (sent.gaveUp) {
    job.cachedText.suppressReady = true
    job.cachedText.readyNextAt = null
  } else {
    job.cachedText.readyNextAt = sent.nextReplyAt
  }
  await saveFlash(job)
}

async function deliverHeld(client: XClient, now: Date): Promise<FlashJob | null> {
  const held = (await listFlashes()).find(
    (job) => job.cachedText.origin !== "web" && !job.readyReplyPostId && !job.cachedText.suppressReady && needsSecond(job),
  )
  if (!held) return null
  if (held.template === "t4" && held.cachedText.reason) {
    await sendNotice(held, client, now, held.cachedText.reason)
  } else if (held.status === "ready" || held.status === "replied") {
    await sendReady(held, client, now)
  }
  return held
}

function needsSecond(job: FlashJob): boolean {
  if (job.template === "t2" || job.template === "t3") return false
  if (job.status === "ready") return true
  return job.template === "t4" && (job.status === "failed" || job.status === "skipped")
}

async function stopped(job: FlashJob): Promise<boolean> {
  const user = await getUserById(job.xUserId)
  return Boolean(user?.unsubscribedAt)
}

async function takeNumber(job: FlashJob): Promise<number> {
  const day = pacificDay(new Date(job.receivedAt))
  const mine = (await listFlashes())
    .filter((item) => item.xUserId === job.xUserId && pacificDay(new Date(item.receivedAt)) === day && counts(item))
    .sort((a, b) => a.receivedAt.localeCompare(b.receivedAt))
  const index = mine.findIndex((item) => item.id === job.id)
  return index < 0 ? 1 : index + 1
}

function counts(job: FlashJob): boolean {
  if (job.template === "t2" || job.template === "t3" || job.template === "t4") return false
  if (job.status === "failed" || job.status === "skipped") return false
  return true
}

function timedOut(job: FlashJob, now: Date): boolean {
  if (job.status === "ready" || job.status === "replied") return false
  return now.getTime() - Date.parse(job.receivedAt) > TEN_MINUTES
}

function toCached(post: XPost): CachedPost {
  return { id: post.id, text: post.text, author: post.author?.username ?? "unknown", url: postUrl(post.id) }
}

function sourcesOf(job: FlashJob): Array<{ id: string; url: string; author: string; text: string }> {
  return threadBlocks(job).flat()
}

/** The first thread, then any extra threads a web take brought in. */
function threadBlocks(job: FlashJob): Array<Array<{ id: string; url: string; author: string; text: string }>> {
  const asSource = (post: CachedPost) => ({ id: post.id, url: post.url, author: post.author, text: post.text })
  const first = [job.cachedText.root, ...(job.cachedText.replies ?? [])].filter((post): post is CachedPost => Boolean(post))
  const blocks = [first.map(asSource)]
  for (const extra of job.cachedText.extraThreads ?? []) blocks.push([extra.root, ...extra.replies].map(asSource))
  return blocks.filter((block) => block.length)
}

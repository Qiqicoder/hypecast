import { shouldMock } from "@/lib/config"
import { audioCap, isEnglishText, pacificDay, repliesEnabled, replyCap } from "@/lib/flash/limits"
import { buildFlashScript } from "@/lib/flash/script"
import { bumpUsage, claimFlash, listFlashes, saveFlash, usageFor } from "@/lib/flash/store"
import { pageUrl, templateT1, templateT4, textForXReply, type FailReason } from "@/lib/flash/templates"
import type { CachedPost, FlashJob } from "@/lib/flash/types"
import { writeEpisodeAudio } from "@/lib/jobs/store"
import { generateScript } from "@/lib/script/generate"
import { uploadEpisodeAudio } from "@/lib/supabase"
import { synthesizeEpisode } from "@/lib/tts/episode"
import { createXClient } from "@/lib/x/client"
import { postUrl } from "@/lib/x/fixture"
import type { XClient, XPost } from "@/lib/x/types"

const TEN_MINUTES = 10 * 60 * 1000
const MAX_ATTEMPTS = 2

export async function runFlashWorker(options: { client?: XClient; now?: Date } = {}): Promise<FlashJob | null> {
  const now = options.now ?? new Date()
  const client = options.client ?? createXClient(now)
  const job = await claimFlash(now)
  if (!job) return deliverHeld(client, now)
  if (expired(job, now) || job.attempts > MAX_ATTEMPTS) {
    await finishFailed(job, client, now, "failed")
    return job
  }
  try {
    await ensureThread(job, client)
    if (job.cachedText.reason) {
      await finishFailed(job, client, now, job.cachedText.reason)
      return job
    }
    if (!job.cachedText.script) {
      job.status = "writing"
      const sources = sourcesOf(job)
      const title = job.cachedText.root?.text.slice(0, 80) ?? "this thread"
      job.cachedText.script = shouldMock()
        ? buildFlashScript({ title, sources })
        : await generateScript({
            title,
            text: `Write a 130 to 170 word take. The host calls herself Hype and the skeptic calls himself Hold on.\n${sources
              .map((source) => `${source.author}: ${source.text}`)
              .join("\n")}`,
            language: "en",
            mock: false,
            sources,
          })
      await saveFlash(job)
    }
    await voiceOrSkip(job, now)
    job.status = "ready"
    job.readyAt = job.readyAt ?? now.toISOString()
    job.template = "t1"
    await saveFlash(job)
    await replyReady(job, client, now)
    return job
  } catch (error) {
    job.error = error instanceof Error ? error.message : "Flash failed."
    if (job.attempts < MAX_ATTEMPTS && !expired(job, now)) {
      job.status = "queued"
      await saveFlash(job)
      return job
    }
    await finishFailed(job, client, now, "failed")
    return job
  }
}

async function voiceOrSkip(job: FlashJob, now: Date): Promise<void> {
  if (job.cachedText.audioUrl || job.cachedText.transcriptOnly || !job.cachedText.script) return
  const day = pacificDay(now)
  const usage = await usageFor(day)
  if (usage.audio >= audioCap()) {
    job.cachedText.transcriptOnly = true
    return
  }
  job.status = "voicing"
  await saveFlash(job)
  try {
    const audio = await synthesizeEpisode(job.cachedText.script, shouldMock())
    await writeEpisodeAudio(job.id, audio)
    await uploadEpisodeAudio(job.id, audio)
    job.cachedText.audioUrl = `/api/episodes/${job.id}/audio`
    await bumpUsage(day, (row) => {
      row.audio += 1
    })
  } catch (error) {
    if (job.attempts < MAX_ATTEMPTS && !expired(job, now)) throw error
    job.cachedText.transcriptOnly = true
    job.error = error instanceof Error ? error.message : "Voice failed."
  }
}

async function ensureThread(job: FlashJob, client: XClient): Promise<void> {
  if (job.cachedText.root || job.cachedText.reason) return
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
  if (!isEnglishText(root.text)) {
    job.cachedText.reason = "non_english"
    return
  }
  const replies = await client.searchConversation(job.conversationId, 10)
  job.cachedText.root = toCached(root)
  job.cachedText.replies = replies.slice(0, 10).map(toCached)
  await saveFlash(job)
}

async function finishFailed(job: FlashJob, client: XClient, now: Date, reason: FailReason): Promise<void> {
  job.status = reason === "failed" ? "failed" : "skipped"
  job.template = "t4"
  job.cachedText.reason = reason
  job.readyAt = job.readyAt ?? now.toISOString()
  await saveFlash(job)
  if (job.replyPostId) return
  const sent = await postReply(client, job.mentionId, templateT4(job.handle, reason, pageUrlFor(job)), job.handle, pacificDay(now))
  if (!sent) return
  job.replyPostId = sent
  job.repliedAt = now.toISOString()
  job.status = "replied"
  await saveFlash(job)
}

async function replyReady(job: FlashJob, client: XClient, now: Date): Promise<void> {
  if (job.replyPostId) return
  const day = pacificDay(now)
  const usage = await usageFor(day)
  if (usage.replies >= replyCap()) {
    job.status = "ready"
    await saveFlash(job)
    return
  }
  const text = templateT1(job.handle, pageUrlFor(job), await takeNumber(job))
  const sent = await postReply(client, job.mentionId, text, job.handle, day)
  if (!sent) return
  job.replyPostId = sent
  job.repliedAt = now.toISOString()
  job.status = "replied"
  await saveFlash(job)
}

async function deliverHeld(client: XClient, now: Date): Promise<FlashJob | null> {
  const held = (await listFlashes()).find(
    (job) => !job.replyPostId && (job.status === "ready" || job.template === "t4"),
  )
  if (!held) return null
  if (held.template === "t4" && held.cachedText.reason) await finishFailed(held, client, now, held.cachedText.reason)
  else await replyReady(held, client, now)
  return held
}

async function postReply(
  client: XClient,
  mentionId: string,
  text: string,
  handle: string,
  day: string,
): Promise<string | null> {
  const outbound = textForXReply(text, handle)
  if (!repliesEnabled()) {
    console.info(`Dry-run flash reply to ${mentionId}: ${outbound}`)
    return "dry-run"
  }
  const reply = await client.replyTo(mentionId, outbound)
  await bumpUsage(day, (usage) => {
    usage.replies += 1
  })
  return reply.id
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
  return job.template === "t1" || (job.template === null && job.status !== "skipped" && job.status !== "failed")
}

function expired(job: FlashJob, now: Date): boolean {
  return now.getTime() - Date.parse(job.receivedAt) > TEN_MINUTES
}

function pageUrlFor(job: FlashJob): string {
  return `${pageUrl(job.handle)}/f/${job.id}`
}

function toCached(post: XPost): CachedPost {
  return { id: post.id, text: post.text, author: post.author?.username ?? "unknown", url: postUrl(post.id) }
}

function sourcesOf(job: FlashJob): Array<{ id: string; url: string; author: string; text: string }> {
  const posts = [job.cachedText.root, ...(job.cachedText.replies ?? [])].filter((post): post is CachedPost => Boolean(post))
  return posts.map((post) => ({ id: post.id, url: post.url, author: post.author, text: post.text }))
}

import { decodeAudioToWav } from "@/lib/audio/concat"
import { deliverAudio, planMixParts, type SpeechGroup } from "@/lib/audio/deliver"
import { splitSpeechAtLines } from "@/lib/audio/split-speech"
import { buildMixedWav, buildTranscriptTimeline, type TimelinePart } from "@/lib/audio/timeline"
import { canonicalWav, concatWav, wavDurationSeconds } from "@/lib/audio/wav"

import { shouldMock } from "@/lib/config"
import { podcastFormat } from "@/lib/format"
import { audioCap, contentLanguage, pacificDay } from "@/lib/flash/limits"
import { deliverReply, secondReplyAllowed } from "@/lib/flash/replies"
import { frameForMention, frameLead } from "@/lib/flash/reply-frames"
import {
  MIN_SOURCE_CHARS,
  MIN_SOURCE_WORDS,
  OFF_TOPIC,
  ON_TOPIC_MIN_SCORE,
  SOURCE_UNREADABLE,
  storyTopicScores,
  unreadableStories,
} from "@/lib/flash/source-guard"
import {
  buildMixScript,
  generateMixScript,
  mixLength,
  spokenWords,
  trimMixToLength,
  MIX_WORD_BANDS,
  type MixStory,
  type MixScript,
  orderMixStories,
  stripAngleEcho,
} from "@/lib/flash/mix"
import { angleGist } from "@/lib/flash/angle-gist"
import { allResearchSources, researchStories, sourceLabelFor, type EpisodeSource } from "@/lib/flash/research"
import { ensureShowSignoff } from "@/lib/flash/show"
import type { Lens } from "@/lib/flash/angle"
import { storeMixCover } from "@/lib/flash/mix-cover"
import { stackStore } from "@/lib/flash/stack"
import { bumpUsage, claimFlash, listFlashes, saveFlash, usageFor } from "@/lib/flash/store"
import {
  takeUrl,
  templateT4,
  type FailReason,
} from "@/lib/flash/templates"
import { takeawayFor } from "@/lib/flash/takeaway"
import { SIGNATURE, twitterLength } from "@/lib/flash/templates"
import type { CachedPost, FlashJob } from "@/lib/flash/types"
import { writeEpisodeAudio } from "@/lib/jobs/store"
import { uploadEpisodeAudio } from "@/lib/supabase"
import { synthesizeEpisode } from "@/lib/tts/episode"
import { concatLineClips, advanceLineVoice, loadLineClips, newVoiceBuild, voiceStudioPrimary } from "@/lib/tts/line-voice"
import { synthesizeGeminiParallel } from "@/lib/tts/gemini"
import { alignChunkLines } from "@/lib/audio/align"
import { createXClient } from "@/lib/x/client"
import { postUrl } from "@/lib/x/fixture"
import { getUserById } from "@/lib/x/store"
import { billedPosts, type XClient, type XPost } from "@/lib/x/types"

const TEN_MINUTES = 10 * 60 * 1000
const MAX_ATTEMPTS = 2

export async function runFlashWorker(options: { client?: XClient; now?: Date; job?: FlashJob } = {}): Promise<FlashJob | null> {
  const now = options.now ?? new Date()
  const client = options.client ?? createXClient(now)
  const job = options.job ?? (await claimFlash(now))
  if (!job) return deliverHeld(client, now)
  markStage(job, "claimed")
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
    markStage(job, "read")
    if (job.cachedText.reason) {
      await finishSkipped(job, client, now, job.cachedText.reason)
      return job
    }
    await writeScript(job)
    markStage(job, "scripted")
    // On-topic check (no model call): the script's key terms must come from the post's own sources.
    const verdict = topicVerdict(job)
    // Mock scripts are fixed placeholder text with no link to the source; the check is for real scripts.
    if (!verdict.ok && !shouldMock()) {
      job.error = `${OFF_TOPIC}: score ${verdict.score} < ${ON_TOPIC_MIN_SCORE}`
      await finishSkipped(job, client, now, "off_topic")
      return job
    }
    const voiced = await voice(job, now)
    if (!voiced) {
      // Line voicing is not finished; the next flash-worker tick continues it.
      job.status = "queued"
      await saveFlash(job)
      return job
    }
    await markReady(job, client, now)
    markStage(job, "ready")
    await saveFlash(job)
    return job
  } catch (error) {
    if (error instanceof SourceGuardError) {
      await finishSkipped(job, client, now, "unreadable")
      return job
    }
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

/** Skip the pre-research conversation search when research will do a tighter, ranked read of the same thread. Saves 10 billed posts per thread (X search min max_results is 10). */
function skipEarlyConversationSearch(): boolean {
  return process.env.RESEARCH_ENABLED !== "false" && !shouldMock() && Boolean(process.env.X_BEARER_TOKEN?.trim())
}

async function readThread(job: FlashJob, client: XClient): Promise<void> {
  if (job.cachedText.kind === "mix") return readMixStories(job, client)
  if (job.cachedText.root || job.cachedText.reason) return
  if (job.cachedText.origin === "web") return readWebThreads(job, client)
  job.status = "reading"
  await saveFlash(job)
  const root = await client.getPost(job.rootPostId ?? job.conversationId)
  const posts = billedPosts(client, root ? 1 : 0)
  await bumpUsage(pacificDay(new Date(job.receivedAt)), (usage) => {
    usage.reads += posts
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
  job.cachedText.root = toCached(root)
  if (skipEarlyConversationSearch()) {
    job.cachedText.replies = []
    await saveFlash(job)
    return
  }
  const replies = await client.searchConversation(job.conversationId, 10)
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
    const posts = billedPosts(client, post ? 1 : 0)
    await bumpUsage(pacificDay(new Date(job.receivedAt)), (usage) => {
      usage.reads += posts
    })
    const reason: FailReason | null = !post ? "deleted" : post.visibility === "protected" ? "protected" : contentLanguage(post.text) ? null : "non_english"
    if (reason || !post) {
      firstReason = firstReason ?? reason
      continue
    }
    let replies: CachedPost[] = []
    if (!skipEarlyConversationSearch()) {
      const found = await client.searchConversation(post.conversationId || post.id, perThread)
      const posts = billedPosts(client, found.length)
      await bumpUsage(pacificDay(new Date(job.receivedAt)), (usage) => {
        usage.reads += posts
      })
      replies = found.filter((reply) => reply.id !== post.id).slice(0, perThread).map(toCached)
    }
    threads.push({ root: toCached(post), replies })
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

/** Stories for the show: mix stories, or the single take's thread (plus extra web threads) as stories. */
export function showStories(job: FlashJob): MixStory[] {
  if (job.cachedText.kind === "mix") {
    return orderMixStories((job.cachedText.mixStories ?? []).filter((story) => !story.unreadable))
  }
  const blocks = threadBlocks(job)
  return blocks.map((block) => {
    const root = block[0]!
    return { postId: root.id, url: root.url, author: root.author, text: root.text, lens: null, angleText: null, fromStack: false }
  })
}

function jobLenses(job: FlashJob): Lens[] {
  const list = (job.cachedText.lenses ?? []).filter((l): l is Lens => Boolean(l))
  const primary = job.cachedText.lens ?? null
  if (primary && !list.includes(primary)) list.unshift(primary)
  return list.slice(0, 2)
}

/** Research before writing (once per job). Best-effort: failures leave the cached thread text. */
async function research(job: FlashJob): Promise<void> {
  if (job.cachedText.research || process.env.RESEARCH_ENABLED === "false") return
  const stories = showStories(job)
  if (!stories.length) return
  try {
    const found = await researchStories(
      stories.map((s) => ({ postId: s.postId, url: s.url, author: s.author, text: s.text })),
      { mock: shouldMock() },
    )
    job.cachedText.research = found
    markStage(job, "researched")
    // X bills per post returned. xPostsRead counts every post the research calls returned.
    if (found.xPostsRead) {
      await bumpUsage(pacificDay(new Date(job.receivedAt)), (usage) => {
        usage.reads += found.xPostsRead
      })
    }
    await saveFlash(job)
  } catch (error) {
    job.error = `Research failed: ${error instanceof Error ? error.message : "unknown"}`.slice(0, 300)
  }
}

async function writeScript(job: FlashJob): Promise<void> {
  if (job.cachedText.script) return
  job.status = "writing"
  await research(job)
  // Never fake understanding: no script call when the post itself has no readable body
  // (article card, link or media only). docs/guardrails.md.
  const unreadable = unreadableStories(showStories(job), job.cachedText.research)
  if (unreadable) {
    job.error = `${SOURCE_UNREADABLE}: no readable body text in the post itself (story ${unreadable.join(", ")}; min ${MIN_SOURCE_CHARS} chars / ${MIN_SOURCE_WORDS} words)`
    throw new SourceGuardError("unreadable")
  }
  const isMix = job.cachedText.kind === "mix"
  const stories = showStories(job)
  if (isMix) job.cachedText.mixStories = stories
  const lenses = jobLenses(job)
  const lens = lenses[0] ?? null
  const researchData = job.cachedText.research ?? null
  const gist = internalGist(job)
  let show = buildMixScript({ handle: job.handle, stories, lens })
  if (!shouldMock()) {
    try {
      show = await generateMixScript({ handle: job.handle, stories, lens, lenses, gist, research: researchData })
    } catch (error) {
      job.error = `Show model script failed, used the fixed script: ${error instanceof Error ? error.message : "unknown"}`.slice(0, 500)
    }
  }
  const angleTexts = [job.cachedText.angleText, ...stories.map((story) => story.angleText)]
  let script = stripAngleEcho(show, angleTexts) as MixScript
  // Length (latency budget: one script call, one retry only if invalid). Too long → trim
  // deterministically (drop back-and-forth, keep sources). Too short → kept as written.
  const count = stories.length
  if (mixLength(script, count).over) {
    const trimmed = trimMixToLength({ ...show, lines: script.lines }, count)
    show = trimmed
    script = stripAngleEcho(trimmed, angleTexts) as MixScript
  }
  script = ensureShowSignoff(script) as MixScript
  job.cachedText.chapters = show.chapters
  job.cachedText.script = script
  job.cachedText.sources = episodeSources(job, stories)
  // Stored v4 cover (static motif from the existing library, no image-model call).
  const cover = await storeMixCover({
    id: job.id,
    title: script.title,
    stories,
    date: pacificDay(new Date(job.receivedAt)),
  }).catch(() => null)
  if (cover?.stored && job.cachedText.script) job.cachedText.script.coverMotif = cover.motif
  await saveFlash(job)
}

/** Every source used in the episode: story posts plus the research items cited by spoken lines. */
function episodeSources(job: FlashJob, stories: MixStory[]): EpisodeSource[] {
  const out: EpisodeSource[] = []
  const seen = new Set<string>()
  const add = (source: EpisodeSource) => {
    if (!source.url || seen.has(source.url)) return
    seen.add(source.url)
    out.push(source)
  }
  stories.forEach((story, index) => add({ sid: `S${index + 1}`, kind: "post", url: story.url, label: `@${story.author} · original post` }))
  const cited = new Set((job.cachedText.script?.lines ?? []).flatMap((line) => line.sourceIds ?? []).map((id) => id.toUpperCase()))
  for (const source of allResearchSources(job.cachedText.research)) {
    if (source.kind === "post") continue
    if (cited.size && !cited.has(source.sid.toUpperCase())) continue
    add({ sid: source.sid, kind: source.kind, url: source.url, label: sourceLabelFor(source) })
  }
  return out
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
    let lineClips: Buffer[] | null = null
    let chunkClips: Array<{ audio: Buffer; lineStart: number; lineEnd: number }> | null = null
    let ttsCalls = 0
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
      lineClips = await loadLineClips(result.state)
      spoken = concatLineClips(lineClips)
    } else {
      // Gemini: chunk by chapter/line and voice the chunks in parallel (latency budget).
      const parallel = await synthesizeGeminiParallel(job.cachedText.script, job.cachedText.chapters ?? [], {
        maxChunks: podcastFormat().tts.flashMaxCalls,
        concurrency: 4,
      })
      spoken = parallel.audio
      ttsCalls = parallel.calls
      chunkClips = parallel.chunks
    }
    markStage(job, "voiced")
    // Every take and mix goes through the daily music-pack timeline: intro (voice in over the
    // intro tail), transition stings between stories, outro under the sign-off.
    const produced = lineClips
      ? await showTimelineFromClips(job, lineClips)
      : await showTimeline(job, spoken, chunkClips)
    if (produced) {
      spoken = produced.audio
      job.cachedText.music = produced.music
    }
    markStage(job, "mixed")
    const delivered = await deliverAudio(spoken)
    await writeEpisodeAudio(job.id, delivered.audio)
    await uploadEpisodeAudio(job.id, delivered.audio)
    job.cachedText.audioUrl = `/api/episodes/${job.id}/audio`
    job.cachedText.durationSeconds = delivered.durationSeconds
    if (ttsCalls) job.cachedText.ttsCalls = ttsCalls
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
  await consumeStack(job)
  job.status = "ready"
  job.template = "t1"
  job.readyAt = job.readyAt ?? new Date().toISOString()
  await saveFlash(job)
  await sendReady(job, client, now)
}

async function shipText(job: FlashJob, client: XClient, now: Date): Promise<void> {
  job.cachedText.transcriptOnly = true
  job.cachedText.audioUrl = undefined
  await markReady(job, client, now)
}

async function finishSkipped(job: FlashJob, client: XClient, now: Date, reason: FailReason): Promise<void> {
  job.status = "skipped"
  job.template = "t4"
  job.cachedText.reason = reason
  job.readyAt = job.readyAt ?? new Date().toISOString()
  await saveFlash(job)
  await sendNotice(job, client, now, reason)
}

async function finishFailed(job: FlashJob, client: XClient, now: Date, reason: FailReason): Promise<void> {
  job.status = "failed"
  job.template = "t4"
  job.cachedText.reason = reason
  job.readyAt = job.readyAt ?? new Date().toISOString()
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

async function sendReady(job: FlashJob, client: XClient, now: Date): Promise<void> {
  if (alreadyAnswered(job) || job.cachedText.origin === "web") return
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
  const url = takeUrl(job.id)
  // Rotating frame; `prepare` runs only after the reply is claimed, so the rotation advances once.
  const build = (frame: number) => (job.cachedText.transcriptOnly ? transcriptOnlyReply(job, url, frame) : readyReply(job, url, frame))
  await rememberSecond(job, client, now, build(job.cachedText.replyFrame ?? 0), "ready", async () => {
    const frame = await frameForMention(job.mentionId)
    job.cachedText.replyFrame = frame
    return build(frame)
  })
}

/** A reply already went out for this mention (ready or ack from before 2026-12-07), or replies are suppressed. */
function alreadyAnswered(job: FlashJob): boolean {
  return Boolean(job.readyReplyPostId || job.ackReplyPostId || job.cachedText.suppressReady)
}

async function sendNotice(job: FlashJob, client: XClient, now: Date, reason: FailReason): Promise<void> {
  if (alreadyAnswered(job) || job.cachedText.origin === "web") return
  if (await stopped(job)) {
    job.cachedText.suppressReady = true
    await saveFlash(job)
    return
  }
  const text = templateT4(job.handle, reason)
  await rememberSecond(job, client, now, text, "failure")
}

async function rememberSecond(job: FlashJob, client: XClient, now: Date, text: string, kind: "ready" | "failure", prepare?: () => Promise<string>): Promise<void> {
  // Jobs from before the one-reply rule may have an ack reply. Never answer those again, also through the
  // old fallback that posted under our own ack.
  if (job.ackReplyPostId) {
    job.cachedText.suppressReady = true
    await saveFlash(job)
    return
  }
  const sent = await deliverReply({
    client,
    mentionId: job.mentionId,
    text,
    handle: job.handle,
    now,
    receivedAt: job.receivedAt,
    attempts: job.cachedText.readyAttempts ?? 0,
    nextReplyAt: job.cachedText.readyNextAt ?? null,
    maxAttempts: 6,
    kind,
    prepare,
  })
  job.cachedText.readyAttempts = sent.attempts
  if (sent.error && !sent.alreadyReplied) job.cachedText.readyError = sent.error
  if (sent.id) {
    job.readyReplyPostId = sent.id
    job.repliedAt = now.toISOString()
    job.status = "replied"
    job.cachedText.readyNextAt = null
    job.cachedText.readyError = undefined
  } else if (sent.gaveUp) {
    job.cachedText.suppressReady = true
    job.cachedText.readyNextAt = null
    if (sent.alreadyReplied) {
      job.error = "No reply posted: this mention already has its one reply."
    } else {
      job.error = `Ready reply not posted: ${sent.error ?? "gave up"}`.slice(0, 300)
    }
  } else {
    job.cachedText.readyNextAt = sent.nextReplyAt
  }
  await saveFlash(job)
}

async function deliverHeld(client: XClient, now: Date): Promise<FlashJob | null> {
  const held = (await listFlashes()).find(
    (job) => job.cachedText.origin !== "web" && !alreadyAnswered(job) && needsSecond(job),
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

/**
 * The one ready reply (Ziying, 2026-12-07): a one-line takeaway from the episode about the original
 * post, then the episode link. At most one link, no "?r=" parameter, no generic "here's your podcast".
 *
 *   @alice AI tools now let someone with no 3D experience turn a drawing into an animated game model.
 *   https://hypecast-zeta.vercel.app/e/<id>
 *   Automated · built by @ziying_qi
 */
export function readyReply(job: FlashJob, url = takeUrl(job.id), frame = job.cachedText.replyFrame ?? 0): string {
  const takeaway = takeawayFor(job, 200) ?? fallbackTakeaway(job)
  return fitReply(frameLead(job.handle, frame, takeaway), url)
}

function transcriptOnlyReply(job: FlashJob, url: string, frame = job.cachedText.replyFrame ?? 0): string {
  const takeaway = takeawayFor(job, 150) ?? fallbackTakeaway(job)
  return fitReply(frameLead(job.handle, frame, takeaway, " (Text version; the audio didn't land.)"), url)
}

function fallbackTakeaway(job: FlashJob): string {
  const title = job.cachedText.script?.title?.trim()
  return title ? `Your take on this post: ${title}` : "Your take on this post is ready to listen to."
}

/** Leading line, episode link, disclosure. Shrinks the leading line if X's 280-unit limit is exceeded. */
function fitReply(lead: string, url: string): string {
  let text = `${lead}\n${url}\n${SIGNATURE}`
  while (twitterLength(text) > 280 && lead.length > 20) {
    lead = `${lead.replace(/[\s.,;:!?…]+$/, "").replace(/\s+\S*$/, "")}…`
    text = `${lead}\n${url}\n${SIGNATURE}`
  }
  return text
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

/**
 * Mix: read every story. An unreadable source is skipped; if none can be read the mix fails,
 * is not counted, and only the invalid stack items are removed (04 §4.1).
 */
async function readMixStories(job: FlashJob, client: XClient): Promise<void> {
  const stories = job.cachedText.mixStories ?? []
  if (job.cachedText.root || job.cachedText.reason) return
  job.status = "reading"
  await saveFlash(job)
  const invalid: string[] = []
  for (const story of stories) {
    const post = await client.getPost(story.postId)
    const posts = billedPosts(client, post ? 1 : 0)
    await bumpUsage(pacificDay(new Date(job.receivedAt)), (usage) => {
      usage.reads += posts
    })
    if (!post) {
      story.unreadable = "deleted"
    } else if (post.visibility === "protected") {
      story.unreadable = "protected"
    } else if (!contentLanguage(post.text)) {
      story.unreadable = "non_english"
    } else {
      story.text = post.text
      story.author = post.author?.username ?? story.author
      story.url = postUrl(post.id)
    }
    if (story.unreadable && story.fromStack) invalid.push(story.postId)
  }
  if (invalid.length) await stackStore().removeMany(job.xUserId, invalid)
  const readable = stories.filter((story) => !story.unreadable)
  if (!readable.length) {
    job.cachedText.reason = stories[0]?.unreadable ?? "failed"
    job.cachedText.stackConsume = []
    return
  }
  job.cachedText.mixStories = readable
  job.cachedText.stackConsume = (job.cachedText.stackConsume ?? []).filter((id) => readable.some((s) => s.postId === id))
  const first = readable[0]!
  job.cachedText.root = { id: first.postId, text: first.text, author: first.author, url: first.url }
  await saveFlash(job)
}

/** Clear the stack items this mix used. Only after the mix is ready. */
async function consumeStack(job: FlashJob): Promise<void> {
  if (job.cachedText.kind !== "mix") return
  const ids = job.cachedText.stackConsume ?? []
  if (!ids.length) return
  await stackStore().removeMany(job.xUserId, ids)
  job.cachedText.stackConsume = []
}

/**
 * Mix with 2+ stories: put a transition sting before each story chapter after the first and
 * before "What connects these" (06 §4.5). Needs per-line WAV clips (VoiceStudio). Returns null
 * to keep the plain single-buffer mix.
 */
/** Whole-episode speech (Gemini one call, or mock): split at story boundaries, then add stings. */
async function mixWholeEpisodeWithStings(job: FlashJob, spoken: Buffer): Promise<Buffer | null> {
  const lines = job.cachedText.script?.lines ?? []
  const boundaries = mixStingBoundaries(job)
  if (!boundaries.length || !lines.length) return null
  const slices = await splitSpeechAtLines(spoken, lines.map((line) => line.text), boundaries)
  if (!slices || slices.length < 2) return null
  const parts = await planMixParts(slices.map((slice, index) => ({ ...slice, stingBefore: index > 0 })))
  return parts ? buildMixedWav(parts) : null
}

/** Line indexes where a transition sting goes: before each story after the first and before "What connects these". */
function mixStingBoundaries(job: FlashJob): number[] {
  const chapters = job.cachedText.chapters ?? []
  const stories = chapters.filter((chapter) => chapter.kind === "story")
  if (stories.length < 2) return []
  return [
    ...new Set(
      chapters
        .filter((chapter) => chapter.kind === "connect" || (chapter.kind === "story" && chapter.lineStart > 0))
        .map((chapter) => chapter.lineStart),
    ),
  ].sort((a, b) => a - b)
}

async function mixWithStings(job: FlashJob, clips: Buffer[]): Promise<Buffer | null> {
  const chapters = job.cachedText.chapters ?? []
  const stories = chapters.filter((chapter) => chapter.kind === "story")
  if (stories.length < 2 || clips.length !== (job.cachedText.script?.lines.length ?? -1)) return null
  const boundaries = new Set(
    chapters.filter((chapter) => chapter.kind === "connect" || (chapter.kind === "story" && chapter.lineStart > 0)).map((c) => c.lineStart),
  )
  const groups: SpeechGroup[] = []
  let current: Buffer[] = []
  let start = 0
  clips.forEach((clip, index) => {
    if (index > 0 && boundaries.has(index)) {
      groups.push({ audio: concatWav(current), lineStart: start, lineEnd: index, stingBefore: groups.length > 0 })
      current = []
      start = index
    }
    current.push(clip)
  })
  if (current.length) groups.push({ audio: concatWav(current), lineStart: start, lineEnd: clips.length, stingBefore: groups.length > 0 })
  const wavs: Buffer[] = []
  for (const group of groups) {
    const wav = await decodeAudioToWav(group.audio)
    if (!wav) return null
    wavs.push(wav)
  }
  const parts = await planMixParts(groups.map((group, index) => ({ ...group, audio: wavs[index]! })))
  return parts ? buildMixedWav(parts) : null
}

/**
 * Internal angle note (lens_note) for the script prompt, kept whenever the user gave an angle
 * (08 §3.2, 2026-12-04 1:20 PM PT). Never public, never spoken.
 */
function internalGist(job: FlashJob): string | null {
  const lens = job.cachedText.lens ?? null
  if (!lens && !(job.cachedText.lenses ?? []).length) return null
  // angleText holds the classifier's internal lens_note (already a restatement) or, without a
  // classifier, the raw angle; angleGist sanitizes both and rewords common lead-ins.
  return angleGist(job.cachedText.angleText)
}

export function markStage(job: FlashJob, stage: string): void {
  const timings = { ...(job.cachedText.stageTimings ?? {}) }
  timings[stage] = new Date().toISOString()
  job.cachedText.stageTimings = timings
  console.log(`[flash ${job.id}] stage=${stage} at=${timings[stage]}`)
}

interface MusicMark {
  kind: string
  start_seconds: number
  end_seconds: number
}

function musicMarks(parts: TimelinePart[]): MusicMark[] {
  return parts
    .filter((part) => part.kind !== "speech")
    .map((part) => {
      const start = part.startSeconds ?? 0
      let duration = 0
      try {
        duration = wavDurationSeconds(canonicalWav(part.wav))
      } catch {
        duration = 0
      }
      return { kind: part.kind, start_seconds: Math.round(start * 1000) / 1000, end_seconds: Math.round((start + duration) * 1000) / 1000 }
    })
}

/**
 * Music-pack timeline for takes and mixes. With exact chunk clips (parallel Gemini chunks or
 * mock), stings go at chunk boundaries that are story boundaries. A single whole-episode buffer is
 * split at story boundaries by word share. Intro and outro are always placed (daily settings).
 */
export async function showTimeline(
  job: FlashJob,
  spoken: Buffer,
  chunks: Array<{ audio: Buffer; lineStart: number; lineEnd: number }> | null,
): Promise<{ audio: Buffer; music: MusicMark[] } | null> {
  const lines = job.cachedText.script?.lines ?? []
  const boundaries = mixStingBoundaries(job)
  let groups: SpeechGroup[]
  if (chunks && chunks.length > 1) {
    const decoded: SpeechGroup[] = []
    for (const chunk of chunks) {
      const wav = await decodeAudioToWav(chunk.audio)
      if (!wav) return null
      decoded.push({ audio: wav, lineStart: chunk.lineStart, lineEnd: chunk.lineEnd, stingBefore: boundaries.includes(chunk.lineStart) })
    }
    groups = decoded
  } else if (boundaries.length && lines.length) {
    const slices = await splitSpeechAtLines(spoken, lines.map((line) => line.text), boundaries)
    if (!slices || slices.length < 2) return null
    groups = slices.map((slice, index) => ({ ...slice, stingBefore: index > 0 }))
  } else {
    const wav = await decodeAudioToWav(spoken)
    if (!wav) return null
    groups = [{ audio: wav, lineStart: 0, lineEnd: lines.length, stingBefore: false }]
  }
  // Measure where every line starts inside each clean speech group (before music is mixed in).
  const aligned = await Promise.all(
    groups.map(async (group) => {
      const texts = lines.slice(group.lineStart, group.lineEnd).map((line) => line.text)
      const result = await alignChunkLines(canonicalWav(group.audio), texts, { useModel: !shouldMock() && Boolean(process.env.GEMINI_API_KEY?.trim()) })
      return { ...group, lineOffsets: result.offsets }
    }),
  )
  const parts = await planMixParts(aligned)
  if (!parts) return null
  storeTimeline(job, parts)
  return { audio: buildMixedWav(parts), music: musicMarks(parts) }
}

/** Per-line timeline on the final audio; chapters start at their first line. */
function storeTimeline(job: FlashJob, parts: TimelinePart[]): void {
  const lines = job.cachedText.script?.lines ?? []
  const chapters = (job.cachedText.chapters ?? []).map((chapter) => ({ id: chapter.id, label: chapter.title, lineStart: chapter.lineStart }))
  try {
    const timeline = buildTranscriptTimeline(parts, lines, chapters)
    job.cachedText.transcriptSegments = timeline.segments
    job.cachedText.chapterTimings = timeline.chapters
  } catch (error) {
    console.error(`[flash ${job.id}] timeline failed`, error instanceof Error ? error.message : error)
  }
}

async function showTimelineFromClips(job: FlashJob, clips: Buffer[]): Promise<{ audio: Buffer; music: MusicMark[] } | null> {
  if (clips.length !== (job.cachedText.script?.lines.length ?? -1)) return null
  const boundaries = new Set(mixStingBoundaries(job))
  const groups: SpeechGroup[] = []
  let current: Buffer[] = []
  let start = 0
  for (const [index, clip] of clips.entries()) {
    if (index > 0 && boundaries.has(index)) {
      groups.push({ audio: concatWav(current), lineStart: start, lineEnd: index, stingBefore: groups.length > 0 })
      current = []
      start = index
    }
    current.push(clip)
  }
  if (current.length) groups.push({ audio: concatWav(current), lineStart: start, lineEnd: clips.length, stingBefore: groups.length > 0 })
  const wavs: SpeechGroup[] = []
  for (const group of groups) {
    const wav = await decodeAudioToWav(group.audio)
    if (!wav) return null
    wavs.push({ ...group, audio: wav })
  }
  // Per-line clips: offsets are exact clip boundaries.
  const timed = wavs.map((group) => {
    const offsets: number[] = []
    let t = 0
    for (let i = group.lineStart; i < group.lineEnd; i += 1) {
      offsets.push(t)
      t += wavDurationSeconds(canonicalWav(clips[i]!))
    }
    return { ...group, lineOffsets: offsets }
  })
  const parts = await planMixParts(timed)
  if (!parts) return null
  storeTimeline(job, parts)
  return { audio: buildMixedWav(parts), music: musicMarks(parts) }
}

class SourceGuardError extends Error {
  constructor(readonly reason: "unreadable") {
    super(reason)
    this.name = "SourceGuardError"
  }
}

/** On-topic check after the script: key terms of the script vs the post's own sources (no model call). */
function topicVerdict(job: FlashJob): { ok: boolean; score: number } {
  const script = job.cachedText.script
  if (!script) return { ok: true, score: 1 }
  const scores = storyTopicScores(script, showStories(job), job.cachedText.research)
  const score = scores.length ? Math.min(...scores) : 0
  return { ok: score >= ON_TOPIC_MIN_SCORE, score }
}

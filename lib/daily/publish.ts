import { generateDailyScript, sourceContext, validateDraft, type DailyScript } from "@/lib/daily/generate"
import { advanceScriptBuild, readBuild, withBuild } from "@/lib/daily/chunked-script"
import { coverSvg } from "@/lib/daily/cover"
import { dailyLang, dailySubtitle, selectStories } from "@/lib/daily/script"
import { claimDaily, dailyVoicesUsed, getDaily, getDailyByDate, getDailyBySlug, saveDaily } from "@/lib/daily/store"
import type { DailyEpisode, DailyStory, DailyStoryInput } from "@/lib/daily/types"
import { dailyAudioCap, hypecastPaused, pacificDay } from "@/lib/flash/limits"
import { shouldMock } from "@/lib/config"
import { buildMixedWav, buildTranscriptTimeline } from "@/lib/audio/timeline"
import { deliverAudio, planMixParts, type SpeechGroup } from "@/lib/audio/deliver"
import { safeAudioVersion, writeVersionedEpisodeAudio } from "@/lib/jobs/store"
import { uploadEpisodeAudio, uploadEpisodeCover } from "@/lib/supabase"
import { renderAndStoreCover } from "@/lib/cover/renderer"
import { registerV4CoverRenderer } from "@/lib/cover/register"
import { podcastFormat } from "@/lib/format"
import { synthesizeEpisode } from "@/lib/tts/episode"
import {
  advanceLineVoice,
  loadLineClips,
  newVoiceBuild,
  readVoice,
  stripVoice,
  voiceStudioPrimary,
  withVoice,
} from "@/lib/tts/line-voice"
import { groupScriptForSpeech, synthesizeGeminiGroups } from "@/lib/tts/gemini"
import { appUrl } from "@/lib/x/ack"
import { holdStage, isHeldStage, previewHoldEnabled, unholdStage } from "@/lib/daily/preview-hold"

export interface DailyRequest {
  date: string
  stories: DailyStoryInput[]
  overwrite?: boolean
  dryRun?: boolean
  fallback?: boolean
  script?: DailyScript["script"]
  chapters?: DailyScript["chapters"]
  subtitle?: string
  lang?: "en" | "zh"
  sample?: boolean
  slug?: string
}

export async function acceptDaily(request: DailyRequest, now = new Date()): Promise<DailyEpisode | { dryRun: true; episode: DailyScript }> {
  if (hypecastPaused()) throw new DailyRejected("HypeCast is paused.", 423)
  if (!/^\d{4}-\d{2}-\d{2}$/.test(request.date)) throw new DailyRejected("Date must be YYYY-MM-DD.", 400)
  const stories = selectStories(request.stories, Boolean(request.fallback))
  const lang = dailyLang(request.lang)
  const provided = request.script ? providedScript(request, stories, lang) : null
  if (request.dryRun) {
    const composed = provided ?? (await generateDailyScript(stories, request.date, { lang }))
    return { dryRun: true, episode: composed }
  }
  const sample = Boolean(request.sample || request.slug)
  const slug = sample ? sanitizeSlug(request.slug || `sample-${request.date}-${lang}`) : null
  const existing = sample && slug ? await getDailyBySlug(slug) : await getDailyByDate(request.date)
  if (existing && !request.overwrite) return existing
  const episode = blankPending(existing, request.date, stories, now, lang, sample, slug)
  if (provided) {
    episode.pendingTitle = provided.title
    episode.pendingSubtitle = provided.subtitle
    episode.pendingScript = provided.script
    episode.pendingChapters = provided.chapters
    episode.pendingStage = "tts"
  }
  if (previewHoldEnabled()) episode.pendingStage = holdStage(episode.pendingStage)
  await saveDaily(episode)
  return episode
}

/** One checkpoint: script, then speech and upload, then an atomic swap onto the live row. */
export async function advanceDaily(id: string, now = new Date(), tickStartedAt = Date.now()): Promise<DailyEpisode | null> {
  if (hypecastPaused()) return getDaily(id)
  const episode = await claimDaily(id, now)
  if (!episode) return getDaily(id)
  // Work on the un-prefixed stage; re-apply the preview hold before every save.
  const held = isHeldStage(episode.pendingStage)
  episode.pendingStage = unholdStage(episode.pendingStage)
  const persist = async () => {
    if (held || previewHoldEnabled()) episode.pendingStage = holdStage(episode.pendingStage)
    await saveDaily(episode)
  }
  try {
    if (episode.pendingStage === "script") {
      const stories = episode.pendingStories.length ? episode.pendingStories : episode.stories
      const lang = dailyLang(episode.lang)
      if (shouldMock()) {
        const composed = await generateDailyScript(stories, episode.date, { lang })
        episode.pendingTitle = composed.title
        episode.pendingSubtitle = composed.subtitle
        episode.pendingScript = composed.script
        episode.pendingChapters = composed.chapters
        episode.pendingStage = "tts"
        episode.pendingError = null
      } else {
        const result = await advanceScriptBuild(readBuild(episode.pendingScript), stories, episode.date, {
          lang,
          contextLoader: sourceContext,
        })
        if (result.done && result.script) {
          episode.pendingTitle = result.script.title
          episode.pendingSubtitle = result.script.subtitle
          episode.pendingScript = result.script.script
          episode.pendingChapters = result.script.chapters
          episode.pendingStage = "tts"
          episode.pendingError = null
        } else {
          // Save progress and stay in "script" so the next cron tick continues.
          episode.pendingScript = withBuild(result.build, lang)
          episode.pendingError = result.error ? result.error.slice(0, 500) : null
        }
      }
    } else if (episode.pendingStage === "tts") {
      if (!episode.pendingScript) throw new Error("The pending script is missing.")
      const used = await dailyVoicesUsed(pacificDay(now))
      if (used >= dailyAudioCap()) throw new Error("Daily audio cap reached.")
      let spoken: SpeechGroup[]
      const voice = readVoice(episode.pendingScript)
      const useLineVoice = voiceStudioPrimary() && voice?.provider !== "gemini"
      if (useLineVoice) {
        const state = voice ?? newVoiceBuild(episode.pendingScript.lines.length)
        const result = await advanceLineVoice(state, episode.pendingScript.lines, {
          kind: "daily",
          id: episode.id,
          tickStartedAt,
          onLine: async (progress) => {
            episode.pendingScript = withVoice(episode.pendingScript!, progress)
            episode.pendingClaimedAt = new Date().toISOString()
            await persist()
          },
        })
        if (result.outcome !== "complete") {
          // Save line progress and stay in "tts"; the next cron tick continues.
          episode.pendingScript = withVoice(episode.pendingScript, result.state)
          episode.pendingError =
            result.outcome === "error" || result.outcome === "busy" || result.outcome === "fallback"
              ? (result.state.fallbackReason ?? result.state.lastError)?.slice(0, 500) ?? null
              : null
          episode.pendingClaimedAt = null
          await persist()
          return episode
        }
        const clips = await loadLineClips(result.state)
        const chapterStarts = new Set(episode.pendingChapters.map((chapter) => chapter.lineStart))
        spoken = clips.map((audio, index) => ({
          audio,
          lineStart: index,
          lineEnd: index + 1,
          stingBefore: index > 0 && chapterStarts.has(index),
        }))
        episode.pendingScript = withVoice(episode.pendingScript, result.state)
      } else {
        spoken = await speakSegments(episode.pendingScript, episode.pendingChapters)
      }
      const parts = await planMixParts(spoken)
      const mixed = parts ? buildMixedWav(parts) : spoken[0]!.audio
      const delivered = await deliverAudio(mixed)
      const timeline = buildTranscriptTimeline(
        parts ?? spoken.map((group) => ({ kind: "speech" as const, wav: group.audio, lineStart: group.lineStart, lineEnd: group.lineEnd })),
        episode.pendingScript.lines,
        episode.pendingChapters,
      )
      episode.pendingTranscriptSegments = timeline.segments
      episode.pendingChapterTimings = timeline.chapters
      const voicedAt = now.toISOString()
      const version = safeAudioVersion(voicedAt)
      await writeVersionedEpisodeAudio(episode.id, version, delivered.audio)
      await uploadEpisodeAudio(episode.id, delivered.audio, version)
      const svg = coverSvg({
        title: episode.pendingTitle || episode.pendingScript.title,
        subtitle: episode.pendingSubtitle,
        keywords: (episode.pendingStories.length ? episode.pendingStories : episode.stories).map((story) => story.title),
      })
      await uploadEpisodeCover(episode.id, svg)
      // v4 cover renderer (bright blend + charcoal Bodoni title + cut-paper motif).
      // Stores {id}-cover.png, {id}-thumb.png, {id}-og.png. Never throws, so it cannot
      // block publishing or replace the SVG cover above.
      registerV4CoverRenderer()
      await renderAndStoreCover({
        episodeId: episode.id,
        hook: episode.pendingScript.coverHook ?? "",
        motif: episode.pendingScript.coverMotif ?? null,
        date: episode.date,
        kicker: "HYPECAST DAILY",
        title: episode.pendingTitle || episode.pendingScript.title,
      })
      episode.pendingDurationSeconds = delivered.durationSeconds
      episode.pendingCoverUrl = `/api/episodes/${episode.id}/cover`
      episode.pendingVoicedAt = voicedAt
      episode.pendingAudioUrl = `/api/episodes/${episode.id}/audio?v=${version}`
      episode.pendingStage = "upload"
      episode.pendingError = null
    } else if (episode.pendingStage === "upload") {
      swapPending(episode, now)
    }
    episode.pendingClaimedAt = null
    await persist()
    return episode
  } catch (error) {
    episode.pendingStage = "failed"
    episode.pendingError = error instanceof Error ? error.message : "Daily episode failed."
    episode.pendingClaimedAt = null
    await persist()
    return episode
  }
}

export async function finishDaily(id: string, now = new Date()): Promise<DailyEpisode | null> {
  let latest = await getDaily(id)
  for (let step = 0; step < 6; step += 1) {
    if (!latest?.pendingStage || latest.pendingStage === "failed") break
    latest = await advanceDaily(id, now)
  }
  return getDaily(id)
}

/** @deprecated Use finishDaily. Runs every pending stage. */
export async function processDailyEpisode(id: string, now = new Date()): Promise<DailyEpisode | null> {
  return finishDaily(id, now)
}

export function dailyPublicUrl(episode: { date: string; slug?: string | null; isSample?: boolean }): string {
  if (episode.isSample && episode.slug) return `${appUrl()}/d/${episode.slug}`
  return `${appUrl()}/d/${episode.date}`
}

export class DailyRejected extends Error {
  constructor(
    message: string,
    readonly status: number,
  ) {
    super(message)
  }
}

function blankPending(
  existing: DailyEpisode | null,
  date: string,
  stories: DailyStory[],
  now: Date,
  lang: "en" | "zh",
  sample: boolean,
  slug: string | null,
): DailyEpisode {
  const base: DailyEpisode = existing ?? {
    id: crypto.randomUUID(),
    date,
    status: "queued",
    title: "",
    subtitle: dailySubtitle(date, stories.length),
    script: null,
    chapters: [],
    stories,
    audioUrl: null,
    transcriptOnly: false,
    error: null,
    createdAt: now.toISOString(),
    updatedAt: now.toISOString(),
    readyAt: null,
    claimedAt: null,
    voicedAt: null,
    pendingStage: null,
    pendingTitle: "",
    pendingSubtitle: "",
    pendingScript: null,
    pendingChapters: [],
    pendingStories: [],
    pendingAudioUrl: null,
    pendingError: null,
    pendingClaimedAt: null,
    pendingVoicedAt: null,
    pendingDurationSeconds: null,
    pendingCoverUrl: null,
    lang,
    slug,
    isSample: sample,
    durationSeconds: null,
    coverUrl: null,
    transcriptSegments: null,
    chapterTimings: null,
    pendingTranscriptSegments: null,
    pendingChapterTimings: null,
  }
  base.lang = lang
  base.slug = slug
  base.isSample = sample
  base.pendingStage = "script"
  base.pendingStories = stories
  base.pendingTitle = ""
  base.pendingSubtitle = dailySubtitle(date, stories.length)
  base.pendingScript = null
  base.pendingChapters = []
  base.pendingAudioUrl = null
  base.pendingError = null
  base.pendingClaimedAt = null
  base.pendingVoicedAt = null
  base.pendingDurationSeconds = null
  base.pendingCoverUrl = null
  base.pendingTranscriptSegments = null
  base.pendingChapterTimings = null
  if (!existing) base.stories = stories
  return base
}

function sanitizeSlug(value: string): string {
  const slug = value
    .toLowerCase()
    .replace(/[^a-z0-9-]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 80)
  if (!slug) throw new DailyRejected("Slug is empty.", 400)
  return slug
}

function providedScript(request: DailyRequest, stories: DailyStory[], lang: "en" | "zh"): DailyScript {
  const script = request.script
  if (!script?.lines?.length) throw new DailyRejected("The provided script has no lines.", 400)
  const draft: DailyScript = {
    title: script.title?.trim() || stories[0]?.title || "HypeCast Daily",
    subtitle: request.subtitle?.trim() || dailySubtitle(request.date, stories.length),
    script: { title: script.title?.trim() || "HypeCast Daily", language: lang, lines: script.lines },
    chapters: request.chapters?.length
      ? request.chapters
      : [
          { id: "ch-0", label: "Open", lineStart: 0, sources: stories[0]?.urls ?? [] },
          { id: "ch-1", label: "Outro", lineStart: Math.max(script.lines.length - 1, 0), sources: stories[0]?.urls ?? [] },
        ],
  }
  const problem = validateDraft(draft, stories, lang)
  if (problem) throw new DailyRejected(problem, 400)
  return draft
}

async function speakSegments(script: DailyScript["script"], chapters: DailyScript["chapters"]): Promise<SpeechGroup[]> {
  const lines = script.lines
  if (shouldMock()) return [{ audio: await synthesizeEpisode(script, true), lineStart: 0, lineEnd: lines.length }]
  const format = podcastFormat()
  const groups = groupScriptForSpeech(lines, chapters, format.tts.dailyMaxCalls, format.tts.maxChunkChars)
  const audio = await synthesizeGeminiGroups(groups, { maxCalls: format.tts.dailyMaxCalls, maxAttempts: format.tts.maxAttempts })
  let cursor = 0
  return audio.map((buffer, index) => {
    const count = groups[index]?.length ?? 0
    const lineStart = cursor
    cursor += count
    return { audio: buffer, lineStart, lineEnd: index === audio.length - 1 ? lines.length : cursor }
  })
}

function swapPending(episode: DailyEpisode, now: Date) {
  if (!episode.pendingScript || !episode.pendingAudioUrl) throw new Error("The pending episode is not ready to publish.")
  episode.title = episode.pendingTitle
  episode.subtitle = episode.pendingSubtitle
  episode.script = stripVoice(episode.pendingScript)
  episode.chapters = episode.pendingChapters
  if (episode.pendingStories.length) episode.stories = episode.pendingStories
  episode.audioUrl = episode.pendingAudioUrl
  episode.transcriptOnly = false
  episode.voicedAt = episode.pendingVoicedAt
  episode.durationSeconds = episode.pendingDurationSeconds
  episode.coverUrl = episode.pendingCoverUrl
  episode.transcriptSegments = episode.pendingTranscriptSegments
  episode.chapterTimings = episode.pendingChapterTimings
  episode.error = null
  episode.status = "ready"
  episode.readyAt = now.toISOString()
  episode.pendingStage = null
  episode.pendingError = null
  episode.pendingClaimedAt = null
}

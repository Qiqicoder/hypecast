import { generateDailyScript, validateDraft, type DailyScript } from "@/lib/daily/generate"
import { dailySubtitle, selectStories } from "@/lib/daily/script"
import { claimDaily, dailyVoicesUsed, getDaily, getDailyByDate, saveDaily } from "@/lib/daily/store"
import type { DailyEpisode, DailyStory, DailyStoryInput } from "@/lib/daily/types"
import { dailyAudioCap, hypecastPaused, pacificDay } from "@/lib/flash/limits"
import { shouldMock } from "@/lib/config"
import { safeAudioVersion, writeVersionedEpisodeAudio } from "@/lib/jobs/store"
import { uploadEpisodeAudio } from "@/lib/supabase"
import { synthesizeEpisode } from "@/lib/tts/episode"
import { synthesizeGeminiEpisodeBudget } from "@/lib/tts/gemini"
import { appUrl } from "@/lib/x/ack"

export interface DailyRequest {
  date: string
  stories: DailyStoryInput[]
  overwrite?: boolean
  dryRun?: boolean
  fallback?: boolean
  script?: DailyScript["script"]
  chapters?: DailyScript["chapters"]
  subtitle?: string
}

export async function acceptDaily(request: DailyRequest, now = new Date()): Promise<DailyEpisode | { dryRun: true; episode: DailyScript }> {
  if (hypecastPaused()) throw new DailyRejected("HypeCast is paused.", 423)
  if (!/^\d{4}-\d{2}-\d{2}$/.test(request.date)) throw new DailyRejected("Date must be YYYY-MM-DD.", 400)
  const stories = selectStories(request.stories, Boolean(request.fallback))
  const provided = request.script ? providedScript(request, stories) : null
  if (request.dryRun) {
    const composed = provided ?? (await generateDailyScript(stories, request.date))
    return { dryRun: true, episode: composed }
  }

  const existing = await getDailyByDate(request.date)
  if (existing && !request.overwrite) return existing
  const episode = blankPending(existing, request.date, stories, now)
  if (provided) {
    episode.pendingTitle = provided.title
    episode.pendingSubtitle = provided.subtitle
    episode.pendingScript = provided.script
    episode.pendingChapters = provided.chapters
    episode.pendingStage = "tts"
  }
  await saveDaily(episode)
  return episode
}

/** One checkpoint: script, then speech and upload, then an atomic swap onto the live row. */
export async function advanceDaily(id: string, now = new Date()): Promise<DailyEpisode | null> {
  if (hypecastPaused()) return getDaily(id)
  const episode = await claimDaily(id, now)
  if (!episode) return getDaily(id)
  try {
    if (episode.pendingStage === "script") {
      const composed = await generateDailyScript(episode.pendingStories.length ? episode.pendingStories : episode.stories, episode.date)
      episode.pendingTitle = composed.title
      episode.pendingSubtitle = composed.subtitle
      episode.pendingScript = composed.script
      episode.pendingChapters = composed.chapters
      episode.pendingStage = "tts"
      episode.pendingError = null
    } else if (episode.pendingStage === "tts") {
      if (!episode.pendingScript) throw new Error("The pending script is missing.")
      const used = await dailyVoicesUsed(pacificDay(now))
      if (used >= dailyAudioCap()) throw new Error("Daily audio cap reached.")
      const audio = shouldMock()
        ? await synthesizeEpisode(episode.pendingScript, true)
        : await synthesizeGeminiEpisodeBudget(episode.pendingScript, 4)
      const voicedAt = now.toISOString()
      const version = safeAudioVersion(voicedAt)
      await writeVersionedEpisodeAudio(episode.id, version, audio)
      await uploadEpisodeAudio(episode.id, audio, version)
      episode.pendingVoicedAt = voicedAt
      episode.pendingAudioUrl = `/api/episodes/${episode.id}/audio?v=${version}`
      episode.pendingStage = "upload"
      episode.pendingError = null
    } else if (episode.pendingStage === "upload") {
      swapPending(episode, now)
    }
    episode.pendingClaimedAt = null
    await saveDaily(episode)
    return episode
  } catch (error) {
    episode.pendingStage = "failed"
    episode.pendingError = error instanceof Error ? error.message : "Daily episode failed."
    episode.pendingClaimedAt = null
    await saveDaily(episode)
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

export function dailyPublicUrl(date: string): string {
  return `${appUrl()}/d/${date}`
}

export class DailyRejected extends Error {
  constructor(
    message: string,
    readonly status: number,
  ) {
    super(message)
  }
}

function blankPending(existing: DailyEpisode | null, date: string, stories: DailyStory[], now: Date): DailyEpisode {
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
  }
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
  if (!existing) base.stories = stories
  return base
}

function providedScript(request: DailyRequest, stories: DailyStory[]): DailyScript {
  const script = request.script
  if (!script?.lines?.length) throw new DailyRejected("The provided script has no lines.", 400)
  const draft: DailyScript = {
    title: script.title?.trim() || stories[0]?.title || "HypeCast Daily",
    subtitle: request.subtitle?.trim() || dailySubtitle(request.date, stories.length),
    script: { title: script.title?.trim() || "HypeCast Daily", language: "en", lines: script.lines },
    chapters: request.chapters?.length
      ? request.chapters
      : [
          { id: "ch-0", label: "Open", lineStart: 0, sources: stories[0]?.urls ?? [] },
          { id: "ch-1", label: "Outro", lineStart: Math.max(script.lines.length - 1, 0), sources: stories[0]?.urls ?? [] },
        ],
  }
  const problem = validateDraft(draft, stories)
  if (problem) throw new DailyRejected(problem, 400)
  return draft
}

function swapPending(episode: DailyEpisode, now: Date) {
  if (!episode.pendingScript || !episode.pendingAudioUrl) throw new Error("The pending episode is not ready to publish.")
  episode.title = episode.pendingTitle
  episode.subtitle = episode.pendingSubtitle
  episode.script = episode.pendingScript
  episode.chapters = episode.pendingChapters
  if (episode.pendingStories.length) episode.stories = episode.pendingStories
  episode.audioUrl = episode.pendingAudioUrl
  episode.transcriptOnly = false
  episode.voicedAt = episode.pendingVoicedAt
  episode.error = null
  episode.status = "ready"
  episode.readyAt = now.toISOString()
  episode.pendingStage = null
  episode.pendingError = null
  episode.pendingClaimedAt = null
}

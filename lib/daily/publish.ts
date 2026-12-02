import { generateDailyScript, type DailyScript } from "@/lib/daily/generate"
import { dailySubtitle, selectStories } from "@/lib/daily/script"
import { claimDaily, dailyVoicesUsed, getDaily, getDailyByDate, saveDaily } from "@/lib/daily/store"
import type { DailyEpisode, DailyStoryInput } from "@/lib/daily/types"
import { dailyAudioCap, hypecastPaused, pacificDay } from "@/lib/flash/limits"
import { shouldMock } from "@/lib/config"
import { writeEpisodeAudio } from "@/lib/jobs/store"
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
}

export async function acceptDaily(request: DailyRequest, now = new Date()): Promise<DailyEpisode | { dryRun: true; episode: DailyScript }> {
  if (hypecastPaused()) throw new DailyRejected("HypeCast is paused.", 423)
  if (!/^\d{4}-\d{2}-\d{2}$/.test(request.date)) throw new DailyRejected("Date must be YYYY-MM-DD.", 400)
  const stories = selectStories(request.stories, Boolean(request.fallback))
  if (request.dryRun) {
    const composed = await generateDailyScript(stories, request.date)
    return { dryRun: true, episode: composed }
  }

  const existing = await getDailyByDate(request.date)
  if (existing && !request.overwrite) return existing
  const episode: DailyEpisode = {
    id: existing?.id ?? crypto.randomUUID(),
    date: request.date,
    status: "queued",
    title: "",
    subtitle: dailySubtitle(request.date, stories.length),
    script: null,
    chapters: [],
    stories,
    audioUrl: null,
    transcriptOnly: false,
    error: null,
    createdAt: existing?.createdAt ?? now.toISOString(),
    updatedAt: now.toISOString(),
    readyAt: null,
    claimedAt: null,
    voicedAt: null,
  }
  await saveDaily(episode)
  return episode
}

export async function processDailyEpisode(id: string, now = new Date()): Promise<DailyEpisode | null> {
  if (hypecastPaused()) return getDaily(id)
  const episode = await claimDaily(id, now)
  if (!episode) return getDaily(id)
  try {
    const composed = await generateDailyScript(episode.stories, episode.date)
    episode.title = composed.title
    episode.subtitle = composed.subtitle
    episode.script = composed.script
    episode.chapters = composed.chapters
    episode.status = "voicing"
    await saveDaily(episode)
    const used = await dailyVoicesUsed(pacificDay(now))
    if (used >= dailyAudioCap()) {
      return finishTranscript(episode, now, "Daily audio cap reached.")
    }
    try {
      const audio = shouldMock()
        ? await synthesizeEpisode(composed.script, true)
        : await synthesizeGeminiEpisodeBudget(composed.script, 4)
      await writeEpisodeAudio(episode.id, audio)
      await uploadEpisodeAudio(episode.id, audio)
      episode.audioUrl = `/api/episodes/${episode.id}/audio`
      episode.transcriptOnly = false
      episode.voicedAt = now.toISOString()
      episode.error = null
    } catch (error) {
      episode.transcriptOnly = true
      episode.audioUrl = null
      episode.error = error instanceof Error ? error.message : "Voice failed."
    }
    episode.status = "ready"
    episode.readyAt = now.toISOString()
    await saveDaily(episode)
    return episode
  } catch (error) {
    episode.status = "failed"
    episode.error = error instanceof Error ? error.message : "Daily episode failed."
    await saveDaily(episode)
    return episode
  }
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

async function finishTranscript(episode: DailyEpisode, now: Date, reason: string): Promise<DailyEpisode> {
  episode.transcriptOnly = true
  episode.audioUrl = null
  episode.error = reason
  episode.status = "ready"
  episode.readyAt = now.toISOString()
  await saveDaily(episode)
  return episode
}

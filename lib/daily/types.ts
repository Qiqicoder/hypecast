import type { ChapterTiming, TranscriptSegment } from "@/lib/audio/timeline"

import type { Script } from "@/lib/types"

export interface DailyStoryInput {
  title?: string
  summary?: string
  debate?: string
  urls?: string[]
  rank?: number
  why_today?: string
  whyToday?: string
  pro?: string
  pro_angle?: string
  con?: string
  con_angle?: string
  score?: number
  story_score?: number
  debate_worthiness?: number
  est_minutes?: number
  primary_source_url?: string
  supporting_urls?: string[]
  engagement?: string
}

export interface DailyStory {
  title: string
  summary: string
  debate: string
  whyToday: string
  pro: string
  con: string
  engagement: string
  storyScore: number
  debateWorthiness: number
  estMinutes: number
  urls: string[]
}

export interface DailyChapter {
  id: string
  label: string
  lineStart: number
  sources: string[]
}

export type DailyStatus = "queued" | "writing" | "voicing" | "ready" | "failed"
export type PendingStage = "script" | "tts" | "upload" | "failed" | "pv-script" | "pv-tts" | "pv-upload" | "pv-failed"

export interface DailyEpisode {
  id: string
  date: string
  status: DailyStatus
  title: string
  subtitle: string
  script: Script | null
  chapters: DailyChapter[]
  stories: DailyStory[]
  audioUrl: string | null
  transcriptOnly: boolean
  error: string | null
  createdAt: string
  updatedAt: string
  readyAt: string | null
  claimedAt: string | null
  voicedAt: string | null
  lang: "en" | "zh"
  slug: string | null
  isSample: boolean
  durationSeconds: number | null
  coverUrl: string | null
  pendingStage: PendingStage | null
  pendingTitle: string
  pendingSubtitle: string
  pendingScript: Script | null
  pendingChapters: DailyChapter[]
  pendingStories: DailyStory[]
  pendingAudioUrl: string | null
  pendingError: string | null
  pendingClaimedAt: string | null
  pendingVoicedAt: string | null
  pendingDurationSeconds: number | null
  pendingCoverUrl: string | null
  /** Measured timeline of the delivered audio. See lib/audio/timeline.ts. */
  transcriptSegments: TranscriptSegment[] | null
  chapterTimings: ChapterTiming[] | null
  pendingTranscriptSegments: TranscriptSegment[] | null
  pendingChapterTimings: ChapterTiming[] | null
}

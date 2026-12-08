import type { Script } from "@/lib/types"
import type { FailReason } from "@/lib/flash/templates"

export type FlashStatus =
  | "queued"
  | "reading"
  | "writing"
  | "voicing"
  | "almost_ready"
  | "ready"
  | "replied"
  | "failed"
  | "skipped"

export type FlashTemplate =
  | "t1"
  | "t2"
  | "t3"
  | "t4"
  | "d1"
  | "s1"
  // Stack commands (one reply, never a take): saved, already saved, stack full, empty-stack mix, drop.
  | "sv"
  | "as"
  | "sf"
  | "mxe"
  | "dr"

export interface CachedPost {
  id: string
  text: string
  author: string
  url: string
}

export interface FlashCache {
  root?: CachedPost
  replies?: CachedPost[]
  script?: Script
  audioUrl?: string
  transcriptOnly?: boolean
  durationSeconds?: number
  language?: "en" | "zh"
  reason?: FailReason
  ackAttempts?: number
  readyAttempts?: number
  /** Ready-reply frame index used for this mention (rotation). */
  replyFrame?: number
  ackNextAt?: string | null
  readyNextAt?: string | null
  /** Why the ready reply was not posted (status and X message, no secrets). Set when it fails or gives up. */
  readyError?: string
  /** Why the first reply was not posted. */
  ackError?: string
  suppressReady?: boolean
  /** "web" for takes submitted on /make. Web takes never reply on X. */
  origin?: "x" | "web"
  /** Web takes: the X post ids that were submitted, in order (1–3). */
  webPosts?: string[]
  /** Web takes: content address of the submission (sha256 of the sorted post ids), for dedupe. */
  webKey?: string
  /** Web takes with several links: the threads after the first one. */
  extraThreads?: Array<{ root: CachedPost; replies: CachedPost[] }>
  /** Line-by-line VoiceStudio progress (pipeline internal). */
  voice?: import("@/lib/tts/line-voice").VoiceBuildState
  /** take (default) or mix. specs/04 §4, 2026-12-04. */
  kind?: "take" | "mix"
  /** Public lens label. Never the user's wording. */
  lens?: import("@/lib/flash/angle").Lens | null
  /** Up to two lens labels, primary first (08 §3.2). */
  lenses?: import("@/lib/flash/angle").Lens[]
  /** Research gathered before writing (posts, replies, related posts, images, articles). */
  research?: import("@/lib/flash/research").JobResearch
  /** Every source used, for the episode Sources list. */
  sources?: import("@/lib/flash/research").EpisodeSource[]
  /** The angle text was unclear/off-topic/unsafe, so a general take was made. */
  angleFallback?: boolean
  /** Internal script input only. Never returned by public APIs. */
  angleText?: string | null
  /** Which fixed R0 template was sent for this job. */
  r0?: import("@/lib/flash/reply-templates").ReplyTemplateId
  /** Mix only: the stories in this episode. */
  mixStories?: import("@/lib/flash/mix").MixStory[]
  /** Mix only: chapter marks by line index. */
  chapters?: import("@/lib/flash/mix").MixChapter[]
  /** Music parts placed on the delivered audio (intro / sting / outro), for verification. */
  music?: Array<{ kind: string; start_seconds: number; end_seconds: number }>
  ttsCalls?: number
  /** Stage timestamps (ISO) for latency tracking: claimed, read, researched, scripted, voiced, mixed, ready. */
  /** Measured per-line timeline of the delivered audio (intro music, stings and gaps included). */
  transcriptSegments?: import("@/lib/audio/timeline").TranscriptSegment[]
  chapterTimings?: import("@/lib/audio/timeline").ChapterTiming[]
  stageTimings?: Record<string, string>
  /** Mix only: stack post ids to clear once the mix succeeds. */
  stackConsume?: string[]
  /** Set when a finished take was regenerated in place: audio and cover URLs carry ?v= so caches fetch the new files. */
  mediaVersion?: string
}

export interface FlashJob {
  id: string
  mentionId: string
  xUserId: string
  handle: string
  conversationId: string
  rootPostId: string | null
  status: FlashStatus
  template: FlashTemplate | null
  ackReplyPostId: string | null
  readyReplyPostId: string | null
  error: string | null
  attempts: number
  mentionCreatedAt: string
  receivedAt: string
  readyAt: string | null
  repliedAt: string | null
  claimedAt: string | null
  updatedAt: string
  cachedText: FlashCache
}

export interface UsageDay {
  day: string
  replies: number
  reads: number
  audio: number
  users: string[]
  alerted: string[]
}

export interface AlertRow {
  id: string
  day: string
  kind: string
  message: string
  createdAt: string
}

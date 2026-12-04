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

export type FlashTemplate = "t1" | "t2" | "t3" | "t4" | "d1" | "s1"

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
  ackNextAt?: string | null
  readyNextAt?: string | null
  suppressReady?: boolean
  /** Line-by-line VoiceStudio progress (pipeline internal). */
  voice?: import("@/lib/tts/line-voice").VoiceBuildState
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

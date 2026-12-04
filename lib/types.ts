export type Language = "en" | "zh"
export type Speaker = "mira" | "ren"
/**
 * Cover motif category, Ziying's fixed library (palette-from-ziying.md section 3,
 * docs/cover-art-style.md). Older rows may still hold the previous enum
 * (model, chip, open_source, agent, robot, data); lib/cover-art.ts maps them.
 */
export type CoverMotif =
  | "launch"
  | "debate"
  | "agents"
  | "compute"
  | "open"
  | "policy"
  | "research"
  | "business"
export type JobStatus = "queued" | "scripting" | "voicing" | "ready" | "error"
export type TtsProviderId = "gemini" | "openai" | "qwen" | "minimax"
export type LlmProviderId = "gemini" | "openai"
export type StorySourceId = "hn" | "rss" | "x" | "sample"
export type BriefSource = "editorial" | "template" | "model"

export interface ScriptLine {
  speaker: Speaker
  text: string
  /** X post id when this line states a claim from that post. */
  sourcePostId?: string
  sourceUrl?: string
  /** Research source ids this line draws on (e.g. "S1", "S1-R3"). Internal; resolved to URLs. */
  sourceIds?: string[]
}

export interface Script {
  title: string
  language: Language
  lines: ScriptLine[]
  /** Cover hook: 2 to 5 words, at most 28 characters. Colons and question marks kept; generic teasers rejected. */
  coverHook?: string
  /** Geometric motif category for cover art. */
  coverMotif?: CoverMotif
}

export interface Job {
  id: string
  status: JobStatus
  language: Language
  title: string
  sourceUrl?: string
  sourceText: string
  storyId?: string
  script?: Script
  progress: number
  stageDetail: string
  voicedLines: number
  totalLines: number
  audioUrl?: string
  audioBytes?: number
  provider: TtsProviderId | "mock"
  mock: boolean
  error?: string
  createdAt: string
  updatedAt: string
}

export interface StoryCard {
  id: string
  source: StorySourceId
  title: string
  url: string
  discussionUrl?: string
  text: string
  brief: Record<Language, string>
  pros: Record<Language, string[]>
  cons: Record<Language, string[]>
  points?: number
  author?: string
  collectedAt: string
  briefSource: BriefSource
}

export interface StoryFeed {
  stories: StoryCard[]
  fetchedAt: string | null
  liveCount: number
  warnings: string[]
}

export interface RawStory {
  id: string
  source: Exclude<StorySourceId, "sample">
  title: string
  url: string
  discussionUrl?: string
  text?: string
  points?: number
  author?: string
}

export function isTerminal(status: JobStatus): boolean {
  return status === "ready" || status === "error"
}

export function estimateMinutes(script: Script): number {
  const body = script.lines.map((line) => line.text).join(" ")
  if (script.language === "zh") {
    const chars = body.replace(/\s/g, "").length
    return Math.max(1, Math.round(chars / 230))
  }
  const words = body.split(/\s+/).filter(Boolean).length
  return Math.max(1, Math.round(words / 155))
}

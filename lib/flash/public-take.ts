import { canonicalCoverMotif } from "@/lib/cover-art"
import { isLens, type Lens } from "@/lib/flash/angle"
import { takeUrl } from "@/lib/flash/templates"
import type { FailReason } from "@/lib/flash/templates"
import type { FlashJob, FlashStatus } from "@/lib/flash/types"

export interface PublicLine {
  speaker: "hype" | "hold"
  text: string
  source_post_id?: string
  source_url?: string
}

export interface PublicTake {
  found: boolean
  id?: string
  handle?: string
  status?: FlashStatus
  step?: number
  eta_label?: string
  title?: string
  thread?: { author: string; text: string; url: string }
  script?: { title: string; lines: PublicLine[] }
  audio_url?: string
  duration_seconds?: number
  transcript_only?: boolean
  reason?: FailReason
  share_url?: string
  updated_at?: string
  /** "web" when the take was submitted on /make (no X replies). */
  origin?: "x" | "web"
  /** How many threads the take covers (web takes can merge up to three). */
  thread_count?: number
  cover_hook?: string
  cover_motif?: string
  /** Stored PNG cover served by /api/covers/:id, or null until a renderer stores one. */
  cover_image_url?: string | null
  /** Cache-busting version for audio/cover URLs after an in-place regeneration. */
  media_version?: string | null
  /** take (default) or mix. */
  kind?: "take" | "mix"
  /** Lens label only (designers … custom). Never the user's wording. */
  lens?: Lens | null
  /** Chapters, by line index into script.lines. */
  chapters?: Array<{ id: string; kind: string; title: string; line_start: number }>
  /** Measured per-line timeline of the audio (seconds on the delivered file). */
  transcript_segments?: import("@/lib/audio/timeline").TranscriptSegment[]
  /** Up to two lens labels, primary first. */
  lenses?: Lens[]
  /** Every source used in the episode (posts, quoted posts, replies, related posts, articles, images). */
  sources?: Array<{ url: string; label: string; kind: string }>
}

const STEPS: Record<string, { step: number; eta: string }> = {
  queued: { step: 1, eta: "" },
  reading: { step: 2, eta: "" },
  writing: { step: 3, eta: "" },
  voicing: { step: 4, eta: "" },
  almost_ready: { step: 5, eta: "" },
}

const SKIPPED: FailReason[] = ["protected", "deleted", "non_english", "unreadable", "off_topic"]

export function toPublicTake(job: FlashJob | null): PublicTake {
  if (!job) return { found: false }
  const reason = job.cachedText.reason
  const failed = job.template === "t4" || job.status === "failed" || job.status === "skipped"
  const status: FlashStatus = failed ? (reason && SKIPPED.includes(reason) ? "skipped" : "failed") : job.status
  const progressing = !failed && status in STEPS
  const script = job.cachedText.script
  const terminal = failed || status === "ready" || status === "replied"
  const payload: PublicTake = {
    found: true,
    id: job.id,
    handle: job.handle,
    status,
    updated_at: job.updatedAt,
    origin: job.cachedText.origin === "web" ? "web" : "x",
  }
  if (job.cachedText.extraThreads?.length) payload.thread_count = job.cachedText.extraThreads.length + 1
  if (progressing) {
    payload.step = STEPS[status]!.step
    payload.eta_label = STEPS[status]!.eta
  }
  if (script?.title) payload.title = script.title
  if (script?.coverHook) payload.cover_hook = script.coverHook
  if (script?.coverMotif) payload.cover_motif = canonicalCoverMotif(script.coverMotif) ?? script.coverMotif
  if (job.cachedText.root) {
    payload.thread = {
      author: job.cachedText.root.author,
      text: job.cachedText.root.text,
      url: job.cachedText.root.url,
    }
  }
  if (script && !failed) {
    payload.script = {
      title: script.title,
      lines: script.lines.map((line) => ({
        speaker: line.speaker === "ren" ? "hold" : "hype",
        text: line.text,
        source_post_id: line.sourcePostId,
        source_url: line.sourceUrl,
      })),
    }
  }
  if (!failed && job.cachedText.transcriptOnly) payload.transcript_only = true
  else if (!failed && (job.status === "ready" || job.status === "replied" || job.status === "almost_ready")) {
    payload.audio_url = job.cachedText.audioUrl || `/api/episodes/${job.id}/audio`
    if (job.cachedText.durationSeconds) payload.duration_seconds = job.cachedText.durationSeconds
    if (job.cachedText.transcriptSegments?.length) payload.transcript_segments = job.cachedText.transcriptSegments
  }
  if (failed && reason) payload.reason = reason
  if (terminal) payload.share_url = takeUrl(job.id)
  payload.kind = job.cachedText.kind === "mix" ? "mix" : "take"
  if (isLens(job.cachedText.lens)) payload.lens = job.cachedText.lens
  const lenses = (job.cachedText.lenses ?? []).filter((l) => isLens(l))
  if (lenses.length) payload.lenses = lenses.slice(0, 2)
  if (job.cachedText.sources?.length && !failed) {
    payload.sources = job.cachedText.sources.map((s) => ({ url: s.url, label: s.label, kind: s.kind }))
  }
  if (job.cachedText.chapters?.length && script && !failed) {
    payload.chapters = job.cachedText.chapters.map((chapter) => ({
      id: chapter.id,
      kind: chapter.kind,
      title: chapter.title,
      line_start: chapter.lineStart,
    }))
  }
  return payload
}

export function takeOgTitle(job: FlashJob | null): string {
  if (!job) return "HypeCast"
  if (job.template === "t4" || job.status === "failed" || job.status === "skipped") return "We couldn't make this take."
  if (job.status === "ready" || job.status === "replied") {
    return job.cachedText.script?.title || (job.handle ? `@${job.handle}'s take` : "A HypeCast take")
  }
  return "Being made…"
}

export function inProgressStatus(status: string | undefined): boolean {
  return Boolean(status && status in STEPS)
}

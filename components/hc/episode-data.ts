import { hostId, hostName, type HostId } from "@/components/hosts"

/** One shape for both daily episodes and takes, so every player view renders the same way. */
export interface EpisodeLine {
  host: HostId
  name: string
  text: string
  start: number | null
  end: number | null
  sources: string[]
  chapterId: string | null
}

export interface EpisodeChapter {
  id: string
  title: string
  start: number | null
}

export interface Segment {
  kind: "speech" | "music"
  host: HostId | null
  start: number
  end: number
}

export interface EpisodeData {
  id: string
  kind: "daily" | "take" | "mix"
  /** Lens label for /e (specs/04 §2 LensChip). */
  lens?: import("@/lib/flash/angle").Lens | null
  /** Up to two lens labels, primary first. */
  lenses?: import("@/lib/flash/angle").Lens[]
  eyebrow: string
  title: string
  dek: string
  coverTitle: string
  art: CoverArtKind
  theme: CoverTheme
  /** Episode id with a stored v4 cover PNG (`/api/covers/{id}`); null = use the SVG CoverArt fallback. */
  coverImageId?: string | null
  audioUrl: string | null
  transcriptOnly: boolean
  duration: number
  chapters: EpisodeChapter[]
  lines: EpisodeLine[]
  segments: Segment[]
  sources: Array<{ url: string; label: string; chapter: string | null }>
  shareUrl: string | null
  timingEstimated: boolean
}

export type CoverTheme = "orange" | "blue" | "yellow" | "green"
export type CoverArtKind = "chairs" | "hands" | "orb"

const THEMES: CoverTheme[] = ["orange", "blue", "yellow", "green"]

/** Daily covers rotate by date so neighbours never share a background. */
export function themeFor(key: string): CoverTheme {
  const day = /^\d{4}-\d{2}-\d{2}$/.test(key) ? Math.floor(Date.parse(`${key}T12:00:00Z`) / 86_400_000) : hash(key)
  return THEMES[((day % THEMES.length) + THEMES.length) % THEMES.length]!
}

/** Backend `cover_motif` → one of the cut-paper compositions. */
export function artFor(motif: string | null | undefined, fallbackKey: string): CoverArtKind {
  switch (motif) {
    // Legacy backend keys.
    case "agent":
    case "robot":
    case "policy":
      return "hands"
    case "chip":
    case "compute":
    case "open_source":
    case "data":
      return "orb"
    case "model":
      return "chairs"
    // v4 motif library keys (docs/cover-art-style.md section 3).
    case "agents":
      return "hands"
    case "research":
    case "business":
      return "orb"
    case "launch":
    case "debate":
    case "open":
      return "chairs"
    default:
      return (["chairs", "hands", "orb"] as const)[hash(fallbackKey) % 3]!
  }
}

function hash(value: string): number {
  let out = 5381
  for (const char of value) out = (out * 33 + char.charCodeAt(0)) >>> 0
  return out
}

export function formatTime(seconds: number): string {
  const safe = Math.max(0, Math.floor(seconds || 0))
  return `${Math.floor(safe / 60)}:${String(safe % 60).padStart(2, "0")}`
}

export function formatDate(date: string, style: "short" | "long" = "short"): string {
  const parsed = new Date(`${date}T12:00:00Z`)
  if (Number.isNaN(parsed.getTime())) return date
  return parsed.toLocaleDateString("en-US", {
    month: style === "short" ? "short" : "long",
    day: "2-digit",
    year: "numeric",
    timeZone: "UTC",
  })
}

/** Short, one-title-per-episode headline: prefer the 2–5 word cover hook. */
export function headline(title: string, hook?: string | null): string {
  const clean = (hook || "").trim()
  if (clean) return /[.?!]$/.test(clean) ? clean : `${clean}.`
  return title
}

/**
 * Per-line timing. Measured segments win. Otherwise lines are spread across the audio
 * by word count, and the view says the timing is approximate.
 */
export function timeLines(
  raw: Array<{ speaker: string; text: string; sources: string[]; chapterId: string | null }>,
  duration: number,
  measured: Array<{ speaker: string | null; line_start: number | null; line_end: number | null; start_seconds: number; end_seconds: number; kind: string }> | null,
): { lines: EpisodeLine[]; segments: Segment[]; estimated: boolean } {
  const lines: EpisodeLine[] = raw.map((line) => ({
    host: hostId(line.speaker),
    name: hostName(line.speaker),
    text: line.text,
    start: null,
    end: null,
    sources: line.sources,
    chapterId: line.chapterId,
  }))
  const segments: Segment[] = []

  if (measured && measured.length) {
    for (const part of measured) {
      if (part.kind !== "speech") {
        segments.push({ kind: "music", host: null, start: part.start_seconds, end: part.end_seconds })
        continue
      }
      if (part.line_start == null) continue
      const end = part.line_end ?? part.line_start + 1
      const span = part.end_seconds - part.start_seconds
      const count = Math.max(1, end - part.line_start)
      for (let index = part.line_start; index < end && index < lines.length; index += 1) {
        const line = lines[index]!
        if (part.line_end === part.line_start + 1 || count === 1) {
          line.start = part.start_seconds
          line.end = part.end_seconds
        } else if (line.start == null) {
          line.start = part.start_seconds + (span * (index - part.line_start)) / count
          line.end = part.start_seconds + (span * (index - part.line_start + 1)) / count
        }
      }
    }
    for (const line of lines) {
      if (line.start != null && line.end != null) segments.push({ kind: "speech", host: line.host, start: line.start, end: line.end })
    }
    segments.sort((a, b) => a.start - b.start)
    if (lines.every((line) => line.start != null)) return { lines, segments, estimated: false }
  }

  const words = lines.map((line) => Math.max(1, line.text.split(/\s+/).length))
  const total = words.reduce((sum, value) => sum + value, 0)
  const usable = duration > 0 ? duration : total / 2.6
  let cursor = 0
  segments.length = 0
  lines.forEach((line, index) => {
    const span = (usable * words[index]!) / total
    line.start = cursor
    line.end = cursor + span
    segments.push({ kind: "speech", host: line.host, start: cursor, end: cursor + span })
    cursor += span
  })
  return { lines, segments, estimated: true }
}

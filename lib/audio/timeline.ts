import { canonicalWav, concatWav, wavDurationSeconds, wavInfo } from "@/lib/audio/wav"
import type { ScriptLine } from "@/lib/types"

/**
 * Timeline of the delivered episode, measured from the decoded PCM parts that are
 * concatenated. Nothing here is estimated from word counts.
 *
 * Precision:
 * - Part boundaries (intro, sting, outro, each TTS group) are exact to one PCM sample
 *   of the pre-encode WAV (1/24000 s). If the WAV is later encoded to MP3, encoder
 *   delay/padding can shift playback by up to ~50 ms.
 * - Per-line times inside a TTS group come from a pause split: the pauses found in that
 *   group's audio are matched to the line boundaries. When the split does not find a
 *   clean one-pause-per-boundary match, the lines of that group share the group's span
 *   and are marked timing: "group".
 */

export type PartKind = "intro" | "sting" | "outro" | "speech"

export interface TimelinePart {
  kind: PartKind
  wav: Buffer
  /** Index into script.lines for the first line of this speech group. */
  lineStart?: number
  /** Exclusive end line index of this speech group. */
  lineEnd?: number
}

export interface TranscriptSegment {
  kind: PartKind
  /** "mira" = Fern, "ren" = Sisyphus. Null for music parts and unsplit groups. */
  speaker: "mira" | "ren" | null
  text: string | null
  line_start: number | null
  /** Exclusive. */
  line_end: number | null
  start_seconds: number
  end_seconds: number
  timing: "measured" | "pause_split" | "group"
}

export interface ChapterTiming {
  id: string
  title: string
  line_start: number
  start_seconds: number | null
}

const round3 = (value: number) => Math.round(value * 1000) / 1000

export function isWav(buf: Buffer): boolean {
  return buf.subarray(0, 4).toString("ascii") === "RIFF"
}

/** Decoded duration of a WAV part, or null when the part is not WAV (for example mock MP3). */
export function partDurationSeconds(buf: Buffer): number | null {
  if (!isWav(buf)) return null
  try {
    return wavDurationSeconds(buf)
  } catch {
    return null
  }
}

export function buildMixedWav(parts: TimelinePart[]): Buffer {
  const wavs = parts.map((part) => canonicalWav(part.wav))
  return wavs.length === 1 ? wavs[0]! : concatWav(wavs)
}

interface Pause {
  start: number
  end: number
}

/** Pauses (low-energy runs) inside a speech WAV, in seconds from the start of that WAV. */
export function findPauses(
  wav: Buffer,
  options: { frameMs?: number; minPauseMs?: number; relativeDb?: number } = {},
): Pause[] {
  const info = wavInfo(canonicalWav(wav))
  if (info.bitsPerSample !== 16 || info.channels !== 1) return []
  const frameMs = options.frameMs ?? 20
  const minPauseMs = options.minPauseMs ?? 220
  const relativeDb = options.relativeDb ?? -32
  const frame = Math.max(1, Math.round((info.sampleRate * frameMs) / 1000))
  const total = Math.floor(info.pcm.length / 2)
  const rms: number[] = []
  for (let start = 0; start < total; start += frame) {
    const end = Math.min(total, start + frame)
    let sum = 0
    for (let i = start; i < end; i += 1) {
      const s = info.pcm.readInt16LE(i * 2) / 32768
      sum += s * s
    }
    rms.push(Math.sqrt(sum / Math.max(1, end - start)))
  }
  const sorted = [...rms].sort((a, b) => a - b)
  const loud = sorted[Math.floor(sorted.length * 0.9)] ?? 0
  if (loud <= 0) return []
  const threshold = loud * Math.pow(10, relativeDb / 20)
  const minFrames = Math.max(1, Math.round(minPauseMs / frameMs))
  const pauses: Pause[] = []
  let runStart = -1
  for (let i = 0; i <= rms.length; i += 1) {
    const quiet = i < rms.length && rms[i]! < threshold
    if (quiet && runStart < 0) runStart = i
    if (!quiet && runStart >= 0) {
      // Ignore leading and trailing silence: they are not line boundaries.
      if (i - runStart >= minFrames && runStart > 0 && i < rms.length) {
        pauses.push({
          start: (runStart * frame) / info.sampleRate,
          end: (Math.min(total, i * frame)) / info.sampleRate,
        })
      }
      runStart = -1
    }
  }
  return pauses
}

/**
 * Match pauses to the boundaries between consecutive lines. Uses the longest
 * (lines - 1) pauses when there are more pauses than boundaries; gives up when there
 * are fewer, so a wrong split is never stored as a per-line time.
 */
function splitLines(wav: Buffer, lines: ScriptLine[], lineStart: number, offset: number, groupEnd: number): TranscriptSegment[] | null {
  if (lines.length <= 1) return null
  const pauses = findPauses(wav)
  const needed = lines.length - 1
  if (pauses.length < needed) return null
  const chosen = [...pauses]
    .sort((a, b) => b.end - b.start - (a.end - a.start))
    .slice(0, needed)
    .sort((a, b) => a.start - b.start)
  const segments: TranscriptSegment[] = []
  let cursor = offset
  for (let index = 0; index < lines.length; index += 1) {
    const line = lines[index]!
    const boundary = index < chosen.length ? chosen[index]! : null
    const end = boundary ? offset + (boundary.start + boundary.end) / 2 : groupEnd
    segments.push({
      kind: "speech",
      speaker: line.speaker === "ren" ? "ren" : "mira",
      text: line.text,
      line_start: lineStart + index,
      line_end: lineStart + index + 1,
      start_seconds: round3(cursor),
      end_seconds: round3(end),
      timing: "pause_split",
    })
    cursor = end
  }
  return segments
}

export function buildTranscriptTimeline(
  parts: TimelinePart[],
  scriptLines: ScriptLine[],
  chapters: { id: string; label: string; lineStart: number }[],
): { segments: TranscriptSegment[]; chapters: ChapterTiming[]; durationSeconds: number } {
  const segments: TranscriptSegment[] = []
  let cursor = 0
  for (const part of parts) {
    const duration = partDurationSeconds(part.wav)
    if (duration == null) return { segments: [], chapters: [], durationSeconds: 0 }
    const start = cursor
    const end = cursor + duration
    if (part.kind !== "speech") {
      segments.push({
        kind: part.kind,
        speaker: null,
        text: null,
        line_start: null,
        line_end: null,
        start_seconds: round3(start),
        end_seconds: round3(end),
        timing: "measured",
      })
    } else {
      const lineStart = part.lineStart ?? 0
      const lineEnd = part.lineEnd ?? scriptLines.length
      const lines = scriptLines.slice(lineStart, lineEnd)
      const split = splitLines(part.wav, lines, lineStart, start, end)
      if (split) segments.push(...split)
      else if (lines.length === 1) {
        const line = lines[0]!
        segments.push({
          kind: "speech",
          speaker: line.speaker === "ren" ? "ren" : "mira",
          text: line.text,
          line_start: lineStart,
          line_end: lineEnd,
          start_seconds: round3(start),
          end_seconds: round3(end),
          timing: "measured",
        })
      } else {
        segments.push({
          kind: "speech",
          speaker: null,
          text: lines.map((line) => line.text).join(" "),
          line_start: lineStart,
          line_end: lineEnd,
          start_seconds: round3(start),
          end_seconds: round3(end),
          timing: "group",
        })
      }
    }
    cursor = end
  }
  const chapterTimings: ChapterTiming[] = chapters.map((chapter) => {
    const hit = segments.find(
      (segment) => segment.kind === "speech" && segment.line_end != null && segment.line_end > chapter.lineStart && (segment.line_start ?? 0) <= chapter.lineStart,
    )
    return {
      id: chapter.id,
      title: chapter.label,
      line_start: chapter.lineStart,
      start_seconds: hit ? hit.start_seconds : null,
    }
  })
  return { segments, chapters: chapterTimings, durationSeconds: round3(cursor) }
}

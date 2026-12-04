import { artFor, formatDate, headline, themeFor, timeLines, type EpisodeData } from "@/components/hc/episode-data"
import { sourceLabel } from "@/components/hc/source-label"
import type { DailyEpisode } from "@/lib/daily/types"
import type { PublicTake } from "@/lib/flash/public-take"

/** Daily episode from the store → the shared view model. Pure; safe on server or client. */
export function dailyToEpisode(episode: DailyEpisode, shareUrl: string | null, coverImageId: string | null = null): EpisodeData {
  const script = episode.script
  const hook = script?.coverHook ?? null
  const chapterStarts = new Map((episode.chapterTimings ?? []).map((c) => [c.id, c.start_seconds]))
  const chapters = episode.chapters.map((chapter) => ({
    id: chapter.id,
    title: chapter.label,
    start: chapterStarts.get(chapter.id) ?? null,
  }))
  const lineChapter = (index: number) => {
    let id: string | null = null
    for (const chapter of episode.chapters) if (chapter.lineStart <= index) id = chapter.id
    return id
  }
  const raw = (script?.lines ?? []).map((line, index) => ({
    speaker: line.speaker,
    text: line.text,
    sources: line.sourceUrl ? [line.sourceUrl] : [],
    chapterId: lineChapter(index),
  }))
  const duration = episode.durationSeconds ?? 0
  const timed = timeLines(raw, duration, episode.transcriptSegments)

  // Chapters without a measured start take the first line's start in that chapter.
  for (const chapter of chapters) {
    if (chapter.start != null) continue
    const first = timed.lines.find((line) => line.chapterId === chapter.id)
    chapter.start = first?.start ?? null
  }
  if (chapters[0] && chapters[0].start == null) chapters[0].start = 0

  const sources: EpisodeData["sources"] = []
  const seen = new Set<string>()
  for (const chapter of episode.chapters) {
    for (const url of chapter.sources) {
      if (seen.has(url)) continue
      seen.add(url)
      sources.push({ url, label: sourceLabel(url), chapter: chapter.label })
    }
  }

  const title = headline(episode.title, hook)
  return {
    id: episode.id,
    kind: "daily",
    eyebrow: `HypeCast Daily / ${formatDate(episode.date)}`,
    title,
    dek: same(title, episode.title) ? episode.subtitle : episode.title,
    coverTitle: title,
    art: artFor(script?.coverMotif, episode.date),
    theme: themeFor(episode.date),
    coverImageId,
    audioUrl: episode.audioUrl,
    transcriptOnly: episode.transcriptOnly,
    duration,
    chapters,
    lines: timed.lines,
    segments: timed.segments,
    sources,
    shareUrl,
    timingEstimated: timed.estimated,
  }
}

/** Public take JSON → the shared view model. Line times come from the measured audio timeline when present. */
export function takeToEpisode(take: PublicTake, coverImageId: string | null = null): EpisodeData {
  const id = take.id ?? "take"
  const rawTitle = take.title || take.script?.title || (take.handle ? `@${take.handle}'s take` : "Your take")
  const title = headline(rawTitle, take.cover_hook)
  const marks = [...(take.chapters ?? [])].sort((a, b) => a.line_start - b.line_start)
  const chapterFor = (index: number): string | null => {
    let id: string | null = null
    for (const mark of marks) if (mark.line_start <= index) id = mark.id
    return id
  }
  const raw = (take.script?.lines ?? []).map((line, index) => ({
    speaker: line.speaker,
    text: line.text,
    sources: line.source_url ? [line.source_url] : [],
    chapterId: chapterFor(index),
  }))
  const duration = take.duration_seconds ?? 0
  const timed = timeLines(raw, duration, take.transcript_segments ?? null)
  const sources: EpisodeData["sources"] = []
  if (take.thread?.url) sources.push({ url: take.thread.url, label: sourceLabel(take.thread.url), chapter: "Original thread" })
  for (const source of take.sources ?? []) {
    if (!sources.some((s) => s.url === source.url)) sources.push({ url: source.url, label: source.label || sourceLabel(source.url), chapter: null })
  }
  for (const line of raw) for (const url of line.sources) if (!sources.some((s) => s.url === url)) sources.push({ url, label: sourceLabel(url), chapter: null })
  return {
    id,
    kind: take.kind === "mix" ? "mix" : "take",
    lens: take.lens ?? null,
    lenses: take.lenses ?? (take.lens ? [take.lens] : []),
    eyebrow:
      take.kind === "mix"
        ? `Mix for @${take.handle ?? "you"}`
        : take.handle
          ? `Take for @${take.handle}`
          : take.thread_count && take.thread_count > 1
            ? `Your take · ${take.thread_count} threads`
            : "Your take",
    title,
    dek: same(title, rawTitle) ? "" : rawTitle,
    coverTitle: title,
    art: artFor(take.cover_motif, id),
    theme: themeFor(id),
    coverImageId,
    audioUrl: take.audio_url ?? null,
    transcriptOnly: Boolean(take.transcript_only),
    duration,
    chapters: marks.map((mark) => ({
      id: mark.id,
      title: mark.title,
      start: timed.lines.find((line) => line.chapterId === mark.id)?.start ?? null,
    })),
    lines: timed.lines,
    segments: timed.segments,
    sources,
    shareUrl: take.share_url ?? null,
    timingEstimated: timed.estimated,
  }
}

function same(a: string, b: string): boolean {
  const clean = (value: string) => value.trim().replace(/[.?!]+$/, "").toLowerCase()
  return clean(a) === clean(b)
}

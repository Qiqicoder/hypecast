import { NextResponse } from "next/server"
import { canonicalCoverMotif } from "@/lib/cover-art"
import { storedCoverImageUrl } from "@/lib/cover/renderer"
import { getDaily, getDailyByDate, getDailyBySlug } from "@/lib/daily/store"

export const dynamic = "force-dynamic"

/**
 * Public JSON for one daily episode (live episodes and samples).
 * `id` may be the episode id, a YYYY-MM-DD date (live episode for that date), or a sample slug.
 * Read-only. Pipeline-owned.
 */
export async function GET(_request: Request, context: { params: Promise<{ id: string }> }) {
  const { id } = await context.params
  const episode = /^\d{4}-\d{2}-\d{2}$/.test(id)
    ? await getDailyByDate(id).catch(() => null)
    : ((await getDailyBySlug(id).catch(() => null)) ?? (await getDaily(id).catch(() => null)))
  if (!episode || episode.status !== "ready") {
    return NextResponse.json({ found: false }, { status: 404, headers: { "Cache-Control": "no-store" } })
  }
  const timings = new Map((episode.chapterTimings ?? []).map((chapter) => [chapter.id, chapter.start_seconds]))
  return NextResponse.json(
    {
      found: true,
      id: episode.id,
      date: episode.date,
      slug: episode.slug,
      is_sample: episode.isSample,
      lang: episode.lang,
      title: episode.title,
      subtitle: episode.subtitle,
      audio_url: episode.audioUrl,
      cover_url: episode.coverUrl,
      cover_hook: episode.script?.coverHook ?? null,
      cover_motif: canonicalCoverMotif(episode.script?.coverMotif),
      cover_image_url: await storedCoverImageUrl(episode.id),
      duration_seconds: episode.durationSeconds,
      chapters: episode.chapters.map((chapter) => ({
        id: chapter.id,
        title: chapter.label,
        line_start: chapter.lineStart,
        start_seconds: timings.has(chapter.id) ? timings.get(chapter.id) : null,
        sources: chapter.sources,
      })),
      transcript_segments: episode.transcriptSegments,
      script: episode.script,
      stories: episode.stories,
    },
    { headers: { "Cache-Control": "no-store" } },
  )
}

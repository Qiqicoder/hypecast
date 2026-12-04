/**
 * Stored v4 cover for mix episodes (cover / thumb / og PNGs, served by /api/covers/{id}).
 *
 * Uses its own V4CoverRenderer instance in `staticOnly` mode, so no image model is called at
 * runtime and the global renderer registration used by the daily pipeline is never touched.
 * The motif key is chosen deterministically from the stories (majority vote of the existing
 * keyword-based motif library; ties go to the earlier story).
 */
import { inferCoverMotif, normalizeCoverHook } from "@/lib/cover-art"
import { COVER_FORMATS } from "@/lib/cover/renderer"
import { V4CoverRenderer } from "@/lib/cover/v4-renderer"
import type { MixStory } from "@/lib/flash/mix"
import { uploadEpisodeCoverPng } from "@/lib/supabase"
import type { CoverMotif } from "@/lib/types"

export function mixCoverMotif(stories: Array<Pick<MixStory, "text" | "unreadable">>): CoverMotif {
  const votes = new Map<CoverMotif, number>()
  const order: CoverMotif[] = []
  for (const story of stories) {
    if (story.unreadable) continue
    const motif = inferCoverMotif(story.text ?? "")
    if (!votes.has(motif)) order.push(motif)
    votes.set(motif, (votes.get(motif) ?? 0) + 1)
  }
  let best: CoverMotif = "launch"
  let bestVotes = 0
  for (const motif of order) {
    const count = votes.get(motif) ?? 0
    if (count > bestVotes) {
      best = motif
      bestVotes = count
    }
  }
  return best
}

export function mixCoverHook(title: string): string {
  return normalizeCoverHook(title, title)
}

export async function storeMixCover(input: {
  id: string
  title: string
  stories: Array<Pick<MixStory, "text" | "unreadable">>
  date: string
}): Promise<{ stored: boolean; motif: CoverMotif }> {
  const renderer = new V4CoverRenderer({ staticOnly: true })
  const motif = mixCoverMotif(input.stories)
  let stored = 0
  for (const format of COVER_FORMATS) {
    try {
      const rendered = await renderer.render({
        episodeId: input.id,
        hook: mixCoverHook(input.title),
        motif,
        date: input.date,
        kicker: "HYPECAST MIX",
        title: input.title,
        format,
      })
      await uploadEpisodeCoverPng(input.id, rendered.png, format)
      stored += 1
    } catch (error) {
      console.error(`Mix cover render failed (${format}) for ${input.id}:`, error instanceof Error ? error.message : error)
    }
  }
  return { stored: stored > 0, motif }
}

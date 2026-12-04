import { artFor, formatDate, formatTime, headline, themeFor } from "@/components/hc/episode-data"
import type { HomeEpisode } from "@/components/hc/home"
import type { DailyEpisode } from "@/lib/daily/types"

/** Daily episode → one row or feature on the home page. */
export function toHome(episode: DailyEpisode, coverImageId: string | null = null): HomeEpisode {
  const title = headline(episode.title, episode.script?.coverHook)
  const stories = episode.stories.length
  return {
    id: episode.id,
    date: episode.date,
    dateLabel: formatDate(episode.date),
    title,
    dek: title.replace(/[.?!]+$/, "").toLowerCase() === episode.title.replace(/[.?!]+$/, "").toLowerCase() ? episode.subtitle : episode.title,
    meta: stories ? `${stories} ${stories === 1 ? "story" : "stories"}` : "",
    duration: episode.durationSeconds ? formatTime(episode.durationSeconds) : "",
    theme: themeFor(episode.date),
    art: artFor(episode.script?.coverMotif, episode.date),
    coverImageId,
    audioUrl: episode.transcriptOnly ? null : episode.audioUrl,
  }
}

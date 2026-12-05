import { audioObjectInfo } from "@/lib/supabase"
import { listDailyEpisodes } from "@/lib/daily/store"
import { buildFeed, type FeedEpisode } from "@/lib/feed"
import { appUrl } from "@/lib/x/ack"

export const runtime = "nodejs"
export const dynamic = "force-dynamic"

const MAX_ITEMS = 100
const sizeCache = new Map<string, { size: number; mimeType: string } | null>()

async function objectInfo(name: string) {
  if (sizeCache.has(name) && sizeCache.get(name)) return sizeCache.get(name)!
  const info = await audioObjectInfo(name).catch(() => null)
  sizeCache.set(name, info)
  return info
}

/** Podcast RSS of the published dailies. Only MP3 episodes are listed (Apple and Spotify do not take WAV). */
export async function GET() {
  const site = appUrl()
  const ready = (await listDailyEpisodes().catch(() => []))
    .filter((ep) => ep.status === "ready" && !ep.isSample && !ep.transcriptOnly && ep.audioUrl)
    .sort((a, b) => (a.date < b.date ? 1 : -1))
    .slice(0, MAX_ITEMS)
  const episodes: FeedEpisode[] = []
  for (const ep of ready) {
    const version = new URL(ep.audioUrl!, site).searchParams.get("v")
    const objectName = version ? `${ep.id}-${version.replace(/[^a-zA-Z0-9_-]/g, "")}.mp3` : `${ep.id}.mp3`
    const info = await objectInfo(objectName)
    if (!info || info.mimeType !== "audio/mpeg") continue
    episodes.push({
      id: ep.id,
      date: ep.date,
      title: ep.title,
      subtitle: ep.subtitle,
      storyTitles: ep.stories.map((story) => story.title),
      audioUrl: `${site}/api/episodes/${ep.id}/audio/${version ? version.replace(/[^a-zA-Z0-9_-]/g, "") : "latest"}.mp3`,
      audioBytes: info.size,
      durationSeconds: ep.durationSeconds,
      publishedAt: ep.readyAt ?? `${ep.date}T14:00:00Z`,
    })
  }
  const xml = buildFeed(episodes, { siteUrl: site, ownerEmail: process.env.PODCAST_OWNER_EMAIL })
  return new Response(xml, {
    headers: {
      "Content-Type": "application/rss+xml; charset=utf-8",
      "Cache-Control": "public, max-age=300, s-maxage=900, stale-while-revalidate=3600",
    },
  })
}

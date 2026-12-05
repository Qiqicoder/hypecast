import type { Metadata } from "next"
import Link from "next/link"
import { dailyToEpisode } from "@/components/hc/build-episode"
import { storedCoverIds } from "@/lib/cover/stored-covers"
import { EpisodeView } from "@/components/hc/episode-view"
import { dailyOgTitle } from "@/lib/daily/script"
import { getDailyByDate, getDailyBySlug, listDailyEpisodes } from "@/lib/daily/store"
import { SITE_DESCRIPTION, SITE_TITLE } from "@/lib/site-copy"
import { appUrl } from "@/lib/x/ack"

export const dynamic = "force-dynamic"

export async function generateMetadata({ params }: { params: Promise<{ date: string }> }): Promise<Metadata> {
  const { date } = await params
  const episode = await loadDaily(date)
  if (!episode || episode.status !== "ready") {
    return {
      title: "HypeCast Daily",
      description: SITE_DESCRIPTION,
      openGraph: { title: SITE_TITLE, description: SITE_DESCRIPTION, images: [new URL("/opengraph-image", appUrl()).toString()] },
      twitter: { card: "summary_large_image", title: SITE_TITLE, description: SITE_DESCRIPTION, images: [new URL("/twitter-image", appUrl()).toString()] },
    }
  }
  const title = dailyOgTitle(episode.title, episode.date)
  const description = episode.subtitle?.trim() || SITE_DESCRIPTION
  // Link preview: prefer the stored v4 OG PNG; fall back to the stored cover_url (legacy SVG).
  const storedOg = (await storedCoverIds()).has(episode.id) ? `/api/covers/${encodeURIComponent(episode.id)}?format=og` : null
  const ogSource = storedOg ?? episode.coverUrl
  const images = [new URL(ogSource ?? "/opengraph-image", appUrl()).toString()]
  return {
    title: episode.title,
    description,
    openGraph: { title, description, images },
    twitter: { card: "summary_large_image", title, description, images },
  }
}

export default async function DailyDatePage({ params }: { params: Promise<{ date: string }> }) {
  const { date } = await params
  const episode = await loadDaily(date)
  if (!episode || episode.status !== "ready" || !episode.script) {
    const today = new Intl.DateTimeFormat("en-CA", { timeZone: "America/Los_Angeles" }).format(new Date())
    const notYet = date === today || (episode && episode.status !== "failed")
    return (
      <main className="mx-auto w-full max-w-[900px] px-5 py-24 text-center md:px-10">
        <p className="hc-eyebrow">HypeCast Daily</p>
        <h1 className="hc-display mt-5 text-[clamp(46px,7vw,90px)]">
          {notYet ? (
            <>
              Not out <em>yet.</em>
            </>
          ) : (
            <>
              Nothing <em>here.</em>
            </>
          )}
        </h1>
        <p className="mt-4 text-muted-foreground">{notYet ? "Today's episode lands at 9 AM PT." : "No episode for that date."}</p>
        <Link href="/" className="mt-8 inline-block rounded-full bg-ink px-5 py-3 text-[14px] text-paper">
          Daily episodes
        </Link>
      </main>
    )
  }

  const shareUrl = `${appUrl()}/d/${episode.isSample && episode.slug ? episode.slug : episode.date}`
  const all = (await listDailyEpisodes().catch(() => []))
    .filter((item) => item.status === "ready" && !item.isSample)
    .sort((a, b) => a.date.localeCompare(b.date))
  const index = all.findIndex((item) => item.id === episode.id)
  const prev = index > 0 ? all[index - 1] : null
  const next = index >= 0 && index < all.length - 1 ? all[index + 1] : null

  return (
    <EpisodeView
      episode={dailyToEpisode(episode, shareUrl, (await storedCoverIds()).has(episode.id) ? episode.id : null)}
      footer={
        <nav className="mt-14 flex justify-between gap-6 border-t border-line pt-6 text-[13px]">
          {prev ? (
            <Link href={`/d/${prev.date}`} className="group inline-flex items-center gap-2">
              <span className="transition-transform group-hover:-translate-x-1">←</span> Previous
            </Link>
          ) : (
            <span />
          )}
          {next ? (
            <Link href={`/d/${next.date}`} className="group inline-flex items-center gap-2">
              Next <span className="transition-transform group-hover:translate-x-1">→</span>
            </Link>
          ) : null}
        </nav>
      }
    />
  )
}

async function loadDaily(key: string) {
  if (/^\d{4}-\d{2}-\d{2}$/.test(key)) return getDailyByDate(key).catch(() => null)
  return getDailyBySlug(key).catch(() => null)
}

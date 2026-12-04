import type { Metadata } from "next"
import { DailyPlayer } from "@/components/daily-player"
import { dailyOgTitle } from "@/lib/daily/script"
import { getDailyByDate, getDailyBySlug } from "@/lib/daily/store"
import { appUrl } from "@/lib/x/ack"

export const dynamic = "force-dynamic"

export async function generateMetadata({ params }: { params: Promise<{ date: string }> }): Promise<Metadata> {
  const { date } = await params
  const episode = await loadDaily(date)
  if (!episode || episode.status !== "ready") return { title: "HypeCast Daily" }
  const title = dailyOgTitle(episode.title, episode.date)
  const description = episode.subtitle
  const images = episode.coverUrl ? [new URL(episode.coverUrl, appUrl()).toString()] : undefined
  return { title: episode.title, description, openGraph: { title, description, images }, twitter: { title, description } }
}

export default async function DailyDatePage({ params }: { params: Promise<{ date: string }> }) {
  const { date } = await params
  const episode = await loadDaily(date)
  if (!episode || episode.status !== "ready" || !episode.script) {
    return (
      <main className="mx-auto w-full min-w-0 max-w-3xl px-4 py-12 md:px-6">
        <p className="text-xs tracking-[0.16em] text-host uppercase">HypeCast Daily</p>
        <h1 className="mt-3 font-heading text-4xl">
          {episode && episode.status !== "failed" ? "Being made…" : "No episode for this date."}
        </h1>
      </main>
    )
  }
  const shareUrl = `${appUrl()}/d/${episode.isSample && episode.slug ? episode.slug : episode.date}`
  return (
    <main className="mx-auto w-full min-w-0 max-w-3xl px-4 py-8 md:px-6 md:py-12">
      <p className="text-xs tracking-[0.16em] text-host uppercase">HypeCast Daily</p>
      <h1 className="mt-3 font-heading text-4xl leading-tight md:text-5xl">{episode.title}</h1>
      <p className="mt-3 text-sm text-muted-foreground">{episode.subtitle}</p>
      <p className="mt-2 text-xs font-medium tracking-wide text-muted-foreground uppercase">AI-generated voices</p>
      <DailyPlayer
        title={episode.title}
        subtitle={episode.subtitle}
        date={episode.date}
        audioUrl={episode.audioUrl}
        transcriptOnly={episode.transcriptOnly}
        script={episode.script}
        chapters={episode.chapters}
        shareUrl={shareUrl}
        durationSeconds={episode.durationSeconds ?? 0}
      />
      <section className="mt-10">
        <h2 className="text-sm font-medium">Stories</h2>
        <ul className="mt-3 space-y-3">
          {episode.stories.map((story) => (
            <li key={story.title} className="rounded-xl bg-card px-4 py-3 text-sm ring-1 ring-foreground/10">
              <a className="underline decoration-border underline-offset-4" href={story.urls[0]}>
                {story.title}
              </a>
              {story.whyToday ? <p className="mt-1 text-muted-foreground">{story.whyToday}</p> : null}
            </li>
          ))}
        </ul>
      </section>
    </main>
  )
}

async function loadDaily(key: string) {
  if (/^\d{4}-\d{2}-\d{2}$/.test(key)) return getDailyByDate(key).catch(() => null)
  return getDailyBySlug(key).catch(() => null)
}

"use client"

import { useState } from "react"
import { useRouter } from "next/navigation"
import { useContentLanguage } from "@/components/content-language"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import type { StoryCard, StoryFeed, StorySourceId } from "@/lib/types"

const sourceLabel: Record<StorySourceId, string> = {
  hn: "Hacker News",
  rss: "RSS",
  x: "X",
  sample: "Sample",
}

export function StoriesFeed({ initial }: { initial: StoryFeed }) {
  const router = useRouter()
  const { language } = useContentLanguage()
  const [feed, setFeed] = useState(initial)
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)

  async function refresh() {
    setLoading(true)
    setError(null)
    try {
      const response = await fetch("/api/stories?refresh=1")
      const payload = (await response.json()) as StoryFeed & { error?: string }
      if (!response.ok) throw new Error(payload.error || "The collector did not respond.")
      setFeed(payload)
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "The collector did not respond.")
    } finally {
      setLoading(false)
    }
  }

  return (
    <main className="mx-auto w-full min-w-0 max-w-6xl px-4 py-8 md:px-6 md:py-12">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div className="max-w-2xl">
          <p className="text-xs tracking-[0.18em] text-host uppercase">Today&apos;s desk</p>
          <h1 className="mt-3 font-heading text-4xl leading-tight tracking-tight md:text-5xl">
            Stories worth a four-minute argument.
          </h1>
          <p className="mt-4 text-sm leading-relaxed text-muted-foreground md:text-base">
            Five to eight cards. A short brief, the case for, the case against, and a button that sends the story to the studio.
            Briefs follow the EN / 中文 toggle.
          </p>
        </div>
        <Button type="button" variant="outline" className="h-10" onClick={() => void refresh()} disabled={loading}>
          {loading ? "Collecting" : "Refresh sources"}
        </Button>
      </div>

      {error && (
        <p className="mt-6 rounded-xl border border-destructive/40 bg-destructive/10 px-4 py-3 text-sm text-destructive">
          {error}
        </p>
      )}

      {feed.warnings.length > 0 && (
        <ul className="mt-6 space-y-2">
          {feed.warnings.map((warning) => (
            <li key={warning} className="rounded-xl bg-secondary/70 px-4 py-3 text-sm text-muted-foreground">
              {warning}
            </li>
          ))}
        </ul>
      )}

      {feed.stories.length === 0 ? (
        <div className="mt-10 rounded-2xl border border-dashed border-border px-6 py-16 text-center">
          <h2 className="font-heading text-3xl">The desk is empty.</h2>
          <p className="mx-auto mt-3 max-w-md text-sm text-muted-foreground">
            Hacker News, RSS, and the X import did not return a story. Refresh, or paste one straight into the studio.
          </p>
        </div>
      ) : (
        <div className="mt-8 grid gap-4 md:grid-cols-2">
          {feed.stories.map((story) => (
            <article key={story.id} className="flex min-w-0 flex-col rounded-2xl bg-card p-5 ring-1 ring-foreground/10">
              <div className="flex flex-wrap items-center gap-2">
                <Badge variant="outline">{sourceLabel[story.source]}</Badge>
                {typeof story.points === "number" && <Badge variant="secondary">{story.points} points</Badge>}
                {story.briefSource === "template" && <Badge variant="secondary">Desk draft</Badge>}
              </div>
              <h2 className="mt-4 font-heading text-2xl leading-snug break-words">{story.title}</h2>
              <p className="mt-3 text-sm leading-relaxed break-words text-muted-foreground">{story.brief[language]}</p>
              <div className="mt-4 grid gap-3 sm:grid-cols-2">
                <div className="rounded-xl bg-host/10 p-3">
                  <p className="text-xs font-medium tracking-wide text-host uppercase">For</p>
                  <ul className="mt-2 space-y-2 text-sm leading-relaxed">
                    {story.pros[language].map((item) => (
                      <li key={item}>{item}</li>
                    ))}
                  </ul>
                </div>
                <div className="rounded-xl bg-skeptic/10 p-3">
                  <p className="text-xs font-medium tracking-wide text-skeptic uppercase">Against</p>
                  <ul className="mt-2 space-y-2 text-sm leading-relaxed">
                    {story.cons[language].map((item) => (
                      <li key={item}>{item}</li>
                    ))}
                  </ul>
                </div>
              </div>
              <div className="mt-5 flex flex-wrap items-center gap-2">
                <Button type="button" className="h-9" onClick={() => router.push(studioHref(story, language))}>
                  Make it a podcast
                </Button>
                <a
                  href={story.url}
                  target="_blank"
                  rel="noreferrer"
                  className="rounded-lg px-2.5 py-2 text-sm text-muted-foreground underline decoration-border underline-offset-4 hover:text-foreground"
                >
                  Source
                </a>
                {story.discussionUrl && (
                  <a
                    href={story.discussionUrl}
                    target="_blank"
                    rel="noreferrer"
                    className="rounded-lg px-2.5 py-2 text-sm text-muted-foreground underline decoration-border underline-offset-4 hover:text-foreground"
                  >
                    Discussion
                  </a>
                )}
              </div>
            </article>
          ))}
        </div>
      )}

      {loading && (
        <p className="mt-6 text-sm text-muted-foreground">Asking Hacker News and the RSS feeds for a fresher desk.</p>
      )}
    </main>
  )
}

function studioHref(story: StoryCard, language: "en" | "zh"): string {
  const params = new URLSearchParams({
    title: story.title,
    text: story.text.slice(0, 4000),
    url: story.url,
    lang: language,
    storyId: story.id,
  })
  return `/?${params.toString()}`
}

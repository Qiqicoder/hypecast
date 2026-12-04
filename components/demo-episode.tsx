import React from "react"
import type { PersonalPageData } from "@/lib/x/page-data"

export function DemoEpisode({ handle, data }: { handle: string; data: PersonalPageData | null }) {
  const episode = data?.latest
  return (
    <section className="mx-auto w-full min-w-0 max-w-6xl px-4 pt-8 md:px-6 md:pt-10">
      <div className="rounded-2xl bg-card p-5 ring-1 ring-foreground/10 md:p-6">
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div className="min-w-0">
            <p className="text-xs tracking-[0.16em] text-host uppercase">Daily episode</p>
            <h2 className="mt-2 font-heading text-3xl leading-tight">@{handle}</h2>
          </div>
          <a
            href={`/u/${handle}`}
            className="text-sm text-muted-foreground underline decoration-border underline-offset-4"
          >
            Open their page
          </a>
        </div>
        <p className="mt-3 max-w-2xl text-sm leading-relaxed text-muted-foreground">
          Get a 60-second debate minutes after you reply @HypeCastAI. Sisyphus covers what&apos;s new, Fern tells the story, and every claim links back.
        </p>
        {episode ? (
          <div className="mt-4">
            <div className="flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
              <span className="rounded-full bg-primary px-2.5 py-1 font-medium text-primary-foreground">
                AI-generated voice
              </span>
              <span>{episode.date}</span>
              <span>{episode.transcriptJson.title}</span>
            </div>
            <audio className="hypecast-player mt-3" controls preload="metadata" src={episode.audioUrl} />
          </div>
        ) : (
          <p className="mt-4 text-sm text-muted-foreground">
            {data?.queue.length
              ? `${data.queue.length} thread${data.queue.length === 1 ? "" : "s"} queued for the next build.`
              : "The demo queue is empty until someone mentions @HypeCastAI, or until the daily job runs."}
          </p>
        )}
      </div>
    </section>
  )
}

import React from "react"
import Link from "next/link"
import type { DailyEpisode } from "@/lib/daily/types"

export function DailyHome({ episode }: { episode: DailyEpisode }) {
  return (
    <section className="mx-auto w-full min-w-0 max-w-6xl px-4 pt-8 md:px-6 md:pt-10">
      <div className="rounded-2xl bg-card p-5 ring-1 ring-foreground/10 md:p-6">
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div className="min-w-0">
            <p className="text-xs tracking-[0.16em] text-host uppercase">Today on HypeCast</p>
            <h2 className="mt-2 font-heading text-3xl leading-tight">{episode.title}</h2>
          </div>
          <Link href={`/d/${episode.date}`} className="text-sm text-muted-foreground underline decoration-border underline-offset-4">
            Open the episode
          </Link>
        </div>
        <p className="mt-3 max-w-2xl text-sm leading-relaxed text-muted-foreground">{episode.subtitle}</p>
        {episode.transcriptOnly || !episode.audioUrl ? (
          <p className="mt-4 text-sm text-muted-foreground">Audio isn&apos;t available yet. The transcript is on the episode page.</p>
        ) : (
          <audio className="hypecast-player mt-4" controls preload="none" src={episode.audioUrl} />
        )}
      </div>
    </section>
  )
}

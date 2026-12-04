import React from "react"
import { hostColor, hostName } from "@/components/hosts"
import { LensChip } from "@/components/hc/lens-chip"
import { StackSection } from "@/components/hc/stack-section"
import { flashesPerDay } from "@/lib/flash/limits"
import { takesToday, type PersonalPageData } from "@/lib/x/page-data"
import { postLink } from "@/lib/x/page-data"
import type { PersonalEpisode } from "@/lib/x/types"

export function PersonalPageView({
  handle,
  data,
  focusDate,
}: {
  handle: string
  data: PersonalPageData | null
  focusDate?: string
}) {
  const clean = handle.replace(/^@/, "")
  if (!data) {
    return (
      <main className="mx-auto w-full min-w-0 max-w-3xl px-4 py-10 md:px-6">
        <p className="text-xs tracking-[0.16em] text-host uppercase">Personal episode</p>
        <h1 className="mt-3 font-heading text-4xl">@{clean}</h1>
        <p className="mt-4 text-sm leading-relaxed text-muted-foreground">
          No queue yet. Reply or quote-post @HypeCastAI under a thread and tomorrow&apos;s episode will land here.
        </p>
      </main>
    )
  }

  const episode = focusDate ? data.episodes.find((item) => item.date === focusDate) ?? null : data.latest

  return (
    <main className="mx-auto w-full min-w-0 max-w-3xl px-4 py-8 md:px-6 md:py-12">
      <p className="text-xs tracking-[0.16em] text-host uppercase">Personal episode</p>
      <h1 className="mt-3 font-heading text-4xl leading-tight md:text-5xl">@{data.user.handle}</h1>
      <p className="mt-3 text-sm leading-relaxed text-muted-foreground">
        {data.user.unsubscribedAt
          ? "Replies are stopped. This page stays up."
          : "Sisyphus and Fern turn yesterday's threads into one episode. No signup. Voices and scripts are AI-generated."}
      </p>

      {episode ? (
        <EpisodeBlock episode={episode} handle={data.user.handle} />
      ) : (
        <p className="mt-8 rounded-2xl border border-dashed border-border px-5 py-8 text-sm text-muted-foreground">
          {focusDate ? `No episode on ${focusDate}.` : "The first episode has not been built yet."}
        </p>
      )}

      {!focusDate && (
        <StackSection
          items={data.stack ?? []}
          limitReached={takesToday(data.takes ?? []).length >= flashesPerDay()}
        />
      )}

      {!focusDate && <Takes data={data} />}

      {!focusDate && (
        <section className="mt-8">
          <h2 className="text-sm font-medium">Queue for tomorrow</h2>
          {data.queue.length === 0 ? (
            <p className="mt-2 text-sm text-muted-foreground">Nothing waiting. Reply under a thread to add one.</p>
          ) : (
            <ul className="mt-3 space-y-2">
              {data.queue.map((mention) => (
                <li key={mention.postId} className="rounded-xl bg-card px-4 py-3 text-sm ring-1 ring-foreground/10">
                  <a className="underline decoration-border underline-offset-4" href={postLink(mention.conversationId)}>
                    Thread {mention.conversationId}
                  </a>
                  <span className="mt-1 block text-xs text-muted-foreground">Queued {mention.createdAt.slice(0, 10)}</span>
                </li>
              ))}
            </ul>
          )}
        </section>
      )}

      {data.episodes.length > 0 && (
        <section className="mt-8">
          <h2 className="text-sm font-medium">Episodes</h2>
          <ul className="mt-3 flex flex-wrap gap-2">
            {data.episodes.map((item) => (
              <li key={item.id}>
                <a
                  href={`/u/${data.user.handle}/${item.date}`}
                  className="inline-flex rounded-full border border-border px-3 py-1 text-sm text-muted-foreground hover:text-foreground"
                >
                  {item.date}
                </a>
              </li>
            ))}
          </ul>
        </section>
      )}
    </main>
  )
}

function Takes({ data }: { data: PersonalPageData }) {
  const today = takesToday(data.takes ?? [])
  const earlier = (data.takes ?? []).filter((job) => !today.some((item) => item.id === job.id))
  return (
    <>
      <section className="mt-8">
        <h2 className="text-sm font-medium">Today&apos;s takes</h2>
        <p className="mt-1 text-xs text-muted-foreground">{today.length} of {flashesPerDay()}</p>
        {today.length === 0 ? (
          <p className="mt-2 text-sm text-muted-foreground">No take yet today. Reply under a thread with @HypeCastAI.</p>
        ) : (
          <TakeList takes={today} />
        )}
      </section>
      {earlier.length > 0 && (
        <section className="mt-8">
          <h2 className="text-sm font-medium">Earlier</h2>
          <TakeList takes={earlier} />
        </section>
      )}
    </>
  )
}

function TakeList({ takes }: { takes: PersonalPageData["takes"] }) {
  return (
    <ul className="mt-3 space-y-2">
      {takes.map((take) => (
        <li key={take.id} className="rounded-xl bg-card px-4 py-3 text-sm ring-1 ring-foreground/10">
          <span className="flex flex-wrap items-center gap-2">
            <a className="underline decoration-border underline-offset-4" href={`/e/${take.id}`}>
              {take.cachedText.script?.title ?? "Take"}
            </a>
            {take.cachedText.kind === "mix" ? (
              <span className="rounded-full border border-border px-2 py-0.5 text-[11px] uppercase tracking-wide text-muted-foreground">
                Mix
              </span>
            ) : null}
            <LensChip lens={take.cachedText.lens ?? null} />
          </span>
          <span className="mt-1 block text-xs text-muted-foreground">
            {take.cachedText.transcriptOnly ? "Audio unavailable" : take.status === "replied" || take.status === "ready" ? "Ready" : "In progress"}
          </span>
        </li>
      ))}
    </ul>
  )
}

function EpisodeBlock({ episode, handle }: { episode: PersonalEpisode; handle: string }) {
  const script = episode.transcriptJson
  return (
    <section className="mt-8 rounded-2xl bg-card p-5 ring-1 ring-foreground/10">
      <p className="text-xs tracking-[0.16em] text-muted-foreground uppercase">{episode.date}</p>
      <h2 className="mt-2 font-heading text-3xl leading-tight">{script.title}</h2>
      <div className="mt-4 flex flex-wrap items-center gap-2">
        <span className="rounded-full bg-primary px-2.5 py-1 text-xs font-medium text-primary-foreground">
          AI-generated voice
        </span>
        <a className="text-sm text-muted-foreground underline decoration-border underline-offset-4" href={`/u/${handle}`}>
          @{handle}
        </a>
      </div>
      <audio className="hypecast-player mt-4" controls preload="metadata" src={episode.audioUrl} />
      <a
        className="mt-3 inline-flex text-sm text-muted-foreground underline decoration-border underline-offset-4"
        href={`${episode.audioUrl}?download=1`}
      >
        Download MP3
      </a>
      <ol className="mt-6 space-y-4">
        {script.lines.map((line, index) => {
          return (
            <li key={`${line.speaker}-${index}`} className="flex min-w-0 gap-3">
              <span className={`w-16 shrink-0 text-xs font-medium ${hostColor(line.speaker)}`}>{hostName(line.speaker)}</span>
              <div className="min-w-0">
                <p className="text-sm leading-relaxed break-words">{line.text}</p>
                {line.sourceUrl ? (
                  <a
                    href={line.sourceUrl}
                    className="mt-1 inline-block text-xs text-muted-foreground underline decoration-border underline-offset-4 break-all"
                  >
                    Source post
                  </a>
                ) : null}
              </div>
            </li>
          )
        })}
      </ol>
    </section>
  )
}

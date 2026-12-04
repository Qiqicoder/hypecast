import React from "react"
import Link from "next/link"
import { CopyLink } from "@/components/copy-link"
import { hostColor, hostName } from "@/components/hosts"
import { reasonText, type FailReason } from "@/lib/flash/templates"
import type { PublicTake } from "@/lib/flash/public-take"

const STEPS = ["Queued", "Reading thread", "Writing debate", "Voicing", "Almost ready"]
const BAR = [15, 35, 55, 80, 95]

export function TakeScreen({ data, waitedMs = 0 }: { data: PublicTake; waitedMs?: number }) {
  if (!data.found) {
    return (
      <main className="mx-auto w-full min-w-0 max-w-3xl px-4 py-10 md:px-6">
        <p className="text-xs tracking-[0.16em] text-host uppercase">Take</p>
        {waitedMs < 15_000 ? (
          <h1 className="mt-3 font-heading text-4xl">Looking up this take…</h1>
        ) : (
          <>
            <h1 className="mt-3 font-heading text-4xl">We can&apos;t find that take.</h1>
            <p className="mt-3 text-sm leading-relaxed text-muted-foreground">
              Reply @HypeCastAI under any thread to start one.
            </p>
            <Link className="mt-4 inline-flex text-sm underline decoration-border underline-offset-4" href="/">
              Go to HypeCast
            </Link>
          </>
        )}
      </main>
    )
  }

  const failed = data.status === "failed" || data.status === "skipped"
  const ready = !failed && (data.status === "ready" || data.status === "replied")
  const heading = data.title || `@${data.handle}'s take`

  return (
    <main className="mx-auto w-full min-w-0 max-w-3xl px-4 py-8 md:px-6 md:py-12">
      <p className="text-xs tracking-[0.16em] text-host uppercase">Take</p>
      <h1 className="mt-3 font-heading text-4xl leading-tight md:text-5xl">{heading}</h1>
      <p className="mt-3 text-sm text-muted-foreground">@{data.handle}</p>

      {!ready && !failed && <Progress data={data} />}

      {failed ? <Failed data={data} /> : null}
      {ready ? <Player data={data} /> : null}
      {!ready && !failed ? <Waiting data={data} /> : null}

      {data.thread ? <Thread thread={data.thread} /> : null}

      {(ready || failed) && data.share_url ? (
        <div className="mt-6 flex flex-wrap gap-2">
          <a
            className="rounded-full bg-primary px-3 py-1.5 text-sm font-medium text-primary-foreground"
            href={`https://x.com/intent/post?text=${encodeURIComponent(shareText(data))}`}
          >
            Share
          </a>
          <CopyLink url={data.share_url} />
        </div>
      ) : null}

      <footer className="mt-10 space-y-1 text-sm text-muted-foreground">
        <p>Voices are AI-generated.</p>
        <p>Make your own: reply @HypeCastAI under any thread.</p>
        <p>
          Built by{" "}
          <a className="underline decoration-border underline-offset-4" href="https://ziyingqi.framer.website/">
            Ziying
          </a>
        </p>
      </footer>
    </main>
  )
}

function Progress({ data }: { data: PublicTake }) {
  const step = data.step ?? 1
  const width = BAR[step - 1] ?? 15
  return (
    <div className="mt-8">
      <div className="h-1 overflow-hidden rounded-full bg-border">
        <div className="h-full rounded-full bg-host" style={{ width: `${width}%` }} />
      </div>
      <ol className="mt-3 flex flex-wrap gap-2">
        {STEPS.map((label, index) => {
          const n = index + 1
          const done = n < step
          const current = n === step
          return (
            <li
              key={label}
              className={`rounded-full px-2.5 py-1 text-xs ${
                current ? "bg-primary text-primary-foreground" : done ? "text-foreground" : "text-muted-foreground"
              }`}
            >
              {done ? "Done · " : ""}
              {label}
            </li>
          )
        })}
      </ol>
      {data.eta_label ? <p className="mt-3 text-sm text-muted-foreground">{data.eta_label}</p> : null}
    </div>
  )
}

function Waiting({ data }: { data: PublicTake }) {
  const copy: Record<string, [string, string]> = {
    queued: ["In the queue.", "Sisyphus and Fern will start on this thread in a moment."],
    reading: ["Reading the thread.", "Pulling the original post and the top replies."],
    writing: ["Writing the debate.", "Sisyphus is unpacking what's new. Fern is shaping the story."],
    voicing: ["Recording the voices.", "Two cats, two microphones."],
    almost_ready: ["Almost ready.", "Putting your take together."],
  }
  const [title, body] = copy[data.status ?? "queued"] ?? copy.queued!
  return (
    <section className="mt-8 rounded-2xl bg-card px-5 py-6 ring-1 ring-foreground/10">
      <h2 className="font-heading text-2xl">{title}</h2>
      <p className="mt-2 text-sm leading-relaxed text-muted-foreground">{body}</p>
    </section>
  )
}

function Failed({ data }: { data: PublicTake }) {
  const reason = data.reason as FailReason | undefined
  const title =
    reason === "timeout"
      ? "This one took too long, so we stopped."
      : reason && reason !== "failed"
        ? reasonText(reason)
        : "We couldn't make this take."
  return (
    <section className="mt-8 rounded-2xl border border-dashed border-border px-5 py-6">
      <h2 className="font-heading text-2xl">{title}</h2>
      <p className="mt-2 text-sm text-muted-foreground">It doesn&apos;t count toward your 3 today.</p>
    </section>
  )
}

function Player({ data }: { data: PublicTake }) {
  return (
    <section className="mt-8">
      <p className="text-xs font-medium tracking-wide text-muted-foreground uppercase">AI-generated voices</p>
      {data.transcript_only || !data.audio_url ? (
        <p className="mt-4 rounded-2xl border border-dashed border-border px-5 py-6 text-sm text-muted-foreground">
          Audio isn&apos;t available for this take. You can read the debate below.
        </p>
      ) : (
        <>
          <p className="mt-4 text-sm font-medium">Play</p>
          <audio className="hypecast-player mt-2" controls preload="none" src={data.audio_url} />
        </>
      )}
      {data.script ? (
        <ol className="mt-6 space-y-4">
          {data.script.lines.map((line, index) => (
            <li key={`${line.speaker}-${index}`} className="flex min-w-0 gap-3">
              <span className={`w-20 shrink-0 text-xs font-medium ${hostColor(line.speaker)}`}>
                {hostName(line.speaker)}
              </span>
              <div className="min-w-0">
                <p className="text-sm leading-relaxed break-words">{line.text}</p>
                {line.source_url ? (
                  <a
                    className="mt-1 inline-flex rounded-full border border-border px-2 py-0.5 text-xs text-muted-foreground"
                    href={line.source_url}
                  >
                    {line.source_post_id ?? "Source"}
                  </a>
                ) : null}
              </div>
            </li>
          ))}
        </ol>
      ) : null}
    </section>
  )
}

function Thread({ thread }: { thread: NonNullable<PublicTake["thread"]> }) {
  const snippet = thread.text.length > 120 ? `${thread.text.slice(0, 120)}…` : thread.text
  return (
    <a className="mt-8 block rounded-2xl bg-card px-5 py-4 text-sm ring-1 ring-foreground/10" href={thread.url}>
      <span className="block text-xs tracking-wide text-muted-foreground uppercase">{thread.author}</span>
      <span className="mt-2 block leading-relaxed">{snippet}</span>
      <span className="mt-2 block text-xs underline decoration-border underline-offset-4">Open on X</span>
    </a>
  )
}

/** Share copy from spec 07 (share.text.take). */
function shareText(data: PublicTake): string {
  return data.title ? `Sisyphus vs Fern on "${data.title}" ${data.share_url}` : `Sisyphus vs Fern. ${data.share_url}`
}

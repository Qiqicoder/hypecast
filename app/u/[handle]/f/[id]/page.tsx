import type { Metadata } from "next"
import { CopyLink } from "@/components/copy-link"
import { getFlash } from "@/lib/flash/store"
import { reasonText } from "@/lib/flash/templates"
import { appUrl } from "@/lib/x/ack"

export const dynamic = "force-dynamic"

export async function generateMetadata({
  params,
}: {
  params: Promise<{ handle: string; id: string }>
}): Promise<Metadata> {
  const { handle } = await params
  return { title: `@${handle} take` }
}

export default async function TakePage({ params }: { params: Promise<{ handle: string; id: string }> }) {
  const { handle, id } = await params
  const clean = handle.replace(/^@/, "")
  const job = await getFlash(id)
  if (!job || job.handle.toLowerCase() !== clean.toLowerCase()) {
    return (
      <main className="mx-auto w-full min-w-0 max-w-3xl px-4 py-12 md:px-6">
        <h1 className="font-heading text-4xl">Take not found</h1>
        <p className="mt-3 text-sm text-muted-foreground">That link does not match a take on this page.</p>
      </main>
    )
  }

  const pageUrl = `${appUrl()}/u/${job.handle}/f/${job.id}`
  const share = `https://x.com/intent/post?text=${encodeURIComponent(`Hype vs Hold on. ${pageUrl}`)}`
  const reason = job.cachedText.reason
  const failed = job.status === "failed" || reason === "deleted" || reason === "protected" || reason === "non_english"
  const script = job.cachedText.script

  return (
    <main className="mx-auto w-full min-w-0 max-w-3xl px-4 py-8 md:px-6 md:py-12">
      <p className="text-xs tracking-[0.16em] text-host uppercase">Take</p>
      <h1 className="mt-3 font-heading text-4xl leading-tight md:text-5xl">{script?.title ?? "Hype vs Hold on"}</h1>
      <p className="mt-3 text-sm text-muted-foreground">@{job.handle}</p>

      {failed ? (
        <p className="mt-8 rounded-2xl border border-dashed border-border px-5 py-8 text-sm text-muted-foreground">
          {reason ? reasonText(reason) : "This take did not finish."}
        </p>
      ) : (
        <>
          {job.cachedText.transcriptOnly || !job.cachedText.audioUrl ? (
            <p className="mt-8 rounded-2xl border border-dashed border-border px-5 py-8 text-sm text-muted-foreground">
              Audio is unavailable for this take. The transcript is below.
            </p>
          ) : (
            <audio className="hypecast-player mt-6" controls preload="metadata" src={job.cachedText.audioUrl} />
          )}
          {script && (
            <ol className="mt-6 space-y-4">
              {script.lines.map((line, index) => {
                const hype = line.speaker === "mira"
                return (
                  <li key={`${line.speaker}-${index}`} className="flex min-w-0 gap-3">
                    <span className={`w-20 shrink-0 text-xs font-medium ${hype ? "text-host" : "text-skeptic"}`}>
                      {hype ? "Hype" : "Hold on"}
                    </span>
                    <div className="min-w-0">
                      <p className="text-sm leading-relaxed break-words">{line.text}</p>
                      {line.sourceUrl && (
                        <a
                          className="mt-1 inline-flex rounded-full border border-border px-2 py-0.5 text-xs text-muted-foreground"
                          href={line.sourceUrl}
                        >
                          {line.sourcePostId ?? "Source"}
                        </a>
                      )}
                    </div>
                  </li>
                )
              })}
            </ol>
          )}
        </>
      )}

      {job.cachedText.root && (
        <a
          className="mt-8 block rounded-2xl bg-card px-5 py-4 text-sm ring-1 ring-foreground/10"
          href={job.cachedText.root.url}
        >
          <span className="block text-xs tracking-wide text-muted-foreground uppercase">Thread</span>
          <span className="mt-2 block leading-relaxed">{job.cachedText.root.text}</span>
        </a>
      )}

      <div className="mt-6 flex flex-wrap gap-2">
        <a
          className="rounded-full bg-primary px-3 py-1.5 text-sm font-medium text-primary-foreground"
          href={share}
        >
          Share
        </a>
        <CopyLink url={pageUrl} />
      </div>

      <p className="mt-10 text-sm text-muted-foreground">
        Make your own: reply @HypeCastAI under a thread. Hype and Hold on will argue both sides.
      </p>
    </main>
  )
}

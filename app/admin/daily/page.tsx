import Link from "next/link"
import { listDailyEpisodes } from "@/lib/daily/store"
import { cronAuthorized } from "@/lib/x/cron"
import { cookies } from "next/headers"

export const dynamic = "force-dynamic"

export default async function AdminDailyPage() {
  const jar = await cookies()
  const cookie = jar.get("hypecast_admin")?.value ?? ""
  const headerOk = cronAuthorized(new Request("http://localhost/admin", { headers: { "x-cron-secret": cookie } }))
  if (!headerOk) {
    return (
      <main className="mx-auto max-w-md px-4 py-16">
        <h1 className="font-heading text-3xl">Daily shortlist</h1>
        <p className="mt-3 text-sm text-muted-foreground">
          Sign in on the admin page first. This listing is read-only.
        </p>
        <Link className="mt-4 inline-flex text-sm underline decoration-border underline-offset-4" href="/admin">
          Open admin
        </Link>
      </main>
    )
  }
  const episodes = (await listDailyEpisodes().catch(() => [])).sort((a, b) => (a.date < b.date ? 1 : -1))
  return (
    <main className="mx-auto max-w-3xl px-4 py-10 md:px-6">
      <h1 className="font-heading text-4xl">Daily shortlist</h1>
      <p className="mt-2 text-sm text-muted-foreground">The stories last submitted for each date. Nothing here posts to X.</p>
      {episodes.length === 0 ? (
        <p className="mt-8 text-sm text-muted-foreground">No daily episode has been submitted.</p>
      ) : (
        <ul className="mt-8 space-y-6">
          {episodes.map((episode) => (
            <li key={episode.id} className="rounded-2xl bg-card p-4 ring-1 ring-foreground/10">
              <div className="flex flex-wrap items-baseline justify-between gap-2">
                <h2 className="font-heading text-2xl">{episode.date}</h2>
                <span className="text-xs text-muted-foreground">{episode.status}</span>
              </div>
              {episode.status === "ready" ? (
                <Link className="mt-2 inline-flex text-sm underline decoration-border underline-offset-4" href={`/d/${episode.date}`}>
                  {episode.title || "Open episode"}
                </Link>
              ) : null}
              <pre className="mt-4 overflow-x-auto text-xs leading-relaxed text-muted-foreground">
                {JSON.stringify(episode.stories, null, 2)}
              </pre>
            </li>
          ))}
        </ul>
      )}
    </main>
  )
}

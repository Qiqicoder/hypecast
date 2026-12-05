import { Home } from "@/components/hc/home"
import { toHome } from "@/components/hc/home-data"
import { storedCoverIds } from "@/lib/cover/stored-covers"
import { listDailyEpisodes } from "@/lib/daily/store"
import type { DailyEpisode } from "@/lib/daily/types"
import { loadExampleTakes } from "@/lib/examples"

export const dynamic = "force-dynamic"

export default async function HomePage() {
  const all = await listDailyEpisodes().catch(() => [] as DailyEpisode[])
  const ready = all
    .filter((episode) => episode.status === "ready" && !episode.isSample && episode.script)
    .sort((a, b) => b.date.localeCompare(a.date))
  const covers = await storedCoverIds()
  const examples = await loadExampleTakes(covers).catch(() => [])
  const [latest, ...rest] = ready.map((episode) => toHome(episode, covers.has(episode.id) ? episode.id : null))
  const today = new Intl.DateTimeFormat("en-CA", { timeZone: "America/Los_Angeles" }).format(new Date())
  const notice = latest && latest.date < today ? "Yesterday's episode · Today's lands at 9 AM PT" : null
  return <Home latest={latest ?? null} archive={rest} notice={notice} examples={examples} />
}

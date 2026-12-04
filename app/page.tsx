import { Home } from "@/components/hc/home"
import { toHome } from "@/components/hc/home-data"
import { listDailyEpisodes } from "@/lib/daily/store"
import type { DailyEpisode } from "@/lib/daily/types"

export const dynamic = "force-dynamic"

export default async function HomePage() {
  const all = await listDailyEpisodes().catch(() => [] as DailyEpisode[])
  const ready = all
    .filter((episode) => episode.status === "ready" && !episode.isSample && episode.script)
    .sort((a, b) => b.date.localeCompare(a.date))
  const [latest, ...rest] = ready.map(toHome)
  const today = new Intl.DateTimeFormat("en-CA", { timeZone: "America/Los_Angeles" }).format(new Date())
  const notice = latest && latest.date < today ? "Yesterday's episode · Today's lands at 9 AM PT" : null
  return <Home latest={latest ?? null} archive={rest} notice={notice} />
}

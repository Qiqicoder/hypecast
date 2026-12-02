import { Suspense } from "react"
import { DailyHome } from "@/components/daily-home"
import { DemoEpisode } from "@/components/demo-episode"
import { Studio } from "@/components/studio"
import { getLatestReadyDaily } from "@/lib/daily/store"
import { demoHandle, getPersonalPage } from "@/lib/x/page-data"

export const dynamic = "force-dynamic"

export default async function HomePage() {
  const handle = demoHandle()
  const [daily, data] = await Promise.all([getLatestReadyDaily().catch(() => null), getPersonalPage(handle)])
  return (
    <>
      {daily ? <DailyHome episode={daily} /> : <DemoEpisode handle={handle} data={data} />}
      <Suspense fallback={<StudioFallback />}>
        <Studio />
      </Suspense>
    </>
  )
}

function StudioFallback() {
  return (
    <main className="mx-auto max-w-6xl px-4 py-16 md:px-6">
      <p className="text-sm text-muted-foreground">Opening the studio.</p>
    </main>
  )
}

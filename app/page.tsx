import { Suspense } from "react"
import { DemoEpisode } from "@/components/demo-episode"
import { Studio } from "@/components/studio"
import { demoHandle, getPersonalPage } from "@/lib/x/page-data"

export const dynamic = "force-dynamic"

export default async function HomePage() {
  const handle = demoHandle()
  const data = await getPersonalPage(handle)
  return (
    <>
      <DemoEpisode handle={handle} data={data} />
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

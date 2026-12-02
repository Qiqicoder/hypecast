import { redirect } from "next/navigation"
import { getLatestReadyDaily } from "@/lib/daily/store"

export const dynamic = "force-dynamic"

export default async function LatestDailyPage() {
  const latest = await getLatestReadyDaily().catch(() => null)
  if (latest) redirect(`/d/${latest.date}`)
  return (
    <main className="mx-auto w-full min-w-0 max-w-3xl px-4 py-12 md:px-6">
      <p className="text-xs tracking-[0.16em] text-host uppercase">HypeCast Daily</p>
      <h1 className="mt-3 font-heading text-4xl">No daily episode yet.</h1>
    </main>
  )
}

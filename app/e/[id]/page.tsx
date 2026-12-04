import type { Metadata } from "next"
import { TakeExperience } from "@/components/hc/take-experience"
import { storedCoverIds } from "@/lib/cover/stored-covers"
import { takeOgTitle, toPublicTake } from "@/lib/flash/public-take"
import { appUrl } from "@/lib/x/ack"
import { getFlash } from "@/lib/flash/store"

export const dynamic = "force-dynamic"

export async function generateMetadata({ params }: { params: Promise<{ id: string }> }): Promise<Metadata> {
  const { id } = await params
  const job = await getFlash(id).catch(() => null)
  const title = takeOgTitle(job)
  // Same stored v4 OG path as daily episodes (/api/covers/{id}?format=og) when a PNG was stored (mix).
  const storedOg = job && (await storedCoverIds()).has(job.id) ? `/api/covers/${encodeURIComponent(job.id)}?format=og` : null
  const images = storedOg ? [new URL(storedOg, appUrl()).toString()] : undefined
  return {
    title,
    openGraph: { title, images },
    twitter: { title, images },
  }
}

export default async function TakePage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params
  const job = await getFlash(id).catch(() => null)
  return <TakeExperience id={id} initial={toPublicTake(job)} />
}

import type { Metadata } from "next"
import { TakeExperience } from "@/components/hc/take-experience"
import { storedCoverIds } from "@/lib/cover/stored-covers"
import { takeOgTitle, toPublicTake } from "@/lib/flash/public-take"
import { SITE_DESCRIPTION, SITE_TITLE } from "@/lib/site-copy"
import { appUrl } from "@/lib/x/ack"
import { getFlash } from "@/lib/flash/store"

export const dynamic = "force-dynamic"

export async function generateMetadata({ params }: { params: Promise<{ id: string }> }): Promise<Metadata> {
  const { id } = await params
  const job = await getFlash(id).catch(() => null)
  const rawTitle = takeOgTitle(job)
  const title = rawTitle === "HypeCast" ? SITE_TITLE : rawTitle
  const description = SITE_DESCRIPTION
  // Same stored v4 OG path as daily episodes (/api/covers/{id}?format=og) when a PNG was stored (mix).
  const ogVersion = job?.cachedText.mediaVersion?.replace(/[^a-zA-Z0-9_-]/g, "")
  const storedOg = job && (await storedCoverIds()).has(job.id) ? `/api/covers/${encodeURIComponent(job.id)}?format=og${ogVersion ? `&v=${ogVersion}` : ""}` : null
  // No stored cover (plain takes): fall back to the site card so link previews are never blank.
  const images = [new URL(storedOg ?? "/opengraph-image", appUrl()).toString()]
  return {
    title,
    description,
    openGraph: { title, description, images },
    twitter: { card: "summary_large_image", title, description, images },
  }
}

export default async function TakePage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params
  const job = await getFlash(id).catch(() => null)
  return <TakeExperience id={id} initial={toPublicTake(job)} />
}

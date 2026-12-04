import type { Metadata } from "next"
import { TakeExperience } from "@/components/hc/take-experience"
import { takeOgTitle, toPublicTake } from "@/lib/flash/public-take"
import { getFlash } from "@/lib/flash/store"

export const dynamic = "force-dynamic"

export async function generateMetadata({ params }: { params: Promise<{ id: string }> }): Promise<Metadata> {
  const { id } = await params
  const job = await getFlash(id).catch(() => null)
  const title = takeOgTitle(job)
  return {
    title,
    openGraph: { title },
    twitter: { title },
  }
}

export default async function TakePage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params
  const job = await getFlash(id).catch(() => null)
  return <TakeExperience id={id} initial={toPublicTake(job)} />
}

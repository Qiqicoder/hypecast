import { NextResponse } from "next/server"
import { storedCoverImageUrl } from "@/lib/cover/renderer"
import { toPublicTake } from "@/lib/flash/public-take"
import { getFlash } from "@/lib/flash/store"

export const dynamic = "force-dynamic"

export async function GET(_request: Request, context: { params: Promise<{ id: string }> }) {
  const { id } = await context.params
  const job = await getFlash(id).catch(() => null)
  const take = toPublicTake(job)
  if (job && take.found) {
    const cover = await storedCoverImageUrl(job.id)
    const version = job.cachedText.mediaVersion?.replace(/[^a-zA-Z0-9_-]/g, "")
    take.cover_image_url = cover && version ? `${cover}${cover.includes("?") ? "&" : "?"}v=${version}` : cover
    if (version) take.media_version = version
  }
  return NextResponse.json(take, {
    headers: { "Cache-Control": "no-store" },
  })
}

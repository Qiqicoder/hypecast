import { NextResponse } from "next/server"
import { storedCoverImageUrl } from "@/lib/cover/renderer"
import { toPublicTake } from "@/lib/flash/public-take"
import { getFlash } from "@/lib/flash/store"

export const dynamic = "force-dynamic"

export async function GET(_request: Request, context: { params: Promise<{ id: string }> }) {
  const { id } = await context.params
  const job = await getFlash(id).catch(() => null)
  const take = toPublicTake(job)
  if (job && take.found) take.cover_image_url = await storedCoverImageUrl(job.id)
  return NextResponse.json(take, {
    headers: { "Cache-Control": "no-store" },
  })
}

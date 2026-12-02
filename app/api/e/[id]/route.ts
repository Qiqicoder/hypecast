import { NextResponse } from "next/server"
import { toPublicTake } from "@/lib/flash/public-take"
import { getFlash } from "@/lib/flash/store"

export const dynamic = "force-dynamic"

export async function GET(_request: Request, context: { params: Promise<{ id: string }> }) {
  const { id } = await context.params
  const job = await getFlash(id).catch(() => null)
  return NextResponse.json(toPublicTake(job), {
    headers: { "Cache-Control": "no-store" },
  })
}

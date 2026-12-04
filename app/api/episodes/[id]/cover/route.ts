import { NextResponse } from "next/server"
import { downloadEpisodeCover } from "@/lib/supabase"

export const dynamic = "force-dynamic"

export async function GET(_request: Request, context: { params: Promise<{ id: string }> }) {
  const { id } = await context.params
  const svg = await downloadEpisodeCover(id)
  if (!svg) return NextResponse.json({ error: "Cover is not ready." }, { status: 404 })
  return new NextResponse(svg, {
    headers: {
      "Content-Type": "image/svg+xml; charset=utf-8",
      "Cache-Control": "public, max-age=31536000, immutable",
    },
  })
}

import { NextResponse } from "next/server"
import { downloadEpisodeCoverPng } from "@/lib/supabase"

export const runtime = "nodejs"
export const dynamic = "force-dynamic"

/**
 * Serves the stored PNG cover for a daily episode or flash take.
 * `?format=wide` serves the 1200x600 link-card version; default is the square cover.
 * Returns 404 until a cover renderer is registered and has stored a PNG.
 * Pipeline-owned. Frontend pages can point og:image / twitter:image here.
 */
export async function GET(request: Request, context: { params: Promise<{ id: string }> }) {
  const { id } = await context.params
  const format = new URL(request.url).searchParams.get("format") === "wide" ? "wide" : "square"
  const png = await downloadEpisodeCoverPng(id, format).catch(() => null)
  if (!png) return NextResponse.json({ error: "Cover image is not ready." }, { status: 404 })
  return new NextResponse(new Uint8Array(png), {
    headers: {
      "Content-Type": "image/png",
      "Cache-Control": "public, max-age=300, s-maxage=300",
    },
  })
}

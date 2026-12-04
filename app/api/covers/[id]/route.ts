import { NextResponse } from "next/server"
import { parseCoverFormat } from "@/lib/cover/renderer"
import { downloadEpisodeCoverPng } from "@/lib/supabase"

export const runtime = "nodejs"
export const dynamic = "force-dynamic"

/**
 * Serves the stored PNG cover for a daily episode or flash take.
 * `?format=cover` (default): 1600x1600 cover with title.
 * `?format=thumb`: 400x400 thumbnail without title.
 * `?format=og`: 1200x630 link card (square cover left, episode title + date right).
 * Old values `square` and `wide` map to `cover` and `og`.
 * Returns 404 until the renderer has stored a PNG.
 * Pipeline-owned. Frontend pages can point og:image / twitter:image here.
 */
export async function GET(request: Request, context: { params: Promise<{ id: string }> }) {
  const { id } = await context.params
  const format = parseCoverFormat(new URL(request.url).searchParams.get("format"))
  const png = await downloadEpisodeCoverPng(id, format).catch(() => null)
  if (!png) return NextResponse.json({ error: "Cover image is not ready." }, { status: 404 })
  return new NextResponse(new Uint8Array(png), {
    headers: {
      "Content-Type": "image/png",
      "Cache-Control": "public, max-age=300, s-maxage=300",
    },
  })
}

import { serveEpisodeAudio } from "@/lib/audio/serve"

export const runtime = "nodejs"
export const dynamic = "force-dynamic"

/**
 * Podcast-friendly enclosure URL that ends in .mp3: /api/episodes/<id>/audio/<version>.mp3
 * ("latest.mp3" is the unversioned file). Same bytes and Range support as ../audio?v=<version>.
 */
export async function GET(request: Request, context: { params: Promise<{ id: string; file: string }> }) {
  const { id, file } = await context.params
  const match = /^([A-Za-z0-9_-]+)\.mp3$/.exec(file)
  if (!match) return new Response(JSON.stringify({ error: "Unknown episode." }), { status: 404, headers: { "Content-Type": "application/json" } })
  return serveEpisodeAudio(request, id, match[1] === "latest" ? null : match[1]!)
}

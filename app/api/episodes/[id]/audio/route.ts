import { serveEpisodeAudio } from "@/lib/audio/serve"

export const runtime = "nodejs"
export const dynamic = "force-dynamic"

export async function GET(request: Request, context: { params: Promise<{ id: string }> }) {
  const { id } = await context.params
  return serveEpisodeAudio(request, id, new URL(request.url).searchParams.get("v"))
}

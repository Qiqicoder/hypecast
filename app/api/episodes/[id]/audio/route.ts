import { NextResponse } from "next/server"
import { rangedAudioResponse } from "@/lib/audio/range"
import { audioMeta } from "@/lib/audio/wav"
import { readEpisodeAudio, readVersionedEpisodeAudio } from "@/lib/jobs/store"

export const runtime = "nodejs"
export const dynamic = "force-dynamic"

export async function GET(request: Request, context: { params: Promise<{ id: string }> }) {
  const { id } = await context.params
  const version = new URL(request.url).searchParams.get("v")
  let audio: Buffer | null
  try {
    audio = version ? await readVersionedEpisodeAudio(id, version) : await readEpisodeAudio(id)
  } catch {
    return NextResponse.json({ error: "Unknown episode." }, { status: 404 })
  }
  if (!audio) return NextResponse.json({ error: "Audio is not ready." }, { status: 404 })
  const download = new URL(request.url).searchParams.get("download") === "1"
  const meta = audioMeta(audio)
  const ranged = rangedAudioResponse(audio, request, {
    "Content-Type": meta.contentType,
    "Accept-Ranges": "bytes",
    "Cache-Control": "public, max-age=31536000, immutable",
    "Content-Disposition": `${download ? "attachment" : "inline"}; filename="hypecast-${id}.${meta.extension}"`,
  })
  const body = ranged.body ? new Blob([Buffer.from(ranged.body)]) : null
  return new NextResponse(body, { status: ranged.status, headers: ranged.headers })
}

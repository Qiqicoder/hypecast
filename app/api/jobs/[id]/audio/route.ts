import { NextResponse } from "next/server"
import { audioMeta } from "@/lib/audio/wav"
import { readEpisodeAudio } from "@/lib/jobs/store"

export const runtime = "nodejs"
export const dynamic = "force-dynamic"

export async function GET(request: Request, context: { params: Promise<{ id: string }> }) {
  const { id } = await context.params
  let audio: Buffer | null
  try {
    audio = await readEpisodeAudio(id)
  } catch {
    return NextResponse.json({ error: "Unknown episode." }, { status: 404 })
  }
  if (!audio) return NextResponse.json({ error: "Audio is not ready." }, { status: 404 })

  const download = new URL(request.url).searchParams.get("download") === "1"
  const meta = audioMeta(audio)
  const headers = {
    "Content-Type": meta.contentType,
    "Accept-Ranges": "bytes",
    "Cache-Control": "public, max-age=31536000, immutable",
    "Content-Disposition": `${download ? "attachment" : "inline"}; filename="hypecast-${id}.${meta.extension}"`,
  }
  const range = request.headers.get("range")
  const match = range ? /bytes=(\d+)-(\d*)/.exec(range) : null
  if (match) {
    const start = Number(match[1])
    const end = match[2] ? Number(match[2]) : audio.length - 1
    if (start >= audio.length || end < start) {
      return new NextResponse(null, { status: 416, headers: { "Content-Range": `bytes */${audio.length}` } })
    }
    const slice = audio.subarray(start, end + 1)
    return new NextResponse(new Uint8Array(slice), {
      status: 206,
      headers: {
        ...headers,
        "Content-Range": `bytes ${start}-${end}/${audio.length}`,
        "Content-Length": String(slice.length),
      },
    })
  }
  return new NextResponse(new Uint8Array(audio), {
    headers: { ...headers, "Content-Length": String(audio.length) },
  })
}

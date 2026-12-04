import { NextResponse } from "next/server"
import { advanceDaily } from "@/lib/daily/publish"
import { listDailyEpisodes } from "@/lib/daily/store"
import { cronAuthorized } from "@/lib/x/cron"

export const runtime = "nodejs"
export const dynamic = "force-dynamic"
export const maxDuration = 300

export async function GET(request: Request) {
  return run(request)
}

export async function POST(request: Request) {
  return run(request)
}

async function run(request: Request) {
  if (!cronAuthorized(request)) return NextResponse.json({ error: "Unauthorized" }, { status: 401 })
  const pending = (await listDailyEpisodes())
    .filter((episode) => episode.pendingStage === "script" || episode.pendingStage === "tts" || episode.pendingStage === "upload")
    .sort((a, b) => a.updatedAt.localeCompare(b.updatedAt))[0]
  if (!pending) return NextResponse.json({ episode: null })
  const episode = await advanceDaily(pending.id)
  return NextResponse.json({
    episode: episode
      ? {
          id: episode.id,
          status: episode.status,
          date: episode.date,
          pending_stage: episode.pendingStage,
          duration_seconds: episode.durationSeconds,
          cover_url: episode.coverUrl,
        }
      : null,
  })
}

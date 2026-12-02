import { NextResponse } from "next/server"
import { processDailyEpisode } from "@/lib/daily/publish"
import { listDailyEpisodes } from "@/lib/daily/store"
import { cronAuthorized } from "@/lib/x/cron"

export const runtime = "nodejs"
export const dynamic = "force-dynamic"
export const maxDuration = 60

export async function GET(request: Request) {
  return run(request)
}

export async function POST(request: Request) {
  return run(request)
}

async function run(request: Request) {
  if (!cronAuthorized(request)) return NextResponse.json({ error: "Unauthorized" }, { status: 401 })
  const pending = (await listDailyEpisodes())
    .filter((episode) => episode.status === "queued" || episode.status === "writing" || episode.status === "voicing")
    .sort((a, b) => a.createdAt.localeCompare(b.createdAt))[0]
  if (!pending) return NextResponse.json({ episode: null })
  const episode = await processDailyEpisode(pending.id)
  return NextResponse.json({ episode: episode ? { id: episode.id, status: episode.status, date: episode.date } : null })
}

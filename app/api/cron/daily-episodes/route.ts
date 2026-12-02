import { NextResponse } from "next/server"
import { cronAuthorized } from "@/lib/x/cron"
import { buildDailyEpisodes } from "@/lib/x/daily"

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
  if (!cronAuthorized(request)) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 })
  }
  try {
    const result = await buildDailyEpisodes()
    return NextResponse.json(result)
  } catch (error) {
    const message = error instanceof Error ? error.message : "Daily build failed."
    return NextResponse.json({ error: message }, { status: 500 })
  }
}

import { NextResponse } from "next/server"
import { getStoryFeed } from "@/lib/stories/feed"

export const runtime = "nodejs"
export const dynamic = "force-dynamic"
export const maxDuration = 60

export async function GET(request: Request) {
  const refresh = new URL(request.url).searchParams.get("refresh") === "1"
  try {
    const feed = await getStoryFeed({ refresh })
    return NextResponse.json(feed)
  } catch (error) {
    const message = error instanceof Error ? error.message : "The collector failed."
    return NextResponse.json({ error: message }, { status: 500 })
  }
}

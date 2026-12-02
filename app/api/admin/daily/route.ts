import { after, NextResponse } from "next/server"
import { acceptDaily, dailyPublicUrl, DailyRejected, processDailyEpisode } from "@/lib/daily/publish"
import type { DailyStoryInput } from "@/lib/daily/types"
import { cronAuthorized } from "@/lib/x/cron"

export const runtime = "nodejs"
export const dynamic = "force-dynamic"
export const maxDuration = 60

export async function POST(request: Request) {
  if (!authorized(request)) return NextResponse.json({ error: "Unauthorized" }, { status: 401 })
  let body: {
    date?: string
    stories?: DailyStoryInput[]
    overwrite?: boolean
    dryRun?: boolean
    fallback?: boolean
  }
  try {
    body = (await request.json()) as typeof body
  } catch {
    return NextResponse.json({ error: "Send a JSON body." }, { status: 400 })
  }
  try {
    const result = await acceptDaily({
      date: body.date ?? "",
      stories: body.stories ?? [],
      overwrite: body.overwrite === true,
      dryRun: body.dryRun === true,
      fallback: body.fallback === true,
    })
    if ("dryRun" in result) {
      return NextResponse.json({
        dryRun: true,
        title: result.episode.title,
        subtitle: result.episode.subtitle,
        chapters: result.episode.chapters,
        script: result.episode.script,
      })
    }
    if (result.status === "queued" && process.env.HYPECAST_MOCK !== "1") {
      const id = result.id
      try {
        after(() => {
          void processDailyEpisode(id)
        })
      } catch (error) {
        console.error("daily after() skipped", error)
      }
    }
    return NextResponse.json({
      id: result.id,
      date: result.date,
      status: result.status,
      title: result.title,
      url: dailyPublicUrl(result.date),
    })
  } catch (error) {
    if (error instanceof DailyRejected) return NextResponse.json({ error: error.message }, { status: error.status })
    const message = error instanceof Error ? error.message : "Daily episode failed."
    const status = /Send 2|Fallback needs|Date must/.test(message) ? 400 : 500
    return NextResponse.json({ error: message }, { status })
  }
}

function authorized(request: Request): boolean {
  if (cronAuthorized(request)) return true
  const cookie = request.headers.get("cookie") ?? ""
  const match = /(?:^|;\s*)hypecast_admin=([^;]+)/.exec(cookie)
  if (!match?.[1]) return false
  return cronAuthorized(new Request(request.url, { headers: { "x-cron-secret": decodeURIComponent(match[1]) } }))
}

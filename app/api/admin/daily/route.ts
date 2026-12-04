import { NextResponse } from "next/server"
import { acceptDaily, dailyPublicUrl, DailyRejected } from "@/lib/daily/publish"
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
    script?: { title?: string; language?: "en"; lines?: import("@/lib/types").ScriptLine[] }
    chapters?: import("@/lib/daily/types").DailyChapter[]
    subtitle?: string
    lang?: "en" | "zh"
    sample?: boolean
    slug?: string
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
      script: body.script?.lines
        ? { title: body.script.title ?? "", language: body.lang === "zh" ? "zh" : "en", lines: body.script.lines }
        : undefined,
      chapters: body.chapters,
      subtitle: body.subtitle,
      lang: body.lang,
      sample: body.sample === true,
      slug: body.slug,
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
    return NextResponse.json({
      id: result.id,
      date: result.date,
      status: result.status,
      title: result.title,
      url: dailyPublicUrl(result),
      pendingStage: result.pendingStage,
      lang: result.lang,
      slug: result.slug,
      sample: result.isSample,
      duration_seconds: result.durationSeconds,
      cover_url: result.coverUrl,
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

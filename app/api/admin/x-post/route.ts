import { NextResponse } from "next/server"
import { postUserTweet } from "@/lib/x/oauth"
import { isDuplicatePost, recordPostedText } from "@/lib/x/recent-posts"
import { cronAuthorized } from "@/lib/x/cron"
import { tweetTextIssue, weightedTweetLength } from "@/lib/x/tweet-text"

export const runtime = "nodejs"
export const dynamic = "force-dynamic"
export const maxDuration = 60

const HANDLE = "HypeCastAI"

export async function POST(request: Request) {
  if (!authorized(request)) return NextResponse.json({ error: "Unauthorized" }, { status: 401 })
  let body: { text?: unknown; dryRun?: unknown }
  try {
    body = (await request.json()) as typeof body
  } catch {
    return NextResponse.json({ error: "Send a JSON body." }, { status: 400 })
  }
  if (typeof body.text !== "string") {
    return NextResponse.json({ error: "Text is required." }, { status: 400 })
  }
  const text = body.text.trim()
  const issue = tweetTextIssue(text)
  if (issue) return NextResponse.json({ error: issue }, { status: 400 })
  if (await isDuplicatePost(text)) {
    return NextResponse.json(
      { error: "This exact text was already posted in the last 24 hours." },
      { status: 409 },
    )
  }
  if (body.dryRun === true) {
    return NextResponse.json({ dryRun: true, length: weightedTweetLength(text) })
  }
  try {
    const posted = await postUserTweet(text)
    await recordPostedText(text)
    return NextResponse.json({
      id: posted.id,
      url: `https://x.com/${HANDLE}/status/${posted.id}`,
    })
  } catch (error) {
    const message = error instanceof Error ? error.message : "X post failed."
    return NextResponse.json({ error: message }, { status: 500 })
  }
}

function authorized(request: Request): boolean {
  if (cronAuthorized(request)) return true
  const cookie = request.headers.get("cookie") ?? ""
  const match = /(?:^|;\s*)hypecast_admin=([^;]+)/.exec(cookie)
  if (!match?.[1]) return false
  return cronAuthorized(new Request(request.url, { headers: { "x-cron-secret": decodeURIComponent(match[1]) } }))
}

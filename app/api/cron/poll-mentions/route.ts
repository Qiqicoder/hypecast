import { after, NextResponse } from "next/server"
import { pollMentions } from "@/lib/x/poll"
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
  if (!cronAuthorized(request)) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 })
  }
  kicked = false
  try {
    const result = await pollMentions()
    if (result.queued > 0) kickWorker(new URL(request.url).origin)
    return NextResponse.json({ passes: 1, last: result })
  } catch (error) {
    const message = error instanceof Error ? error.message : "Poll failed."
    return NextResponse.json({ error: message }, { status: 500 })
  }
}

/**
 * Latency budget (mention → ready < 10 min, target < 5): start the worker as soon as a poll pass
 * queues a job instead of waiting for the next worker cron tick. Registered with after() so the
 * kick survives the poll response. The worker route accepts the request and keeps running until
 * maxDuration even if this caller stops waiting.
 */
function kickWorker(origin: string) {
  const secret = process.env.CRON_SECRET?.trim()
  if (!secret) return
  if (kicked) return
  kicked = true
  after(async () => {
    try {
      await fetch(`${origin}/api/cron/flash-worker`, {
        method: "POST",
        headers: { Authorization: `Bearer ${secret}` },
      })
    } catch {
      console.error("flash-worker kick failed")
    }
  })
}
let kicked = false

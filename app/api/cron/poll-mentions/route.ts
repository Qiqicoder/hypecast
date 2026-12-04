import { after, NextResponse } from "next/server"
import { pollMentions } from "@/lib/x/poll"
import { cronAuthorized } from "@/lib/x/cron"

export const runtime = "nodejs"
export const dynamic = "force-dynamic"
export const maxDuration = 60

const TICK_MS = 15_000
const DWELL_MS = 45_000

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
  const started = Date.now()
  kicked = false
  const passes = []
  try {
    while (true) {
      const result = await pollMentions()
      passes.push(result)
      if (result.queued > 0) kickWorker(new URL(request.url).origin)
      if (Date.now() - started + TICK_MS > DWELL_MS) break
      await new Promise((resolve) => setTimeout(resolve, TICK_MS))
    }
    return NextResponse.json({ passes: passes.length, last: passes[passes.length - 1] ?? null })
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

import { after, NextResponse } from "next/server"
import { checkSpend } from "@/lib/flash/spend"
import { runFlashWorker } from "@/lib/flash/worker"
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
  if (!cronAuthorized(request)) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 })
  }
  // Latency budget: answer the caller (Supabase pg_cron via pg_net, or the poll route's kick)
  // right away, then run the job in this invocation via after() until maxDuration. pg_net's 60 s
  // timeout therefore never cuts the connection to a multi-minute job. Read → research → script →
  // voice → music → ready are chained inside runFlashWorker.
  const startedAt = Date.now()
  after(async () => {
    try {
      await checkSpend()
      let processed = 0
      // Keep going while there is time for another job (a job takes up to ~4 min).
      while (Date.now() - startedAt < 60_000 && processed < 3) {
        const job = await runFlashWorker()
        if (!job) break
        processed += 1
        console.log(`[flash-worker] processed ${job.id} status=${job.status} in ${((Date.now() - startedAt) / 1000).toFixed(1)}s`)
      }
    } catch (error) {
      console.error("Flash worker failed", error instanceof Error ? error.message : error)
    }
  })
  return NextResponse.json({ accepted: true })
}

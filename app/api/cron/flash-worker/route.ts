import { NextResponse } from "next/server"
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
  try {
    const job = await runFlashWorker()
    return NextResponse.json({ job: job ? { id: job.id, status: job.status, template: job.template } : null })
  } catch (error) {
    const message = error instanceof Error ? error.message : "Flash worker failed."
    return NextResponse.json({ error: message }, { status: 500 })
  }
}

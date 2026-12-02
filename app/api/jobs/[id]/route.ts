import { NextResponse } from "next/server"
import { advanceJob } from "@/lib/jobs/process"

export const runtime = "nodejs"
export const dynamic = "force-dynamic"
export const maxDuration = 60

export async function GET(_request: Request, context: { params: Promise<{ id: string }> }) {
  const { id } = await context.params
  try {
    const job = await advanceJob(id, { budgetMs: 20_000 })
    return NextResponse.json(job)
  } catch (error) {
    const message = error instanceof Error ? error.message : "Unknown episode."
    const status = message === "Unknown episode." ? 404 : 500
    return NextResponse.json({ error: message }, { status })
  }
}

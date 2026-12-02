import { after, NextResponse } from "next/server"
import { z } from "zod"
import { advanceJob, createJob } from "@/lib/jobs/process"

export const runtime = "nodejs"
export const dynamic = "force-dynamic"
export const maxDuration = 60

const bodySchema = z.object({
  title: z.string().max(200).optional(),
  text: z.string().max(20_000).optional(),
  url: z.string().max(2_000).optional(),
  language: z.enum(["en", "zh"]),
  storyId: z.string().max(120).optional(),
})

export async function POST(request: Request) {
  let json: unknown
  try {
    json = await request.json()
  } catch {
    return NextResponse.json({ error: "Send a JSON body." }, { status: 400 })
  }
  const parsed = bodySchema.safeParse(json)
  if (!parsed.success) {
    return NextResponse.json({ error: "Check the title, text, link, and language." }, { status: 400 })
  }
  try {
    const job = await createJob({
      title: parsed.data.title?.trim(),
      text: parsed.data.text?.trim(),
      url: parsed.data.url?.trim(),
      language: parsed.data.language,
      storyId: parsed.data.storyId?.trim(),
    })
    after(() => {
      void advanceJob(job.id).catch((error: unknown) => {
        console.error("advanceJob failed", error)
      })
    })
    return NextResponse.json(job)
  } catch (error) {
    const message = error instanceof Error ? error.message : "Could not start the episode."
    return NextResponse.json({ error: message }, { status: 400 })
  }
}

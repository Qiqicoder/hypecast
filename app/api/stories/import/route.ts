import { NextResponse } from "next/server"
import { z } from "zod"
import { ingestXStories, type XImportStory } from "@/lib/collectors/x"

export const runtime = "nodejs"
export const dynamic = "force-dynamic"

const bodySchema = z.object({
  source: z.literal("x").optional(),
  stories: z
    .array(
      z.object({
        id: z.string().max(80).optional(),
        title: z.string().min(1).max(240),
        text: z.string().max(8_000).optional(),
        url: z.string().max(2_000).optional(),
        author: z.string().max(80).optional(),
      }),
    )
    .min(1)
    .max(40),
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
    return NextResponse.json(
      { error: "Import needs a stories array with a title on each item." },
      { status: 400 },
    )
  }
  try {
    const stories = await ingestXStories(parsed.data.stories as XImportStory[])
    return NextResponse.json({ imported: stories.length, stories })
  } catch (error) {
    const message = error instanceof Error ? error.message : "Import failed."
    return NextResponse.json({ error: message }, { status: 400 })
  }
}

import { Suspense } from "react"
import { Studio } from "@/components/studio"

export const dynamic = "force-dynamic"
export const metadata = { title: "Studio" }

/** Internal tool: paste a story and generate an episode. Not in the public navigation. */
export default function StudioPage() {
  return (
    <Suspense fallback={<main className="mx-auto max-w-6xl px-4 py-16 text-sm text-muted-foreground">Opening the studio.</main>}>
      <Studio />
    </Suspense>
  )
}

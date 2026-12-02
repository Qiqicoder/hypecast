import { Suspense } from "react"
import { Studio } from "@/components/studio"

export default function HomePage() {
  return (
    <Suspense fallback={<StudioFallback />}>
      <Studio />
    </Suspense>
  )
}

function StudioFallback() {
  return (
    <main className="mx-auto max-w-6xl px-4 py-16 md:px-6">
      <p className="text-sm text-muted-foreground">Opening the studio.</p>
    </main>
  )
}

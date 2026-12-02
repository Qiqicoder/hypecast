"use client"

import { Button } from "@/components/ui/button"

export default function GlobalError({ error, reset }: { error: Error; reset: () => void }) {
  return (
    <main className="mx-auto max-w-lg px-4 py-20">
      <p className="text-xs tracking-[0.16em] text-muted-foreground uppercase">Error</p>
      <h1 className="mt-3 font-heading text-4xl">The studio hit a snag.</h1>
      <p className="mt-3 text-sm leading-relaxed text-muted-foreground">{error.message}</p>
      <Button type="button" className="mt-6 h-10" onClick={reset}>
        Try again
      </Button>
    </main>
  )
}

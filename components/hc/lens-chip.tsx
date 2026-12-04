import React from "react"
import messages from "@/messages/en.json"
import type { Lens } from "@/lib/flash/angle"

const LABELS: Record<Lens, string> = {
  designers: messages["ep.lens.designers"],
  founders: messages["ep.lens.founders"],
  engineers: messages["ep.lens.engineers"],
  markets: messages["ep.lens.markets"],
  students: messages["ep.lens.students"],
  custom: messages["ep.lens.custom"],
}

/** Lens label chip (specs/04 §2). Shows the label only, never the user's wording. */
export function LensChip({ lens, className = "" }: { lens?: Lens | null; className?: string }) {
  if (!lens) return null
  return (
    <span
      className={`inline-flex items-center gap-2 rounded-full border border-line bg-card px-2.5 py-1 text-[12px] font-medium text-ink/80 ${className}`}
      data-lens={lens}
    >
      {LABELS[lens]}
      {lens === "markets" ? <span className="font-normal text-muted-foreground">· {messages["ep.lens.nfa"]}</span> : null}
    </span>
  )
}

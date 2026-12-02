"use client"

import type { Language } from "@/lib/types"
import { cn } from "cn"

const options: Array<{ id: Language; label: string }> = [
  { id: "en", label: "EN" },
  { id: "zh", label: "中文" },
]

export function LanguageToggle({
  value,
  onChange,
  label = "Generated content language",
}: {
  value: Language
  onChange: (language: Language) => void
  label?: string
}) {
  return (
    <div
      role="radiogroup"
      aria-label={label}
      className="inline-flex rounded-full border border-border bg-background/70 p-0.5"
    >
      {options.map((option) => {
        const active = value === option.id
        return (
          <button
            key={option.id}
            type="button"
            role="radio"
            aria-checked={active}
            onClick={() => onChange(option.id)}
            className={cn(
              "h-7 min-w-12 rounded-full px-2.5 text-xs font-medium tracking-wide transition-colors",
              active ? "bg-primary text-primary-foreground" : "text-muted-foreground hover:text-foreground",
            )}
          >
            {option.label}
          </button>
        )
      })}
    </div>
  )
}

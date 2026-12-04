import React from "react"
import messages from "@/messages/en.json"
import { CopyCommand } from "@/components/hc/copy-command"
import { LensChip } from "@/components/hc/lens-chip"
import { STACK_MAX, type PublicStackItem } from "@/lib/flash/stack"

function fill(template: string, vars: Record<string, string | number>): string {
  return template.replace(/\{(\w+)\}/g, (_, key: string) => String(vars[key] ?? ""))
}

function shortDate(iso: string): string {
  return new Intl.DateTimeFormat("en-US", { month: "short", day: "numeric", timeZone: "America/Los_Angeles" }).format(new Date(iso))
}

function daysLeft(expiresAt: string, now: Date): number {
  return Math.max(0, Math.ceil((Date.parse(expiresAt) - now.getTime()) / 86_400_000))
}

/**
 * Stack section on /u/<handle> (specs/04 §5.5). The page is public with no auth in v1, so
 * "Mix now" and "Remove" only copy/explain the X commands; they never change the stack.
 */
export function StackSection({
  items,
  limitReached = false,
  now = new Date(),
}: {
  items: PublicStackItem[]
  limitReached?: boolean
  now?: Date
}) {
  const empty = items.length === 0
  return (
    <section className="mt-8" aria-labelledby="stack-heading">
      <h2 id="stack-heading" className="text-sm font-medium">
        {fill(messages["user.stack"], { n: items.length })}
      </h2>
      {empty ? (
        <p className="mt-2 text-sm text-muted-foreground">{messages["user.stack_empty"]}</p>
      ) : (
        <ul className="mt-3 space-y-2">
          {items.slice(0, STACK_MAX).map((item) => (
            <li key={item.post_id} className="rounded-xl bg-card px-4 py-3 text-sm ring-1 ring-foreground/10">
              <div className="flex flex-wrap items-start justify-between gap-2">
                <div className="min-w-0">
                  <a
                    href={item.url}
                    className="font-medium underline decoration-border underline-offset-4"
                    rel="noopener noreferrer"
                    target="_blank"
                  >
                    @{item.author}
                  </a>
                  <p className="mt-1 break-words text-ink/80">{item.excerpt}</p>
                  <div className="mt-2 flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
                    <LensChip lens={item.lens} />
                    <span>
                      Saved {shortDate(item.saved_at)} · expires in {daysLeft(item.expires_at, now)}d
                    </span>
                  </div>
                </div>
                <CopyCommand command="@HypeCastAI drop" label={messages["user.remove"]} />
              </div>
              <p className="mt-2 text-xs text-muted-foreground">{messages["user.remove_hint"]}</p>
            </li>
          ))}
        </ul>
      )}
      <div className="mt-4 flex flex-wrap items-center gap-3">
        <CopyCommand command="@HypeCastAI mix" label={messages["user.mix_now"]} disabled={empty} primary />
        <p className="text-xs text-muted-foreground">
          {empty
            ? messages["user.mix_now_disabled"]
            : limitReached
              ? messages["user.mix_now_limit"]
              : messages["user.mix_now_hint"]}
        </p>
      </div>
    </section>
  )
}

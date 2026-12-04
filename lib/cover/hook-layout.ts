/**
 * Splits a cover_hook into at most 2 lines and marks one word italic.
 * Matches the approved v4 samples: "Claude study:" / "*real* signal?",
 * "MedGemma 2:" / "*who* decides?".
 */
import type { TextRun } from "@/lib/cover/text"

export type HookLine = TextRun[]

const ITALIC_STOP = new Set(["a", "an", "the", "of", "to", "in", "on", "for", "and", "or", "is", "are"])

function words(text: string): string[] {
  return text.split(/\s+/).filter(Boolean)
}

function italicIndex(list: string[]): number {
  for (let i = 0; i < list.length; i += 1) {
    const w = list[i]!.replace(/[:?,.!]/g, "").toLowerCase()
    if (w && !ITALIC_STOP.has(w) && !/^\d+$/.test(w)) return i
  }
  return 0
}

function runsFor(list: string[], italicAt: number): HookLine {
  const runs: HookLine = []
  list.forEach((word, i) => {
    const italic = i === italicAt
    const text = (i === 0 ? "" : " ") + word
    const last = runs[runs.length - 1]
    if (last && Boolean(last.italic) === italic) last.text += text
    else runs.push(italic ? { text, italic: true } : { text })
  })
  return runs
}

export function layoutHook(hook: string): HookLine[] {
  const clean = hook.replace(/\s+/g, " ").trim()
  if (!clean) return []
  const colon = clean.indexOf(":")
  if (colon > 0 && colon < clean.length - 1) {
    const first = words(clean.slice(0, colon + 1))
    const second = words(clean.slice(colon + 1))
    return [runsFor(first, -1), runsFor(second, italicIndex(second))]
  }
  const all = words(clean)
  if (all.length <= 2) return [runsFor(all, all.length - 1)]
  // Balanced split: first line gets the smaller half when odd.
  const cut = Math.floor(all.length / 2)
  const first = all.slice(0, cut)
  const second = all.slice(cut)
  return [runsFor(first, -1), runsFor(second, italicIndex(second))]
}

/**
 * Wraps an episode title into at most `maxLines` lines for the OG right panel,
 * minimizing the widest line (measured with `measure`, px at the given size).
 */
export function wrapTitle(title: string, measure: (text: string) => number, maxLines = 3): HookLine[] {
  const all = words(title)
  if (all.length === 0) return []
  const n = all.length
  const lines = Math.min(maxLines, n)
  let best: { cost: number; cuts: number[] } | null = null
  const cuts: number[] = []
  const rec = (start: number, remaining: number) => {
    if (remaining === 1) {
      const widths = [...cuts, n]
      let prev = 0
      let cost = 0
      for (const c of widths) {
        cost = Math.max(cost, measure(all.slice(prev, c).join(" ")))
        prev = c
      }
      if (!best || cost < best.cost - 1e-6) best = { cost, cuts: [...cuts, n] }
      return
    }
    for (let c = start + 1; c <= n - (remaining - 1); c += 1) {
      cuts.push(c)
      rec(c, remaining - 1)
      cuts.pop()
    }
  }
  rec(0, lines)
  const boundaries = [...(best as unknown as { cuts: number[] }).cuts]
  const out: HookLine[] = []
  let prev = 0
  for (const c of boundaries) {
    out.push([{ text: all.slice(prev, c).join(" ") }])
    prev = c
  }
  return out
}

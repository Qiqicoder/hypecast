/**
 * Fixed bridge lines between stories in mix (and daily) episodes
 * (specs/06-podcast-format.md §4.5, 2026-12-04).
 * Pick by relation type; hosts alternate; with a whole-episode lens the bridge points at that group.
 */
import type { Lens } from "@/lib/flash/angle"
import type { Speaker } from "@/lib/types"

export type BridgeType = "same_theme" | "contrast" | "cause_effect" | "unrelated"
export const BRIDGE_TYPES: BridgeType[] = ["same_theme", "contrast", "cause_effect", "unrelated"]

export const BRIDGE_LINES: Record<BridgeType, string[]> = {
  same_theme: [
    "Same fight, different arena —",
    "That same tension shows up here —",
    "Different stage, same question —",
    "We're still on that idea, new setting —",
  ],
  contrast: [
    "Flip side of that —",
    "Now look at the other side —",
    "That's one bet. Here's one that cuts against it —",
    "Hold that picture — this next one disagrees —",
  ],
  cause_effect: [
    "Which is exactly why…",
    "And that leads straight into this —",
    "Once you see that, this next one follows —",
    "That's the cause. Here's what it sets off —",
  ],
  unrelated: [
    "Totally different gear —",
    "Switching lanes —",
    "New story, no overlap — and that's fine —",
    "Nothing to do with that one —",
  ],
}


function groupWord(lens: Lens | null | undefined): string | null {
  if (!lens) return null
  if (lens === "custom") return "from this angle"
  return `for ${lens}`
}

/** Lens-routed variant: "Same fight for designers, different arena —". custom → "from this angle". */
export function lensBridgeLine(type: BridgeType, base: string, lens: Lens | null | undefined): string {
  const group = groupWord(lens)
  if (!group) return base
  switch (base) {
    case "Same fight, different arena —":
      return `Same fight ${group}, different arena —`
    case "That same tension shows up here —":
      return `That same tension shows up here ${group} —`
    case "Different stage, same question —":
      return `Different stage, same question ${group} —`
    case "We're still on that idea, new setting —":
      return `We're still on that idea, new setting ${group} —`
    case "Flip side of that —":
      return `${cap(group)}, flip side of that —`
    case "Now look at the other side —":
      return `${cap(group)}, now look at the other side —`
    case "That's one bet. Here's one that cuts against it —":
      return `That's one bet. Here's one that cuts against it ${group} —`
    case "Hold that picture — this next one disagrees —":
      return `Hold that picture — ${group}, this next one disagrees —`
    case "Which is exactly why…":
      return lens === "engineers"
        ? "Which is exactly why this matters in an engineer's day —"
        : `Which is exactly why this next one matters ${group} —`
    case "And that leads straight into this —":
      return `And that leads straight into this ${group} —`
    case "Once you see that, this next one follows —":
      return `Once you see that, this next one follows ${group} —`
    case "That's the cause. Here's what it sets off —":
      return `That's the cause. Here's what it sets off ${group} —`
    default:
      // unrelated: no forced link, keep neutral
      void type
      return base
  }
}

function cap(text: string): string {
  return text.charAt(0).toUpperCase() + text.slice(1)
}

export function allBridgeLines(lens: Lens | null | undefined): string[] {
  return BRIDGE_TYPES.flatMap((type) => BRIDGE_LINES[type].map((line) => lensBridgeLine(type, line, lens)))
}

export function isBridgeLine(line: string, lens: Lens | null | undefined): boolean {
  const clean = line.trim()
  return allBridgeLines(lens).includes(clean) || allBridgeLines(null).includes(clean)
}

export function bridgeTypeOf(line: string, lens: Lens | null | undefined): BridgeType | null {
  const clean = line.trim()
  for (const type of BRIDGE_TYPES) {
    if (BRIDGE_LINES[type].some((base) => base === clean || lensBridgeLine(type, base, lens) === clean)) return type
  }
  return null
}

/** The bridge is spoken by the host who did NOT speak the last line of the segment. */
export function bridgeSpeaker(lastSpeakerOfSegment: Speaker): Speaker {
  return lastSpeakerOfSegment === "mira" ? "ren" : "mira"
}

const STOP = new Set(
  "the a an and or of to in on for with is are was were be it its this that as at by from we you they our their not but about into than then so if can will just has have had do does".split(" "),
)

function tokens(text: string): Set<string> {
  return new Set(
    text
      .toLowerCase()
      .replace(/https?:\/\/\S+/g, " ")
      .split(/[^\p{L}\p{N}]+/u)
      .filter((word) => word.length > 3 && !STOP.has(word)),
  )
}

const CONTRAST = /\b(but|however|instead|critics?|backlash|concerns?|risks?|fails?|versus|vs|against|pushback|skeptic\w*)\b/i
const CAUSE = /\b(because|leads? to|results? in|causes?|drives?|enables?|triggers?|therefore|so that)\b/i

/** Heuristic relation between two adjacent stories (deterministic, no model call). */
export function relationBetween(a: string, b: string): BridgeType {
  const ta = tokens(a)
  const tb = tokens(b)
  let overlap = 0
  for (const word of ta) if (tb.has(word)) overlap += 1
  const denom = Math.max(1, Math.min(ta.size, tb.size))
  const ratio = overlap / denom
  if (overlap === 0) return "unrelated"
  if (CONTRAST.test(b)) return "contrast"
  if (CAUSE.test(b) && ratio >= 0.1) return "cause_effect"
  if (ratio >= 0.12) return "same_theme"
  return "unrelated"
}

export interface Bridge {
  bridge_type: BridgeType
  bridge_line: string
  bridge_speaker: Speaker
}

export function chooseBridge(input: {
  previousText: string
  nextText: string
  lastSpeakerOfSegment: Speaker
  lens: Lens | null | undefined
  index: number
}): Bridge {
  const type = relationBetween(input.previousText, input.nextText)
  const variants = BRIDGE_LINES[type]
  const base = variants[input.index % variants.length]!
  return {
    bridge_type: type,
    bridge_line: lensBridgeLine(type, base, input.lens),
    bridge_speaker: bridgeSpeaker(input.lastSpeakerOfSegment),
  }
}

/** Prompt text listing the fixed bridge table (06 §4.5), for daily and mix script prompts. */
export function bridgeTablePrompt(): string {
  const row = (type: BridgeType) => `${type}: ${BRIDGE_LINES[type].map((line) => `"${line}"`).join(" / ")}`
  return BRIDGE_TYPES.map(row).join("\n")
}

export const DAILY_BRIDGE_RULE = `Bridges between stories (06 §4.5): every story chapter except the last ends with ONE bridge line copied exactly from this fixed table, matching the relation between that story and the next. Do not invent handoff lines and do not repeat the same bridge line in one episode. The bridge is spoken by the host who did NOT say the last content line of that segment. No bridge after the last story; the next chapter is "What connects these".
${bridgeTablePrompt()}`

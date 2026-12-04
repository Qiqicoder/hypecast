import type { CoverMotif } from "@/lib/types"

/** Category enum for cover geometry. Source: spec 05 §7.2 (docs/cover-art-style.md). */
export const COVER_MOTIFS = [
  "model",
  "chip",
  "open_source",
  "agent",
  "robot",
  "compute",
  "policy",
  "data",
] as const satisfies readonly CoverMotif[]

const MOTIF_SET = new Set<string>(COVER_MOTIFS)

/** More specific categories first so "open weights" is not just "model". */
const MOTIF_KEYWORDS: Array<{ motif: CoverMotif; pattern: RegExp }> = [
  { motif: "open_source", pattern: /\b(open[-\s]?source|open[-\s]?weights?|apache|huggingface|hugging face|mit license)\b/i },
  { motif: "robot", pattern: /\b(robots?|humanoids?|embodied|android)\b/i },
  { motif: "agent", pattern: /\b(agents?|tool[-\s]?use|orchestrat(?:e|ion)|autonomous)\b/i },
  { motif: "chip", pattern: /\b(chips?|gpus?|tpus?|nvidia|semiconductors?|silicon)\b/i },
  { motif: "compute", pattern: /\b(compute|clusters?|data[-\s]?cent(?:er|re)s?|inference|training runs?|orbital)\b/i },
  { motif: "policy", pattern: /\b(polic(?:y|ies)|regulat(?:e|ion|ory)|legislation|copyright|export controls?)\b/i },
  { motif: "data", pattern: /\b(datasets?|training data|corpus|scrap(?:e|ing)|crawls?)\b/i },
  { motif: "model", pattern: /\b(models?|llms?|gpt|gemini|claude|weights?|foundation model|checkpoint)\b/i },
]

/** cover_hook limits: 2 to 5 words, at most 28 characters (spaces and punctuation count). */
export const COVER_HOOK_MAX_WORDS = 5
export const COVER_HOOK_MAX_CHARS = 28

/**
 * Generic teaser phrases that could sit on any episode. Matched case-insensitively
 * as substrings after normalizing apostrophes and punctuation.
 */
export const BANNED_COVER_HOOK_PHRASES = [
  "hear me out",
  "what if",
  "who's in control",
  "who is in control",
  "a different angle",
  "big news",
  "let's talk",
  "think again",
  "plot twist",
  "hot take",
  "the big question",
  "game changer",
  "you won't believe",
] as const

export function isCoverMotif(value: unknown): value is CoverMotif {
  return typeof value === "string" && MOTIF_SET.has(value)
}

function banKey(text: string): string {
  return text
    .toLowerCase()
    .replace(/[\u2018\u2019\u02bc`]/g, "'")
    .replace(/[^\p{L}\p{N}'\s]/gu, " ")
    .replace(/\s+/g, " ")
    .trim()
}

/** True when the hook contains a banned generic teaser phrase. */
export function isBannedCoverHook(text: string): boolean {
  const key = banKey(text)
  const noApostrophe = key.replace(/'/g, "")
  return BANNED_COVER_HOOK_PHRASES.some((phrase) => {
    const p = banKey(phrase)
    return key.includes(p) || noApostrophe.includes(p.replace(/'/g, ""))
  })
}

/**
 * 2 to 5 words, at most 28 characters. Keeps ':' and '?'. A banned generic phrase,
 * or fewer than 2 words, falls back to a clipped title (the lead story subject).
 */
export function normalizeCoverHook(value: unknown, fallbackTitle: string): string {
  const candidate = clipHook(typeof value === "string" ? value : "")
  if (candidate && !isBannedCoverHook(candidate)) return candidate
  const fromTitle = clipHook(fallbackTitle)
  if (fromTitle && !isBannedCoverHook(fromTitle)) return fromTitle
  const loose = clipLoose(fallbackTitle)
  return isBannedCoverHook(loose) ? "HypeCast Daily" : loose
}

export function inferCoverMotif(text: string): CoverMotif {
  for (const entry of MOTIF_KEYWORDS) {
    if (entry.pattern.test(text)) return entry.motif
  }
  return "model"
}

export function normalizeCoverMotif(value: unknown, fallbackText: string): CoverMotif {
  if (typeof value === "string") {
    const key = value.trim().toLowerCase().replace(/[\s-]+/g, "_")
    const aliases: Record<string, CoverMotif> = {
      models: "model",
      chips: "chip",
      open: "open_source",
      opensource: "open_source",
      openweights: "open_source",
      open_weights: "open_source",
      agents: "agent",
      robots: "robot",
      robotics: "robot",
      regulation: "policy",
      law: "policy",
      dataset: "data",
    }
    if (isCoverMotif(key)) return key
    if (isCoverMotif(aliases[key])) return aliases[key]!
  }
  return inferCoverMotif(fallbackText)
}

export function coverFields(input: {
  hook?: unknown
  motif?: unknown
  title: string
  extra?: string
}): { coverHook: string; coverMotif: CoverMotif } {
  const text = `${input.title} ${input.extra ?? ""}`
  return {
    coverHook: normalizeCoverHook(input.hook, input.title),
    coverMotif: normalizeCoverMotif(input.motif, text),
  }
}

/** Exported for tests. Cleans punctuation (keeping ':' and '?') and clips to the limits. */
export function clipHook(text: string): string {
  const words = text
    .replace(/[\u201c\u201d"]/g, "")
    .replace(/[\u2018\u2019\u02bc`]/g, "'")
    .replace(/[\u2014\u2013]/g, " ")
    .replace(/[^\p{L}\p{N}\s:'?-]/gu, " ")
    // Drop stray ':' or '?' that are not attached to a word, and collapse repeats.
    .replace(/\s+([:?])/g, "$1")
    .replace(/([:?])[:?]+/g, "$1")
    .split(/\s+/)
    .map((word) => word.replace(/^[:?-]+/, ""))
    .filter((word) => /[\p{L}\p{N}]/u.test(word))
  if (words.length < 2) return ""
  const picked: string[] = []
  for (const word of words.slice(0, COVER_HOOK_MAX_WORDS)) {
    const next = [...picked, word].join(" ")
    if (next.length > COVER_HOOK_MAX_CHARS) break
    picked.push(word)
  }
  if (picked.length < 2) return ""
  // Statements carry no trailing period; ':' and '?' stay.
  return picked.join(" ").replace(/\.+$/, "")
}

function clipLoose(title: string): string {
  const compact = title
    .replace(/[\u201c\u201d"]/g, "")
    .replace(/[^\p{L}\p{N}\s:'?-]/gu, " ")
    .replace(/\s+/g, " ")
    .trim()
  if (compact.length <= COVER_HOOK_MAX_CHARS) return compact || "HypeCast Daily"
  const cut = compact.slice(0, COVER_HOOK_MAX_CHARS)
  const space = cut.lastIndexOf(" ")
  return (space >= 2 ? cut.slice(0, space) : cut).trim() || "HypeCast Daily"
}

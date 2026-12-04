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

export function isCoverMotif(value: unknown): value is CoverMotif {
  return typeof value === "string" && MOTIF_SET.has(value)
}

/** 2–4 words, at most 24 characters. Falls back to a clipped title. */
export function normalizeCoverHook(value: unknown, fallbackTitle: string): string {
  return clipHook(typeof value === "string" ? value : "") || clipHook(fallbackTitle) || clipLoose(fallbackTitle)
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

function clipHook(text: string): string {
  const words = text
    .replace(/[“”"']/g, "")
    .replace(/[—–]/g, " ")
    .replace(/[^\p{L}\p{N}\s-]/gu, " ")
    .split(/\s+/)
    .filter(Boolean)
  if (words.length < 2) return ""
  const picked: string[] = []
  for (const word of words.slice(0, 4)) {
    const next = [...picked, word].join(" ")
    if (next.length > 24) break
    picked.push(word)
  }
  return picked.length >= 2 ? picked.join(" ") : ""
}

function clipLoose(title: string): string {
  const compact = title.replace(/\s+/g, " ").trim()
  if (compact.length <= 24) return compact || "HypeCast Daily"
  const cut = compact.slice(0, 24)
  const space = cut.lastIndexOf(" ")
  return (space >= 2 ? cut.slice(0, space) : cut).trim() || "HypeCast Daily"
}

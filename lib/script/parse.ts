import { coverFields } from "@/lib/cover-art"
import type { Language, Script, ScriptLine, Speaker } from "@/lib/types"

const SPEAKER_ALIASES: Record<string, Speaker> = {
  mira: "mira",
  fern: "mira",
  host: "mira",
  person1: "mira",
  jane: "mira",
  hype: "mira",
  ren: "ren",
  sisyphus: "ren",
  skeptic: "ren",
  person2: "ren",
  guest: "ren",
  hold: "ren",
  "hold on": "ren",
  holdon: "ren",
}

export function parseScript(raw: string, language: Language): Script {
  void language
  const cleaned = raw
    .trim()
    .replace(/^```(?:json)?\s*/i, "")
    .replace(/\s*```$/i, "")
  let data: unknown
  try {
    data = JSON.parse(cleaned)
  } catch {
    throw new Error("The model did not return valid JSON.")
  }
  if (!data || typeof data !== "object") {
    throw new Error("The script JSON was empty.")
  }
  const record = data as Record<string, unknown>
  const linesRaw = Array.isArray(record.lines) ? record.lines : []
  const lines: ScriptLine[] = []
  for (const line of linesRaw) {
    if (!line || typeof line !== "object") continue
    const entry = line as Record<string, unknown>
    const speaker = normalizeSpeaker(entry.speaker)
    const text = typeof entry.text === "string" ? entry.text.trim() : ""
    if (!speaker || !text) continue
    const sourcePostId = typeof entry.sourcePostId === "string" ? entry.sourcePostId.trim() : ""
    const sourceUrl = typeof entry.sourceUrl === "string" ? entry.sourceUrl.trim() : ""
    lines.push({
      speaker,
      text,
      ...(sourcePostId ? { sourcePostId } : {}),
      ...(sourceUrl ? { sourceUrl } : {}),
    })
  }
  if (lines.length > 48) lines.length = 48
  if (lines.length < 8) {
    throw new Error("The script needs at least 8 spoken lines.")
  }
  const speakers = new Set(lines.map((line) => line.speaker))
  if (!speakers.has("mira") || !speakers.has("ren")) {
    throw new Error("Both hosts have to speak.")
  }
  const title =
    typeof record.title === "string" && record.title.trim()
      ? record.title.trim().slice(0, 140)
      : "HypeCast episode"
  const cover = coverFields({
    hook: record.cover_hook ?? record.coverHook,
    motif: record.cover_motif ?? record.coverMotif,
    title,
  })
  return { title, language: "en", lines, coverHook: cover.coverHook, coverMotif: cover.coverMotif }
}

function normalizeSpeaker(value: unknown): Speaker | null {
  if (typeof value !== "string") return null
  const trimmed = value.trim()
  return SPEAKER_ALIASES[trimmed.toLowerCase()] ?? SPEAKER_ALIASES[trimmed] ?? null
}

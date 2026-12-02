import type { Language, Script, ScriptLine, Speaker } from "@/lib/types"

const SPEAKER_ALIASES: Record<string, Speaker> = {
  mira: "mira",
  host: "mira",
  person1: "mira",
  jane: "mira",
  女: "mira",
  米拉: "mira",
  ren: "ren",
  skeptic: "ren",
  person2: "ren",
  guest: "ren",
  男: "ren",
  任: "ren",
}

export function parseScript(raw: string, language: Language): Script {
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
  if (lines[0]?.speaker !== "mira" || lines[lines.length - 1]?.speaker !== "mira") {
    throw new Error("Mira has to open and close the episode.")
  }
  const speakers = new Set(lines.map((line) => line.speaker))
  if (!speakers.has("ren")) {
    throw new Error("Ren never speaks in this script.")
  }
  const title =
    typeof record.title === "string" && record.title.trim()
      ? record.title.trim().slice(0, 140)
      : language === "zh"
        ? "HypeCast 这一期"
        : "HypeCast episode"
  return { title, language, lines }
}

function normalizeSpeaker(value: unknown): Speaker | null {
  if (typeof value !== "string") return null
  return SPEAKER_ALIASES[value.trim().toLowerCase()] ?? SPEAKER_ALIASES[value.trim()] ?? null
}

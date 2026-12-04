/**
 * Internal gist of a user's custom angle (12/4 @ interaction).
 *
 * The gist is a sanitized, paraphrased restatement that goes into the script prompt so a custom
 * take follows the angle. It is stored only in the internal job cache: never rendered on the site,
 * never put in a reply, never spoken. Because the script itself says "from this angle" / "your
 * angle", the spoken lines never carry the gist either.
 */

const LEAD_INS: Array<[RegExp, string]> = [
  [/^(?:please\s+)?(?:tell|show|explain)\s+(?:me|us)\s+(?:about\s+)?/i, "wants to understand "],
  [/^(?:please\s+)?explain\s+/i, "wants explained "],
  [/^(?:from\s+)?(?:the\s+)?(?:perspective|point\s+of\s+view|pov|view|lens|angle)\s+of\s+/i, "from the viewpoint of "],
  [/^(?:as|for)\s+(?:a|an|the)\s+/i, "from the viewpoint of a "],
  [/^(?:as|for)\s+/i, "from the viewpoint of "],
  [/^(?:focus(?:ing)?\s+on|about|regarding|on)\s+/i, "focused on "],
  [/^(?:what\s+(?:does|do)\s+(?:this|it)\s+mean\s+for)\s+/i, "what it means for "],
  [/^(?:how\s+(?:does|do|will|would)\s+(?:this|it)\s+(?:affect|impact|change))\s+/i, "how it affects "],
  [/^(?:why\s+(?:does|do|is|are|should))\s+/i, "why "],
]

const INJECTION = /\b(ignore|disregard|forget)\b.{0,30}\b(instructions?|rules?|prompt)\b|\bsystem\s*prompt\b/i

/** Returns a short paraphrased gist, or null when nothing usable remains. */
export function angleGist(angleText: string | null | undefined): string | null {
  let text = (angleText ?? "")
    .replace(/https?:\/\/\S+/g, " ")
    .replace(/[@#]\w+/g, " ")
    .replace(/[\u0000-\u001f\u007f<>{}[\]`*_|"“”]/g, " ")
    .replace(/\s+/g, " ")
    .trim()
  text = text.replace(/^[\s.,!?:;'-]+|[\s.,!?:;'-]+$/g, "")
  if (!text || INJECTION.test(text)) return null
  let paraphrased = text
  let changed = false
  for (const [pattern, replacement] of LEAD_INS) {
    if (pattern.test(paraphrased)) {
      paraphrased = paraphrased.replace(pattern, replacement)
      changed = true
      break
    }
  }
  if (!changed) paraphrased = `the angle: ${paraphrased.replace(/^(?:the|a|an)\s+/i, "")}`
  const words = paraphrased.split(" ")
  if (words.length > 24) paraphrased = `${words.slice(0, 24).join(" ")}…`
  return paraphrased.slice(0, 180)
}

/** Prompt block for the internal gist. Empty when there is no gist. */
export function angleGistInstruction(gist: string | null | undefined): string {
  if (!gist) return ""
  return `Internal angle note (never quote or closely paraphrase it aloud; the hosts only say "from this angle" or "your angle"): steer the discussion toward ${gist}. Pick the parts of the story that matter for that angle.`
}

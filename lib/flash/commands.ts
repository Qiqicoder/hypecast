/**
 * Mention command parsing (specs/04-site-architecture.md §4.1, 2026-12-04).
 *
 * 1. Drop the leading run of @mentions (the bot and any handles X prepends).
 * 2. Skip leading emoji or standalone #hashtag tokens.
 * 3. The first word, stripped of surrounding punctuation, is compared with the keyword
 *    table {save, later} → save, mix, drop. Only the FIRST word counts.
 * 4. Keyword first: the rest is the angle text. Otherwise the whole text is the angle
 *    text and the command is an instant take.
 * 5. Nothing left after the mentions: instant general take.
 * 6. `mix` followed by only "now" (or nothing): no angle.
 */

export type MentionCommand = "take" | "save" | "mix" | "drop"

export interface ParsedMention {
  command: MentionCommand
  /** Internal only. Never shown in replies, pages, OG, titles or transcripts. */
  angleText: string
  /** True when nothing but mentions (and emoji / hashtags) was written. */
  bare: boolean
}

const KEYWORDS: Record<string, MentionCommand> = {
  save: "save",
  later: "save",
  mix: "mix",
  drop: "drop",
}

const LEADING_MENTION = /^\s*@[A-Za-z0-9_]{1,15}(?=$|[\s:,])/
const EDGE_PUNCTUATION = /^[\s.,!?:;…"'"“”‘’()[\]{}¡¿-]+|[\s.,!?:;…"'"“”‘’()[\]{}¡¿-]+$/gu
const EMOJI_ONLY = /^(?:\p{Extended_Pictographic}|\p{Emoji_Modifier}|\uFE0F|\u200D|\p{Regional_Indicator})+$/u
const HASHTAG_ONLY = /^#[\p{L}\p{N}_]+$/u

/** Remove the leading run of @mentions. */
export function stripLeadingMentions(text: string): string {
  let rest = (text ?? "").trim()
  for (;;) {
    if (LEADING_MENTION.test(rest)) {
      rest = rest.replace(LEADING_MENTION, "").trim()
      continue
    }
    // A leading emoji or standalone #hashtag before the mentions is skipped too.
    const match = rest.match(/^(\S+)\s+(@[A-Za-z0-9_]{1,15})(?=$|[\s:,])/)
    if (match && (EMOJI_ONLY.test(match[1]!) || HASHTAG_ONLY.test(match[1]!))) {
      rest = rest.slice(match[1]!.length).trim()
      continue
    }
    break
  }
  return rest
}

function stripEdges(word: string): string {
  return word.replace(EDGE_PUNCTUATION, "")
}

export function parseMentionCommand(text: string): ParsedMention {
  const rest = stripLeadingMentions(text ?? "")
  const tokens = rest.split(/\s+/).filter(Boolean)
  let index = 0
  while (index < tokens.length) {
    const token = tokens[index]!
    const core = stripEdges(token)
    if (core === "" || EMOJI_ONLY.test(token) || EMOJI_ONLY.test(core) || HASHTAG_ONLY.test(core)) {
      index += 1
      continue
    }
    break
  }
  const words = tokens.slice(index)
  if (!words.length) return { command: "take", angleText: "", bare: true }

  const first = stripEdges(words[0]!).toLowerCase()
  const keyword = KEYWORDS[first]
  if (!keyword) return { command: "take", angleText: words.join(" "), bare: false }

  let tail = words.slice(1)
  if (keyword === "mix" && tail.length && stripEdges(tail[0]!).toLowerCase() === "now") tail = tail.slice(1)
  const angleText = tail.join(" ").trim()
  return { command: keyword, angleText, bare: false }
}

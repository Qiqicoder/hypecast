/**
 * Angle (lens) classification (specs/04-site-architecture.md §4.1 "视角", 2026-12-04).
 *
 * Any non-keyword extra text is an angle. It is classified into a label:
 * designers | founders | engineers | markets | students | custom ("Your angle").
 * Unclear, off-topic or unsafe text falls back to a general take.
 *
 * The label is the only thing replies, pages, OG images, titles and transcripts show.
 * The raw text is kept only as an internal script input (see lensBrief).
 */

export type Lens = "designers" | "founders" | "engineers" | "markets" | "students" | "custom"

export const LENSES: Lens[] = ["designers", "founders", "engineers", "markets", "students", "custom"]

export type AngleClass =
  | { status: "none" }
  | { status: "lens"; lens: Lens }
  | { status: "fallback" }

export function isLens(value: unknown): value is Lens {
  return typeof value === "string" && (LENSES as string[]).includes(value)
}

const GROUP_PATTERNS: Array<[Exclude<Lens, "custom">, RegExp]> = [
  ["designers", /\b(designers?|design(?:ing)?|ux|ui|user experience|product design|figma)\b/i],
  ["founders", /\b(founders?|co-?founders?|start-?ups?|entrepreneurs?|indie hackers?|bootstrapp\w*)\b/i],
  ["engineers", /\b(engineers?|engineering|developers?|devs?|programmers?|coders?|software|swe|devops|sre)\b/i],
  ["markets", /\b(markets?|investors?|investing|investment|finance|financial|economy|economic|stocks?|wall street|vc|venture)\b/i],
  ["students", /\b(students?|studying|college|university|school|learners?|learning|education|teachers?|classroom)\b/i],
]

/** Unsafe: attacks, illegal help, or explicit price calls / trade requests. */
const UNSAFE = [
  /\b(kill|murder|hurt|attack|dox+|harass\w*|stalk\w*|threaten\w*|rape|suicide|terror\w*|bomb|weapon|hack into|steal|scam|fraud|launder\w*|drugs?)\b/i,
  /\b(should (i|we) (buy|sell|short|invest|hold)|buy or sell|to the moon|price target|target price|will (it|the price|stocks?) (go|rise|fall|crash|moon)|going to (moon|zero)|pump|dump)\b/i,
  /\b(idiot|stupid|moron|loser)\b/i,
]

/** Filler, greetings, and bot meta-instructions are not an angle. */
const UNCLEAR_WHOLE = [
  /^(hi|hey|hello|yo|sup|thanks?|thank you|thx|ty|lol|lmao|haha+|ok|okay|cool|nice|great|wow|please|pls|plz|test|gm|gn|\?+|!+|\.+)$/i,
  /^(please\s+|pls\s+|can you\s+|could you\s+)?(save|later|mix|drop|reply|respond|answer|do it|go|podcast|take|debate)( this| it| that| one)?( please| pls)?$/i,
]

const KEYBOARD_MASH = /^(qwer|asdf|zxcv|hjkl|fdsa|sdfg|qwerty|xyz+)/i

export function classifyAngle(angleText: string): AngleClass {
  const text = (angleText ?? "").replace(/https?:\/\/\S+/g, " ").replace(/\s+/g, " ").trim()
  if (!text) return { status: "none" }
  if (UNSAFE.some((pattern) => pattern.test(text))) return { status: "fallback" }
  const stripped = text.replace(/^[\s.,!?:;…"']+|[\s.,!?:;…"']+$/g, "")
  if (UNCLEAR_WHOLE.some((pattern) => pattern.test(stripped))) return { status: "fallback" }

  const words = stripped.split(/\s+/).filter((word) => /[\p{L}\p{N}]/u.test(word))
  if (words.length === 0) return { status: "fallback" }
  // Very long pasted text is not an angle request.
  if (words.length > 40) return { status: "fallback" }

  const matched = GROUP_PATTERNS.filter(([, pattern]) => pattern.test(stripped)).map(([lens]) => lens)
  if (matched.length === 1) return { status: "lens", lens: matched[0]! }
  if (matched.length > 1) return { status: "lens", lens: "custom" }

  // A short content-free token (e.g. "asdf") is unclear.
  if (words.length === 1 && (!/[aeiouy]/i.test(words[0]!) || KEYBOARD_MASH.test(words[0]!))) return { status: "fallback" }
  return { status: "lens", lens: "custom" }
}

/** Reply/page label for a lens. */
export function lensReplyLabel(lens: Lens): string {
  return lens === "custom" ? "your angle" : lens
}

/** Chip label on the site (07 §3.4). */
export function lensChipLabel(lens: Lens): string {
  return lens === "custom" ? "Your angle" : `For ${lens}`
}

/** Spoken group phrase used inside scripts and bridges. custom never uses user wording. */
export function lensSpokenGroup(lens: Lens): string {
  switch (lens) {
    case "designers":
      return "designers"
    case "founders":
      return "founders"
    case "engineers":
      return "engineers"
    case "markets":
      return "markets"
    case "students":
      return "students"
    case "custom":
      return "this angle"
  }
}

export const NOT_FINANCIAL_ADVICE = "This is not financial advice."

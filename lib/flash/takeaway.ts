/**
 * One-line takeaway for the ready reply (Ziying, 2026-12-07: substantive replies tied to the
 * original post). Built only from text the job already generated: the recap chapter, else the
 * story chapter, else the title. No model call.
 */
import type { FlashJob } from "@/lib/flash/types"

/** Public copy rules: never host names, "two hosts", "two cats", "both sides", "debate", "60-second". */
const BANNED = /\b(sisyphus|fern|two hosts|two cats|both sides|debates?|debated|debating|60[- ]seconds?|sixty seconds)\b/i
const FILLER = /^(?:the headlines have been|imagine\b|let'?s\b|picture this)/i
const SELF_INTRO = /\b(i'?m|i am|welcome to hypecast)\b.*\b(sisyphus|fern|hypecast)\b|\bhey, i'?m\b/i
const URL = /https?:\/\/\S+/gi

export function splitSentences(text: string): string[] {
  return (text ?? "")
    .replace(/\s+/g, " ")
    .split(/(?<=[.!?])\s+(?=["'“‘(]?[A-Z0-9$])/)
    .map((part) => part.trim())
    .filter(Boolean)
}

function usable(sentence: string): boolean {
  if (sentence.length < 25) return false
  if (sentence.endsWith("?")) return false
  if (BANNED.test(sentence) || SELF_INTRO.test(sentence) || FILLER.test(sentence)) return false
  const words = sentence.split(/\s+/).filter(Boolean)
  // A fragment left after stripping a lead-in ("Anthropic's new papers on …") has no verb.
  if (!words.some((word) => VERBISH.test(word.replace(/[^A-Za-z']/g, "")))) return false
  return true
}

function shorten(sentence: string, max: number): string {
  const clean = sentence.replace(URL, "").replace(/\s+/g, " ").trim()
  if (clean.length <= max) return clean
  const cut = clean.slice(0, max - 1)
  const at = Math.max(cut.lastIndexOf(", "), cut.lastIndexOf("; "), cut.lastIndexOf(" "))
  return `${cut.slice(0, at > 40 ? at : cut.length).replace(/[\s,;:—-]+$/, "")}…`
}

/** Chapters of the delivered script, from the job cache or inside the script (mix format). */
function chaptersOf(job: FlashJob): Array<{ kind: string; lineStart: number }> {
  const cache = job.cachedText
  const inside = (cache.script as unknown as { chapters?: Array<{ kind: string; lineStart: number }> } | undefined)?.chapters
  return (cache.chapters ?? inside ?? []).filter((chapter) => Number.isFinite(chapter.lineStart))
}

function chapterLines(job: FlashJob, kinds: string[]): string[] {
  const lines = job.cachedText.script?.lines ?? []
  const chapters = [...chaptersOf(job)].sort((a, b) => a.lineStart - b.lineStart)
  const out: string[] = []
  for (let index = 0; index < chapters.length; index += 1) {
    const chapter = chapters[index]!
    if (!kinds.includes(chapter.kind)) continue
    const end = chapters[index + 1]?.lineStart ?? lines.length
    for (const line of lines.slice(chapter.lineStart, end)) out.push(line.text)
  }
  return out
}

const LEAD_IN =
  /^(?:(?:so|exactly|right|well|and|but|now|okay|ok|today|yes|yeah)[,.!]?\s+|(?:we|they)(?:'ve| have|'re| are)\s+(?:seen|looked at|covered|looking at|exploring)\s+(?:how\s+)?|here'?s (?:why this matters|what'?s actually new)[:,]?\s+|welcome to hypecast[.!,]?\s+)/i

const VERBISH =
  /^(?:is|are|was|were|be|been|has|have|had|do|does|did|can|could|will|would|may|might|should|means?|says?|said|shows?|showed|centers?|reported|announced|lets?|makes?|made|turns?|turned|gets?|got|goes|went|comes?|came|uses?|used|needs?|wants?|takes?|took|gives?|gave|keeps?|kept|works?|worked|looks?|looked|seems?|became|becomes?|remains?|starts?|started|starting|delivers?|delivered|costs?|protects?|helps?|helped|builds?|built|found|finds?|claims?|claimed|plans?|planned|launched|launches|released|releases|added|adds|hit|hits|fell|falls|rose|rises|dropped|drops|moved|moves|changed|changes|opened|opens|closed|closes|broke|breaks|lower(?:s|ed)?|raised|raises|cut|cuts|pushed|pushes|fired|suggested|suggests)$|\w{3,}(?:ed|ing)$/i

function capitalize(text: string): string {
  return text ? text[0]!.toUpperCase() + text.slice(1) : text
}

/** Drop spoken lead-ins ("So, we've seen how …") so the line starts with the substance. */
export function stripLeadIns(sentence: string): string {
  let text = sentence.trim()
  for (let round = 0; round < 3; round += 1) {
    const next = text.replace(LEAD_IN, "")
    if (next === text) break
    text = next.trim()
  }
  return capitalize(text)
}

/**
 * The takeaway line, at most `max` characters, from the episode text about the original post:
 * first usable sentence of the first story chapter, else the intro's content sentence, else the
 * recap, else the title. Spoken lead-ins are removed.
 */
export function takeawayFor(job: FlashJob, max = 200): string | null {
  const script = job.cachedText.script
  if (!script) return null
  const all = script.lines.map((line) => line.text)
  const chapters = [...chaptersOf(job)].sort((a, b) => a.lineStart - b.lineStart)
  const firstStory = chapters.find((chapter) => chapter.kind === "story")
  const introEnd = firstStory?.lineStart ?? Math.min(all.length, 3)
  const pools = [
    chapterLines(job, ["story"]).slice(0, 3),
    all.slice(0, introEnd),
    chapterLines(job, ["recap", "connect"]),
    all,
  ]
  for (const pool of pools) {
    for (const raw of pool.flatMap(splitSentences)) {
      const sentence = stripLeadIns(raw)
      if (usable(sentence)) return shorten(sentence, max)
    }
  }
  const title = (script.title ?? "").replace(URL, "").trim()
  return title && !BANNED.test(title) ? shorten(title, max) : null
}

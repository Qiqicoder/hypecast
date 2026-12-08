/**
 * Never fake understanding (Ziying, 2026-12-07). See docs/guardrails.md.
 *
 * 1. Source sufficiency, before any script call: every story needs real body text from the post itself
 *    (post, quoted post, linked article or X Article body). Replies, related posts and image captions do
 *    not count. A post that is only an article card, a link or media fails.
 * 2. On-topic check, after the script, no model call: the script's key terms must overlap the story
 *    sources (post, quoted, article, image caption). Replies and related posts are not counted as source.
 */
import type { MixStory } from "@/lib/flash/mix"
import type { JobResearch, ResearchSource } from "@/lib/flash/research"

/** Minimum readable body per story, after links and @handles are stripped. */
export const MIN_SOURCE_CHARS = 25
export const MIN_SOURCE_WORDS = 5
/** Share of the script's top key terms that must appear in the source. */
export const ON_TOPIC_MIN_SCORE = 0.35
export const KEY_TERMS = 6

export const SOURCE_UNREADABLE = "source_unreadable"
export const OFF_TOPIC = "off_topic"

const BODY_KINDS = new Set(["post", "quoted", "article"])
const SOURCE_KINDS = new Set(["post", "quoted", "article", "image", "reply", "related"])

function bare(text: string): string {
  return text
    .replace(/https?:\/\/\S+/g, " ")
    .replace(/@\w+/g, " ")
    .replace(/\s+/g, " ")
    .trim()
}

function storySources(research: JobResearch | null | undefined, index: number, postId?: string): ResearchSource[] | null {
  const list = research?.stories
  if (!list) return null
  const story = (postId ? list.find((s) => s.postId === postId) : undefined) ?? (list.length === 1 ? undefined : list[index])
  return story ? story.sources : null
}

/** Readable body text of one story: the post, its quoted post and any linked or X Article. */
export function storyBody(story: MixStory, research: JobResearch | null | undefined, index: number): string {
  const sources = storySources(research, index, story.postId)
  return bare([story.text ?? "", ...(sources ?? []).filter((s) => BODY_KINDS.has(s.kind)).map((s) => s.text ?? "")].join("\n"))
}

export function bodySufficient(body: string): boolean {
  const words = body.split(/\s+/).filter((w) => /[a-z0-9]/i.test(w))
  return body.length >= MIN_SOURCE_CHARS && words.length >= MIN_SOURCE_WORDS
}

/** Null when every story is readable, else the 1-based story numbers that are not. */
export function unreadableStories(stories: MixStory[], research: JobResearch | null | undefined): number[] | null {
  if (!stories.length) return [0]
  const bad = stories.map((story, i) => (bodySufficient(storyBody(story, research, i)) ? 0 : i + 1)).filter(Boolean)
  return bad.length ? bad : null
}

/** All text the script may legitimately draw from: the post, quoted post, article, image caption. */
export function sourceText(stories: MixStory[], research: JobResearch | null | undefined): string {
  return stories
    .map((story, i) => {
      const sources = storySources(research, i, story.postId)
      return [story.text ?? "", ...(sources ?? []).filter((s) => SOURCE_KINDS.has(s.kind)).map((s) => s.text ?? "")].join("\n")
    })
    .join("\n")
}

export const STOP = new Set(
  (
    "about above after again against also although always among another anyone anything around because been before being below between both cannot could does doing down during each either enough even every everyone everything first from further going gonna have having here hers herself himself however into itself just know like look made make makes making many maybe might more most much must myself need never next nothing once only other others ours ourselves over own pretty quite rather really right same says said should since some something still such sure take than that thats their theirs them themselves then there these they thing things think this those though through thus today together told totally very want wants wanted well were what whatever when where whether which while whole whom whose why will with within without would yeah year years your yours yourself okay wait means mean point part kind sort actually basically exactly literally simply already lots little big great good huge real whats theres heres isnt dont doesnt didnt wont cant youre were weve theyre youve lets talk talking said says saying story stories post posts thread take takes listen episode show hypecast welcome today's back folks everybody honestly interesting fascinating question questions people world time times work works working way ways"
  ).split(/\s+/),
)

function words(text: string): string[] {
  return text
    .toLowerCase()
    .replace(/https?:\/\/\S+/g, " ")
    .replace(/[’'\-–—]/g, "")
    .split(/[^a-z0-9$%]+/)
    .filter((w) => w.length >= 4 && !STOP.has(w) && !/^\d{1,3}$/.test(w))
}

/** Prefix match so topic / topical, design / designers count as the same term. */
function stem(word: string): string {
  return word.replace(/^re(?=tweet|post|share)/, "").slice(0, 5)
}

/** The script's most frequent content words (host names excluded by the caller via `exclude`). */
export function keyTerms(script: string, limit = KEY_TERMS, exclude: string[] = []): string[] {
  const skip = new Set(exclude.map((w) => w.toLowerCase()))
  const counts = new Map<string, number>()
  for (const w of words(script)) {
    if (skip.has(w)) continue
    counts.set(w, (counts.get(w) ?? 0) + 1)
  }
  // Ties go to the term that appears first in the script (the subject usually comes early).
  const order = new Map<string, number>()
  ;[...counts.keys()].forEach((w, i) => order.set(w, i))
  return [...counts.entries()]
    .sort((a, b) => b[1] - a[1] || order.get(a[0])! - order.get(b[0])!)
    .slice(0, limit)
    .map(([w]) => w)
}

function termCounts(script: string): Map<string, number> {
  const counts = new Map<string, number>()
  for (const w of words(script)) counts.set(w, (counts.get(w) ?? 0) + 1)
  return counts
}

/**
 * Frequency-weighted share (0..1) of the script's key terms that appear (by 5-letter prefix) in the
 * source text. A term the hosts repeat counts more than one said once.
 */
export function onTopicScore(script: string, source: string, exclude: string[] = []): number {
  const terms = keyTerms(script, KEY_TERMS, exclude)
  if (!terms.length) return 0
  const counts = termCounts(script)
  const vocab = new Set(words(source).map(stem))
  let hit = 0
  let total = 0
  for (const t of terms) {
    const c = counts.get(t) ?? 1
    total += c
    if (vocab.has(stem(t))) hit += c
  }
  return Math.round((hit / total) * 100) / 100
}

/** Per-story on-topic scores for a mix (each story chapter vs that story's own sources). */
export function storyTopicScores(
  script: (ScriptLike & { chapters?: { kind?: string; lineStart?: number }[] | null }) | null | undefined,
  stories: MixStory[],
  research: JobResearch | null | undefined,
): number[] {
  const lines = (script?.lines ?? []).map((l) => l.text ?? "")
  const chapters = (script?.chapters ?? []).filter((c) => typeof c.lineStart === "number").sort((a, b) => a.lineStart! - b.lineStart!)
  const storyChapters = chapters.filter((c) => c.kind === "story")
  const all = scriptText(script)
  if (stories.length <= 1 || storyChapters.length < stories.length) return [onTopicScore(all, sourceText(stories, research))]
  const tail = chapters.find((c) => c.kind === "connect" || c.kind === "recap")
  return stories.map((story, i) => {
    const start = storyChapters[i]!.lineStart!
    const end = storyChapters[i + 1]?.lineStart ?? (tail && tail.lineStart! > start ? tail.lineStart! : lines.length)
    const seg = [...(i === 0 ? [script?.title ?? "", ...lines.slice(0, start)] : []), ...lines.slice(start, end)]
    if (i === stories.length - 1 && tail) seg.push(...lines.slice(tail.lineStart!))
    return onTopicScore(seg.join("\n"), sourceText([story], research))
  })
}

export interface ScriptLike {
  title?: string | null
  lines?: { text?: string | null }[] | null
}

export function scriptText(script: ScriptLike | null | undefined): string {
  return [script?.title ?? "", ...(script?.lines ?? []).map((l) => l.text ?? "")].join("\n")
}

/** Scores of single-story takes that cover only part of a mix source; failure wordings. */
export const GUARD_REASONS = {
  source_unreadable: "We couldn't read the full post on this one.",
  off_topic: "Our take on this one didn't stay on topic, so we didn't post it.",
} as const

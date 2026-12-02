import type { Script, ScriptLine } from "@/lib/types"
import type { DailyChapter, DailyStory, DailyStoryInput } from "@/lib/daily/types"

const CTA = "Reply @HypeCastAI under any thread."
const WORD_CAP = 1_200
const FRAMING_WORDS = 140

export function selectStories(input: DailyStoryInput[], fallback: boolean): DailyStory[] {
  const stories = input.map(normalizeStory).filter((story) => story.title && story.urls.length)
  if (fallback) {
    const picked = [...stories]
      .sort((a, b) => b.debateWorthiness - a.debateWorthiness || b.storyScore - a.storyScore)
      .slice(0, 4)
    if (picked.length < 2) throw new Error("Fallback needs at least 2 stories with a title and a source URL.")
    return picked
  }
  if (stories.length > 5) {
    const keep = new Set(
      [...stories]
        .sort((a, b) => b.storyScore - a.storyScore)
        .slice(0, 5)
        .map((story) => story.title),
    )
    return stories.filter((story) => keep.has(story.title)).slice(0, 5)
  }
  if (stories.length < 2) throw new Error("Send 2 to 5 stories, or set fallback to true.")
  return stories
}

export function episodeTitle(stories: DailyStory[]): string {
  const lead = leadStory(stories)
  const rest = stories.filter((story) => story !== lead).slice(0, 2)
  const hooks = [lead, ...rest].map((story) => nounHook(story.title)).filter(Boolean)
  let title = hooks.length <= 1 ? hooks[0] || "Today on HypeCast" : `${hooks.slice(0, -1).join(", ")}, and ${hooks.at(-1)}`
  title = title.replace(/\?+/g, "").replace(/\s+/g, " ").trim()
  title = title.replace(/\b[A-Z]{4,}\b/g, (word) => word[0] + word.slice(1).toLowerCase())
  if (title.length > 60) title = `${title.slice(0, 59).trimEnd()}…`.slice(0, 60)
  return title
}

export function dailySubtitle(date: string): string {
  return `HypeCast Daily · ${longDate(date)}`
}

export function dailyOgTitle(title: string, date: string): string {
  return `${title} — HypeCast Daily, ${shortDate(date)}`
}

export function composeDailyScript(stories: DailyStory[], date: string): {
  title: string
  subtitle: string
  script: Script
  chapters: DailyChapter[]
} {
  const title = episodeTitle(stories)
  const subtitle = dailySubtitle(date)
  const lead = leadStory(stories)
  const lines: ScriptLine[] = []
  const marks: Array<{ label: string; lineStart: number; sources: string[] }> = []
  const mark = (label: string, sources: string[]) => marks.push({ label, lineStart: lines.length, sources })

  mark("Open", lead.urls)
  push(lines, "mira", `Today's lead is ${lead.title}. ${oneLine(lead.whyToday || lead.summary)}`, lead.urls[0])
  if (lead.con) push(lines, "ren", oneLine(lead.con), lead.urls[0])
  push(lines, "mira", `There are ${stories.length} stories today.`)

  const perStory = Math.max(40, Math.floor((WORD_CAP - FRAMING_WORDS) / stories.length))
  stories.forEach((story, index) => {
    mark(story.title, story.urls)
    const budget = Math.min(perStory, Math.round((story.estMinutes || 1.5) * 150))
    const claims = claimLines(story, budget)
    for (const claim of claims) push(lines, claim.speaker, claim.text, story.urls[0])
    const next = stories[index + 1]
    if (next) {
      push(lines, index % 2 === 0 ? "ren" : "mira", handoff(next.title))
    }
  })

  mark("What connects these", stories.flatMap((story) => story.urls))
  push(
    lines,
    "ren",
    `What connects these is not one new fact. The contrast is ${stories.map((story) => story.title).join(", ")}.`,
  )

  mark("Outro", [])
  push(lines, "mira", `That was HypeCast Daily for ${longDate(date)}.`)
  push(lines, "mira", CTA)

  const chapters: DailyChapter[] = marks.map((entry, index) => ({
    id: `ch-${index}`,
    label: entry.label,
    lineStart: entry.lineStart,
    sources: [...new Set(entry.sources)],
  }))
  return {
    title,
    subtitle,
    script: { title, language: "en", lines: trimToCap(lines) },
    chapters,
  }
}

export function wordCount(script: Script): number {
  return script.lines
    .map((line) => line.text)
    .join(" ")
    .split(/\s+/)
    .filter(Boolean).length
}

function normalizeStory(input: DailyStoryInput): DailyStory {
  const urls = unique([
    input.primary_source_url,
    ...(input.urls ?? []),
    ...(input.supporting_urls ?? []),
  ])
  return {
    title: clip(input.title ?? "", 60),
    summary: (input.summary ?? "").trim(),
    debate: (input.debate ?? "").trim(),
    whyToday: clip(input.why_today ?? input.whyToday ?? "", 120),
    pro: clip(input.pro_angle ?? input.pro ?? "", 120),
    con: clip(input.con_angle ?? input.con ?? "", 120),
    engagement: (input.engagement ?? "").trim(),
    storyScore: numberOr(input.story_score ?? input.score, 0),
    debateWorthiness: numberOr(input.debate_worthiness, numberOr(input.story_score ?? input.score, 0)),
    estMinutes: numberOr(input.est_minutes, 1.5),
    urls,
  }
}

function claimLines(story: DailyStory, budget: number): Array<{ speaker: "mira" | "ren"; text: string }> {
  const pool = [story.whyToday, story.pro, story.summary, story.debate, story.con, story.engagement].filter(Boolean)
  const lines: Array<{ speaker: "mira" | "ren"; text: string }> = []
  let used = 0
  let speaker: "mira" | "ren" = "mira"
  for (const block of pool) {
    for (const sentence of block.split(/(?<=[.!?])\s+/)) {
      const text = sentence.trim()
      if (!text) continue
      const count = text.split(/\s+/).filter(Boolean).length
      if (used + count > budget && lines.length >= 2) return lines
      lines.push({ speaker, text })
      used += count
      speaker = speaker === "mira" ? "ren" : "mira"
      if (used >= budget) return lines
    }
  }
  return lines.length ? lines : [{ speaker: "mira", text: story.title }]
}

function handoff(title: string): string {
  return `Next is a different bet: ${title}.`
}

function push(lines: ScriptLine[], speaker: "mira" | "ren", text: string, sourceUrl?: string) {
  const line: ScriptLine = { speaker, text: text.trim() }
  if (sourceUrl) line.sourceUrl = sourceUrl
  lines.push(line)
}

function trimToCap(lines: ScriptLine[]): ScriptLine[] {
  const kept = [...lines]
  while (wordCount({ title: "", language: "en", lines: kept }) > WORD_CAP && kept.length > 4) {
    const outro = kept.slice(-2)
    kept.splice(kept.length - 3, 1)
    if (kept.slice(-2).every((line, index) => line.text === outro[index]?.text)) continue
  }
  return kept
}

function leadStory(stories: DailyStory[]): DailyStory {
  return [...stories].sort((a, b) => b.debateWorthiness - a.debateWorthiness || b.storyScore - a.storyScore)[0]!
}

function nounHook(title: string): string {
  return title
    .replace(/^(OpenAI|Google|Amazon|Meta|Anthropic)\s+(brings|ships|launches|releases)\s+/i, "")
    .replace(/\s+/g, " ")
    .trim()
}

function longDate(date: string): string {
  return new Intl.DateTimeFormat("en-US", { month: "long", day: "numeric", year: "numeric", timeZone: "UTC" }).format(utcDate(date))
}

function shortDate(date: string): string {
  return new Intl.DateTimeFormat("en-US", { month: "short", day: "numeric", timeZone: "UTC" }).format(utcDate(date))
}

function utcDate(date: string): Date {
  const [year, month, day] = date.split("-").map(Number)
  return new Date(Date.UTC(year || 2026, (month || 1) - 1, day || 1))
}

function unique(values: Array<string | undefined>): string[] {
  const seen = new Set<string>()
  const urls: string[] = []
  for (const value of values) {
    const url = value?.trim()
    if (!url || seen.has(url)) continue
    seen.add(url)
    urls.push(url)
  }
  return urls
}

function clip(value: string, max: number): string {
  const text = value.trim().replace(/\s+/g, " ")
  return text.length > max ? text.slice(0, max).trimEnd() : text
}

function oneLine(value: string): string {
  return value.trim().replace(/\s+/g, " ")
}

function numberOr(value: number | undefined, fallback: number): number {
  return typeof value === "number" && Number.isFinite(value) ? value : fallback
}

import { podcastFormat } from "@/lib/format"
import type { Script } from "@/lib/types"
import type { DailyStory, DailyStoryInput } from "@/lib/daily/types"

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

/** Stored rows may still say "zh". New scripts are always English. */
export type DailyLang = "en" | "zh"

/** Output is English only. A requested "zh" is ignored. */
export function dailyLang(value?: unknown): DailyLang {
  void value
  return "en"
}

export function hostCast(): { fern: string; sisyphus: string } {
  const format = podcastFormat()
  return { fern: format.hosts.fern.name, sisyphus: format.hosts.sisyphus.name }
}

export function dailyCta(lang?: DailyLang): string {
  void lang
  return "Reply @HypeCastAI under any thread."
}

export function dailySubtitle(date: string, count: number): string {
  const noun = count === 1 ? "story" : "stories"
  return `HypeCast Daily · ${shortDate(date)} · ${count} ${noun}`
}

export function dailyOgTitle(title: string, date: string): string {
  return `${title} — HypeCast Daily, ${shortDate(date).replace(/, \d{4}$/, "")}`
}

export function wordCount(script: Script, lang: DailyLang = "en"): number {
  if (lang === "zh" || script.language === "zh") {
    return script.lines.reduce((sum, line) => {
      const han = line.text.match(/\p{Script=Han}/gu)?.length ?? 0
      const rest = line.text.replace(/\p{Script=Han}/gu, " ").split(/\s+/).filter(Boolean).length
      return sum + han + rest
    }, 0)
  }
  return script.lines
    .map((line) => line.text)
    .join(" ")
    .split(/\s+/)
    .filter(Boolean).length
}

export function allowedUrls(stories: DailyStory[]): string[] {
  const seen = new Set<string>()
  const urls: string[] = []
  for (const story of stories) {
    for (const url of story.urls) {
      const key = url.replace(/\/$/, "")
      if (seen.has(key)) continue
      seen.add(key)
      urls.push(url)
    }
  }
  return urls
}

function normalizeStory(input: DailyStoryInput): DailyStory {
  const urls = unique([input.primary_source_url, ...(input.urls ?? []), ...(input.supporting_urls ?? [])])
  return {
    title: clip(input.title ?? "", 60),
    summary: (input.summary ?? "").trim(),
    debate: (input.debate ?? "").trim(),
    whyToday: clip(input.why_today ?? input.whyToday ?? "", 120),
    // Material only — never assigned to a host. See spec 06.
    pro: clip(input.pro_angle ?? input.pro ?? "", 120),
    con: clip(input.con_angle ?? input.con ?? "", 120),
    engagement: (input.engagement ?? "").trim(),
    storyScore: numberOr(input.story_score ?? input.score, 0),
    debateWorthiness: numberOr(input.debate_worthiness, numberOr(input.story_score ?? input.score, 0)),
    estMinutes: numberOr(input.est_minutes, 1.5),
    urls,
  }
}

function shortDate(date: string): string {
  const [year, month, day] = date.split("-").map(Number)
  return new Intl.DateTimeFormat("en-US", {
    month: "short",
    day: "numeric",
    year: "numeric",
    timeZone: "UTC",
  }).format(new Date(Date.UTC(year || 2026, (month || 1) - 1, day || 1)))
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

function numberOr(value: number | undefined, fallback: number): number {
  return typeof value === "number" && Number.isFinite(value) ? value : fallback
}

import { mkdir, readFile, rename, writeFile } from "node:fs/promises"
import path from "node:path"
import { normalizeUrl } from "@/lib/collectors/ai"
import { fetchHnAiStories } from "@/lib/collectors/hn"
import { fetchRssStories } from "@/lib/collectors/rss"
import { readImportedStories } from "@/lib/collectors/x"
import { dataDir } from "@/lib/paths"
import { mirrorStories } from "@/lib/supabase"
import { templateCard } from "@/lib/stories/briefs"
import { sampleStories } from "@/lib/stories/samples"
import type { RawStory, StoryCard, StoryFeed } from "@/lib/types"

const FRESH_MS = 30 * 60 * 1000

export async function getStoryFeed(options?: { refresh?: boolean }): Promise<StoryFeed> {
  const warnings: string[] = []
  const imported = await readImportedStories()
  const cache = await readCache()
  const fresh = cache && Date.now() - Date.parse(cache.fetchedAt) < FRESH_MS
  let live: RawStory[] = []
  let fetchedAt = cache?.fetchedAt ?? null

  if (!options?.refresh && fresh && cache) {
    live = cache.stories
  } else {
    const [hn, rss] = await Promise.all([
      fetchHnAiStories().catch((error: unknown) => {
        warnings.push(`Hacker News: ${message(error)}`)
        return [] as RawStory[]
      }),
      fetchRssStories().catch((error: unknown) => {
        warnings.push(`RSS: ${message(error)}`)
        return [] as RawStory[]
      }),
    ])
    live = dedupeRaw([...hn, ...rss])
    if (live.length) {
      fetchedAt = new Date().toISOString()
      await writeCache(live, fetchedAt)
    } else if (cache?.stories.length) {
      live = cache.stories
      warnings.push("Live sources were quiet, so this is the last saved pull.")
    }
  }

  const collected = dedupeCards([...live.map(templateCard), ...imported.map(templateCard)])
  const liveCount = collected.length
  let stories = collected.slice(0, 8)
  if (stories.length < 5) {
    const fillers = sampleStories.filter((sample) => !stories.some((story) => normalizeUrl(story.url) === normalizeUrl(sample.url)))
    stories = [...stories, ...fillers].slice(0, 6)
    warnings.push(
      liveCount
        ? `Live sources returned ${liveCount} AI ${liveCount === 1 ? "story" : "stories"}. Sample cards fill the rest of the desk.`
        : "Live sources did not return a full desk. These cards are editorial stand-ins, and the collector is ready when the network is.",
    )
  }

  void mirrorStories(stories)
  return {
    stories,
    fetchedAt,
    liveCount,
    warnings,
  }
}

async function readCache(): Promise<{ fetchedAt: string; stories: RawStory[] } | null> {
  try {
    const parsed = JSON.parse(await readFile(cachePath(), "utf8")) as {
      fetchedAt?: string
      stories?: RawStory[]
    }
    if (!parsed.fetchedAt || !Array.isArray(parsed.stories)) return null
    return { fetchedAt: parsed.fetchedAt, stories: parsed.stories }
  } catch {
    return null
  }
}

async function writeCache(stories: RawStory[], fetchedAt: string): Promise<void> {
  const file = cachePath()
  await mkdir(path.dirname(file), { recursive: true })
  const tmp = `${file}.${process.pid}.tmp`
  const payload = { fetchedAt, stories }
  await writeFile(tmp, JSON.stringify(payload))
  await rename(tmp, file)
}

function cachePath(): string {
  return path.join(dataDir(), "feed.json")
}

function dedupeRaw(stories: RawStory[]): RawStory[] {
  const seen = new Set<string>()
  const result: RawStory[] = []
  for (const story of stories) {
    const key = normalizeUrl(story.url) || story.title.toLowerCase()
    if (seen.has(key)) continue
    seen.add(key)
    result.push(story)
  }
  return result.sort((a, b) => (b.points ?? 0) - (a.points ?? 0))
}

function dedupeCards(stories: StoryCard[]): StoryCard[] {
  const seen = new Set<string>()
  const result: StoryCard[] = []
  for (const story of stories) {
    const key = normalizeUrl(story.url) || story.title.toLowerCase()
    if (seen.has(key)) continue
    seen.add(key)
    result.push(story)
  }
  return result
}

function message(error: unknown): string {
  return error instanceof Error ? error.message : "request failed"
}

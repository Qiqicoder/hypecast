import { isAiRelated } from "@/lib/collectors/ai"
import type { RawStory } from "@/lib/types"

interface HnItem {
  id?: number
  type?: string
  title?: string
  url?: string
  text?: string
  score?: number
  by?: string
}

const HN_API = "https://hacker-news.firebaseio.com/v0"

/**
 * Hacker News collector.
 * hacker-podcast scrapes the daily front page. HypeCast uses the public
 * Firebase API and keeps only stories that read as AI news.
 */
export async function fetchHnAiStories(limit = 8): Promise<RawStory[]> {
  const response = await fetch(`${HN_API}/topstories.json`, {
    signal: AbortSignal.timeout(8_000),
    headers: { accept: "application/json", "user-agent": "HypeCast/0.1" },
  })
  if (!response.ok) throw new Error(`Hacker News returned ${response.status}.`)
  const ids = (await response.json()) as number[]
  const slice = ids.slice(0, 40)
  const items = await Promise.all(slice.map((id) => fetchItem(id)))
  const stories: RawStory[] = []
  for (const item of items) {
    if (!item?.id || item.type !== "story" || !item.title) continue
    const text = stripHtml(item.text || "")
    const url = item.url || `https://news.ycombinator.com/item?id=${item.id}`
    if (!isAiRelated(item.title, text, url)) continue
    stories.push({
      id: `hn-${item.id}`,
      source: "hn",
      title: item.title.trim(),
      url,
      discussionUrl: `https://news.ycombinator.com/item?id=${item.id}`,
      text,
      points: item.score,
      author: item.by,
    })
    if (stories.length >= limit) break
  }
  return stories
}

async function fetchItem(id: number): Promise<HnItem | null> {
  try {
    const response = await fetch(`${HN_API}/item/${id}.json`, {
      signal: AbortSignal.timeout(8_000),
      headers: { accept: "application/json", "user-agent": "HypeCast/0.1" },
    })
    if (!response.ok) return null
    return (await response.json()) as HnItem
  } catch {
    return null
  }
}

function stripHtml(value: string): string {
  return value
    .replace(/<[^>]+>/g, " ")
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&#39;|&apos;/g, "'")
    .replace(/\s+/g, " ")
    .trim()
}

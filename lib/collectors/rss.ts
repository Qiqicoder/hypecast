import { XMLParser } from "fast-xml-parser"
import { isAiRelated } from "@/lib/collectors/ai"
import type { RawStory } from "@/lib/types"

export const DEFAULT_RSS_FEEDS = [
  "https://hnrss.org/newest?q=AI&points=20",
  "https://hnrss.org/newest?q=LLM&points=15",
]

interface RssItem {
  title?: string
  link?: string | { "#text"?: string; "@_href"?: string }
  description?: string
  summary?: string
  content?: string
  guid?: string | { "#text"?: string }
  author?: string | { name?: string }
  "dc:creator"?: string
}

export function parseFeed(xml: string, feedUrl: string): RawStory[] {
  const parser = new XMLParser({ ignoreAttributes: false, attributeNamePrefix: "@_" })
  const doc = parser.parse(xml) as Record<string, unknown>
  const channel = asRecord(doc.rss)?.channel ?? asRecord(doc.feed)
  const record = asRecord(channel)
  if (!record) return []
  const rawItems = record.item ?? record.entry ?? []
  const items = Array.isArray(rawItems) ? rawItems : [rawItems]
  const stories: RawStory[] = []
  for (const item of items) {
    const entry = asRecord(item) as RssItem | null
    if (!entry?.title) continue
    const title = stripHtml(String(entry.title))
    const url = linkOf(entry.link) || feedUrl
    const text = stripHtml(String(entry.description || entry.summary || entry.content || ""))
    if (!isAiRelated(title, text, url)) continue
    const guid = typeof entry.guid === "string" ? entry.guid : entry.guid?.["#text"]
    stories.push({
      id: `rss-${hashId(guid || `${title}|${url}`)}`,
      source: "rss",
      title,
      url,
      text: text.slice(0, 1_200),
      author: authorOf(entry),
    })
  }
  return stories
}

export async function fetchRssStories(feeds = DEFAULT_RSS_FEEDS): Promise<RawStory[]> {
  const errors: string[] = []
  const batches = await Promise.all(
    feeds.map(async (feed) => {
      try {
        const response = await fetch(feed, {
          signal: AbortSignal.timeout(8_000),
          headers: {
            accept: "application/rss+xml, application/atom+xml, text/xml",
            "user-agent": "HypeCast/0.1",
          },
        })
        if (!response.ok) throw new Error(`${feed} returned ${response.status}.`)
        return parseFeed(await response.text(), feed)
      } catch (error) {
        errors.push(error instanceof Error ? error.message : "RSS request failed")
        return [] as RawStory[]
      }
    }),
  )
  const stories = batches.flat()
  if (!stories.length && errors.length) throw new Error(errors[0])
  return stories
}

function linkOf(link: RssItem["link"]): string {
  if (!link) return ""
  if (typeof link === "string") return link.trim()
  return (link["@_href"] || link["#text"] || "").trim()
}

function authorOf(entry: RssItem): string | undefined {
  if (typeof entry.author === "string") return entry.author
  if (entry.author && typeof entry.author === "object" && entry.author.name) return entry.author.name
  if (entry["dc:creator"]) return entry["dc:creator"]
  return undefined
}

function asRecord(value: unknown): Record<string, unknown> | null {
  if (!value || typeof value !== "object" || Array.isArray(value)) return null
  return value as Record<string, unknown>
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

function hashId(value: string): string {
  let hash = 0
  for (const char of value) hash = (hash * 31 + char.charCodeAt(0)) >>> 0
  return hash.toString(16)
}

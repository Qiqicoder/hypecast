import { mkdir, readFile, rename, writeFile } from "node:fs/promises"
import path from "node:path"
import { dataDir } from "@/lib/paths"
import type { RawStory } from "@/lib/types"

/**
 * X (Twitter) source.
 * Agent-Reach, or any local collector, posts JSON here. This module does not
 * scrape X. It only accepts an import and serves those stories back.
 */
export interface XImportStory {
  id?: string
  title: string
  text?: string
  url?: string
  author?: string
}

export async function readImportedStories(): Promise<RawStory[]> {
  try {
    const raw = await readFile(importPath(), "utf8")
    const parsed = JSON.parse(raw) as RawStory[]
    return Array.isArray(parsed) ? parsed : []
  } catch {
    return []
  }
}

export async function ingestXStories(stories: XImportStory[]): Promise<RawStory[]> {
  const incoming = stories.map(normalizeXStory)
  const existing = await readImportedStories()
  const merged = dedupe([...incoming, ...existing]).slice(0, 40)
  await writeImports(merged)
  return incoming
}

function normalizeXStory(story: XImportStory): RawStory {
  const title = story.title.trim()
  if (!title) throw new Error("Each imported story needs a title.")
  const id = (story.id?.trim() || `x-${hashId(title)}`).replace(/[^\w-]/g, "").slice(0, 80)
  const url = story.url?.trim() || `https://x.com/search?q=${encodeURIComponent(title)}`
  return {
    id: id.startsWith("x-") ? id : `x-${id}`,
    source: "x",
    title,
    url,
    text: story.text?.trim().slice(0, 4_000),
    author: story.author?.trim() || undefined,
  }
}

async function writeImports(stories: RawStory[]): Promise<void> {
  const file = importPath()
  await mkdir(path.dirname(file), { recursive: true })
  const tmp = `${file}.${process.pid}.tmp`
  await writeFile(tmp, JSON.stringify(stories))
  await rename(tmp, file)
}

function importPath(): string {
  return path.join(dataDir(), "x-imports.json")
}

function dedupe(stories: RawStory[]): RawStory[] {
  const seen = new Set<string>()
  const result: RawStory[] = []
  for (const story of stories) {
    if (seen.has(story.id)) continue
    seen.add(story.id)
    result.push(story)
  }
  return result
}

function hashId(value: string): string {
  let hash = 0
  for (const char of value) hash = (hash * 31 + char.charCodeAt(0)) >>> 0
  return hash.toString(16)
}

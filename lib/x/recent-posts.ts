import { mkdir, readFile, rename, writeFile } from "node:fs/promises"
import path from "node:path"
import { dataDir } from "@/lib/paths"

const WINDOW_MS = 24 * 60 * 60 * 1000

interface RecentPost {
  text: string
  postedAt: string
}

/** Exact-text duplicate check over a 24h file-backed log. Best-effort on serverless. */
export async function isDuplicatePost(text: string, now: Date = new Date()): Promise<boolean> {
  const recent = await loadRecent(now)
  return recent.some((post) => post.text === text)
}

export async function recordPostedText(text: string, now: Date = new Date()): Promise<void> {
  const recent = await loadRecent(now)
  recent.push({ text, postedAt: now.toISOString() })
  await saveRecent(recent)
}

async function loadRecent(now: Date): Promise<RecentPost[]> {
  const cutoff = now.getTime() - WINDOW_MS
  try {
    const parsed = JSON.parse(await readFile(recentPath(), "utf8")) as RecentPost[]
    if (!Array.isArray(parsed)) return []
    return parsed.filter((post) => post && typeof post.text === "string" && Date.parse(post.postedAt) >= cutoff)
  } catch {
    return []
  }
}

async function saveRecent(posts: RecentPost[]): Promise<void> {
  const file = recentPath()
  await mkdir(path.dirname(file), { recursive: true })
  const tmp = `${file}.${process.pid}.tmp`
  await writeFile(tmp, JSON.stringify(posts))
  await rename(tmp, file)
}

function recentPath(): string {
  return path.join(dataDir(), "x-recent-posts.json")
}

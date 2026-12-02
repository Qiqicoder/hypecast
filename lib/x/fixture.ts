import { readFileSync } from "node:fs"
import path from "node:path"
import type { XPost, XReferencedTweet, XUser } from "@/lib/x/types"

interface FixtureUser {
  id: string
  username: string
  name?: string
  createdAt?: string
  createdAtOffsetDays?: number
  profileImageUrl?: string
}

interface FixturePost {
  id: string
  authorId: string
  conversationId: string
  text: string
  dayOffset: number
  hourUTC: number
  referencedTweets?: XReferencedTweet[]
}

interface FixtureFile {
  botUserId: string
  users: FixtureUser[]
  mentions: FixturePost[]
  posts: Record<string, FixturePost>
  replies: Record<string, FixturePost[]>
}

export interface ResolvedFixture {
  botUserId: string
  mentions: XPost[]
  posts: Map<string, XPost>
  replies: Map<string, XPost[]>
  users: Map<string, XUser>
}

let cachedFile: FixtureFile | null = null

function loadFile(): FixtureFile {
  if (cachedFile) return cachedFile
  const file = path.join(process.cwd(), "lib", "x", "fixtures", "mentions.json")
  cachedFile = JSON.parse(readFileSync(file, "utf8")) as FixtureFile
  return cachedFile
}

export function postUrl(id: string): string {
  return `https://x.com/i/web/status/${id}`
}

export function resolveFixture(now: Date): ResolvedFixture {
  const file = loadFile()
  const users = new Map<string, XUser>()
  for (const user of file.users) {
    const createdAt =
      user.createdAt ??
      new Date(now.getTime() + (user.createdAtOffsetDays ?? 0) * 24 * 60 * 60 * 1000).toISOString()
    users.set(user.id, {
      id: user.id,
      username: user.username,
      name: user.name,
      createdAt,
      profileImageUrl: user.profileImageUrl,
    })
  }
  const toPost = (raw: FixturePost): XPost => {
    const createdAt = utcAt(now, raw.dayOffset, raw.hourUTC)
    const author = users.get(raw.authorId)
    return {
      id: raw.id,
      text: raw.text,
      authorId: raw.authorId,
      conversationId: raw.conversationId,
      createdAt,
      referencedTweets: raw.referencedTweets,
      author,
    }
  }
  const posts = new Map<string, XPost>()
  for (const raw of Object.values(file.posts)) posts.set(raw.id, toPost(raw))
  const replies = new Map<string, XPost[]>()
  for (const [conversationId, list] of Object.entries(file.replies)) {
    replies.set(
      conversationId,
      list.filter((post) => !post.referencedTweets?.some((ref) => ref.type === "retweeted")).map(toPost),
    )
  }
  return {
    botUserId: file.botUserId,
    mentions: file.mentions.map(toPost),
    posts,
    replies,
    users,
  }
}

function utcAt(now: Date, dayOffset: number, hourUTC: number): string {
  return new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate() + dayOffset, hourUTC, 0, 0)).toISOString()
}

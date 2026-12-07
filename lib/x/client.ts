import { xApiBase } from "@/lib/x/api"
import { articleSourceText, type RawArticle } from "@/lib/x/article"
import { postUrl, resolveFixture } from "@/lib/x/fixture"
import { postUserReply } from "@/lib/x/oauth"
import type { MentionsPage, XClient, XPost, XReferencedTweet, XReply, XUser } from "@/lib/x/types"

const TWEET_FIELDS = "conversation_id,author_id,referenced_tweets,created_at,article"
const USER_FIELDS = "created_at,profile_image_url,protected"
const EXPANSIONS = "author_id"

export function xMockEnabled(): boolean {
  if (process.env.X_MOCK === "1") return true
  if (process.env.X_MOCK === "0") return false
  return !process.env.X_BEARER_TOKEN?.trim()
}

export function createXClient(now = new Date()): XClient {
  if (xMockEnabled()) return new MockXClient(now)
  return new LiveXClient()
}

export class MockXClient implements XClient {
  readonly replies: XReply[] = []
  private billed = 0
  private readonly fixture: ReturnType<typeof resolveFixture>

  constructor(now = new Date()) {
    this.fixture = resolveFixture(now)
  }

  async getMentions(sinceId?: string): Promise<MentionsPage> {
    const posts = this.fixture.mentions
      .filter((post) => (sinceId ? BigInt(post.id) > BigInt(sinceId) : true))
      .sort((a, b) => (BigInt(a.id) < BigInt(b.id) ? -1 : 1))
    const newestId = posts.length ? posts[posts.length - 1]!.id : sinceId
    return { posts, users: [...this.fixture.users.values()], newestId }
  }

  async getPost(id: string): Promise<XPost | null> {
    const post = this.fixture.posts.get(id) ?? null
    if (post) this.billed += 1
    return post
  }

  async searchConversation(conversationId: string, max = 10): Promise<XPost[]> {
    const found = (this.fixture.replies.get(conversationId) ?? []).slice(0, max)
    this.billed += found.length
    return found
  }

  drainBilledPosts(): number {
    const count = this.billed
    this.billed = 0
    return count
  }

  async replyTo(postId: string, text: string): Promise<XReply> {
    const reply = { id: `reply-${postId}-${this.replies.length + 1}`, inReplyTo: postId, text }
    this.replies.push(reply)
    return reply
  }
}

interface RawTweet {
  id: string
  text: string
  author_id: string
  conversation_id?: string
  created_at?: string
  referenced_tweets?: XReferencedTweet[]
  article?: RawArticle
}

interface RawUser {
  id: string
  username: string
  name?: string
  created_at?: string
  profile_image_url?: string
  protected?: boolean
}

/** Mentions timeline is billed per post returned. The 1-minute cron (3 passes / 45s dwell) almost always sees 0–few new mentions when since_id is set. Page size 10 (endpoint min 5, max 100); still paginate on a burst so older mentions in the window are not skipped when since_id advances to the newest id. */
export const MENTIONS_PAGE_SIZE = 10
export const MENTIONS_MAX_PAGES = 3

class LiveXClient implements XClient {
  private billed = 0

  drainBilledPosts(): number {
    const count = this.billed
    this.billed = 0
    return count
  }

  async getMentions(sinceId?: string): Promise<MentionsPage> {
    const botId = process.env.X_BOT_USER_ID?.trim()
    if (!botId) throw new Error("X_BOT_USER_ID is not set.")
    const posts: XPost[] = []
    const users = new Map<string, XUser>()
    let newestId = sinceId
    let token: string | undefined
    for (let page = 0; page < MENTIONS_MAX_PAGES; page += 1) {
      const url = new URL(`${xApiBase()}/2/users/${botId}/mentions`)
      url.searchParams.set("tweet.fields", TWEET_FIELDS)
      url.searchParams.set("expansions", EXPANSIONS)
      url.searchParams.set("user.fields", USER_FIELDS)
      url.searchParams.set("max_results", String(MENTIONS_PAGE_SIZE))
      if (sinceId) url.searchParams.set("since_id", sinceId)
      if (token) url.searchParams.set("pagination_token", token)
      const payload = await xGet(url)
      const mapped = mapTweetPage(payload)
      posts.push(...mapped.posts)
      for (const user of mapped.users) users.set(user.id, user)
      if (payload.meta?.newest_id && (!newestId || BigInt(payload.meta.newest_id) > BigInt(newestId))) {
        newestId = payload.meta.newest_id
      }
      token = payload.meta?.next_token
      if (!token) break
    }
    posts.sort((a, b) => (BigInt(a.id) < BigInt(b.id) ? -1 : 1))
    return { posts, users: [...users.values()], newestId }
  }

  async getPost(id: string): Promise<XPost | null> {
    const url = new URL(`${xApiBase()}/2/tweets/${id}`)
    url.searchParams.set("tweet.fields", TWEET_FIELDS)
    url.searchParams.set("expansions", EXPANSIONS)
    url.searchParams.set("user.fields", USER_FIELDS)
    const response = await fetch(url, { headers: bearerHeaders(), signal: AbortSignal.timeout(15_000) })
    if (response.status === 404) return null
    if (!response.ok) throw new Error(`X post ${id} failed (${response.status}).`)
    const payload = (await response.json()) as TweetPayload
    const post = mapTweetPage(payload).posts[0] ?? null
    if (post) this.billed += 1
    return post
  }

  async searchConversation(conversationId: string, max = 10): Promise<XPost[]> {
    const url = new URL(`${xApiBase()}/2/tweets/search/recent`)
    url.searchParams.set("query", `conversation_id:${conversationId} -is:retweet`)
    url.searchParams.set("max_results", String(Math.min(10, Math.max(10, max))))
    url.searchParams.set("tweet.fields", TWEET_FIELDS)
    url.searchParams.set("expansions", EXPANSIONS)
    url.searchParams.set("user.fields", USER_FIELDS)
    const payload = await xGet(url)
    const page = mapTweetPage(payload)
    // Billed for every post the search returned, including the root and anything we drop below.
    this.billed += page.posts.length
    return page.posts.filter((post) => post.id !== conversationId)
      .slice(0, max)
  }

  async replyTo(postId: string, text: string): Promise<XReply> {
    return postUserReply(postId, text)
  }
}

interface TweetPayload {
  data?: RawTweet | RawTweet[]
  includes?: { users?: RawUser[] }
  meta?: { newest_id?: string; next_token?: string }
}

function bearerHeaders(): HeadersInit {
  const token = process.env.X_BEARER_TOKEN?.trim()
  if (!token) throw new Error("X_BEARER_TOKEN is not set.")
  return { Authorization: `Bearer ${token}` }
}

async function xGet(url: URL): Promise<TweetPayload> {
  const response = await fetch(url, { headers: bearerHeaders(), signal: AbortSignal.timeout(15_000) })
  if (!response.ok) {
    const detail = (await response.text()).slice(0, 240)
    throw new Error(`X read failed (${response.status}). ${detail}`)
  }
  return (await response.json()) as TweetPayload
}

function mapTweetPage(payload: TweetPayload): { posts: XPost[]; users: XUser[] } {
  const users = (payload.includes?.users ?? []).map(mapUser)
  const byId = new Map(users.map((user) => [user.id, user]))
  const raw = payload.data ? (Array.isArray(payload.data) ? payload.data : [payload.data]) : []
  const posts = raw.map((tweet) => mapTweet(tweet, byId.get(tweet.author_id)))
  return { posts, users }
}

function mapUser(user: RawUser): XUser {
  return {
    id: user.id,
    username: user.username,
    name: user.name,
    createdAt: user.created_at,
    profileImageUrl: user.profile_image_url,
    protected: user.protected,
  }
}

function mapTweet(tweet: RawTweet, author?: XUser): XPost {
  return {
    id: tweet.id,
    // X Article posts carry only a link in `text`; the article title and body are the real content.
    text: articleSourceText(tweet.article) ?? tweet.text,
    authorId: tweet.author_id,
    conversationId: tweet.conversation_id ?? tweet.id,
    createdAt: tweet.created_at ?? new Date().toISOString(),
    referencedTweets: tweet.referenced_tweets,
    author,
    visibility: author?.protected ? "protected" : undefined,
  }
}

export { postUrl }

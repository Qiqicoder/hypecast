import { postUrl, resolveFixture } from "@/lib/x/fixture"
import { buildOAuthAuthorization, userContextCredentials } from "@/lib/x/oauth"
import type { MentionsPage, XClient, XPost, XReferencedTweet, XReply, XUser } from "@/lib/x/types"

const TWEET_FIELDS = "conversation_id,author_id,referenced_tweets,created_at"
const USER_FIELDS = "created_at,profile_image_url"
const EXPANSIONS = "author_id"

export function xMockEnabled(): boolean {
  if (process.env.X_MOCK === "1") return true
  if (process.env.X_MOCK === "0") return false
  return !process.env.X_BEARER_TOKEN?.trim()
}

export function xApiBase(): string {
  return (process.env.X_API_BASE_URL?.trim() || "https://api.x.com").replace(/\/$/, "")
}

export function createXClient(now = new Date()): XClient {
  if (xMockEnabled()) return new MockXClient(now)
  return new LiveXClient()
}

export class MockXClient implements XClient {
  readonly replies: XReply[] = []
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
    return this.fixture.posts.get(id) ?? null
  }

  async searchConversation(conversationId: string, max = 10): Promise<XPost[]> {
    return (this.fixture.replies.get(conversationId) ?? []).slice(0, max)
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
}

interface RawUser {
  id: string
  username: string
  name?: string
  created_at?: string
  profile_image_url?: string
}

class LiveXClient implements XClient {
  async getMentions(sinceId?: string): Promise<MentionsPage> {
    const botId = process.env.X_BOT_USER_ID?.trim()
    if (!botId) throw new Error("X_BOT_USER_ID is not set.")
    const posts: XPost[] = []
    const users = new Map<string, XUser>()
    let newestId = sinceId
    let token: string | undefined
    for (let page = 0; page < 3; page += 1) {
      const url = new URL(`${xApiBase()}/2/users/${botId}/mentions`)
      url.searchParams.set("tweet.fields", TWEET_FIELDS)
      url.searchParams.set("expansions", EXPANSIONS)
      url.searchParams.set("user.fields", USER_FIELDS)
      url.searchParams.set("max_results", "100")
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
    return mapTweetPage(payload).posts[0] ?? null
  }

  async searchConversation(conversationId: string, max = 10): Promise<XPost[]> {
    const url = new URL(`${xApiBase()}/2/tweets/search/recent`)
    url.searchParams.set("query", `conversation_id:${conversationId} -is:retweet`)
    url.searchParams.set("max_results", String(Math.min(10, Math.max(10, max))))
    url.searchParams.set("tweet.fields", TWEET_FIELDS)
    url.searchParams.set("expansions", EXPANSIONS)
    url.searchParams.set("user.fields", USER_FIELDS)
    const payload = await xGet(url)
    return mapTweetPage(payload)
      .posts.filter((post) => post.id !== conversationId)
      .slice(0, max)
  }

  async replyTo(postId: string, text: string): Promise<XReply> {
    const credentials = userContextCredentials()
    if (!credentials) throw new Error("X user-context keys are not set (X_API_KEY, X_API_SECRET, X_ACCESS_TOKEN, X_ACCESS_SECRET).")
    const endpoint = `${xApiBase()}/2/tweets`
    const response = await fetch(endpoint, {
      method: "POST",
      headers: {
        Authorization: buildOAuthAuthorization("POST", endpoint, credentials),
        "Content-Type": "application/json",
      },
      body: JSON.stringify({ text, reply: { in_reply_to_tweet_id: postId } }),
      signal: AbortSignal.timeout(15_000),
    })
    if (!response.ok) {
      const detail = (await response.text()).slice(0, 240)
      throw new Error(`X reply failed (${response.status}). ${detail}`)
    }
    const payload = (await response.json()) as { data?: { id?: string } }
    return { id: payload.data?.id ?? `reply-${postId}`, inReplyTo: postId, text }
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
  }
}

function mapTweet(tweet: RawTweet, author?: XUser): XPost {
  return {
    id: tweet.id,
    text: tweet.text,
    authorId: tweet.author_id,
    conversationId: tweet.conversation_id ?? tweet.id,
    createdAt: tweet.created_at ?? new Date().toISOString(),
    referencedTweets: tweet.referenced_tweets,
    author,
  }
}

export { postUrl }

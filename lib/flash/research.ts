/**
 * Research before writing (Ziying, 2026-12-04 1:20 PM PT): a take or mix should read more than the
 * root post's first 280 characters. For each story we gather:
 *   - the full post text (note_tweet) and any quoted post,
 *   - image descriptions (Gemini vision) for photos, and the preview frame of a video,
 *   - the linked article's main text (simple fetch with a timeout; never x.com links),
 *   - the top ~8 replies in the conversation, ranked by likes,
 *   - ~5 related recent posts on the topic (one search built from key entities).
 * X reads are bounded: at most RESEARCH_MAX_X_CALLS_PER_STORY calls per story (default 3) and
 * RESEARCH_MAX_X_CALLS_PER_JOB per job (default 5). Search calls request only the posts we may
 * keep (X recent search min max_results is 10). Every item gets a source id (S1, S1-R2, ...)
 * that the script cites, and everything used lands in the episode Sources list.
 */
import rawFormat from "@/config/podcast-format.json"
import { xApiBase } from "@/lib/x/api"
import { fetchArticle } from "@/lib/fetch-article"
import { articleSourceText, type RawArticle } from "@/lib/x/article"
import { geminiScriptModelList } from "@/lib/config"
import { intEnv } from "@/lib/flash/limits"

export type SourceKind = "post" | "quoted" | "reply" | "related" | "article" | "image"

export interface ResearchSource {
  /** Stable id used in the script prompt, e.g. "S1", "S1-Q", "S1-R3", "S1-X2", "S1-A", "S1-IMG". */
  sid: string
  kind: SourceKind
  url: string
  author?: string
  text: string
  likes?: number
  postId?: string
  /** The post is an X Article: its text is the article title and body, the primary source for the story. */
  xArticle?: boolean
}

export interface StoryResearch {
  storyIndex: number
  postId: string
  url: string
  author: string
  sources: ResearchSource[]
  xCalls: number
  xPostsRead: number
  visionCalls: number
  articleFetches: number
}

export interface JobResearch {
  stories: StoryResearch[]
  xCalls: number
  xPostsRead: number
  visionCalls: number
  articleFetches: number
}

export interface EpisodeSource {
  sid: string
  kind: SourceKind
  url: string
  label: string
}

const researchDefaults = rawFormat.research

export function researchMaxCallsPerStory(): number {
  return Math.max(1, intEnv("RESEARCH_MAX_X_CALLS_PER_STORY", researchDefaults.maxXCallsPerStory))
}
export function researchMaxCallsPerJob(): number {
  return Math.max(1, intEnv("RESEARCH_MAX_X_CALLS_PER_JOB", researchDefaults.maxXCallsPerJob))
}
export function researchTopReplies(): number {
  return Math.max(1, intEnv("RESEARCH_TOP_REPLIES", researchDefaults.topReplies))
}
export function researchRelatedPosts(): number {
  return Math.max(1, intEnv("RESEARCH_RELATED_POSTS", researchDefaults.relatedPosts))
}
/** @deprecated use researchTopReplies() */
export const RESEARCH_TOP_REPLIES = 8
/** @deprecated use researchRelatedPosts() */
export const RESEARCH_RELATED = 5

/** X GET /2/tweets/search/recent requires max_results in 10–100. Request only what we may keep. */
export const X_SEARCH_MIN_RESULTS = 10
export const X_SEARCH_MAX_RESULTS = 100

export function searchMaxResults(wanted: number): number {
  return Math.min(X_SEARCH_MAX_RESULTS, Math.max(X_SEARCH_MIN_RESULTS, wanted))
}

/** Per-call timeouts and the overall research budget (Ziying: mention → ready < 10 min, target < 5). */
export const X_CALL_TIMEOUT_MS = 10_000
export function researchBudgetMs(): number {
  return Math.max(5_000, intEnv("RESEARCH_BUDGET_MS", 45_000))
}

/** Resolves when `promise` settles or when `ms` elapse (whichever first). Late results are ignored. */
export function withDeadline<T>(promise: Promise<T>, ms: number): Promise<T | undefined> {
  let timer: ReturnType<typeof setTimeout> | undefined
  const deadline = new Promise<undefined>((resolve) => {
    timer = setTimeout(() => resolve(undefined), Math.max(0, ms))
  })
  return Promise.race([promise.catch(() => undefined), deadline]).finally(() => {
    if (timer) clearTimeout(timer)
  })
}

/* ---------------- X reads ---------------- */

interface RawTweet {
  id: string
  text: string
  author_id?: string
  conversation_id?: string
  created_at?: string
  note_tweet?: { text?: string; entities?: RawEntities }
  article?: RawArticle
  entities?: RawEntities
  attachments?: { media_keys?: string[] }
  referenced_tweets?: Array<{ type: string; id: string }>
  public_metrics?: { like_count?: number; reply_count?: number; retweet_count?: number }
}
interface RawEntities {
  urls?: Array<{ url: string; expanded_url?: string; display_url?: string; media_key?: string }>
}
interface RawMedia {
  media_key: string
  type: string
  url?: string
  preview_image_url?: string
  alt_text?: string
}
interface RawUser {
  id: string
  username: string
}
interface TweetPayload {
  data?: RawTweet | RawTweet[]
  includes?: { users?: RawUser[]; tweets?: RawTweet[]; media?: RawMedia[] }
  meta?: { result_count?: number }
}

export interface ResearchPost {
  id: string
  text: string
  author: string
  conversationId: string
  likes: number
  urls: Array<{ expanded: string; mediaKey?: string }>
  media: Array<{ type: string; imageUrl: string | null; alt?: string }>
  quoted: ResearchPost | null
  /** True when the post is an X Article (text = article title + body). */
  xArticle?: boolean
}

const TWEET_FIELDS = "conversation_id,author_id,referenced_tweets,created_at,note_tweet,entities,attachments,public_metrics,article"
const EXPANSIONS = "author_id,attachments.media_keys,referenced_tweets.id,referenced_tweets.id.author_id"
const MEDIA_FIELDS = "url,type,alt_text,preview_image_url"

function bearerHeaders(): HeadersInit {
  const token = process.env.X_BEARER_TOKEN?.trim()
  if (!token) throw new Error("X_BEARER_TOKEN is not set.")
  return { Authorization: `Bearer ${token}` }
}

export interface ResearchDeps {
  fetchImpl?: typeof fetch
  /** Describe an image (Gemini vision). Returns null on failure. */
  describeImage?: (imageUrl: string) => Promise<string | null>
  /** Fetch an article's main text. Returns null on failure. */
  fetchArticleText?: (url: string) => Promise<{ title: string; text: string; url: string } | null>
  mock?: boolean
}

function fullText(tweet: RawTweet): string {
  const article = articleSourceText(tweet.article)
  if (article) return article
  return (tweet.note_tweet?.text?.trim() || tweet.text || "").trim()
}

function entitiesOf(tweet: RawTweet): RawEntities {
  const merged: RawEntities = { urls: [...(tweet.entities?.urls ?? [])] }
  for (const u of tweet.note_tweet?.entities?.urls ?? []) {
    if (!merged.urls!.some((e) => e.url === u.url)) merged.urls!.push(u)
  }
  return merged
}

function mapResearchPost(tweet: RawTweet, payload: TweetPayload): ResearchPost {
  const users = new Map((payload.includes?.users ?? []).map((u) => [u.id, u.username]))
  const mediaByKey = new Map((payload.includes?.media ?? []).map((m) => [m.media_key, m]))
  const media = (tweet.attachments?.media_keys ?? [])
    .map((key) => mediaByKey.get(key))
    .filter((m): m is RawMedia => Boolean(m))
    .map((m) => ({
      type: m.type,
      imageUrl: m.type === "photo" ? (m.url ?? null) : (m.preview_image_url ?? null),
      alt: m.alt_text,
    }))
  const quotedRef = tweet.referenced_tweets?.find((r) => r.type === "quoted")
  const quotedRaw = quotedRef ? (payload.includes?.tweets ?? []).find((t) => t.id === quotedRef.id) : undefined
  const quoted = quotedRaw
    ? mapResearchPost({ ...quotedRaw, referenced_tweets: undefined }, { includes: { users: payload.includes?.users, media: payload.includes?.media } })
    : null
  const urls = (entitiesOf(tweet).urls ?? [])
    .map((u) => ({ expanded: u.expanded_url ?? u.url, mediaKey: u.media_key }))
    .filter((u) => Boolean(u.expanded))
  return {
    id: tweet.id,
    text: fullText(tweet),
    author: users.get(tweet.author_id ?? "") ?? "unknown",
    conversationId: tweet.conversation_id ?? tweet.id,
    likes: tweet.public_metrics?.like_count ?? 0,
    urls,
    media,
    quoted,
    xArticle: Boolean(articleSourceText(tweet.article)),
  }
}

async function xJson(url: URL, fetchImpl: typeof fetch): Promise<TweetPayload | null> {
  const response = await fetchImpl(url, { headers: bearerHeaders(), signal: AbortSignal.timeout(X_CALL_TIMEOUT_MS) })
  if (response.status === 404) return null
  if (!response.ok) throw new Error(`X read failed (${response.status}).`)
  return (await response.json()) as TweetPayload
}

/** One call: several posts with note_tweet, media and quoted posts. */
export async function fetchResearchPosts(ids: string[], fetchImpl: typeof fetch = fetch): Promise<Map<string, ResearchPost>> {
  const out = new Map<string, ResearchPost>()
  if (!ids.length) return out
  const url = new URL(`${xApiBase()}/2/tweets`)
  url.searchParams.set("ids", ids.slice(0, 100).join(","))
  url.searchParams.set("tweet.fields", TWEET_FIELDS)
  url.searchParams.set("expansions", EXPANSIONS)
  url.searchParams.set("media.fields", MEDIA_FIELDS)
  url.searchParams.set("user.fields", "username,protected")
  const payload = await xJson(url, fetchImpl)
  const raw = payload?.data ? (Array.isArray(payload.data) ? payload.data : [payload.data]) : []
  for (const tweet of raw) out.set(tweet.id, mapResearchPost(tweet, payload!))
  return out
}

async function searchRecent(query: string, max: number, fetchImpl: typeof fetch, relevancy = false): Promise<ResearchPost[]> {
  const url = new URL(`${xApiBase()}/2/tweets/search/recent`)
  url.searchParams.set("query", query)
  url.searchParams.set("max_results", String(searchMaxResults(max)))
  url.searchParams.set("tweet.fields", TWEET_FIELDS)
  url.searchParams.set("expansions", "author_id")
  url.searchParams.set("user.fields", "username")
  if (relevancy) url.searchParams.set("sort_order", "relevancy")
  const payload = await xJson(url, fetchImpl)
  const raw = payload?.data ? (Array.isArray(payload.data) ? payload.data : [payload.data]) : []
  return raw.map((tweet) => mapResearchPost(tweet, payload!))
}

/* ---------------- helpers ---------------- */

const X_HOST = /(^|\.)(x|twitter)\.com$|(^|\.)pic\.(x|twitter)\.com$/i
const BOT_HANDLES = new Set(["hypecastai"])

export function externalArticleUrls(post: ResearchPost): string[] {
  const out: string[] = []
  for (const u of post.urls) {
    if (u.mediaKey) continue
    try {
      const parsed = new URL(u.expanded)
      if (X_HOST.test(parsed.hostname)) continue
      if (/\/(photo|video)\/\d+$/.test(parsed.pathname)) continue
      if (!out.includes(parsed.toString())) out.push(parsed.toString())
    } catch {
      // ignore bad urls
    }
  }
  return out
}

function isEnglish(text: string): boolean {
  const letters = [...text.replace(/https?:\/\/\S+/g, "").replace(/@\w+/g, "")].filter((c) => /\p{L}/u.test(c))
  if (!letters.length) return true
  return letters.filter((c) => /\p{Script=Latin}/u.test(c)).length / letters.length >= 0.7
}

/** Share of the story's key entities that appear in a candidate post. */
function entityOverlap(entities: string[], text: string): number {
  if (!entities.length) return 0
  const lower = text.toLowerCase()
  const hits = entities.filter((e) => lower.includes(e.toLowerCase())).length
  return hits / entities.length
}

function cleanText(text: string): string {
  return text
    .replace(/https?:\/\/t\.co\/\w+/g, "")
    .replace(/[ \t]+/g, " ")
    .replace(/\n{3,}/g, "\n\n")
    .trim()
}

/** Low-signal replies: empty, link-only, very short reactions, or the bot's own mentions. */
function isLowSignal(text: string): boolean {
  const clean = cleanText(text).replace(/@\w+/g, "").trim()
  if (clean.length < 25) return true
  const words = clean.split(/\s+/).filter((w) => /\p{L}/u.test(w))
  return words.length < 5
}

const STOP = new Set(
  "the a an and or but of to in on for with at by from is are was were be been it its this that these those as into about just now new has have had will would can could should more most than then there their they them we our you your i me my he she his her not no so if up out over after before all any some what which who whom whose how why when where also very one two says said via amp".split(
    " ",
  ),
)

/** Key entities for the related-post query: $cashtags, Capitalized names / product names, numbers with units. */
export function keyEntities(text: string, max = 4): string[] {
  const clean = cleanText(text).replace(/@\w+/g, " ")
  const found: Array<{ term: string; score: number }> = []
  const push = (term: string, score: number) => {
    const t = term.trim()
    if (t.length < 3) return
    if (STOP.has(t.toLowerCase())) return
    const existing = found.find((f) => f.term.toLowerCase() === t.toLowerCase())
    if (existing) existing.score += score
    else found.push({ term: t, score })
  }
  for (const m of clean.matchAll(/\$[A-Za-z]{2,10}\b/g)) push(m[0].slice(1), 5)
  // Multi-word capitalized phrases, e.g. "Gemini 4 Hydrogen", "Agent Arena", "Post-Quantum".
  for (const m of clean.matchAll(/\b([A-Z][\w.+-]*(?:\s+(?:[A-Z][\w.+-]*|\d+(?:\.\d+)?)){1,3})\b/g)) push(m[1]!, 3)
  for (const m of clean.matchAll(/\b([A-Z][a-zA-Z]{3,})\b/g)) push(m[1]!, 1)
  for (const m of clean.matchAll(/\b(bitcoin|ethereum|hyperliquid|openai|anthropic|gemini|claude|google)\b/gi)) push(m[1]!.toLowerCase(), 2)
  return found
    .sort((a, b) => b.score - a.score)
    .map((f) => f.term)
    .slice(0, max)
}

export function relatedQuery(text: string): string | null {
  const terms = keyEntities(text)
  if (!terms.length) return null
  const quoted = terms.map((t) => (/\s/.test(t) ? `"${t}"` : t))
  const core = quoted.length > 2 ? `(${quoted.slice(0, 3).join(" OR ")})` : quoted.join(" ")
  return `${core} lang:en -is:retweet`
}

function postUrlFor(author: string, id: string): string {
  return author && author !== "unknown" ? `https://x.com/${author}/status/${id}` : `https://x.com/i/web/status/${id}`
}

/* ---------------- vision + article ---------------- */

async function defaultDescribeImage(imageUrl: string): Promise<string | null> {
  const key = process.env.GEMINI_API_KEY?.trim()
  if (!key) return null
  const img = await fetch(imageUrl, { signal: AbortSignal.timeout(10_000) })
  if (!img.ok) return null
  const mime = img.headers.get("content-type")?.split(";")[0] || "image/jpeg"
  const bytes = Buffer.from(await img.arrayBuffer())
  if (bytes.byteLength > 6_000_000) return null
  const model = geminiScriptModelList()[0]
  const response = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`, {
    method: "POST",
    headers: { "Content-Type": "application/json", "x-goog-api-key": key },
    body: JSON.stringify({
      contents: [
        {
          role: "user",
          parts: [
            {
              text: "Describe this image from an X post for a podcast writer. If it is a chart or table, transcribe its title, axis labels and every row: names, numbers, units. If it is a screenshot of text, transcribe the text. Be factual; do not add interpretation. English, at most 180 words.",
            },
            { inline_data: { mime_type: mime, data: bytes.toString("base64") } },
          ],
        },
      ],
      generationConfig: { temperature: 0.1, maxOutputTokens: 600 },
    }),
    signal: AbortSignal.timeout(18_000),
  })
  if (!response.ok) return null
  const payload = (await response.json()) as { candidates?: Array<{ content?: { parts?: Array<{ text?: string }> } }> }
  const text = payload.candidates?.[0]?.content?.parts?.map((p) => p.text ?? "").join("").trim()
  return text || null
}

async function defaultArticle(url: string): Promise<{ title: string; text: string; url: string } | null> {
  try {
    const article = await Promise.race([
      fetchArticle(url),
      new Promise<never>((_, reject) => setTimeout(() => reject(new Error("article timeout")), 7_000)),
    ])
    return { title: article.title, text: article.text.slice(0, 4_000), url: article.url }
  } catch {
    return null
  }
}

/* ---------------- main ---------------- */

export interface StoryInput {
  postId: string
  url: string
  author: string
  /** Cached text (may be a truncated excerpt). */
  text: string
}

export async function researchStories(stories: StoryInput[], deps: ResearchDeps = {}): Promise<JobResearch> {
  const startedAt = Date.now()
  const budget = researchBudgetMs()
  const remaining = () => budget - (Date.now() - startedAt)
  const fetchImpl = deps.fetchImpl ?? fetch
  const describeImage = deps.describeImage ?? defaultDescribeImage
  const articleText = deps.fetchArticleText ?? defaultArticle
  const perStory = researchMaxCallsPerStory()
  const jobCap = researchMaxCallsPerJob()
  const canReadX = !deps.mock && Boolean(process.env.X_BEARER_TOKEN?.trim())
  const result: JobResearch = { stories: [], xCalls: 0, xPostsRead: 0, visionCalls: 0, articleFetches: 0 }

  // Pre-assign the X call budget: 1 batch lookup of all story posts, then up to 2 searches per story.
  const plans = stories.map((story, index) => {
    const n = index + 1
    return {
      story,
      n,
      sr: {
        storyIndex: n,
        postId: story.postId,
        url: story.url,
        author: story.author,
        sources: [] as ResearchSource[],
        xCalls: 0,
        xPostsRead: 0,
        visionCalls: 0,
        articleFetches: 0,
      } as StoryResearch,
      allowReplies: false,
      allowRelated: false,
    }
  })
  let planned = 0
  const allowBatch = canReadX && jobCap >= 1
  if (allowBatch) planned = 1
  // Prefer a reply search on every story before any related-post search, so a 3-story mix
  // under the job cap still reads each conversation.
  if (canReadX) {
    for (const plan of plans) {
      const storyBudget = Math.min(perStory, 3) - (allowBatch ? 1 : 0)
      if (storyBudget >= 1 && planned < jobCap) {
        plan.allowReplies = true
        planned += 1
      }
    }
    for (const plan of plans) {
      const storyBudget = Math.min(perStory, 3) - (allowBatch ? 1 : 0)
      if (storyBudget >= 2 && planned < jobCap) {
        plan.allowRelated = true
        planned += 1
      }
    }
  }

  const tasks: Promise<unknown>[] = []
  // Call 1 for the whole job: batch lookup of all story posts (note_tweet, media, quoted).
  const rootsPromise: Promise<Map<string, ResearchPost>> = allowBatch
    ? fetchResearchPosts(stories.map((s) => s.postId), fetchImpl)
        .then((roots) => {
          result.xCalls += 1
          return roots
        })
        .catch(() => new Map<string, ResearchPost>())
    : Promise.resolve(new Map<string, ResearchPost>())
  tasks.push(rootsPromise)

  const order: Record<SourceKind, number> = { post: 0, quoted: 1, image: 2, article: 3, reply: 4, related: 5 }
  for (const plan of plans) {
    const { story, n, sr } = plan
    // Replies in the conversation (conversation id = root post id for a root post), ranked by likes.
    // Started right away, in parallel with the batch lookup.
    if (plan.allowReplies) {
      sr.xCalls += 1
      result.xCalls += 1
      tasks.push(
        searchRecent(`conversation_id:${story.postId} -is:retweet`, researchTopReplies(), fetchImpl, true)
          .then((posts) => {
            sr.xPostsRead += posts.length
            const replies = posts
              .filter((p) => p.id !== story.postId)
              .filter((p) => !BOT_HANDLES.has(p.author.toLowerCase()))
              .filter((p) => !/@HypeCastAI\b/i.test(p.text))
              .filter((p) => !isLowSignal(p.text) && isEnglish(p.text))
              .sort((a, b) => b.likes - a.likes)
              .slice(0, researchTopReplies())
            replies.forEach((p, i) => {
              sr.sources.push({ sid: `S${n}-R${i + 1}`, kind: "reply", url: postUrlFor(p.author, p.id), author: p.author, text: cleanText(p.text), postId: p.id, likes: p.likes })
            })
          })
          .catch(() => undefined),
      )
    }

    // After the batch lookup: root text, quoted post, image description, linked article, related posts.
    tasks.push(
      rootsPromise.then(async (roots) => {
        const root = roots.get(story.postId) ?? null
        const rootText = root?.text || story.text
        const rootAuthor = root?.author && root.author !== "unknown" ? root.author : story.author
        sr.author = rootAuthor
        sr.sources.push({ sid: `S${n}`, kind: "post", url: story.url || postUrlFor(rootAuthor, story.postId), author: rootAuthor, text: cleanText(rootText), postId: story.postId, likes: root?.likes, ...(root?.xArticle ? { xArticle: true } : {}) })
        if (root) sr.xPostsRead += 1 + (root.quoted ? 1 : 0)
        if (root?.quoted) {
          const q = root.quoted
          sr.sources.push({ sid: `S${n}-Q`, kind: "quoted", url: postUrlFor(q.author, q.id), author: q.author, text: cleanText(q.text), postId: q.id, likes: q.likes })
        }
        const follow: Promise<unknown>[] = []
        const media = [...(root?.media ?? []), ...(root?.quoted?.media ?? [])].filter((m) => m.imageUrl)
        const image = media[0]
        if (image?.imageUrl) {
          follow.push(
            describeImage(image.imageUrl)
              .then((desc) => {
                sr.visionCalls += 1
                if (desc) {
                  sr.sources.push({
                    sid: `S${n}-IMG`,
                    kind: "image",
                    url: story.url,
                    author: rootAuthor,
                    text: `${image.type === "photo" ? "Image" : `Preview frame of the ${image.type}`} on the post: ${desc}`,
                  })
                }
              })
              .catch(() => undefined),
          )
        }
        const articleUrl = root ? [...externalArticleUrls(root), ...(root.quoted ? externalArticleUrls(root.quoted) : [])][0] : undefined
        if (articleUrl) {
          follow.push(
            articleText(articleUrl)
              .then((article) => {
                sr.articleFetches += 1
                if (article) sr.sources.push({ sid: `S${n}-A`, kind: "article", url: article.url, text: `${article.title}\n${article.text}` })
              })
              .catch(() => undefined),
          )
        }
        const query = plan.allowRelated ? relatedQuery(`${rootText}\n${root?.quoted?.text ?? ""}`) : null
        if (query) {
          sr.xCalls += 1
          result.xCalls += 1
          follow.push(
            searchRecent(query, researchRelatedPosts(), fetchImpl, true)
              .then((posts) => {
                sr.xPostsRead += posts.length
                const seen = new Set<string>([story.postId, root?.quoted?.id ?? ""])
                const entities = keyEntities(`${rootText}\n${root?.quoted?.text ?? ""}`, 6)
                const rootNorm = cleanText(rootText).toLowerCase().slice(0, 80)
                const related = posts
                  .filter((p) => !seen.has(p.id) && p.conversationId !== (root?.conversationId ?? story.postId))
                  .filter((p) => !BOT_HANDLES.has(p.author.toLowerCase()) && !/@HypeCastAI\b/i.test(p.text))
                  .filter((p) => !isLowSignal(p.text) && isEnglish(p.text))
                  // Drop reposts of the same text as the original.
                  .filter((p) => !(rootNorm.length > 30 && cleanText(p.text).toLowerCase().includes(rootNorm)))
                  .map((p, rank) => ({ p, rank, overlap: entityOverlap(entities, p.text) }))
                  .filter((x) => x.overlap >= (entities.length >= 3 ? 0.34 : 0.5))
                  .sort((a, b) => b.overlap - a.overlap || b.p.likes - a.p.likes || a.rank - b.rank)
                  .map((x) => x.p)
                  .slice(0, researchRelatedPosts())
                related.forEach((p, i) => {
                  sr.sources.push({ sid: `S${n}-X${i + 1}`, kind: "related", url: postUrlFor(p.author, p.id), author: p.author, text: cleanText(p.text), postId: p.id, likes: p.likes })
                })
              })
              .catch(() => undefined),
          )
        }
        await Promise.all(follow)
      }),
    )
  }

  // Overall budget: proceed with whatever has arrived.
  await withDeadline(Promise.allSettled(tasks), remaining())

  for (const plan of plans) {
    const { story, n, sr } = plan
    if (!sr.sources.some((s) => s.kind === "post")) {
      sr.sources.push({ sid: `S${n}`, kind: "post", url: story.url || postUrlFor(story.author, story.postId), author: story.author, text: cleanText(story.text), postId: story.postId })
    }
    sr.sources.sort((a, b) => order[a.kind] - order[b.kind] || a.sid.localeCompare(b.sid, undefined, { numeric: true }))
    result.stories.push(sr)
  }
  result.xPostsRead = result.stories.reduce((sum, s) => sum + s.xPostsRead, 0)
  result.visionCalls = result.stories.reduce((sum, s) => sum + s.visionCalls, 0)
  result.articleFetches = result.stories.reduce((sum, s) => sum + s.articleFetches, 0)
  return result
}

/** X Article bodies are long; give the primary source more room than a normal post (1,200). */
export const X_ARTICLE_PROMPT_CHARS = 8_000

/** Research block for the script prompt, with source ids. */
export function researchPromptBlock(research: JobResearch | null | undefined): string {
  if (!research?.stories.length) return ""
  const blocks = research.stories.map((story) => {
    const lines = story.sources.map((s) => {
      const who = s.author ? `@${s.author}` : ""
      const likes = s.likes != null && s.kind !== "post" ? ` (${s.likes} likes)` : ""
      const label = s.xArticle
        ? "ORIGINAL POST: X ARTICLE (long-form; this article is the primary source, replies are secondary)"
        : s.kind === "post" ? "ORIGINAL POST" : s.kind === "quoted" ? "QUOTED POST" : s.kind === "image" ? "IMAGE" : s.kind === "article" ? "LINKED ARTICLE" : s.kind === "reply" ? "REPLY" : "RELATED POST"
      const limit = s.kind === "article" || s.xArticle ? X_ARTICLE_PROMPT_CHARS : 1_200
      const text = s.text.length > limit ? `${s.text.slice(0, limit)}…` : s.text
      return `[${s.sid}] ${label} ${who}${likes}: ${text}`
    })
    return `Story ${story.storyIndex} research:\n${lines.join("\n")}`
  })
  return blocks.join("\n\n")
}

export function allResearchSources(research: JobResearch | null | undefined): ResearchSource[] {
  return research?.stories.flatMap((s) => s.sources) ?? []
}

export function sourceLabelFor(source: Pick<ResearchSource, "kind" | "author" | "url">): string {
  const who = source.author ? `@${source.author}` : ""
  switch (source.kind) {
    case "post":
      return `${who} · original post`.trim()
    case "quoted":
      return `${who} · quoted post`.trim()
    case "reply":
      return `${who} · reply`.trim()
    case "related":
      return `${who} · related post`.trim()
    case "image":
      return `${who} · image on the post`.trim()
    case "article":
      try {
        return new URL(source.url).hostname.replace(/^www\./, "")
      } catch {
        return source.url
      }
  }
}

import assert from "node:assert/strict"
import { mkdtempSync } from "node:fs"
import { tmpdir } from "node:os"
import path from "node:path"
import test from "node:test"
import { POST as xPostRoute } from "../app/api/admin/x-post/route"
import { detectImageType, postUserTweet, uploadUserMedia } from "../lib/x/oauth"
import { uploadEpisodeCoverPng } from "../lib/supabase"
import { saveDaily } from "../lib/daily/store"
import { isDuplicatePost, recordPostedText } from "../lib/x/recent-posts"
import { writeBotTokens } from "../lib/x/store"
import { tweetTextIssue, weightedTweetLength } from "../lib/x/tweet-text"

process.env.HYPECAST_DATA_DIR = mkdtempSync(path.join(tmpdir(), "hypecast-x-post-"))
process.env.CRON_SECRET = "test-secret"
process.env.X_CLIENT_ID = "cid"
process.env.X_CLIENT_SECRET = "csecret"
process.env.X_API_BASE_URL = "https://api.x.com"
delete process.env.X_ACCESS_TOKEN
delete process.env.X_REFRESH_TOKEN
delete process.env.SUPABASE_URL
delete process.env.SUPABASE_SERVICE_ROLE_KEY
;(globalThis as { __hypecastSupabase?: null }).__hypecastSupabase = null

const NOW = new Date("2026-12-03T18:00:00.000Z")
const AUTH = { Authorization: "Bearer test-secret", "Content-Type": "application/json" }

test("weighted tweet length counts URLs as 23 and CJK as 2", () => {
  assert.equal(weightedTweetLength("hello"), 5)
  const longUrl = "https://hypecast-zeta.vercel.app/d/2026-12-02?utm=very-long-query-string"
  assert.equal(weightedTweetLength(longUrl), 23)
  assert.equal(weightedTweetLength(`Today ${longUrl} and more`), 6 + 23 + 9)
  assert.equal(weightedTweetLength("你好"), 4)
  assert.equal(tweetTextIssue("   "), "Text is required.")
  assert.equal(tweetTextIssue("ok"), null)
  assert.match(tweetTextIssue("x".repeat(281)) ?? "", /281 weighted characters/)
  const almost = "a".repeat(257) + " " + longUrl
  assert.equal(weightedTweetLength(almost), 281)
  assert.ok(tweetTextIssue(almost))
  const fits = "a".repeat(256) + " " + longUrl
  assert.equal(weightedTweetLength(fits), 280)
  assert.equal(tweetTextIssue(fits), null)
})

test("postUserTweet posts a standalone tweet and retries a 401 once", async () => {
  await writeBotTokens({
    accessToken: "stale-access",
    refreshToken: "stale-refresh",
    expiresAt: new Date(NOW.getTime() + 60 * 60 * 1000).toISOString(),
  })
  const bodies: string[] = []
  const authorizations: string[] = []
  let refreshes = 0
  const posted = await postUserTweet("HypeCast Daily is out.", {
    now: NOW,
    fetch: async (url, init) => {
      const authorization = headerOf(init?.headers, "authorization")
      authorizations.push(authorization)
      if (url.endsWith("/2/tweets")) {
        bodies.push(String(init?.body ?? ""))
        if (authorization.endsWith("stale-access")) return new Response("unauthorized", { status: 401 })
        return json({ data: { id: "1234567890" } })
      }
      if (url.endsWith("/2/oauth2/token")) {
        refreshes += 1
        return json({
          access_token: "fresh-access",
          refresh_token: "fresh-refresh",
          expires_in: 7200,
        })
      }
      return new Response("no", { status: 500 })
    },
  })
  assert.equal(posted.id, "1234567890")
  assert.equal(posted.text, "HypeCast Daily is out.")
  assert.equal(refreshes, 1)
  assert.equal(bodies.length, 2)
  assert.equal(JSON.parse(bodies[0]!).text, "HypeCast Daily is out.")
  assert.equal(JSON.parse(bodies[0]!).reply, undefined)
  assert.deepEqual(
    authorizations.map((value) => value.replace(/^Bearer /, "").replace(/^Basic /, "")),
    ["stale-access", Buffer.from("cid:csecret").toString("base64"), "fresh-access"],
  )
})

test("admin x-post validates, dry-runs without calling X, and posts a standalone tweet", async () => {
  await writeBotTokens({
    accessToken: "live-access",
    refreshToken: "live-refresh",
    expiresAt: new Date(Date.now() + 60 * 60 * 1000).toISOString(),
  })

  const unauthorized = await xPostRoute(
    new Request("http://localhost/api/admin/x-post", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ text: "Hello", dryRun: true }),
    }),
  )
  assert.equal(unauthorized.status, 401)

  const empty = await callRoute({ text: "   ", dryRun: true })
  assert.equal(empty.status, 400)
  assert.match((await empty.json()).error, /required/)

  const tooLong = await callRoute({ text: "y".repeat(281), dryRun: true })
  assert.equal(tooLong.status, 400)
  assert.match((await tooLong.json()).error, /281 weighted characters/)

  let xCalls = 0
  const restore = mockFetch(async () => {
    xCalls += 1
    return json({ data: { id: "should-not-post" } })
  })
  const dryText = "HypeCast Daily for Dec 2: https://hypecast-zeta.vercel.app/d/2026-12-02"
  const dry = await callRoute({ text: dryText, dryRun: true })
  restore()
  assert.equal(dry.status, 200)
  const dryBody = await dry.json()
  assert.equal(dryBody.dryRun, true)
  assert.equal(dryBody.length, weightedTweetLength(dryText))
  assert.equal(xCalls, 0)

  const text = "HypeCast Daily · Dec 2 is up. https://hypecast-zeta.vercel.app/d/2026-12-02"
  const tweetBodies: unknown[] = []
  const restorePost = mockFetch(async (url, init) => {
    if (String(url).endsWith("/2/tweets")) {
      tweetBodies.push(JSON.parse(String(init?.body ?? "{}")))
      return json({ data: { id: "1987654321" } })
    }
    return new Response("no", { status: 500 })
  })
  const posted = await callRoute({ text })
  restorePost()
  assert.equal(posted.status, 200)
  const postedBody = await posted.json()
  assert.equal(postedBody.id, "1987654321")
  assert.equal(postedBody.url, "https://x.com/HypeCastAI/status/1987654321")
  assert.equal(tweetBodies.length, 1)
  assert.deepEqual(tweetBodies[0], { text })

  const dryDup = await callRoute({ text, dryRun: true })
  assert.equal(dryDup.status, 409)

  const dup = await callRoute({ text })
  assert.equal(dup.status, 409)
  assert.match((await dup.json()).error, /already posted/)
})

test("a recorded post older than 24h is not a duplicate", async () => {
  const text = "Fresh daily copy."
  const now = new Date("2026-12-03T18:00:00.000Z")
  await recordPostedText(text, new Date(now.getTime() - 25 * 60 * 60 * 1000))
  assert.equal(await isDuplicatePost(text, now), false)
  await recordPostedText(text, new Date(now.getTime() - 60 * 60 * 1000))
  assert.equal(await isDuplicatePost(text, now), true)
})

const PNG = Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), Buffer.from("cover-bytes")])

test("detectImageType recognizes tweet image formats", () => {
  assert.equal(detectImageType(PNG), "image/png")
  assert.equal(detectImageType(Buffer.from([0xff, 0xd8, 0xff, 0xe0])), "image/jpeg")
  assert.equal(detectImageType(Buffer.from("GIF89a....")), "image/gif")
  assert.equal(detectImageType(Buffer.from("RIFF0000WEBPVP8 ")), "image/webp")
  assert.equal(detectImageType(Buffer.from("<svg></svg>")), null)
})

test("uploadUserMedia sends multipart tweet_image and postUserTweet attaches media_ids", async () => {
  await writeBotTokens({
    accessToken: "media-access",
    refreshToken: "media-refresh",
    expiresAt: new Date(NOW.getTime() + 60 * 60 * 1000).toISOString(),
  })
  let form: FormData | null = null
  const uploaded = await uploadUserMedia(PNG, {
    now: NOW,
    fetch: async (url, init) => {
      assert.ok(url.endsWith("/2/media/upload"))
      assert.equal(headerOf(init?.headers, "authorization"), "Bearer media-access")
      form = init?.body as FormData
      return json({ data: { id: "777", media_key: "3_777" } })
    },
  })
  assert.equal(uploaded.id, "777")
  assert.ok(form)
  assert.equal((form as FormData).get("media_category"), "tweet_image")
  assert.equal((form as FormData).get("media_type"), "image/png")
  const blob = (form as FormData).get("media") as Blob
  assert.equal(blob.size, PNG.length)

  const bodies: unknown[] = []
  const posted = await postUserTweet("With a cover.", {
    now: NOW,
    mediaIds: ["777"],
    fetch: async (_url, init) => {
      bodies.push(JSON.parse(String(init?.body ?? "{}")))
      return json({ data: { id: "42" } })
    },
  })
  assert.equal(posted.id, "42")
  assert.deepEqual(bodies[0], { text: "With a cover.", media: { media_ids: ["777"] } })

  await assert.rejects(
    uploadUserMedia(PNG, { now: NOW, fetch: async () => new Response("forbidden", { status: 403 }) }),
    /media\.write/,
  )
  await assert.rejects(uploadUserMedia(Buffer.from("not an image"), { now: NOW }), /PNG, JPEG, GIF or WEBP/)
})

test("admin x-post attaches an image, reports media on dry run, and fails closed on media errors", async () => {
  await writeBotTokens({
    accessToken: "route-access",
    refreshToken: "route-refresh",
    expiresAt: new Date(Date.now() + 60 * 60 * 1000).toISOString(),
  })
  const imageBase64 = PNG.toString("base64")

  let xCalls = 0
  let restore = mockFetch(async () => {
    xCalls += 1
    return json({})
  })
  const dry = await callRoute({ text: "Dry run with image.", dryRun: true, imageBase64 })
  restore()
  assert.equal(dry.status, 200)
  const dryBody = await dry.json()
  assert.equal(dryBody.media, true)
  assert.equal(dryBody.media_type, "image/png")
  assert.equal(xCalls, 0)

  const badImage = await callRoute({ text: "Bad image.", dryRun: true, imageBase64: Buffer.from("<svg/>").toString("base64") })
  assert.equal(badImage.status, 400)

  const both = await callRoute({ text: "Two sources.", dryRun: true, imageBase64, episodeId: "2026-12-03" })
  assert.equal(both.status, 400)

  const privateUrl = await callRoute({ text: "Private url.", dryRun: true, imageUrl: "https://127.0.0.1/cover.png" })
  assert.equal(privateUrl.status, 400)

  const noCover = await callRoute({ text: "Missing episode.", dryRun: true, episodeId: "2099-01-01" })
  assert.equal(noCover.status, 404)

  // Stored episode cover is attached by episodeId.
  await saveDaily(dailyFixture("ep-cover", "2026-12-03"))
  await uploadEpisodeCoverPng("ep-cover", PNG, "square")
  const tweets: unknown[] = []
  restore = mockFetch(async (url, init) => {
    if (String(url).endsWith("/2/media/upload")) return json({ data: { id: "9001" } })
    if (String(url).endsWith("/2/tweets")) {
      tweets.push(JSON.parse(String(init?.body ?? "{}")))
      return json({ data: { id: "555" } })
    }
    return new Response("no", { status: 500 })
  })
  const posted = await callRoute({ text: "Daily with cover.", episodeId: "2026-12-03" })
  restore()
  assert.equal(posted.status, 200)
  const postedBody = await posted.json()
  assert.equal(postedBody.media, true)
  assert.deepEqual(postedBody.media_ids, ["9001"])
  assert.deepEqual(tweets[0], { text: "Daily with cover.", media: { media_ids: ["9001"] } })

  // Media upload failure: no post by default.
  let tweetCalls = 0
  restore = mockFetch(async (url) => {
    if (String(url).endsWith("/2/media/upload")) return new Response("forbidden", { status: 403 })
    tweetCalls += 1
    return json({ data: { id: "556" } })
  })
  const failed = await callRoute({ text: "Upload fails.", imageBase64 })
  restore()
  assert.equal(failed.status, 502)
  assert.equal(tweetCalls, 0)
  assert.match((await failed.json()).error, /media\.write/)

  // allowTextOnly posts text and reports the media error.
  restore = mockFetch(async (url) => {
    if (String(url).endsWith("/2/media/upload")) return new Response("forbidden", { status: 403 })
    return json({ data: { id: "557" } })
  })
  const textOnly = await callRoute({ text: "Upload fails, text ok.", imageBase64, allowTextOnly: true })
  restore()
  assert.equal(textOnly.status, 200)
  const textOnlyBody = await textOnly.json()
  assert.equal(textOnlyBody.media, false)
  assert.match(textOnlyBody.media_error, /403/)
})

function dailyFixture(id: string, date: string) {
  const now = new Date().toISOString()
  return {
    id,
    date,
    status: "ready" as const,
    title: "Fixture",
    subtitle: "",
    script: null,
    chapters: [],
    stories: [],
    audioUrl: null,
    transcriptOnly: false,
    error: null,
    createdAt: now,
    updatedAt: now,
    readyAt: now,
    claimedAt: null,
    voicedAt: null,
    lang: "en" as const,
    slug: null,
    isSample: false,
    durationSeconds: null,
    coverUrl: null,
    pendingStage: null,
    pendingTitle: "",
    pendingSubtitle: "",
    pendingScript: null,
    pendingChapters: [],
    pendingStories: [],
    pendingAudioUrl: null,
    pendingError: null,
    pendingClaimedAt: null,
    pendingVoicedAt: null,
    pendingDurationSeconds: null,
    pendingCoverUrl: null,
    transcriptSegments: null,
    chapterTimings: null,
    pendingTranscriptSegments: null,
    pendingChapterTimings: null,
  }
}

async function callRoute(body: { text: string; dryRun?: boolean; [key: string]: unknown }): Promise<Response> {
  return xPostRoute(
    new Request("http://localhost/api/admin/x-post", {
      method: "POST",
      headers: AUTH,
      body: JSON.stringify(body),
    }),
  )
}

function mockFetch(impl: (url: string, init?: RequestInit) => Promise<Response>): () => void {
  const previous = globalThis.fetch
  globalThis.fetch = impl as typeof fetch
  return () => {
    globalThis.fetch = previous
  }
}

function json(body: unknown): Response {
  return new Response(JSON.stringify(body), {
    status: 200,
    headers: { "Content-Type": "application/json" },
  })
}

function headerOf(headers: HeadersInit | undefined, name: string): string {
  if (!headers) return ""
  if (headers instanceof Headers) return headers.get(name) ?? ""
  if (Array.isArray(headers)) {
    const found = headers.find(([key]) => key.toLowerCase() === name)
    return found ? String(found[1]) : ""
  }
  const record = headers as Record<string, string>
  return record[name] ?? record[name.toLowerCase()] ?? record.Authorization ?? ""
}

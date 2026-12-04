import assert from "node:assert/strict"
import { mkdtempSync } from "node:fs"
import { tmpdir } from "node:os"
import path from "node:path"
import test from "node:test"
import { POST as xPostRoute } from "../app/api/admin/x-post/route"
import { postUserTweet } from "../lib/x/oauth"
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
  let tweetBodies: unknown[] = []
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

async function callRoute(body: { text: string; dryRun?: boolean }): Promise<Response> {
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

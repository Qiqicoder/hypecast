import assert from "node:assert/strict"
import { mkdtempSync } from "node:fs"
import { tmpdir } from "node:os"
import path from "node:path"
import test from "node:test"
import { forceRefreshUserToken, getUserAccessToken, postUserReply } from "../lib/x/oauth"
import { readBotTokens, writeBotTokens } from "../lib/x/store"

process.env.HYPECAST_DATA_DIR = mkdtempSync(path.join(tmpdir(), "hypecast-oauth-"))
process.env.X_CLIENT_ID = "cid"
process.env.X_CLIENT_SECRET = "csecret"
process.env.X_API_BASE_URL = "https://api.x.com"
delete process.env.X_ACCESS_TOKEN
delete process.env.X_REFRESH_TOKEN

const NOW = new Date("2026-12-02T12:00:00.000Z")

test("oauth2 user token seeds, refreshes, rotates, and retries a 401 once", async () => {
  process.env.X_ACCESS_TOKEN = "seed-access"
  process.env.X_REFRESH_TOKEN = "seed-refresh"
  let seedCalls = 0
  const seeded = await getUserAccessToken({
    now: NOW,
    fetch: async () => {
      seedCalls += 1
      return new Response("no", { status: 500 })
    },
  })
  assert.equal(seeded, "seed-access")
  assert.equal(seedCalls, 0)
  const seededRow = await readBotTokens()
  assert.equal(seededRow?.refreshToken, "seed-refresh")
  assert.equal(seededRow?.expiresAt, new Date(NOW.getTime() + 2 * 60 * 60 * 1000).toISOString())
  delete process.env.X_ACCESS_TOKEN
  delete process.env.X_REFRESH_TOKEN

  await writeBotTokens({
    accessToken: "old-access",
    refreshToken: "old-refresh",
    expiresAt: new Date(NOW.getTime() + 30_000).toISOString(),
  })
  const refreshCalls: Array<{ url: string; authorization: string; body: string }> = []
  const refreshed = await getUserAccessToken({
    now: NOW,
    fetch: async (url, init) => {
      refreshCalls.push({
        url,
        authorization: headerOf(init?.headers, "authorization"),
        body: String(init?.body ?? ""),
      })
      return json({
        token_type: "bearer",
        expires_in: 7200,
        access_token: "new-access",
        refresh_token: "rotated-refresh",
      })
    },
  })
  assert.equal(refreshed, "new-access")
  assert.equal(refreshCalls.length, 1)
  assert.equal(refreshCalls[0]?.url, "https://api.x.com/2/oauth2/token")
  assert.equal(refreshCalls[0]?.authorization, basic("cid", "csecret"))
  assert.match(refreshCalls[0]?.body ?? "", /grant_type=refresh_token/)
  assert.match(refreshCalls[0]?.body ?? "", /refresh_token=old-refresh/)
  const rotated = await readBotTokens()
  assert.equal(rotated?.accessToken, "new-access")
  assert.equal(rotated?.refreshToken, "rotated-refresh")
  assert.equal(rotated?.expiresAt, new Date(NOW.getTime() + 7200 * 1000).toISOString())

  await writeBotTokens({
    accessToken: "stale-access",
    refreshToken: "stale-refresh",
    expiresAt: new Date(NOW.getTime() + 60 * 60 * 1000).toISOString(),
  })
  const authorizations: string[] = []
  let refreshes = 0
  const reply = await postUserReply("555", "@alice Added.", {
    now: NOW,
    fetch: async (url, init) => {
      const authorization = headerOf(init?.headers, "authorization")
      authorizations.push(authorization)
      if (url.endsWith("/2/tweets") && authorization.endsWith("stale-access")) {
        return new Response("unauthorized", { status: 401 })
      }
      if (url.endsWith("/2/oauth2/token")) {
        refreshes += 1
        return json({
          access_token: "fresh-access",
          refresh_token: "fresh-refresh",
          expires_in: 7200,
        })
      }
      return json({ data: { id: "reply-555" } })
    },
  })
  assert.equal(reply.id, "reply-555")
  assert.equal(refreshes, 1)
  assert.deepEqual(
    authorizations.map((value) => value.replace(/^Bearer /, "").replace(/^Basic /, "")),
    ["stale-access", Buffer.from("cid:csecret").toString("base64"), "fresh-access"],
  )
  const afterRetry = await readBotTokens()
  assert.equal(afterRetry?.accessToken, "fresh-access")
  assert.equal(afterRetry?.refreshToken, "fresh-refresh")

  await writeBotTokens({
    accessToken: "keep-access",
    refreshToken: "keep-refresh",
    expiresAt: new Date(NOW.getTime() + 10_000).toISOString(),
  })
  await assert.rejects(
    () =>
      forceRefreshUserToken({
        now: NOW,
        fetch: async () => json({ access_token: "only-access", expires_in: 7200 }),
      }),
    /rotated access token and refresh token/,
  )
  const kept = await readBotTokens()
  assert.equal(kept?.accessToken, "keep-access")
  assert.equal(kept?.refreshToken, "keep-refresh")
})

function json(body: unknown): Response {
  return new Response(JSON.stringify(body), {
    status: 200,
    headers: { "Content-Type": "application/json" },
  })
}

function basic(id: string, secret: string): string {
  return `Basic ${Buffer.from(`${encodeURIComponent(id)}:${encodeURIComponent(secret)}`).toString("base64")}`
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

import assert from "node:assert/strict"
import { mkdtempSync, readFileSync } from "node:fs"
import { tmpdir } from "node:os"
import path from "node:path"
import test from "node:test"
import { PGlite } from "@electric-sql/pglite"
import { POST as takesRoute } from "../app/api/takes/route"
import { getFlash } from "../lib/flash/store"
import { anonymise, createWebTake, networkOf, nextPacificMidnight, parseXPostLinks, quotaRules, verifyTurnstile, webKey } from "../lib/flash/web"
import { admit, type QuotaRule } from "../lib/flash/web-quota"
import { runFlashWorker } from "../lib/flash/worker"
import type { XClient, XPost, XReply, XUser } from "../lib/x/types"

process.env.X_MOCK = "1"
process.env.HYPECAST_MOCK = "1"
process.env.CRON_SECRET = "test-secret"
process.env.APP_URL = "http://localhost:3000"
process.env.HYPECAST_DATA_DIR = mkdtempSync(path.join(tmpdir(), "hypecast-web-"))
process.env.WEB_TAKES_ENABLED = "true"
delete process.env.TURNSTILE_SECRET_KEY
delete process.env.HYPECAST_PAUSED

const NOW = new Date("2026-12-04T18:00:00.000Z")

test("links: x.com and twitter.com posts, deduped by id, everything else rejected", () => {
  const parsed = parseXPostLinks([
    "https://x.com/labnotes/status/1866000000000000101",
    "https://twitter.com/labnotes/status/1866000000000000101?s=20",
    "https://mobile.x.com/other/status/1866000000000000102/",
    "https://x.com/i/web/status/1866000000000000103",
    "https://x.com/labnotes",
    "http://x.com/a/status/1866000000000000104",
    "https://evil.example/x.com/a/status/1866000000000000105",
    "javascript:alert(1)",
  ])
  assert.deepEqual(parsed.ids, ["1866000000000000101", "1866000000000000102", "1866000000000000103"])
  assert.equal(parsed.duplicates, 1)
  assert.equal(parsed.invalid.length, 4)
  assert.equal(webKey(["2", "1"]), webKey(["1", "2"]), "submission identity ignores order")
})

test("privacy: networks group nearby addresses, hashes rotate daily and never contain the IP", () => {
  assert.equal(networkOf("203.0.113.77"), "203.0.113.0/24")
  assert.equal(networkOf("2001:db8:abcd:12::1"), "2001:0db8:abcd::/48")
  const today = anonymise("203.0.113.77", "2026-12-04")
  assert.notEqual(today, anonymise("203.0.113.77", "2026-12-05"))
  assert.ok(!today.includes("203"))
  const rules = quotaRules("203.0.113.77", NOW)
  assert.deepEqual(rules.map((rule) => rule.name), ["burst", "ip", "network", "global"])
  assert.ok(rules.every((rule) => !rule.bucket.includes("203.0.113")))
  // 10:00 PT on Dec 4 → next reset is midnight PT (08:00Z on Dec 5).
  assert.equal(nextPacificMidnight(NOW).toISOString(), "2026-12-05T08:00:00.000Z")
})

test("quota is all-or-nothing and exact under concurrency (local store)", async () => {
  const resetsAt = new Date(NOW.getTime() + 3_600_000)
  const rule = (name: string, bucket: string, limit: number): QuotaRule => ({ name, bucket, window: "w1", limit, resetsAt })
  const results = await Promise.all(Array.from({ length: 50 }, () => admit([rule("global", "conc", 20)], NOW)))
  assert.equal(results.filter((result) => result.ok).length, 20, "exactly the limit is admitted")

  // A rejection on one rule must not charge the others.
  assert.equal((await admit([rule("a", "A", 5), rule("b", "B", 1)], NOW)).ok, true)
  const denied = await admit([rule("a", "A", 5), rule("b", "B", 1)], NOW)
  assert.deepEqual(denied, { ok: false, rule: "b", retryAfterSeconds: 3600 })
  for (let i = 0; i < 4; i += 1) assert.equal((await admit([rule("a", "A", 5)], NOW)).ok, true)
  assert.equal((await admit([rule("a", "A", 5)], NOW)).ok, false, "A had 4 left after the rejected call, not 3")
})

test("quota SQL: admit_web_take in Postgres matches the local semantics", async () => {
  const db = new PGlite()
  await db.exec("create role anon; create role authenticated; create role service_role;")
  await db.exec(readFileSync(path.join(process.cwd(), "supabase/migrations/010_web_takes.sql"), "utf8"))
  const grants = await db.query<{ anon: boolean; authenticated: boolean; service_role: boolean }>(
    `select has_function_privilege('anon', 'public.admit_web_take(jsonb)', 'execute') as anon,
            has_function_privilege('authenticated', 'public.admit_web_take(jsonb)', 'execute') as authenticated,
            has_function_privilege('service_role', 'public.admit_web_take(jsonb)', 'execute') as service_role`,
  )
  assert.deepEqual(grants.rows[0], { anon: false, authenticated: false, service_role: true }, "only the service role can admit")
  const definer = await db.query<{ prosecdef: boolean; proconfig: string[] }>(
    "select prosecdef, proconfig from pg_proc where proname = 'admit_web_take'",
  )
  assert.equal(definer.rows[0]!.prosecdef, true)
  assert.ok(definer.rows[0]!.proconfig.some((c) => c.startsWith("search_path=")), "search_path is pinned")
  const call = async (rules: unknown[]) =>
    ((await db.query<{ r: { ok: boolean; rule?: string } }>("select public.admit_web_take($1::jsonb) as r", [JSON.stringify(rules)])).rows[0]!.r)
  const expires = new Date(Date.now() + 3_600_000).toISOString()
  const ip = { name: "ip", bucket: "ip:x", window: "day:1", limit: 2, expires_at: expires }
  const all = { name: "global", bucket: "all", window: "day:1", limit: 3, expires_at: expires }
  assert.deepEqual(await call([ip, all]), { ok: true })
  assert.deepEqual(await call([ip, all]), { ok: true })
  assert.deepEqual(await call([ip, all]), { ok: false, rule: "ip" })
  const hits = await db.query<{ bucket: string; hits: number }>("select bucket, hits from web_take_quota order by bucket")
  assert.deepEqual(hits.rows, [{ bucket: "all", hits: 2 }, { bucket: "ip:x", hits: 2 }], "the rejected call charged nothing")
  assert.deepEqual(await call([{ ...ip, bucket: "ip:y" }, all]), { ok: true })
  assert.deepEqual(await call([{ ...ip, bucket: "ip:z" }, all]), { ok: false, rule: "global" })
  await db.close()
})

test("turnstile: verified server-side, with the expected action and hostname", async () => {
  process.env.TURNSTILE_SECRET_KEY = "secret"
  const reply = (body: unknown) => (async () => new Response(JSON.stringify(body))) as unknown as typeof fetch
  assert.deepEqual(await verifyTurnstile(undefined, "1.2.3.4"), { ok: false, reason: "missing_token" })
  assert.equal((await verifyTurnstile("t", "1.2.3.4", { fetchImpl: reply({ success: false, "error-codes": ["timeout-or-duplicate"] }) })).reason, "timeout-or-duplicate")
  assert.equal((await verifyTurnstile("t", "1.2.3.4", { fetchImpl: reply({ success: true, action: "login" }) })).reason, "wrong_action")
  assert.equal((await verifyTurnstile("t", "1.2.3.4", { fetchImpl: reply({ success: true }) })).reason, "wrong_action", "a missing action is rejected")
  assert.equal(
    (await verifyTurnstile("t", "1.2.3.4", { fetchImpl: reply({ success: true, action: "make-take", hostname: "localhost" }), expectedHost: "hypecast.app" })).reason,
    "wrong_hostname",
    "localhost tokens are rejected when the production deployment expects its own host",
  )
  assert.equal(
    (await verifyTurnstile("t", "1.2.3.4", { fetchImpl: reply({ success: true, action: "make-take", hostname: "evil.example" }), expectedHost: "hypecast.app" })).reason,
    "wrong_hostname",
  )
  assert.deepEqual(await verifyTurnstile("t", "1.2.3.4", { fetchImpl: reply({ success: true, action: "make-take", hostname: "hypecast.app" }), expectedHost: "hypecast.app" }), { ok: true })
  delete process.env.TURNSTILE_SECRET_KEY
})

test("route: origin check, validation, create, dedupe, burst limit", async () => {
  const post = (urls: string[], headers: Record<string, string> = {}) =>
    takesRoute(
      new Request("http://localhost:3000/api/takes", {
        method: "POST",
        headers: { "Content-Type": "application/json", origin: "http://localhost:3000", "x-real-ip": "198.51.100.7", ...headers },
        body: JSON.stringify({ urls }),
      }),
    )
  assert.equal((await post(["https://x.com/a/status/90001"], { origin: "https://evil.example" })).status, 403)
  assert.equal((await post(["https://x.com/a/status/90001"], { origin: "null" })).status, 403, "Origin: null is rejected")
  const noOrigin = await takesRoute(
    new Request("http://localhost:3000/api/takes", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ urls: ["https://x.com/a/status/90001"] }),
    }),
  )
  assert.equal(noOrigin.status, 403, "a missing Origin is rejected")
  assert.equal((await post(["https://x.com/a"])).status, 400)
  assert.equal((await post(["https://x.com/a/status/90001", "https://x.com/a/status/90002", "https://x.com/a/status/90003", "https://x.com/a/status/90004"])).status, 400)

  const first = await post(["https://x.com/a/status/90001", "https://x.com/b/status/90002"])
  assert.equal(first.status, 201)
  const created = (await first.json()) as { id: string; url: string }
  assert.equal(created.url, `/e/${created.id}`)

  const again = await post(["https://x.com/b/status/90002", "https://x.com/a/status/90001"])
  assert.equal(again.status, 200, "same links, any order: the existing take, no quota spent")
  assert.equal(((await again.json()) as { id: string }).id, created.id)

  const burst = await post(["https://x.com/c/status/90005"])
  assert.equal(burst.status, 429)
  assert.equal(((await burst.json()) as { code: string }).code, "limit_burst")
  assert.ok(Number(burst.headers.get("Retry-After")) >= 1)

  process.env.WEB_TAKES_ENABLED = "false"
  assert.equal((await post(["https://x.com/c/status/90006"])).status, 503)
  process.env.WEB_TAKES_ENABLED = "true"
})

test("per-IP daily limit resets at midnight PT; other networks are unaffected", async () => {
  const ip = "192.0.2.10"
  const minute = 60_000
  for (let i = 0; i < 3; i += 1) {
    const outcome = await createWebTake([`7000${i}`], ip, new Date(NOW.getTime() + i * 2 * minute))
    assert.equal(outcome.kind, "created")
  }
  const fourth = await createWebTake(["70009"], ip, new Date(NOW.getTime() + 10 * minute))
  assert.equal(fourth.kind, "limited")
  if (fourth.kind === "limited") {
    assert.equal(fourth.admission.rule, "ip")
    assert.equal(fourth.admission.retryAfterSeconds, (nextPacificMidnight(NOW).getTime() - NOW.getTime() - 10 * minute) / 1000)
  }
  assert.equal((await createWebTake(["70010"], "192.0.3.10", new Date(NOW.getTime() + 10 * minute))).kind, "created")
  assert.equal((await createWebTake(["70011"], ip, new Date(nextPacificMidnight(NOW).getTime() + minute))).kind, "created", "a new day, a new quota")
})

test("worker: a web take merges threads, skips a bad link, and never replies on X", async () => {
  const replies: string[] = []
  const client = fakeClient(replies)
  const outcome = await createWebTake(["91001", "91002", "91003"], "203.0.113.200", NOW)
  assert.equal(outcome.kind, "created")
  const id = outcome.kind === "created" ? outcome.job.id : ""
  for (let i = 0; i < 8; i += 1) {
    const job = await runFlashWorker({ client, now: NOW })
    if (!job) break
  }
  const job = await getFlash(id)
  assert.ok(job)
  assert.equal(job.status, "ready")
  assert.equal(job.cachedText.root?.id, "91001")
  assert.deepEqual(job.cachedText.extraThreads?.map((thread) => thread.root.id), ["91003"], "the non-English link was dropped")
  assert.ok(job.cachedText.script?.lines.length)
  assert.equal(job.ackReplyPostId, null)
  assert.equal(job.readyReplyPostId, null)
  assert.deepEqual(replies, [], "web takes never post to X")
})

function fakeClient(replies: string[]): XClient {
  const author: XUser = { id: "77", username: "lab", name: "lab", createdAt: "2020-01-01T00:00:00.000Z", profileImageUrl: "https://example.com/a.jpg" }
  const post = (id: string, text: string): XPost => ({ id, text, authorId: "77", conversationId: id, createdAt: NOW.toISOString(), author })
  const posts: Record<string, XPost> = {
    "91001": post("91001", "Our eval harness finally reports the failed runs, not just the best score."),
    "91002": post("91002", "今天我们发布了新的模型权重，欢迎试用。"),
    "91003": post("91003", "Agents that book travel are now on by default for paid users."),
  }
  return {
    async getMe() {
      return author
    },
    async getMentions() {
      return { posts: [], users: [], newestId: null }
    },
    async getPost(id: string) {
      return posts[id] ?? null
    },
    async searchConversation(conversationId: string) {
      return [post(`${conversationId}9`, `A reply under ${conversationId} that names a mechanism.`)]
    },
    async replyTo(postId: string, text: string): Promise<XReply> {
      replies.push(`${postId}: ${text}`)
      return { id: `r-${postId}`, inReplyTo: postId, text }
    },
  } as unknown as XClient
}

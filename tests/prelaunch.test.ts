import assert from "node:assert/strict"
import { mkdtempSync } from "node:fs"
import { tmpdir } from "node:os"
import path from "node:path"
import test from "node:test"

process.env.X_MOCK = "1"
process.env.APP_URL = "https://example.test"
process.env.HYPECAST_DATA_DIR = mkdtempSync(path.join(tmpdir(), "hypecast-prelaunch-"))
delete process.env.X_REPLIES_ENABLED

import { deliverReply, isPermanentReplyError, replyErrorStatus } from "../lib/flash/replies"
import { ESTIMATED_POSTS_PER_STORY, readCap } from "../lib/flash/limits"
import { estimateSpend, spendAlerts } from "../lib/flash/spend"
import { buildFeed, publicSafe, itunesDuration, type FeedEpisode } from "../lib/feed"
import { MockXClient } from "../lib/x/client"
import { billedPosts, type XClient, type XReply } from "../lib/x/types"

class ScriptedClient implements XClient {
  calls: string[] = []
  constructor(private readonly failures: Record<string, string>) {}
  async getMentions() {
    return { posts: [], users: [], newestId: undefined }
  }
  async getPost() {
    return null
  }
  async searchConversation() {
    return []
  }
  async replyTo(postId: string, text: string): Promise<XReply> {
    this.calls.push(postId)
    const failure = this.failures[postId]
    if (failure) throw new Error(failure)
    return { id: `posted-${postId}`, inReplyTo: postId, text }
  }
}

const base = (client: XClient, extra: Partial<Parameters<typeof deliverReply>[0]> = {}) => ({
  client,
  mentionId: "100",
  text: "@bob Ready.",
  handle: "bob",
  now: new Date(),
  receivedAt: new Date().toISOString(),
  attempts: 0,
  nextReplyAt: null,
  ...extra,
})

test("a 403 on the mention falls back to a reply under our own first reply", async () => {
  const client = new ScriptedClient({ "100": "X reply failed (403). You can only reply to or quote posts where you are mentioned or are the author" })
  const sent = await deliverReply(base(client, { fallbackReplyTo: "ack-1", maxAttempts: 6 }))
  assert.equal(sent.id, "posted-ack-1")
  assert.equal(sent.usedFallback, true)
  assert.deepEqual(client.calls, ["100", "ack-1"])
})

test("a permanent refusal with no fallback gives up at once and keeps the error", async () => {
  const client = new ScriptedClient({ "101": "X reply failed (403). Reply to this conversation is not allowed" })
  const sent = await deliverReply(base(client, { mentionId: "101", maxAttempts: 6 }))
  assert.equal(sent.id, null)
  assert.equal(sent.gaveUp, true)
  assert.match(sent.error ?? "", /403/)
  assert.equal(client.calls.length, 1, "no pointless retries on a refusal")
})

test("transient errors retry with growing backoff up to maxAttempts, then give up", async () => {
  const client = new ScriptedClient({ "102": "X reply failed (503). unavailable" })
  let state = { attempts: 0, nextReplyAt: null as string | null }
  const waits: number[] = []
  let now = new Date("2026-12-05T18:00:00Z")
  for (let i = 0; i < 6; i += 1) {
    const sent = await deliverReply(base(client, { ...state, mentionId: "102", now, receivedAt: now.toISOString(), maxAttempts: 6 }))
    state = { attempts: sent.attempts, nextReplyAt: sent.nextReplyAt }
    if (sent.gaveUp) {
      assert.equal(i, 5)
      break
    }
    waits.push(Date.parse(sent.nextReplyAt!) - now.getTime())
    now = new Date(Date.parse(sent.nextReplyAt!) + 1)
  }
  assert.deepEqual(waits, [5_000, 15_000, 45_000, 120_000, 300_000])
  assert.equal(client.calls.length, 6)
})

test("error classification", () => {
  assert.equal(replyErrorStatus(new Error("X reply failed (403). nope")), 403)
  assert.equal(replyErrorStatus(new Error("This operation was aborted")), null)
  assert.equal(isPermanentReplyError(403), true)
  assert.equal(isPermanentReplyError(429), false)
  assert.equal(isPermanentReplyError(500), false)
  assert.equal(isPermanentReplyError(null), false)
})

test("X reads are counted in posts returned, not calls", async () => {
  const client = new MockXClient()
  assert.equal(billedPosts(client), 0)
  // fixture lookups: a found post bills 1, a missing one bills 0, a search bills every post it returns
  const anyId = [...(client as unknown as { fixture: { posts: Map<string, unknown> } }).fixture.posts.keys()][0]!
  await client.getPost(anyId)
  await client.getPost("does-not-exist")
  assert.equal(billedPosts(client), 1)
  assert.equal(billedPosts(client), 0, "drain resets")
  assert.equal(billedPosts({ ...client, drainBilledPosts: undefined } as unknown as XClient, 3), 3, "clients without the counter fall back")
})

test("read cap default keeps the old headroom in posts and the admission estimate fits it", () => {
  delete process.env.X_READ_DAILY_CAP
  assert.equal(readCap(), 630)
  assert.ok(ESTIMATED_POSTS_PER_STORY * 3 < readCap())
  process.env.X_READ_DAILY_CAP = "50"
  assert.equal(readCap(), 50)
  delete process.env.X_READ_DAILY_CAP
})

test("spend estimate and alerts", () => {
  const est = estimateSpend({ reads: 100, replies: 10, audio: 5 })
  assert.equal(Math.round(est.xReadUsd * 100) / 100, 0.5)
  assert.equal(Math.round(est.xReplyUsd * 100) / 100, 0.1)
  assert.equal(Math.round(est.geminiUsd * 100) / 100, 1)
  assert.deepEqual(spendAlerts({ balanceUsd: 9.94, usage: { reads: 10, replies: 1, audio: 1 } }), [])
  assert.deepEqual(spendAlerts({ balanceUsd: 2.5, usage: { reads: 0, replies: 0, audio: 0 } }).map((a) => a.kind), ["x_balance_low"])
  assert.deepEqual(spendAlerts({ balanceUsd: -0.06, usage: { reads: 0, replies: 0, audio: 0 } }).map((a) => a.kind), ["x_balance_empty"])
  assert.deepEqual(spendAlerts({ balanceUsd: null, usage: { reads: 400, replies: 20, audio: 8 } }).map((a) => a.kind), ["spend_high"])
})

const episode = (over: Partial<FeedEpisode> = {}): FeedEpisode => ({
  id: "af693b0e-e930-4e42-aed6-f7de3edac903",
  date: "2026-12-05",
  title: "Who checks the score?",
  subtitle: "HypeCast Daily · Dec 5, 2026 · 3 stories",
  storyTitles: ["Andon Labs & the money test", "A debate about proofs"],
  audioUrl: "https://example.test/api/episodes/af693b0e-e930-4e42-aed6-f7de3edac903/audio/manual20261205.mp3",
  audioBytes: 8526380,
  durationSeconds: 532.872,
  publishedAt: "2026-12-05T14:27:45Z",
  ...over,
})

test("feed has the Apple/Spotify required tags and drops banned public copy", () => {
  const xml = buildFeed([episode()], { siteUrl: "https://example.test", ownerEmail: "owner@example.test", now: new Date("2026-12-05T20:00:00Z") })
  for (const needle of [
    '<rss version="2.0"',
    'xmlns:itunes="http://www.itunes.com/dtds/podcast-1.0.dtd"',
    '<itunes:image href="https://example.test/podcast-cover.png"/>',
    '<itunes:category text="Technology"/>',
    "<itunes:explicit>false</itunes:explicit>",
    "<itunes:email>owner@example.test</itunes:email>",
    "<language>en-us</language>",
    'type="audio/mpeg"',
    'length="8526380"',
    '<guid isPermaLink="false">hypecast-daily-af693b0e-e930-4e42-aed6-f7de3edac903</guid>',
    "<itunes:duration>08:53</itunes:duration>",
    '<atom:link href="https://example.test/feed.xml" rel="self"',
  ])
    assert.ok(xml.includes(needle), `missing ${needle}`)
  assert.ok(!/debate|two hosts|two cats|both sides|60-second|sysphus|fern/i.test(xml), "banned words leaked into the feed")
  assert.ok(xml.includes("Andon Labs &amp; the money test") || xml.includes("Andon Labs & the money test"))
})

test("feed helpers", () => {
  assert.equal(itunesDuration(3725), "1:02:05")
  assert.equal(publicSafe("Two hosts argue. A fine sentence."), "A fine sentence.")
  const empty = buildFeed([], { siteUrl: "https://example.test" })
  assert.ok(empty.includes("</channel>") && !empty.includes("<item>"))
  assert.ok(!empty.includes("<itunes:email>"), "no owner email unless configured")
})

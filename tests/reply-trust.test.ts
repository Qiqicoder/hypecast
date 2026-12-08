import assert from "node:assert/strict"
import { mkdtempSync } from "node:fs"
import { tmpdir } from "node:os"
import path from "node:path"
import test from "node:test"

process.env.X_MOCK = "1"
process.env.HYPECAST_MOCK = "1"
process.env.APP_URL = "https://hypecast-zeta.vercel.app"
process.env.HYPECAST_DATA_DIR = mkdtempSync(path.join(tmpdir(), "hypecast-trust-"))
process.env.INTENT_CLASSIFIER = "off"
delete process.env.X_REPLIES_ENABLED

import { ingestFlash, repliesToOurPost } from "../lib/flash/ingest"
import { claimReply, confirmReply, hasReplied, releaseReply } from "../lib/flash/reply-ledger"
import { deliverReply } from "../lib/flash/replies"
import { listFlashes, saveFlash } from "../lib/flash/store"
import { stripLeadIns, takeawayFor } from "../lib/flash/takeaway"
import { twitterLength } from "../lib/flash/templates"
import { readyReply } from "../lib/flash/worker"
import type { FlashJob } from "../lib/flash/types"
import type { XClient, XPost, XReply, XUser } from "../lib/x/types"

const NOW = new Date("2026-12-07T20:00:00Z")
const BOT: XUser = { id: "100000", username: "HypeCastAI" }
const ALICE: XUser = { id: "42", username: "alice", createdAt: "2020-01-01T00:00:00Z", profileImageUrl: "https://pbs.twimg.com/a.jpg" }
const LAB: XUser = { id: "77", username: "labnotes" }

class Client implements XClient {
  posts = new Map<string, XPost>()
  replies: XReply[] = []
  fail: Record<string, string> = {}
  async getMentions() {
    return { posts: [], users: [], newestId: undefined }
  }
  async getPost(id: string) {
    return this.posts.get(id) ?? null
  }
  async searchConversation() {
    return []
  }
  async replyTo(postId: string, text: string): Promise<XReply> {
    if (this.fail[postId]) throw new Error(this.fail[postId])
    const reply = { id: `r-${this.replies.length + 1}`, inReplyTo: postId, text }
    this.replies.push(reply)
    return reply
  }
}

function post(id: string, text: string, author: XUser, refs?: XPost["referencedTweets"]): XPost {
  return { id, text, authorId: author.id, conversationId: refs?.[0]?.id ?? id, createdAt: NOW.toISOString(), referencedTweets: refs, author }
}

test("ledger: a mention can be claimed once; a failed post frees it only when released", async () => {
  assert.equal(await claimReply("m-1", "ready"), true)
  assert.equal(await claimReply("m-1", "ready"), false)
  await confirmReply("m-1", "posted-1")
  assert.equal(await claimReply("m-1", "failure"), false)
  assert.equal(await hasReplied("m-1"), true)
  assert.equal(await claimReply("m-2", "ready"), true)
  await releaseReply("m-2")
  assert.equal(await claimReply("m-2", "ready"), true)
})

test("deliverReply posts at most one reply per mention, even across retries and the fallback", async () => {
  const client = new Client()
  const base = { client, mentionId: "m-10", text: "@alice hi", handle: "alice", now: NOW, receivedAt: NOW.toISOString(), attempts: 0, nextReplyAt: null }
  const first = await deliverReply(base)
  assert.ok(first.id)
  const second = await deliverReply({ ...base, fallbackReplyTo: "our-ack" })
  assert.equal(second.alreadyReplied, true)
  assert.equal(client.replies.length, 1)
})

test("a timeout keeps the claim (the post may have gone out); a 503 frees it for one retry", async () => {
  const timeout = new Client()
  timeout.fail["m-20"] = "This operation was aborted"
  const base = { client: timeout, mentionId: "m-20", text: "x", handle: "alice", now: NOW, receivedAt: NOW.toISOString(), attempts: 0, nextReplyAt: null }
  const sent = await deliverReply(base)
  assert.equal(sent.gaveUp, true)
  assert.equal(await hasReplied("m-20"), true)

  const busy = new Client()
  busy.fail["m-21"] = "X reply failed (503). unavailable"
  const retry = await deliverReply({ ...base, client: busy, mentionId: "m-21" })
  assert.equal(retry.gaveUp, false)
  assert.ok(retry.nextReplyAt)
  assert.equal(await hasReplied("m-21"), false)
})

test("explicit requests only: our own posts and retweets never start a job or reply", async () => {
  process.env.X_BOT_USER_ID = BOT.id
  const client = new Client()
  client.posts.set("900", post("900", "A public English post about AI agents.", LAB))
  const own = await ingestFlash(post("own-1", "Reply @HypeCastAI under any thread.", BOT), BOT, client, NOW)
  assert.deepEqual(own, { queued: false, replied: false })
  const rt = await ingestFlash(post("rt-1", "RT @alice: @HypeCastAI", ALICE, [{ type: "retweeted", id: "900" }]), ALICE, client, NOW)
  assert.deepEqual(rt, { queued: false, replied: false })
  assert.equal(client.replies.length, 0)
  delete process.env.X_BOT_USER_ID
})

test("explicit requests only: any reply to one of our own posts is skipped, silently", async () => {
  process.env.X_BOT_USER_ID = BOT.id
  const client = new Client()
  client.posts.set("900", post("900", "A public English post about AI agents.", LAB))
  client.posts.set("bot-reply", post("bot-reply", "Ready. https://hypecast-zeta.vercel.app/e/abc", BOT, [{ type: "replied_to", id: "900" }]))
  const followUp = post("fu-1", "@HypeCastAI thanks!", ALICE, [{ type: "replied_to", id: "bot-reply" }])
  assert.equal(await repliesToOurPost(followUp, client), true)
  assert.deepEqual(await ingestFlash(followUp, ALICE, client, NOW), { queued: false, replied: false })
  const again = post("fu-2", "@HypeCastAI @alice @HypeCastAI make a take on this", ALICE, [{ type: "replied_to", id: "bot-reply" }])
  assert.deepEqual(await ingestFlash(again, ALICE, client, NOW), { queued: false, replied: false })
  assert.equal(client.replies.length, 0)
  assert.equal((await listFlashes()).some((job) => job.mentionId === "fu-1" || job.mentionId === "fu-2"), false)

  // A reply under someone else's post: the @HypeCastAI was typed, so it is a request.
  const underPost = post("u-1", "@labnotes @HypeCastAI", ALICE, [{ type: "replied_to", id: "900" }])
  assert.equal(await repliesToOurPost(underPost, client), false)
  // A quote of our post that tags us is still a request (quote text is typed by the author).
  const quote = post("q-1", "@HypeCastAI thoughts? https://x.com/HypeCastAI/status/1", ALICE, [{ type: "quoted", id: "bot-reply" }])
  assert.equal(await repliesToOurPost(quote, client), false)
  delete process.env.X_BOT_USER_ID
})

test("a take request gets no acknowledgement reply", async () => {
  const client = new Client()
  client.posts.set("910", post("910", "A public English post about a new open model release.", LAB))
  const result = await ingestFlash(post("take-1", "@labnotes @HypeCastAI", ALICE, [{ type: "replied_to", id: "910" }]), ALICE, client, NOW)
  assert.equal(result.queued, true)
  assert.equal(result.replied, false)
  assert.equal(client.replies.length, 0)
})

function job(lines: string[], chapters: Array<{ kind: string; lineStart: number }> | null, title = "Democratizing 3D Game Assets"): FlashJob {
  return {
    id: "eee8671a-0000-0000-0000-000000000000",
    mentionId: "zhangbei-1",
    xUserId: "1",
    handle: "bei_zhang01",
    conversationId: "c",
    rootPostId: "c",
    status: "ready",
    template: "t1",
    ackReplyPostId: null,
    readyReplyPostId: null,
    error: null,
    attempts: 0,
    mentionCreatedAt: NOW.toISOString(),
    receivedAt: NOW.toISOString(),
    readyAt: null,
    repliedAt: null,
    claimedAt: null,
    updatedAt: NOW.toISOString(),
    cachedText: {
      script: { title, language: "en", lines: lines.map((text) => ({ speaker: "mira", text })) },
      chapters: chapters?.map((c, i) => ({ id: `${c.kind}-${i}`, kind: c.kind as "story", title: c.kind, lineStart: c.lineStart })),
    },
  }
}

test("ready reply: one-line takeaway from the story chapter, then the episode link, one link, under 280", () => {
  const take = job(
    [
      "Hey, I'm Sisyphus.",
      "And I'm Fern.",
      "Today we're looking at how the wall between imagination and 3D game development is finally crumbling.",
      "The story centers on a guide by 0xKense1 that maps out a 15-step pipeline using Claude Code, Blender, and Tripo to go from a simple 2D drawing to a fully animated 3D character.",
      "So, we've seen how tools like Tripo and Claude Code are basically acting as a bridge.",
    ],
    [
      { kind: "intro", lineStart: 0 },
      { kind: "story", lineStart: 3 },
      { kind: "recap", lineStart: 4 },
    ],
  )
  const text = readyReply(take)
  assert.equal(
    text,
    "@bei_zhang01 The story centers on a guide by 0xKense1 that maps out a 15-step pipeline using Claude Code, Blender, and Tripo to go from a simple 2D drawing to a fully animated 3D character.\nhttps://hypecast-zeta.vercel.app/e/eee8671a-0000-0000-0000-000000000000\nAutomated · built by @ziying_qi",
  )
  assert.equal((text.match(/https?:\/\//g) ?? []).length, 1)
  assert.ok(twitterLength(text) <= 280)
})

test("takeaway skips host intros, filler and banned public-copy words", () => {
  const take = job(
    [
      "I am Sisyphus. We are looking at the $200 tier subscription comparison from Agent Arena.",
      "And I am Fern. Here's why this matters: the debate used to be about raw model intelligence.",
      "The headlines have been pretty startling. One lab's $200 plan delivers thousands of tasks while another delivers under a thousand.",
    ],
    null,
    "Which $200 AI subscription is the best?",
  )
  const line = takeawayFor(take)!
  assert.equal(line, "One lab's $200 plan delivers thousands of tasks while another delivers under a thousand.")
  assert.equal(stripLeadIns("So, we've seen how tools act as a bridge."), "Tools act as a bridge.")
})

test("redo in place of a job that already got a reply never replies again", async () => {
  const client = new Client()
  const done = job(["The story centers on a guide by 0xKense1 that maps out a 15-step pipeline."], null)
  done.id = "redo-job"
  done.mentionId = "redo-mention"
  done.status = "replied"
  done.readyReplyPostId = "old-ready"
  await saveFlash(done)
  // Simulate a manual redo that re-queues the job but keeps the posted reply id.
  const again = (await listFlashes()).find((j) => j.id === "redo-job")!
  again.status = "queued"
  await saveFlash(again)
  const { runFlashWorker } = await import("../lib/flash/worker")
  for (let i = 0; i < 3; i += 1) await runFlashWorker({ client, now: NOW, job: (await listFlashes()).find((j) => j.id === "redo-job") })
  assert.equal(client.replies.length, 0)
})

import assert from "node:assert/strict"
import { mkdtempSync } from "node:fs"
import { tmpdir } from "node:os"
import path from "node:path"
import test from "node:test"
import { createElement } from "react"
import { renderToStaticMarkup } from "react-dom/server"
import { classifyAngle } from "../lib/flash/angle"
import { parseMentionCommand } from "../lib/flash/commands"
import { BRIDGE_LINES, BRIDGE_TYPES, bridgeSpeaker, lensBridgeLine } from "../lib/flash/bridges"
import { buildMixScript, checkMixScript, includeParentInMix, orderMixStories, type MixStory } from "../lib/flash/mix"
import { REPLY_TEMPLATES, renderReply, type ReplyTemplateId } from "../lib/flash/reply-templates"
import { dropFromStack, memoryStackStore, publicStackItems, saveToStack, setStackStore } from "../lib/flash/stack"
import { twitterLength } from "../lib/flash/templates"
import { ingestFlash } from "../lib/flash/ingest"
import { runFlashWorker } from "../lib/flash/worker"
import { listFlashes } from "../lib/flash/store"
import { toPublicTake } from "../lib/flash/public-take"
import { StackSection } from "../components/hc/stack-section"
import type { XClient, XPost, XReply, XUser } from "../lib/x/types"

process.env.X_MOCK = "1"
process.env.HYPECAST_MOCK = "1"
process.env.APP_URL = "http://localhost:3000"
process.env.HYPECAST_DATA_DIR = mkdtempSync(path.join(tmpdir(), "hypecast-at-"))
delete process.env.X_REPLIES_ENABLED
process.env.INTENT_CLASSIFIER = "off"

const NOW = new Date("2026-12-04T18:00:00.000Z")

test("command parsing: first word after leading mentions, case-insensitive", () => {
  assert.deepEqual(parseMentionCommand("@HypeCastAI"), { command: "take", angleText: "", bare: true })
  assert.equal(parseMentionCommand("@alice @HypeCastAI SAVE!").command, "save")
  assert.equal(parseMentionCommand("@HypeCastAI later").command, "save")
  assert.equal(parseMentionCommand("@HypeCastAI Mix").command, "mix")
  assert.equal(parseMentionCommand("@HypeCastAI drop.").command, "drop")
  assert.deepEqual(parseMentionCommand("🔥 @HypeCastAI #ai mix now"), { command: "mix", angleText: "", bare: false })
  assert.equal(parseMentionCommand("@HypeCastAI mix now for founders").angleText, "for founders")
  assert.equal(parseMentionCommand("@HypeCastAI save for designers").angleText, "for designers")
  const mid = parseMentionCommand("@HypeCastAI please save this")
  assert.equal(mid.command, "take")
  assert.equal(mid.angleText, "please save this")
  assert.equal(parseMentionCommand("@HypeCastAI 🙏").bare, true)
  assert.equal(parseMentionCommand("@HypeCastAI for markets").command, "take")
})

test("angle classification and fallback", () => {
  assert.deepEqual(classifyAngle(""), { status: "none" })
  assert.deepEqual(classifyAngle("for designers"), { status: "lens", lens: "designers" })
  assert.deepEqual(classifyAngle("as a founder"), { status: "lens", lens: "founders" })
  assert.deepEqual(classifyAngle("engineer perspective"), { status: "lens", lens: "engineers" })
  assert.deepEqual(classifyAngle("for markets"), { status: "lens", lens: "markets" })
  assert.deepEqual(classifyAngle("students"), { status: "lens", lens: "students" })
  assert.deepEqual(classifyAngle("for product managers"), { status: "lens", lens: "custom" })
  assert.deepEqual(classifyAngle("lol"), { status: "fallback" })
  assert.deepEqual(classifyAngle("please save this"), { status: "fallback" })
  assert.deepEqual(classifyAngle("should I buy this stock"), { status: "fallback" })
  assert.deepEqual(classifyAngle("asdf"), { status: "fallback" })
})

test("stack: max 5, duplicates, drop, 7-day expiry", async () => {
  const store = memoryStackStore()
  const user = "u1"
  const save = (id: string, at = NOW) =>
    saveToStack({ xUserId: user, handle: "alice", post: { id, url: `https://x.com/i/web/status/${id}`, author: "bob", text: `post ${id}` }, lens: null, angleText: null }, at, store)
  for (let i = 1; i <= 5; i += 1) assert.equal((await save(String(i))).result, "saved")
  assert.equal((await save("6")).result, "full")
  assert.equal((await save("3")).result, "already")
  assert.equal((await store.list(user, NOW)).length, 5)
  assert.deepEqual(await dropFromStack(user, "2", NOW, store), { removed: true, count: 4 })
  assert.deepEqual(await dropFromStack(user, "2", NOW, store), { removed: false, count: 4 })
  const later = new Date(NOW.getTime() + 8 * 86_400_000)
  assert.equal((await store.list(user, later)).length, 0)
})

test("public stack never exposes angle wording", async () => {
  const store = memoryStackStore()
  await saveToStack({ xUserId: "u2", handle: "a", post: { id: "p", url: "u", author: "b", text: "hello" }, lens: "custom", angleText: "my secret wording" }, NOW, store)
  const pub = publicStackItems(await store.list("u2", NOW))
  assert.equal(JSON.stringify(pub).includes("secret"), false)
  assert.equal(pub[0]!.lens, "custom")
})

test("mix parent inclusion: empty stack never saves; room includes; full does not", () => {
  const s = (id: string): MixStory => ({ postId: id, url: "", author: "a", text: id, lens: null, angleText: null, fromStack: true })
  const parent = { ...s("p"), fromStack: false }
  assert.deepEqual(includeParentInMix([], parent), [])
  assert.equal(includeParentInMix([s("1")], parent).length, 2)
  assert.equal(includeParentInMix([s("1"), s("2"), s("3"), s("4"), s("5")], parent).length, 5)
  assert.equal(includeParentInMix([s("p")], parent).length, 1)
})

test("mix order: accessible first, debatable last", () => {
  const ordered = orderMixStories([
    { text: "Critics argue the benchmark fails and the hype is overrated vs rivals" },
    { text: "A small update to a notes app." },
  ])
  assert.equal(ordered[0]!.text, "A small update to a notes app.")
})

test("mix script: bridges from fixed table, alternate hosts, none after last, connect, NFA once", () => {
  const stories: MixStory[] = [1, 2, 3].map((i) => ({ postId: `s${i}`, url: `https://x.com/i/web/status/s${i}`, author: "a", text: `Story number ${i} about agents`, lens: null, angleText: null, fromStack: true }))
  const mix = buildMixScript({ handle: "alice", stories, lens: "designers" })
  const storyChapters = mix.chapters.filter((c) => c.kind === "story")
  assert.equal(storyChapters.length, 3)
  assert.ok(mix.chapters.some((c) => c.kind === "connect"))
  assert.equal(mix.bridges.length, 2)
  const speakers = mix.bridges.map((b) => b.bridge_speaker)
  assert.notEqual(speakers[0], speakers[1])
  for (const bridge of mix.bridges) assert.ok(BRIDGE_TYPES.includes(bridge.bridge_type))
  assert.ok(mix.lines.some((line) => line.text === "This mix is for designers."))
  const check = checkMixScript({ script: mix, chapters: mix.chapters, storyCount: 3, lens: "designers" })
  assert.deepEqual(check.problems, [])

  const markets = buildMixScript({ handle: "alice", stories, lens: "markets" })
  assert.equal(markets.lines.filter((l) => l.text.includes("This is not financial advice.")).length, 1)

  const one = buildMixScript({ handle: "alice", stories: stories.slice(0, 1), lens: null })
  assert.equal(one.bridges.length, 0)
  assert.equal(one.chapters.some((c) => c.kind === "connect"), false)
  assert.equal(bridgeSpeaker("mira"), "ren")
  for (const type of BRIDGE_TYPES) assert.ok(BRIDGE_LINES[type].length >= 3)
  assert.equal(lensBridgeLine("same_theme", "Same fight, different arena —", "custom"), "Same fight from this angle, different arena —")
})

test("reply templates: worst case <= 280, signature kept, variants stable, no angle echo", () => {
  const handle = "a".repeat(15)
  const url = `https://hypecast-zeta.vercel.app/e/${"0".repeat(36)}?r=1`
  const ids = Object.keys(REPLY_TEMPLATES) as ReplyTemplateId[]
  for (const id of ids) {
    for (const lens of ["designers", "founders", "engineers", "markets", "students", "custom"] as const) {
      for (const mention of ["1", "22", "333", "4444", "55555"]) {
        const text = renderReply(id, mention, { handle, url, n: 5, min: 10, lens, third: true })
        assert.ok(twitterLength(text) <= 280, `${id} is ${twitterLength(text)}: ${text}`)
        assert.match(text, /Automated · built by @ziying_qi$/)
        assert.equal(renderReply(id, mention, { handle, url, n: 5, min: 10, lens, third: true }), text)
      }
    }
  }
})

class Client implements XClient {
  posts = new Map<string, XPost>()
  replies: XReply[] = []
  async getMentions() {
    return { posts: [], users: [] }
  }
  async getPost(id: string) {
    return this.posts.get(id) ?? null
  }
  async searchConversation() {
    return []
  }
  async replyTo(postId: string, text: string) {
    const reply = { id: `r-${this.replies.length + 1}`, inReplyTo: postId, text }
    this.replies.push(reply)
    return reply
  }
  repliesFor(id: string) {
    return this.replies.filter((r) => r.inReplyTo === id)
  }
}

const alice: XUser = { id: "42", username: "alice", createdAt: "2020-01-01T00:00:00.000Z" }

function mention(id: string, text: string, parent: string | null): XPost {
  return {
    id,
    text,
    authorId: alice.id,
    conversationId: parent ?? id,
    createdAt: NOW.toISOString(),
    referencedTweets: parent ? [{ type: "replied_to", id: parent }] : undefined,
    author: alice,
  }
}

test("ingest: save, already saved, full, drop, empty mix, mix consumes stack on success", async () => {
  const store = memoryStackStore()
  setStackStore(store)
  const client = new Client()
  for (let i = 1; i <= 7; i += 1) {
    client.posts.set(`90${i}`, { id: `90${i}`, text: `Public English post ${i} about AI agents.`, authorId: "77", conversationId: `90${i}`, createdAt: NOW.toISOString(), author: { id: "77", username: "labnotes" } })
  }

  // empty-stack mix: one reply, nothing saved, no job
  await ingestFlash(mention("7001", "@HypeCastAI mix", "901"), alice, client, NOW)
  assert.equal(client.repliesFor("7001").length, 1)
  assert.match(client.repliesFor("7001")[0]!.text, /save/)
  assert.equal((await store.list(alice.id, NOW)).length, 0)

  // save x5 with angle on one
  await ingestFlash(mention("7002", "@HypeCastAI save for designers", "901"), alice, client, NOW)
  for (let i = 2; i <= 5; i += 1) await ingestFlash(mention(`70${10 + i}`, "@HypeCastAI later", `90${i}`), alice, client, NOW)
  assert.equal((await store.list(alice.id, NOW)).length, 5)
  assert.match(client.repliesFor("7002")[0]!.text, /Saved.*\(1\/5\)/)
  assert.equal(client.repliesFor("7002")[0]!.text.includes("designers"), false)

  // already saved
  await ingestFlash(mention("7030", "@HypeCastAI save", "901"), alice, client, NOW)
  assert.match(client.repliesFor("7030")[0]!.text, /Already in your stack \(5\/5\)/)

  // 6th → full
  await ingestFlash(mention("7031", "@HypeCastAI save", "906"), alice, client, NOW)
  assert.match(client.repliesFor("7031")[0]!.text, /full|5 of 5/)
  assert.equal((await store.list(alice.id, NOW)).length, 5)

  // drop
  await ingestFlash(mention("7032", "@HypeCastAI drop", "905"), alice, client, NOW)
  assert.match(client.repliesFor("7032")[0]!.text, /Removed from your stack \(4\/5\)/)
  await ingestFlash(mention("7033", "@HypeCastAI drop", "905"), alice, client, NOW)
  assert.match(client.repliesFor("7033")[0]!.text, /wasn't in your stack/)
  // drop with no parent: ignored
  const before = client.replies.length
  await ingestFlash(mention("7034", "@HypeCastAI drop", null), alice, client, NOW)
  assert.equal(client.replies.length, before)

  // save/drop notices never count as takes
  const notices = (await listFlashes()).filter((job) => job.template && ["sv", "as", "sf", "mxe", "dr"].includes(job.template))
  assert.ok(notices.length >= 5)

  // mix: R0 + R1, kind=mix, stack consumed after success
  await ingestFlash(mention("7040", "@HypeCastAI mix", "907"), alice, client, NOW)
  // 2026-12-07: no "mixing started" acknowledgement; the ready reply is the only reply.
  assert.equal(client.repliesFor("7040").length, 0)
  const mixJob = (await listFlashes()).find((job) => job.mentionId === "7040")!
  assert.equal(mixJob.cachedText.kind, "mix")
  // parent 907 not stacked and room (4) → included = 5
  assert.equal(mixJob.cachedText.mixStories?.length, 5)
  for (let i = 0; i < 3; i += 1) await runFlashWorker({ client, now: NOW })
  const done = (await listFlashes()).find((job) => job.mentionId === "7040")!
  assert.ok(done.status === "ready" || done.status === "replied", done.status)
  assert.equal(client.repliesFor("7040").length, 1)
  assert.match(client.repliesFor("7040")[0]!.text, /\/e\//)
  assert.equal((client.repliesFor("7040")[0]!.text.match(/https?:\/\//g) ?? []).length, 1)
  const remaining = await store.list(alice.id, NOW)
  assert.equal(remaining.length, 0)
  const pub = toPublicTake(done)
  assert.equal(pub.kind, "mix")
  assert.ok((pub.chapters?.length ?? 0) >= 3)

  const html = renderToStaticMarkup(createElement(StackSection, { items: [] }))
  assert.match(html, /Stack · 0\/5/)
  assert.match(html, /disabled/)
  setStackStore(null)
})

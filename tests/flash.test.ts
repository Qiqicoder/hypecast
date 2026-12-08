import assert from "node:assert/strict"
import { mkdtempSync } from "node:fs"
import { tmpdir } from "node:os"
import path from "node:path"
import { createElement } from "react"
import { renderToStaticMarkup } from "react-dom/server"
import test from "node:test"
import { EpisodeView } from "../components/hc/episode-view"
import { takeToEpisode } from "../components/hc/build-episode"
import { TakeWaiting } from "../components/hc/take-experience"
import { readEpisodeAudio } from "../lib/jobs/store"
import { pacificDay } from "../lib/flash/limits"
import { buildFlashScript, wordCount } from "../lib/flash/script"
import { listFlashes, saveFlash, usageFor } from "../lib/flash/store"
import {
  templateD1,
  templateR0,
  templateR1,
  templateR1Text,
  templateS1,
  templateT2,
  templateT3,
  templateT4,
  textForXReply,
  twitterLength,
} from "../lib/flash/templates"
import { runFlashWorker } from "../lib/flash/worker"
import { pollMentions } from "../lib/x/poll"
import type { XClient, XPost, XReply, XUser } from "../lib/x/types"
import { GET as flashRoute } from "../app/api/cron/flash-worker/route"

process.env.X_MOCK = "1"
process.env.HYPECAST_MOCK = "1"
process.env.CRON_SECRET = "test-secret"
process.env.APP_URL = "http://localhost:3000"
process.env.HYPECAST_DATA_DIR = mkdtempSync(path.join(tmpdir(), "hypecast-flash-"))
delete process.env.HYPECAST_PAUSED
delete process.env.X_REPLIES_ENABLED
process.env.INTENT_CLASSIFIER = "off"

const START = new Date("2026-12-02T18:00:00.000Z")

test("flash templates, one reply per path, and a crash does not double-post", async () => {
  const handle = "a".repeat(15)
  const url = `https://hypecast.example/${"u".repeat(80)}`
  const readyUrl = `${url}?r=1`
  const samples = [
    templateR0(handle, url),
    templateR1(handle, readyUrl, 3),
    templateR1Text(handle, readyUrl),
    templateT2(handle, url),
    templateT3(handle, url),
    templateT4(handle, "failed", url),
    templateT4(handle, "protected", url),
    templateT4(handle, "deleted", url),
    templateT4(handle, "non_english", url),
    templateT4(handle, "timeout", url),
    templateD1(handle, url),
    templateS1(handle, url),
  ]
  for (const sample of samples) {
    assert.ok(twitterLength(sample) <= 280, sample)
    assert.match(sample, /Automated · built by @ziying_qi/)
    assert.equal(textForXReply(sample, handle).startsWith(`@${handle}`), false)
  }
  assert.match(templateT2(handle, url), /Automated · built by @ziying_qi$/)
  assert.match(templateR0(handle, url), /On it\. Your take is cooking/)
  assert.match(templateR1(handle, readyUrl, 1), /Ready\./)
  assert.doesNotMatch(templateR1(handle, readyUrl, 1), /Sisyphus|Fern/)
  assert.match(templateR1(handle, readyUrl, 3), /That was your 3rd of 3 today\.$/)
  assert.equal(/That was your 3rd of 3 today/.test(templateR1(handle, readyUrl, 2)), false)
  assert.match(templateR1Text(handle, readyUrl), /text first, audio didn't land/)
  assert.match(templateT2(handle, url), /Almost —/)
  assert.match(templateT3(handle, url), /midnight PT —/)
  assert.match(templateT4(handle, "timeout", url), /took too long/)
  assert.match(templateT4(handle, "failed", url), /We couldn't make a take on this one\./)
  assert.match(templateT4(handle, "protected", url), /protected account/)
  assert.match(templateT4(handle, "deleted", url), /may have been deleted/)
  assert.match(templateT4(handle, "non_english", url), /only read English/)
  const words = wordCount(buildFlashScript({ title: "ignored" }))
  assert.ok(words >= 180 && words <= 320, `script is ${words} words`)
  const zhRequest = buildFlashScript({ title: "ignored", language: "zh" })
  assert.equal(zhRequest.language, "en")
  const zhWords = wordCount(zhRequest)
  assert.ok(zhWords >= 180 && zhWords <= 320, `zh request still yields an English script of ${zhWords} words`)
  assert.equal(zhRequest.lines[0]?.speaker, "ren")
  assert.match(zhRequest.lines[0]?.text ?? "", /Sisyphus/)
  assert.ok(zhRequest.coverHook)
  assert.ok(zhRequest.coverMotif)

  const unauthorized = await flashRoute(new Request("http://localhost/api/cron/flash-worker"))
  assert.equal(unauthorized.status, 401)

  const client = new ScriptedClient()
  const alice = user("42", "alice")
  const roots = ["8101", "8102", "8103", "8104"]
  for (const id of roots) client.posts.set(id, root(id, "A public English thread about a failed eval run."))
  const clock = { time: START.getTime() }
  const at = () => new Date(clock.time)
  const posts = roots.map((id, index) => reply(`5${index}01`, alice, id, `@HypeCastAI take ${index}`))
  client.queue(posts[0]!)
  await pollMentions({ client, now: at() })
  await drain(client, at())
  const firstReplies = client.repliesFor("5001")
  // 2026-12-07: no acknowledgement reply; the ready reply is the only reply.
  assert.equal(firstReplies.length, 1)
  const [readyText] = [firstReplies[0]!.text]
  assert.doesNotMatch(readyText, /On it|Got it|cooking/)
  assert.equal(readyText.includes("?r=1"), false)
  assert.equal((readyText.match(/https?:\/\//g) ?? []).length, 1, "exactly the episode link")
  assert.match(readyText, /\/e\//)
  assert.match(readyText, /Automated · built by @ziying_qi/)
  assert.doesNotMatch(readyText, /Sisyphus|Fern|two hosts|two cats|both sides|debate|60-second/i)
  const ready = (await listFlashes()).find((job) => job.mentionId === "5001")
  assert.equal(ready?.template, "t1")
  assert.ok(ready?.cachedText.audioUrl)
  const audio = await readEpisodeAudio(ready!.id)
  assert.ok(audio && audio.length > 100)

  const beforeSecond = client.replies.length
  const again = await pollMentions({ client, now: at() })
  assert.equal(again.scanned, 0)
  assert.equal(client.replies.length, beforeSecond)
  assert.equal((await listFlashes()).filter((job) => job.mentionId === "5001").length, 1)

  clock.time += 1000
  client.queue(posts[1]!)
  await pollMentions({ client, now: at() })
  await drain(client, at())
  clock.time += 1000
  client.queue(posts[2]!)
  await pollMentions({ client, now: at() })
  await drain(client, at())
  // 2026-12-07: the ready reply is just the takeaway and the episode link; no "3rd of 3" note.
  assert.equal(client.repliesFor("5201").length, 1)
  assert.doesNotMatch(client.repliesFor("5201")[0]!.text, /3rd of 3/)

  clock.time += 1000
  client.queue(posts[3]!)
  await pollMentions({ client, now: at() })
  assert.match(client.repliesFor("5301")[0]!.text, /That's 3 takes today — that's the limit|today's limit of 3 takes/)
  const told = client.replies.length
  clock.time += 1000
  client.posts.set("8105", root("8105", "A fifth English thread."))
  client.queue(reply("5401", alice, "8105", "@HypeCastAI one more"))
  await pollMentions({ client, now: at() })
  assert.equal(client.replies.length, told)
  assert.equal((await listFlashes()).some((job) => job.mentionId === "5401"), false)

  clock.time += 1000
  client.queue(reply("5501", alice, "8101", "@HypeCastAI same thread"))
  await pollMentions({ client, now: at() })
  assert.equal(client.repliesFor("5501").length, 1)
  assert.match(client.repliesFor("5501")[0]!.text, /We already made a take on this one/)

  clock.time += 1000
  client.queue(bare("5601", alice, "@HypeCastAI"))
  await pollMentions({ client, now: at() })
  assert.match(client.repliesFor("5601")[0]!.text, /^Almost[. —]/)
  const bareCount = client.replies.length
  clock.time += 1000
  client.queue(bare("5602", alice, "@HypeCastAI again"))
  await pollMentions({ client, now: at() })
  assert.equal(client.replies.length, bareCount)

  const carol = user("45", "carol")
  clock.time += 1000
  client.posts.set("8200", root("8200", "Carol's thread."))
  client.queue(reply("5701", carol, "8200", "@HypeCastAI stop"))
  await pollMentions({ client, now: at() })
  assert.match(client.repliesFor("5701")[0]!.text, /Got it, we won't reply to you again/)
  const stopped = client.replies.length
  clock.time += 1000
  client.posts.set("8201", root("8201", "Another of Carol's threads."))
  client.queue(reply("5702", carol, "8201", "@HypeCastAI hello again"))
  await pollMentions({ client, now: at() })
  assert.equal(client.replies.length, stopped)

  const pat = user("50", "pat")
  clock.time += 1000
  client.posts.set("8301", { ...root("8301", "Hidden."), visibility: "protected" })
  client.queue(reply("5801", pat, "8301", "@HypeCastAI read this"))
  await pollMentions({ client, now: at() })
  await drain(client, at())
  assert.equal(client.repliesFor("5801").length, 1)
  assert.ok(client.repliesFor("5801").some((reply) => /protected account/.test(reply.text)))
  assert.ok(client.repliesFor("5801").some((reply) => /doesn't count toward your 3 today/.test(reply.text)))

  const dee = user("51", "dee")
  clock.time += 1000
  client.queue(reply("5802", dee, "8302", "@HypeCastAI missing root"))
  await pollMentions({ client, now: at() })
  await drain(client, at())
  assert.equal(client.repliesFor("5802").length, 1)
  assert.ok(client.repliesFor("5802").some((reply) => /may have been deleted/.test(reply.text)))

  const lin = user("52", "lin")
  clock.time += 1000
  client.posts.set("8303", root("8303", "これはひらがなだけのスレッドですよ"))
  client.queue(reply("5803", lin, "8303", "@HypeCastAI 日本語"))
  await pollMentions({ client, now: at() })
  await drain(client, at())
  assert.equal(client.repliesFor("5803").length, 1)
  assert.ok(client.repliesFor("5803").some((reply) => /only read English/.test(reply.text)))

  const boom = user("53", "boom")
  clock.time += 1000
  client.posts.set("8304", root("8304", "This one will throw while it is read."))
  client.queue(reply("5804", boom, "8304", "@HypeCastAI boom"))
  await pollMentions({ client, now: at() })
  client.failReads = true
  await runFlashWorker({ client, now: at() })
  assert.equal(client.repliesFor("5804").length, 0)
  await runFlashWorker({ client, now: at() })
  client.failReads = false
  assert.equal(client.repliesFor("5804").length, 1)
  assert.ok(client.repliesFor("5804").some((reply) => /couldn't make a take on this one/.test(reply.text)))
  const day = pacificDay(at())
  const counted = (await listFlashes()).filter(
    (job) => job.handle === "boom" && pacificDay(new Date(job.receivedAt)) === day && job.template === "t1",
  )
  assert.equal(counted.length, 0)

  process.env.FLASH_AUDIO_DAILY_CAP = "0"
  const mia = user("54", "mia")
  clock.time += 1000
  client.posts.set("8305", root("8305", "Transcript only, the audio cap is already spent."))
  client.queue(reply("5805", mia, "8305", "@HypeCastAI quiet"))
  await pollMentions({ client, now: at() })
  await drain(client, at())
  delete process.env.FLASH_AUDIO_DAILY_CAP
  const quiet = (await listFlashes()).find((job) => job.mentionId === "5805")
  assert.equal(quiet?.cachedText.transcriptOnly, true)
  assert.equal(client.repliesFor("5805").length, 1)
  assert.ok(client.repliesFor("5805").some((reply) => /Text version; the audio didn't land/.test(reply.text) && !reply.text.includes("?r=1")))

  const ned = user("55", "ned")
  clock.time += 1000
  client.posts.set("8306", root("8306", "Hold the reply because the daily reply cap is full."))
  client.queue(reply("5806", ned, "8306", "@HypeCastAI hold this"))
  await pollMentions({ client, now: at() })
  const usage = await usageFor(day)
  process.env.X_REPLY_DAILY_CAP = String(usage.replies)
  const heldBefore = client.replies.length
  await drain(client, at())
  assert.equal(client.replies.length, heldBefore)
  const held = (await listFlashes()).find((job) => job.mentionId === "5806")
  assert.equal(held?.status, "ready")
  assert.equal(held?.readyReplyPostId, null)
  assert.equal(held?.ackReplyPostId, null)
  delete process.env.X_REPLY_DAILY_CAP
  await drain(client, at())
  assert.equal(client.repliesFor("5806").length, 1)

  const crashUser = user("58", "crash")
  clock.time += 1000
  client.posts.set("8309", root("8309", "The worker dies after the claim and must not reply twice."))
  client.queue(reply("5810", crashUser, "8309", "@HypeCastAI crash"))
  await pollMentions({ client, now: at() })
  const crashed = (await listFlashes()).find((job) => job.mentionId === "5810")!
  crashed.status = "writing"
  crashed.claimedAt = new Date(at().getTime() - 4 * 60 * 1000).toISOString()
  crashed.attempts = 1
  await saveFlash(crashed)
  const repliesBeforeCrash = client.replies.length
  await runFlashWorker({ client, now: at() })
  assert.equal(client.repliesFor("5810").length, 1)
  assert.equal(client.replies.length, repliesBeforeCrash + 1)
  await runFlashWorker({ client, now: at() })
  assert.equal(client.repliesFor("5810").length, 1)

  process.env.FLASH_MAX_USERS_PER_DAY = "1"
  const extra = user("56", "extra")
  clock.time += 1000
  client.posts.set("8310", root("8310", "Over the distinct user cap."))
  client.queue(reply("5820", extra, "8310", "@HypeCastAI late"))
  const usersBefore = client.replies.length
  await pollMentions({ client, now: at() })
  delete process.env.FLASH_MAX_USERS_PER_DAY
  assert.equal(client.replies.length, usersBefore)
  assert.equal((await listFlashes()).some((job) => job.mentionId === "5820"), false)

  process.env.HYPECAST_PAUSED = "true"
  clock.time += 1000
  client.queue(reply("5821", alice, "8101", "@HypeCastAI while paused"))
  const paused = await pollMentions({ client, now: at() })
  delete process.env.HYPECAST_PAUSED
  assert.equal(paused.scanned, 0)

  process.env.X_REPLIES_ENABLED = "false"
  const dry = user("57", "dry")
  clock.time += 1000
  client.posts.set("8311", root("8311", "Dry run still finishes the take."))
  client.queue(reply("5822", dry, "8311", "@HypeCastAI dry"))
  await pollMentions({ client, now: at() })
  const dryBefore = client.replies.length
  await drain(client, at())
  delete process.env.X_REPLIES_ENABLED
  assert.equal(client.replies.length, dryBefore)
  const dryJob = (await listFlashes()).find((job) => job.mentionId === "5822")
  assert.equal(dryJob?.readyReplyPostId, "dry-run")

  const queued = renderToStaticMarkup(
    createElement(TakeWaiting, {
      waited: 0,
      data: {
        found: true,
        id: "1",
        handle: "ada",
        status: "queued",
        step: 1,
        eta_label: "",
      },
    }),
  )
  assert.match(queued, /Your episode is cooking/)
  assert.match(queued, /@ada/)
  assert.match(queued, /take/i)
  const reading = renderToStaticMarkup(
    createElement(TakeWaiting, { waited: 0, data: { found: true, handle: "ada", status: "reading", step: 2, eta_label: "" } }),
  )
  assert.match(reading, /Your episode is cooking/)
  assert.match(reading, /Reading the original post/)
  const writing = renderToStaticMarkup(
    createElement(TakeWaiting, { waited: 0, data: { found: true, handle: "ada", status: "writing", step: 3, eta_label: "" } }),
  )
  assert.match(writing, /Your episode is cooking/)
  const voicing = renderToStaticMarkup(
    createElement(TakeWaiting, { waited: 0, data: { found: true, handle: "ada", status: "voicing", step: 4, eta_label: "" } }),
  )
  assert.match(voicing, /Recording the voices/)
  const almost = renderToStaticMarkup(
    createElement(TakeWaiting, { waited: 0, data: { found: true, handle: "ada", status: "almost_ready", step: 5, eta_label: "" } }),
  )
  assert.match(almost, /Your episode is cooking/)
  assert.match(almost, /Putting your take together/)
  const player = renderToStaticMarkup(
    createElement(EpisodeView, {
      episode: takeToEpisode({
        found: true,
        handle: "ada",
        status: "ready",
        title: "Both sides",
        audio_url: "/api/episodes/1/audio",
        share_url: "https://example.com/e/1",
        script: { title: "Both sides", lines: [{ speaker: "hype", text: "The claim.", source_url: "https://x.com/i/status/1" }] },
      }),
    }),
  )
  assert.match(player, /Both sides/)
  assert.match(player, /Play/)
  assert.match(player, /Fern/)
  assert.match(player, /api\/episodes\/1\/audio/)
  const textOnly = renderToStaticMarkup(
    createElement(EpisodeView, {
      episode: takeToEpisode({ found: true, handle: "ada", status: "replied", transcript_only: true, share_url: "https://example.com/e/1" }),
    }),
  )
  assert.match(textOnly, /Audio isn/)
  assert.match(textOnly, /transcript is below/)
  const missing = renderToStaticMarkup(createElement(TakeWaiting, { data: { found: false }, waited: 0 }))
  assert.match(missing, /Looking up this take/)
  const gone = renderToStaticMarkup(createElement(TakeWaiting, { data: { found: false }, waited: 16_000 }))
  assert.match(gone, /find that take/)
})

async function drain(client: XClient, now: Date): Promise<void> {
  for (let i = 0; i < 6; i += 1) {
    const job = await runFlashWorker({ client, now })
    if (!job) return
  }
}

function user(id: string, username: string): XUser {
  return { id, username, name: username, createdAt: "2020-01-01T00:00:00.000Z", profileImageUrl: "https://example.com/a.jpg" }
}

function root(id: string, text: string): XPost {
  return { id, text, authorId: "77", conversationId: id, createdAt: START.toISOString(), author: user("77", "lab") }
}

function reply(id: string, author: XUser, conversationId: string, text: string): XPost {
  return {
    id,
    text,
    authorId: author.id,
    author,
    conversationId,
    createdAt: START.toISOString(),
    referencedTweets: [{ type: "replied_to", id: conversationId }],
  }
}

function bare(id: string, author: XUser, text: string): XPost {
  return { id, text, authorId: author.id, author, conversationId: id, createdAt: START.toISOString() }
}

class ScriptedClient implements XClient {
  readonly replies: XReply[] = []
  readonly posts = new Map<string, XPost>()
  readonly mentions: XPost[] = []
  failReads = false

  queue(post: XPost): void {
    this.mentions.push(post)
  }

  repliesFor(id: string): XReply[] {
    return this.replies.filter((reply) => reply.inReplyTo === id)
  }

  async getMentions(sinceId?: string) {
    const posts = this.mentions.filter((post) => (sinceId ? BigInt(post.id) > BigInt(sinceId) : true))
    const newestId = posts.length ? posts[posts.length - 1]!.id : sinceId
    const users = new Map<string, XUser>()
    for (const post of posts) if (post.author) users.set(post.author.id, post.author)
    return { posts, users: [...users.values()], newestId }
  }

  async getPost(id: string): Promise<XPost | null> {
    if (this.failReads) throw new Error("read failed")
    return this.posts.get(id) ?? null
  }

  async searchConversation(): Promise<XPost[]> {
    return []
  }

  async replyTo(postId: string, text: string): Promise<XReply> {
    const reply = { id: `reply-${postId}-${this.replies.length + 1}`, inReplyTo: postId, text }
    this.replies.push(reply)
    return reply
  }
}

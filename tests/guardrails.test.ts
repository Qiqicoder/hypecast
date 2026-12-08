import assert from "node:assert/strict"
import { mkdtempSync } from "node:fs"
import { tmpdir } from "node:os"
import path from "node:path"
import test from "node:test"

process.env.X_MOCK = "1"
process.env.HYPECAST_MOCK = "1"
process.env.APP_URL = "https://hypecast-zeta.vercel.app"
process.env.HYPECAST_DATA_DIR = mkdtempSync(path.join(tmpdir(), "hypecast-guard-"))
delete process.env.SUPABASE_URL

import { READY_FRAMES, frameForMention, frameLead, nextFrameIndex } from "../lib/flash/reply-frames"
import { MIN_SOURCE_CHARS, ON_TOPIC_MIN_SCORE, onTopicScore, storyBody, unreadableStories } from "../lib/flash/source-guard"
import { templateT4, twitterLength } from "../lib/flash/templates"
import type { MixStory } from "../lib/flash/mix"
import type { JobResearch } from "../lib/flash/research"

const story = (postId: string, text: string): MixStory => ({ postId, url: `https://x.com/i/status/${postId}`, author: "a", text, lens: null, angleText: null, fromStack: false })
const research = (postId: string, sources: { sid: string; kind: string; text: string }[]): JobResearch =>
  ({ stories: [{ storyIndex: 1, postId, url: "", author: "a", sources, xCalls: 0, xPostsRead: 0, visionCalls: 0, articleFetches: 0 }], xCalls: 0, xPostsRead: 0 }) as unknown as JobResearch

test("sufficiency: an unreadable article card with only replies around it is unreadable", () => {
  const r = research("zb", [
    { sid: "S1", kind: "post", text: "https://t.co/ISlr85tQ5Y" },
    { sid: "S1-R1", kind: "reply", text: "Pixel art styles like Metal Slug are becoming a niche for indie game developers using specialized tools." },
    { sid: "S1-R2", kind: "reply", text: "Love the pixel art workflows, very specific market for pixel tools and styles." },
  ])
  assert.deepEqual(unreadableStories([story("zb", "https://t.co/ISlr85tQ5Y")], r), [1])
})

test("sufficiency: a readable post body passes, even a short headline", () => {
  const r = research("b", [{ sid: "S1", kind: "post", text: "BREAKING: Bitcoin crashes under $45,000 and ETH falls under $1,400" }])
  assert.equal(unreadableStories([story("b", "")], r), null)
  assert.ok(storyBody(story("b", ""), r, 0).length >= MIN_SOURCE_CHARS)
})

test("on-topic: a script built from replies about another topic scores below the threshold", () => {
  const article = "Create 3D Game Models for Free: Opus 5.5 + Blender + Tripo (15 Steps). A guide to turning a drawing into a 3D game character with Claude Code and Blender."
  const pixelScript = "Welcome to HypeCast. Today: pixel art. Metal Slug style pixel art is coming back. Specialized pixel tools help indie developers. Pixel workflows and pixel styles."
  assert.ok(onTopicScore(pixelScript, article) < ON_TOPIC_MIN_SCORE)
  const good = "Welcome to HypeCast. Today we look at making 3D game models for free with Claude Code, Blender and Tripo. The guide has 15 steps from a drawing to a game character."
  assert.ok(onTopicScore(good, article) >= ON_TOPIC_MIN_SCORE)
})

test("frames: 8 frames, rotation never repeats back to back, durable per mention", async () => {
  assert.equal(READY_FRAMES.length, 8)
  assert.equal(nextFrameIndex(null), 0)
  assert.equal(nextFrameIndex(7), 0)
  const seen: number[] = []
  for (let i = 0; i < 10; i += 1) seen.push(await frameForMention(`m-${i}`))
  for (let i = 1; i < seen.length; i += 1) assert.notEqual(seen[i], seen[i - 1])
  assert.deepEqual(seen.slice(0, 8), [0, 1, 2, 3, 4, 5, 6, 7])
  assert.equal(await frameForMention("m-3"), seen[3], "a retry of the same mention reuses its frame")
})

test("frames: every frame keeps one link and the footer, within 280", () => {
  const takeaway = "AI tools now let someone with no 3D experience turn a drawing into an animated game model."
  const url = "https://hypecast-zeta.vercel.app/e/abc"
  READY_FRAMES.forEach((_, i) => {
    const text = `${frameLead("a_long_handle_123", i, takeaway)}\n${url}\nAutomated · built by @ziying_qi`
    assert.equal((text.match(/https?:\/\//g) ?? []).length, 1)
    assert.ok(text.endsWith("Automated · built by @ziying_qi"))
    assert.ok(twitterLength(text) <= 280, `frame ${i}: ${twitterLength(text)}`)
  })
})

test("guard failure replies keep the footer and have no link", () => {
  assert.equal(templateT4("alice", "unreadable"), "@alice We couldn't read the full post on this one. It doesn't count toward your 3 today.\nAutomated · built by @ziying_qi")
  assert.ok(!/https?:\/\//.test(templateT4("alice", "off_topic")))
  assert.ok(templateT4("alice", "off_topic").endsWith("Automated · built by @ziying_qi"))
})

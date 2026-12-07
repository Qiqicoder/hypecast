import assert from "node:assert/strict"
import test from "node:test"
import { articleSourceText } from "../lib/x/article"
import { researchPromptBlock, researchStories } from "../lib/flash/research"
import { storyIsXArticle } from "../lib/flash/mix"

const ARTICLE = {
  title: "Create 3D Game Models for Free: Opus 5.5 + Blender + Tripo (15 Steps)",
  plain_text:
    "The people telling you 3D is hard are the same people selling you the course. I made it free.\nYou can make game-ready 3D models in Blender, which is free, with Opus writing the code.",
}

test("articleSourceText joins title and body, and ignores non-article posts", () => {
  assert.equal(articleSourceText(undefined), null)
  assert.equal(articleSourceText({}), null)
  const text = articleSourceText(ARTICLE)!
  assert.ok(text.startsWith(ARTICLE.title))
  assert.match(text, /game-ready 3D models in Blender/)
})

test("research uses an X Article's title and body as the primary source", async () => {
  const requested: string[] = []
  const fetchImpl = (async (input: string | URL | Request) => {
    const url = new URL(String(input))
    if (url.pathname.endsWith("/2/tweets")) {
      requested.push(url.searchParams.get("tweet.fields") ?? "")
      return Response.json({
        data: [{ id: "200", text: "https://t.co/ISlr85tQ5Y", author_id: "u1", conversation_id: "200", article: ARTICLE }],
        includes: { users: [{ id: "u1", username: "0xKense1" }] },
      })
    }
    const query = url.searchParams.get("query") ?? ""
    if (query.startsWith("conversation_id:")) {
      return Response.json({
        data: [{ id: "201", text: "@0xKense1 What about 2d pixled games like metal slug what ai should we use", author_id: "u2", public_metrics: { like_count: 1 } }],
        includes: { users: [{ id: "u2", username: "A_H_0_M" }] },
      })
    }
    return Response.json({ data: [] })
  }) as typeof fetch
  const prev = process.env.X_BEARER_TOKEN
  process.env.X_BEARER_TOKEN = "test"
  try {
    const r = await researchStories(
      [{ postId: "200", url: "https://x.com/0xKense1/status/200", author: "0xKense1", text: "https://t.co/ISlr85tQ5Y" }],
      { fetchImpl, describeImage: async () => null, fetchArticleText: async () => null },
    )
    assert.ok(requested.some((fields) => fields.split(",").includes("article")), "tweet.fields must request article")
    const root = r.stories[0]!.sources.find((s) => s.sid === "S1")!
    assert.equal(root.xArticle, true)
    assert.match(root.text, /Create 3D Game Models for Free/)
    assert.match(root.text, /game-ready 3D models in Blender/)
    assert.equal(r.stories[0]!.sources[0]!.sid, "S1", "the article is the first source")
    assert.ok(storyIsXArticle("200", r))
    const block = researchPromptBlock(r)
    assert.match(block, /X ARTICLE \(long-form; this article is the primary source/)
  } finally {
    if (prev === undefined) delete process.env.X_BEARER_TOKEN
    else process.env.X_BEARER_TOKEN = prev
  }
})

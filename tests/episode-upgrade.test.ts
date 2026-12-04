import assert from "node:assert/strict"
import test from "node:test"
import { asksToMix, classifyMention, namedLensesInText, parseClassifierOutput, type Classifier } from "../lib/flash/intent"
import { ensureShowSignoff, lensPhrase, SHOW_SIGNOFF_BYE, SHOW_SIGNOFF_INVITE } from "../lib/flash/show"
import { MIX_WORD_BANDS } from "../lib/flash/mix"
import { keyEntities, relatedQuery, researchStories } from "../lib/flash/research"
import { PACK_MIX } from "../lib/audio/music-pack"

const ZIYING = "@arena @GoogleDeepMind @SemiAnalysis_ @HypeCastAI compare these and what does that mean to designers/engineers? then mix these 3 news"
const mock = (out: unknown): Classifier => async () => out

test("mix request anywhere in the text (Ziying's exact sentence) becomes mix", async () => {
  assert.equal(asksToMix(ZIYING), true)
  assert.equal(asksToMix("@HypeCastAI don't mix yet, just save it"), false)
  assert.equal(asksToMix("@HypeCastAI put these together into one episode"), true)
  // Classifier says take_now; the deterministic mix request wins.
  const r = await classifyMention(ZIYING, true, mock({ intent: "take_now", intent_confidence: 0.9, lens: "designers", lens_confidence: 0.9, lens_note: "" }))
  assert.equal(r.intent, "mix")
  assert.equal(r.mixRequested, true)
  // Leading save shortcut stays save.
  const save = await classifyMention("@HypeCastAI save and mix later", true, mock({ intent: "save", intent_confidence: 0.9, lens: "none", lens_confidence: 0, lens_note: "" }))
  assert.equal(save.intent, "save")
})

test("two lenses: designers + engineers, lens_note kept for named lenses", async () => {
  assert.deepEqual(namedLensesInText(ZIYING), ["designers", "engineers"])
  const r = await classifyMention(
    ZIYING,
    true,
    mock({ intent: "mix", intent_confidence: 0.9, lens: "designers", lenses: ["designers"], lens_confidence: 0.9, lens_note: "compare the plans and what they mean for designers and engineers" }),
  )
  assert.deepEqual(r.lenses, ["designers", "engineers"])
  assert.equal(r.lens, "designers")
  assert.equal(r.lensNote, "compare the plans and what they mean for designers and engineers")
  const parsed = parseClassifierOutput({ intent: "mix", intent_confidence: 0.8, lens: "none", lenses: ["engineers", "designers", "engineers"], lens_confidence: 0.8, lens_note: "x" })
  assert.deepEqual(parsed?.lenses, ["engineers", "designers"])
  assert.equal(lensPhrase(["designers", "engineers"]), "designers and engineers")
  // Deterministic fallback (classifier down) also finds both groups and the mix request.
  const boom: Classifier = async () => {
    throw new Error("timeout")
  }
  const fb = await classifyMention(ZIYING, true, boom)
  assert.equal(fb.intent, "mix")
  assert.deepEqual(fb.lenses, ["designers", "engineers"])
  assert.ok(fb.lensNote)
})

test("warm sign-off closes the script", () => {
  const script = ensureShowSignoff({
    title: "t",
    language: "en" as const,
    lines: [
      { speaker: "ren" as const, text: "Hey, I'm Sisyphus." },
      { speaker: "mira" as const, text: "Body." },
      { speaker: "mira" as const, text: "Reply @HypeCastAI under any thread. Reply save to start a new stack." },
    ],
  })
  assert.equal(script.lines[script.lines.length - 1]!.text, SHOW_SIGNOFF_BYE)
  assert.equal(script.lines[script.lines.length - 2]!.text, SHOW_SIGNOFF_INVITE)
  assert.ok(!script.lines.some((l) => /under any thread/.test(l.text)))
})

test("length bands: single take 2–3 min, 3-story mix 4–6 min", () => {
  assert.equal(MIX_WORD_BANDS[1]!.targetMin, 310)
  assert.equal(MIX_WORD_BANDS[1]!.targetMax, 470)
  assert.ok(MIX_WORD_BANDS[3]!.targetMin >= 600 && MIX_WORD_BANDS[3]!.targetMax <= 950)
  assert.equal(PACK_MIX.introUnderVoiceRampS, 1.0)
})

test("research: full note_tweet text, quoted post, replies by likes, bounded X calls", async () => {
  const calls: string[] = []
  const fetchImpl = (async (input: string | URL | Request) => {
    const url = new URL(String(input))
    calls.push(url.pathname)
    if (url.pathname.endsWith("/2/tweets")) {
      return Response.json({
        data: [{ id: "100", text: "short https://t.co/x", author_id: "u1", conversation_id: "100", note_tweet: { text: "Full long text naming Gemini 4 Neon and Claude Fable 5.2" }, referenced_tweets: [{ type: "quoted", id: "90" }] }],
        includes: {
          users: [{ id: "u1", username: "arena" }, { id: "u2", username: "SemiAnalysis_" }],
          tweets: [{ id: "90", text: "Quoted analysis", author_id: "u2" }],
        },
      })
    }
    const query = url.searchParams.get("query") ?? ""
    if (query.startsWith("conversation_id:")) {
      return Response.json({
        data: [
          { id: "101", text: "@arena the cap is the real constraint for teams paying monthly", author_id: "u3", public_metrics: { like_count: 2 } },
          { id: "102", text: "@arena nobody daily drives that model for real work, be serious", author_id: "u4", public_metrics: { like_count: 30 } },
        ],
        includes: { users: [{ id: "u3", username: "a" }, { id: "u4", username: "b" }] },
      })
    }
    return Response.json({ data: [] })
  }) as typeof fetch
  const prev = process.env.X_BEARER_TOKEN
  process.env.X_BEARER_TOKEN = "test"
  try {
    const r = await researchStories([{ postId: "100", url: "https://x.com/arena/status/100", author: "arena", text: "short" }], {
      fetchImpl,
      describeImage: async () => null,
      fetchArticleText: async () => null,
    })
    const sources = r.stories[0]!.sources
    assert.match(sources.find((s) => s.sid === "S1")!.text, /Gemini 4 Neon and Claude Fable 5.2/)
    assert.equal(sources.find((s) => s.sid === "S1-Q")!.author, "SemiAnalysis_")
    const replies = sources.filter((s) => s.kind === "reply")
    assert.equal(replies[0]!.postId, "102")
    assert.ok(r.xCalls <= 3)
  } finally {
    if (prev === undefined) delete process.env.X_BEARER_TOKEN
    else process.env.X_BEARER_TOKEN = prev
  }
  assert.ok(keyEntities("Which $200 AI subscription is the best? Gemini 4 Neon").length > 0)
  assert.match(relatedQuery("Hyperliquid is transitioning to post-quantum cryptography") ?? "", /lang:en/)
})

test("inline source ids are not spoken", async () => {
  const { extractInlineSourceIds, stripInlineSourceIds } = await import("../lib/flash/mix")
  const t = "A full proposal is expected in Q1 2027 [S1, S1-X1]. It's wild [S1-R12]? Gemini 4 Neon (S3-X2) is cheaper."
  assert.deepEqual(extractInlineSourceIds(t), ["S1", "S1-X1", "S1-R12", "S3-X2"])
  assert.equal(stripInlineSourceIds(t), "A full proposal is expected in Q1 2027. It's wild? Gemini 4 Neon is cheaper.")
  assert.equal(stripInlineSourceIds("Prices in [brackets] stay."), "Prices in [brackets] stay.")
})

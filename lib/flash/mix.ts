/**
 * Mix episodes: story selection, ordering, script shape and checks
 * (specs/04 §4.1 "mix", specs/06 §4.4, §4.5, §7.3, §8, 2026-12-04).
 */
import type { StackItem } from "@/lib/flash/stack"
import { geminiScriptModelList, hasGeminiKey } from "@/lib/config"
import { podcastFormat } from "@/lib/format"
import type { Script, ScriptLine, Speaker } from "@/lib/types"
import { BRIDGE_LINES, bridgeSpeaker, bridgeTypeOf, chooseBridge, isBridgeLine, lensBridgeLine, type BridgeType } from "@/lib/flash/bridges"
import { lensReplyLabel, lensSpokenGroup, NOT_FINANCIAL_ADVICE, type Lens } from "@/lib/flash/angle"
import { lensPhrase } from "@/lib/flash/show"
import { angleGistInstruction } from "@/lib/flash/angle-gist"
import { ensureShowSignoff, SHOW_SIGNOFF_BYE, SHOW_SIGNOFF_INVITE, showStructureInstruction } from "@/lib/flash/show"
import { allResearchSources, researchPromptBlock, X_ARTICLE_PROMPT_CHARS, type JobResearch } from "@/lib/flash/research"

export interface MixStory {
  postId: string
  url: string
  author: string
  text: string
  /** Lens saved with this item (used when the mix has no whole-episode lens). */
  lens: Lens | null
  /** Internal only. */
  angleText: string | null
  fromStack: boolean
  /** Set when the source post could not be read. */
  unreadable?: "deleted" | "protected" | "non_english"
}

export interface MixChapter {
  id: string
  kind: "intro" | "story" | "connect" | "recap" | "outro"
  title: string
  lineStart: number
}

export interface MixBridge {
  /** Index of the bridge line in script.lines. */
  lineIndex: number
  bridge_type: BridgeType
  bridge_line: string
  bridge_speaker: Speaker
}

export const MIX_CTA = "Reply @HypeCastAI under any thread."
export const MIX_SAVE_CTA = "Reply save to start a new stack."

/**
 * Word bands per story count (Ziying, 2026-12-04 1:20 PM PT), at ~155 wpm:
 * 1 story (single take shape) ~2–3 min, 2 stories ~3–4 min, 3 stories ~4–6 min, 4–5 stories ~6–8 min.
 */
export const MIX_WORD_BANDS: Record<number, { min: number; max: number; targetMin: number; targetMax: number }> = {
  1: { min: 280, max: 520, targetMin: 310, targetMax: 470 },
  2: { min: 420, max: 700, targetMin: 470, targetMax: 620 },
  3: { min: 580, max: 1000, targetMin: 640, targetMax: 900 },
  4: { min: 850, max: 1320, targetMin: 930, targetMax: 1200 },
  5: { min: 850, max: 1320, targetMin: 930, targetMax: 1200 },
}

export const MIX_WORDS_PER_MINUTE = 155
export const MIX_MAX_SECONDS = 600

export function spokenWords(script: Pick<Script, "lines">): number {
  return script.lines.reduce((sum, line) => sum + line.text.split(/\s+/).filter(Boolean).length, 0)
}

export function estimateSpokenSeconds(script: Pick<Script, "lines">): number {
  return Math.round((spokenWords(script) / MIX_WORDS_PER_MINUTE) * 60)
}

export interface MixLength {
  words: number
  seconds: number
  /** Hard ceiling: the band max, never above ~10 min (1550 words at 155 wpm). */
  maxWords: number
  over: boolean
}

/** Mix length check (06 §4.4): target scales with 1–5 stories, capped at about 10 minutes. */
export function mixLength(script: Pick<Script, "lines">, storyCount: number): MixLength {
  const band = MIX_WORD_BANDS[Math.min(5, Math.max(1, storyCount))]!
  const capWords = Math.floor((MIX_MAX_SECONDS / 60) * MIX_WORDS_PER_MINUTE)
  const maxWords = Math.min(band.max, capWords)
  const words = spokenWords(script)
  return { words, seconds: estimateSpokenSeconds(script), maxWords, over: words > maxWords }
}

/**
 * Trim a too-long mix (06 §8 rule 6: drop back-and-forth first, keep sources). Removes unsourced
 * middle lines of story segments, never the first line of a segment, bridges, intro, connect or
 * outro, and keeps chapter/bridge indexes in sync. Stops once under maxWords.
 */
export function trimMixToLength(mix: MixScript, storyCount: number): MixScript {
  const maxWords = mixLength(mix, storyCount).maxWords
  const chapters = mix.chapters.map((c) => ({ ...c }))
  const bridges = mix.bridges.map((b) => ({ ...b }))
  const lines = mix.lines.map((l) => ({ ...l }))
  const removed = new Set<number>()
  const storyChapters = chapters.filter((c) => c.kind === "story")
  const protectedIdx = new Set<number>(bridges.map((b) => b.lineIndex))
  const candidates: number[] = []
  storyChapters.forEach((chapter) => {
    const end = nextChapterStart(chapters, chapter, lines.length)
    for (let i = chapter.lineStart + 2; i < end; i += 1) {
      if (protectedIdx.has(i)) continue
      if (lines[i]!.sourceUrl) continue
      candidates.push(i)
    }
  })
  // Remove from the end of segments backwards so each segment loses its later exchanges first.
  candidates.sort((a, b) => b - a)
  const count = () => lines.reduce((sum, l, i) => (removed.has(i) ? sum : sum + l.text.split(/\s+/).filter(Boolean).length), 0)
  for (const i of candidates) {
    if (count() <= maxWords) break
    removed.add(i)
  }
  if (!removed.size) return mix
  const mapIndex = (index: number) => index - [...removed].filter((r) => r < index).length
  return {
    ...mix,
    lines: lines.filter((_, i) => !removed.has(i)),
    chapters: chapters.map((c) => ({ ...c, lineStart: mapIndex(c.lineStart) })),
    bridges: bridges.map((b) => ({ ...b, lineIndex: mapIndex(b.lineIndex) })),
  }
}

export function mixStoriesFromStack(items: StackItem[]): MixStory[] {
  return items.map((item) => ({
    postId: item.postId,
    url: item.url,
    author: item.author,
    text: item.excerpt,
    lens: item.lens,
    angleText: item.angleText,
    fromStack: true,
  }))
}

/**
 * 04 §4.1: a mix under a parent post that is not in the stack includes it when there is room (< 5).
 * An empty stack never picks up the parent.
 */
export function includeParentInMix(stack: MixStory[], parent: MixStory | null): MixStory[] {
  if (!stack.length || !parent) return stack
  if (stack.some((story) => story.postId === parent.postId)) return stack
  if (stack.length >= 5) return stack
  return [...stack, { ...parent, fromStack: false }]
}

const DEBATE = /\b(but|however|critics?|backlash|controvers\w*|debate|argu\w*|concerns?|risks?|fails?|versus|vs\.?|against|pushback|skeptic\w*|hype|overrated|wrong)\b/gi
const JARGON = /\b(api|sdk|cuda|kernel|latency|throughput|quantiz\w*|inference|token\w*|weights|benchmark\w*|fine-?tun\w*|rl|moe|gpu|tpu|parameter\w*)\b/gi

/** Higher = more debatable / harder to follow. Used only to order; never shown. */
export function debateScore(text: string): number {
  const debate = (text.match(DEBATE) ?? []).length
  const jargon = (text.match(JARGON) ?? []).length
  const words = text.split(/\s+/).filter(Boolean).length
  return debate * 2 + jargon + Math.min(3, Math.floor(words / 60))
}

/** Most accessible first, most debatable last. Stable for ties (keeps saved order among equals). */
export function orderMixStories<T extends { text: string }>(stories: T[]): T[] {
  return stories
    .map((story, index) => ({ story, index, score: debateScore(story.text) }))
    .sort((a, b) => a.score - b.score || a.index - b.index)
    .map((entry) => entry.story)
}

export function numberWord(n: number): string {
  return ["zero", "one", "two", "three", "four", "five"][n] ?? String(n)
}

function lensColdOpen(lens: Lens): string {
  return lens === "custom" ? "This mix is from this angle." : `This mix is for ${lensSpokenGroup(lens)}.`
}

function takeLensColdOpen(lens: Lens): string {
  return lens === "custom" ? "We're looking at this from this angle." : `We're looking at this for ${lensSpokenGroup(lens)}.`
}

export interface MixScript extends Script {
  chapters: MixChapter[]
  bridges: MixBridge[]
}

/**
 * Deterministic mix script (mock mode and fallback shape). Follows 06 §7.3:
 * intro → story segments (bridge at the end of every segment but the last) → What connects these → outro.
 * One story uses the single-take shape: no bridges, no "What connects these".
 */
export function buildMixScript(input: {
  handle: string
  stories: MixStory[]
  lens: Lens | null
}): MixScript {
  const stories = orderMixStories(input.stories)
  const n = stories.length
  const lens = input.lens
  const lines: ScriptLine[] = []
  const chapters: MixChapter[] = []
  const bridges: MixBridge[] = []
  const src = (story: MixStory) => ({ sourcePostId: story.postId, sourceUrl: story.url })

  chapters.push({ id: "intro", kind: "intro", title: "Intro", lineStart: 0 })
  lines.push({ speaker: "ren", text: "Hey, I'm Sisyphus." })
  if (n === 1) {
    lines.push({ speaker: "mira", text: `And I'm Fern. @${input.handle} saved this story for a mix.` })
  } else {
    lines.push({ speaker: "mira", text: `And I'm Fern. @${input.handle} asked us to mix ${numberWord(n)} saved stories.` })
  }
  if (lens) lines.push({ speaker: "mira", text: n === 1 ? takeLensColdOpen(lens) : lensColdOpen(lens) })
  if (n > 1) lines.push({ speaker: "ren", text: "We'll start with the one that's easiest to see in a day's work." })

  stories.forEach((story, index) => {
    chapters.push({ id: `story-${index + 1}`, kind: "story", title: segmentChapterTitle(storyTitle(story, index), lens, story.lens), lineStart: lines.length })
    const segmentLens = lens ?? story.lens
    lines.push({ speaker: "mira", text: `So the story goes like this. ${storySummary(story)}`, ...src(story) })
    lines.push({ speaker: "ren", text: `What's actually new is the part the post itself shows, not the headline around it.`, ...src(story) })
    if (segmentLens) {
      lines.push({
        speaker: "ren",
        text: `For ${lensSpokenGroup(segmentLens)}, that concretely changes which step they check first and who signs off on it.`,
      })
      lines.push({
        speaker: "mira",
        text: `In ${possessive(lensSpokenGroup(segmentLens))} day-to-day, it looks like one more thing to verify before it reaches anyone else.`,
      })
    } else {
      lines.push({ speaker: "mira", text: "Here's why this matters. A careful team can test the claim on its own work before anyone depends on it." })
    }
    lines.push({ speaker: "ren", text: "The open question is what happens when the easy case is the only case anyone tried." })
    lines.push({ speaker: "mira", text: "So who checks the result, and what would change their mind?" })
    // Alternate which host closes a segment so consecutive bridges alternate hosts (06 §4.5).
    lines.push({
      speaker: index % 2 === 0 ? "ren" : "mira",
      text: "A second look from someone who did not build it, and a limit the author is willing to name.",
    })
    const last = index === stories.length - 1
    if (!last && n > 1) {
      const next = stories[index + 1]!
      const bridge = chooseBridge({
        previousText: story.text,
        nextText: next.text,
        lastSpeakerOfSegment: lines[lines.length - 1]!.speaker,
        lens,
        index,
      })
      lines.push({ speaker: bridge.bridge_speaker, text: bridge.bridge_line })
      bridges.push({ lineIndex: lines.length - 1, ...bridge })
    }
  })

  if (n > 1) {
    chapters.push({ id: "connect", kind: "connect", title: "What connects these", lineStart: lines.length })
    lines.push({
      speaker: "mira",
      text: lens
        ? `So what's the thread ${lens === "custom" ? "from this angle" : `for ${lensSpokenGroup(lens)}`} through these ${numberWord(n)}?`
        : "So what's the thread through these stories?",
    })
    lines.push({
      speaker: "ren",
      text: "Each one asks who checks the claim before it becomes a default. Where they don't share a line, it's fair to say so.",
    })
    lines.push({ speaker: "mira", text: "And that question travels well from one story to the next." })
  }

  chapters.push({ id: "outro", kind: "outro", title: "Outro", lineStart: lines.length })
  lines.push({ speaker: "mira", text: n === 1 ? "That's the mix, one story at a time." : "That's the mix." })
  if (lens === "markets" || (!lens && stories.some((story) => story.lens === "markets"))) {
    lines.push({ speaker: "ren", text: NOT_FINANCIAL_ADVICE })
  }
  lines.push({ speaker: "mira", text: SHOW_SIGNOFF_INVITE })
  lines.push({ speaker: "ren", text: SHOW_SIGNOFF_BYE })

  return {
    title: n === 1 ? storyTitle(stories[0]!, 0) : `${n} saved stories, one mix`,
    language: "en",
    lines,
    chapters,
    bridges,
  }
}

/**
 * 06 §7.3: with no whole-mix lens, each segment carries the label saved with that story.
 * Label only ("For designers" / "Your angle"); never the user's wording.
 */
export function segmentChapterTitle(title: string, mixLens: Lens | null, storyLens: Lens | null): string {
  if (mixLens || !storyLens) return title
  return `${title} · ${segmentLensLabel(storyLens)}`
}

export function segmentLensLabel(lens: Lens): string {
  return lens === "custom" ? "Your angle" : `For ${lens}`
}

function possessive(group: string): string {
  if (group === "this angle") return "this angle's"
  return group.endsWith("s") ? `${group}'` : `${group}'s`
}

export function storyTitle(story: MixStory, index: number): string {
  const clean = story.text.replace(/https?:\/\/\S+/g, "").replace(/\s+/g, " ").trim()
  if (!clean) return `Story ${index + 1}`
  const words = clean.split(" ")
  let title = ""
  for (const word of words) {
    if ((title + " " + word).trim().length > 48) break
    title = `${title} ${word}`.trim()
  }
  return title || `Story ${index + 1}`
}

function storySummary(story: MixStory): string {
  const clean = story.text.replace(/https?:\/\/\S+/g, "").replace(/\s+/g, " ").trim()
  if (!clean) return `A post from @${story.author}.`
  const sentence = clean.split(/(?<=[.!?])\s/)[0] ?? clean
  return sentence.length > 180 ? `${sentence.slice(0, 177).trimEnd()}…` : sentence
}

/** Lens rules for the single-take script: cold open names the label; NFA once for markets. */
export function applyLensToTake(script: Script, lens: Lens | null): Script {
  if (!lens) return script
  const lines = script.lines.map((line) => ({ ...line }))
  const cold = takeLensColdOpen(lens)
  if (!lines.some((line) => line.text.includes(cold))) {
    const insertAt = Math.min(2, lines.length)
    lines.splice(insertAt, 0, { speaker: "mira", text: cold })
  }
  if (lens === "markets") ensureNfaOnce(lines)
  return { ...script, lines }
}

export function ensureNfaOnce(lines: ScriptLine[]): void {
  const hits = lines.filter((line) => line.text.includes(NOT_FINANCIAL_ADVICE))
  if (hits.length === 0) {
    const ctaIndex = lines.findIndex((line) => line.text.includes(MIX_CTA))
    const at = ctaIndex >= 0 ? ctaIndex : lines.length
    lines.splice(at, 0, { speaker: "ren", text: NOT_FINANCIAL_ADVICE })
    return
  }
  let seen = false
  for (let index = lines.length - 1; index >= 0; index -= 1) {
    const line = lines[index]!
    if (!line.text.includes(NOT_FINANCIAL_ADVICE)) continue
    if (!seen) {
      seen = true
      continue
    }
    line.text = line.text.replace(NOT_FINANCIAL_ADVICE, "").replace(/\s+/g, " ").trim()
    if (!line.text) lines.splice(index, 1)
  }
}

/** Remove any verbatim copy of the user's angle wording from spoken lines. */
export function stripAngleEcho(script: Script, angleTexts: Array<string | null | undefined>): Script {
  const needles = angleTexts
    .map((text) => (text ?? "").trim())
    .filter((text) => text.length >= 4)
    .map((text) => text.toLowerCase())
  if (!needles.length) return script
  const lines = script.lines
    .map((line) => {
      let text = line.text
      for (const needle of needles) {
        const at = text.toLowerCase().indexOf(needle)
        if (at >= 0) text = `${text.slice(0, at)}${text.slice(at + needle.length)}`.replace(/\s{2,}/g, " ").trim()
      }
      return { ...line, text }
    })
    .filter((line) => line.text.length > 0)
  return { ...script, lines }
}

export interface MixCheck {
  ok: boolean
  problems: string[]
}

const PRICE_CALL = /\$\s?\d|\b(buy|sell|short|price target|target price|will (rise|fall|go up|go down)|going to (the moon|zero))\b/i

/** Post-generation checks from 06 §8 for a mix. */
export function checkMixScript(input: {
  script: Script
  chapters: MixChapter[]
  storyCount: number
  lens: Lens | null
  angleTexts?: Array<string | null | undefined>
}): MixCheck {
  const problems: string[] = []
  const lines = input.script.lines
  const speakers = new Set(lines.map((line) => line.speaker))
  if (!speakers.has("mira") || !speakers.has("ren")) problems.push("Both hosts must speak.")
  const fern = lines.filter((line) => line.speaker === "mira").length
  const ratio = fern / Math.max(1, lines.length)
  if (ratio < 0.35 || ratio > 0.65) problems.push("Host balance outside 40/60.")
  const storyChapters = input.chapters.filter((chapter) => chapter.kind === "story")
  if (storyChapters.length !== input.storyCount) {
    problems.push(`Expected ${input.storyCount} story chapters, found ${storyChapters.length}.`)
  }
  for (const chapter of storyChapters) {
    const end = nextChapterStart(input.chapters, chapter, lines.length)
    const hasSource = lines.slice(chapter.lineStart, end).some((line) => line.sourceUrl)
    if (!hasSource) problems.push(`Story chapter ${chapter.id} has no source.`)
  }
  if (input.storyCount > 1) {
    for (let index = 0; index < storyChapters.length; index += 1) {
      const chapter = storyChapters[index]!
      const end = nextChapterStart(input.chapters, chapter, lines.length)
      const lastLine = lines[end - 1]
      const isLastStory = index === storyChapters.length - 1
      if (isLastStory && lastLine && isBridgeLine(lastLine.text, input.lens) && end === lines.length) {
        problems.push("The last story must not end with a bridge.")
      }
      if (!isLastStory && !(lastLine && isBridgeLine(lastLine.text, input.lens))) {
        problems.push(`Story ${index + 1} does not end with a fixed bridge.`)
      }
    }
  }
  const nfa = lines.filter((line) => line.text.includes(NOT_FINANCIAL_ADVICE)).length
  if (input.lens === "markets" && nfa !== 1) problems.push(`Markets episodes need exactly one NFA line (found ${nfa}).`)
  if (input.lens === "markets" && lines.some((line) => PRICE_CALL.test(line.text))) problems.push("Markets episode has a price call.")
  for (const angle of input.angleTexts ?? []) {
    const needle = (angle ?? "").trim().toLowerCase()
    if (needle.length >= 4 && lines.some((line) => line.text.toLowerCase().includes(needle))) {
      problems.push("A spoken line echoes the user's angle wording.")
    }
  }
  return { ok: problems.length === 0, problems }
}

function nextChapterStart(chapters: MixChapter[], chapter: MixChapter, total: number): number {
  const index = chapters.indexOf(chapter)
  return chapters[index + 1]?.lineStart ?? total
}

export { bridgeSpeaker }

/* ---------------- model-written mix (live) ---------------- */

const GEMINI_ENDPOINT = "https://generativelanguage.googleapis.com/v1beta/models"

function mixSystem(storyCount: number, lens: Lens | null, options: { gist?: string | null; shorter?: boolean; lenses?: Lens[] } = {}): string {
  const format = podcastFormat()
  const band = MIX_WORD_BANDS[Math.min(5, Math.max(1, storyCount))]!
  const lenses = options.lenses?.length ? options.lenses : lens ? [lens] : []
  const group = lenses.length ? lensPhrase(lenses) : null
  return `You write one HypeCast ${storyCount > 1 ? "mix episode" : "take"}: Sisyphus and Fern discuss ${storyCount} ${storyCount === 1 ? "story" : "stories"} in English, as a warm, friendly podcast.
- "ren" is ${format.hosts.sisyphus.name}: explains the technology and what is actually new, calm and measured.${group ? ` With a lens, explain what concretely changes for ${group}.` : ""}
- "mira" is ${format.hosts.fern.name}: tells the story and why it matters, curious and warm, asks one clarifying question.${group ? ` With a lens, tell a day-to-day story of ${group}.` : ""}
Do not use old host names, do not write them as pro/con sides, and do not describe either host with he or she. Sound like two knowledgeable people talking, not a press release or a list of summaries.

${showStructureInstruction({ kind: storyCount > 1 ? "mix" : "take", storyCount, lenses, gist: options.gist })}

${
  storyCount > 1
    ? `Every story segment except the last ends with ONE bridge line chosen from this fixed table, matching the relation to the next story. Do not invent bridges. The bridge is spoken by the host who did NOT say the last line of that segment.
same_theme: ${BRIDGE_LINES.same_theme.map((l) => `"${lensBridgeLine("same_theme", l, lens)}"`).join(" / ")}
contrast: ${BRIDGE_LINES.contrast.map((l) => `"${lensBridgeLine("contrast", l, lens)}"`).join(" / ")}
cause_effect: ${BRIDGE_LINES.cause_effect.map((l) => `"${lensBridgeLine("cause_effect", l, lens)}"`).join(" / ")}
unrelated: ${BRIDGE_LINES.unrelated.map((l) => `"${l}"`).join(" / ")}
Do not add a bridge after the last story. The bridge is the last line of the segment; the recap follows the last story.`
    : "One story: no bridges."
}
Length: ${band.targetMin} to ${band.targetMax} spoken words (stay between ${band.min} and ${band.max}), about ${Math.round(band.targetMin / 155)} to ${Math.round(band.targetMax / 155)} minutes. Budget: opener about 60 words, each story segment about ${Math.round((band.targetMin + band.targetMax) / 2 / storyCount * 0.75)} words (8 to 12 lines, 1 to 3 sentences each), recap about 80 words, sign-off about 35 words. A draft under ${band.min} words is rejected, so go deeper on each story: the concrete names and numbers, at least one viewpoint from the replies or related posts, and what it means for the audience.${options.shorter ? ` The previous draft was too long: write at most ${band.targetMax} spoken words. Cut back-and-forth exchanges, keep every source and every named product.` : ""}
Sources: each factual line lists the research source ids it draws on in "sourceIds". A story segment uses that story's own sources (ids starting "S1" for story 1, "S2" for story 2, …) and does not borrow another story's evidence. Do not invent numbers or quotes.
Never quote a user's angle wording.${lenses.includes("custom") ? ' Refer to a custom lens only as "from this angle" or "your angle".' : ""}
${lenses.includes("markets") ? 'Markets: mechanisms only. No price predictions, buy/sell advice or target prices. Do not write "This is not financial advice."; it is added separately.' : ""}
Return JSON: {"title": string, "cover_hook": string, "cover_motif": string, "lines": [{"speaker": "mira"|"ren", "text": string, "chapter": "intro"|"story-1"…|${storyCount > 1 ? '"connect"' : '"recap"'}|"outro", "sourceIds"?: string[]}]}.`
}

export async function generateMixScript(input: {
  handle: string
  stories: MixStory[]
  lens: Lens | null
  /** Internal paraphrased gist of a custom angle. */
  gist?: string | null
  /** Ask for a shorter draft (one length retry). */
  shorter?: boolean
  /** Up to two lenses (primary first). */
  lenses?: Lens[]
  /** Research gathered before writing. */
  research?: JobResearch | null
  /** Previous draft feedback (length or check problems). */
  feedback?: string
  fetchImpl?: typeof fetch
}): Promise<MixScript> {
  if (!hasGeminiKey() && !input.fetchImpl) throw new Error("GEMINI_API_KEY is not set.")
  const fetchImpl = input.fetchImpl ?? fetch
  const stories = orderMixStories(input.stories)
  const storyPayload = stories.map((story, index) => ({
    chapter: `story-${index + 1}`,
    url: story.url,
    author: story.author,
    text: story.text.slice(0, storyIsXArticle(story.postId, input.research) ? X_ARTICLE_PROMPT_CHARS : 2_000),
    segment_lens: input.lens ? undefined : story.lens ?? undefined,
  }))
  let lastError = "Mix script failed."
  // One script call, plus one retry only if it failed or came back invalid (latency budget).
  // The retry uses the same primary model unless a fallback is set explicitly: the built-in
  // fallback (gemini-2.5-flash) now returns 404 for this key.
  const models = geminiScriptModelList()
  // Show scripts use a stronger model by default (measured Dec 4 on Ziying's 3-post mix:
  // gemini-3-flash-preview 852 words in 21 s; flash-lite 419–566 words, under the 4–6 min band).
  // The retry uses the regular script model.
  const showModel = process.env.SHOW_SCRIPT_MODEL?.trim() || "gemini-3-flash-preview"
  const explicitFallback = process.env.GEMINI_FALLBACK_MODELS?.trim() ? models[1] : undefined
  const retryModel = explicitFallback ?? models[0]!
  const attempts = [showModel, retryModel === showModel ? models[0]! : retryModel]
  const errors: string[] = []
  let shortDraft: MixScript | null = null
  for (const model of attempts) {
    try {
      const response = await fetchImpl(`${GEMINI_ENDPOINT}/${model}:generateContent`, {
        method: "POST",
        headers: { "Content-Type": "application/json", "x-goog-api-key": process.env.GEMINI_API_KEY ?? "" },
        body: JSON.stringify({
          systemInstruction: { parts: [{ text: mixSystem(stories.length, input.lens, { gist: input.gist, shorter: input.shorter, lenses: input.lenses }) }] },
          contents: [
            {
              role: "user",
              parts: [
                {
                  text: [
                  `Requested by @${input.handle}. Lens label: ${(input.lenses?.length ? input.lenses : input.lens ? [input.lens] : []).map((l) => lensReplyLabel(l)).join(" + ") || "none"}.`,
                  input.feedback ? `Your previous draft had problems: ${input.feedback}` : "",
                  `Stories in order:\n${JSON.stringify(storyPayload, null, 1)}`,
                  researchPromptBlock(input.research),
                ]
                  .filter(Boolean)
                  .join("\n\n"),
                },
              ],
            },
          ],
          generationConfig: { temperature: 0.7, responseMimeType: "application/json" },
        }),
        signal: AbortSignal.timeout(scriptTimeoutMs()),
      })
      if (!response.ok) throw new Error(`Gemini mix request failed (${response.status}).`)
      const payload = (await response.json()) as { candidates?: Array<{ content?: { parts?: Array<{ text?: string }> } }> }
      const raw = payload.candidates?.[0]?.content?.parts?.map((part) => part.text ?? "").join("").trim() ?? ""
      const mix = ensureShowSignoff(resolveLineSources(parseMixResponse(raw, stories, input.lens), input.research))
      const check = checkMixScript({
        script: mix,
        chapters: mix.chapters,
        storyCount: stories.length,
        lens: input.lens,
        angleTexts: input.stories.map((story) => story.angleText),
      })
      if (!check.ok) throw new Error(`Mix script check failed: ${check.problems.join("; ")}`)
      if (shortDraft && spokenWords(shortDraft) > spokenWords(mix)) return shortDraft
      const words = spokenWords(mix)
      const band = MIX_WORD_BANDS[Math.min(5, Math.max(1, stories.length))]!
      // Too short is "invalid" (one retry with feedback); the second draft is kept as written.
      if (words < band.min && model === attempts[0] && errors.length === 0) {
        errors.push(`${model}: too short (${words} words)`)
        console.error(`[mix-script] attempt 1 too short: ${words} words`)
        input = { ...input, feedback: `The draft was ${words} spoken words; the minimum is ${band.min} and the target is ${band.targetMin} to ${band.targetMax}. Expand each story segment.` }
        shortDraft = mix
        continue
      }
      return mix
    } catch (error) {
      lastError = error instanceof Error ? error.message : "Mix script failed."
      errors.push(`${model}: ${lastError}`)
      console.error(`[mix-script] attempt ${errors.length} failed: ${lastError.slice(0, 300)}`)
      if (input.feedback === undefined && /check failed/i.test(lastError)) input = { ...input, feedback: lastError.slice(0, 400) }
    }
  }
  if (shortDraft) return shortDraft
  throw new Error(errors.join(" | ").slice(0, 600) || lastError)
}

/** Timeout for the one script call (default 75 s). */
export function scriptTimeoutMs(): number {
  const raw = Number(process.env.SHOW_SCRIPT_TIMEOUT_MS)
  return Number.isFinite(raw) && raw > 0 ? raw : 75_000
}

function parseMixResponse(raw: string, stories: MixStory[], lens: Lens | null): MixScript {
  const cleaned = raw.replace(/^```(?:json)?\s*/i, "").replace(/\s*```$/i, "")
  const data = JSON.parse(cleaned) as Record<string, unknown>
  const linesRaw = Array.isArray(data.lines) ? (data.lines as Array<Record<string, unknown>>) : []
  const lines: ScriptLine[] = []
  const chapterOf: string[] = []
  for (const entry of linesRaw) {
    const speakerRaw = String(entry.speaker ?? "").toLowerCase()
    const speaker: Speaker | null = ["mira", "fern"].includes(speakerRaw) ? "mira" : ["ren", "sisyphus"].includes(speakerRaw) ? "ren" : null
    const rawText = typeof entry.text === "string" ? entry.text.trim() : ""
    if (!speaker || !rawText || /^\[music/i.test(rawText)) continue
    // Inline citations like "[S1, S1-X2]" would be read aloud: move them into sourceIds.
    const inlineIds = extractInlineSourceIds(rawText)
    const text = stripInlineSourceIds(rawText)
    if (!text) continue
    const sourceUrl = typeof entry.sourceUrl === "string" && stories.some((s) => s.url === entry.sourceUrl) ? entry.sourceUrl : ""
    const story = stories.find((s) => s.url === sourceUrl)
    const sourceIds = Array.isArray(entry.sourceIds)
      ? (entry.sourceIds as unknown[]).filter((v): v is string => typeof v === "string").map((v) => v.trim().replace(/^\[|\]$/g, "")).filter(Boolean)
      : typeof entry.sourceIds === "string"
        ? entry.sourceIds.split(/[,\s]+/).map((v) => v.trim().replace(/^\[|\]$/g, "")).filter(Boolean)
        : []
    for (const id of inlineIds) if (!sourceIds.includes(id)) sourceIds.push(id)
    lines.push({
      speaker,
      text,
      ...(sourceUrl ? { sourceUrl, ...(story ? { sourcePostId: story.postId } : {}) } : {}),
      ...(sourceIds.length ? { sourceIds } : {}),
    })
    const chapter = typeof entry.chapter === "string" ? entry.chapter.trim() : ""
    chapterOf.push(chapter === "recap" && stories.length > 1 ? "connect" : chapter)
  }
  const chapters: MixChapter[] = []
  const order = ["intro", ...stories.map((_, i) => `story-${i + 1}`), ...(stories.length > 1 ? ["connect"] : ["recap"]), "outro"]
  for (const id of order) {
    const lineStart = chapterOf.findIndex((chapter) => chapter === id)
    if (lineStart < 0) continue
    const kind: MixChapter["kind"] =
      id === "intro" ? "intro" : id === "connect" ? "connect" : id === "recap" ? "recap" : id === "outro" ? "outro" : "story"
    const storyIndex = kind === "story" ? Number(id.split("-")[1]) - 1 : -1
    const title =
      kind === "intro"
        ? "Intro"
        : kind === "connect" || kind === "recap"
          ? "Recap"
          : kind === "outro"
            ? "Outro"
            : segmentChapterTitle(storyTitle(stories[storyIndex]!, storyIndex), lens, stories[storyIndex]!.lens)
    chapters.push({ id, kind, title, lineStart })
  }
  chapters.sort((a, b) => a.lineStart - b.lineStart)
  if (lens === "markets" || (!lens && stories.some((story) => story.lens === "markets"))) ensureNfaOnce(lines)
  const bridges: MixBridge[] = []
  lines.forEach((line, index) => {
    const type = bridgeTypeOf(line.text, lens)
    if (type) bridges.push({ lineIndex: index, bridge_type: type, bridge_line: line.text, bridge_speaker: line.speaker })
  })
  const title = typeof data.title === "string" && data.title.trim() ? data.title.trim() : `${stories.length} saved stories, one mix`
  return { title, language: "en", lines, chapters, bridges }
}

/**
 * Turn research source ids on each line ("S1-R3") into sourceUrl / sourcePostId so the episode page
 * lists them. Unknown ids are dropped. Lines that already carry a story URL keep it.
 */
export function resolveLineSources<T extends Script>(script: T, research: JobResearch | null | undefined): T {
  const bySid = new Map(allResearchSources(research).map((s) => [s.sid.toUpperCase(), s]))
  if (!bySid.size) return script
  const lines = script.lines.map((line) => {
    const ids = (line.sourceIds ?? []).map((id) => id.toUpperCase()).filter((id) => bySid.has(id))
    if (!ids.length) return { ...line, ...(line.sourceIds ? { sourceIds: [] } : {}) }
    const first = bySid.get(ids[0]!)!
    return {
      ...line,
      sourceIds: ids,
      sourceUrl: line.sourceUrl ?? first.url,
      ...(line.sourcePostId ? {} : first.postId ? { sourcePostId: first.postId } : {}),
    }
  })
  return { ...script, lines }
}

const INLINE_SOURCE_RE = /\s*[\[(]\s*(S\d+(?:-[A-Z]+\d*)?(?:\s*[,;]\s*S\d+(?:-[A-Z]+\d*)?)*)\s*[\])]/gi

/** Source ids written inline in a spoken line, e.g. "[S1, S1-X2]". */
export function extractInlineSourceIds(text: string): string[] {
  const out: string[] = []
  for (const match of text.matchAll(INLINE_SOURCE_RE)) {
    for (const id of match[1]!.split(/[,;]/)) {
      const clean = id.trim().toUpperCase()
      if (clean && !out.includes(clean)) out.push(clean)
    }
  }
  return out
}

/** The spoken line without inline source ids ("…in 2027 [S1]." → "…in 2027."). */
export function stripInlineSourceIds(text: string): string {
  return text.replace(INLINE_SOURCE_RE, "").replace(/\s+([.,;:!?])/g, "$1").replace(/\s{2,}/g, " ").trim()
}

/** True when research found that this story's post is an X Article (long-form). */
export function storyIsXArticle(postId: string, research: JobResearch | null | undefined): boolean {
  return Boolean(research?.stories.some((story) => story.sources.some((s) => s.kind === "post" && s.xArticle && (s.postId ?? story.postId) === postId)))
}

import { geminiScriptModelList } from "@/lib/config"
import { coverFields } from "@/lib/cover-art"
import { allowedUrls, dailyCta, dailyLang, dailySubtitle, hostCast, wordCount, type DailyLang } from "@/lib/daily/script"
import { validateDraft, type DailyScript } from "@/lib/daily/generate"
import { DAILY_BRIDGE_RULE } from "@/lib/flash/bridges"
import { podcastFormat } from "@/lib/format"
import type { DailyChapter, DailyStory } from "@/lib/daily/types"
import type { ScriptLine, Speaker } from "@/lib/types"

/**
 * Chunked daily script generation.
 *
 * Step 0: one small outline call (title + beats and a word target per chapter).
 * Steps 1..N: one call per chapter (open, one per story, connect, outro).
 * Progress is stored in `pending_script.build` between cron ticks, so one tick only has
 * to finish a bounded number of calls. Each Gemini call has its own timeout.
 */

const ENDPOINT = "https://generativelanguage.googleapis.com/v1beta/models"

type FetchLike = (input: string, init?: RequestInit) => Promise<Response>

export interface OutlineChapter {
  id: string
  label: string
  beats: string
  targetWords: number
}

export interface ScriptBuildState {
  version: 1
  outlineDone: boolean
  title: string
  coverHook?: string
  coverMotif?: import("@/lib/types").CoverMotif
  chapters: OutlineChapter[]
  /** Index of the next chapter to write. */
  next: number
  lines: ScriptLine[]
  /** Chapter id for each line in `lines`. */
  lineChapters: string[]
  /** Source context per story, fetched once with the outline. */
  context: string[]
  calls: number
}

type ScriptWithBuild = DailyScript["script"] & { build?: ScriptBuildState }

export function readBuild(script: DailyScript["script"] | null): ScriptBuildState | null {
  const build = (script as ScriptWithBuild | null)?.build
  return build && build.version === 1 ? build : null
}

export function withBuild(build: ScriptBuildState, lang: DailyLang): DailyScript["script"] {
  return { title: build.title, language: lang, lines: build.lines, build } as ScriptWithBuild
}

export function stripBuild(script: DailyScript["script"]): DailyScript["script"] {
  const { build, ...rest } = script as ScriptWithBuild
  void build
  return rest
}

function callTimeoutMs(): number {
  const value = Number(process.env.DAILY_SCRIPT_CALL_TIMEOUT_MS)
  return Number.isFinite(value) && value >= 5_000 ? value : 60_000
}

function callsPerTick(): number {
  const value = Number(process.env.DAILY_SCRIPT_CALLS_PER_TICK)
  return Number.isFinite(value) && value >= 1 ? Math.floor(value) : 3
}

export function isTimeoutError(message: string): boolean {
  return /aborted due to timeout|timed? ?out|TimeoutError/i.test(message)
}

export function plannedChapters(stories: DailyStory[]): OutlineChapter[] {
  const band = podcastFormat().lengths.daily
  const total = Math.round((band.targetMin + band.targetMax) / 2)
  const storyShare = Math.max(120, Math.round((total - 260) / Math.max(1, stories.length)))
  return [
    { id: "open", label: "Open", beats: "Sisyphus and Fern introduce themselves; Fern hooks the story worth starting with; Sisyphus adds what is actually new.", targetWords: 110 },
    ...stories.map((story, index) => ({
      id: `story-${index}`,
      label: story.title,
      beats: `Fern frames the story, Sisyphus explains what is new, Fern explains why it matters and asks one clarifying or counter question, Sisyphus answers${index < stories.length - 1 ? ", then one fixed bridge line to the next story (06 §4.5)" : ""}.`,
      targetWords: storyShare,
    })),
    { id: "connect", label: "What connects these", beats: "One shared tension, or say honestly that the picks do not share one.", targetWords: 90 },
    { id: "outro", label: "Outro", beats: "Short sign-off; last line is exactly the CTA.", targetWords: 60 },
  ]
}

const SPEAKERS: Record<string, Speaker> = { mira: "mira", hype: "mira", fern: "mira", ren: "ren", sisyphus: "ren", "hold on": "ren" }

function speakerOf(value: unknown): Speaker | null {
  return SPEAKERS[String(value ?? "").trim().toLowerCase()] ?? null
}

async function callGemini(system: string, user: string, fetchImpl: FetchLike): Promise<string> {
  let lastError = "Gemini script request failed."
  for (const model of geminiScriptModelList()) {
    try {
      const response = await fetchImpl(`${ENDPOINT}/${model}:generateContent`, {
        method: "POST",
        headers: { "Content-Type": "application/json", "x-goog-api-key": process.env.GEMINI_API_KEY ?? "" },
        body: JSON.stringify({
          systemInstruction: { parts: [{ text: system }] },
          contents: [{ role: "user", parts: [{ text: user }] }],
          generationConfig: { temperature: 0.7, responseMimeType: "application/json" },
        }),
        signal: AbortSignal.timeout(callTimeoutMs()),
      })
      if (!response.ok) {
        const detail = (await response.text()).slice(0, 200)
        lastError = `Gemini script request failed (${response.status}). ${detail}`
        if (response.status === 404 || response.status === 400 || response.status === 429 || response.status === 503) continue
        throw new Error(lastError)
      }
      const payload = (await response.json()) as { candidates?: Array<{ content?: { parts?: Array<{ text?: string }> } }> }
      const text = payload.candidates?.[0]?.content?.parts?.map((part) => part.text ?? "").join("").trim()
      if (!text) {
        lastError = "Gemini returned an empty script."
        continue
      }
      return text
    } catch (error) {
      lastError = error instanceof Error ? error.message : String(error)
      if (isTimeoutError(lastError)) throw new Error(`Gemini script call timed out after ${callTimeoutMs()} ms.`)
    }
  }
  throw new Error(lastError)
}

function parseJson(raw: string): Record<string, unknown> {
  const cleaned = raw.trim().replace(/^```(?:json)?\s*/i, "").replace(/\s*```$/i, "")
  const data = JSON.parse(cleaned) as unknown
  return data && typeof data === "object" ? (data as Record<string, unknown>) : {}
}

function storyBlock(story: DailyStory, index: number, context: string): string {
  return [
    `Story ${index} — ${story.title}`,
    `Why it is timely (context, do not read as a caption): ${story.whyToday || story.summary}`,
    `Material, not assigned to a host — one angle: ${story.pro || story.summary}`,
    `Material, not assigned to a host — another angle: ${story.con || story.debate}`,
    `Source URLs:\n${story.urls.join("\n")}`,
    `Page text, context only:\n${context || "(none)"}`,
  ].join("\n")
}

async function outlineStep(build: ScriptBuildState, stories: DailyStory[], fetchImpl: FetchLike): Promise<void> {
  const hosts = hostCast()
  const planned = plannedChapters(stories)
  const system = `You plan one HypeCast Daily episode, a two-host conversation between ${hosts.sisyphus} (ren) and ${hosts.fern} (mira).
${hosts.sisyphus} explains the technology and what is actually new. ${hosts.fern} tells the story, explains why it matters, and asks a clarifying or counter question. Do not assign pro or con angles to a host. Write in English. Do not use he or she.
Also choose cover art: "cover_hook", the big words on the episode cover. 2 to 5 words, at most 28 characters (count spaces and punctuation). It must name THIS episode's subject or its tension: a named product, company, model or study, or the question the hosts argue about. Good shapes: "Subject: tension?" (e.g. "MedGemma 2: who decides?"), a short claim with a twist (e.g. "Prelude 9B: open, for real"). A question mark or colon is allowed. No dates, no hashtags, no emoji. NEVER use generic teaser phrases that could fit any episode, such as "Hear me out", "What if", "Who's in control", "A different angle", "Big news", "Let's talk", "Think again", "Plot twist", "Hot take", "Game changer". Also choose "cover_motif" (one of launch, debate, agents, compute, open, policy, research, business: launch = new model/product release; debate = controversy or opposing views; agents = AI agents, robots, automation; compute = chips/compute; open = open source/open weights; policy = policy/safety/regulation; research = research, studies, future; business = funding/business).
Return JSON only:
{"title": string, "cover_hook": string, "cover_motif": string, "chapters": [{"id": string, "beats": string, "targetWords": number}]}
Title: at most 60 characters, a plain noun phrase that leads with the most timely story. No date, no question mark.
Use exactly these chapter ids in order: ${planned.map((chapter) => chapter.id).join(", ")}.
beats: 1 or 2 sentences on what the hosts cover in that chapter. targetWords: suggested spoken words.`
  const user = [
    `Plan the episode. Target total ${planned.reduce((sum, chapter) => sum + chapter.targetWords, 0)} words.`,
    stories.map((story, index) => storyBlock(story, index, build.context[index] ?? "")).join("\n\n"),
  ].join("\n\n")
  build.calls += 1
  const data = parseJson(await callGemini(system, user, fetchImpl))
  const title = typeof data.title === "string" ? data.title.trim() : ""
  if (title) build.title = title
  const cover = coverFields({
    hook: data.cover_hook ?? data.coverHook,
    motif: data.cover_motif ?? data.coverMotif,
    title: build.title || stories[0]?.title || "HypeCast Daily",
    extra: stories.map((story) => story.title).join(" "),
  })
  build.coverHook = cover.coverHook
  build.coverMotif = cover.coverMotif
  const returned = Array.isArray(data.chapters) ? (data.chapters as Array<Record<string, unknown>>) : []
  build.chapters = planned.map((chapter) => {
    const match = returned.find((item) => item.id === chapter.id)
    const beats = match && typeof match.beats === "string" && match.beats.trim() ? match.beats.trim() : chapter.beats
    const target = match && typeof match.targetWords === "number" && match.targetWords > 20 ? Math.round(match.targetWords) : chapter.targetWords
    return { ...chapter, beats, targetWords: target }
  })
  build.outlineDone = true
}

function chapterStoryIndex(id: string): number | null {
  const match = /^story-(\d+)$/.exec(id)
  return match ? Number(match[1]) : null
}

async function chapterStep(build: ScriptBuildState, stories: DailyStory[], lang: DailyLang, fetchImpl: FetchLike): Promise<void> {
  const hosts = hostCast()
  const chapter = build.chapters[build.next]!
  const isLast = build.next === build.chapters.length - 1
  const storyIndex = chapterStoryIndex(chapter.id)
  const lead = [...stories].sort((a, b) => b.debateWorthiness - a.debateWorthiness || b.storyScore - a.storyScore)[0]
  const relevant =
    storyIndex != null
      ? [storyBlock(stories[storyIndex]!, storyIndex, build.context[storyIndex] ?? "")]
      : stories.map((story, index) => `Story ${index} — ${story.title}: ${story.summary || story.whyToday}`)
  const previousTail = build.lines.slice(-2).map((line) => `${line.speaker}: ${line.text}`).join("\n")
  const cta = dailyCta(lang)
  const system = `You write ONE chapter of a HypeCast Daily episode, a two-host conversation in English.
- "ren" is ${hosts.sisyphus}. ${hosts.sisyphus} explains the technology and what is actually new, calm and measured. Catchphrase, at most once in the whole episode: "Here's what's actually new."
- "mira" is ${hosts.fern}. ${hosts.fern} tells the story, explains why it matters, and asks a clarifying or counter question. Catchphrase, at most once in the whole episode: "Here's why this matters."
Do not assign pro or con angles to a host. Both reach conclusions from the evidence. Do not use he or she. Do not use old host names (Mira, Ren, Hype, Hold on).
Sound like two people talking. No meta narration, no "today's lead is", no "there are N stories", no like-counts.
Chapter "${chapter.id}" (${chapter.label}): ${chapter.beats}
${chapter.id === "open" ? `${hosts.sisyphus} opens with "Good morning. I'm ${hosts.sisyphus}." ${hosts.fern} follows with "And I'm ${hosts.fern}. This is HypeCast Daily," plus the date. Both say their own names.` : ""}
${isLast ? `The last line of this chapter must be exactly: ${cta}` : storyIndex != null && storyIndex < stories.length - 1 ? "End this story chapter with one fixed bridge line (see bridge rules)." : "Do not add a bridge here."}
${storyIndex != null && storyIndex < stories.length - 1 ? DAILY_BRIDGE_RULE : ""}
${chapter.id === "connect" ? 'This is "What connects these": give a new insight or synthesis of what links the stories, or say honestly there is none.' : ""}
Write about ${chapter.targetWords} words (spoken). Every line has sourceUrl copied from the story URLs.
Return JSON only: {"lines": [{"speaker": "mira"|"ren", "text": string, "sourceUrl": string}]}`
  const user = [
    `Episode title: ${build.title}`,
    previousTail ? `Previous lines (continue from here):\n${previousTail}` : "This is the start of the episode.",
    relevant.join("\n\n"),
    `Allowed source URLs:\n${allowedUrls(stories).join("\n")}`,
    lead ? `Most debatable story: ${lead.title}` : "",
  ]
    .filter(Boolean)
    .join("\n\n")
  build.calls += 1
  const data = parseJson(await callGemini(system, user, fetchImpl))
  const rawLines = Array.isArray(data.lines) ? (data.lines as Array<Record<string, unknown>>) : []
  const lines: ScriptLine[] = []
  for (const entry of rawLines) {
    const speaker = speakerOf(entry.speaker)
    const text = typeof entry.text === "string" ? entry.text.trim() : ""
    const sourceUrl = typeof entry.sourceUrl === "string" ? entry.sourceUrl.trim() : ""
    if (!speaker || !text) continue
    lines.push({ speaker, text, ...(sourceUrl ? { sourceUrl } : {}) })
  }
  if (!lines.length) throw new Error(`Gemini returned no lines for chapter ${chapter.id}.`)
  build.lines.push(...lines)
  build.lineChapters.push(...lines.map(() => chapter.id))
  build.next += 1
}

export function chaptersFromBuild(build: ScriptBuildState, stories: DailyStory[]): DailyChapter[] {
  const chapters: DailyChapter[] = []
  build.lineChapters.forEach((mark, index) => {
    if (index > 0 && build.lineChapters[index - 1] === mark) return
    const planned = build.chapters.find((chapter) => chapter.id === mark)
    const storyIndex = chapterStoryIndex(mark)
    chapters.push({
      id: `ch-${chapters.length}`,
      label: planned?.label ?? mark,
      lineStart: index,
      sources: storyIndex != null ? (stories[storyIndex]?.urls ?? []) : (stories[0]?.urls ?? []),
    })
  })
  return chapters
}

export function assemble(build: ScriptBuildState, stories: DailyStory[], date: string, _lang: DailyLang): DailyScript {
  void _lang
  const title = build.title || stories[0]?.title || "HypeCast Daily"
  const cover = coverFields({
    hook: build.coverHook,
    motif: build.coverMotif,
    title,
    extra: stories.map((story) => story.title).join(" "),
  })
  return {
    title,
    subtitle: dailySubtitle(date, stories.length),
    script: { title, language: "en", lines: build.lines, coverHook: cover.coverHook, coverMotif: cover.coverMotif },
    chapters: chaptersFromBuild(build, stories),
  }
}

export interface ChunkResult {
  done: boolean
  build: ScriptBuildState
  script?: DailyScript
  /** Set when a call failed; the build keeps whatever was finished before it. */
  error?: string
  timedOut?: boolean
}

/**
 * Run up to `maxCalls` Gemini calls (outline first, then chapters), starting from saved progress.
 * Returns done=false with the updated build when more chapters remain.
 */
export async function advanceScriptBuild(
  saved: ScriptBuildState | null,
  stories: DailyStory[],
  date: string,
  options: {
    fetchImpl?: FetchLike
    lang?: DailyLang
    maxCalls?: number
    contextLoader?: (stories: DailyStory[]) => Promise<string[]>
  } = {},
): Promise<ChunkResult> {
  const lang = dailyLang(options.lang)
  const fetchImpl = options.fetchImpl ?? fetch
  const build: ScriptBuildState = saved ?? {
    version: 1,
    outlineDone: false,
    title: "",
    chapters: plannedChapters(stories),
    next: 0,
    lines: [],
    lineChapters: [],
    context: [],
    calls: 0,
  }
  const budget = options.maxCalls ?? callsPerTick()
  let used = 0
  try {
    if (!build.outlineDone) {
      if (options.contextLoader && !build.context.length) build.context = await options.contextLoader(stories)
      await outlineStep(build, stories, fetchImpl)
      used += 1
    }
    while (build.next < build.chapters.length && used < budget) {
      await chapterStep(build, stories, lang, fetchImpl)
      used += 1
    }
  } catch (error) {
    const message = error instanceof Error ? error.message : "Gemini script failed."
    return { done: false, build, error: message, timedOut: isTimeoutError(message) }
  }
  if (build.next < build.chapters.length) return { done: false, build }
  const script = assemble(build, stories, date, lang)
  const problem = validateDraft(script, stories, lang)
  if (problem) {
    // Keep the outline and rewrite the chapters once on a later tick.
    const reset: ScriptBuildState = { ...build, next: 0, lines: [], lineChapters: [] }
    return { done: false, build: reset, error: problem }
  }
  return { done: true, build, script }
}

export function buildWordCount(build: ScriptBuildState, lang: DailyLang = "en"): number {
  return wordCount({ title: build.title, language: lang, lines: build.lines }, lang)
}

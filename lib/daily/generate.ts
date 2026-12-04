import { DAILY_BRIDGE_RULE } from "@/lib/flash/bridges"
import { hasGeminiKey, geminiScriptModelList, shouldMock } from "@/lib/config"
import { extractMainText, fetchPageHtml } from "@/lib/fetch-article"
import { coverFields } from "@/lib/cover-art"
import { allowedUrls, dailyCta, dailyLang, dailySubtitle, hostCast, wordCount, type DailyLang } from "@/lib/daily/script"
import { podcastFormat } from "@/lib/format"
import type { DailyChapter, DailyStory } from "@/lib/daily/types"
import type { Script, ScriptLine, Speaker } from "@/lib/types"

const ENDPOINT = "https://generativelanguage.googleapis.com/v1beta/models"

export interface DailyScript {
  title: string
  subtitle: string
  script: Script
  chapters: DailyChapter[]
}

type FetchLike = (input: string, init?: RequestInit) => Promise<Response>

const SPEAKERS: Record<string, Speaker> = {
  mira: "mira",
  fern: "mira",
  hype: "mira",
  ren: "ren",
  sisyphus: "ren",
  "hold on": "ren",
  holdon: "ren",
}

const BACKOFF_MS = [5_000, 15_000, 30_000]

/** Per Gemini call. The whole-script call used to hit 45 s on 1100-1700 word scripts. */
export function scriptCallTimeoutMs(): number {
  const value = Number(process.env.DAILY_SCRIPT_CALL_TIMEOUT_MS)
  return Number.isFinite(value) && value >= 5_000 ? value : 60_000
}

export async function generateDailyScript(
  stories: DailyStory[],
  date: string,
  options: { fetchImpl?: FetchLike; skipFetch?: boolean; sleep?: (ms: number) => Promise<void>; lang?: DailyLang } = {},
): Promise<DailyScript> {
  if (process.env.DAILY_SCRIPT_FAIL === "1") throw new Error("script failed")
  const lang = dailyLang(options.lang)
  const fetchImpl = options.fetchImpl ?? fetch
  const sleep = options.sleep ?? ((ms: number) => new Promise((resolve) => setTimeout(resolve, ms)))
  if (!options.fetchImpl && (shouldMock() || !hasGeminiKey())) {
    if (shouldMock()) return mockDailyScript(stories, date, lang)
    throw new Error("GEMINI_API_KEY is not set.")
  }
  const context = options.skipFetch ? stories.map(() => "") : await sourceContext(stories)
  let feedback = ""
  let lastError = "The daily script was not usable."
  for (const model of geminiScriptModelList()) {
    for (let attempt = 0; attempt < 3; attempt += 1) {
      try {
        const draft = await draftFrom(prompt(stories, date, context, feedback, lang), model, fetchImpl, stories, date, lang)
        const problem = validateDraft(draft, stories, lang)
        if (!problem) return draft
        feedback = problem
        const repaired = await draftFrom(prompt(stories, date, context, problem, lang), model, fetchImpl, stories, date, lang)
        const again = validateDraft(repaired, stories, lang)
        if (!again) return repaired
        throw new Error(again)
      } catch (error) {
        const message = error instanceof Error ? error.message : "Gemini script failed."
        lastError = message
        if (isRateLimit(message) && attempt < 2) {
          await sleep(BACKOFF_MS[attempt] ?? 30_000)
          continue
        }
        break
      }
    }
  }
  throw new Error(lastError)
}

async function draftFrom(
  user: string,
  model: string,
  fetchImpl: FetchLike,
  stories: DailyStory[],
  date: string,
  lang: DailyLang,
) {
  return parseDraft(await requestModel(user, model, fetchImpl), stories, date, lang)
}

export function validateDraft(draft: DailyScript, stories: DailyStory[], lang: DailyLang = "en"): string | null {
  const { script, title } = draft
  const cta = dailyCta(lang)
  if (!title || title.length > 60) return "Title must be 1 to 60 characters, written in full, not truncated."
  if (/[…]|\.\.\.|\?/.test(title) || (title.length > 3 && title === title.toUpperCase())) {
    return "Title must be a plain phrase, not a question, shout, or cutoff."
  }
  const band = podcastFormat().lengths.daily
  const words = wordCount(script, lang)
  if (words < band.minWords) return `Script is ${words} words. Under ${band.minWords}.`
  if (words > band.maxWords) return `Script is ${words} words. Over ${band.maxWords}.`
  const speakers = new Set(script.lines.map((line) => line.speaker))
  if (!speakers.has("mira") || !speakers.has("ren")) return "Both hosts have to speak."
  if (script.lines.at(-1)?.text !== cta) return `The last line must be exactly: ${cta}`
  const urls = new Set(allowedUrls(stories).map((url) => url.replace(/\/$/, "")))
  for (const line of script.lines) {
    if (line.sourceUrl && !urls.has(line.sourceUrl.replace(/\/$/, ""))) return "A sourceUrl is not one of the provided story URLs."
    if (isBrokenLine(line.text)) return "Drop page chrome, story counts, and caption-style lead lines."
  }
  if (!script.lines.every((line) => line.sourceUrl)) return "Every line needs a sourceUrl from the provided story URLs."
  return null
}

function isBrokenLine(text: string): boolean {
  return /there are \d+ stories|today'?s lead is|related articles|view more|^\d{1,2}\s+\S/i.test(text)
}

function isRateLimit(message: string): boolean {
  return /\(429\)|\(503\)/.test(message)
}

export async function sourceContext(stories: DailyStory[]): Promise<string[]> {
  return Promise.all(
    stories.map(async (story) => {
      const url = story.urls[0]
      if (!url) return ""
      try {
        return extractMainText(await fetchPageHtml(url), 1500)
      } catch {
        return ""
      }
    }),
  )
}

function prompt(stories: DailyStory[], date: string, context: string[], previous: string, lang: DailyLang): string {
  const lead = [...stories].sort((a, b) => b.debateWorthiness - a.debateWorthiness || b.storyScore - a.storyScore)[0]
  const blocks = stories.map((story, index) => {
    const urls = story.urls.join("\n")
    return [
      `Story ${index} — ${story.title}`,
      `Chapter id: story-${index}`,
      `Why it is timely (context, do not read as a caption): ${story.whyToday || story.summary}`,
      `Material, not assigned to a host — one angle: ${story.pro || story.summary}`,
      `Material, not assigned to a host — another angle: ${story.con || story.debate}`,
      `Source URLs for this story:\n${urls}`,
      `Page text, context only. Do not quote headings, menus, or read it verbatim:\n${context[index] || "(none)"}`,
    ].join("\n")
  })
  return [
    `Write one continuous HypeCast Daily episode for ${dailySubtitle(date, stories.length)}. Language: English.`,
    `Hosts: ${hostCast().sisyphus} (ren) explains the technology and what is actually new. ${hostCast().fern} (mira) tells the story, explains why it matters, and asks a clarifying or counter question. They introduce themselves in the opening lines. Do not assign pro or con angles to a host.`,
    `The last line must be exactly: ${dailyCta(lang)}`,
    lengthLine(),
    `The most debatable story, which the title should lead with, is: ${lead?.title}.`,
    previous ? `Your previous draft failed: ${previous}\nReturn a corrected JSON object only.` : "",
    blocks.join("\n\n"),
  ]
    .filter(Boolean)
    .join("\n\n")
}

function lengthLine(): string {
  const band = podcastFormat().lengths.daily
  return `Write ${band.targetMin} to ${band.targetMax} words. Stay between ${band.minWords} and ${band.maxWords}.`
}

function dailySystem(): string {
  const format = podcastFormat()
  const band = format.lengths.daily
  const fern = format.hosts.fern
  const sisyphus = format.hosts.sisyphus
  return `You write HypeCast Daily, one continuous two-host conversation in English.
The host names and personalities come from configuration. In this episode:
- "ren" is ${sisyphus.name}. ${sisyphus.personality} ${sisyphus.name} may use the catchphrase "Here's what's actually new." at most once in the episode, and says that name in the opening.
- "mira" is ${fern.name}. ${fern.personality} ${fern.name} may use the catchphrase "Here's why this matters." at most once in the episode, and says that name in the opening.
Do not assign a pro or con angle to either host. pro_angle and con_angle in the input are material only. Both reach conclusions from the evidence.
Do not describe either host with he or she, or as a man or a woman, and do not write a gendered vocal contrast. Do not use old host names (Mira, Ren, Hype, Hold on).

Sound like two people talking. No meta narration. Do not say "today's lead is" plus a title. Do not say "there are N stories". Do not read why_today or a like-count as a caption. Mention a number only if it is part of a natural sentence, and at most once in the whole episode. Prefer no engagement counts.
Page text is background. Do not quote nav, "related articles", "view more", or numbered section labels.
Do not use hype words such as revolutionary or game-changer, or filler such as "Great question", "Let's dive in", "Okay, hear me out.", or "Hold that thought."

Shape:
- Chapter "open": ${sisyphus.name} opens with "Good morning. I'm ${sisyphus.name}." ${fern.name} follows with "And I'm ${fern.name}. This is HypeCast Daily," plus the date. ${fern.name} hooks the story worth starting with; ${sisyphus.name} adds what is actually new. Do not list every story.
- One chapter per story, id "story-0" onward, label equal to that story's title. About 6 to 8 lines is the target, not a hard rule. ${fern.name} frames the story, ${sisyphus.name} explains what is new, ${fern.name} explains why it matters and asks one clarifying or counter question, ${sisyphus.name} answers, and if another story follows, one fixed bridge line from the 06 §4.5 table, then the sting.
- Chapter "connect", label "What connects these": 2 to 4 lines. One shared tension, or say honestly that the picks do not share one. No new facts.
${DAILY_BRIDGE_RULE}
- Story order: keep the stories in the order given (Ziying's editorial order wins; never re-sort).
- Chapter "outro", label "Outro": 1 to 3 lines. The last line of the episode must be exactly the CTA sentence in the user message, including @HypeCastAI.

Length: ${band.targetMin} to ${band.targetMax} words, about ${band.minutesMin} to ${band.minutesMax} minutes. Never under ${band.minWords} or over ${band.maxWords}.
Title: at most 60 characters, a plain noun phrase that leads with the most timely story. No date, no question mark, no ALL CAPS, no ellipsis, no truncation.
Also return "cover_hook", the big words on the episode cover. 2 to 5 words, at most 28 characters (count spaces and punctuation). It must name THIS episode's subject or its tension: a named product, company, model or study, or the question the hosts argue about. Good shapes: "Subject: tension?" (e.g. "MedGemma 2: who decides?"), a short claim with a twist (e.g. "Prelude 9B: open, for real"). A question mark or colon is allowed. No dates, no hashtags, no emoji. NEVER use generic teaser phrases that could fit any episode, such as "Hear me out", "What if", "Who's in control", "A different angle", "Big news", "Let's talk", "Think again", "Plot twist", "Hot take", "Game changer". Also return "cover_motif" (one of launch, debate, agents, compute, open, policy, research, business: launch = new model/product release; debate = controversy or opposing views; agents = AI agents, robots, automation; compute = chips/compute; open = open source/open weights; policy = policy/safety/regulation; research = research, studies, future; business = funding/business).
Every line includes sourceUrl, copied from that story's source URLs.

Return one JSON object:
{"title": string, "cover_hook": string, "cover_motif": string, "lines": [{"speaker": "mira"|"ren", "text": string, "sourceUrl": string, "chapter": "open"|"story-0"|"connect"|"outro"}]}`
}

async function requestModel(user: string, model: string, fetchImpl: FetchLike): Promise<string> {
  const response = await fetchImpl(`${ENDPOINT}/${model}:generateContent`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "x-goog-api-key": process.env.GEMINI_API_KEY ?? "",
    },
    body: JSON.stringify({
      systemInstruction: { parts: [{ text: dailySystem() }] },
      contents: [{ role: "user", parts: [{ text: user }] }],
      generationConfig: { temperature: 0.7, responseMimeType: "application/json" },
    }),
    signal: AbortSignal.timeout(scriptCallTimeoutMs()),
  })
  if (!response.ok) {
    const detail = (await response.text()).slice(0, 240)
    throw new Error(`Gemini script request failed (${response.status}). ${detail}`)
  }
  const payload = (await response.json()) as {
    candidates?: Array<{ content?: { parts?: Array<{ text?: string }> } }>
  }
  const text = payload.candidates?.[0]?.content?.parts?.map((part) => part.text ?? "").join("").trim()
  if (!text) throw new Error("Gemini returned an empty script.")
  return text
}

function parseDraft(raw: string, stories: DailyStory[], date: string, _lang: DailyLang): DailyScript {
  void _lang
  const cleaned = raw.trim().replace(/^```(?:json)?\s*/i, "").replace(/\s*```$/i, "")
  const data = JSON.parse(cleaned) as { title?: string; cover_hook?: unknown; coverHook?: unknown; cover_motif?: unknown; coverMotif?: unknown; lines?: Array<Record<string, unknown>> }
  const title = typeof data.title === "string" ? data.title.trim() : ""
  const lines: ScriptLine[] = []
  const chapterIds: string[] = []
  for (const entry of data.lines ?? []) {
    const speaker = SPEAKERS[String(entry.speaker ?? "").trim().toLowerCase()]
    const text = typeof entry.text === "string" ? entry.text.trim() : ""
    const sourceUrl = typeof entry.sourceUrl === "string" ? entry.sourceUrl.trim() : ""
    const chapter = typeof entry.chapter === "string" ? entry.chapter.trim() : ""
    if (!speaker || !text) continue
    chapterIds.push(chapter)
    lines.push({ speaker, text, ...(sourceUrl ? { sourceUrl } : {}) })
  }
  const cover = coverFields({
    hook: data.cover_hook ?? data.coverHook,
    motif: data.cover_motif ?? data.coverMotif,
    title,
    extra: stories.map((story) => story.title).join(" "),
  })
  return {
    title,
    subtitle: dailySubtitle(date, stories.length),
    script: { title, language: "en", lines, coverHook: cover.coverHook, coverMotif: cover.coverMotif },
    chapters: chaptersFrom(chapterIds, stories),
  }
}

function chaptersFrom(chapterIds: string[], stories: DailyStory[]): DailyChapter[] {
  const labels = new Map<string, string>([
    ["open", "Open"],
    ["connect", "What connects these"],
    ["outro", "Outro"],
  ])
  stories.forEach((story, index) => labels.set(`story-${index}`, story.title))
  const chapters: DailyChapter[] = []
  chapterIds.forEach((mark, index) => {
    if (index > 0 && chapterIds[index - 1] === mark) return
    chapters.push({
      id: `ch-${chapters.length}`,
      label: labels.get(mark) ?? mark,
      lineStart: index,
      sources: sourcesFor(mark, stories),
    })
  })
  return chapters
}

function mockDailyScript(stories: DailyStory[], date: string, lang: DailyLang): DailyScript {
  const lead = [...stories].sort((a, b) => b.debateWorthiness - a.debateWorthiness || b.storyScore - a.storyScore)[0]!
  const lines: ScriptLine[] = []
  const chapters: DailyChapter[] = []
  const add = (label: string, sources: string[], spoken: ScriptLine[]) => {
    chapters.push({ id: `ch-${chapters.length}`, label, lineStart: lines.length, sources })
    lines.push(...spoken)
  }
  const url = lead.urls[0] ?? ""
  const hosts = hostCast()
  const cta = dailyCta(lang)
  add("Open", lead.urls, [
    {
      speaker: "ren",
      text: `Good morning. I'm ${hosts.sisyphus}.`,
      sourceUrl: url,
    },
    {
      speaker: "mira",
      text: `And I'm ${hosts.fern}. This is HypeCast Daily, ${date}. ${lead.whyToday || lead.title}`,
      sourceUrl: url,
    },
    {
      speaker: "ren",
      text: `Here's what's actually new. ${lead.pro || lead.title}`,
      sourceUrl: url,
    },
  ])
  stories.forEach((story, index) => {
    const source = story.urls[0] ?? url
    const spoken: ScriptLine[] = [
      { speaker: "mira", text: `So the story goes like this. ${story.summary || story.whyToday || story.title}`, sourceUrl: source },
      { speaker: "ren", text: story.pro || story.title, sourceUrl: source },
      { speaker: "mira", text: `${index === 0 ? "Here's why this matters. " : ""}${story.con || story.debate || story.title}`, sourceUrl: source },
      { speaker: "ren", text: story.debate || story.pro || "The source has to name the mechanism, not just the headline.", sourceUrl: source },
      { speaker: "mira", text: "What would change if the evidence were thinner than the claim?", sourceUrl: source },
      {
        speaker: "ren",
        text: index < stories.length - 1 ? "That same tension shows up in a different bet." : story.con || story.title,
        sourceUrl: source,
      },
    ]
    add(story.title, story.urls, spoken)
  })
  add("What connects these", lead.urls, [
    { speaker: "mira", text: "If these share a thread, it is who gets to decide.", sourceUrl: url },
    { speaker: "ren", text: "And if they do not, the contrast is the point.", sourceUrl: url },
  ])
  add("Outro", lead.urls, [
    { speaker: "mira", text: "That is the daily.", sourceUrl: url },
    { speaker: "mira", text: cta, sourceUrl: url },
  ])
  const other = stories.find((story) => story !== lead)
  const title = [hook(lead.title), other ? hook(other.title) : ""].filter(Boolean).join(" and ").slice(0, 60)
  const cover = coverFields({ title, extra: stories.map((story) => story.title).join(" ") })
  return {
    title,
    subtitle: dailySubtitle(date, stories.length),
    script: { title, language: "en", lines, coverHook: cover.coverHook, coverMotif: cover.coverMotif },
    chapters,
  }
}

function hook(title: string): string {
  return title.replace(/^(OpenAI|Google|Amazon|Meta|Anthropic)\s+(brings|ships|launches|releases)\s+/i, "").trim()
}

function sourcesFor(mark: string, stories: DailyStory[]): string[] {
  const storyMatch = /^story-(\d+)$/.exec(mark)
  if (storyMatch) return stories[Number(storyMatch[1])]?.urls ?? []
  if (mark === "open" || mark === "connect" || mark === "outro") {
    const lead = [...stories].sort((a, b) => b.debateWorthiness - a.debateWorthiness || b.storyScore - a.storyScore)[0]
    return lead?.urls ?? []
  }
  return []
}

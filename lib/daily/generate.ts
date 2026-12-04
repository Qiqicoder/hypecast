import { hasGeminiKey, geminiScriptModelList, shouldMock } from "@/lib/config"
import { extractMainText, fetchPageHtml } from "@/lib/fetch-article"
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
  hype: "mira",
  ren: "ren",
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
  const hosts = hostCast()
  const lead = [...stories].sort((a, b) => b.debateWorthiness - a.debateWorthiness || b.storyScore - a.storyScore)[0]
  const blocks = stories.map((story, index) => {
    const urls = story.urls.join("\n")
    return [
      `Story ${index} — ${story.title}`,
      `Chapter id: story-${index}`,
      `Why it is timely (context, do not read as a caption): ${story.whyToday || story.summary}`,
      `${hosts.pro}'s case, spoken only by mira: ${story.pro || story.summary}`,
      `${hosts.con}'s pushback, spoken only by ren: ${story.con || story.debate}`,
      `Source URLs for this story:\n${urls}`,
      `Page text, context only. Do not quote headings, menus, or read it verbatim:\n${context[index] || "(none)"}`,
    ].join("\n")
  })
  return [
    `Write one continuous HypeCast Daily episode for ${dailySubtitle(date, stories.length)}. Language: ${lang === "zh" ? "Simplified Chinese" : "English"}.`,
    `Hosts: ${hostCast().pro} (mira, makes the case) and ${hostCast().con} (ren, pushes back). They introduce themselves in the opening lines.`,
    `The last line must be exactly: ${dailyCta(lang)}`,
    lengthLine(lang),
    `The most debatable story, which the title should lead with, is: ${lead?.title}.`,
    previous ? `Your previous draft failed: ${previous}\nReturn a corrected JSON object only.` : "",
    blocks.join("\n\n"),
  ]
    .filter(Boolean)
    .join("\n\n")
}

function lengthLine(lang: DailyLang): string {
  const band = podcastFormat().lengths.daily
  return lang === "zh"
    ? `Write ${band.targetMin} to ${band.targetMax} Chinese characters. Count each character as one word. Stay between ${band.minWords} and ${band.maxWords}.`
    : `Write ${band.targetMin} to ${band.targetMax} words. Stay between ${band.minWords} and ${band.maxWords}.`
}

function dailySystem(): string {
  const format = podcastFormat()
  const band = format.lengths.daily
  return `You write HypeCast Daily, one continuous two-host conversation.
The host names and personalities come from configuration. In this episode:
- "mira" is ${format.hosts.pro.name}. ${format.hosts.pro.personality} mira speaks the pro angle and says the name ${format.hosts.pro.name} in the opening.
- "ren" is ${format.hosts.con.name}. ${format.hosts.con.personality} ren speaks the con angle and says the name ${format.hosts.con.name} in the opening.
Never give ${format.hosts.pro.name} the con, and never give ${format.hosts.con.name} the pro.
Both voices are gender-neutral. Do not describe either host as a man or a woman, and do not write a gendered vocal contrast.

Sound like two people talking. No meta narration. Do not say "today's lead is" plus a title. Do not say "there are N stories". Do not read why_today or a like-count as a caption. Mention a number only if it is part of a natural sentence, and at most once in the whole episode. Prefer no engagement counts.
Page text is background. Do not quote nav, "related articles", "view more", or numbered section labels.

Shape:
- Chapter "open": 2 or 3 lines. ${format.hosts.pro.name} says that name and hooks the most debatable story. ${format.hosts.con.name} says that name and pushes back in one line. Do not list every story.
- One chapter per story, id "story-0" onward, label equal to that story's title. About 6 to 8 lines is the target, not a hard rule. The pro case, the con case, one short clash, and if another story follows, a handoff.
- Chapter "connect", label "What connects these": 2 to 4 lines. One shared tension, or say honestly that the picks do not share one. No new facts.
- Chapter "outro", label "Outro": 1 to 3 lines. The last line of the episode must be exactly the CTA sentence in the user message, including @HypeCastAI.

Length: ${band.targetMin} to ${band.targetMax} words, about ${band.minutesMin} to ${band.minutesMax} minutes. Never under ${band.minWords} or over ${band.maxWords}. For Chinese, count each character as one word.
Title: at most 60 characters, a plain noun phrase that leads with the most debatable story. No date, no question mark, no ALL CAPS, no ellipsis, no truncation.
Every line includes sourceUrl, copied from that story's source URLs.

Return one JSON object:
{"title": string, "lines": [{"speaker": "mira"|"ren", "text": string, "sourceUrl": string, "chapter": "open"|"story-0"|"connect"|"outro"}]}`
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

function parseDraft(raw: string, stories: DailyStory[], date: string, lang: DailyLang): DailyScript {
  const cleaned = raw.trim().replace(/^```(?:json)?\s*/i, "").replace(/\s*```$/i, "")
  const data = JSON.parse(cleaned) as { title?: string; lines?: Array<Record<string, unknown>> }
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
  return {
    title,
    subtitle: dailySubtitle(date, stories.length),
    script: { title, language: lang, lines },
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
      speaker: "mira",
      text: lang === "zh" ? `我是 ${hosts.pro}。${lead.pro || lead.title}` : `I'm ${hosts.pro}. ${lead.pro || lead.title}`,
      sourceUrl: url,
    },
    {
      speaker: "ren",
      text: lang === "zh" ? `我是 ${hosts.con}。${lead.con || lead.title}` : `I'm ${hosts.con}. ${lead.con || lead.title}`,
      sourceUrl: url,
    },
  ])
  stories.forEach((story, index) => {
    const source = story.urls[0] ?? url
    const spoken: ScriptLine[] = [
      { speaker: "mira", text: story.pro || story.summary || story.title, sourceUrl: source },
      { speaker: "ren", text: story.con || "Hold on. The source does not settle the cost.", sourceUrl: source },
      { speaker: "mira", text: story.summary || story.pro || story.title, sourceUrl: source },
      { speaker: "ren", text: story.debate || story.con || "The failure mode is still sitting in the source.", sourceUrl: source },
      { speaker: "mira", text: story.pro || story.title, sourceUrl: source },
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
    { speaker: "mira", text: lang === "zh" ? "这就是今天的节目。" : "That is the daily.", sourceUrl: url },
    { speaker: "mira", text: cta, sourceUrl: url },
  ])
  const other = stories.find((story) => story !== lead)
  const title = [hook(lead.title), other ? hook(other.title) : ""].filter(Boolean).join(" and ").slice(0, 60)
  return {
    title,
    subtitle: dailySubtitle(date, stories.length),
    script: { title, language: lang, lines },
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

import { hasGeminiKey, geminiScriptModel } from "@/lib/config"
import { extractMainText, fetchPageHtml } from "@/lib/fetch-article"
import { allowedUrls, dailySubtitle, wordCount } from "@/lib/daily/script"
import type { DailyChapter, DailyStory } from "@/lib/daily/types"
import type { Script, ScriptLine, Speaker } from "@/lib/types"

const CTA = "Reply @HypeCastAI under any thread."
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

export async function generateDailyScript(
  stories: DailyStory[],
  date: string,
  options: { fetchImpl?: FetchLike; skipFetch?: boolean } = {},
): Promise<DailyScript> {
  const fetchImpl = options.fetchImpl ?? fetch
  if (!hasGeminiKey() && !options.fetchImpl) {
    if (process.env.HYPECAST_MOCK === "1") return mockDailyScript(stories, date)
    throw new Error("GEMINI_API_KEY is not set.")
  }
  const context = options.skipFetch ? stories.map(() => "") : await sourceContext(stories)
  const model = geminiScriptModel()
  let reason = ""
  for (let attempt = 0; attempt < 2; attempt += 1) {
    try {
      const raw = await requestModel(prompt(stories, date, context, reason), model, fetchImpl)
      const draft = parseDraft(raw, stories, date)
      const problem = validateDraft(draft, stories, attempt === 0)
      if (!problem) return draft
      reason = problem
    } catch (error) {
      const message = error instanceof Error ? error.message : "Gemini script failed."
      if (/\(503\)/.test(message) && attempt === 0) {
        reason = "The model was overloaded. Try the same JSON again."
        continue
      }
      reason = message
      if (attempt === 1) throw new Error(reason)
    }
  }
  throw new Error(reason || "The daily script was not usable.")
}

export function validateDraft(draft: DailyScript, stories: DailyStory[], strictLength: boolean): string | null {
  const { script, chapters, title } = draft
  if (!title || title.length > 60) return "Title must be 1 to 60 characters, written in full, not truncated."
  if (/[…]|\.\.\.|\?/.test(title) || title === title.toUpperCase()) return "Title must be a plain phrase, not a question, shout, or cutoff."
  const words = wordCount(script)
  if (words > 800) return `Script is ${words} words. Hard cap is 800.`
  if (strictLength && (words < 500 || words > 700)) return `Script is ${words} words. Target 500 to 700.`
  if (!strictLength && words < 400) return `Script is ${words} words. That is too short.`
  if (script.lines.at(-1)?.text !== CTA) return `The last line must be exactly: ${CTA}`
  if (script.lines[0]?.speaker !== "mira") return "Hype (mira) opens the episode."
  const urls = new Set(allowedUrls(stories).map((url) => url.replace(/\/$/, "")))
  for (const line of script.lines) {
    if (!line.sourceUrl || !urls.has(line.sourceUrl.replace(/\/$/, ""))) return "Every line needs a sourceUrl from the provided story URLs."
    if (/there are \d+ stories|today'?s lead is/i.test(line.text)) return "Drop meta lines such as today's lead or a story count."
    if (/\b\d{1,3}(?:,\d{3})+\s+(likes|points|comments|pts)\b/i.test(line.text)) return "Do not read engagement counts aloud."
  }
  const expected = ["Open", ...stories.map((story) => story.title), "What connects these", "Outro"]
  if (chapters.map((chapter) => chapter.label).join("|") !== expected.join("|")) {
    return `Chapters must be Open, each story title, What connects these, and Outro.`
  }
  const counts = chapterLengths(script, chapters)
  if (counts[0]! < 2 || counts[0]! > 3) return "The cold open is 2 or 3 lines."
  for (let index = 1; index <= stories.length; index += 1) {
    const count = counts[index] ?? 0
    if (count < 6 || count > 8) return "Each story is 6 to 8 lines, including the handoff."
  }
  const connect = counts[stories.length + 1] ?? 0
  if (connect < 2 || connect > 4) return "What connects these is 2 to 4 lines."
  const outro = counts[stories.length + 2] ?? 0
  if (outro < 1 || outro > 3) return "The outro is 1 to 3 lines and ends with the CTA."
  return null
}

function chapterLengths(script: Script, chapters: DailyChapter[]): number[] {
  return chapters.map((chapter, index) => {
    const end = chapters[index + 1]?.lineStart ?? script.lines.length
    return end - chapter.lineStart
  })
}

async function sourceContext(stories: DailyStory[]): Promise<string[]> {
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

function prompt(stories: DailyStory[], date: string, context: string[], previous: string): string {
  const lead = [...stories].sort((a, b) => b.debateWorthiness - a.debateWorthiness || b.storyScore - a.storyScore)[0]
  const blocks = stories.map((story, index) => {
    const urls = story.urls.join("\n")
    return [
      `Story ${index} — ${story.title}`,
      `Chapter id: story-${index}`,
      `Why it is timely (context, do not read as a caption): ${story.whyToday || story.summary}`,
      `Hype's case, spoken only by mira: ${story.pro || story.summary}`,
      `Hold on's pushback, spoken only by ren: ${story.con || story.debate}`,
      `Source URLs for this story:\n${urls}`,
      `Page text, context only. Do not quote headings, menus, or read it verbatim:\n${context[index] || "(none)"}`,
    ].join("\n")
  })
  return [
    `Write one continuous HypeCast Daily episode for ${dailySubtitle(date, stories.length)}.`,
    `The most debatable story, which the title should lead with, is: ${lead?.title}.`,
    previous ? `Your previous draft failed: ${previous}\nReturn a corrected JSON object only.` : "",
    blocks.join("\n\n"),
  ]
    .filter(Boolean)
    .join("\n\n")
}

const SYSTEM = `You write HypeCast Daily, one continuous two-host conversation.
Hosts, and you must not swap them:
- "mira" is Hype. She makes the case. She speaks the pro angle, in her own words.
- "ren" is Hold on. He pushes back. He speaks the con angle, in his own words.
Never give Hype the con, and never give Hold on the pro.

Sound like two people talking. No meta narration. Do not say "today's lead is" plus a title. Do not say "there are N stories". Do not read why_today or a like-count as a caption. Mention a number only if it is part of a natural sentence, and at most once in the whole episode. Prefer no engagement counts.
Page text is background. Do not quote nav, "related articles", "view more", or numbered section labels.

Shape:
- Chapter "open": 2 or 3 lines. Hype hooks the most debatable story. Hold on pushes back in one line. Do not list every story.
- One chapter per story, id "story-0" onward, label equal to that story's title. 6 to 8 lines. Hype's case, Hold on's case, one short clash, and if another story follows, a handoff such as "That same tension shows up in a different bet."
- Chapter "connect", label "What connects these": 2 to 4 lines. One shared tension, or say honestly that the picks do not share one. No new facts.
- Chapter "outro", label "Outro": 1 to 3 lines. The last line of the episode must be exactly "Reply @HypeCastAI under any thread."

Length: 500 to 700 words. Never more than 800.
Title: at most 60 characters, a plain noun phrase that leads with the most debatable story. No date, no question mark, no ALL CAPS, no ellipsis, no truncation.
Every line includes sourceUrl, copied from that story's source URLs.

Return one JSON object:
{"title": string, "lines": [{"speaker": "mira"|"ren", "text": string, "sourceUrl": string, "chapter": "open"|"story-0"|"connect"|"outro"}]}`

async function requestModel(user: string, model: string, fetchImpl: FetchLike): Promise<string> {
  const response = await fetchImpl(`${ENDPOINT}/${model}:generateContent`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "x-goog-api-key": process.env.GEMINI_API_KEY ?? "",
    },
    body: JSON.stringify({
      systemInstruction: { parts: [{ text: SYSTEM }] },
      contents: [{ role: "user", parts: [{ text: user }] }],
      generationConfig: { temperature: 0.7, responseMimeType: "application/json" },
    }),
    signal: AbortSignal.timeout(45_000),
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

function parseDraft(raw: string, stories: DailyStory[], date: string): DailyScript {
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
    script: { title, language: "en", lines },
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

function mockDailyScript(stories: DailyStory[], date: string): DailyScript {
  const lead = [...stories].sort((a, b) => b.debateWorthiness - a.debateWorthiness || b.storyScore - a.storyScore)[0]!
  const lines: ScriptLine[] = []
  const chapters: DailyChapter[] = []
  const add = (label: string, sources: string[], spoken: ScriptLine[]) => {
    chapters.push({ id: `ch-${chapters.length}`, label, lineStart: lines.length, sources })
    lines.push(...spoken)
  }
  const url = lead.urls[0] ?? ""
  add("Open", lead.urls, [
    { speaker: "mira", text: lead.pro || lead.summary || lead.title, sourceUrl: url },
    { speaker: "ren", text: lead.con || "The careful read is thinner than the announcement.", sourceUrl: url },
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
    { speaker: "mira", text: "That is the daily.", sourceUrl: url },
    { speaker: "mira", text: CTA, sourceUrl: url },
  ])
  const other = stories.find((story) => story !== lead)
  const title = [hook(lead.title), other ? hook(other.title) : ""].filter(Boolean).join(" and ").slice(0, 60)
  return {
    title,
    subtitle: dailySubtitle(date, stories.length),
    script: { title, language: "en", lines },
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

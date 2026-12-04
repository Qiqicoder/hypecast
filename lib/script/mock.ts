import { coverFields } from "@/lib/cover-art"
import type { Language, Script, ScriptLine } from "@/lib/types"

export function buildMockScript(input: {
  title: string
  text: string
  language?: Language
  sources?: { id: string; url: string }[]
}): Script {
  const title = input.title.trim() || "this story"
  const snippet = snippetFrom(input.text, title)
  const lines = englishLines(title, snippet)
  const sources = input.sources ?? []
  if (sources.length) {
    lines.forEach((line, index) => {
      if (index === 0 || index === lines.length - 1) return
      const source = sources[(index - 1) % sources.length]!
      line.sourcePostId = source.id
      line.sourceUrl = source.url
    })
  }
  const cover = coverFields({ title })
  return {
    title,
    language: "en",
    lines,
    coverHook: cover.coverHook,
    coverMotif: cover.coverMotif,
  }
}

function snippetFrom(text: string, title: string): string {
  const clean = text.replace(/\s+/g, " ").trim()
  const withoutTitle = clean.toLowerCase().startsWith(title.toLowerCase())
    ? clean.slice(title.length).replace(/^[\s:：\-—]+/, "")
    : clean
  const source = withoutTitle || clean
  const sentence = source
    .split(/(?<=[.!?。！？])\s+/)
    .map((part) => part.trim())
    .find(
      (part) =>
        part.length >= 40 &&
        part.length <= 220 &&
        !/https?:\/\//.test(part) &&
        !/^Thread \d/.test(part) &&
        !/\bRoot \d/.test(part),
    )
  const chosen = sentence || source
  if (chosen.length < 40) return "The source barely gets past the headline."
  const slice = chosen.slice(0, 160)
  const cut = slice.replace(/[，。,.!！?？;；:]\s*[^，。,.!！?？;；:]*$/, "").trim() || slice.trim()
  return cut.length > 24 ? cut : slice.trim()
}

function englishLines(title: string, snippet: string): ScriptLine[] {
  return [
    { speaker: "ren", text: "Hey, I'm Sisyphus." },
    { speaker: "mira", text: `And I'm Fern. This thread is about ${title}.` },
    { speaker: "mira", text: `So the story goes like this. ${snippet}` },
    { speaker: "ren", text: `Here's what's actually new. The source is pointing at a specific change in ${title}, not a vibe, and that is the part worth naming first.` },
    { speaker: "mira", text: "Here's why this matters. If the mechanism is real, a team could try a narrow version this week without betting the whole workflow." },
    { speaker: "ren", text: "The technical follow-up is the evidence. What did the source actually show, and what is being pasted on because the headline was confident?" },
    { speaker: "mira", text: "Can the write-up name a failure, or is the happy path the only path on the page?" },
    { speaker: "ren", text: "If the failed run, the bill, and the person who cleans it up are missing, the claim should stay as small as the post." },
    { speaker: "mira", text: "Then the fair version is a narrow pilot. A person keeps the decision and writes down what would change their mind." },
    { speaker: "ren", text: "Agreed, and only that. Open the link, read past the first screen, and ask who is worse off if the demo is the only evidence." },
    { speaker: "mira", text: "That is the take: what happened, what is new, and why it might matter, without turning one source into a trend." },
    { speaker: "ren", text: "Keep the claim. Drop the aura." },
    { speaker: "mira", text: "Reply @HypeCastAI under any thread." },
  ]
}

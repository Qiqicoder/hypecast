import type { Script, ScriptLine } from "@/lib/types"

/** About 150 spoken words. Host lines are Hype, skeptic lines are Hold on. */
export function buildFlashScript(input: {
  title: string
  sources?: { id: string; url: string }[]
}): Script {
  const title = input.title.trim() || "this thread"
  const lines: ScriptLine[] = [
    { speaker: "mira", text: "Hype here. Sixty seconds on this thread." },
    { speaker: "ren", text: "Hold on. Keep the claim as small as the post actually is." },
    {
      speaker: "mira",
      text: "The appealing read is that something concrete changed, and a careful team could try it this week without betting the whole workflow.",
    },
    {
      speaker: "ren",
      text: "One thread is not a trend. A confident sentence can still hide the cost, the failed run, and the person who cleans up.",
    },
    {
      speaker: "mira",
      text: "If the replies name a mechanism, that is more useful than another vague note that everything is different now.",
    },
    {
      speaker: "ren",
      text: "Useful is not the same as proven. I want a second source before anyone rewrites a process around it.",
    },
    {
      speaker: "mira",
      text: "Then the fair version is a narrow pilot. A person keeps the decision, and the team writes down what would change their mind.",
    },
    {
      speaker: "ren",
      text: "Agreed, and only that. Open the thread, read past the first post, and ask who is worse off if the happy path is the only path.",
    },
    { speaker: "mira", text: "That is the take. Both sides, one minute, and the links are under every claim." },
  ]
  const sources = input.sources ?? []
  if (sources.length) {
    lines.forEach((line, index) => {
      if (index === 0 || index === lines.length - 1) return
      const source = sources[(index - 1) % sources.length]!
      line.sourcePostId = source.id
      line.sourceUrl = source.url
    })
  }
  return { title: `Hype vs Hold on: ${title}`, language: "en", lines }
}

export function wordCount(script: Script): number {
  return script.lines
    .map((line) => line.text)
    .join(" ")
    .split(/\s+/)
    .filter(Boolean).length
}

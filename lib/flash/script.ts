import { coverFields } from "@/lib/cover-art"
import { wordCount as countSpoken } from "@/lib/daily/script"
import { podcastFormat } from "@/lib/format"
import type { Language, Script, ScriptLine } from "@/lib/types"

/** A take in the configured flash band. mira is Fern, ren is Sisyphus. English only. */
export function buildFlashScript(input: {
  title: string
  language?: Language
  sources?: { id: string; url: string }[]
}): Script {
  const hosts = podcastFormat().hosts
  const lines: ScriptLine[] = [
    {
      speaker: "ren",
      text: `Hey, I'm ${hosts.sisyphus.name}.`,
    },
    {
      speaker: "mira",
      text: `And I'm ${hosts.fern.name}. This thread is worth a slow read, because it names one concrete change a team could try this week without betting the whole workflow.`,
    },
    {
      speaker: "mira",
      text: "So the story goes like this. The post points at a shorter path through work someone already does, and that is the part to get straight before anyone treats it as a trend.",
    },
    {
      speaker: "ren",
      text: `Here's what's actually new. Keep the claim as small as the post. One thread is a sighting, not a trend, and the careful read starts by saying what is not shown.`,
    },
    {
      speaker: "mira",
      text: "Here's why this matters. If a default path got shorter, a person who already does this work can check the result before anyone else depends on it.",
    },
    {
      speaker: "ren",
      text: "A shorter path can still hide the cost. The technical follow-up is the failed run, the person who cleans it up, and the case where the happy path is the only path.",
    },
    {
      speaker: "mira",
      text: "If the replies name a mechanism, that is more useful than another note that says everything is different now. A mechanism can be tested.",
    },
    {
      speaker: "ren",
      text: "Useful is not the same as proven. A second source, or at least a limit the author will accept, has to show up before a team rewrites a process around it.",
    },
    {
      speaker: "mira",
      text: "Then the fair version is a narrow pilot. A person keeps the decision, writes down what would change their mind, and stops if that shows up.",
    },
    {
      speaker: "ren",
      text: "Agreed, and only that. Open the thread, read past the first post, and ask who is worse off if the demo is the only evidence on the page.",
    },
    {
      speaker: "mira",
      text: "I can tell that story without rushing it. What happened, why a careful team might try it, and why they might wait, in that order.",
    },
    {
      speaker: "ren",
      text: "The calm read is the technical one. The model, the data, and the failure mode have to be named, or the story is just a mood.",
    },
    {
      speaker: "mira",
      text: "Reply @HypeCastAI under any thread.",
    },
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
  const title = input.title.trim() || "this thread"
  const cover = coverFields({ title })
  return { title, language: "en", lines, coverHook: cover.coverHook, coverMotif: cover.coverMotif }
}

export function wordCount(script: Script): number {
  return countSpoken(script, "en")
}

import { wordCount as countSpoken } from "@/lib/daily/script"
import { podcastFormat } from "@/lib/format"
import type { Language, Script, ScriptLine } from "@/lib/types"

/** A take in the configured flash band. Host lines are Fern, skeptic lines are Sisyphus. */
export function buildFlashScript(input: {
  title: string
  language?: Language
  sources?: { id: string; url: string }[]
}): Script {
  const language = input.language === "zh" ? "zh" : "en"
  const hosts = podcastFormat().hosts
  const lines: ScriptLine[] =
    language === "zh"
      ? [
          { speaker: "mira", text: `我是 ${hosts.pro.name}。这条帖子把一个具体改动说清楚了，这周就能试。` },
          { speaker: "ren", text: `我是 ${hosts.con.name}。先把结论收小。一条帖子只是一次目击，不是趋势。` },
          { speaker: "mira", text: "吸引人的读法是默认路径变短了，做事的人可以先自己核对。" },
          { speaker: "ren", text: "更短的路径也会藏住成本。我要看到失败的那一次，以及谁来收拾。" },
          { speaker: "mira", text: "回复里如果点出机制，就比一句一切都不一样了更有用。" },
          { speaker: "ren", text: "有用不等于被证明。改流程之前，我要第二个来源，或者一条明确的边界。" },
          { speaker: "mira", text: "公平的版本是一次窄试点。人留着决定权，写下什么会让自己停下来。" },
          { speaker: "ren", text: "同意，而且只同意这一点。读过第一条，再问演示是唯一证据时谁会更糟。" },
          { speaker: "mira", text: "我可以把这件事按顺序讲完：发生了什么，为什么值得试，为什么也可以再等。" },
          { speaker: "ren", text: "模型、数据和失败方式都得点名，否则这只是一种心情。" },
          { speaker: "mira", text: "这就是这一期。两边都说到了，需要出处的句子下面有链接。" },
        ]
      : [
          {
            speaker: "mira",
            text: `I'm ${hosts.pro.name}. This thread is worth a slow read, because it names one concrete change a team could try this week without betting the whole workflow.`,
          },
          {
            speaker: "ren",
            text: `I'm ${hosts.con.name}. Keep the claim as small as the post. One thread is a sighting, not a trend, and the careful read starts by saying what is not shown.`,
          },
          {
            speaker: "mira",
            text: "The appealing version is that a default path got shorter, and a person who already does this work can check the result before anyone else depends on it.",
          },
          {
            speaker: "ren",
            text: "A shorter path can still hide the cost. I want the failed run, the person who cleans it up, and the case where the happy path is the only path.",
          },
          {
            speaker: "mira",
            text: "If the replies name a mechanism, that is more useful than another note that says everything is different now. A mechanism can be tested.",
          },
          {
            speaker: "ren",
            text: "Useful is not the same as proven. I want a second source, or at least a limit the author will accept, before a team rewrites a process around it.",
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
            text: "That is the take. Both sides, about a minute and a half, and the links sit under the claims that need them.",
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
  return { title: language === "zh" ? `${hosts.pro.name} 和 ${hosts.con.name}：${title}` : `${hosts.pro.name} vs ${hosts.con.name}: ${title}`, language, lines }
}

export function wordCount(script: Script): number {
  return countSpoken(script, script.language === "zh" ? "zh" : "en")
}

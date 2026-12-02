import type { Language, Script, ScriptLine } from "@/lib/types"

export function buildMockScript(input: {
  title: string
  text: string
  language: Language
  sources?: { id: string; url: string }[]
}): Script {
  const title = input.title.trim() || (input.language === "zh" ? "这条新闻" : "this story")
  const snippet = snippetFrom(input.text, title, input.language)
  const lines = input.language === "zh" ? chineseLines(title, snippet) : englishLines(title, snippet)
  const sources = input.sources ?? []
  if (sources.length) {
    lines.forEach((line, index) => {
      if (index === 0 || index === lines.length - 1) return
      const source = sources[(index - 1) % sources.length]!
      line.sourcePostId = source.id
      line.sourceUrl = source.url
    })
  }
  return {
    title: input.language === "zh" ? `值得吵一架：${title}` : `Worth arguing: ${title}`,
    language: input.language,
    lines,
  }
}

function snippetFrom(text: string, title: string, language: Language): string {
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
  if (chosen.length < 40) {
    return language === "zh"
      ? "原文差不多就给了标题，细节很少。"
      : "The source barely gets past the headline."
  }
  const limit = language === "zh" ? 70 : 160
  const slice = chosen.slice(0, limit)
  const cut = slice.replace(/[，。,.!！?？;；:]\s*[^，。,.!！?？;；:]*$/, "").trim() || slice.trim()
  return cut.length > 24 ? cut : slice.trim()
}

function englishLines(title: string, snippet: string): ScriptLine[] {
  return [
    {
      speaker: "mira",
      text: `Welcome to HypeCast. I'm Mira. Today Ren and I are going to argue about one story: ${title}.`,
    },
    {
      speaker: "ren",
      text: `I'm Ren. Here is the part I can actually stand behind. ${snippet}`,
    },
    {
      speaker: "mira",
      text: "That is the version people will forward. The appealing read is that something concrete changed, and a team could use it this week.",
    },
    {
      speaker: "ren",
      text: "Maybe. I want the smaller claim. What did the source show, and what are we pasting on top of it because the headline was confident?",
    },
    {
      speaker: "mira",
      text: "The generous version is a narrow pilot. Pick one workflow, keep a person on the decision, and measure whether time or quality actually moves.",
    },
    {
      speaker: "ren",
      text: "I like that version, and I don't think it is the version being sold. A launch post skips the measurement and talks as if the pilot already finished.",
    },
    {
      speaker: "mira",
      text: "Steelman it with me, then. If the mechanism is real, who gets a better Tuesday?",
    },
    {
      speaker: "ren",
      text: "People who already have budget to experiment, and someone technical enough to notice when the output is fluent and wrong.",
    },
    {
      speaker: "mira",
      text: "And everyone else?",
    },
    {
      speaker: "ren",
      text: "They inherit the edge cases. The demo never shows the cleanup, the bill, or the person who is quietly worse off.",
    },
    {
      speaker: "mira",
      text: "So the case for it is speed on a well-specified task. The case against it is that we treat a single source like a trend.",
    },
    {
      speaker: "ren",
      text: "Yes. Attention is not evidence. A front-page score is not a methods section.",
    },
    {
      speaker: "mira",
      text: "What would change your mind?",
    },
    {
      speaker: "ren",
      text: "A second source, a number I can recompute, and one honest paragraph about what failed. Until then I am unconvinced, not bored.",
    },
    {
      speaker: "mira",
      text: "What should someone do after they hear this, besides nod?",
    },
    {
      speaker: "ren",
      text: "Open the link. Read past the first screen. Ask who pays if the happy path is the only path in the write-up.",
    },
    {
      speaker: "mira",
      text: `My takeaway is smaller than the headline. ${title} is worth ten minutes of skepticism. It is not a new strategy deck.`,
    },
    {
      speaker: "ren",
      text: "Agreed. Keep the claim. Drop the aura.",
    },
    {
      speaker: "mira",
      text: "That's HypeCast. I'm Mira. Ren will still be unconvinced next time, which is the point. See you then.",
    },
  ]
}

function chineseLines(title: string, snippet: string): ScriptLine[] {
  return [
    {
      speaker: "mira",
      text: `欢迎收听 HypeCast。我是米拉。今天任和我只吵一件事：${title}。`,
    },
    {
      speaker: "ren",
      text: /[\u4e00-\u9fff]/.test(snippet)
        ? `我是任。我愿意认的部分只有这些。${snippet}`
        : `我是任。原文主要是英文。我先认标题「${title}」，不把推测说成原文里的事实。`,
    },
    {
      speaker: "mira",
      text: "大家转发的通常是好看的那一版。听起来像是有件具体的事变了，这周就能用上。",
    },
    {
      speaker: "ren",
      text: "先把话说小。原文到底展示了什么，哪些是我们因为标题很肯定才补上去的？",
    },
    {
      speaker: "mira",
      text: "好的那一版是一次很窄的试点。选一个流程，决定权留在人手里，看时间和质量有没有真的动。",
    },
    {
      speaker: "ren",
      text: "这个版本我喜欢。可发布文卖的往往不是它。试点还没做完，语气已经像结果。",
    },
    {
      speaker: "mira",
      text: "那你跟我把好处说满。如果机制是真的，谁的星期二会好过一点？",
    },
    {
      speaker: "ren",
      text: "已经有预算试错的人，还有能听出「说得很顺但其实是错的」的人。",
    },
    {
      speaker: "mira",
      text: "其他人呢？",
    },
    {
      speaker: "ren",
      text: "他们接手边界情况。演示里不会出现收拾残局的人、账单，以及悄悄变得更糟的那一方。",
    },
    {
      speaker: "mira",
      text: "所以赞成的理由是，任务够清楚时它能省时间。反对的理由是，我们把单一来源听成了趋势。",
    },
    {
      speaker: "ren",
      text: "对。注意力不是证据。热度也不是方法部分。",
    },
    {
      speaker: "mira",
      text: "什么会让你改口？",
    },
    {
      speaker: "ren",
      text: "第二个来源，一个我能自己重算的数字，还有一段老实写出失败的话。在那之前，我是不信，不是觉得无聊。",
    },
    {
      speaker: "mira",
      text: "听完的人除了点头，还能做什么？",
    },
    {
      speaker: "ren",
      text: "打开链接，读过第一屏。问一句：如果文章里只有顺利的那条路，谁来付代价？",
    },
    {
      speaker: "mira",
      text: `我的结论比标题小。${title} 值得花十分钟怀疑。它还不配变成一份新的战略稿。`,
    },
    {
      speaker: "ren",
      text: "同意。把主张留下，把光环拿掉。",
    },
    {
      speaker: "mira",
      text: "这里是 HypeCast，我是米拉。任下次还是不会轻易被说服，这正是这档节目要做的事。我们下次见。",
    },
  ]
}

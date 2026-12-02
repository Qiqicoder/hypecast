import type { RawStory, StoryCard } from "@/lib/types"

const FOR_EN = [
  [
    "The claim is attached to a public source, so a listener can check it after the episode.",
    "It names a concrete shift, which is more useful than another note that AI is changing everything.",
  ],
  [
    "There is a specific artifact to argue about, not a mood.",
    "A public link means the skeptical read can be checked, not just felt.",
  ],
  [
    "Someone put a mechanism in writing. That is a better start than a demo video.",
    "The surrounding discussion is already public, so the counterargument does not have to be invented.",
  ],
]

const FOR_ZH = [
  ["主张挂在公开来源上，听完可以自己去核对。", "它说的是一件具体的变化，比又一句「AI 正在改变一切」有用。"],
  ["有一个具体的东西可以吵，不是一种气氛。", "链接是公开的，怀疑可以核对，不必只靠感觉。"],
  ["有人把机制写下来了。这比一段演示视频更能开头。", "周围的讨论已经公开，反方不用现编。"],
]

const AGAINST_EN = [
  [
    "A hot score is attention, not a methods section. Cost and failure modes may be thinner than the headline.",
    "One post is not a trend. Confident sentences are still claims, and claims have to survive a bad week.",
  ],
  [
    "Launch posts crop out the cleanup, the bill, and the person who is quietly worse off.",
    "Fluency is not evidence. A smooth description can hide a result that only works on the friendly example.",
  ],
  [
    "Generalizing from a single source is how a careful story turns into hype.",
    "If the eval, the license, or the failure cases are missing, the episode should say that out loud.",
  ],
]

const AGAINST_ZH = [
  ["热度是注意力，不是方法。成本和失败方式可能比标题薄得多。", "一篇帖子还不是趋势。写得很肯定的句子仍然只是主张。"],
  ["发布文会裁掉收拾残局的人、账单，以及悄悄变得更糟的那一方。", "顺不是证据。一段流畅的描述可以藏住只在友好例子上成立的结果。"],
  ["从单一来源推到整个行业，小心的故事就会变成炒作。", "如果评测、许可证或失败案例缺席，节目应该把这句说出来。"],
]

export function templateCard(raw: RawStory): StoryCard {
  const excerpt = (raw.text || "").replace(/\s+/g, " ").trim()
  const clip = excerpt.length > 180 ? `${excerpt.slice(0, 176).replace(/\s+\S*$/, "")}…` : excerpt
  const variant = hashIndex(raw.title, FOR_EN.length)
  const prosEn = [...FOR_EN[variant]!]
  const prosZh = [...FOR_ZH[variant]!]
  if (raw.points && raw.points > 80) {
    prosEn[1] = `It already has ${raw.points} points on Hacker News, so the argument is getting a real stress test.`
    prosZh[1] = `Hacker News 上已经有 ${raw.points} 分，这套说法正在被人认真顶回去。`
  }
  return {
    id: raw.id,
    source: raw.source,
    title: raw.title,
    url: raw.url,
    discussionUrl: raw.discussionUrl,
    text: [raw.title, excerpt, raw.url].filter(Boolean).join("\n\n"),
    brief: {
      en: englishBrief(raw, clip, variant),
      zh: chineseBrief(raw, clip, variant),
    },
    pros: { en: prosEn, zh: prosZh },
    cons: { en: AGAINST_EN[variant]!, zh: AGAINST_ZH[variant]! },
    points: raw.points,
    author: raw.author,
    collectedAt: new Date().toISOString(),
    briefSource: "template",
  }
}

const CLOSER_EN = [
  "The episode should ask whether it still holds once cost, evaluation, and the people affected are in the frame.",
  "It is worth a show if the host can say what changed for a real team, and the skeptic can say what the post refused to measure.",
  "Hold the claim next to the missing pieces: the bill, the failed run, and who has to live with the output.",
]

const CLOSER_ZH = [
  "节目要问的是，把成本、评测和被影响到的人放进来之后，它还站不站得住。",
  "值得做成一期，如果主持说得清对一个真实团队改变了什么，质疑的人说得清原文拒绝测量什么。",
  "把主张和缺掉的部分放在一起看：账单、失败的那次，以及谁得跟输出一起过日子。",
]

function englishBrief(raw: RawStory, clip: string, variant: number): string {
  const middle = clip
    ? clip
    : "What is public so far is a single post. That is enough to start an argument and not enough to settle one."
  const closer = raw.source === "x" ? "Treat the thread as a lead, and separate what was said from what was shown." : CLOSER_EN[variant]
  return `${middle} ${closer}`
}

function chineseBrief(raw: RawStory, clip: string, variant: number): string {
  const middle = clip ? `原文里比较具体的一段是：${clip}` : "目前公开的差不多只有一篇帖子。够开头，不够下结论。"
  const closer = raw.source === "x" ? "先把它当线索，分开「说了什么」和「展示了什么」。" : CLOSER_ZH[variant]
  return `${middle}${closer}`
}

function hashIndex(value: string, size: number): number {
  let hash = 0
  for (const char of value) hash = (hash * 33 + char.charCodeAt(0)) >>> 0
  return hash % size
}

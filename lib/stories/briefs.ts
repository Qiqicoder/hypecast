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


export function templateCard(raw: RawStory): StoryCard {
  const excerpt = (raw.text || "").replace(/\s+/g, " ").trim()
  const clip = excerpt.length > 180 ? `${excerpt.slice(0, 176).replace(/\s+\S*$/, "")}…` : excerpt
  const variant = hashIndex(raw.title, FOR_EN.length)
  const prosEn = [...FOR_EN[variant]!]
  if (raw.points && raw.points > 80) {
    prosEn[1] = `It already has ${raw.points} points on Hacker News, so the argument is getting a real stress test.`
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
      zh: englishBrief(raw, clip, variant),
    },
    pros: { en: prosEn, zh: [...prosEn] },
    cons: { en: AGAINST_EN[variant]!, zh: [...AGAINST_EN[variant]!] },
    points: raw.points,
    author: raw.author,
    collectedAt: new Date().toISOString(),
    briefSource: "template",
  }
}

const CLOSER_EN = [
  "The episode should ask whether it still holds once cost, evaluation, and the people affected are in the frame.",
  "It is worth a show if Fern can say what changed for a real team, and Sisyphus can say what the post refused to measure.",
  "Hold the claim next to the missing pieces: the bill, the failed run, and who has to live with the output.",
]


function englishBrief(raw: RawStory, clip: string, variant: number): string {
  const middle = clip
    ? clip
    : "What is public so far is a single post. That is enough to start an argument and not enough to settle one."
  const closer = raw.source === "x" ? "Treat the thread as a lead, and separate what was said from what was shown." : CLOSER_EN[variant]
  return `${middle} ${closer}`
}


function hashIndex(value: string, size: number): number {
  let hash = 0
  for (const char of value) hash = (hash * 33 + char.charCodeAt(0)) >>> 0
  return hash % size
}

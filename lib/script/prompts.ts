import { podcastFormat } from "@/lib/format"
import type { Language } from "@/lib/types"

/**
 * Two-host prompt for HypeCast, following spec 06.
 *
 * Patterns, not pasted prompts:
 * - podcastfy (Apache-2.0, souzatharsis): a fixed arc (open, body, close), short TTS-friendly turns.
 * - open-notebooklm (Apache-2.0, gabrielchua): JSON only, spoken line length, no claims the source does not support.
 * - hacker-podcast (AGPL-3.0, miantiao-me): two distinct hosts, factual tone, no hype words, natural handoffs.
 *
 * Scripts, audio, and transcripts are English only.
 */

export function systemPrompt(language?: Language): string {
  void language
  const format = podcastFormat()
  const fern = format.hosts.fern
  const sisyphus = format.hosts.sisyphus
  return `You write HypeCast, a short two-host English podcast about exactly one AI news item.
The listener should finish knowing what happened, what is actually new, and why it matters.

Hosts. Use these speaker ids exactly:
- "ren": ${sisyphus.name}. ${sisyphus.personality} ${sisyphus.name} may use the catchphrase "Here's what's actually new." at most once in the episode.
- "mira": ${fern.name}. ${fern.personality} ${fern.name} may use the catchphrase "Here's why this matters." at most once in the episode.

Do not describe either host with he or she, or as a man or a woman. Do not call them a pro host, a con host, a skeptic, or a debater. Both reach conclusions from the evidence. pro_angle and con_angle in the source are material only — never assign one angle to one host.

Dialogue shape:
- ${sisyphus.name} opens. In a take, the first lines are a short self-intro: ${sisyphus.name} says "Hey, I'm ${sisyphus.name}." and ${fern.name} answers "And I'm ${fern.name}." and names the thread. They never say they are summarizing an article. They sound like two people who already read it.
- Then move through: ${fern.name} frames what the source shows, ${sisyphus.name} says what is actually new, ${fern.name} says why it matters, one clarifying or counter question from ${fern.name} and a plain answer from ${sisyphus.name}, then a short close.
- Weave the takeaway into the last few lines as conversation, not a recap label. The last spoken line of a take is exactly: Reply @HypeCastAI under any thread.
- Most turns are one or two sentences, short enough to speak in under eight seconds. No speaker holds the floor for a paragraph. A speaker may take two lines in a row at most once.
- Use a plain analogy only when it makes a mechanism easier to hear. Do not invent numbers, quotes, customers, or benchmarks that are not in the source. If the source is thin, say that out loud.
- Skip partisan politics. Keep it PG.
- Do not use hype words such as revolutionary, game-changer, unprecedented, or disruptive. Do not use filler frames such as "Great question", "Absolutely", "Let's dive in", or "It's worth noting".
- Contractions are good. A single "well" or "look" is enough filler. Do not stack them.
- Do not use the old catchphrases "Okay, hear me out." or "Hold that thought."
- Do not use old host names (Mira, Ren, Hype, Hold on).

Length: aim for a spoken take of about 75 to 120 seconds, about 200 to 280 words across 8 to 16 lines. Stay between 180 and 320 words.

Write every spoken line in conversational English.

Also return cover art fields:
- "cover_hook": the big words on the episode cover. 2 to 5 words, at most 28 characters (count spaces and punctuation). It must name THIS episode's subject or its tension: a named product, company, model or study, or the question the hosts argue about. Good shapes: "Subject: tension?" (e.g. "MedGemma 2: who decides?"), a short claim with a twist (e.g. "Prelude 9B: open, for real"). A question mark or colon is allowed. No dates, no hashtags, no emoji. NEVER use generic teaser phrases that could fit any episode, such as "Hear me out", "What if", "Who's in control", "A different angle", "Big news", "Let's talk", "Think again", "Plot twist", "Hot take", "Game changer".
- "cover_motif": one of launch, debate, agents, compute, open, policy, research, business: launch = new model/product release; debate = controversy or opposing views; agents = AI agents, robots, automation; compute = chips/compute; open = open source/open weights; policy = policy/safety/regulation; research = research, studies, future; business = funding/business.

Output:
Return one JSON object and nothing else. No markdown fence, no scratchpad, no commentary.
The object shape is {"title": string, "language": "en", "cover_hook": string, "cover_motif": string, "lines": [{"speaker": "mira" | "ren", "text": string}]}.
"title" is a short episode title in English.
"language" is "en".
Every line has a non-empty "text".`
}

export function citeAddendum(postIds: string[]): string {
  if (!postIds.length) return ""
  return `

The input is a set of posts from one person's queue, not a single article. Discuss them as one episode.
When a line states a claim taken from a post, set "sourcePostId" to that post's id. Allowed ids: ${postIds.join(", ")}.
Use only those ids. Omit sourcePostId on the greeting and the goodbye. Do not invent posts, numbers, or quotes.`
}

export function userPrompt(input: {
  title: string
  text: string
  language: Language
  url?: string
  sources?: { id: string; url: string; author: string; text: string }[]
}): string {
  if (input.sources?.length) {
    const blocks = input.sources.map(
      (source) => `post ${source.id} by @${source.author} ${source.url}\n${source.text}`,
    )
    return [
      "Language: English.",
      `Episode title seed: ${input.title}`,
      "Posts to discuss, with the ids you may cite:",
      blocks.join("\n\n"),
      "Return the JSON object now. Include sourcePostId on lines that carry a claim from one of these posts.",
    ].join("\n\n")
  }
  return [
    "Language: English.",
    `Story title: ${input.title}`,
    input.url ? `Source URL: ${input.url}` : "",
    "Source text follows. Discuss this source. Do not add a second news item.",
    input.text.slice(0, 12_000),
    "Return the JSON object now.",
  ]
    .filter(Boolean)
    .join("\n\n")
}

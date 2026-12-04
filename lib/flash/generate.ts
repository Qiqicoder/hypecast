import { wordCount } from "@/lib/flash/script"
import { podcastFormat } from "@/lib/format"
import { geminiScriptModelList, hasGeminiKey } from "@/lib/config"
import { parseScript } from "@/lib/script/parse"
import type { Language, Script } from "@/lib/types"
import type { ScriptSource } from "@/lib/script/generate"
import { lensSpokenGroup, type Lens } from "@/lib/flash/angle"
import { angleGistInstruction } from "@/lib/flash/angle-gist"

const ENDPOINT = "https://generativelanguage.googleapis.com/v1beta/models"

export async function generateFlashScript(input: {
  title: string
  text: string
  language: Language
  sources?: ScriptSource[]
  /** Lens label only. The user's angle wording is never passed to the model. */
  lens?: Lens | null
  /** Custom lens only: internal sanitized, paraphrased gist (lib/flash/angle-gist.ts). */
  angleGist?: string | null
  fetchImpl?: typeof fetch
  sleep?: (ms: number) => Promise<void>
}): Promise<Script> {
  if (!hasGeminiKey() && !input.fetchImpl) throw new Error("GEMINI_API_KEY is not set.")
  const fetchImpl = input.fetchImpl ?? fetch
  const sleep = input.sleep ?? ((ms: number) => new Promise((resolve) => setTimeout(resolve, ms)))
  const format = podcastFormat()
  const band = format.lengths.flash
  const delays = format.tts.retryDelaysMs
  let attempts = 0
  let feedback = ""
  let lastError = "Flash script failed."
  for (const model of geminiScriptModelList()) {
    for (let retry = 0; retry < 3 && attempts < format.tts.maxAttempts; retry += 1) {
      attempts += 1
      try {
        const raw = await requestFlash(input, model, feedback, fetchImpl)
        const script = parseScript(raw, "en")
        const words = wordCount(script)
        if (words < band.minWords || words > band.maxWords) {
          feedback = `Script is ${words} words. Stay between ${band.minWords} and ${band.maxWords}.`
          lastError = feedback
          continue
        }
        return script
      } catch (error) {
        lastError = error instanceof Error ? error.message : "Flash script failed."
        if (/\(429\)|\(503\)/.test(lastError) && retry < 2 && attempts < format.tts.maxAttempts) {
          await sleep(delays[retry] ?? 0)
          continue
        }
        if (/\(429\)|\(503\)/.test(lastError)) break
        feedback = lastError
      }
    }
  }
  throw new Error(lastError)
}

async function requestFlash(
  input: { title: string; text: string; language: Language; sources?: ScriptSource[]; lens?: Lens | null; angleGist?: string | null },
  model: string,
  feedback: string,
  fetchImpl: typeof fetch,
): Promise<string> {
  const format = podcastFormat()
  const band = format.lengths.flash
  const response = await fetchImpl(`${ENDPOINT}/${model}:generateContent`, {
    method: "POST",
    headers: { "Content-Type": "application/json", "x-goog-api-key": process.env.GEMINI_API_KEY ?? "" },
    body: JSON.stringify({
      systemInstruction: { parts: [{ text: flashSystem(input.language) }] },
      contents: [
        {
          role: "user",
          parts: [
            {
              text: [
                `Language: English.`,
                `Thread title seed: ${input.title}`,
                `${format.hosts.sisyphus.name} (ren) explains what is actually new. ${format.hosts.fern.name} (mira) tells the story and why it matters. Do not assign pro or con angles to a host.`,
                `They introduce themselves by those names. Target ${band.targetMin} to ${band.targetMax} words, about ${band.secondsMin} to ${band.secondsMax} seconds.`,
                feedback ? `Your previous draft failed: ${feedback}` : "",
                lensInstruction(input.lens ?? null),
                input.lens === "custom" ? angleGistInstruction(input.angleGist) : "",
                "Thread:",
                input.text.slice(0, 8_000),
              ]
                .filter(Boolean)
                .join("\n\n"),
            },
          ],
        },
      ],
      generationConfig: { temperature: 0.7, responseMimeType: "application/json" },
    }),
    signal: AbortSignal.timeout(45_000),
  })
  if (!response.ok) {
    const detail = (await response.text()).slice(0, 240)
    throw new Error(`Gemini script request failed (${response.status}). ${detail}`)
  }
  const payload = (await response.json()) as { candidates?: Array<{ content?: { parts?: Array<{ text?: string }> } }> }
  const text = payload.candidates?.[0]?.content?.parts?.map((part) => part.text ?? "").join("").trim()
  if (!text) throw new Error("Gemini returned an empty script.")
  return text
}

export function lensInstruction(lens: Lens | null): string {
  if (!lens) return ""
  const group = lensSpokenGroup(lens)
  const cold = lens === "custom" ? "We're looking at this from this angle." : `We're looking at this for ${group}.`
  const lines = [
    `Lens: ${lens === "custom" ? "your angle" : lens}. Early on, one host says exactly: "${cold}"`,
    `${podcastFormat().hosts.sisyphus.name} explains what concretely changes for ${group === "this angle" ? "people looking from this angle" : group}. ${podcastFormat().hosts.fern.name} tells a day-to-day story of ${group === "this angle" ? "people looking from this angle" : group}.`,
    "Never quote or paraphrase a user's own angle wording. For the custom lens say only \"from this angle\" or \"your angle\".",
  ]
  if (lens === "markets") {
    lines.push('Markets: discuss mechanisms only. No price predictions, no buy/sell advice, no target prices. Do not write "This is not financial advice."; it is inserted separately.')
  }
  return lines.join("\n")
}

function flashSystem(language: Language): string {
  void language
  const format = podcastFormat()
  const band = format.lengths.flash
  const hosts = format.hosts
  return `You write one HypeCast take, a two-host conversation about a single thread, in English.
- "ren" is ${hosts.sisyphus.name}. ${hosts.sisyphus.personality} Catchphrase, at most once: "Here's what's actually new."
- "mira" is ${hosts.fern.name}. ${hosts.fern.personality} Catchphrase, at most once: "Here's why this matters."
Do not assign pro or con angles to a host. Both reach conclusions from the evidence. Do not describe either host with he or she, or as a man or a woman. Do not use old host names.
${hosts.sisyphus.name} opens. ${hosts.fern.name} closes with exactly: Reply @HypeCastAI under any thread.
Length: ${band.targetMin} to ${band.targetMax} spoken words, about ${band.secondsMin} to ${band.secondsMax} seconds. Stay between ${band.minWords} and ${band.maxWords}.
Also return "cover_hook", the big words on the episode cover. 2 to 5 words, at most 28 characters (count spaces and punctuation). It must name THIS episode's subject or its tension: a named product, company, model or study, or the question the hosts argue about. Good shapes: "Subject: tension?" (e.g. "MedGemma 2: who decides?"), a short claim with a twist (e.g. "Prelude 9B: open, for real"). A question mark or colon is allowed. No dates, no hashtags, no emoji. NEVER use generic teaser phrases that could fit any episode, such as "Hear me out", "What if", "Who's in control", "A different angle", "Big news", "Let's talk", "Think again", "Plot twist", "Hot take", "Game changer". Also return "cover_motif" (one of launch, debate, agents, compute, open, policy, research, business: launch = new model/product release; debate = controversy or opposing views; agents = AI agents, robots, automation; compute = chips/compute; open = open source/open weights; policy = policy/safety/regulation; research = research, studies, future; business = funding/business).
Do not invent numbers or quotes. Return one JSON object: {"title": string, "language": "en", "cover_hook": string, "cover_motif": string, "lines": [{"speaker": "mira"|"ren", "text": string}]}.`
}

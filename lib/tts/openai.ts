import { openaiBaseUrl } from "@/lib/config"
import type { Speaker } from "@/lib/types"

const VOICE_INSTRUCTIONS: Record<Speaker, string> = {
  mira: "Unhurried, clear storyteller. Conversational, not announcer-like. Mid pitch, no theatrical contrast.",
  ren: "Calm, measured technical read. Steady pace, low drama, precise without showing off.",
}

export function openAiVoice(speaker: Speaker): string {
  if (speaker === "mira") {
    return process.env.OPENAI_TTS_VOICE_FERN?.trim() || process.env.OPENAI_TTS_VOICE_HOST?.trim() || "coral"
  }
  return process.env.OPENAI_TTS_VOICE_SISYPHUS?.trim() || process.env.OPENAI_TTS_VOICE_SKEPTIC?.trim() || "ash"
}

export async function synthesizeOpenAi(text: string, speaker: Speaker): Promise<Buffer> {
  const key = process.env.OPENAI_API_KEY
  if (!key) throw new Error("OPENAI_API_KEY is not set.")
  const model = process.env.OPENAI_TTS_MODEL?.trim() || "gpt-4o-mini-tts"
  const response = await fetch(`${openaiBaseUrl()}/audio/speech`, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${key}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      model,
      voice: openAiVoice(speaker),
      input: text,
      instructions: VOICE_INSTRUCTIONS[speaker],
      response_format: "mp3",
    }),
    signal: AbortSignal.timeout(40_000),
  })
  if (!response.ok) {
    const detail = (await response.text()).slice(0, 280)
    throw new Error(`OpenAI speech request failed (${response.status}). ${detail}`)
  }
  return Buffer.from(await response.arrayBuffer())
}

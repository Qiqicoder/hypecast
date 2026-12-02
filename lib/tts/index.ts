import { ttsProvider } from "@/lib/config"
import type { Speaker } from "@/lib/types"
import { synthesizeMinimax } from "@/lib/tts/minimax"
import { synthesizeOpenAi } from "@/lib/tts/openai"
import { synthesizeQwen } from "@/lib/tts/qwen"
import { mockSpeech } from "@/lib/tts/tones"

export async function synthesizeLine(text: string, speaker: Speaker, mock: boolean): Promise<Buffer> {
  if (mock) return mockSpeech(text, speaker)
  const provider = ttsProvider()
  if (provider === "qwen") return synthesizeQwen(text, speaker)
  if (provider === "minimax") return synthesizeMinimax(text, speaker)
  if (provider === "gemini") {
    throw new Error("Gemini speaks a whole episode at once. Use synthesizeEpisode.")
  }
  return synthesizeOpenAi(text, speaker)
}

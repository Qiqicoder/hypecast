import { concatMp3 } from "@/lib/audio/concat"
import { ttsProvider } from "@/lib/config"
import type { Script } from "@/lib/types"
import { synthesizeLine } from "@/lib/tts"
import { synthesizeGeminiEpisode } from "@/lib/tts/gemini"
import { loadTone } from "@/lib/tts/tones"

/** One buffer for a finished episode. Gemini speaks the whole script in as few calls as possible. */
export async function synthesizeEpisode(script: Script, mock: boolean): Promise<Buffer> {
  if (!mock && ttsProvider() === "gemini") return synthesizeGeminiEpisode(script)
  const parts: Buffer[] = []
  for (const line of script.lines) {
    parts.push(await synthesizeLine(line.text, line.speaker, mock))
  }
  const pause = await loadTone("pause").catch(() => null)
  return concatMp3(parts, pause)
}

import type { Speaker } from "@/lib/types"

/**
 * MiniMax T2A. Stub for milestone 1.
 * Preset voice ids are examples; confirm them in the MiniMax console before enabling.
 */
export const minimaxTtsConfig = {
  endpoint: process.env.MINIMAX_TTS_ENDPOINT?.trim() || "https://api.minimax.io/v1/t2a_v2",
  model: process.env.MINIMAX_TTS_MODEL?.trim() || "speech-02-turbo",
  voices: {
    mira: process.env.MINIMAX_TTS_VOICE_FERN?.trim() || process.env.MINIMAX_TTS_VOICE_HOST?.trim() || "female-shaonv",
    ren: process.env.MINIMAX_TTS_VOICE_SISYPHUS?.trim() || process.env.MINIMAX_TTS_VOICE_SKEPTIC?.trim() || "male-qn-qingse",
  } satisfies Record<Speaker, string>,
}

export function buildMinimaxSpeechBody(text: string, speaker: Speaker) {
  return {
    model: minimaxTtsConfig.model,
    text,
    stream: false,
    voice_setting: {
      voice_id: minimaxTtsConfig.voices[speaker],
      speed: 1,
      vol: 1,
      pitch: 0,
    },
    audio_setting: {
      sample_rate: 32000,
      bitrate: 128000,
      format: "mp3",
      channel: 1,
    },
  }
}

export async function synthesizeMinimax(text: string, speaker: Speaker): Promise<Buffer> {
  if (!process.env.MINIMAX_API_KEY) {
    throw new Error("MINIMAX_API_KEY is not set.")
  }
  void text
  void speaker
  throw new Error(
    "MiniMax TTS is stubbed. Set TTS_PROVIDER=openai for speech now, or implement synthesizeMinimax in lib/tts/minimax.ts against the T2A endpoint.",
  )
}

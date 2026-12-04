import type { Speaker } from "@/lib/types"

/**
 * Qwen3-TTS via DashScope. Stub for milestone 1.
 * The request shape is the swap point for a later Chinese-voice pass.
 * Docs: https://www.alibabacloud.com/help/en/model-studio/qwen-tts
 */
export const qwenTtsConfig = {
  endpoint:
    process.env.DASHSCOPE_TTS_ENDPOINT?.trim() ||
    "https://dashscope.aliyuncs.com/api/v1/services/aigc/multimodal-generation/generation",
  model: process.env.QWEN_TTS_MODEL?.trim() || "qwen3-tts-flash",
  voices: {
    mira: process.env.QWEN_TTS_VOICE_FERN?.trim() || process.env.QWEN_TTS_VOICE_HOST?.trim() || "Cherry",
    ren: process.env.QWEN_TTS_VOICE_SISYPHUS?.trim() || process.env.QWEN_TTS_VOICE_SKEPTIC?.trim() || "Ethan",
  } satisfies Record<Speaker, string>,
}

export function buildQwenSpeechBody(text: string, speaker: Speaker) {
  return {
    model: qwenTtsConfig.model,
    input: {
      text,
      voice: qwenTtsConfig.voices[speaker],
      language_type: "Auto",
    },
  }
}

export async function synthesizeQwen(text: string, speaker: Speaker): Promise<Buffer> {
  if (!process.env.DASHSCOPE_API_KEY) {
    throw new Error("DASHSCOPE_API_KEY is not set.")
  }
  // Kept as a stub so the provider can be selected in config without pretending
  // an untested DashScope call succeeded. Wire `buildQwenSpeechBody` to fetch
  // when the Chinese-voice pass starts.
  void text
  void speaker
  throw new Error(
    "Qwen3-TTS is stubbed. Set TTS_PROVIDER=openai for speech now, or implement synthesizeQwen in lib/tts/qwen.ts against the DashScope endpoint.",
  )
}

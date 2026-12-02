import type { TtsProviderId } from "@/lib/types"

export function shouldMock(): boolean {
  if (process.env.HYPECAST_MOCK === "1") return true
  if (process.env.HYPECAST_MOCK === "0") return false
  return !process.env.OPENAI_API_KEY
}

export function scriptModel(): string {
  return process.env.OPENAI_MODEL?.trim() || "gpt-4o-mini"
}

export function openaiBaseUrl(): string {
  return (process.env.OPENAI_BASE_URL?.trim() || "https://api.openai.com/v1").replace(/\/$/, "")
}

export function ttsProvider(): TtsProviderId {
  const value = process.env.TTS_PROVIDER?.trim().toLowerCase()
  if (value === "qwen" || value === "minimax" || value === "openai") return value
  return "openai"
}

export function ttsModelLabel(): string {
  const provider = ttsProvider()
  if (provider === "qwen") return process.env.QWEN_TTS_MODEL?.trim() || "qwen3-tts-flash"
  if (provider === "minimax") return process.env.MINIMAX_TTS_MODEL?.trim() || "speech-02-turbo"
  return process.env.OPENAI_TTS_MODEL?.trim() || "gpt-4o-mini-tts"
}

export function publicConfig() {
  return {
    mock: shouldMock(),
    ttsProvider: shouldMock() ? "mock" : ttsProvider(),
    scriptModel: scriptModel(),
    ttsModel: shouldMock() ? "demo-tones" : ttsModelLabel(),
    voices: {
      mira: process.env.OPENAI_TTS_VOICE_HOST?.trim() || "coral",
      ren: process.env.OPENAI_TTS_VOICE_SKEPTIC?.trim() || "ash",
    },
  }
}

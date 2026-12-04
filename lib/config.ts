import { podcastFormat } from "@/lib/format"
import type { LlmProviderId, TtsProviderId } from "@/lib/types"

export function hasGeminiKey(): boolean {
  return Boolean(process.env.GEMINI_API_KEY?.trim())
}

export function shouldMock(): boolean {
  if (process.env.HYPECAST_MOCK === "1") return true
  if (process.env.HYPECAST_MOCK === "0") return false
  return !process.env.OPENAI_API_KEY?.trim() && !hasGeminiKey()
}

export function llmProvider(): LlmProviderId {
  const value = process.env.LLM_PROVIDER?.trim().toLowerCase()
  if (value === "gemini" || value === "openai") return value
  return hasGeminiKey() ? "gemini" : "openai"
}

export function geminiScriptModel(): string {
  return process.env.GEMINI_MODEL?.trim() || "gemini-3.5-flash-lite"
}

/** Primary model, then GEMINI_FALLBACK_MODELS (default gemini-2.5-flash). */
export function geminiScriptModelList(): string[] {
  const primary = geminiScriptModel()
  const rest = (process.env.GEMINI_FALLBACK_MODELS?.trim() || "gemini-2.5-flash")
    .split(/[,\s]+/)
    .map((model) => model.trim())
    .filter((model) => model && model !== primary)
  return [primary, ...rest]
}

export function geminiScriptFallbackModel(): string {
  return process.env.GEMINI_MODEL_FALLBACK?.trim() || "gemini-3.5-flash-lite"
}

export function geminiTtsModel(): string {
  return process.env.GEMINI_TTS_MODEL?.trim() || "gemini-3.1-flash-tts-preview"
}

export function geminiTtsFallbackModel(): string {
  return process.env.GEMINI_TTS_FALLBACK_MODEL?.trim() || "gemini-2.5-flash-preview-tts"
}

export function geminiVoiceHost(): string {
  return podcastFormat().hosts.fern.voice
}

export function geminiVoiceSkeptic(): string {
  return podcastFormat().hosts.sisyphus.voice
}

export function geminiVoiceFern(): string {
  return geminiVoiceHost()
}

export function geminiVoiceSisyphus(): string {
  return geminiVoiceSkeptic()
}

export function scriptModel(): string {
  if (llmProvider() === "gemini") return geminiScriptModel()
  return process.env.OPENAI_MODEL?.trim() || "gpt-4o-mini"
}

export function openaiBaseUrl(): string {
  return (process.env.OPENAI_BASE_URL?.trim() || "https://api.openai.com/v1").replace(/\/$/, "")
}

export function ttsProvider(): TtsProviderId {
  const value = process.env.TTS_PROVIDER?.trim().toLowerCase()
  if (value === "gemini" || value === "qwen" || value === "minimax" || value === "openai") return value
  return hasGeminiKey() ? "gemini" : "openai"
}

export function ttsModelLabel(): string {
  const provider = ttsProvider()
  if (provider === "gemini") return geminiTtsModel()
  if (provider === "qwen") return process.env.QWEN_TTS_MODEL?.trim() || "qwen3-tts-flash"
  if (provider === "minimax") return process.env.MINIMAX_TTS_MODEL?.trim() || "speech-02-turbo"
  return process.env.OPENAI_TTS_MODEL?.trim() || "gpt-4o-mini-tts"
}

export function publicConfig() {
  const provider = ttsProvider()
  return {
    mock: shouldMock(),
    llmProvider: shouldMock() ? "mock" : llmProvider(),
    ttsProvider: shouldMock() ? "mock" : provider,
    scriptModel: shouldMock() ? "demo-template" : scriptModel(),
    ttsModel: shouldMock() ? "demo-tones" : ttsModelLabel(),
    voices:
      provider === "gemini"
        ? { mira: geminiVoiceHost(), ren: geminiVoiceSkeptic() }
        : {
            mira: process.env.OPENAI_TTS_VOICE_FERN?.trim() || process.env.OPENAI_TTS_VOICE_HOST?.trim() || "coral",
            ren: process.env.OPENAI_TTS_VOICE_SISYPHUS?.trim() || process.env.OPENAI_TTS_VOICE_SKEPTIC?.trim() || "ash",
          },
  }
}

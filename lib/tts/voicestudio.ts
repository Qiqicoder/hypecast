import type { Speaker } from "@/lib/types"

/**
 * VoiceStudio (Ziying's local TTS on the Mac mini) client. One call per script line.
 * Docs: https://tools.kkisadog.site/tts/docs
 * - POST {base}/v1/audio/speech, Bearer key, body {input, voice, language, response_format}
 * - Returns audio bytes; header X-Audio-Duration-Seconds is the exact clip length.
 * - Serialized server-side (one at a time). 429 = queue full.
 */

export type VoiceStudioVoice = "sisyphus" | "fern"

export type VoiceStudioFailure = "busy" | "timeout" | "unreachable" | "error"

export class VoiceStudioError extends Error {
  constructor(
    message: string,
    readonly kind: VoiceStudioFailure,
    readonly status?: number,
  ) {
    super(message)
  }
}

export function voiceStudioBaseUrl(): string {
  return (process.env.VOICESTUDIO_TTS_BASE_URL?.trim() || "https://tools.kkisadog.site/tts").replace(/\/+$/, "")
}

export function voiceStudioConfigured(): boolean {
  return Boolean(process.env.VOICESTUDIO_TTS_API_KEY?.trim())
}

/** mira = Fern -> `fern`; ren = Sisyphus -> `sisyphus`. */
export function voiceStudioVoiceFor(speaker: Speaker): VoiceStudioVoice {
  return speaker === "ren" ? "sisyphus" : "fern"
}

export interface VoiceStudioClip {
  audio: Buffer
  contentType: string
  /** From X-Audio-Duration-Seconds, or null when the header is missing. */
  headerDurationSeconds: number | null
  elapsedMs: number
}

export async function synthesizeVoiceStudioLine(
  text: string,
  speaker: Speaker,
  options: { timeoutMs: number; fetchImpl?: typeof fetch },
): Promise<VoiceStudioClip> {
  const key = process.env.VOICESTUDIO_TTS_API_KEY?.trim()
  if (!key) throw new VoiceStudioError("VOICESTUDIO_TTS_API_KEY is not set.", "unreachable")
  const input = text.trim()
  if (!input) throw new VoiceStudioError("Empty line.", "error")
  if (input.length > 1000) throw new VoiceStudioError("Line is longer than 1000 characters.", "error")
  const fetchImpl = options.fetchImpl ?? fetch
  const started = Date.now()
  let response: Response
  try {
    response = await fetchImpl(`${voiceStudioBaseUrl()}/v1/audio/speech`, {
      method: "POST",
      headers: { Authorization: `Bearer ${key}`, "Content-Type": "application/json" },
      body: JSON.stringify({
        input,
        voice: voiceStudioVoiceFor(speaker),
        language: "en",
        response_format: "wav",
      }),
      signal: AbortSignal.timeout(Math.max(1_000, Math.floor(options.timeoutMs))),
    })
  } catch (error) {
    const name = error instanceof Error ? error.name : ""
    if (name === "TimeoutError" || name === "AbortError") {
      throw new VoiceStudioError(`VoiceStudio timed out after ${Math.round(options.timeoutMs / 1000)} s.`, "timeout")
    }
    throw new VoiceStudioError(`VoiceStudio unreachable: ${error instanceof Error ? error.message : "network error"}`, "unreachable")
  }
  if (response.status === 429) throw new VoiceStudioError("VoiceStudio queue is full (429).", "busy", 429)
  if (!response.ok) {
    const detail = (await response.text().catch(() => "")).slice(0, 200)
    throw new VoiceStudioError(`VoiceStudio HTTP ${response.status}${detail ? `: ${detail}` : ""}`, "error", response.status)
  }
  const audio = Buffer.from(await response.arrayBuffer())
  if (audio.length < 44) throw new VoiceStudioError("VoiceStudio returned no audio.", "error", response.status)
  const header = Number(response.headers.get("x-audio-duration-seconds"))
  return {
    audio,
    contentType: response.headers.get("content-type") ?? "audio/wav",
    headerDurationSeconds: Number.isFinite(header) && header > 0 ? header : null,
    elapsedMs: Date.now() - started,
  }
}

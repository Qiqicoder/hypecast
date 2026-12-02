import { concatWav, pcmToWav } from "@/lib/audio/wav"
import {
  geminiTtsFallbackModel,
  geminiTtsModel,
  geminiVoiceHost,
  geminiVoiceSkeptic,
  hasGeminiKey,
} from "@/lib/config"
import type { Script, ScriptLine } from "@/lib/types"

export type FetchLike = (input: string, init?: RequestInit) => Promise<Response>

const ENDPOINT = "https://generativelanguage.googleapis.com/v1beta/models"
/** Stay under one free-tier call when the episode fits. Split only past this. */
const MAX_CHUNK_CHARS = 4_500

export function chunkScript(script: Script, maxChars = MAX_CHUNK_CHARS): ScriptLine[][] {
  const chunks: ScriptLine[][] = []
  let current: ScriptLine[] = []
  let size = 0
  for (const line of script.lines) {
    const piece = dialogueLine(line).length
    if (current.length && size + piece > maxChars) {
      chunks.push(current)
      current = []
      size = 0
    }
    current.push(line)
    size += piece
  }
  if (current.length) chunks.push(current)
  return chunks
}

export function dialogueLine(line: ScriptLine): string {
  const speaker = line.speaker === "mira" ? "Host" : "Skeptic"
  return `${speaker}: ${line.text}\n`
}

export async function synthesizeGeminiEpisode(script: Script, fetchImpl: FetchLike = fetch): Promise<Buffer> {
  if (!hasGeminiKey()) throw new Error("GEMINI_API_KEY is not set.")
  const chunks = chunkScript(script)
  const wavs: Buffer[] = []
  let model = geminiTtsModel()
  for (const lines of chunks) {
    const spoken = await speakChunk(lines, model, fetchImpl).catch(async (error: unknown) => {
      if (model !== geminiTtsFallbackModel() && shouldFallback(error)) {
        model = geminiTtsFallbackModel()
        try {
          return await speakChunk(lines, model, fetchImpl)
        } catch (again) {
          throw clarifyGeminiError(again)
        }
      }
      throw clarifyGeminiError(error)
    })
    wavs.push(spoken)
  }
  return wavs.length === 1 ? wavs[0]! : concatWav(wavs)
}

/** One call for the whole episode. Split only after a length error, and stop at `maxCalls`. */
export async function synthesizeGeminiEpisodeBudget(
  script: Script,
  maxCalls = 4,
  fetchImpl: FetchLike = fetch,
): Promise<Buffer> {
  if (!hasGeminiKey()) throw new Error("GEMINI_API_KEY is not set.")
  let calls = 0
  let model = geminiTtsModel()
  const speak = async (lines: ScriptLine[]): Promise<Buffer> => {
    if (calls >= maxCalls) throw new Error("TTS call budget spent.")
    const current = model
    calls += 1
    try {
      return await speakChunk(lines, current, fetchImpl)
    } catch (error) {
      if (current !== geminiTtsFallbackModel() && shouldFallback(error) && calls < maxCalls) {
        model = geminiTtsFallbackModel()
        calls += 1
        return await speakChunk(lines, model, fetchImpl)
      }
      throw clarifyGeminiError(error)
    }
  }
  try {
    return await speak(script.lines)
  } catch (error) {
    if (!isLengthError(error) || calls >= maxCalls) throw error instanceof Error ? error : new Error("Gemini speech failed.")
    const chunks = splitEven(script.lines, maxCalls - calls)
    const wavs: Buffer[] = []
    for (const lines of chunks) wavs.push(await speak(lines))
    return wavs.length === 1 ? wavs[0]! : concatWav(wavs)
  }
}

function isLengthError(error: unknown): boolean {
  const message = error instanceof Error ? error.message : ""
  return /too long|payload|token|exceeds|size limit|request too large/i.test(message)
}

function splitEven(lines: ScriptLine[], parts: number): ScriptLine[][] {
  const count = Math.max(1, Math.min(parts, lines.length))
  const size = Math.ceil(lines.length / count)
  const chunks: ScriptLine[][] = []
  for (let index = 0; index < lines.length; index += size) chunks.push(lines.slice(index, index + size))
  return chunks
}

async function speakChunk(lines: ScriptLine[], model: string, fetchImpl: FetchLike): Promise<Buffer> {
  const text = lines.map(dialogueLine).join("")
  const response = await fetchImpl(`${ENDPOINT}/${model}:generateContent`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "x-goog-api-key": process.env.GEMINI_API_KEY ?? "",
    },
    body: JSON.stringify({
      contents: [{ role: "user", parts: [{ text }] }],
      generationConfig: {
        responseModalities: ["AUDIO"],
        speechConfig: {
          multiSpeakerVoiceConfig: {
            speakerVoiceConfigs: [
              {
                speaker: "Host",
                voiceConfig: { prebuiltVoiceConfig: { voiceName: geminiVoiceHost() } },
              },
              {
                speaker: "Skeptic",
                voiceConfig: { prebuiltVoiceConfig: { voiceName: geminiVoiceSkeptic() } },
              },
            ],
          },
        },
      },
    }),
    signal: AbortSignal.timeout(60_000),
  })
  if (!response.ok) {
    const detail = (await response.text()).slice(0, 280)
    throw new Error(`Gemini speech request failed (${response.status}). ${detail}`)
  }
  const payload = (await response.json()) as GeminiAudioResponse
  const parts = payload.candidates?.[0]?.content?.parts ?? []
  const pcmParts: Buffer[] = []
  let sampleRate = 24_000
  for (const part of parts) {
    const inline = part.inlineData ?? part.inline_data
    const record = inline as { mimeType?: string; mime_type?: string; data?: string } | undefined
    if (!record?.data) continue
    const data = record.data
    const mime = record.mimeType ?? record.mime_type ?? ""
    const rate = /rate=(\d+)/i.exec(mime)
    if (rate) sampleRate = Number(rate[1])
    pcmParts.push(Buffer.from(data, "base64"))
  }
  if (!pcmParts.length) throw new Error("Gemini returned no audio.")
  return pcmToWav(Buffer.concat(pcmParts), sampleRate)
}

function shouldFallback(error: unknown): boolean {
  const message = error instanceof Error ? error.message : ""
  return /\(429\)|\(503\)/.test(message) || (/\(404\)|\(400\)/.test(message) && /not found|not supported|unknown model|invalid model/i.test(message))
}

function clarifyGeminiError(error: unknown): Error {
  const message = error instanceof Error ? error.message : "Gemini speech failed."
  if (/\(429\)/.test(message)) {
    return new Error("Gemini rate limit (429). The free tier allows about 10 requests a day. Wait and try again later.")
  }
  return error instanceof Error ? error : new Error(message)
}

interface GeminiAudioResponse {
  candidates?: Array<{
    content?: {
      parts?: Array<{
        inlineData?: { mimeType?: string; data?: string }
        inline_data?: { mime_type?: string; data?: string }
      }>
    }
  }>
}

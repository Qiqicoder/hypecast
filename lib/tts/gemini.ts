import { concatWav, pcmToWav } from "@/lib/audio/wav"
import {
  geminiTtsFallbackModel,
  geminiTtsModel,
  geminiVoiceHost,
  geminiVoiceSkeptic,
  hasGeminiKey,
} from "@/lib/config"
import { podcastFormat } from "@/lib/format"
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

export function speechChars(lines: ScriptLine[]): number {
  return lines.reduce((sum, line) => sum + dialogueLine(line).length, 0)
}

/** Chapter-aligned groups. One multi-speaker call per group, never more than maxCalls. */
export function groupScriptForSpeech(
  lines: ScriptLine[],
  chapters: { lineStart: number }[],
  maxCalls = podcastFormat().tts.dailyMaxCalls,
  maxChars = podcastFormat().tts.maxChunkChars,
): ScriptLine[][] {
  const slices = chapterSlices(lines, chapters)
  const pieces: ScriptLine[][] = []
  for (const slice of slices) {
    if (speechChars(slice) <= maxChars) {
      pieces.push(slice)
      continue
    }
    let current: ScriptLine[] = []
    let size = 0
    for (const line of slice) {
      const piece = dialogueLine(line).length
      if (current.length && size + piece > maxChars) {
        pieces.push(current)
        current = []
        size = 0
      }
      current.push(line)
      size += piece
    }
    if (current.length) pieces.push(current)
  }
  if (!pieces.length) return [lines]
  if (speechChars(lines) <= maxChars) return [lines]
  const groups = pieces.map((piece) => piece.slice())
  const cap = Math.max(1, maxCalls)
  while (groups.length > cap) {
    let best = 0
    let bestSize = Number.POSITIVE_INFINITY
    for (let index = 0; index < groups.length - 1; index += 1) {
      const size = speechChars(groups[index]!) + speechChars(groups[index + 1]!)
      if (size < bestSize) {
        best = index
        bestSize = size
      }
    }
    groups.splice(best, 2, [...groups[best]!, ...groups[best + 1]!])
  }
  return groups
}

function chapterSlices(lines: ScriptLine[], chapters: { lineStart: number }[]): ScriptLine[][] {
  if (!chapters.length) return [lines]
  const starts = [...chapters].sort((a, b) => a.lineStart - b.lineStart)
  const slices: ScriptLine[][] = []
  for (let index = 0; index < starts.length; index += 1) {
    const start = Math.max(0, starts[index]!.lineStart)
    const end = starts[index + 1]?.lineStart ?? lines.length
    const slice = lines.slice(start, end)
    if (slice.length) slices.push(slice)
  }
  return slices.length ? slices : [lines]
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

export interface SpeechBudget {
  maxCalls?: number
  maxAttempts?: number
  fetchImpl?: FetchLike
  sleep?: (ms: number) => Promise<void>
}

/** One multi-speaker call per group. 429/503 retries share one attempt budget. */
export async function synthesizeGeminiGroups(groups: ScriptLine[][], budget: SpeechBudget = {}): Promise<Buffer[]> {
  if (!hasGeminiKey()) throw new Error("GEMINI_API_KEY is not set.")
  const format = podcastFormat()
  const maxCalls = budget.maxCalls ?? format.tts.dailyMaxCalls
  const maxAttempts = budget.maxAttempts ?? format.tts.maxAttempts
  const fetchImpl = budget.fetchImpl ?? fetch
  const sleep = budget.sleep ?? ((ms: number) => new Promise((resolve) => setTimeout(resolve, ms)))
  let attempts = 0
  let model = geminiTtsModel()
  let delayIndex = 0
  const speak = async (lines: ScriptLine[]): Promise<Buffer> => {
    while (true) {
      if (attempts >= maxAttempts) throw new Error("TTS attempt budget spent.")
      attempts += 1
      try {
        return await speakChunk(lines, model, fetchImpl)
      } catch (error) {
        if (isLengthError(error)) throw error
        const canRetry = shouldFallback(error) && attempts < maxAttempts
        if (canRetry && delayIndex < format.tts.retryDelaysMs.length) {
          await sleep(format.tts.retryDelaysMs[delayIndex] ?? 0)
          delayIndex += 1
          if (delayIndex >= format.tts.retryDelaysMs.length && model !== geminiTtsFallbackModel()) {
            model = geminiTtsFallbackModel()
          }
          continue
        }
        if (canRetry && model !== geminiTtsFallbackModel()) {
          model = geminiTtsFallbackModel()
          continue
        }
        throw clarifyGeminiError(error)
      }
    }
  }
  const buffers: Buffer[] = []
  for (const lines of groups.slice(0, maxCalls)) {
    if (!lines.length) continue
    buffers.push(await speak(lines))
  }
  if (!buffers.length) throw new Error("Gemini returned no audio.")
  return buffers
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
      if (isLengthError(error)) throw error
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

export interface ParallelSpeechResult {
  audio: Buffer
  /** One WAV per chunk, in script order, with the line range each covers. */
  chunks: Array<{ audio: Buffer; lineStart: number; lineEnd: number }>
  calls: number
}

/**
 * Split a script into up to `maxChunks` chunks at chapter boundaries (falling back to line
 * boundaries), balancing spoken characters, and synthesize the chunks in parallel with bounded
 * concurrency. Chunks are concatenated in order. Used for personal takes and mixes so a 4–6 min
 * episode is voiced in about the time of one chunk (latency budget).
 */
export async function synthesizeGeminiParallel(
  script: Script,
  chapters: { lineStart: number }[],
  options: { maxChunks?: number; concurrency?: number; fetchImpl?: FetchLike } = {},
): Promise<ParallelSpeechResult> {
  if (!hasGeminiKey() && !options.fetchImpl) throw new Error("GEMINI_API_KEY is not set.")
  const fetchImpl = options.fetchImpl ?? fetch
  const maxChunks = Math.max(1, options.maxChunks ?? 4)
  const concurrency = Math.max(1, options.concurrency ?? 4)
  const lines = script.lines
  const groups = balancedChunks(lines, chapters, maxChunks)
  let calls = 0
  const results: Buffer[] = new Array(groups.length)
  let next = 0
  const worker = async () => {
    for (;;) {
      const index = next
      next += 1
      if (index >= groups.length) return
      let model = geminiTtsModel()
      for (let attempt = 0; attempt < 2; attempt += 1) {
        calls += 1
        try {
          results[index] = await speakChunk(groups[index]!.lines, model, fetchImpl)
          break
        } catch (error) {
          if (attempt === 1) throw clarifyGeminiError(error)
          if (shouldFallback(error) && model !== geminiTtsFallbackModel()) model = geminiTtsFallbackModel()
          else if (!/\(429\)|\(503\)|\(500\)/.test(error instanceof Error ? error.message : "")) throw clarifyGeminiError(error)
        }
      }
    }
  }
  await Promise.all(Array.from({ length: Math.min(concurrency, groups.length) }, () => worker()))
  const chunks = groups.map((group, index) => ({ audio: results[index]!, lineStart: group.lineStart, lineEnd: group.lineEnd }))
  const audio = chunks.length === 1 ? chunks[0]!.audio : concatWav(chunks.map((chunk) => chunk.audio))
  return { audio, chunks, calls }
}

function balancedChunks(
  lines: ScriptLine[],
  chapters: { lineStart: number }[],
  maxChunks: number,
): Array<{ lines: ScriptLine[]; lineStart: number; lineEnd: number }> {
  const total = speechChars(lines)
  const count = Math.max(1, Math.min(maxChunks, lines.length))
  if (count === 1) return [{ lines, lineStart: 0, lineEnd: lines.length }]
  const chapterStarts = new Set(chapters.map((c) => c.lineStart).filter((i) => i > 0 && i < lines.length))
  const cuts: number[] = []
  for (let k = 1; k < count; k += 1) {
    const target = (total * k) / count
    let acc = 0
    let best = -1
    let bestDist = Number.POSITIVE_INFINITY
    for (let i = 1; i < lines.length; i += 1) {
      acc += dialogueLine(lines[i - 1]!).length
      if (cuts.length && i <= cuts[cuts.length - 1]!) continue
      // Prefer chapter boundaries; allow line boundaries within 20% of the target.
      const dist = Math.abs(acc - target) * (chapterStarts.has(i) ? 0.4 : 1)
      if (dist < bestDist) {
        bestDist = dist
        best = i
      }
    }
    if (best > 0 && (!cuts.length || best > cuts[cuts.length - 1]!)) cuts.push(best)
  }
  const bounds = [0, ...cuts, lines.length]
  const out: Array<{ lines: ScriptLine[]; lineStart: number; lineEnd: number }> = []
  for (let i = 0; i < bounds.length - 1; i += 1) {
    const from = bounds[i]!
    const to = bounds[i + 1]!
    if (to > from) out.push({ lines: lines.slice(from, to), lineStart: from, lineEnd: to })
  }
  return out
}

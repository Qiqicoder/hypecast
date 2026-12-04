/**
 * Line alignment for one clean speech chunk (no music): where does each script line start?
 *
 * 1. One audio-model call returns approximate starts (gemini-3-flash-preview measured within
 *    ~1.5 s on ~100 s chunks, Dec 4).
 * 2. Each estimate is snapped to the detected pause just before the line (±1.5 s), which brings
 *    most lines to within ~0.3 s of a Whisper reference.
 * 3. Without the model (no key, timeout, bad JSON), a dynamic program places line boundaries on
 *    pauses by character share.
 * Offsets are seconds from the chunk start; the mixer adds the chunk's absolute position (intro
 * music, stings and gaps included).
 */
import { canonicalWav, wavDurationSeconds } from "@/lib/audio/wav"
import { findPauses, lineBoundariesFromPauses, snapStartsToPauses } from "@/lib/audio/timeline"
import { encodeWavToCbrMp3 } from "@/lib/audio/concat"

const ENDPOINT = "https://generativelanguage.googleapis.com/v1beta/models"

export function alignModel(): string {
  return process.env.ALIGN_MODEL?.trim() || "gemini-3-flash-preview"
}

export async function alignChunkLines(
  wav: Buffer,
  lineTexts: string[],
  options: { fetchImpl?: typeof fetch; timeoutMs?: number; useModel?: boolean } = {},
): Promise<{ offsets: number[]; method: "model+pauses" | "pauses" | "single" }> {
  const clean = canonicalWav(wav)
  const duration = wavDurationSeconds(clean)
  if (lineTexts.length <= 1) return { offsets: [0], method: "single" }
  const pauses = findPauses(clean, { minPauseMs: 120 })
  const chars = lineTexts.map((t) => Math.max(1, t.length))
  const useModel = options.useModel ?? Boolean(process.env.GEMINI_API_KEY?.trim())
  if (useModel) {
    try {
      const approx = await modelStarts(clean, lineTexts, duration, options)
      if (approx) {
        const snapped = snapStartsToPauses(approx, pauses, { firstStart: 0, windowS: 1.5, lineChars: chars })
        return { offsets: snapped.map((t) => Math.min(Math.max(0, t), duration)), method: "model+pauses" }
      }
    } catch (error) {
      console.error("[align] model alignment failed", error instanceof Error ? error.message : error)
    }
  }
  const cuts = lineBoundariesFromPauses(pauses, chars, duration)
  if (cuts) return { offsets: [0, ...cuts], method: "pauses" }
  // Last resort: character share.
  const total = chars.reduce((a, b) => a + b, 0)
  let acc = 0
  return {
    offsets: chars.map((c) => {
      const t = (acc / total) * duration
      acc += c
      return t
    }),
    method: "pauses",
  }
}

async function modelStarts(
  wav: Buffer,
  lineTexts: string[],
  duration: number,
  options: { fetchImpl?: typeof fetch; timeoutMs?: number },
): Promise<number[] | null> {
  const fetchImpl = options.fetchImpl ?? fetch
  const mp3 = (await encodeWavToCbrMp3(wav).catch(() => null)) ?? null
  const audio = mp3 ?? wav
  const listing = lineTexts.map((t, i) => `${i}: ${t}`).join("\n")
  const response = await fetchImpl(`${ENDPOINT}/${alignModel()}:generateContent`, {
    method: "POST",
    headers: { "Content-Type": "application/json", "x-goog-api-key": process.env.GEMINI_API_KEY ?? "" },
    body: JSON.stringify({
      contents: [
        {
          parts: [
            {
              text: `This audio clip (${duration.toFixed(1)} s) speaks these script lines in order, starting with line 0. For every line, give the time in seconds from the start of the clip when its first word begins, precise to 0.1 s. JSON {"starts": [...]}.\n${listing}`,
            },
            { inline_data: { mime_type: mp3 ? "audio/mp3" : "audio/wav", data: audio.toString("base64") } },
          ],
        },
      ],
      generationConfig: { responseMimeType: "application/json", temperature: 0 },
    }),
    signal: AbortSignal.timeout(options.timeoutMs ?? 40_000),
  })
  if (!response.ok) throw new Error(`align request failed (${response.status})`)
  const payload = (await response.json()) as { candidates?: Array<{ content?: { parts?: Array<{ text?: string }> } }> }
  const raw = payload.candidates?.[0]?.content?.parts?.map((p) => p.text ?? "").join("") ?? ""
  const data = JSON.parse(raw.replace(/^```(?:json)?\s*/i, "").replace(/\s*```$/i, "")) as { starts?: unknown }
  const starts = Array.isArray(data.starts) ? data.starts.map(Number) : []
  if (starts.length !== lineTexts.length || starts.some((t) => !Number.isFinite(t))) return null
  return starts
}

/**
 * Split one continuous speech buffer (e.g. a Gemini whole-episode WAV) into groups at line
 * boundaries. Each cut is estimated from the cumulative spoken word share, then snapped to the
 * quietest 20 ms window within ±1.5 s, so a sting lands in a pause between lines rather than
 * mid-word. MP3 input is decoded to WAV first (ffmpeg); returns null when it cannot be decoded.
 */
import { decodeAudioToWav } from "@/lib/audio/concat"
import { canonicalWav, pcmToWav, wavInfo } from "@/lib/audio/wav"

const WINDOW_S = 0.02
const SEARCH_S = 1.5

export interface SpeechSlice {
  audio: Buffer
  lineStart: number
  lineEnd: number
}

function words(text: string): number {
  return Math.max(1, text.split(/\s+/).filter(Boolean).length)
}

export async function splitSpeechAtLines(audio: Buffer, lineTexts: string[], boundaries: number[]): Promise<SpeechSlice[] | null> {
  const decoded = await decodeAudioToWav(audio)
  if (!decoded) return null
  let wav: Buffer
  try {
    wav = canonicalWav(decoded)
  } catch {
    return null
  }
  const info = wavInfo(wav)
  const bytesPerSample = (info.bitsPerSample / 8) * info.channels
  const totalSamples = Math.floor(info.pcm.length / bytesPerSample)
  const cuts = [...new Set(boundaries)].filter((b) => b > 0 && b < lineTexts.length).sort((a, b) => a - b)
  const lineWords = lineTexts.map(words)
  const totalWords = lineWords.reduce((a, b) => a + b, 0)
  const samples: number[] = [0]
  for (const cut of cuts) {
    const share = lineWords.slice(0, cut).reduce((a, b) => a + b, 0) / totalWords
    const estimate = Math.round(share * totalSamples)
    samples.push(quietestCut(info.pcm, bytesPerSample, info.sampleRate, estimate, samples[samples.length - 1]! + 1, totalSamples - 1))
  }
  samples.push(totalSamples)
  const starts = [0, ...cuts]
  const ends = [...cuts, lineTexts.length]
  const slices: SpeechSlice[] = []
  for (let i = 0; i < starts.length; i += 1) {
    const from = samples[i]!
    const to = samples[i + 1]!
    if (to <= from) continue
    slices.push({
      audio: pcmToWav(info.pcm.subarray(from * bytesPerSample, to * bytesPerSample), info.sampleRate),
      lineStart: starts[i]!,
      lineEnd: ends[i]!,
    })
  }
  return slices
}

function quietestCut(pcm: Buffer, bytesPerSample: number, sampleRate: number, estimate: number, min: number, max: number): number {
  const window = Math.max(1, Math.round(WINDOW_S * sampleRate))
  const search = Math.round(SEARCH_S * sampleRate)
  const lo = Math.max(min, estimate - search)
  const hi = Math.min(max, estimate + search)
  if (hi <= lo) return Math.max(min, Math.min(max, estimate))
  let best = estimate
  let bestEnergy = Number.POSITIVE_INFINITY
  for (let at = lo; at <= hi; at += Math.max(1, Math.floor(window / 2))) {
    let energy = 0
    let count = 0
    for (let s = at; s < Math.min(at + window, hi + window); s += 1) {
      const offset = s * bytesPerSample
      if (offset + 1 >= pcm.length) break
      const v = pcm.readInt16LE(offset)
      energy += v * v
      count += 1
    }
    const rms = count ? energy / count : Number.POSITIVE_INFINITY
    if (rms < bestEnergy) {
      bestEnergy = rms
      best = at + Math.floor(window / 2)
    }
  }
  return Math.max(min, Math.min(max, best))
}

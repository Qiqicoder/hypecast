import { readFile } from "node:fs/promises"
import path from "node:path"
import { decodeAudioToWav, encodeWavToCbrMp3 } from "@/lib/audio/concat"
import { canonicalWav, concatWav, pcmToWav, wavDurationSeconds, wavInfo } from "@/lib/audio/wav"
import { podcastFormat } from "@/lib/format"
import { downloadStorageObject } from "@/lib/supabase"
import { buildMixedWav, type TimelinePart } from "@/lib/audio/timeline"

function shapeBed(wav: Buffer, gain: number, fadeMs: number): Buffer {
  const info = wavInfo(canonicalWav(wav))
  const pcm = Buffer.from(info.pcm)
  const samples = Math.floor(pcm.length / 2)
  const fade = Math.min(Math.floor(samples / 2), Math.round((info.sampleRate * fadeMs) / 1000))
  for (let index = 0; index < samples; index += 1) {
    let envelope = 1
    if (fade > 0 && index < fade) envelope = index / fade
    else if (fade > 0 && index > samples - fade) envelope = Math.max(0, (samples - index) / fade)
    const next = Math.max(-32767, Math.min(32767, Math.round(pcm.readInt16LE(index * 2) * gain * envelope)))
    pcm.writeInt16LE(next, index * 2)
  }
  return pcmToWav(pcm, info.sampleRate)
}

async function bed(name: "intro" | "sting" | "outro"): Promise<Buffer | null> {
  const stored = await downloadStorageObject(`music/${name}.mp3`).catch(() => null)
  const bytes = stored ?? (await readFile(path.join(process.cwd(), "public", "audio", `${name}.mp3`)).catch(() => null))
  if (!bytes) return null
  const wav = await decodeAudioToWav(bytes)
  return wav ? canonicalWav(wav) : null
}

export interface SpeechGroup {
  audio: Buffer
  lineStart: number
  lineEnd: number
}

/**
 * Ordered parts of the delivered episode: intro bed, speech groups with a sting between
 * them, outro bed. Returns null when the speech is not WAV (no beds are mixed then).
 */
export async function planMixParts(groups: SpeechGroup[]): Promise<TimelinePart[] | null> {
  if (!groups.length || !groups.every((group) => group.audio.subarray(0, 4).toString("ascii") === "RIFF")) return null
  const mix = podcastFormat().mix
  const level = (gain: number) => gain * mix.duck
  const intro = await bed("intro")
  const sting = await bed("sting")
  const outro = await bed("outro")
  const parts: TimelinePart[] = []
  if (intro) parts.push({ kind: "intro", wav: shapeBed(intro, level(mix.introGain), mix.fadeMs) })
  groups.forEach((group, index) => {
    if (index > 0 && sting) parts.push({ kind: "sting", wav: shapeBed(sting, level(mix.stingGain), mix.fadeMs) })
    parts.push({ kind: "speech", wav: canonicalWav(group.audio), lineStart: group.lineStart, lineEnd: group.lineEnd })
  })
  if (outro) parts.push({ kind: "outro", wav: shapeBed(outro, level(mix.outroGain), mix.fadeMs) })
  return parts
}

/** Speech segments with a ducked intro bed, a sting between groups, and an outro bed. */
export async function mixSpeechSegments(segments: Buffer[]): Promise<Buffer> {
  const parts = await planMixParts(segments.map((audio) => ({ audio, lineStart: 0, lineEnd: 0 })))
  if (!parts) return segments[0]!
  return buildMixedWav(parts)
}

export async function deliverAudio(audio: Buffer): Promise<{ audio: Buffer; durationSeconds: number }> {
  if (audio.subarray(0, 4).toString("ascii") === "RIFF") {
    const wav = canonicalWav(audio)
    const durationSeconds = wavDurationSeconds(wav)
    const mp3 = await encodeWavToCbrMp3(wav)
    return { audio: mp3 ?? wav, durationSeconds }
  }
  return { audio, durationSeconds: mp3DurationSeconds(audio) ?? 0 }
}

export function mp3DurationSeconds(buf: Buffer): number | null {
  let offset = 0
  if (buf.subarray(0, 3).toString("ascii") === "ID3" && buf.length >= 10) {
    const size = ((buf[6]! & 0x7f) << 21) | ((buf[7]! & 0x7f) << 14) | ((buf[8]! & 0x7f) << 7) | (buf[9]! & 0x7f)
    offset = 10 + size
  }
  const rates = [44100, 48000, 32000]
  const bitrates = [0, 32, 40, 48, 56, 64, 80, 96, 112, 128, 160, 192, 224, 256, 320, 0]
  let samples = 0
  let rate = 0
  while (offset + 4 < buf.length) {
    if (buf[offset] !== 0xff || (buf[offset + 1]! & 0xe0) !== 0xe0) {
      offset += 1
      continue
    }
    const version = (buf[offset + 1]! >> 3) & 0x3
    const layer = (buf[offset + 1]! >> 1) & 0x3
    const bitrateIndex = (buf[offset + 2]! >> 4) & 0xf
    const sampleIndex = (buf[offset + 2]! >> 2) & 0x3
    const padding = (buf[offset + 2]! >> 1) & 0x1
    if (version !== 3 || layer !== 1 || !bitrates[bitrateIndex] || sampleIndex === 3) {
      offset += 1
      continue
    }
    const bitrate = bitrates[bitrateIndex]! * 1000
    const sampleRate = rates[sampleIndex]!
    const frameLength = Math.floor((144 * bitrate) / sampleRate) + padding
    if (frameLength < 24) {
      offset += 1
      continue
    }
    samples += 1152
    rate = sampleRate
    offset += frameLength
  }
  if (!rate) return null
  return Math.round((samples / rate) * 1000) / 1000
}

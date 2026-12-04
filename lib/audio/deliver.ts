import { decodeAudioToWav, encodeWavToCbrMp3 } from "@/lib/audio/concat"
import { canonicalWav, pcmToWav, wavDurationSeconds, wavInfo } from "@/lib/audio/wav"
import { podcastFormat } from "@/lib/format"
import { loadMusicPack, PACK_MIX } from "@/lib/audio/music-pack"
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

export interface SpeechGroup {
  audio: Buffer
  lineStart: number
  lineEnd: number
  /** Place a sting before this group. Default: before every group after the first. */
  stingBefore?: boolean
  /** Measured line starts (seconds from the group start), carried onto the speech part. */
  lineOffsets?: number[]
}


/**
 * Apply a gain envelope to a 16-bit mono WAV. `points` are [seconds, gain] breakpoints,
 * linearly interpolated; outside the range the nearest breakpoint's gain is held.
 */
export function applyEnvelope(wav: Buffer, baseGain: number, points: [number, number][] = []): Buffer {
  const info = wavInfo(canonicalWav(wav))
  const pcm = Buffer.from(info.pcm)
  const samples = Math.floor(pcm.length / 2)
  const sorted = [...points].sort((a, b) => a[0] - b[0])
  const gainAt = (t: number) => {
    if (!sorted.length) return 1
    if (t <= sorted[0]![0]) return sorted[0]![1]
    for (let i = 1; i < sorted.length; i += 1) {
      const [t1, g1] = sorted[i]!
      const [t0, g0] = sorted[i - 1]!
      if (t <= t1) return t1 === t0 ? g1 : g0 + ((g1 - g0) * (t - t0)) / (t1 - t0)
    }
    return sorted[sorted.length - 1]![1]
  }
  for (let i = 0; i < samples; i += 1) {
    const g = baseGain * gainAt(i / info.sampleRate)
    pcm.writeInt16LE(Math.max(-32768, Math.min(32767, Math.round(pcm.readInt16LE(i * 2) * g))), i * 2)
  }
  return pcmToWav(pcm, info.sampleRate)
}

async function decodeBed(bytes: Buffer | null): Promise<Buffer | null> {
  if (!bytes) return null
  const wav = await decodeAudioToWav(bytes)
  return wav ? canonicalWav(wav) : null
}

/**
 * Ordered parts of the delivered episode, placed on an absolute timeline:
 * - intro from 0; the first speech starts at the intro's voice_in_at_s (voice over the intro tail)
 * - sting between speech groups, with 0.25 s of space on each side
 * - outro starts 3 s before the end of the last speech, ducked -10 dB until the voice ends
 * Returns null when the speech is not WAV (no beds are mixed then).
 */
export async function planMixParts(groups: SpeechGroup[]): Promise<TimelinePart[] | null> {
  if (!groups.length || !groups.every((group) => group.audio.subarray(0, 4).toString("ascii") === "RIFF")) return null
  const pack = await loadMusicPack()
  const intro = await decodeBed(pack.bytes.intro)
  const sting = await decodeBed(pack.bytes.sting)
  const outro = await decodeBed(pack.bytes.outro)
  const fromPack = pack.selection.source !== "placeholder"
  const parts: TimelinePart[] = []

  let voiceStart = 0
  if (intro) {
    const introDur = wavDurationSeconds(intro)
    const voiceIn = fromPack ? pack.selection.intro.voiceInAtS : null
    if (voiceIn != null && voiceIn > 0 && voiceIn < introDur) {
      const shaped = applyEnvelope(intro, 1, [
        [Math.max(0, voiceIn - PACK_MIX.introUnderVoiceRampS), 1],
        [voiceIn, PACK_MIX.introUnderVoiceGain],
      ])
      parts.push({ kind: "intro", wav: shaped, startSeconds: 0 })
      voiceStart = voiceIn
    } else {
      // Placeholder bed: sequential, quiet, as before.
      const mix = podcastFormat().mix
      parts.push({ kind: "intro", wav: shapeBed(intro, mix.introGain * mix.duck, mix.fadeMs), startSeconds: 0 })
      voiceStart = introDur
    }
  }

  let cursor = voiceStart
  groups.forEach((group, index) => {
    if (index > 0 && (group.stingBefore ?? true)) {
      if (sting) {
        const gap = fromPack ? PACK_MIX.stingGapS : 0
        cursor += gap
        const level = fromPack ? PACK_MIX.stingGain : podcastFormat().mix.stingGain
        parts.push({ kind: "sting", wav: applyEnvelope(sting, level), startSeconds: cursor })
        cursor += wavDurationSeconds(sting) + gap
      }
    }
    const wav = canonicalWav(group.audio)
    parts.push({ kind: "speech", wav, lineStart: group.lineStart, lineEnd: group.lineEnd, startSeconds: cursor, ...(group.lineOffsets ? { lineOffsets: group.lineOffsets } : {}) })
    cursor += wavDurationSeconds(wav)
  })
  const speechEnd = cursor

  if (outro) {
    if (fromPack) {
      const outroStart = Math.max(voiceStart, speechEnd - PACK_MIX.outroLeadS)
      const under = Math.max(0, speechEnd - outroStart)
      const shaped = applyEnvelope(outro, 1, [
        [0, PACK_MIX.outroUnderVoiceGain],
        [under, PACK_MIX.outroUnderVoiceGain],
        [under + PACK_MIX.outroRecoverS, 1],
      ])
      parts.push({ kind: "outro", wav: shaped, startSeconds: outroStart })
    } else {
      const mix = podcastFormat().mix
      parts.push({ kind: "outro", wav: shapeBed(outro, mix.outroGain * mix.duck, mix.fadeMs), startSeconds: speechEnd })
    }
  }
  return parts.sort((a, b) => (a.startSeconds ?? 0) - (b.startSeconds ?? 0))
}

/** Speech segments with intro, stings, and outro placed as planMixParts describes. */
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

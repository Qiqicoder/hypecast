const SAMPLE_RATE = 24_000
const CHANNELS = 1
const BITS_PER_SAMPLE = 16

export function pcmToWav(pcm: Buffer, sampleRate = SAMPLE_RATE): Buffer {
  const blockAlign = CHANNELS * (BITS_PER_SAMPLE / 8)
  const header = Buffer.alloc(44)
  header.write("RIFF", 0)
  header.writeUInt32LE(36 + pcm.length, 4)
  header.write("WAVE", 8)
  header.write("fmt ", 12)
  header.writeUInt32LE(16, 16)
  header.writeUInt16LE(1, 20)
  header.writeUInt16LE(CHANNELS, 22)
  header.writeUInt32LE(sampleRate, 24)
  header.writeUInt32LE(sampleRate * blockAlign, 28)
  header.writeUInt16LE(blockAlign, 32)
  header.writeUInt16LE(BITS_PER_SAMPLE, 34)
  header.write("data", 36)
  header.writeUInt32LE(pcm.length, 40)
  return Buffer.concat([header, pcm])
}

export function wavInfo(wav: Buffer): { pcm: Buffer; sampleRate: number; channels: number; bitsPerSample: number } {
  if (wav.subarray(0, 4).toString() !== "RIFF" || wav.subarray(8, 12).toString() !== "WAVE") {
    throw new Error("Not a WAV file.")
  }
  let offset = 12
  let sampleRate = SAMPLE_RATE
  let channels = CHANNELS
  let bitsPerSample = BITS_PER_SAMPLE
  let pcm: Buffer | null = null
  const riffBytes = wav.readUInt32LE(4)
  const headerShort = riffBytes + 8 < wav.length
  while (offset + 8 <= wav.length) {
    const id = wav.subarray(offset, offset + 4).toString()
    const size = wav.readUInt32LE(offset + 4)
    const start = offset + 8
    if (id === "fmt " && size >= 16) {
      channels = wav.readUInt16LE(start + 2)
      sampleRate = wav.readUInt32LE(start + 4)
      bitsPerSample = wav.readUInt16LE(start + 14)
    } else if (id === "data") {
      const declared = Math.min(size, wav.length - start)
      const length = headerShort ? wav.length - start : declared
      pcm = wav.subarray(start, start + length)
      break
    }
    offset = start + size + (size % 2)
  }
  if (!pcm) throw new Error("WAV data chunk is missing.")
  return { pcm, sampleRate, channels, bitsPerSample }
}

/** Rebuild a 44-byte PCM header so the declared sizes match the samples. */
export function canonicalWav(wav: Buffer): Buffer {
  const info = wavInfo(wav)
  const blockAlign = info.channels * (info.bitsPerSample / 8)
  const header = Buffer.alloc(44)
  header.write("RIFF", 0)
  header.writeUInt32LE(36 + info.pcm.length, 4)
  header.write("WAVE", 8)
  header.write("fmt ", 12)
  header.writeUInt32LE(16, 16)
  header.writeUInt16LE(1, 20)
  header.writeUInt16LE(info.channels, 22)
  header.writeUInt32LE(info.sampleRate, 24)
  header.writeUInt32LE(info.sampleRate * blockAlign, 28)
  header.writeUInt16LE(blockAlign, 32)
  header.writeUInt16LE(info.bitsPerSample, 34)
  header.write("data", 36)
  header.writeUInt32LE(info.pcm.length, 40)
  return Buffer.concat([header, info.pcm])
}

export function wavDurationSeconds(wav: Buffer): number {
  const info = wavInfo(canonicalWav(wav))
  const bytesPerSecond = info.sampleRate * info.channels * (info.bitsPerSample / 8)
  if (!bytesPerSecond) return 0
  return Math.round((info.pcm.length / bytesPerSecond) * 1000) / 1000
}

export function wavPcm(wav: Buffer): Buffer {
  if (wav.subarray(0, 4).toString() !== "RIFF") return wav
  try {
    return wavInfo(wav).pcm
  } catch {
    return wav.subarray(44)
  }
}

export function concatWav(wavs: Buffer[], sampleRate = SAMPLE_RATE): Buffer {
  return pcmToWav(Buffer.concat(wavs.map(wavPcm)), sampleRate)
}

export function audioMeta(audio: Buffer): { contentType: string; extension: string } {
  if (audio.subarray(0, 4).toString() === "RIFF") return { contentType: "audio/wav", extension: "wav" }
  return { contentType: "audio/mpeg", extension: "mp3" }
}

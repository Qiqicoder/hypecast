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

export function wavPcm(wav: Buffer): Buffer {
  if (wav.subarray(0, 4).toString() !== "RIFF") return wav
  const data = wav.indexOf("data")
  if (data < 0) return wav.subarray(44)
  const size = wav.readUInt32LE(data + 4)
  return wav.subarray(data + 8, data + 8 + size)
}

export function concatWav(wavs: Buffer[], sampleRate = SAMPLE_RATE): Buffer {
  return pcmToWav(Buffer.concat(wavs.map(wavPcm)), sampleRate)
}

export function audioMeta(audio: Buffer): { contentType: string; extension: string } {
  if (audio.subarray(0, 4).toString() === "RIFF") return { contentType: "audio/wav", extension: "wav" }
  return { contentType: "audio/mpeg", extension: "mp3" }
}

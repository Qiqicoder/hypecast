import assert from "node:assert/strict"
import test from "node:test"
import { rangedAudioResponse } from "../lib/audio/range"
import { canonicalWav, pcmToWav, wavDurationSeconds } from "../lib/audio/wav"

test("a short RIFF data size does not shrink the duration", () => {
  const pcm = Buffer.alloc(24_000 * 2, 1)
  const wav = pcmToWav(pcm)
  wav.writeUInt32LE(36 + 100, 4)
  wav.writeUInt32LE(100, 40)
  const fixed = canonicalWav(wav)
  assert.equal(fixed.readUInt32LE(4), 36 + pcm.length)
  assert.equal(fixed.readUInt32LE(40), pcm.length)
  assert.equal(wavDurationSeconds(fixed), 1)
})

test("episode audio answers Range with 206 and Content-Length", () => {
  const audio = Buffer.from("0123456789")
  const full = rangedAudioResponse(audio, new Request("http://localhost/audio"), { "Accept-Ranges": "bytes" })
  assert.equal(full.status, 200)
  assert.equal(full.headers["Content-Length"], "10")
  assert.equal(full.headers["Accept-Ranges"], "bytes")
  const part = rangedAudioResponse(audio, new Request("http://localhost/audio", { headers: { Range: "bytes=2-5" } }), {
    "Accept-Ranges": "bytes",
  })
  assert.equal(part.status, 206)
  assert.equal(part.headers["Content-Range"], "bytes 2-5/10")
  assert.equal(part.headers["Content-Length"], "4")
  assert.equal(Buffer.from(part.body!).toString(), "2345")
  const bad = rangedAudioResponse(audio, new Request("http://localhost/audio", { headers: { Range: "bytes=20-30" } }), {})
  assert.equal(bad.status, 416)
})

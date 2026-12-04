import assert from "node:assert/strict"
import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises"
import os from "node:os"
import path from "node:path"
import test from "node:test"
import { resolveFfmpeg } from "../lib/audio/concat"
import { pcmToWav, wavDurationSeconds } from "../lib/audio/wav"
import { applyTtsSpeed, DEFAULT_TTS_SPEED, ttsSpeed } from "../lib/tts/speed"

function withEnv(value: string | undefined, fn: () => void) {
  const previous = process.env.TTS_SPEED
  if (value === undefined) delete process.env.TTS_SPEED
  else process.env.TTS_SPEED = value
  try {
    fn()
  } finally {
    if (previous === undefined) delete process.env.TTS_SPEED
    else process.env.TTS_SPEED = previous
  }
}

test("TTS_SPEED defaults to 1 (normal speed) and reads a valid override", () => {
  withEnv(undefined, () => assert.equal(ttsSpeed(), 1))
  assert.equal(DEFAULT_TTS_SPEED, 1)
  withEnv("1", () => assert.equal(ttsSpeed(), 1))
  withEnv("0.85", () => assert.equal(ttsSpeed(), 0.85))
})

test("TTS_SPEED ignores invalid or out-of-range values", () => {
  for (const bad of ["fast", "0", "-1", "0.3", "3"]) {
    withEnv(bad, () => assert.equal(ttsSpeed(), 1, bad))
  }
})

/** 3 s of 220 Hz tone at 24 kHz mono. */
function toneWav(seconds: number): Buffer {
  const rate = 24_000
  const pcm = Buffer.alloc(Math.round(seconds * rate) * 2)
  for (let i = 0; i < pcm.length / 2; i += 1) {
    pcm.writeInt16LE(Math.round(Math.sin((2 * Math.PI * 220 * i) / rate) * 8000), i * 2)
  }
  return pcmToWav(pcm, rate)
}

test("speed 1 returns the audio untouched", async () => {
  const wav = toneWav(1)
  assert.equal(await applyTtsSpeed(wav, 1), wav)
})

test("missing ffmpeg keeps the original audio", async () => {
  const wav = toneWav(1)
  assert.equal(await applyTtsSpeed(wav, 0.92, { ffmpeg: null }), wav)
})

test("a failing ffmpeg run keeps the original audio", async () => {
  const wav = toneWav(1)
  const result = await applyTtsSpeed(wav, 0.92, {
    ffmpeg: "/usr/bin/false",
    run: async () => {
      throw new Error("boom")
    },
  })
  assert.equal(result, wav)
})

test("atempo 0.92 makes Gemini speech about 8.7% longer", async () => {
  const ffmpeg = await resolveFfmpeg()
  if (!ffmpeg) return
  const wav = toneWav(3)
  const slowed = await applyTtsSpeed(wav, 0.92, { ffmpeg })
  const ratio = wavDurationSeconds(slowed) / wavDurationSeconds(wav)
  assert.ok(Math.abs(ratio - 1 / 0.92) < 0.01, `ratio ${ratio}`)
})

test("the speed step shells out with an atempo filter", async () => {
  const dir = await mkdtemp(path.join(os.tmpdir(), "tts-speed-test-"))
  try {
    let filter = ""
    const wav = toneWav(0.5)
    await applyTtsSpeed(wav, 0.92, {
      ffmpeg: "ffmpeg",
      run: async (_bin, _input, output, speed) => {
        filter = `atempo=${speed}`
        await writeFile(output, await readFile(_input))
      },
    })
    assert.equal(filter, "atempo=0.92")
  } finally {
    await rm(dir, { recursive: true, force: true })
  }
})

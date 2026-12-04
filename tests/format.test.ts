import assert from "node:assert/strict"
import test from "node:test"
import { mixSpeechSegments } from "../lib/audio/deliver"
import { pcmToWav, wavDurationSeconds } from "../lib/audio/wav"
import { podcastFormat } from "../lib/format"
import { contentLanguage } from "../lib/flash/limits"
import { groupScriptForSpeech } from "../lib/tts/gemini"

test("format defaults are neutral voices and the v2 length bands", () => {
  delete process.env.GEMINI_TTS_VOICE_HOST
  delete process.env.GEMINI_TTS_VOICE_SKEPTIC
  const format = podcastFormat()
  assert.equal(format.hosts.pro.name, "Fern")
  assert.equal(format.hosts.con.name, "Sisyphus")
  assert.equal(format.hosts.pro.voice, "Schedar")
  assert.equal(format.hosts.con.voice, "Sadaltager")
  assert.match(format.hosts.pro.personality, /storyteller/)
  assert.match(format.hosts.con.personality, /calm/)
  assert.equal(format.lengths.flash.minWords, 180)
  assert.equal(format.lengths.daily.minWords, 1100)
  assert.equal(format.tts.flashMaxCalls, 1)
  assert.equal(format.tts.dailyMaxCalls, 4)
})

test("a long daily script stays inside four multi-speaker groups", () => {
  const lines = Array.from({ length: 40 }, (_, index) => ({
    speaker: index % 2 === 0 ? ("mira" as const) : ("ren" as const),
    text: "word ".repeat(80),
  }))
  const chapters = [0, 8, 16, 24, 32].map((lineStart) => ({ lineStart }))
  const groups = groupScriptForSpeech(lines, chapters, 4, 500)
  assert.ok(groups.length >= 2 && groups.length <= 4)
  assert.equal(groups.flat().length, lines.length)
  const short = groupScriptForSpeech(lines.slice(0, 2), [], 4, 8_000)
  assert.equal(short.length, 1)
})

test("English and Chinese threads are accepted and other scripts are not", () => {
  assert.equal(contentLanguage("A public English thread about a failed eval."), "en")
  assert.equal(contentLanguage("这条帖子在讨论模型的失败方式，值得做成一期。"), "zh")
  assert.equal(contentLanguage("これは日本語のスレッドです。"), null)
})

test("placeholder beds mix around speech", async () => {
  const speech = pcmToWav(Buffer.alloc(24_000, 1))
  const mixed = await mixSpeechSegments([speech, speech])
  assert.ok(wavDurationSeconds(mixed) > wavDurationSeconds(speech) * 2)
})

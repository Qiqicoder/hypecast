import assert from "node:assert/strict"
import test from "node:test"
import { mixSpeechSegments } from "../lib/audio/deliver"
import { pcmToWav, wavDurationSeconds } from "../lib/audio/wav"
import { podcastFormat } from "../lib/format"
import { coverFields, normalizeCoverHook, normalizeCoverMotif } from "../lib/cover-art"
import { contentLanguage } from "../lib/flash/limits"
import { groupScriptForSpeech } from "../lib/tts/gemini"

test("format defaults are Aoede/Kore voices and the v2 length bands", () => {
  delete process.env.GEMINI_TTS_VOICE_HOST
  delete process.env.GEMINI_TTS_VOICE_SKEPTIC
  delete process.env.GEMINI_TTS_VOICE_FERN
  delete process.env.GEMINI_TTS_VOICE_SISYPHUS
  const format = podcastFormat()
  assert.equal(format.hosts.fern.name, "Fern")
  assert.equal(format.hosts.fern.id, "mira")
  assert.equal(format.hosts.sisyphus.name, "Sisyphus")
  assert.equal(format.hosts.sisyphus.id, "ren")
  assert.equal(format.hosts.fern.voice, "Aoede")
  assert.equal(format.hosts.sisyphus.voice, "Kore")
  assert.match(format.hosts.fern.personality, /storyteller/)
  assert.match(format.hosts.sisyphus.personality, /calm/)
  assert.equal(format.lengths.flash.minWords, 280)
  assert.equal(format.lengths.flash.targetMin, 310)
  assert.equal(format.lengths.flash.targetMax, 470)
  assert.equal(format.lengths.daily.minWords, 1100)
  assert.equal(format.tts.flashMaxCalls, 4)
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

test("only English threads are accepted", () => {
  assert.equal(contentLanguage("A public English thread about a failed eval."), "en")
  assert.equal(contentLanguage("这条帖子在讨论模型的失败方式，值得做成一期。"), null)
  assert.equal(contentLanguage("これは日本語のスレッドです。"), null)
})

test("placeholder beds mix around speech", async () => {
  const speech = pcmToWav(Buffer.alloc(24_000, 1))
  const mixed = await mixSpeechSegments([speech, speech])
  assert.ok(wavDurationSeconds(mixed) > wavDurationSeconds(speech) * 2)
})

test("cover hook and motif follow the cover-art contract", () => {
  assert.equal(normalizeCoverHook("Orbital compute, and open weights", "ignored"), "Orbital compute and open")
  assert.ok(normalizeCoverHook("TooLongWordWithoutSpacesHere", "Open weights launch").length <= 28)
  assert.equal(normalizeCoverMotif("open_source", ""), "open")
  assert.equal(normalizeCoverMotif("open weights", "a new open-weight model"), "open")
  const cover = coverFields({ title: "A humanoid robot leaves the lab" })
  assert.equal(cover.coverMotif, "agents")
  assert.ok(cover.coverHook.split(" ").length >= 2)
  assert.ok(cover.coverHook.length <= 28)
})

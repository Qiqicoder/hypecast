import assert from "node:assert/strict"
import test from "node:test"
import { pcmToWav } from "../lib/audio/wav"
import { llmProvider, shouldMock, ttsProvider } from "../lib/config"
import { generateGeminiScript } from "../lib/script/gemini"
import { chunkScript, synthesizeGeminiEpisode } from "../lib/tts/gemini"
import type { Script } from "../lib/types"

test("pcm becomes a 24 kHz wav", () => {
  const pcm = Buffer.from([0, 1, 2, 3])
  const wav = pcmToWav(pcm)
  assert.equal(wav.subarray(0, 4).toString(), "RIFF")
  assert.equal(wav.subarray(8, 12).toString(), "WAVE")
  assert.equal(wav.readUInt32LE(24), 24_000)
  assert.equal(wav.readUInt16LE(34), 16)
  assert.equal(wav.readUInt32LE(40), 4)
  assert.equal(wav.length, 48)
})

test("a long script is split into as few chunks as possible", () => {
  const lines = Array.from({ length: 6 }, (_, index) => ({
    speaker: index % 2 === 0 ? ("mira" as const) : ("ren" as const),
    text: "word ".repeat(80),
  }))
  const script: Script = { title: "Long", language: "en", lines }
  const chunks = chunkScript(script, 500)
  assert.ok(chunks.length >= 2)
  assert.equal(chunks.flat().length, lines.length)
  const one = chunkScript({ title: "Short", language: "zh", lines: lines.slice(0, 2) }, 8_000)
  assert.equal(one.length, 1)
})

test("gemini script and speech use one key and one multi-speaker request", async () => {
  process.env.GEMINI_API_KEY = "test-key"
  process.env.GEMINI_TTS_VOICE_HOST = "Kore"
  process.env.GEMINI_TTS_VOICE_SKEPTIC = "Puck"
  const bodies: string[] = []
  const script: Script = {
    title: "Short",
    language: "zh",
    lines: [
      { speaker: "mira", text: "欢迎收听。" },
      { speaker: "ren", text: "证据呢？" },
      { speaker: "mira", text: "下次见。" },
    ],
  }
  const wav = await synthesizeGeminiEpisode(script, async (url, init) => {
    bodies.push(String(init?.body ?? ""))
    assert.match(url, /gemini-3\.1-flash-tts-preview:generateContent/)
    assert.equal((init?.headers as Record<string, string>)["x-goog-api-key"], "test-key")
    return json({
      candidates: [
        {
          content: {
            parts: [{ inlineData: { mimeType: "audio/L16;rate=24000", data: Buffer.from([1, 2, 3, 4]).toString("base64") } }],
          },
        },
      ],
    })
  })
  assert.equal(bodies.length, 1)
  const payload = JSON.parse(bodies[0] ?? "{}")
  const speakers = payload.generationConfig.speechConfig.multiSpeakerVoiceConfig.speakerVoiceConfigs
  assert.equal(speakers[0]?.speaker, "Host")
  assert.equal(speakers[0]?.voiceConfig.prebuiltVoiceConfig.voiceName, "Kore")
  assert.equal(speakers[1]?.speaker, "Skeptic")
  assert.equal(speakers[1]?.voiceConfig.prebuiltVoiceConfig.voiceName, "Puck")
  assert.match(payload.contents[0]?.parts[0]?.text ?? "", /Host: 欢迎收听/)
  assert.match(payload.contents[0]?.parts[0]?.text ?? "", /Skeptic: 证据呢？/)
  assert.equal(wav.subarray(0, 4).toString(), "RIFF")

  await assert.rejects(
    () =>
      generateGeminiScript(
        { title: "Rate", text: "Enough source text to ask for a script about a single news post.", language: "en" },
        async () => new Response("quota", { status: 429 }),
      ),
    /Gemini rate limit \(429\)/,
  )

  const previous = {
    gemini: process.env.GEMINI_API_KEY,
    openai: process.env.OPENAI_API_KEY,
    llm: process.env.LLM_PROVIDER,
    tts: process.env.TTS_PROVIDER,
    mock: process.env.HYPECAST_MOCK,
  }
  delete process.env.LLM_PROVIDER
  delete process.env.TTS_PROVIDER
  delete process.env.OPENAI_API_KEY
  delete process.env.HYPECAST_MOCK
  delete process.env.GEMINI_API_KEY
  assert.equal(llmProvider(), "openai")
  assert.equal(ttsProvider(), "openai")
  assert.equal(shouldMock(), true)
  process.env.GEMINI_API_KEY = "test-key"
  assert.equal(llmProvider(), "gemini")
  assert.equal(ttsProvider(), "gemini")
  assert.equal(shouldMock(), false)
  process.env.LLM_PROVIDER = "openai"
  process.env.TTS_PROVIDER = "openai"
  assert.equal(llmProvider(), "openai")
  assert.equal(ttsProvider(), "openai")
  restore("GEMINI_API_KEY", previous.gemini)
  restore("OPENAI_API_KEY", previous.openai)
  restore("LLM_PROVIDER", previous.llm)
  restore("TTS_PROVIDER", previous.tts)
  restore("HYPECAST_MOCK", previous.mock)
})

function json(body: unknown): Response {
  return new Response(JSON.stringify(body), { status: 200, headers: { "Content-Type": "application/json" } })
}

function restore(name: string, value: string | undefined) {
  if (value === undefined) delete process.env[name]
  else process.env[name] = value
}

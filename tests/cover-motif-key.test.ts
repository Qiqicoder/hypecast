import assert from "node:assert/strict"
import { test } from "node:test"
import sharp from "sharp"
import { buildMotifPrompt, keyOutBackground } from "../lib/cover/motif-image"

test("motif prompt asks for a flat magenta background and no text", () => {
  const p = buildMotifPrompt("research", "#668CF5")
  assert.match(p, /#FF00FF/)
  assert.match(p, /ringed planet/)
  assert.match(p, /cornflower blue/)
  assert.match(p, /No text, no letters/)
})

test("chroma key removes a flat magenta background and keeps the object", async () => {
  const W = 200
  const H = 200
  const raw = Buffer.alloc(W * H * 3)
  for (let y = 0; y < H; y += 1) {
    for (let x = 0; x < W; x += 1) {
      const i = (y * W + x) * 3
      const inObj = x >= 60 && x < 140 && y >= 100 && y < 180
      raw[i] = inObj ? 0x22 : 0xff
      raw[i + 1] = inObj ? 0x22 : 0x00
      raw[i + 2] = inObj ? 0x1f : 0xff
    }
  }
  const input = await sharp(raw, { raw: { width: W, height: H, channels: 3 } }).png().toBuffer()
  const keyed = await keyOutBackground(input)
  assert.ok(keyed)
  const { data, info } = await sharp(keyed!).ensureAlpha().raw().toBuffer({ resolveWithObject: true })
  const alpha = (x: number, y: number) => data[(y * info.width + x) * 4 + 3]!
  assert.equal(alpha(5, 5), 0)
  assert.equal(alpha(100, 140), 255)
})

test("chroma key rejects output without a magenta background", async () => {
  const input = await sharp({ create: { width: 64, height: 64, channels: 3, background: "#E7ED72" } }).png().toBuffer()
  assert.equal(await keyOutBackground(input), null)
})

import { resolveMotifProvider, motifImageModel, XAI_MOTIF_IMAGE_MODEL, GEMINI_MOTIF_IMAGE_MODEL } from "../lib/cover/motif-image"

test("motif provider prefers xAI when its key is present, unless explicitly set", () => {
  const saved = {
    provider: process.env.COVER_MOTIF_PROVIDER,
    image: process.env.COVER_MOTIF_IMAGE,
    xai: process.env.XAI_API_KEY,
    gemini: process.env.GEMINI_API_KEY,
  }
  const restore = () => {
    for (const [k, v] of Object.entries({ COVER_MOTIF_PROVIDER: saved.provider, COVER_MOTIF_IMAGE: saved.image, XAI_API_KEY: saved.xai, GEMINI_API_KEY: saved.gemini })) {
      if (v === undefined) delete process.env[k]
      else process.env[k] = v
    }
  }
  try {
    process.env.COVER_MOTIF_IMAGE = "off"
    assert.equal(resolveMotifProvider(), null)

    delete process.env.COVER_MOTIF_IMAGE
    delete process.env.COVER_MOTIF_PROVIDER
    process.env.XAI_API_KEY = "test-xai"
    process.env.GEMINI_API_KEY = "test-gemini"
    assert.equal(resolveMotifProvider(), "xai")
    assert.equal(motifImageModel("xai"), XAI_MOTIF_IMAGE_MODEL)

    process.env.COVER_MOTIF_PROVIDER = "gemini"
    assert.equal(resolveMotifProvider(), "gemini")
    assert.equal(motifImageModel("gemini"), GEMINI_MOTIF_IMAGE_MODEL)

    process.env.COVER_MOTIF_PROVIDER = "xai"
    delete process.env.XAI_API_KEY
    assert.equal(resolveMotifProvider(), null)
  } finally {
    restore()
  }
})

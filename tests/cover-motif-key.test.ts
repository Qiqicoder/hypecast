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

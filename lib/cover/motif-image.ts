/**
 * Motif illustration from an image model (one call per episode), cached in
 * storage as a transparent PNG. The model paints on a flat chroma-key magenta
 * background, which we remove so the v4 blend background shows through.
 *
 * Providers: xAI (`grok-imagine-image-2.0`) or Gemini (`gemini-3.1-flash-lite-image`).
 * `COVER_MOTIF_PROVIDER=xai|gemini` selects one; if unset, xAI is used when
 * `XAI_API_KEY` is present, otherwise Gemini when `GEMINI_API_KEY` is present.
 *
 * Never throws: any failure (no key, quota, timeout, bad output, failed keying)
 * returns null and the renderer uses the bundled static motif instead.
 */
import sharp from "sharp"
import { downloadCoverMotif, uploadCoverMotif } from "@/lib/supabase"
import type { CoverMotif } from "@/lib/types"

export type MotifImageProvider = "xai" | "gemini"

export const XAI_MOTIF_IMAGE_MODEL = "grok-imagine-image-2.0"
export const GEMINI_MOTIF_IMAGE_MODEL = "gemini-3.1-flash-lite-image"
export const COVER_STYLE_VERSION = "v4"

/** Active provider, or null when image calls are disabled / no key is set. */
export function resolveMotifProvider(): MotifImageProvider | null {
  if (process.env.COVER_MOTIF_IMAGE?.trim().toLowerCase() === "off") return null
  const explicit = process.env.COVER_MOTIF_PROVIDER?.trim().toLowerCase()
  const hasXai = Boolean(process.env.XAI_API_KEY?.trim())
  const hasGemini = Boolean(process.env.GEMINI_API_KEY?.trim())
  if (explicit === "xai") return hasXai ? "xai" : null
  if (explicit === "gemini") return hasGemini ? "gemini" : null
  if (hasXai) return "xai"
  if (hasGemini) return "gemini"
  return null
}

/** Model id for the active provider. `COVER_MOTIF_IMAGE_MODEL` overrides the default. */
export function motifImageModel(provider: MotifImageProvider | null = resolveMotifProvider()): string {
  const override = process.env.COVER_MOTIF_IMAGE_MODEL?.trim()
  if (override) return override
  return provider === "gemini" ? GEMINI_MOTIF_IMAGE_MODEL : XAI_MOTIF_IMAGE_MODEL
}

/** @deprecated Use motifImageModel(). Kept as a default-id alias. */
export const MOTIF_IMAGE_MODEL = motifImageModel(resolveMotifProvider() ?? "xai")

/** Magenta key color requested from the image model. */
const KEY: [number, number, number] = [255, 0, 255]

const MOTIF_OBJECTS: Record<CoverMotif, { main: string; accent: string }> = {
  launch: { main: "a stage spotlight tilted down toward an empty stage platform with a vintage microphone on it", accent: "a small sparkle" },
  debate: { main: "two modernist armchairs facing each other, seen from the side", accent: "a small table lamp on a side table between them" },
  agents: { main: "a hand reaching upward, palm facing the viewer, fingers spread", accent: "a circle behind the hand and a small spark" },
  compute: { main: "three stacked isometric blocks", accent: "a small lightning bolt" },
  open: { main: "a large old-fashioned key lying diagonally", accent: "a small open door" },
  policy: { main: "a low picket fence", accent: "a small traffic cone" },
  research: { main: "a ringed planet with a tilted ring passing behind and in front of it", accent: "a small four-point sparkle" },
  business: { main: "a stack of coins", accent: "a small hot-air balloon" },
}

const COLOR_NAMES: Record<string, string> = {
  "#F58646": "tangerine orange #F58646",
  "#668CF5": "cornflower blue #668CF5",
  "#E7ED72": "acid yellow #E7ED72",
  "#86BCA3": "sage green #86BCA3",
  "#F2B295": "peach #F2B295",
}

export function buildMotifPrompt(motif: CoverMotif, accentHex: string): string {
  const obj = MOTIF_OBJECTS[motif]
  const accent = COLOR_NAMES[accentHex.toUpperCase()] ?? accentHex
  return [
    "Square 1:1 editorial illustration for a podcast cover, paper cut-out collage style.",
    "Background: one perfectly flat, uniform, solid bright magenta #FF00FF filling the whole frame, edge to edge. No gradient, no texture, no vignette, no shadow cast on the background.",
    `Main subject: ${obj.main}, as a near-black charcoal ink silhouette (#22221F) with slightly rough, hand-cut paper edges.`,
    `Accent object: ${obj.accent} in ${accent}. At most one accent object; at most 3 objects in total.`,
    "Composition: the objects sit in the lower 60% and toward the right side; keep the upper-left 40% empty magenta for a large headline added later. Nothing touches the frame edges.",
    "Texture: subtle risograph print grain on the objects only, matte paper.",
    "Mood: bold, witty, magazine / record-sleeve, calm confidence.",
    "No text, no letters, no numbers, no logos, no cats, no animals, no people, no faces, no 3D, no glow, no photorealism.",
  ].join("\n")
}

export interface MotifImageResult {
  /** Transparent PNG of the motif at the model's native resolution. */
  png: Buffer
  source: "cache" | "model"
  model?: string
  prompt?: string
}

interface GeminiPart {
  text?: string
  inlineData?: { mimeType?: string; data?: string }
  inline_data?: { mime_type?: string; data?: string }
}

/** Test hook: counts image-model calls in this process. */
export const motifImageStats = { calls: 0 }

/** After a quota (429) response, skip model calls for this long so publish stays fast. */
const QUOTA_COOLDOWN_MS = 30 * 60_000
let quotaBlockedUntil = 0

export function motifImageEnabled(): boolean {
  return resolveMotifProvider() !== null
}

async function callXaiImage(prompt: string, timeoutMs: number): Promise<Buffer | null> {
  const key = process.env.XAI_API_KEY?.trim()
  if (!key) return null
  motifImageStats.calls += 1
  const model = motifImageModel("xai")
  const res = await fetch("https://api.x.ai/v1/images/generations", {
    method: "POST",
    headers: { "Content-Type": "application/json", Authorization: `Bearer ${key}` },
    body: JSON.stringify({
      model,
      prompt,
      n: 1,
      aspect_ratio: "1:1",
      resolution: "1k",
      quality: "low",
      response_format: "b64_json",
    }),
    signal: AbortSignal.timeout(timeoutMs),
  })
  if (!res.ok) {
    const body = await res.text().catch(() => "")
    throw new Error(`xAI image HTTP ${res.status}: ${body.slice(0, 200)}`)
  }
  const json = (await res.json()) as { data?: Array<{ b64_json?: string; b64Json?: string; url?: string }> }
  const item = json.data?.[0]
  const b64 = item?.b64_json ?? item?.b64Json
  if (b64) return Buffer.from(b64, "base64")
  if (item?.url) {
    const img = await fetch(item.url, { signal: AbortSignal.timeout(timeoutMs) })
    if (!img.ok) throw new Error(`xAI image download HTTP ${img.status}`)
    return Buffer.from(await img.arrayBuffer())
  }
  return null
}

async function callGeminiImage(prompt: string, timeoutMs: number): Promise<Buffer | null> {
  const key = process.env.GEMINI_API_KEY?.trim()
  if (!key) return null
  motifImageStats.calls += 1
  const res = await fetch(
    `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(motifImageModel("gemini"))}:generateContent`,
    {
      method: "POST",
      headers: { "Content-Type": "application/json", "x-goog-api-key": key },
      body: JSON.stringify({
        contents: [{ role: "user", parts: [{ text: prompt }] }],
        generationConfig: {
          responseModalities: ["IMAGE"],
          imageConfig: { aspectRatio: "1:1", imageSize: "1K" },
        },
      }),
      signal: AbortSignal.timeout(timeoutMs),
    },
  )
  if (!res.ok) {
    const body = await res.text().catch(() => "")
    throw new Error(`Gemini image HTTP ${res.status}: ${body.slice(0, 200)}`)
  }
  const json = (await res.json()) as { candidates?: Array<{ content?: { parts?: GeminiPart[] } }> }
  for (const cand of json.candidates ?? []) {
    for (const part of cand.content?.parts ?? []) {
      const data = part.inlineData?.data ?? part.inline_data?.data
      if (data) return Buffer.from(data, "base64")
    }
  }
  return null
}

/**
 * Removes the flat magenta background. Alpha ramps with the distance (in RGB)
 * from the key color estimated at the image border; edge pixels are despilled.
 * Returns null when the result is implausible (background not flat, or almost
 * nothing / almost everything left).
 */
export async function keyOutBackground(input: Buffer): Promise<Buffer | null> {
  const { data, info } = await sharp(input).removeAlpha().raw().toBuffer({ resolveWithObject: true })
  const { width: W, height: H, channels: C } = info
  // Estimate background color from border pixels (median per channel).
  const rs: number[] = []
  const gs: number[] = []
  const bs: number[] = []
  const push = (x: number, y: number) => {
    const i = (y * W + x) * C
    rs.push(data[i]!)
    gs.push(data[i + 1]!)
    bs.push(data[i + 2]!)
  }
  for (let x = 0; x < W; x += 4) {
    push(x, 0)
    push(x, H - 1)
  }
  for (let y = 0; y < H; y += 4) {
    push(0, y)
    push(W - 1, y)
  }
  const median = (a: number[]) => a.slice().sort((p, q) => p - q)[Math.floor(a.length / 2)]!
  const bg: [number, number, number] = [median(rs), median(gs), median(bs)]
  // The background must be magenta-ish: red and blue high, green low.
  if (!(bg[0] > 170 && bg[2] > 170 && bg[1] < 110)) return null

  const out = Buffer.alloc(W * H * 4)
  const t0 = 60
  const t1 = 140
  let opaque = 0
  for (let p = 0; p < W * H; p += 1) {
    const i = p * C
    const r = data[i]!
    const g = data[i + 1]!
    const b = data[i + 2]!
    const dist = Math.sqrt((r - bg[0]) ** 2 + (g - bg[1]) ** 2 + (b - bg[2]) ** 2)
    let a = (dist - t0) / (t1 - t0)
    a = Math.max(0, Math.min(1, a))
    let rr = r
    const gg = g
    let bb = b
    if (a > 0 && a < 1) {
      // Despill: remove the magenta contribution proportional to transparency.
      const excess = Math.max(0, Math.min(r, b) - g)
      rr = r - excess * (1 - a)
      bb = b - excess * (1 - a)
    }
    const o = p * 4
    out[o] = Math.round(rr)
    out[o + 1] = Math.round(gg)
    out[o + 2] = Math.round(bb)
    out[o + 3] = Math.round(a * 255)
    if (a >= 0.5) opaque += 1
  }
  const coverage = opaque / (W * H)
  if (coverage < 0.02 || coverage > 0.6) return null
  return sharp(out, { raw: { width: W, height: H, channels: 4 } }).png().toBuffer()
}

/**
 * Returns the cached motif, or generates it once with the image model and caches
 * it. Null means "use the static fallback".
 */
export async function getMotifImage(input: {
  episodeId: string
  motif: CoverMotif
  accentHex: string
  /** Skip the model call (e.g. offline sample renders). */
  allowModelCall?: boolean
  timeoutMs?: number
}): Promise<MotifImageResult | null> {
  const cached = await downloadCoverMotif(input.episodeId, "png").catch(() => null)
  if (cached && cached.length > 0) return { png: cached, source: "cache" }
  if (input.allowModelCall === false || !motifImageEnabled()) return null
  if (Date.now() < quotaBlockedUntil) return null
  const provider = resolveMotifProvider()
  if (!provider) return null
  const prompt = buildMotifPrompt(input.motif, input.accentHex)
  const model = motifImageModel(provider)
  try {
    const raw = provider === "xai" ? await callXaiImage(prompt, input.timeoutMs ?? 45_000) : await callGeminiImage(prompt, input.timeoutMs ?? 45_000)
    if (!raw) return null
    const keyed = await keyOutBackground(raw)
    if (!keyed) {
      console.warn(`Cover motif: image model output for ${input.episodeId} failed background removal; using static motif.`)
      return null
    }
    await uploadCoverMotif(input.episodeId, keyed, "png").catch((e) =>
      console.warn("Cover motif cache write failed:", e instanceof Error ? e.message : e),
    )
    await uploadCoverMotif(
      input.episodeId,
      Buffer.from(JSON.stringify({ provider, model, style: COVER_STYLE_VERSION, motif: input.motif, prompt, createdAt: new Date().toISOString() })),
      "json",
    ).catch(() => undefined)
    return { png: keyed, source: "model", model, prompt }
  } catch (error) {
    if (error instanceof Error && /HTTP 429/.test(error.message)) quotaBlockedUntil = Date.now() + QUOTA_COOLDOWN_MS
    console.warn(`Cover motif image call failed for ${input.episodeId}:`, error instanceof Error ? error.message : error)
    return null
  }
}

export { KEY as MOTIF_KEY_COLOR }

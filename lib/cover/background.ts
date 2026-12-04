/**
 * v4 bright background: soft blend of 2 palette colors in OKLab, each at its own
 * lightness or lightened toward Ivory (never darkened), plus fine monochrome grain.
 * Port of cover-art/v4-gen/background.py (bright_background / flat_background).
 */
import { createHash } from "node:crypto"
import { NumpyRandom } from "@/lib/cover/nprng"
import { pillowGaussianBlur, pillowResizeBicubic } from "@/lib/cover/pil"

export const PALETTE = {
  Orange: "#F58646",
  Cornflower: "#668CF5",
  Acid: "#E7ED72",
  Sage: "#86BCA3",
  Peach: "#F2B295",
  Ivory: "#FAF9F5",
  Charcoal: "#22221F",
} as const

export type PaletteName = keyof typeof PALETTE

export type Rgb = [number, number, number]

export function hexRgb(hex: string): Rgb {
  const h = hex.replace("#", "")
  return [parseInt(h.slice(0, 2), 16), parseInt(h.slice(2, 4), 16), parseInt(h.slice(4, 6), 16)]
}

function srgbToLinear(c: number): number {
  c = c / 255.0
  return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4
}

function linearToSrgb(c: number): number {
  c = Math.min(1, Math.max(0, c))
  return (c <= 0.0031308 ? c * 12.92 : 1.055 * c ** (1 / 2.4) - 0.055) * 255.0
}

export function oklab([r0, g0, b0]: Rgb): Rgb {
  const r = srgbToLinear(r0)
  const g = srgbToLinear(g0)
  const b = srgbToLinear(b0)
  const l = 0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b
  const m = 0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b
  const s = 0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b
  const l_ = Math.cbrt(l)
  const m_ = Math.cbrt(m)
  const s_ = Math.cbrt(s)
  return [
    0.2104542553 * l_ + 0.793617785 * m_ - 0.0040720468 * s_,
    1.9779984951 * l_ - 2.428592205 * m_ + 0.4505937099 * s_,
    0.0259040371 * l_ + 0.7827717662 * m_ - 0.808675766 * s_,
  ]
}

export function oklabToRgb([L, a, b]: Rgb): Rgb {
  const l_ = L + 0.3963377774 * a + 0.2158037573 * b
  const m_ = L - 0.1055613458 * a - 0.0638541728 * b
  const s_ = L - 0.0894841775 * a - 1.291485548 * b
  const l = l_ ** 3
  const m = m_ ** 3
  const s = s_ ** 3
  const r = 4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s
  const g = -1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s
  const bb = -0.0041960863 * l - 0.7034186147 * m + 1.707614701 * s
  return [linearToSrgb(r), linearToSrgb(g), linearToSrgb(bb)]
}

/** Move a color toward Ivory in OKLab by amount (0..1). Only lighter. */
export function lightenTowardIvory(hex: string, amount: number): Rgb {
  const a = oklab(hexRgb(hex))
  const b = oklab(hexRgb(PALETTE.Ivory))
  return oklabToRgb([a[0] * (1 - amount) + b[0] * amount, a[1] * (1 - amount) + b[1] * amount, a[2] * (1 - amount) + b[2] * amount])
}

export function seededRng(...parts: Array<string | number>): NumpyRandom {
  const digest = createHash("sha256").update([...parts].map(String).join("|")).digest()
  return new NumpyRandom(digest.readBigUInt64LE(0))
}

export interface BackgroundSpec {
  /** Palette hexes, e.g. [Acid, Sage]. */
  colors: string[]
  /** Per-color lightening toward Ivory (0..1). */
  lighten?: number[]
  grain?: number
}

export interface RgbImage {
  data: Uint8Array
  width: number
  height: number
  channels: number
}

function trunc255(v: number): number {
  // numpy .astype(np.uint8) truncates toward zero after clip.
  v = Math.min(255, Math.max(0, v))
  return Math.trunc(v)
}

function addGrain(img: RgbImage, rng: NumpyRandom, grain: number): void {
  if (grain <= 0) return
  const { width: W, height: H, channels: c } = img
  const g = new Uint8Array(W * H)
  for (let i = 0; i < W * H; i += 1) g[i] = trunc255(rng.standardNormal() * 40 + 128)
  const blurred = pillowGaussianBlur({ data: g, width: W, height: H, channels: 1 }, 0.5)
  for (let i = 0; i < W * H; i += 1) {
    const n = (blurred.data[i]! - 128) / 40
    for (let ch = 0; ch < 3; ch += 1) {
      const idx = i * c + ch
      img.data[idx] = trunc255(img.data[idx]! + n * grain)
    }
  }
}

export function brightBackground(W: number, H: number, spec: BackgroundSpec, seedKey: string, softness = 0.9): RgbImage {
  const colors = spec.colors
  const rng = seededRng(seedKey, W, H, colors.join(","))
  if (colors.length === 1) {
    const data = new Uint8Array(W * H * 3)
    const col = hexRgb(colors[0]!)
    for (let i = 0; i < W * H; i += 1) for (let ch = 0; ch < 3; ch += 1) data[i * 3 + ch] = col[ch]!
    const img = { data, width: W, height: H, channels: 3 }
    addGrain(img, rng, spec.grain ?? 1.4)
    return img
  }
  const cols = colors.map((c, i) => {
    const amt = spec.lighten?.[i] ?? 0
    return oklab(amt ? lightenTowardIvory(c, amt) : hexRgb(c))
  })
  const work = 360
  const w = work
  const h = Math.max(8, Math.round((work * H) / W))
  const wxA = rng.uniform(0.5, 1.0)
  const wxB = rng.uniform(0.3, 0.8)
  const wxP = rng.uniform(0, 6.28)
  const wyA = rng.uniform(0.5, 1.0)
  const wyB = rng.uniform(0.3, 0.8)
  const wyP = rng.uniform(0, 6.28)
  const anchors: Array<[number, number]> = [
    [0.0, 0.0],
    [1.0, 1.0],
    [1.0, 0.05],
    [0.0, 1.0],
  ]
  const fields = cols.map((_, i) => {
    const [ax, ay] = anchors[i]!
    const cx = ax + rng.uniform(-0.08, 0.08)
    const cy = ay + rng.uniform(-0.08, 0.08)
    const r = rng.uniform(0.42, 0.55) / softness
    return { cx, cy, r }
  })
  const data = new Uint8Array(w * h * 3)
  const aspect = h / w
  for (let y = 0; y < h; y += 1) {
    const ys = y / (h - 1)
    for (let x = 0; x < w; x += 1) {
      const xs = x / (w - 1)
      const wx = 0.06 * Math.sin(2 * Math.PI * (wxA * xs + wxB * ys) + wxP)
      const wy = 0.06 * Math.cos(2 * Math.PI * (wyA * ys - wyB * xs) + wyP)
      const X = xs + wx
      const Y = ys + wy
      let a0 = 0
      let a1 = 0
      let a2 = 0
      let wsum = 0
      for (let i = 0; i < cols.length; i += 1) {
        const f = fields[i]!
        const d2 = (X - f.cx) ** 2 + ((Y - f.cy) * aspect) ** 2
        const wgt = Math.exp(-d2 / (2 * f.r * f.r))
        a0 += wgt * cols[i]![0]
        a1 += wgt * cols[i]![1]
        a2 += wgt * cols[i]![2]
        wsum += wgt
      }
      const rgb = oklabToRgb([a0 / wsum, a1 / wsum, a2 / wsum])
      const o = (y * w + x) * 3
      data[o] = trunc255(rgb[0])
      data[o + 1] = trunc255(rgb[1])
      data[o + 2] = trunc255(rgb[2])
    }
  }
  let img: RgbImage = { data, width: w, height: h, channels: 3 }
  pillowGaussianBlur(img, work / 12)
  img = pillowResizeBicubic(img, W, H)
  addGrain(img, rng, spec.grain ?? 1.4)
  return img
}

/**
 * HypeCast cover renderer, visual spec v4 (bright cut-paper on a soft blend).
 * Port of the approved Python v4 samples, with Roboto Serif ExtraBold 800 as the title face (Bodoni hairlines were too thin).
 *
 * Exports: cover 1600x1600, thumb 400x400 (no title, motif enlarged + centered),
 * og 1200x630 (square cover left, episode title + date right).
 */
import sharp, { type OverlayOptions } from "sharp"
import { brightBackground, PALETTE, type RgbImage } from "@/lib/cover/background"
import { layoutHook, wrapTitle, type HookLine } from "@/lib/cover/hook-layout"
import { getMotifImage } from "@/lib/cover/motif-image"
import { backgroundForDate } from "@/lib/cover/palette-rotation"
import {
  COVER_SIZES,
  type CoverFormat,
  type CoverRenderer,
  type CoverRenderInput,
  type RenderedCover,
} from "@/lib/cover/renderer"
import { accentFor, staticMotif } from "@/lib/cover/static-motifs"
import { asteriskSvg, lineWidth, runsSvg, trackedSvg, type TextRun } from "@/lib/cover/text"
import { canonicalCoverMotif } from "@/lib/cover-art"
import type { CoverMotif } from "@/lib/types"

const CHAR = PALETTE.Charcoal
const DESIGN = 1600

export interface V4RenderOptions {
  /** Allow one image-model call per episode when no cached motif exists. */
  allowModelCall?: boolean
  /** Force the bundled static motif. */
  staticOnly?: boolean
}

function svgDoc(W: number, H: number, body: string): Buffer {
  return Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}">${body}</svg>`)
}

async function rasterize(W: number, H: number, body: string): Promise<Buffer> {
  return sharp(svgDoc(W, H, body), { density: 72 }).png().toBuffer()
}

function rgbToPng(img: RgbImage): Promise<Buffer> {
  return sharp(Buffer.from(img.data), { raw: { width: img.width, height: img.height, channels: img.channels as 3 } })
    .png()
    .toBuffer()
}

// ------------------------------------------------------------------ title sizing
function fitSize(lines: HookLine[], maxW: number, start: number, minSize: number): number {
  let s = start
  while (s > minSize && lines.some((ln) => lineWidth(ln, s) > maxW)) s -= 2
  return s
}

function titleSvg(lines: HookLine[], x: number, y: number, size: number, leading: number): string {
  let out = ""
  let yy = y
  for (const ln of lines) {
    out += runsSvg(ln as TextRun[], x, yy, size, CHAR).svg
    yy += Math.trunc(size * leading)
  }
  return out
}

// ------------------------------------------------------------------ motif placement
interface Placement {
  /** scale from design units to pixels, and translation in pixels. */
  k: number
  tx: number
  ty: number
}

/** Placement of the static design-space motif on a square of size S (the approved sample layout). */
function squarePlacement(S: number): Placement {
  const k = S / DESIGN
  return { k, tx: 0, ty: 0 }
}

/** Thumbnail: main object enlarged and centered (fit bbox into 78% of the thumb). */
function thumbPlacement(S: number, bbox: [number, number, number, number]): Placement {
  const [x0, y0, x1, y1] = bbox
  const bw = x1 - x0
  const bh = y1 - y0
  const k = (S * 0.78) / Math.max(bw, bh)
  const tx = S / 2 - ((x0 + x1) / 2) * k
  const ty = S / 2 - ((y0 + y1) / 2) * k
  return { k, tx, ty }
}

function staticLayer(motif: CoverMotif, accent: string, p: Placement): string {
  const scene = staticMotif(motif, accent)
  return `<g transform="translate(${p.tx.toFixed(2)} ${p.ty.toFixed(2)}) scale(${p.k.toFixed(5)})">${scene.svg}</g>`
}

/**
 * Places a generated (transparent) motif image. It is generated on magenta with the
 * objects in the lower 60% / right, matching the design-space layout, so it is
 * scaled like the square design. For the thumbnail it is cropped to its alpha bbox
 * and enlarged + centered.
 */
async function imageLayer(
  png: Buffer,
  S: number,
  thumb: boolean,
): Promise<{ input: Buffer; left: number; top: number }> {
  if (!thumb) {
    const input = await sharp(png).resize(S, S, { fit: "fill", kernel: "lanczos3" }).png().toBuffer()
    return { input, left: 0, top: 0 }
  }
  const trimmed = await sharp(png).trim({ threshold: 10 }).png().toBuffer({ resolveWithObject: true })
  const target = Math.round(S * 0.78)
  const resized = await sharp(trimmed.data)
    .resize(target, target, { fit: "inside", kernel: "lanczos3" })
    .png()
    .toBuffer({ resolveWithObject: true })
  return {
    input: resized.data,
    left: Math.round((S - resized.info.width) / 2),
    top: Math.round((S - resized.info.height) / 2),
  }
}

// ------------------------------------------------------------------ dates
const MONTHS = ["JAN", "FEB", "MAR", "APR", "MAY", "JUN", "JUL", "AUG", "SEP", "OCT", "NOV", "DEC"]
export function dateLabel(date: string): string {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(date)
  if (!m) return ""
  return `${MONTHS[Number(m[2]) - 1]} ${Number(m[3])}, ${m[1]}`
}

// ------------------------------------------------------------------ square content
interface SquareSpec {
  kicker: string
  lines: HookLine[]
  motif: CoverMotif
  accent: string
  episodeId: string
  showTitle: boolean
}

/** Overlay (kicker, asterisk, title) for a square of size S, as SVG elements. */
function squareTextSvg(S: number, spec: SquareSpec): string {
  const M = Math.trunc(S * 0.08)
  let out = ""
  out += trackedSvg(spec.kicker, M, M, Math.trunc(S * 0.024), CHAR, 0.14).svg
  out += asteriskSvg(S - M - Math.trunc(S * 0.012), M + Math.trunc(S * 0.012), Math.trunc(S * 0.016), CHAR, Math.max(3, Math.trunc(S * 0.0045)))
  if (spec.showTitle && spec.lines.length) {
    const size = fitSize(spec.lines, S - 2 * M + Math.trunc(S * 0.03), Math.trunc(S * 0.25), Math.trunc(S * 0.1))
    const y = M + Math.trunc(S * 0.07)
    out += titleSvg(spec.lines, M - Math.trunc(size * 0.03), y, size, 0.9)
  }
  return out
}

// ------------------------------------------------------------------ renderer
export interface V4RenderReport {
  motifSource: "static" | "model" | "cache"
  motif: CoverMotif
  background: string[]
}

export class V4CoverRenderer implements CoverRenderer {
  readonly name = "v4-cut-paper"
  private motifMemo = new Map<string, Promise<{ png: Buffer; source: "model" | "cache" } | null>>()
  readonly reports = new Map<string, V4RenderReport>()

  constructor(private readonly options: V4RenderOptions = {}) {}

  private motifImage(episodeId: string, motif: CoverMotif, accent: string) {
    if (this.options.staticOnly) return Promise.resolve(null)
    let p = this.motifMemo.get(episodeId)
    if (!p) {
      p = getMotifImage({ episodeId, motif, accentHex: accent, allowModelCall: this.options.allowModelCall }).then((r) =>
        r ? { png: r.png, source: r.source } : null,
      )
      this.motifMemo.set(episodeId, p)
    }
    return p
  }

  async render(input: CoverRenderInput): Promise<RenderedCover> {
    const { width: W, height: H } = COVER_SIZES[input.format]
    const bgChoice = backgroundForDate(input.date, input.episodeId)
    const accent = accentFor(bgChoice.main)
    const motif = canonicalCoverMotif(input.motif) ?? "launch"
    const seedKey = input.episodeId
    const bg = brightBackground(W, H, { colors: bgChoice.colors, lighten: bgChoice.lighten, grain: 1.4 }, seedKey)
    const bgPng = await rgbToPng(bg)
    const generated = await this.motifImage(input.episodeId, motif, accent)
    this.reports.set(`${input.episodeId}:${input.format}`, {
      motifSource: generated ? generated.source : "static",
      motif,
      background: bgChoice.colors,
    })

    const lines = layoutHook(input.hook.trim() || input.title || "")
    const spec: SquareSpec = {
      kicker: input.kicker ?? "HYPECAST DAILY",
      lines,
      motif,
      accent,
      episodeId: input.episodeId,
      showTitle: input.format !== "thumb",
    }

    if (input.format === "og") {
      return this.renderOg(W, H, bgPng, spec, generated, input)
    }
    const S = W
    const overlays: OverlayOptions[] = []
    if (generated) {
      overlays.push(await imageLayer(generated.png, S, input.format === "thumb"))
    } else {
      const placement = input.format === "thumb" ? thumbPlacement(S, staticMotif(motif, accent).bbox) : squarePlacement(S)
      overlays.push({ input: await rasterize(S, S, staticLayer(motif, accent, placement)), left: 0, top: 0 })
    }
    if (input.format !== "thumb") {
      overlays.push({ input: await rasterize(S, S, squareTextSvg(S, spec)), left: 0, top: 0 })
    }
    const png = await sharp(bgPng).composite(overlays).png().toBuffer()
    return { png, width: W, height: H }
  }

  private async renderOg(
    W: number,
    H: number,
    bgPng: Buffer,
    spec: SquareSpec,
    generated: { png: Buffer; source: "model" | "cache" } | null,
    input: CoverRenderInput,
  ): Promise<RenderedCover> {
    // Left: the square cover rendered at HxH, over the left crop of the OG background
    // so the background is continuous across both halves.
    const leftBg = await sharp(bgPng).extract({ left: 0, top: 0, width: H, height: H }).png().toBuffer()
    const squareOverlays: OverlayOptions[] = []
    if (generated) squareOverlays.push(await imageLayer(generated.png, H, false))
    else squareOverlays.push({ input: await rasterize(H, H, staticLayer(spec.motif, spec.accent, squarePlacement(H))), left: 0, top: 0 })
    squareOverlays.push({ input: await rasterize(H, H, squareTextSvg(H, spec)), left: 0, top: 0 })
    const square = await sharp(leftBg).composite(squareOverlays).png().toBuffer()

    // Right: date label + full episode title.
    const M = Math.trunc(H * 0.09)
    const x0 = H + Math.trunc(W * 0.045)
    const rightW = W - x0 - Math.trunc(W * 0.045)
    let right = trackedSvg(dateLabel(input.date), x0, M, Math.trunc(H * 0.036), CHAR, 0.14).svg
    const title = (input.title ?? input.hook).trim()
    if (title) {
      const start = Math.trunc(H * 0.15)
      const lines = wrapTitle(title, (t) => lineWidth([{ text: t }], start), 3)
      const size = fitSize(lines, rightW, start, Math.trunc(H * 0.07))
      const balanced = wrapTitle(title, (t) => lineWidth([{ text: t }], size), 3)
      const totalH = Math.trunc(size * 0.98) * balanced.length
      const y = Math.trunc((H - totalH) / 2 + size * 0.05)
      right += titleSvg(balanced, x0, y, size, 0.98)
    }
    const png = await sharp(bgPng)
      .composite([
        { input: square, left: 0, top: 0 },
        { input: await rasterize(W, H, right), left: 0, top: 0 },
      ])
      .png()
      .toBuffer()
    return { png, width: W, height: H }
  }
}

export type { CoverFormat }

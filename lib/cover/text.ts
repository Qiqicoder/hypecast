/**
 * Text as SVG glyph paths via fontkit (applies GPOS kerning like Pillow/libraqm),
 * so rendering does not depend on fontconfig or installed fonts on Vercel.
 */
import * as fontkit from "fontkit"
import { readFileSync } from "node:fs"
import path from "node:path"

export type FontRole = "title" | "titleItalic" | "kicker"

const FONT_FILES: Record<FontRole, string> = {
  title: "BodoniModa-Cover-Bold.ttf", // Bodoni Moda 700, opsz 96
  titleItalic: "BodoniModa-Cover-SemiBoldItalic.ttf", // Bodoni Moda Italic 600, opsz 96
  kicker: "DMSans-Cover-SemiBold.ttf", // DM Sans 600, opsz 40
}

type FKFont = fontkit.Font
const cache = new Map<FontRole, FKFont>()

export function coverFont(role: FontRole): FKFont {
  let font = cache.get(role)
  if (!font) {
    const file = path.join(process.cwd(), "assets", "fonts", FONT_FILES[role])
    font = fontkit.create(readFileSync(file)) as FKFont
    cache.set(role, font)
  }
  return font
}

export interface TextRun {
  text: string
  italic?: boolean
}

const f = (n: number) => (Math.round(n * 1000) / 1000).toString()

/** Advance width in px of a run at `size`. */
export function runWidth(run: TextRun, size: number, role?: FontRole): number {
  const font = coverFont(role ?? (run.italic ? "titleItalic" : "title"))
  return (font.layout(run.text).advanceWidth * size) / font.unitsPerEm
}

export function lineWidth(runs: TextRun[], size: number): number {
  return runs.reduce((sum, r) => sum + runWidth(r, size), 0)
}

/** Ascender in px (Pillow's 'la' anchor: y is the top of the ascender). */
export function ascender(role: FontRole, size: number): number {
  const font = coverFont(role)
  return (font.ascent * size) / font.unitsPerEm
}

/**
 * Glyph paths for runs placed left-to-right starting at pen x, with the
 * ascender top at `top` (same convention as Pillow ImageDraw.text default anchor).
 */
export function runsSvg(runs: TextRun[], x: number, top: number, size: number, fill: string, role?: FontRole): { svg: string; advance: number } {
  let pen = 0
  const parts: string[] = []
  const firstFont = coverFont(role ?? "title")
  const baseline = top + (firstFont.ascent * size) / firstFont.unitsPerEm
  for (const run of runs) {
    const font = coverFont(role ?? (run.italic ? "titleItalic" : "title"))
    const k = size / font.unitsPerEm
    const layout = font.layout(run.text)
    for (let i = 0; i < layout.glyphs.length; i += 1) {
      const glyph = layout.glyphs[i]!
      const pos = layout.positions[i]!
      const d = glyph.path.toSVG()
      if (d) {
        parts.push(
          `<path d="${d}" transform="translate(${f((pen + pos.xOffset) * k)} ${f(-pos.yOffset * k)}) scale(${f(k)} ${f(-k)})"/>`,
        )
      }
      pen += pos.xAdvance
    }
  }
  return { svg: `<g transform="translate(${f(x)} ${f(baseline)})" fill="${fill}">${parts.join("")}</g>`, advance: pen }
}

/** Tracked text (kicker): each character drawn separately, plus tracking_em * size after each. */
export function trackedSvg(text: string, x: number, top: number, size: number, fill: string, trackingEm = 0.14): { svg: string; advance: number } {
  const font = coverFont("kicker")
  const k = size / font.unitsPerEm
  const baseline = top + font.ascent * k
  let pen = 0
  const parts: string[] = []
  const chars = [...text]
  for (const ch of chars) {
    const layout = font.layout(ch)
    for (let i = 0; i < layout.glyphs.length; i += 1) {
      const glyph = layout.glyphs[i]!
      const pos = layout.positions[i]!
      const d = glyph.path.toSVG()
      if (d) parts.push(`<path d="${d}" transform="translate(${f((pen + pos.xOffset) * k)} ${f(-pos.yOffset * k)}) scale(${f(k)} ${f(-k)})"/>`)
      pen += pos.xAdvance
    }
    pen += (trackingEm * size) / k
  }
  // remove trailing tracking like Pillow draw_tracked (it adds after every char; width used nowhere)
  return { svg: `<g transform="translate(${f(x)} ${f(baseline)})" fill="${fill}">${parts.join("")}</g>`, advance: pen * k }
}

/** Six-spoke asterisk mark ✳ drawn as 3 strokes (Pillow cover_v4.asterisk). */
export function asteriskSvg(cx: number, cy: number, r: number, fill: string, weight: number): string {
  const lines: string[] = []
  for (let k = 0; k < 3; k += 1) {
    const a = ((90 + k * 60) * Math.PI) / 180
    const dx = Math.cos(a) * r
    const dy = Math.sin(a) * r
    lines.push(`<line x1="${f(cx - dx)}" y1="${f(cy - dy)}" x2="${f(cx + dx)}" y2="${f(cy + dy)}"/>`)
  }
  return `<g stroke="${fill}" stroke-width="${f(weight)}">${lines.join("")}</g>`
}

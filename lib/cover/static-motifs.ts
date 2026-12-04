/**
 * Bundled cut-paper motifs, one per cover_motif (Ziying's section 3 library).
 * Used as the deterministic fallback when the image-model motif is unavailable.
 * research (ringed planet) and debate (two armchairs + small table lamp) are ports
 * of the approved v4 samples in cover-art/v4-gen/motifs.py.
 *
 * Coordinates are design units on a 1600x1600 square. Each motif is authored in
 * the lower part of the square; `bbox` is its tight box for thumbnails.
 */
import { PALETTE } from "@/lib/cover/background"
import type { CoverMotif } from "@/lib/types"

export interface MotifScene {
  /** SVG elements (no <svg> wrapper) in 1600-unit design space. */
  svg: string
  /** Tight bounding box [x0, y0, x1, y1] in design units. */
  bbox: [number, number, number, number]
}

type Pt = [number, number]
const CHAR = PALETTE.Charcoal
const IVORY = PALETTE.Ivory

const f = (n: number) => (Math.round(n * 100) / 100).toString()
const pts = (p: Pt[]) => p.map(([x, y]) => `${f(x)},${f(y)}`).join(" ")
const poly = (p: Pt[], fill: string) => `<polygon points="${pts(p)}" fill="${fill}"/>`

function rot(p: Pt[], ang: number, cx: number, cy: number): Pt[] {
  const a = (ang * Math.PI) / 180
  const ca = Math.cos(a)
  const sa = Math.sin(a)
  return p.map(([x, y]) => [cx + (x - cx) * ca - (y - cy) * sa, cy + (x - cx) * sa + (y - cy) * ca])
}

// ------------------------------------------------------------------ debate: armchairs
const CHAIR_BODY: Pt[] = [
  [0.17, 0.02], [0.53, 0.07], [0.47, 0.5], [0.6, 0.45], [0.92, 0.42],
  [0.97, 0.72], [0.88, 0.77], [0.22, 0.84], [0.15, 0.8], [0.07, 0.2],
]
const CHAIR_LEGS: Pt[][] = [
  [[0.27, 0.78], [0.39, 0.79], [0.36, 1.02], [0.23, 1.01]],
  [[0.7, 0.75], [0.82, 0.73], [0.88, 0.99], [0.75, 1.01]],
]
const CHAIR_SEAM: Pt[][] = [
  [[0.24, 0.13], [0.47, 0.16]],
  [[0.47, 0.16], [0.44, 0.4]],
]

function armchair(x: number, y: number, w: number, facing: "right" | "left", lean = -4): string {
  const h = w * 1.05
  const s = facing === "right" ? 1 : -1
  const cx = x + w / 2
  const cy = y + h / 2
  const P = (list: Pt[]) =>
    rot(
      list.map(([u, v]) => [x + (s === 1 ? u : 1 - u) * w, y + v * h] as Pt),
      lean * s,
      cx,
      cy,
    )
  let out = ""
  for (const leg of CHAIR_LEGS) out += poly(P(leg), CHAR)
  out += poly(P(CHAIR_BODY), CHAR)
  for (const seg of CHAIR_SEAM) {
    const p = P(seg)
    out += `<line x1="${f(p[0]![0])}" y1="${f(p[0]![1])}" x2="${f(p[1]![0])}" y2="${f(p[1]![1])}" stroke="${IVORY}" stroke-width="${f(w * 0.018)}" stroke-linecap="round"/>`
  }
  return out
}

function sideTable(cx: number, baseY: number, w: number, topCol: string): string {
  return (
    poly([[cx - w * 0.3, baseY - w * 0.07], [cx + w * 0.3, baseY - w * 0.07], [cx + w * 0.3, baseY], [cx - w * 0.3, baseY]], CHAR) +
    poly([[cx - w * 0.045, baseY - w * 0.62], [cx + w * 0.045, baseY - w * 0.62], [cx + w * 0.06, baseY - w * 0.05], [cx - w * 0.04, baseY - w * 0.05]], CHAR) +
    poly([[cx - w * 0.5, baseY - w * 0.66], [cx + w * 0.4, baseY - w * 0.8], [cx + w * 0.5, baseY - w * 0.5], [cx - w * 0.4, baseY - w * 0.4]], topCol)
  )
}

// ------------------------------------------------------------------ research: ringed planet
function sparkle(cx: number, cy: number, r: number, col = CHAR): string {
  const p: Pt[] = []
  for (let k = 0; k < 8; k += 1) {
    const a = -Math.PI / 2 + (k * Math.PI) / 4
    const rr = k % 2 === 0 ? r : r * 0.26
    p.push([cx + Math.cos(a) * rr, cy + Math.sin(a) * rr])
  }
  return poly(p, col)
}

function ringedPlanet(cx: number, cy: number, rx: number, ry: number, tilt: number, planetCol: string, ringScale = 1.75, ringW = 0.1): string {
  const RX = rx * ringScale
  const RY = RX * 0.3
  const sw = rx * ringW * 2
  // PIL's ellipse outline is drawn inside the bounding box; SVG strokes are centered.
  const ring = `<ellipse cx="${f(cx)}" cy="${f(cy)}" rx="${f(RX - sw / 2)}" ry="${f(RY - sw / 2)}" fill="none" stroke="${CHAR}" stroke-width="${f(sw)}"/>`
  const g = (inner: string) => `<g transform="rotate(${f(tilt)} ${f(cx)} ${f(cy)})">${inner}</g>`
  return (
    g(ring) +
    `<ellipse cx="${f(cx)}" cy="${f(cy)}" rx="${f(rx)}" ry="${f(ry)}" fill="${planetCol}"/>` +
    `<g mask="url(#cp-lower)">${g(ring)}</g>`
  )
}

/** Clip to the half-plane below the planet's middle line, in the ring's rotated frame. */
function lowerMask(cx: number, cy: number, tilt: number): string {
  // Luminance mask: white below the planet's middle line in the ring's rotated frame.
  // The mask is referenced from an untransformed wrapper group (librsvg applies the
  // referencing element's own transform to userSpaceOnUse masks and clip paths).
  return (
    `<mask id="cp-lower" maskUnits="userSpaceOnUse" x="0" y="0" width="1600" height="1600">` +
    `<g transform="rotate(${f(tilt)} ${f(cx)} ${f(cy)})"><rect x="${f(cx - 3000)}" y="${f(cy)}" width="6000" height="3000" fill="white"/></g></mask>`
  )
}

// ------------------------------------------------------------------ other categories
function blocks(x: number, y: number, s: number, accent: string): string {
  // stacked blocks: two charcoal cubes + one accent cube on top
  const cube = (cx: number, cy: number, size: number, col: string) => {
    const a = size / 2
    const h = size * 0.5
    return (
      poly([[cx - a, cy - h * 0.5], [cx, cy - h], [cx + a, cy - h * 0.5], [cx, cy]], col) +
      poly([[cx - a, cy - h * 0.5], [cx, cy], [cx, cy + h], [cx - a, cy + h * 0.5]], col) +
      poly([[cx + a, cy - h * 0.5], [cx, cy], [cx, cy + h], [cx + a, cy + h * 0.5]], col) +
      `<polyline points="${pts([[cx - a, cy - h * 0.5], [cx, cy], [cx + a, cy - h * 0.5]])}" fill="none" stroke="${IVORY}" stroke-width="${f(size * 0.025)}"/>` +
      `<line x1="${f(cx)}" y1="${f(cy)}" x2="${f(cx)}" y2="${f(cy + h)}" stroke="${IVORY}" stroke-width="${f(size * 0.025)}"/>`
    )
  }
  return cube(x - s * 0.5, y, s, CHAR) + cube(x + s * 0.5, y, s, CHAR) + cube(x, y - s * 0.75, s, accent)
}

function key(cx: number, cy: number, len: number, angle: number): string {
  const bow = len * 0.2
  const shaft = len * 0.055
  const p: string[] = []
  // shaft
  p.push(`<rect x="${f(cx - bow * 0.3)}" y="${f(cy - shaft)}" width="${f(len * 0.8)}" height="${f(shaft * 2)}" fill="${CHAR}"/>`)
  // teeth
  p.push(`<rect x="${f(cx + len * 0.55)}" y="${f(cy + shaft)}" width="${f(len * 0.07)}" height="${f(shaft * 1.8)}" fill="${CHAR}"/>`)
  p.push(`<rect x="${f(cx + len * 0.68)}" y="${f(cy + shaft)}" width="${f(len * 0.07)}" height="${f(shaft * 1.1)}" fill="${CHAR}"/>`)
  // bow: ring
  p.push(`<circle cx="${f(cx - bow * 0.6)}" cy="${f(cy)}" r="${f(bow)}" fill="none" stroke="${CHAR}" stroke-width="${f(bow * 0.45)}"/>`)
  return `<g transform="rotate(${f(angle)} ${f(cx)} ${f(cy)})">${p.join("")}</g>`
}

function fence(x0: number, x1: number, top: number, bottom: number): string {
  const n = 7
  const pw = ((x1 - x0) / n) * 0.62
  const step = (x1 - x0) / n
  let out = ""
  // rails
  out += `<rect x="${f(x0)}" y="${f(top + (bottom - top) * 0.28)}" width="${f(x1 - x0)}" height="${f((bottom - top) * 0.08)}" fill="${CHAR}"/>`
  out += `<rect x="${f(x0)}" y="${f(top + (bottom - top) * 0.7)}" width="${f(x1 - x0)}" height="${f((bottom - top) * 0.08)}" fill="${CHAR}"/>`
  for (let i = 0; i < n; i += 1) {
    const x = x0 + i * step + (step - pw) / 2
    const tip = (bottom - top) * 0.12
    out += poly([[x, top + tip], [x + pw / 2, top], [x + pw, top + tip], [x + pw, bottom], [x, bottom]], CHAR)
  }
  return out
}

function coins(cx: number, baseY: number, w: number, accent: string): string {
  const n = 5
  const eh = w * 0.2
  const gap = eh * 1.15
  let out = ""
  for (let i = 0; i < n; i += 1) {
    const y = baseY - eh / 2 - i * gap
    const dx = (i % 2 === 0 ? -1 : 1) * w * 0.015
    const col = i === n - 1 ? accent : CHAR
    out += `<rect x="${f(cx + dx - w / 2)}" y="${f(y)}" width="${f(w)}" height="${f(gap - eh * 0.05)}" fill="${col}"/>`
    out += `<ellipse cx="${f(cx + dx)}" cy="${f(y + gap - eh * 0.05)}" rx="${f(w / 2)}" ry="${f(eh / 2)}" fill="${col}"/>`
    out += `<ellipse cx="${f(cx + dx)}" cy="${f(y)}" rx="${f(w / 2)}" ry="${f(eh / 2)}" fill="${col}"/>`
    if (i !== n - 1) out += `<path d="M${f(cx + dx - w / 2)},${f(y)} A${f(w / 2)},${f(eh / 2)} 0 0 0 ${f(cx + dx + w / 2)},${f(y)}" fill="none" stroke="${IVORY}" stroke-width="${f(w * 0.012)}"/>`
  }
  return out
}

function reachingHand(cx: number, cy: number, h: number): string {
  // Stylized cut-paper hand reaching up, palm facing viewer (like Ziying's blue "Who's in control?" mock).
  const u = h / 10
  const p: Pt[] = [
    [-1.7, 10], [-2.1, 6.6], [-3.0, 4.2], [-3.6, 2.6], [-3.1, 2.0], [-2.3, 2.6], [-1.6, 4.0],
    [-1.9, 0.6], [-1.6, 0.0], [-1.0, 0.4], [-0.9, 2.9],
    [-0.6, -0.1], [0.0, -0.3], [0.4, 0.2], [0.3, 2.8],
    [0.8, 0.4], [1.4, 0.3], [1.7, 0.9], [1.4, 3.2],
    [2.1, 2.0], [2.6, 2.0], [2.8, 2.6], [2.2, 4.6],
    [2.0, 7.0], [1.8, 10],
  ]
  return poly(p.map(([x, y]) => [cx + x * u, cy + y * u] as Pt), CHAR)
}

function spotlight(x: number, y: number, size: number, angle: number, beamLen: number, beamSpread = 30): string {
  const a = (angle * Math.PI) / 180
  const dx = Math.cos(a)
  const dy = Math.sin(a)
  const px = -dy
  const py = dx
  const mouth: Pt = [x + dx * size * 0.42, y + dy * size * 0.42]
  const half0 = size * 0.46
  const half1 = size * 0.46 + Math.tan((beamSpread / 2) * (Math.PI / 180)) * beamLen
  const end: Pt = [x + dx * beamLen, y + dy * beamLen]
  let out = poly(
    [
      [mouth[0] + px * half0, mouth[1] + py * half0],
      [end[0] + px * half1, end[1] + py * half1],
      [end[0] - px * half1, end[1] - py * half1],
      [mouth[0] - px * half0, mouth[1] - py * half0],
    ],
    IVORY,
  )
  const hw = size * 0.62
  const hh = size * 0.4
  out += poly(
    [
      [x + dx * hw + px * hh, y + dy * hw + py * hh],
      [x + dx * hw - px * hh, y + dy * hw - py * hh],
      [x - dx * hw - px * hh, y - dy * hw - py * hh],
      [x - dx * hw + px * hh, y - dy * hw + py * hh],
    ],
    CHAR,
  )
  return out
}

function microphone(cx: number, baseY: number, h: number, accent: string): string {
  const headR = h * 0.2
  const headCy = baseY - h + headR
  return (
    poly([[cx - h * 0.22, baseY - h * 0.05], [cx + h * 0.22, baseY - h * 0.05], [cx + h * 0.22, baseY], [cx - h * 0.22, baseY]], CHAR) +
    poly([[cx - h * 0.035, headCy + headR * 0.6], [cx + h * 0.035, headCy + headR * 0.6], [cx + h * 0.035, baseY - h * 0.05], [cx - h * 0.035, baseY - h * 0.05]], CHAR) +
    `<rect x="${f(cx - headR * 0.75)}" y="${f(headCy - headR)}" width="${f(headR * 1.5)}" height="${f(headR * 2)}" rx="${f(headR * 0.7)}" fill="${CHAR}"/>` +
    `<rect x="${f(cx - headR * 0.75)}" y="${f(headCy - headR * 0.1)}" width="${f(headR * 1.5)}" height="${f(headR * 0.12)}" fill="${accent}"/>`
  )
}

// ------------------------------------------------------------------ scenes
/**
 * Accent rule (her guide section 2): orange bg -> blue; blue -> yellow or orange;
 * yellow -> blue and orange; sage -> orange and blue.
 */
export function accentFor(bgMain: string): string {
  const c = bgMain.toUpperCase()
  if (c === PALETTE.Orange) return PALETTE.Cornflower
  if (c === PALETTE.Cornflower) return PALETTE.Acid
  if (c === PALETTE.Acid) return PALETTE.Cornflower
  if (c === PALETTE.Sage) return PALETTE.Orange
  return PALETTE.Cornflower
}

export function staticMotif(motif: CoverMotif, accent: string, variant = 0): MotifScene {
  switch (motif) {
    case "research": {
      // Approved Dec 2 sample: cornflower planet, charcoal ring, small sparkle.
      const cx = 880, cy = 1110
      return {
        svg:
          lowerMask(cx, cy, -18) +
          ringedPlanet(cx, cy, 270, 220, -18, variant % 2 === 0 ? PALETTE.Cornflower : accent) +
          sparkle(1330, 820, 36),
        bbox: [380, 784, 1390, 1430],
      }
    }
    case "debate": {
      return {
        svg: armchair(60, 880, 560, "right") + armchair(980, 880, 560, "left") + sideTable(800, 1425, 220, accent),
        bbox: [60, 880, 1540, 1470],
      }
    }
    case "launch": {
      // spotlight from the top right (short beam, away from the title) onto an empty stage with a microphone
      const stageY = 1290
      return {
        svg:
          spotlight(1330, 640, 230, 128, 560) +
          poly([[560, stageY], [1260, stageY], [1300, stageY + 150], [520, stageY + 150]], CHAR) +
          microphone(900, stageY, 330, accent),
        bbox: [520, 560, 1560, 1440],
      }
    }
    case "agents": {
      const cx = 800, cy = 860
      return {
        svg:
          `<circle cx="${f(cx + 60)}" cy="${f(cy + 330)}" r="250" fill="${accent}"/>` +
          reachingHand(cx, cy, 600) +
          sparkle(1180, 800, 48),
        bbox: [560, 800, 1230, 1470],
      }
    }
    case "compute":
      return { svg: blocks(930, 1230, 420, accent), bbox: [500, 780, 1360, 1450] }
    case "open":
      return { svg: key(900, 1100, 820, -24), bbox: [480, 860, 1330, 1340] }
    case "policy":
      return { svg: fence(520, 1380, 900, 1430), bbox: [520, 900, 1380, 1430] }
    case "business":
      return { svg: coins(900, 1450, 420, accent), bbox: [690, 820, 1110, 1450] }
  }
}


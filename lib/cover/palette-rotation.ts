/**
 * Background color rotation by date so neighboring episodes never share a
 * background color (Ziying's guide section 2). Only the "clean" pairs from
 * cover-art-style-v4 section 4; Cornflower + Acid and Cornflower + Peach avoided.
 * Offset chosen so the approved samples keep their backgrounds:
 * 2026-12-02 Acid -> Sage, 2026-12-03 Cornflower -> lightened Cornflower.
 */
import { PALETTE } from "@/lib/cover/background"

export interface BackgroundChoice {
  colors: string[]
  lighten?: number[]
  /** Name of the dominant (first) background color, used for the accent rule. */
  main: string
}

// With OFFSET 2: 2026-12-02 -> Acid -> Sage, 2026-12-03 -> Cornflower -> lightened Cornflower.
const ROTATION: BackgroundChoice[] = [
  { colors: [PALETTE.Sage, PALETTE.Ivory], main: PALETTE.Sage },
  { colors: [PALETTE.Orange, PALETTE.Orange], lighten: [0, 0.3], main: PALETTE.Orange },
  { colors: [PALETTE.Acid, PALETTE.Sage], main: PALETTE.Acid },
  { colors: [PALETTE.Cornflower, PALETTE.Cornflower], lighten: [0, 0.3], main: PALETTE.Cornflower },
]

const OFFSET = 2

function dayNumber(date: string): number | null {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(date)
  if (!m) return null
  // Same numbering as Python date.toordinal() (day 1 = 0001-01-01).
  const ms = Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3]))
  return Math.floor(ms / 86_400_000) + 719_163
}

function hashString(s: string): number {
  let h = 2166136261
  for (let i = 0; i < s.length; i += 1) {
    h ^= s.charCodeAt(i)
    h = Math.imul(h, 16777619)
  }
  return h >>> 0
}

export function backgroundForDate(date: string, fallbackKey = date): BackgroundChoice {
  const day = dayNumber(date)
  const index = day === null ? hashString(fallbackKey) : day + OFFSET
  return ROTATION[((index % ROTATION.length) + ROTATION.length) % ROTATION.length]!
}

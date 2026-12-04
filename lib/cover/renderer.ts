/**
 * Pluggable cover pipeline seam.
 *
 * The daily publish path calls `renderAndStoreCover()`, which asks the
 * registered renderer (v4, see lib/cover/v4-renderer.ts) for three PNGs and
 * stores them. A null result or a thrown error never blocks publishing and
 * never replaces the existing SVG cover.
 */
import { downloadEpisodeCoverPng, uploadEpisodeCoverPng } from "@/lib/supabase"
import type { CoverMotif } from "@/lib/types"

/** v4 exports (Ziying's guide section 5): cover 1600x1600, thumb 400x400, og 1200x630. */
export type CoverFormat = "cover" | "thumb" | "og"

export const COVER_FORMATS: readonly CoverFormat[] = ["cover", "thumb", "og"]

export interface CoverRenderInput {
  /** Seed key and storage key, e.g. the daily episode id or a flash take id. */
  episodeId: string
  /** Normalized cover_hook (2 to 5 words, at most 28 characters). */
  hook: string
  motif: CoverMotif | null
  /** Episode date, YYYY-MM-DD. */
  date: string
  /** e.g. "HYPECAST DAILY" or "HYPECAST TAKE". */
  kicker?: string
  /** Full episode title, shown on the right half of the OG image. */
  title?: string
  format: CoverFormat
}

export interface RenderedCover {
  png: Buffer
  width: number
  height: number
}

export interface CoverRenderer {
  /** Short name for logs and the PR data contract. */
  readonly name: string
  render(input: CoverRenderInput): Promise<RenderedCover>
}

export const COVER_SIZES: Record<CoverFormat, { width: number; height: number }> = {
  cover: { width: 1600, height: 1600 },
  thumb: { width: 400, height: 400 },
  og: { width: 1200, height: 630 },
}

let activeRenderer: CoverRenderer | null = null

export function setCoverRenderer(renderer: CoverRenderer | null): void {
  activeRenderer = renderer
}

export function getCoverRenderer(): CoverRenderer | null {
  return activeRenderer
}

/** Renders one cover with the registered renderer, or null when none is registered. */
export async function renderCover(input: CoverRenderInput): Promise<RenderedCover | null> {
  if (!activeRenderer) return null
  return activeRenderer.render(input)
}

/**
 * Accepts `?format=` values. `square` (old name) maps to `cover`, `wide` to `og`,
 * so links built before v4 keep working.
 */
export function parseCoverFormat(value: string | null | undefined): CoverFormat {
  if (value === "thumb") return "thumb"
  if (value === "og" || value === "wide") return "og"
  return "cover"
}

/** Storage object name inside the audio bucket, and local file name under data/covers. */
export function coverPngObjectPath(id: string, format: CoverFormat = "cover"): string {
  const safe = id.replace(/[^a-zA-Z0-9_-]/g, "")
  return format === "cover" ? `${safe}-cover.png` : `${safe}-${format}.png`
}

/** Public backend route that serves the stored PNG (404 until a renderer stores one). */
export function coverImagePath(id: string, format: CoverFormat = "cover"): string {
  const base = `/api/covers/${encodeURIComponent(id)}`
  return format === "cover" ? base : `${base}?format=${format}`
}

export interface StoredCovers {
  cover: boolean
  thumb: boolean
  og: boolean
}

/**
 * Renders and stores cover + thumb + og PNGs when a renderer is registered.
 * Never throws: failures are logged and reported as not stored.
 */
export async function renderAndStoreCover(input: Omit<CoverRenderInput, "format">): Promise<StoredCovers> {
  const stored: StoredCovers = { cover: false, thumb: false, og: false }
  if (!activeRenderer) return stored
  for (const format of COVER_FORMATS) {
    try {
      const rendered = await renderCover({ ...input, format })
      if (!rendered) continue
      await uploadEpisodeCoverPng(input.episodeId, rendered.png, format)
      stored[format] = true
    } catch (error) {
      console.error(`Cover render failed (${format}) for ${input.episodeId}:`, error instanceof Error ? error.message : error)
    }
  }
  return stored
}

/** URL for `cover_image_url`: the 1600x1600 cover PNG route when it is stored, otherwise null. */
export async function storedCoverImageUrl(id: string): Promise<string | null> {
  try {
    const png = await downloadEpisodeCoverPng(id, "cover")
    return png ? coverImagePath(id, "cover") : null
  } catch {
    return null
  }
}

/**
 * Pluggable cover pipeline seam.
 *
 * The visual style is not decided yet (the mesh/Fraunces spec was rejected on
 * 2026-12-03), so no renderer is registered by default and `renderCover()`
 * returns null. When a style is approved, register a renderer with
 * `setCoverRenderer()`; the daily publish path calls `renderAndStoreCover()`
 * and stores the PNG at the storage path below. A null result or a thrown
 * error never blocks publishing and never replaces the existing SVG cover.
 */
import { downloadEpisodeCoverPng, uploadEpisodeCoverPng } from "@/lib/supabase"
import type { CoverMotif } from "@/lib/types"

export type CoverFormat = "square" | "wide"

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
  square: { width: 1080, height: 1080 },
  wide: { width: 1200, height: 600 },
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

/** Storage object name inside the audio bucket, and local file name under data/covers. */
export function coverPngObjectPath(id: string, format: CoverFormat = "square"): string {
  const safe = id.replace(/[^a-zA-Z0-9_-]/g, "")
  return format === "wide" ? `${safe}-cover-wide.png` : `${safe}-cover.png`
}

/** Public backend route that serves the stored PNG (404 until a renderer stores one). */
export function coverImagePath(id: string, format: CoverFormat = "square"): string {
  return format === "wide" ? `/api/covers/${encodeURIComponent(id)}?format=wide` : `/api/covers/${encodeURIComponent(id)}`
}

export interface StoredCovers {
  square: boolean
  wide: boolean
}

/**
 * Renders and stores square + wide PNGs when a renderer is registered.
 * Never throws: failures are logged and reported as not stored.
 */
export async function renderAndStoreCover(input: Omit<CoverRenderInput, "format">): Promise<StoredCovers> {
  const stored: StoredCovers = { square: false, wide: false }
  if (!activeRenderer) return stored
  for (const format of ["square", "wide"] as const) {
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

/** URL for `cover_image_url`: the square PNG route when it is stored, otherwise null. */
export async function storedCoverImageUrl(id: string): Promise<string | null> {
  try {
    const png = await downloadEpisodeCoverPng(id, "square")
    return png ? coverImagePath(id, "square") : null
  } catch {
    return null
  }
}

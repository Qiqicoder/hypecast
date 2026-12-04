/** Registers the v4 cover renderer on the cover seam (idempotent). */
import { getCoverRenderer, setCoverRenderer } from "@/lib/cover/renderer"
import { V4CoverRenderer } from "@/lib/cover/v4-renderer"

let registered: V4CoverRenderer | null = null

export function registerV4CoverRenderer(): V4CoverRenderer {
  if (!registered || getCoverRenderer() !== registered) {
    registered = registered ?? new V4CoverRenderer()
    setCoverRenderer(registered)
  }
  return registered
}

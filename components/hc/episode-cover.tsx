"use client"

import React, { useState } from "react"
import { CoverArt } from "@/components/hc/cover-art"
import type { CoverArtKind, CoverTheme } from "@/components/hc/episode-data"

/**
 * Unified website cover. When the episode has a stored v4 cover PNG (Builder's generated
 * cut-paper motif + v4 renderer), show that image. Otherwise fall back to the SVG CoverArt.
 * The image sits inside the same square `.hc-cover` box, so the stacked tilted card,
 * shine and entrance motion of TiltCover are unchanged. A broken image also falls back.
 */
export function EpisodeCover({
  coverImageId,
  title,
  theme,
  art,
  label,
  sticker,
  variant = "full",
  className = "",
}: {
  /** Episode id whose stored cover should be shown; null/undefined = no stored cover. */
  coverImageId?: string | null
  title: string
  theme: CoverTheme
  art: CoverArtKind
  label?: string
  sticker?: string
  variant?: "full" | "thumb"
  className?: string
}) {
  const [failed, setFailed] = useState(false)
  if (!coverImageId || failed) {
    return <CoverArt title={title} theme={theme} art={art} label={label} sticker={sticker} variant={variant} className={className} />
  }
  // A regenerated take passes "<id>?v=<version>" so browsers refetch the new cover.
  const [coverId, coverVersion] = coverImageId.split("?v=")
  const base = `/api/covers/${encodeURIComponent(coverId!)}`
  const versionQuery = coverVersion ? `&v=${encodeURIComponent(coverVersion)}` : ""
  const src = variant === "thumb" ? `${base}?format=thumb${versionQuery}` : versionQuery ? `${base}?${versionQuery.slice(1)}` : base
  const size = variant === "thumb" ? 400 : 1600
  return (
    <div className={`hc-cover hc-cover-image ${className}`}>
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img
        src={src}
        alt={`Cover: ${title}`}
        width={size}
        height={size}
        loading={variant === "thumb" ? "lazy" : "eager"}
        decoding="async"
        draggable={false}
        onError={() => setFailed(true)}
        className="hc-cover-img"
      />
    </div>
  )
}

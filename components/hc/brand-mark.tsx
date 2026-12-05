import React from "react"

/**
 * HypeCast mark: a charcoal tile with a six-spoke asterisk (off-white, one blue spoke).
 * Pure SVG so it renders the same everywhere; never a text glyph or emoji.
 */
export function BrandMark({ size = 28, className = "" }: { size?: number; className?: string }) {
  return (
    <svg width={size} height={size} viewBox="0 0 32 32" fill="none" className={className} aria-hidden="true" focusable="false">
      <rect width="32" height="32" rx="9" fill="#22221F" />
      <g strokeWidth="2.6" strokeLinecap="round">
        <path d="M16 6.6v18.8" stroke="#FAF9F5" />
        <path d="M7.86 11.3 24.14 20.7" stroke="#FAF9F5" />
        <path d="M24.14 11.3 7.86 20.7" stroke="#668CF5" />
      </g>
    </svg>
  )
}

/** Bare six-spoke asterisk in currentColor, for places a glyph used to sit (covers, buttons). */
export function Asterisk({ size = 16, className = "" }: { size?: number; className?: string }) {
  return (
    <svg width={size} height={size} viewBox="0 0 32 32" fill="none" className={className} aria-hidden="true" focusable="false">
      <g stroke="currentColor" strokeWidth="3.4" strokeLinecap="round">
        <path d="M16 4.5v23" />
        <path d="M6.04 10.25 25.96 21.75" />
        <path d="M25.96 10.25 6.04 21.75" />
      </g>
    </svg>
  )
}

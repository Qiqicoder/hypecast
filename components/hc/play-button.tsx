"use client"

import React from "react"
import { AnimatePresence, motion } from "motion/react"

/**
 * Play / pause with a stable DOM node: only the icon inside morphs.
 * Hover lifts the button itself (never the whole row), press squashes it.
 */
export function PlayButton({
  playing,
  onClick,
  label,
  size = "lg",
  tone = "primary",
  progress,
}: {
  playing: boolean
  onClick: () => void
  label: string
  size?: "xl" | "lg" | "md" | "sm"
  tone?: "primary" | "quiet" | "ink"
  /** 0–1. Draws a thin ring that fills as the episode plays. */
  progress?: number
}) {
  const px = size === "xl" ? 72 : size === "lg" ? 60 : size === "md" ? 46 : 38
  const icon = size === "xl" ? 28 : size === "lg" ? 22 : size === "md" ? 17 : 14
  const tones = {
    primary: "bg-cobalt text-white shadow-[0_6px_18px_-6px_rgba(37,87,219,0.55)] hover:bg-[#1f4cc4]",
    quiet: "bg-white text-ink ring-1 ring-line hover:ring-ink/30 hover:bg-[#f4f6ff]",
    ink: "bg-ink text-paper hover:bg-[#33332e]",
  }[tone]
  const ring = progress != null && progress > 0
  return (
    <motion.button
      type="button"
      onClick={onClick}
      aria-label={`${playing ? "Pause" : "Play"} ${label}`}
      aria-pressed={playing}
      className={`relative grid shrink-0 place-items-center rounded-full transition-colors duration-200 ${tones}`}
      style={{ width: px, height: px }}
      whileHover={{ y: -1.5, scale: 1.04 }}
      whileTap={{ scale: 0.92 }}
      transition={{ type: "spring", stiffness: 520, damping: 26 }}
    >
      {ring ? (
        <svg className="pointer-events-none absolute -inset-[4px]" viewBox="0 0 100 100" aria-hidden="true">
          <circle cx="50" cy="50" r="47" fill="none" stroke="currentColor" strokeOpacity="0.12" strokeWidth="3" className="text-ink" />
          <motion.circle
            cx="50"
            cy="50"
            r="47"
            fill="none"
            stroke="#f58646"
            strokeWidth="3"
            strokeLinecap="round"
            transform="rotate(-90 50 50)"
            initial={false}
            animate={{ pathLength: progress }}
            transition={{ duration: 0.25, ease: "linear" }}
          />
        </svg>
      ) : null}
      <AnimatePresence mode="popLayout" initial={false}>
        {playing ? (
          <motion.svg
            key="pause"
            width={icon}
            height={icon}
            viewBox="0 0 24 24"
            initial={{ scale: 0.4, opacity: 0, rotate: -40 }}
            animate={{ scale: 1, opacity: 1, rotate: 0 }}
            exit={{ scale: 0.4, opacity: 0, rotate: 40 }}
            transition={{ duration: 0.18, ease: [0.22, 1, 0.36, 1] }}
            aria-hidden="true"
          >
            <rect x="6" y="5" width="4.2" height="14" rx="1.4" fill="currentColor" />
            <rect x="13.8" y="5" width="4.2" height="14" rx="1.4" fill="currentColor" />
          </motion.svg>
        ) : (
          <motion.svg
            key="play"
            width={icon}
            height={icon}
            viewBox="0 0 24 24"
            initial={{ scale: 0.4, opacity: 0, rotate: 40 }}
            animate={{ scale: 1, opacity: 1, rotate: 0 }}
            exit={{ scale: 0.4, opacity: 0, rotate: -40 }}
            transition={{ duration: 0.18, ease: [0.22, 1, 0.36, 1] }}
            style={{ marginLeft: icon * 0.12 }}
            aria-hidden="true"
          >
            <path d="M8 5.2c-.7-.4-1.5.1-1.5.9v11.8c0 .8.8 1.3 1.5.9l9.6-5.9c.6-.4.6-1.3 0-1.7Z" fill="currentColor" />
          </motion.svg>
        )}
      </AnimatePresence>
    </motion.button>
  )
}

export function SkipButton({ seconds, onClick, compact = false }: { seconds: number; onClick: () => void; compact?: boolean }) {
  const back = seconds < 0
  return (
    <motion.button
      type="button"
      onClick={onClick}
      aria-label={`${back ? "Back" : "Forward"} ${Math.abs(seconds)} seconds`}
      className={`grid place-items-center rounded-full text-ink transition-colors hover:bg-ink/5 ${compact ? "size-10" : "size-12"}`}
      whileTap={{ scale: 0.88 }}
      transition={{ type: "spring", stiffness: 500, damping: 24 }}
    >
      <svg width={compact ? 30 : 34} height={compact ? 30 : 34} viewBox="0 0 34 34" fill="none" aria-hidden="true">
        {/* open ring with an arrowhead; mirrored for forward */}
        <g transform={back ? undefined : "translate(34 0) scale(-1 1)"} stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round">
          <path d="M10.6 8.1A12.4 12.4 0 1 1 5 18.2" />
          <path d="M11.2 3.6 9.6 8.3l4.9 1.4" />
        </g>
        <text
          x="17"
          y="21.6"
          textAnchor="middle"
          fontSize="10.5"
          fontWeight="700"
          fill="currentColor"
          style={{ fontFamily: "var(--font-sans, 'DM Sans'), sans-serif", fontVariantNumeric: "tabular-nums" }}
        >
          {Math.abs(seconds)}
        </text>
      </svg>
    </motion.button>
  )
}

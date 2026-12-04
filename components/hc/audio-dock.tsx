"use client"

import React from "react"
import Link from "next/link"
import { AnimatePresence, motion } from "motion/react"
import { createContext, useCallback, useContext, useEffect, useRef, useState } from "react"
import { PlayButton } from "@/components/hc/play-button"
import { formatTime } from "@/components/hc/episode-data"

/**
 * One audio element for list and home playback, with a floating mini player.
 * Episode pages own their own <audio>; both sides announce "hc:play" so only one plays.
 */
interface DockTrack {
  id: string
  title: string
  src: string
  href: string
}

interface DockState {
  track: DockTrack | null
  playing: boolean
  time: number
  duration: number
  toggle: (track: DockTrack) => void
}

const DockContext = createContext<DockState | null>(null)

export function useDock(): DockState {
  const value = useContext(DockContext)
  if (!value) throw new Error("useDock must be used inside AudioDockProvider")
  return value
}

export function announcePlay(source: string) {
  window.dispatchEvent(new CustomEvent("hc:play", { detail: source }))
}

export function AudioDockProvider({ children }: { children: React.ReactNode }) {
  const audio = useRef<HTMLAudioElement | null>(null)
  const [track, setTrack] = useState<DockTrack | null>(null)
  const [playing, setPlaying] = useState(false)
  const [time, setTime] = useState(0)
  const [duration, setDuration] = useState(0)

  useEffect(() => {
    const element = new Audio()
    element.preload = "none"
    audio.current = element
    const onTime = () => setTime(element.currentTime)
    const onMeta = () => setDuration(Number.isFinite(element.duration) ? element.duration : 0)
    const onPlay = () => setPlaying(true)
    const onPause = () => setPlaying(false)
    element.addEventListener("timeupdate", onTime)
    element.addEventListener("loadedmetadata", onMeta)
    element.addEventListener("play", onPlay)
    element.addEventListener("pause", onPause)
    element.addEventListener("ended", onPause)
    const onOther = (event: Event) => {
      if ((event as CustomEvent<string>).detail !== "dock") element.pause()
    }
    window.addEventListener("hc:play", onOther)
    return () => {
      element.pause()
      window.removeEventListener("hc:play", onOther)
    }
  }, [])

  const toggle = useCallback(
    (next: DockTrack) => {
      const element = audio.current
      if (!element) return
      if (track?.id === next.id) {
        if (element.paused) {
          announcePlay("dock")
          void element.play().catch(() => setPlaying(false))
        } else element.pause()
        return
      }
      element.src = next.src
      setTrack(next)
      setTime(0)
      setDuration(0)
      announcePlay("dock")
      void element.play().catch(() => setPlaying(false))
    },
    [track],
  )

  return (
    <DockContext.Provider value={{ track, playing, time, duration, toggle }}>
      {children}
      <AnimatePresence>
        {track ? (
          <motion.div
            key="dock"
            initial={{ y: 90, opacity: 0 }}
            animate={{ y: 0, opacity: 1 }}
            exit={{ y: 90, opacity: 0 }}
            transition={{ type: "spring", stiffness: 380, damping: 32 }}
            className="fixed inset-x-0 bottom-4 z-40 mx-auto flex w-[min(640px,calc(100%-24px))] items-center gap-4 overflow-hidden rounded-2xl bg-ink px-4 py-3 text-paper shadow-[0_18px_50px_-12px_rgba(34,34,31,0.45)]"
          >
            <PlayButton playing={playing} onClick={() => toggle(track)} label={track.title} size="sm" tone="primary" />
            <Link href={track.href} className="min-w-0 flex-1">
              <span className="hc-eyebrow block text-[9px] text-paper/55">Now playing</span>
              <span className="block truncate font-serif text-[17px] leading-tight">{track.title}</span>
            </Link>
            <span className="font-mono text-[11px] tabular-nums text-paper/70">
              {formatTime(time)} / {formatTime(duration)}
            </span>
            <button
              type="button"
              aria-label="Close player"
              onClick={() => {
                audio.current?.pause()
                setTrack(null)
              }}
              className="grid size-8 place-items-center rounded-full text-paper/60 transition-colors hover:bg-paper/10 hover:text-paper"
            >
              <svg width="12" height="12" viewBox="0 0 12 12" aria-hidden="true">
                <path d="M2 2l8 8M10 2l-8 8" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" />
              </svg>
            </button>
            <motion.span
              className="absolute inset-x-0 bottom-0 h-[2px] origin-left bg-orange"
              style={{ scaleX: duration ? time / duration : 0 }}
            />
          </motion.div>
        ) : null}
      </AnimatePresence>
    </DockContext.Provider>
  )
}

/** Play button for list rows and the home feature; drives the shared dock. */
export function DockPlayButton({
  track,
  size = "md",
  tone = "quiet",
}: {
  track: DockTrack | null
  size?: "lg" | "md" | "sm"
  tone?: "primary" | "quiet" | "ink"
}) {
  const dock = useContext(DockContext)
  if (!track) return null
  if (!dock) return <PlayButton playing={false} onClick={() => undefined} label={track.title} size={size} tone={tone} />
  const active = dock.track?.id === track.id
  return (
    <PlayButton
      playing={active && dock.playing}
      onClick={() => dock.toggle(track)}
      label={track.title}
      size={size}
      tone={tone}
      progress={active && dock.duration ? dock.time / dock.duration : undefined}
    />
  )
}

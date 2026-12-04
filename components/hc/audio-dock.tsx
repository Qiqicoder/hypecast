"use client"

import React from "react"
import Link from "next/link"
import { AnimatePresence, motion } from "motion/react"
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from "react"
import { PlayButton, SkipButton } from "@/components/hc/play-button"
import { formatTime } from "@/components/hc/episode-data"

/**
 * One audio engine for the whole site. Every control — the episode page player,
 * list play buttons and the floating mini player — is a view of this single state,
 * so they can never drift apart. It lives in the root layout, so playback keeps going
 * across page navigations.
 */
export interface Track {
  id: string
  title: string
  src: string
  href: string
  /** Chapter starts, for the mini player's subtitle. */
  chapters?: Array<{ title: string; start: number | null }>
}

interface PlayerState {
  track: Track | null
  playing: boolean
  time: number
  duration: number
  speed: number
  error: string | null
  /** Load a track (if it is not the current one) and optionally start at a time. */
  load: (track: Track, options?: { autoplay?: boolean; at?: number }) => void
  toggle: (track?: Track) => void
  seek: (seconds: number) => void
  skip: (delta: number) => void
  setSpeed: (speed: number) => void
  close: () => void
  /** The episode whose full player is on screen; the mini player hides for it. */
  setPinned: (id: string | null) => void
}

const PlayerContext = createContext<PlayerState | null>(null)

export function usePlayer(): PlayerState | null {
  return useContext(PlayerContext)
}

/** @deprecated kept for older imports; use usePlayer. */
export const useDock = usePlayer

export function AudioDockProvider({ children }: { children: React.ReactNode }) {
  const audio = useRef<HTMLAudioElement | null>(null)
  const pendingSeek = useRef<number | null>(null)
  const [track, setTrack] = useState<Track | null>(null)
  const [playing, setPlaying] = useState(false)
  const [time, setTime] = useState(0)
  const [duration, setDuration] = useState(0)
  const [speed, setSpeedState] = useState(1)
  const [error, setError] = useState<string | null>(null)
  const [pinned, setPinned] = useState<string | null>(null)

  useEffect(() => {
    const element = new Audio()
    element.preload = "metadata"
    audio.current = element
    try {
      const saved = Number(window.localStorage.getItem("hc-speed"))
      if ([1, 1.25, 1.5, 2].includes(saved)) setSpeedState(saved)
    } catch {}
    const onMeta = () => {
      if (Number.isFinite(element.duration) && element.duration > 0) setDuration(element.duration)
      if (pendingSeek.current != null) {
        element.currentTime = pendingSeek.current
        setTime(pendingSeek.current)
        pendingSeek.current = null
      }
    }
    const onTime = () => setTime(element.currentTime)
    const onPlay = () => setPlaying(true)
    const onPause = () => setPlaying(false)
    const onError = () => {
      setPlaying(false)
      setError("Couldn't load the audio.")
    }
    element.addEventListener("loadedmetadata", onMeta)
    element.addEventListener("durationchange", onMeta)
    element.addEventListener("timeupdate", onTime)
    element.addEventListener("play", onPlay)
    element.addEventListener("pause", onPause)
    element.addEventListener("ended", onPause)
    element.addEventListener("error", onError)
    return () => element.pause()
  }, [])

  // Smooth clock while playing (timeupdate alone is ~4 Hz).
  useEffect(() => {
    if (!playing) return
    let frame = 0
    const tick = () => {
      if (audio.current) setTime(audio.current.currentTime)
      frame = requestAnimationFrame(tick)
    }
    frame = requestAnimationFrame(tick)
    return () => cancelAnimationFrame(frame)
  }, [playing])

  useEffect(() => {
    if (audio.current) audio.current.playbackRate = speed
  }, [speed, track])

  const start = useCallback(() => {
    const element = audio.current
    if (!element) return
    element.playbackRate = speed
    void element.play().catch(() => setPlaying(false))
  }, [speed])

  const load = useCallback(
    (next: Track, options: { autoplay?: boolean; at?: number } = {}) => {
      const element = audio.current
      if (!element) return
      if (track?.id !== next.id) {
        setTrack(next)
        setError(null)
        setDuration(0)
        setTime(options.at ?? 0)
        pendingSeek.current = options.at ?? null
        element.src = next.src
        element.load()
      } else {
        // Same episode: keep playing, but pick up richer details (chapters, page link).
        setTrack((current) => (current ? { ...current, ...next } : next))
        if (options.at != null) {
          element.currentTime = options.at
          setTime(options.at)
        }
      }
      if (options.autoplay) start()
    },
    [track, start],
  )

  const toggle = useCallback(
    (next?: Track) => {
      const element = audio.current
      if (!element) return
      if (next && next.id !== track?.id) return load(next, { autoplay: true })
      if (!track) return
      if (element.paused) start()
      else element.pause()
    },
    [track, load, start],
  )

  const seek = useCallback(
    (seconds: number) => {
      const element = audio.current
      if (!element || !track) return
      const limit = duration || element.duration || seconds
      const value = Math.max(0, Math.min(limit, seconds))
      element.currentTime = value
      setTime(value)
    },
    [duration, track],
  )

  const skip = useCallback((delta: number) => seek((audio.current?.currentTime ?? 0) + delta), [seek])

  const setSpeed = useCallback((value: number) => {
    setSpeedState(value)
    try {
      window.localStorage.setItem("hc-speed", String(value))
    } catch {}
  }, [])

  const close = useCallback(() => {
    audio.current?.pause()
    setTrack(null)
    setTime(0)
    setDuration(0)
  }, [])

  // Space toggles anywhere on the site while something is loaded.
  useEffect(() => {
    if (!track) return
    const onKey = (event: KeyboardEvent) => {
      const target = event.target as HTMLElement
      if (target.closest("input, textarea, [contenteditable=true], button, a, [role=slider]")) return
      if (event.key === " ") {
        event.preventDefault()
        toggle()
      }
    }
    window.addEventListener("keydown", onKey)
    return () => window.removeEventListener("keydown", onKey)
  }, [track, toggle])

  const value = useMemo<PlayerState>(
    () => ({ track, playing, time, duration, speed, error, load, toggle, seek, skip, setSpeed, close, setPinned }),
    [track, playing, time, duration, speed, error, load, toggle, seek, skip, setSpeed, close],
  )

  return (
    <PlayerContext.Provider value={value}>
      {children}
      {track && pinned !== track.id ? <div aria-hidden="true" className="h-24" /> : null}
      <MiniPlayer state={value} hidden={!track || pinned === track.id} />
    </PlayerContext.Provider>
  )
}

/** Floating player: title, chapter, −15 / play / +30, a draggable progress bar, close. */
function MiniPlayer({ state, hidden }: { state: PlayerState; hidden: boolean }) {
  const { track, playing, time, duration } = state
  const chapter = useMemo(() => {
    let title = ""
    for (const c of track?.chapters ?? []) if (c.start != null && c.start <= time + 0.05) title = c.title
    return title
  }, [track, time])

  return (
    <AnimatePresence>
      {track && !hidden ? (
        <motion.div
          key="mini"
          initial={{ y: 110, opacity: 0 }}
          animate={{ y: 0, opacity: 1 }}
          exit={{ y: 110, opacity: 0 }}
          transition={{ type: "spring", stiffness: 380, damping: 34 }}
          className="fixed inset-x-0 bottom-3 z-40 mx-auto w-[min(760px,calc(100%-20px))] overflow-hidden rounded-[22px] bg-white/95 text-ink shadow-[0_24px_60px_-20px_rgba(34,34,31,0.45)] ring-1 ring-ink/10 backdrop-blur-xl"
          role="region"
          aria-label="Now playing"
        >
          <MiniScrubber time={time} duration={duration} onSeek={state.seek} />
          <div className="flex items-center gap-2 px-3 pt-1 pb-3 sm:gap-4 sm:px-4">
            <Link href={track.href} className="group min-w-0 flex-1 pl-1">
              <span className="block truncate text-[11px] text-cobalt">{chapter || "Now playing"}</span>
              <span className="block truncate font-serif text-[16px] leading-tight transition-colors group-hover:text-cobalt sm:text-[17px]">{track.title}</span>
            </Link>
            <span className="hidden font-mono text-[11px] text-ink/55 tabular-nums sm:block">
              {formatTime(time)} / {formatTime(duration)}
            </span>
            <div className="flex items-center gap-0.5">
              <SkipButton seconds={-15} onClick={() => state.skip(-15)} />
              <PlayButton playing={playing} onClick={() => state.toggle()} label={track.title} size="md" tone="primary" />
              <SkipButton seconds={30} onClick={() => state.skip(30)} />
            </div>
            <button
              type="button"
              aria-label="Close player"
              onClick={state.close}
              className="grid size-9 place-items-center rounded-full text-ink/40 transition-colors hover:bg-ink/5 hover:text-ink"
            >
              <svg width="12" height="12" viewBox="0 0 12 12" aria-hidden="true">
                <path d="M2 2l8 8M10 2l-8 8" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" />
              </svg>
            </button>
          </div>
        </motion.div>
      ) : null}
    </AnimatePresence>
  )
}

/** Thin bar along the top edge; the hit area is taller than the line so it is easy to grab. */
function MiniScrubber({ time, duration, onSeek }: { time: number; duration: number; onSeek: (s: number) => void }) {
  const ref = useRef<HTMLDivElement | null>(null)
  const [drag, setDrag] = useState(false)
  const [hover, setHover] = useState<number | null>(null)
  const pct = duration ? Math.min(1, time / duration) : 0
  const ratio = (x: number) => {
    const box = ref.current?.getBoundingClientRect()
    return box ? Math.max(0, Math.min(1, (x - box.left) / box.width)) : 0
  }
  return (
    <div
      ref={ref}
      role="slider"
      tabIndex={0}
      aria-label="Seek"
      aria-valuemin={0}
      aria-valuemax={Math.round(duration)}
      aria-valuenow={Math.round(time)}
      className="group relative h-4 cursor-pointer touch-none"
      onPointerDown={(event) => {
        event.currentTarget.setPointerCapture(event.pointerId)
        setDrag(true)
        onSeek(ratio(event.clientX) * duration)
      }}
      onPointerMove={(event) => {
        setHover(ratio(event.clientX))
        if (drag) onSeek(ratio(event.clientX) * duration)
      }}
      onPointerUp={() => setDrag(false)}
      onPointerLeave={() => !drag && setHover(null)}
      onKeyDown={(event) => {
        if (event.key === "ArrowRight") onSeek(time + 5)
        else if (event.key === "ArrowLeft") onSeek(time - 5)
        else return
        event.preventDefault()
      }}
    >
      <div className={`absolute inset-x-0 top-0 bg-ink/10 transition-[height] duration-150 ${drag ? "h-[6px]" : "h-[3px] group-hover:h-[6px]"}`}>
        <div className="h-full bg-[linear-gradient(90deg,#2557db,#668cf5_70%,#f58646)]" style={{ width: `${pct * 100}%` }} />
      </div>
      {hover != null && duration ? (
        <span
          className="pointer-events-none absolute top-2 -translate-x-1/2 rounded-md bg-ink px-1.5 py-0.5 font-mono text-[10px] text-paper"
          style={{ left: `${hover * 100}%` }}
        >
          {formatTime(hover * duration)}
        </span>
      ) : null}
    </div>
  )
}

/** Play button for list rows and the home feature; drives the shared player. */
export function DockPlayButton({
  track,
  size = "md",
  tone = "quiet",
}: {
  track: Track | null
  size?: "lg" | "md" | "sm"
  tone?: "primary" | "quiet" | "ink"
}) {
  const player = usePlayer()
  if (!track) return null
  if (!player) return <PlayButton playing={false} onClick={() => undefined} label={track.title} size={size} tone={tone} />
  const active = player.track?.id === track.id
  return (
    <PlayButton
      playing={active && player.playing}
      onClick={() => player.toggle(track)}
      label={track.title}
      size={size}
      tone={tone}
      progress={active && player.duration ? player.time / player.duration : undefined}
    />
  )
}

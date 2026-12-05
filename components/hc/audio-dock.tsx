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
  /** Lock-screen byline and album line. Default to "HypeCast". */
  artist?: string
  album?: string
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

const ARTWORK = [
  { src: "/icon-96.png", sizes: "96x96", type: "image/png" },
  { src: "/icon-192.png", sizes: "192x192", type: "image/png" },
  { src: "/icon-512.png", sizes: "512x512", type: "image/png" },
]
const SKIP_BACK = 15
const SKIP_FORWARD = 30

export function AudioDockProvider({ children }: { children: React.ReactNode }) {
  // One <audio> element for the life of the app. The provider sits in the root layout,
  // so it is never remounted, and src is only ever set imperatively in load().
  const audio = useRef<HTMLAudioElement | null>(null)
  const pendingSeek = useRef<number | null>(null)
  const lastPositionPush = useRef(0)
  const [track, setTrack] = useState<Track | null>(null)
  const [playing, setPlaying] = useState(false)
  const [time, setTime] = useState(0)
  const [duration, setDuration] = useState(0)
  const [speed, setSpeedState] = useState(1)
  const [error, setError] = useState<string | null>(null)
  const [pinned, setPinned] = useState<string | null>(null)

  useEffect(() => {
    try {
      const saved = Number(window.localStorage.getItem("hc-speed"))
      if ([1, 1.25, 1.5, 2].includes(saved)) setSpeedState(saved)
    } catch {}
  }, [])

  /** Lock screen / notification shade / headset position bar. */
  const pushPosition = useCallback(() => {
    const element = audio.current
    if (!element || typeof navigator === "undefined" || !("mediaSession" in navigator)) return
    const total = element.duration
    if (!Number.isFinite(total) || total <= 0) return
    try {
      navigator.mediaSession.setPositionState({
        duration: total,
        playbackRate: element.playbackRate || 1,
        position: Math.max(0, Math.min(total, element.currentTime)),
      })
    } catch {}
  }, [])

  const onMeta = useCallback(() => {
    const element = audio.current
    if (!element) return
    if (Number.isFinite(element.duration) && element.duration > 0) setDuration(element.duration)
    if (pendingSeek.current != null) {
      element.currentTime = pendingSeek.current
      setTime(pendingSeek.current)
      pendingSeek.current = null
    }
    pushPosition()
  }, [pushPosition])

  // Smooth clock while playing (timeupdate alone is ~4 Hz). ~8 Hz is plenty for a progress bar
  // and keeps the whole page from re-rendering every frame. Paused while the tab is hidden by the
  // browser anyway; audio itself is never touched here.
  useEffect(() => {
    if (!playing) return
    const id = window.setInterval(() => {
      if (audio.current) setTime(audio.current.currentTime)
    }, 120)
    return () => window.clearInterval(id)
  }, [playing])

  useEffect(() => {
    const element = audio.current
    if (!element) return
    element.defaultPlaybackRate = speed
    element.playbackRate = speed
    pushPosition()
  }, [speed, track, pushPosition])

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
        // Same episode: keep playing (never re-src), but pick up richer details (chapters, page link).
        setTrack((current) => (current ? { ...current, ...next, src: current.src } : next))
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

  // Media Session: metadata + transport actions. Handlers read the element through a ref,
  // so they are registered once and never go stale.
  const trackKey = track?.id
  useEffect(() => {
    if (typeof navigator === "undefined" || !("mediaSession" in navigator)) return
    const session = navigator.mediaSession
    if (!track) {
      session.metadata = null
      session.playbackState = "none"
      return
    }
    const origin = window.location.origin
    session.metadata = new MediaMetadata({
      title: track.title,
      artist: track.artist ?? "HypeCast",
      album: track.album ?? "HypeCast",
      artwork: ARTWORK.map((art) => ({ ...art, src: `${origin}${art.src}` })),
    })
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [trackKey, track?.title, track?.artist, track?.album])

  useEffect(() => {
    if (typeof navigator === "undefined" || !("mediaSession" in navigator)) return
    navigator.mediaSession.playbackState = track ? (playing ? "playing" : "paused") : "none"
  }, [playing, track])

  useEffect(() => {
    if (typeof navigator === "undefined" || !("mediaSession" in navigator)) return
    const session = navigator.mediaSession
    const el = () => audio.current
    const jump = (to: number) => {
      const element = el()
      if (!element) return
      const total = Number.isFinite(element.duration) ? element.duration : to
      element.currentTime = Math.max(0, Math.min(total, to))
      setTime(element.currentTime)
      pushPosition()
    }
    const handlers: Array<[MediaSessionAction, MediaSessionActionHandler | null]> = [
      ["play", () => void el()?.play().catch(() => undefined)],
      ["pause", () => el()?.pause()],
      ["seekbackward", () => jump((el()?.currentTime ?? 0) - SKIP_BACK)],
      ["seekforward", () => jump((el()?.currentTime ?? 0) + SKIP_FORWARD)],
      ["seekto", (details) => jump(details.seekTime ?? 0)],
      ["previoustrack", null],
      ["nexttrack", null],
    ]
    for (const [action, handler] of handlers) {
      try {
        session.setActionHandler(action, handler)
      } catch {}
    }
    return () => {
      for (const [action] of handlers) {
        try {
          session.setActionHandler(action, null)
        } catch {}
      }
    }
  }, [pushPosition])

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
      {/* Constant-height spacer while a track is loaded: toggling it with the mini player
          would change the document height and nudge the scroll position. */}
      {track ? <div aria-hidden="true" className="h-[calc(6.5rem+env(safe-area-inset-bottom))]" /> : null}
      <MiniPlayer state={value} hidden={!track || pinned === track.id} />
      <audio
        ref={audio}
        preload="metadata"
        playsInline
        hidden
        onLoadedMetadata={onMeta}
        onDurationChange={onMeta}
        onTimeUpdate={(event) => {
          const element = event.currentTarget
          if (!playing) setTime(element.currentTime)
          const now = Date.now()
          if (now - lastPositionPush.current > 1000) {
            lastPositionPush.current = now
            pushPosition()
          }
        }}
        onPlay={() => {
          setPlaying(true)
          pushPosition()
        }}
        onPause={() => {
          setPlaying(false)
          pushPosition()
        }}
        onEnded={() => setPlaying(false)}
        onSeeked={pushPosition}
        onRateChange={pushPosition}
        onError={() => {
          setPlaying(false)
          if (audio.current?.getAttribute("src")) setError("Couldn't load the audio.")
        }}
      />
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
          className="fixed inset-x-0 bottom-[max(0.75rem,env(safe-area-inset-bottom))] z-40 mx-auto w-[min(760px,calc(100%-20px))] overflow-hidden rounded-[22px] bg-white/95 text-ink shadow-[0_24px_60px_-20px_rgba(34,34,31,0.45)] ring-1 ring-ink/10 backdrop-blur-xl"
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
              <SkipButton compact seconds={-15} onClick={() => state.skip(-15)} />
              <PlayButton playing={playing} onClick={() => state.toggle()} label={track.title} size="md" tone="primary" />
              <SkipButton compact seconds={30} onClick={() => state.skip(30)} />
            </div>
            <button
              type="button"
              aria-label="Close player"
              onClick={state.close}
              className="grid size-9 shrink-0 place-items-center rounded-full text-ink/50 transition-colors hover:bg-ink/5 hover:text-ink"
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

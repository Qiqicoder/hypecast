"use client"

import React from "react"
import Link from "next/link"
import { AnimatePresence, LayoutGroup, motion, useReducedMotion } from "motion/react"
import { useCallback, useEffect, useMemo, useRef, useState } from "react"
import { announcePlay } from "@/components/hc/audio-dock"
import { CoverArt } from "@/components/hc/cover-art"
import { formatTime, type EpisodeData, type EpisodeLine } from "@/components/hc/episode-data"
import { PlayButton, SkipButton } from "@/components/hc/play-button"
import { sourceLabel } from "@/components/hc/source-label"

const SPEEDS = [1, 1.25, 1.5, 2]
const HOST_FILL = { sisyphus: "#f58646", fern: "#668cf5" } as const
const HOST_TINT = { sisyphus: "#fff1e8", fern: "#eef2ff" } as const

export function EpisodeView({
  episode,
  thread,
  footer,
}: {
  episode: EpisodeData
  thread?: { author: string; text: string; url: string } | null
  footer?: React.ReactNode
}) {
  const audio = useRef<HTMLAudioElement | null>(null)
  const [playing, setPlaying] = useState(false)
  const [time, setTime] = useState(0)
  const [duration, setDuration] = useState(episode.duration)
  const [speed, setSpeed] = useState(1)
  const [error, setError] = useState(false)
  const playerRef = useRef<HTMLDivElement | null>(null)
  const [playerVisible, setPlayerVisible] = useState(true)

  // Smooth clock while playing; timeupdate alone ticks ~4×/s.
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
    const onOther = (event: Event) => {
      if ((event as CustomEvent<string>).detail !== episode.id) audio.current?.pause()
    }
    window.addEventListener("hc:play", onOther)
    return () => window.removeEventListener("hc:play", onOther)
  }, [episode.id])

  useEffect(() => {
    try {
      const saved = Number(window.localStorage.getItem("hc-speed"))
      if (SPEEDS.includes(saved)) setSpeed(saved)
    } catch {}
  }, [])

  useEffect(() => {
    if (audio.current) audio.current.playbackRate = speed
  }, [speed])

  // Metadata can arrive before hydration attaches onLoadedMetadata; read it once on mount.
  useEffect(() => {
    const element = audio.current
    if (!element) return
    if (element.readyState >= 1 && Number.isFinite(element.duration) && element.duration > 0) setDuration(element.duration)
    if (element.error) setError(true)
  }, [])

  useEffect(() => {
    const node = playerRef.current
    if (!node) return
    const observer = new IntersectionObserver(([entry]) => setPlayerVisible(Boolean(entry?.isIntersecting)), { threshold: 0 })
    observer.observe(node)
    return () => observer.disconnect()
  }, [])

  const play = useCallback(() => {
    const element = audio.current
    if (!element) return
    announcePlay(episode.id)
    void element.play().catch(() => setError(true))
  }, [episode.id])

  const toggle = useCallback(() => {
    const element = audio.current
    if (!element) return
    if (element.paused) play()
    else element.pause()
  }, [play])

  const seek = useCallback(
    (seconds: number, andPlay = false) => {
      const element = audio.current
      const limit = duration || element?.duration || 0
      const next = Math.max(0, Math.min(limit || seconds, seconds))
      setTime(next)
      if (element) {
        element.currentTime = next
        if (andPlay && element.paused) play()
      }
    },
    [duration, play],
  )

  // ?t=123 deep links land on that second.
  useEffect(() => {
    const t = Number(new URLSearchParams(window.location.search).get("t"))
    if (t > 0) seek(t)
  }, [seek])

  // Space toggles, J/L skip, ←/→ nudge. Ignored while typing.
  useEffect(() => {
    if (!episode.audioUrl) return
    const onKey = (event: KeyboardEvent) => {
      const target = event.target as HTMLElement
      if (target.closest("input, textarea, [contenteditable=true]")) return
      if (event.key === " " && !target.closest("button, a, [role=slider]")) {
        event.preventDefault()
        toggle()
      } else if (event.key === "j" || event.key === "J") seek(time - 15)
      else if (event.key === "l" || event.key === "L") seek(time + 15)
    }
    window.addEventListener("keydown", onKey)
    return () => window.removeEventListener("keydown", onKey)
  }, [episode.audioUrl, seek, time, toggle])

  // Estimated timing is stretched to the real audio length once metadata arrives.
  const view = useMemo<EpisodeData>(() => {
    if (!episode.timingEstimated || !duration) return episode
    const end = episode.segments.reduce((max, segment) => Math.max(max, segment.end), 0)
    if (!end || Math.abs(end - duration) < 0.5) return episode
    const k = duration / end
    return {
      ...episode,
      lines: episode.lines.map((line) => ({ ...line, start: line.start != null ? line.start * k : null, end: line.end != null ? line.end * k : null })),
      segments: episode.segments.map((segment) => ({ ...segment, start: segment.start * k, end: segment.end * k })),
    }
  }, [episode, duration])

  const activeLine = useMemo(() => {
    let index = -1
    view.lines.forEach((line, i) => {
      if (line.start != null && line.start <= time + 0.05) index = i
    })
    return index
  }, [view.lines, time])

  const activeChapter = useMemo(() => {
    let index = 0
    episode.chapters.forEach((chapter, i) => {
      if (chapter.start != null && chapter.start <= time + 0.05) index = i
    })
    return index
  }, [episode.chapters, time])

  const cycleSpeed = () => {
    const next = SPEEDS[(SPEEDS.indexOf(speed) + 1) % SPEEDS.length]!
    setSpeed(next)
    try {
      window.localStorage.setItem("hc-speed", String(next))
    } catch {}
  }

  const hasAudio = Boolean(episode.audioUrl) && !episode.transcriptOnly && !error
  const total = duration || episode.duration

  return (
    <main className="mx-auto w-full max-w-[1240px] px-5 pt-8 pb-24 md:px-10 md:pt-12">
      {episode.audioUrl ? (
        <audio
          ref={audio}
          src={episode.audioUrl}
          preload="metadata"
          onLoadedMetadata={(event) => {
            const d = event.currentTarget.duration
            if (Number.isFinite(d) && d > 0) setDuration(d)
            event.currentTarget.playbackRate = speed
          }}
          onTimeUpdate={(event) => setTime(event.currentTarget.currentTime)}
          onPlay={() => setPlaying(true)}
          onPause={() => setPlaying(false)}
          onEnded={() => setPlaying(false)}
          onError={() => setError(true)}
        />
      ) : null}

      <Link href="/" className="group inline-flex items-center gap-2 text-[13px] text-muted-foreground transition-colors hover:text-ink">
        <span className="inline-block transition-transform duration-200 group-hover:-translate-x-1">←</span> Daily episodes
      </Link>

      <header className="mt-6 flex flex-wrap items-end justify-between gap-6">
        <div className="min-w-0">
          <motion.p className="hc-eyebrow" initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={{ duration: 0.4 }}>
            {episode.eyebrow}
          </motion.p>
          <RevealTitle text={episode.title} className="hc-display mt-4 max-w-[17ch] text-[clamp(46px,7vw,104px)]" />
        </div>
      </header>

      <section className="mt-10 grid items-start gap-10 md:grid-cols-[minmax(240px,0.8fr)_minmax(0,1.2fr)] md:gap-16">
        <TiltCover className="order-2 mx-auto w-full max-w-[320px] md:order-none md:max-w-none">
          <CoverArt title={episode.coverTitle} theme={episode.theme} art={episode.art} label={episode.kind === "take" ? "HYPECAST TAKE" : "HYPECAST DAILY"} />
        </TiltCover>

        <div className="order-1 min-w-0 md:order-none md:pt-4">
          {episode.dek ? <p className="max-w-[46ch] text-[18px] leading-relaxed text-ink/85">{episode.dek}</p> : null}
          <div className="mt-6 flex items-center gap-3 text-[13px] text-muted-foreground">
            With
            <HostChip host="sisyphus" />
            <span>&amp;</span>
            <HostChip host="fern" />
          </div>

          <div ref={playerRef} className="mt-8">
            {hasAudio ? (
              <>
                <div className="flex items-center justify-between gap-4">
                  <div className="flex items-center gap-3">
                    <SkipButton seconds={-15} onClick={() => seek(time - 15)} />
                    <PlayButton playing={playing} onClick={toggle} label={episode.title} size="lg" tone="primary" />
                    <SkipButton seconds={15} onClick={() => seek(time + 15)} />
                  </div>
                  <motion.button
                    type="button"
                    onClick={cycleSpeed}
                    whileTap={{ scale: 0.92 }}
                    aria-label={`Playback speed ${speed}×`}
                    className="relative h-9 min-w-14 overflow-hidden rounded-full px-3 text-[13px] font-medium ring-1 ring-line transition-colors hover:bg-ink/[0.04]"
                  >
                    <AnimatePresence mode="popLayout" initial={false}>
                      <motion.span
                        key={speed}
                        className="inline-block tabular-nums"
                        initial={{ y: 14, opacity: 0 }}
                        animate={{ y: 0, opacity: 1 }}
                        exit={{ y: -14, opacity: 0 }}
                        transition={{ duration: 0.18 }}
                      >
                        {speed}×
                      </motion.span>
                    </AnimatePresence>
                  </motion.button>
                </div>
                <Scrubber episode={view} time={time} duration={total} onSeek={(s) => seek(s)} />
                {episode.timingEstimated ? (
                  <p className="mt-3 text-[11px] text-muted-foreground">Speaker colors and line timing are approximate for this episode.</p>
                ) : null}
              </>
            ) : (
              <motion.div
                initial={{ opacity: 0, y: 8 }}
                animate={{ opacity: 1, y: 0 }}
                className="rounded-2xl bg-acid/30 px-6 py-5 ring-1 ring-ink/10"
              >
                <p className="hc-display text-[28px]">
                  The words are <em>here.</em>
                </p>
                <p className="mt-2 text-[14px] text-muted-foreground">
                  {error ? "Couldn't load the audio. Try again, or read the transcript." : "Audio isn't available for this one. The transcript is below."}
                </p>
              </motion.div>
            )}
          </div>

          {episode.chapters.length > 1 ? (
            <div className="mt-7 flex flex-wrap gap-2">
              {episode.chapters.slice(1, -1).map((chapter) => (
                <motion.button
                  key={chapter.id}
                  type="button"
                  whileHover={{ y: -2 }}
                  whileTap={{ scale: 0.96 }}
                  onClick={() => chapter.start != null && seek(chapter.start, true)}
                  className="rounded-full px-3.5 py-2 text-[12px] ring-1 ring-line transition-colors hover:bg-acid/60 hover:ring-ink/20"
                >
                  {chapter.title}
                </motion.button>
              ))}
            </div>
          ) : null}

          {thread ? (
            <a
              href={thread.url}
              target="_blank"
              rel="noreferrer"
              className="group mt-8 flex items-center gap-4 rounded-2xl bg-white p-4 ring-1 ring-line transition-shadow hover:shadow-[0_8px_30px_-12px_rgba(34,34,31,0.25)]"
            >
              <span className="grid size-10 shrink-0 place-items-center rounded-full bg-ink text-paper">𝕏</span>
              <span className="min-w-0">
                <span className="hc-eyebrow block text-[10px] text-muted-foreground">Thread by @{thread.author}</span>
                <span className="mt-1 block truncate text-[14px]">{thread.text}</span>
              </span>
              <span className="ml-auto text-[18px] transition-transform duration-200 group-hover:translate-x-1 group-hover:-translate-y-1">↗</span>
            </a>
          ) : null}
        </div>
      </section>

      <section className="mt-16 grid gap-12 border-t border-line pt-10 md:grid-cols-[minmax(240px,0.8fr)_minmax(0,1.2fr)] md:gap-16">
        {view.chapters.length ? (
          <Chapters episode={view} active={activeChapter} onSeek={(s) => seek(s, true)} />
        ) : (
          <div className="hidden md:block">
            <h2 className="hc-display text-[38px]">
              Both sides, <em>briefly.</em>
            </h2>
            <p className="mt-4 max-w-[34ch] text-[14px] leading-relaxed text-muted-foreground">
              Sisyphus covers what&apos;s actually new. Fern tells the story and asks the clarifying question. Every claim links back to its post.
            </p>
          </div>
        )}
        <Transcript episode={view} active={activeLine} onSeek={(s) => seek(s, true)} canSeek={hasAudio} />
      </section>

      {footer}

      <AnimatePresence>
        {hasAudio && !playerVisible && (playing || time > 0) ? (
          <motion.div
            initial={{ y: 80, opacity: 0 }}
            animate={{ y: 0, opacity: 1 }}
            exit={{ y: 80, opacity: 0 }}
            transition={{ type: "spring", stiffness: 380, damping: 32 }}
            className="fixed inset-x-0 bottom-4 z-30 mx-auto flex w-[min(640px,calc(100%-24px))] items-center gap-4 overflow-hidden rounded-2xl bg-ink px-4 py-3 text-paper shadow-[0_18px_50px_-12px_rgba(34,34,31,0.45)]"
          >
            <PlayButton playing={playing} onClick={toggle} label={episode.title} size="sm" tone="primary" />
            <span className="min-w-0 flex-1">
              <span className="hc-eyebrow block text-[9px] text-paper/55">{episode.chapters[activeChapter]?.title ?? "Now playing"}</span>
              <span className="block truncate font-serif text-[17px] leading-tight">{episode.title}</span>
            </span>
            <span className="font-mono text-[11px] tabular-nums text-paper/70">
              {formatTime(time)} / {formatTime(total)}
            </span>
            <motion.span className="absolute inset-x-0 bottom-0 h-[2px] origin-left bg-orange" style={{ scaleX: total ? time / total : 0 }} />
          </motion.div>
        ) : null}
      </AnimatePresence>
    </main>
  )
}

function RevealTitle({ text, className }: { text: string; className: string }) {
  const reduce = useReducedMotion()
  const words = text.split(/\s+/)
  return (
    <h1 className={className}>
      {words.map((word, index) => {
        const last = index === words.length - 1
        return (
          <span key={`${word}-${index}`} className="inline-block overflow-hidden pb-[0.08em] align-bottom">
            <motion.span
              className="inline-block"
              initial={reduce ? false : { y: "105%" }}
              animate={{ y: 0 }}
              transition={{ duration: 0.75, delay: 0.06 * index, ease: [0.22, 1, 0.36, 1] }}
            >
              {last ? <em>{word}</em> : word}
              {last ? null : " "}
            </motion.span>
          </span>
        )
      })}
    </h1>
  )
}

/** Cover with a paper-block shadow that drifts and a gentle tilt toward the pointer. */
export function TiltCover({ children, className = "" }: { children: React.ReactNode; className?: string }) {
  const reduce = useReducedMotion()
  const [tilt, setTilt] = useState({ x: 0, y: 0 })
  return (
    <div
      className={`relative ${className}`}
      onPointerMove={(event) => {
        if (reduce || event.pointerType !== "mouse") return
        const box = event.currentTarget.getBoundingClientRect()
        setTilt({ x: (event.clientX - box.left) / box.width - 0.5, y: (event.clientY - box.top) / box.height - 0.5 })
      }}
      onPointerLeave={() => setTilt({ x: 0, y: 0 })}
      style={{ perspective: 900 }}
    >
      <motion.div
        aria-hidden="true"
        className="absolute inset-0 bg-blue"
        initial={{ rotate: 0, x: 0, y: 0 }}
        animate={reduce ? { rotate: 4 } : { rotate: [4, 1.5, 4], x: [10, 4, 10], y: [10, 2, 10] }}
        transition={{ duration: 9, repeat: Infinity, ease: "easeInOut" }}
      />
      <motion.div
        className="relative shadow-[0_24px_50px_-20px_rgba(34,34,31,0.35)]"
        initial={reduce ? false : { opacity: 0, y: 24, rotate: -3 }}
        animate={{ opacity: 1, y: 0, rotate: -2 + tilt.x * 2, rotateX: -tilt.y * 6, rotateY: tilt.x * 8 }}
        transition={{ type: "spring", stiffness: 120, damping: 16 }}
      >
        {children}
      </motion.div>
    </div>
  )
}

function HostChip({ host }: { host: "sisyphus" | "fern" }) {
  return (
    <span className="inline-flex items-center gap-1.5">
      <span className="size-2 rounded-full" style={{ background: HOST_FILL[host] }} />
      <span className={`font-serif text-[19px] ${host === "sisyphus" ? "text-sisyphus" : "text-fern"}`}>
        {host === "sisyphus" ? "Sisyphus" : "Fern"}
      </span>
    </span>
  )
}

function Scrubber({
  episode,
  time,
  duration,
  onSeek,
}: {
  episode: EpisodeData
  time: number
  duration: number
  onSeek: (seconds: number) => void
}) {
  const track = useRef<HTMLDivElement | null>(null)
  const [hover, setHover] = useState<number | null>(null)
  const [dragging, setDragging] = useState(false)
  const pct = duration ? Math.min(1, time / duration) : 0

  const ratioAt = (clientX: number) => {
    const box = track.current?.getBoundingClientRect()
    if (!box) return 0
    return Math.max(0, Math.min(1, (clientX - box.left) / box.width))
  }

  const hoverInfo = (ratio: number) => {
    const seconds = ratio * duration
    let chapter = episode.chapters[0]?.title ?? ""
    for (const c of episode.chapters) if (c.start != null && c.start <= seconds) chapter = c.title
    const segment = episode.segments.find((s) => s.start <= seconds && s.end > seconds)
    const who = segment?.kind === "music" ? "Music" : segment?.host === "sisyphus" ? "Sisyphus" : segment?.host === "fern" ? "Fern" : ""
    return { seconds, chapter, who }
  }

  const info = hover != null ? hoverInfo(hover) : null

  return (
    <div className="mt-7">
      <div
        ref={track}
        role="slider"
        tabIndex={0}
        aria-label="Seek"
        aria-valuemin={0}
        aria-valuemax={Math.round(duration)}
        aria-valuenow={Math.round(time)}
        aria-valuetext={`${formatTime(time)} of ${formatTime(duration)}`}
        data-dragging={dragging}
        className="hc-scrub relative h-7 cursor-pointer touch-none select-none"
        onPointerDown={(event) => {
          event.currentTarget.setPointerCapture(event.pointerId)
          setDragging(true)
          onSeek(ratioAt(event.clientX) * duration)
        }}
        onPointerMove={(event) => {
          const ratio = ratioAt(event.clientX)
          setHover(ratio)
          if (dragging) onSeek(ratio * duration)
        }}
        onPointerUp={() => setDragging(false)}
        onPointerLeave={() => !dragging && setHover(null)}
        onKeyDown={(event) => {
          if (event.key === "ArrowRight") onSeek(time + 5)
          else if (event.key === "ArrowLeft") onSeek(time - 5)
          else if (event.key === "Home") onSeek(0)
          else if (event.key === "End") onSeek(duration)
          else return
          event.preventDefault()
        }}
      >
        <div className="absolute inset-x-0 top-1/2 h-[6px] -translate-y-1/2 overflow-hidden rounded-full bg-[#e8e7e0]">
          {/* Unplayed speaker map, faint */}
          <SegmentLayer episode={episode} duration={duration} opacity={0.28} />
          {/* Played portion, full color */}
          <div className="absolute inset-0" style={{ clipPath: `inset(0 ${100 - pct * 100}% 0 0)` }}>
            <SegmentLayer episode={episode} duration={duration} opacity={1} />
          </div>
        </div>
        {episode.chapters.map((chapter) =>
          chapter.start != null && chapter.start > 0 && duration ? (
            <span
              key={chapter.id}
              className="absolute top-1/2 size-[9px] -translate-x-1/2 -translate-y-1/2 rounded-full border-[1.5px] border-ink bg-paper"
              style={{ left: `${(chapter.start / duration) * 100}%` }}
              aria-hidden="true"
            />
          ) : null,
        )}
        <span
          className="hc-scrub-thumb absolute top-1/2 size-[15px] -translate-x-1/2 -translate-y-1/2 rounded-full bg-ink ring-[3px] ring-paper"
          style={{ left: `${pct * 100}%` }}
          aria-hidden="true"
        />
        <AnimatePresence>
          {info ? (
            <motion.div
              key="tip"
              initial={{ opacity: 0, y: 4 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: 4 }}
              transition={{ duration: 0.14 }}
              className="pointer-events-none absolute bottom-full mb-2 -translate-x-1/2 rounded-lg bg-ink px-2.5 py-1.5 text-[11px] whitespace-nowrap text-paper shadow-lg"
              style={{ left: `${(hover ?? 0) * 100}%` }}
            >
              <span className="font-mono tabular-nums">{formatTime(info.seconds)}</span>
              {info.chapter ? <span className="text-paper/60"> · {info.chapter}</span> : null}
              {info.who ? <span className={info.who === "Sisyphus" ? "text-orange" : info.who === "Fern" ? "text-blue" : "text-paper/60"}> · {info.who}</span> : null}
            </motion.div>
          ) : null}
        </AnimatePresence>
      </div>
      <div className="mt-1.5 flex justify-between font-mono text-[12px] tabular-nums text-muted-foreground">
        <span>{formatTime(time)}</span>
        <span>{formatTime(duration)}</span>
      </div>
    </div>
  )
}

function SegmentLayer({ episode, duration, opacity }: { episode: EpisodeData; duration: number; opacity: number }) {
  if (!duration) return null
  return (
    <>
      {episode.segments.map((segment, index) => (
        <span
          key={index}
          className="absolute inset-y-0"
          style={{
            left: `${(segment.start / duration) * 100}%`,
            width: `${(Math.max(0, segment.end - segment.start) / duration) * 100}%`,
            background: segment.kind === "music" || !segment.host ? "#b9bab2" : HOST_FILL[segment.host],
            opacity,
          }}
        />
      ))}
    </>
  )
}

function Chapters({ episode, active, onSeek }: { episode: EpisodeData; active: number; onSeek: (s: number) => void }) {
  if (!episode.chapters.length) return <div />
  return (
    <div>
      <h2 className="hc-display text-[38px]">
        In this <em>conversation.</em>
      </h2>
      <LayoutGroup id={`chapters-${episode.id}`}>
        <ol className="mt-6">
          {episode.chapters.map((chapter, index) => {
            const isActive = index === active
            return (
              <li key={chapter.id} className="relative border-b border-line">
                {isActive ? (
                  <motion.span
                    layoutId="chapter-active"
                    className="absolute inset-0 -mx-3 rounded-xl bg-blue/10"
                    transition={{ type: "spring", stiffness: 400, damping: 34 }}
                  />
                ) : null}
                <button
                  type="button"
                  disabled={chapter.start == null}
                  onClick={() => chapter.start != null && onSeek(chapter.start)}
                  className="group relative grid w-full grid-cols-[34px_1fr_auto] items-center gap-3 py-4 text-left"
                >
                  <span className={`font-mono text-[11px] ${isActive ? "text-cobalt" : "text-muted-foreground"}`}>{String(index + 1).padStart(2, "0")}</span>
                  <span className="font-serif text-[21px] leading-tight transition-transform duration-200 group-hover:translate-x-1">{chapter.title}</span>
                  <span className={`font-mono text-[12px] tabular-nums ${isActive ? "text-cobalt" : "text-muted-foreground"}`}>
                    {chapter.start != null ? formatTime(chapter.start) : "—"}
                  </span>
                </button>
              </li>
            )
          })}
        </ol>
      </LayoutGroup>
    </div>
  )
}

function Transcript({
  episode,
  active,
  onSeek,
  canSeek,
}: {
  episode: EpisodeData
  active: number
  onSeek: (s: number) => void
  canSeek: boolean
}) {
  const [tab, setTab] = useState<"transcript" | "sources">("transcript")
  const box = useRef<HTMLDivElement | null>(null)
  const [follow, setFollow] = useState(true)
  const programmatic = useRef(false)

  useEffect(() => {
    if (!follow || tab !== "transcript" || active < 0) return
    const container = box.current
    const node = container?.querySelector<HTMLElement>(`[data-line="${active}"]`)
    if (!container || !node) return
    programmatic.current = true
    container.scrollTo({ top: node.offsetTop - container.clientHeight / 3, behavior: "smooth" })
    const timer = window.setTimeout(() => (programmatic.current = false), 600)
    return () => window.clearTimeout(timer)
  }, [active, follow, tab])

  return (
    <div className="min-w-0">
      <div className="flex items-end gap-8 border-b border-line" role="tablist" aria-label="Episode details">
        {(["transcript", "sources"] as const).map((id) => (
          <button
            key={id}
            role="tab"
            aria-selected={tab === id}
            type="button"
            onClick={() => setTab(id)}
            className={`relative pb-3 font-serif text-[30px] tracking-[-0.03em] transition-colors ${tab === id ? "text-ink" : "text-muted-foreground hover:text-ink/70"}`}
          >
            {id === "transcript" ? "Transcript" : "Sources"}
            {tab === id ? <motion.span layoutId={`tab-${episode.id}`} className="absolute inset-x-0 -bottom-px h-[2px] bg-ink" /> : null}
          </button>
        ))}
      </div>
      <AnimatePresence mode="wait" initial={false}>
        {tab === "transcript" ? (
          <motion.div
            key="t"
            initial={{ opacity: 0, y: 8 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -8 }}
            transition={{ duration: 0.2 }}
            className="relative"
          >
            <div
              ref={box}
              onScroll={() => {
                if (!programmatic.current) setFollow(false)
              }}
              className="relative max-h-[560px] overflow-y-auto pt-3 pr-2 pb-10 [scrollbar-width:thin] [mask-image:linear-gradient(to_bottom,transparent,black_24px,black_calc(100%-48px),transparent)]"
            >
              {episode.lines.map((line, index) => (
                <TranscriptLine key={index} line={line} index={index} active={index === active} onSeek={onSeek} canSeek={canSeek} />
              ))}
            </div>
            <AnimatePresence>
              {!follow && active >= 0 ? (
                <motion.button
                  type="button"
                  initial={{ opacity: 0, y: 10 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0, y: 10 }}
                  onClick={() => setFollow(true)}
                  className="absolute bottom-4 left-1/2 -translate-x-1/2 rounded-full bg-ink px-4 py-2 text-[12px] text-paper shadow-lg"
                >
                  Jump to now ↓
                </motion.button>
              ) : null}
            </AnimatePresence>
          </motion.div>
        ) : (
          <motion.ul
            key="s"
            initial={{ opacity: 0, y: 8 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -8 }}
            transition={{ duration: 0.2 }}
          >
            {episode.sources.length ? (
              episode.sources.map((source) => (
                <li key={source.url} className="border-b border-line py-4">
                  {source.chapter ? <span className="hc-eyebrow block text-[10px] text-muted-foreground">{source.chapter}</span> : null}
                  <a
                    href={source.url}
                    target="_blank"
                    rel="noreferrer"
                    className="group mt-1 inline-flex max-w-full items-baseline gap-1.5 text-[15px] break-all underline decoration-line underline-offset-4 transition-colors hover:decoration-ink"
                  >
                    {source.label}
                    <span className="inline-block transition-transform duration-200 group-hover:translate-x-0.5 group-hover:-translate-y-0.5">↗</span>
                  </a>
                </li>
              ))
            ) : (
              <li className="py-6 text-[14px] text-muted-foreground">No sources listed for this episode.</li>
            )}
          </motion.ul>
        )}
      </AnimatePresence>
    </div>
  )
}

function TranscriptLine({
  line,
  index,
  active,
  onSeek,
  canSeek,
}: {
  line: EpisodeLine
  index: number
  active: boolean
  onSeek: (s: number) => void
  canSeek: boolean
}) {
  return (
    <motion.button
      type="button"
      data-line={index}
      disabled={!canSeek || line.start == null}
      onClick={() => line.start != null && onSeek(line.start)}
      animate={{ backgroundColor: active ? HOST_TINT[line.host] : "rgba(255,255,255,0)" }}
      transition={{ duration: 0.3 }}
      className="group relative grid w-full grid-cols-[92px_1fr] gap-4 rounded-xl px-3 py-4 text-left transition-colors enabled:hover:bg-ink/[0.03] disabled:cursor-default"
    >
      <motion.span
        aria-hidden="true"
        className="absolute top-4 bottom-4 left-0 w-[2px] origin-top rounded-full"
        style={{ background: HOST_FILL[line.host] }}
        animate={{ scaleY: active ? 1 : 0 }}
        transition={{ type: "spring", stiffness: 400, damping: 30 }}
      />
      <span>
        <span className={`block font-serif text-[18px] ${line.host === "sisyphus" ? "text-sisyphus" : "text-fern"}`}>{line.name}</span>
        {line.start != null ? <span className="mt-1 block font-mono text-[11px] text-muted-foreground tabular-nums">{formatTime(line.start)}</span> : null}
      </span>
      <span className="text-[15px] leading-[1.7] text-ink/90">
        {line.text}
        {line.sources.length ? (
          <span className="mt-2 flex flex-wrap gap-2">
            {line.sources.map((url) => (
              <a
                key={url}
                href={url}
                target="_blank"
                rel="noreferrer"
                onClick={(event) => event.stopPropagation()}
                className="text-[11px] text-muted-foreground underline decoration-line underline-offset-[3px] hover:text-ink"
              >
                ↗ {sourceLabel(url)}
              </a>
            ))}
          </span>
        ) : (
          <span className="mt-1.5 block text-[10px] tracking-[0.08em] text-muted-foreground/80 uppercase">opinion</span>
        )}
      </span>
    </motion.button>
  )
}

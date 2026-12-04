"use client"

import React from "react"
import { AnimatePresence, LayoutGroup, animate, motion, useMotionValue, useReducedMotion, useSpring } from "motion/react"
import { useCallback, useEffect, useMemo, useRef, useState } from "react"
import { announcePlay } from "@/components/hc/audio-dock"
import { CoverArt } from "@/components/hc/cover-art"
import { formatTime, type EpisodeData, type EpisodeLine } from "@/components/hc/episode-data"
import { PlayButton, SkipButton } from "@/components/hc/play-button"
import { sourceLabel } from "@/components/hc/source-label"

const SPEEDS = [1, 1.25, 1.5, 2]

/**
 * Podcast player page shared by daily episodes and takes.
 * Layout follows a podcast app: big cover, title, one vivid scrubber, then
 * speed · back 15 · play · forward 30 · share. Transcript and chapters sit below.
 */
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

  useEffect(() => {
    const t = Number(new URLSearchParams(window.location.search).get("t"))
    if (t > 0) seek(t)
  }, [seek])

  useEffect(() => {
    if (!episode.audioUrl) return
    const onKey = (event: KeyboardEvent) => {
      const target = event.target as HTMLElement
      if (target.closest("input, textarea, [contenteditable=true]")) return
      if (event.key === " " && !target.closest("button, a, [role=slider]")) {
        event.preventDefault()
        toggle()
      } else if (event.key === "j" || event.key === "J") seek(time - 15)
      else if (event.key === "l" || event.key === "L") seek(time + 30)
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
    view.chapters.forEach((chapter, i) => {
      if (chapter.start != null && chapter.start <= time + 0.05) index = i
    })
    return index
  }, [view.chapters, time])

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
    <main className="mx-auto w-full max-w-[1180px] px-5 pt-6 pb-24 md:px-10 md:pt-12">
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

      <section className="grid items-center gap-8 md:grid-cols-[minmax(280px,0.95fr)_minmax(0,1.05fr)] md:gap-16">
        <TiltCover className="mx-auto w-[78%] max-w-[460px] md:w-full">
          <CoverArt title={episode.coverTitle} theme={episode.theme} art={episode.art} label={episode.kind === "take" ? "HYPECAST TAKE" : "HYPECAST DAILY"} />
        </TiltCover>

        <div className="min-w-0 text-center md:text-left">
          <motion.h1
            className="hc-display text-[clamp(30px,4.4vw,56px)]"
            initial={{ opacity: 0, y: 14 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.6, ease: [0.22, 1, 0.36, 1] }}
          >
            {splitLast(episode.title)}
          </motion.h1>
          <p className="mt-3 text-[14px] font-medium text-cobalt">{episode.eyebrow}</p>
          {episode.dek ? <p className="mx-auto mt-4 hidden max-w-[46ch] text-[16px] leading-relaxed text-ink/70 md:mx-0 md:block">{episode.dek}</p> : null}

          <div ref={playerRef} className="mt-6 md:mt-8">
            {hasAudio ? (
              <>
                <Waveform seed={episode.id} time={time} duration={total} chapters={view.chapters} onSeek={(s) => seek(s)} playing={playing} />
                <div className="mt-2 flex justify-between font-mono text-[12px] tabular-nums text-ink/60">
                  <span>{formatTime(time)}</span>
                  <span>-{formatTime(Math.max(0, total - time))}</span>
                </div>
                <div className="mt-5 grid grid-cols-5 items-center justify-items-center">
                  <motion.button
                    type="button"
                    onClick={cycleSpeed}
                    whileTap={{ scale: 0.9 }}
                    aria-label={`Playback speed ${speed}×`}
                    className="relative h-10 w-14 overflow-hidden rounded-full text-[13px] font-semibold text-ink/80 transition-colors hover:bg-ink/5"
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
                        {speed.toFixed(speed % 1 ? 2 : 1)}×
                      </motion.span>
                    </AnimatePresence>
                  </motion.button>
                  <SkipButton seconds={-15} onClick={() => seek(time - 15)} />
                  <PlayButton playing={playing} onClick={toggle} label={episode.title} size="lg" tone="primary" />
                  <SkipButton seconds={30} onClick={() => seek(time + 30)} />
                  <ShareButton url={episode.shareUrl} title={episode.title} />
                </div>
              </>
            ) : (
              <div className="rounded-2xl bg-acid/40 px-6 py-5 text-left ring-1 ring-ink/10">
                <p className="hc-display text-[26px]">
                  The words are <em>here.</em>
                </p>
                <p className="mt-1 text-[14px] text-ink/60">
                  {error ? "Couldn't load the audio. Try again, or read the transcript." : "Audio isn't available for this one. The transcript is below."}
                </p>
              </div>
            )}
          </div>

          {view.chapters.length > 2 ? (
            <div className="mt-7 flex flex-wrap justify-center gap-2 md:justify-start">
              {view.chapters.slice(1, -1).map((chapter) => (
                <motion.button
                  key={chapter.id}
                  type="button"
                  whileHover={{ y: -2 }}
                  whileTap={{ scale: 0.96 }}
                  onClick={() => chapter.start != null && seek(chapter.start, true)}
                  className="rounded-full bg-white px-3.5 py-2 text-[12px] ring-1 ring-line transition-colors hover:bg-acid/60 hover:ring-ink/20"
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
              className="group mt-6 inline-flex max-w-full items-center gap-2 text-[13px] text-ink/60 transition-colors hover:text-ink"
            >
              <span className="truncate">Thread by @{thread.author}</span>
              <span className="transition-transform duration-200 group-hover:translate-x-0.5 group-hover:-translate-y-0.5">↗</span>
            </a>
          ) : null}
        </div>
      </section>

      <section
        className={`mt-16 grid gap-12 border-t border-line pt-10 ${view.chapters.length ? "md:grid-cols-[minmax(220px,0.7fr)_minmax(0,1.3fr)] md:gap-16" : "mx-auto max-w-[760px]"}`}
      >
        {view.chapters.length ? <Chapters episode={view} active={activeChapter} onSeek={(s) => seek(s, true)} /> : null}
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
              <span className="block truncate text-[10px] tracking-[0.12em] text-paper/55 uppercase">{view.chapters[activeChapter]?.title ?? "Now playing"}</span>
              <span className="block truncate font-serif text-[17px] leading-tight">{episode.title}</span>
            </span>
            <span className="font-mono text-[11px] tabular-nums text-paper/70">
              {formatTime(time)} / {formatTime(total)}
            </span>
            <motion.span className="absolute inset-x-0 bottom-0 h-[3px] origin-left bg-[linear-gradient(90deg,#668cf5,#f58646)]" style={{ scaleX: total ? time / total : 0 }} />
          </motion.div>
        ) : null}
      </AnimatePresence>
    </main>
  )
}

function splitLast(text: string) {
  const words = text.split(/\s+/)
  const last = words.pop()
  return (
    <>
      {words.join(" ")} <em>{last}</em>
    </>
  )
}

function ShareButton({ url, title }: { url: string | null; title: string }) {
  const [copied, setCopied] = useState(false)
  const share = async () => {
    const link = url || window.location.href
    try {
      if (navigator.share && window.matchMedia("(pointer: coarse)").matches) {
        await navigator.share({ title, url: link })
        return
      }
      await navigator.clipboard.writeText(link)
      setCopied(true)
      window.setTimeout(() => setCopied(false), 1500)
    } catch {}
  }
  return (
    <motion.button
      type="button"
      onClick={share}
      whileTap={{ scale: 0.9 }}
      aria-label="Share this episode"
      className="relative grid size-11 place-items-center rounded-full text-ink/80 transition-colors hover:bg-ink/5 hover:text-ink"
    >
      <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
        <path d="M12 15V3M7.5 7.5 12 3l4.5 4.5" />
        <path d="M5 12v6.5A2.5 2.5 0 0 0 7.5 21h9a2.5 2.5 0 0 0 2.5-2.5V12" />
      </svg>
      <AnimatePresence>
        {copied ? (
          <motion.span
            initial={{ opacity: 0, y: 4 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0 }}
            className="absolute -top-8 rounded-md bg-ink px-2 py-1 text-[11px] whitespace-nowrap text-paper"
          >
            Link copied
          </motion.span>
        ) : null}
      </AnimatePresence>
    </motion.button>
  )
}

/**
 * Cover with depth. Pointer position feeds --mx/--my (−0.5…0.5, spring-smoothed);
 * CoverArt layers read them for parallax and a moving glare. With no pointer the
 * cover drifts on its own so it never sits still.
 */
export function TiltCover({ children, className = "" }: { children: React.ReactNode; className?: string }) {
  const reduce = useReducedMotion()
  const mx = useMotionValue(0)
  const my = useMotionValue(0)
  const sx = useSpring(mx, { stiffness: 120, damping: 18, mass: 0.6 })
  const sy = useSpring(my, { stiffness: 120, damping: 18, mass: 0.6 })
  const hover = useMotionValue(0)
  const shine = useSpring(hover, { stiffness: 140, damping: 20 })
  const [rot, setRot] = useState({ x: 0, y: 0 })
  const backX = useSpringOffset(sx, -26)
  const backY = useSpringOffset(sy, -26)
  const idle = useRef<Array<{ stop: () => void }>>([])

  const startIdle = useCallback(() => {
    if (reduce) return
    idle.current.forEach((control) => control.stop())
    idle.current = [
      animate(mx, [0, 0.22, -0.18, 0], { duration: 9, repeat: Infinity, ease: "easeInOut" }),
      animate(my, [0, -0.16, 0.2, 0], { duration: 11, repeat: Infinity, ease: "easeInOut" }),
    ]
  }, [mx, my, reduce])

  useEffect(() => {
    startIdle()
    const unsubX = sx.on("change", (x) => setRot((r) => ({ ...r, x })))
    const unsubY = sy.on("change", (y) => setRot((r) => ({ ...r, y })))
    return () => {
      idle.current.forEach((control) => control.stop())
      unsubX()
      unsubY()
    }
  }, [startIdle, sx, sy])

  return (
    <div
      className={`relative ${className}`}
      style={{ perspective: 1000 }}
      onPointerEnter={(event) => {
        if (event.pointerType !== "mouse") return
        idle.current.forEach((control) => control.stop())
        hover.set(1)
      }}
      onPointerMove={(event) => {
        if (reduce || event.pointerType !== "mouse") return
        const box = event.currentTarget.getBoundingClientRect()
        mx.set((event.clientX - box.left) / box.width - 0.5)
        my.set((event.clientY - box.top) / box.height - 0.5)
      }}
      onPointerLeave={() => {
        hover.set(0)
        mx.set(0)
        my.set(0)
        startIdle()
      }}
    >
      <motion.div
        aria-hidden="true"
        className="absolute inset-0 rounded-[6px] bg-blue"
        style={{ x: backX, y: backY, rotate: 4 }}
      />
      <motion.div
        className="hc-cover-host relative overflow-hidden rounded-[6px] shadow-[0_30px_60px_-24px_rgba(34,34,31,0.45)]"
        initial={reduce ? false : { opacity: 0, y: 24, rotate: -3 }}
        animate={{ opacity: 1, y: 0, rotate: -1.5 + rot.x * 3, rotateX: -rot.y * 10, rotateY: rot.x * 12 }}
        transition={{ type: "spring", stiffness: 140, damping: 18 }}
        style={{ ["--mx" as string]: sx, ["--my" as string]: sy, ["--shine" as string]: shine }}
      >
        {children}
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 z-[5] mix-blend-soft-light"
          style={{
            opacity: "calc(0.35 + var(--shine, 0) * 0.65)",
            background: "radial-gradient(circle at calc((var(--mx, 0) + 0.5) * 100%) calc((var(--my, 0) + 0.5) * 100%), rgba(255,255,255,0.9), rgba(255,255,255,0) 45%)",
          }}
        />
      </motion.div>
    </div>
  )
}

function useSpringOffset(value: ReturnType<typeof useSpring>, factor: number) {
  const out = useMotionValue(0)
  useEffect(() => value.on("change", (v) => out.set(v * factor + 12)), [value, out, factor])
  useEffect(() => out.set(12), [out])
  return out
}

/** Decorative waveform scrubber. Bar heights are seeded per episode; played bars are vivid. */
function Waveform({
  seed,
  time,
  duration,
  chapters,
  onSeek,
  playing,
}: {
  seed: string
  time: number
  duration: number
  chapters: EpisodeData["chapters"]
  onSeek: (seconds: number) => void
  playing: boolean
}) {
  const track = useRef<HTMLDivElement | null>(null)
  const [hover, setHover] = useState<number | null>(null)
  const [dragging, setDragging] = useState(false)
  const pct = duration ? Math.min(1, time / duration) : 0
  const bars = useMemo(() => waveBars(seed, 64), [seed])

  const ratioAt = (clientX: number) => {
    const box = track.current?.getBoundingClientRect()
    if (!box) return 0
    return Math.max(0, Math.min(1, (clientX - box.left) / box.width))
  }
  const chapterAt = (seconds: number) => {
    let title = ""
    for (const c of chapters) if (c.start != null && c.start <= seconds) title = c.title
    return title
  }

  return (
    <div
      ref={track}
      role="slider"
      tabIndex={0}
      aria-label="Seek"
      aria-valuemin={0}
      aria-valuemax={Math.round(duration)}
      aria-valuenow={Math.round(time)}
      aria-valuetext={`${formatTime(time)} of ${formatTime(duration)}`}
      className="relative h-16 cursor-pointer touch-none rounded-2xl bg-white px-3 ring-1 ring-line select-none"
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
      <div className="absolute inset-x-3 inset-y-0 flex items-center gap-[3px]">
        {bars.map((height, index) => {
          const at = (index + 0.5) / bars.length
          const played = at <= pct
          const hovered = hover != null && at <= hover && !played
          return (
            <motion.span
              key={index}
              className="flex-1 rounded-full"
              style={{
                height: `${height * 100}%`,
                background: played ? (index / bars.length > pct - 0.03 ? "#f58646" : "#2557db") : hovered ? "#9db3f2" : "#dddcd3",
              }}
              animate={playing && played && index / bars.length > pct - 0.05 ? { scaleY: [1, 1.25, 1] } : { scaleY: 1 }}
              transition={{ duration: 0.5, repeat: playing ? Infinity : 0 }}
            />
          )
        })}
      </div>
      {chapters.map((chapter) =>
        chapter.start != null && chapter.start > 0 && duration ? (
          <span
            key={chapter.id}
            aria-hidden="true"
            className="absolute bottom-1.5 size-[5px] -translate-x-1/2 rounded-full bg-ink/40"
            style={{ left: `calc(12px + (100% - 24px) * ${chapter.start / duration})` }}
          />
        ) : null,
      )}
      <motion.span
        aria-hidden="true"
        className="absolute top-2 bottom-2 w-[2px] -translate-x-1/2 rounded-full bg-ink"
        style={{ left: `calc(12px + (100% - 24px) * ${pct})` }}
      />
      <AnimatePresence>
        {hover != null ? (
          <motion.div
            key="tip"
            initial={{ opacity: 0, y: 4 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: 4 }}
            transition={{ duration: 0.14 }}
            className="pointer-events-none absolute bottom-full mb-2 -translate-x-1/2 rounded-lg bg-ink px-2.5 py-1.5 text-[11px] whitespace-nowrap text-paper shadow-lg"
            style={{ left: `calc(12px + (100% - 24px) * ${hover})` }}
          >
            <span className="font-mono tabular-nums">{formatTime(hover * duration)}</span>
            {chapterAt(hover * duration) ? <span className="text-paper/60"> · {chapterAt(hover * duration)}</span> : null}
          </motion.div>
        ) : null}
      </AnimatePresence>
    </div>
  )
}

function waveBars(seed: string, count: number): number[] {
  let state = 2166136261
  for (const char of seed) state = Math.imul(state ^ char.charCodeAt(0), 16777619) >>> 0
  const rand = () => {
    state = Math.imul(state ^ (state >>> 15), 2246822507) >>> 0
    state = Math.imul(state ^ (state >>> 13), 3266489909) >>> 0
    return ((state ^= state >>> 16) >>> 0) / 4294967296
  }
  const raw = Array.from({ length: count }, (_, i) => 0.35 + 0.45 * rand() + 0.2 * Math.sin(i / 3.1))
  return raw.map((value, i) => {
    const prev = raw[i - 1] ?? value
    const next = raw[i + 1] ?? value
    return Math.max(0.18, Math.min(0.92, (prev + value * 2 + next) / 4))
  })
}

function Chapters({ episode, active, onSeek }: { episode: EpisodeData; active: number; onSeek: (s: number) => void }) {
  return (
    <div>
      <h2 className="hc-display text-[28px]">Chapters</h2>
      <LayoutGroup id={`chapters-${episode.id}`}>
        <ol className="mt-4">
          {episode.chapters.map((chapter, index) => {
            const isActive = index === active
            return (
              <li key={chapter.id} className="relative border-b border-line">
                {isActive ? (
                  <motion.span layoutId="chapter-active" className="absolute inset-0 -mx-3 rounded-xl bg-cobalt/[0.07]" transition={{ type: "spring", stiffness: 400, damping: 34 }} />
                ) : null}
                <button
                  type="button"
                  disabled={chapter.start == null}
                  onClick={() => chapter.start != null && onSeek(chapter.start)}
                  className="group relative grid w-full grid-cols-[1fr_auto] items-center gap-3 py-3.5 text-left"
                >
                  <span className={`text-[16px] leading-snug transition-transform duration-200 group-hover:translate-x-1 ${isActive ? "font-medium text-ink" : "text-ink/75"}`}>
                    {chapter.title}
                  </span>
                  <span className={`font-mono text-[12px] tabular-nums ${isActive ? "text-cobalt" : "text-ink/45"}`}>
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
      <div className="flex items-end gap-6 border-b border-line" role="tablist" aria-label="Episode details">
        {(["transcript", "sources"] as const).map((id) => (
          <button
            key={id}
            role="tab"
            aria-selected={tab === id}
            type="button"
            onClick={() => setTab(id)}
            className={`relative pb-3 font-serif text-[28px] tracking-[-0.03em] transition-colors ${tab === id ? "text-ink" : "text-ink/35 hover:text-ink/60"}`}
          >
            {id === "transcript" ? "Transcript" : "Sources"}
            {tab === id ? <motion.span layoutId={`tab-${episode.id}`} className="absolute inset-x-0 -bottom-px h-[2px] bg-ink" /> : null}
          </button>
        ))}
      </div>
      <AnimatePresence mode="wait" initial={false}>
        {tab === "transcript" ? (
          <motion.div key="t" initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -8 }} transition={{ duration: 0.2 }} className="relative">
            <div
              ref={box}
              onScroll={() => {
                if (!programmatic.current) setFollow(false)
              }}
              className="relative max-h-[540px] overflow-y-auto pt-3 pr-2 pb-10 [scrollbar-width:thin] [mask-image:linear-gradient(to_bottom,transparent,black_20px,black_calc(100%-48px),transparent)]"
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
          <motion.ul key="s" initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -8 }} transition={{ duration: 0.2 }}>
            {episode.sources.length ? (
              episode.sources.map((source) => (
                <li key={source.url} className="border-b border-line py-4">
                  {source.chapter ? <span className="block text-[11px] text-ink/45">{source.chapter}</span> : null}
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
              <li className="py-6 text-[14px] text-ink/50">No sources listed for this episode.</li>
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
      animate={{ backgroundColor: active ? "rgba(37,87,219,0.06)" : "rgba(255,255,255,0)" }}
      transition={{ duration: 0.3 }}
      className="group relative block w-full rounded-xl px-4 py-3.5 text-left transition-colors enabled:hover:bg-ink/[0.03] disabled:cursor-default"
    >
      <motion.span
        aria-hidden="true"
        className="absolute top-3.5 bottom-3.5 left-0 w-[2px] origin-top rounded-full bg-cobalt"
        animate={{ scaleY: active ? 1 : 0 }}
        transition={{ type: "spring", stiffness: 400, damping: 30 }}
      />
      <span className="flex items-baseline gap-2 text-[11px] text-ink/40">
        <span className="tracking-[0.08em] uppercase">{line.name}</span>
        {line.start != null ? <span className="font-mono tabular-nums">{formatTime(line.start)}</span> : null}
      </span>
      <span className={`mt-1 block text-[16px] leading-[1.65] transition-colors ${active ? "text-ink" : "text-ink/80"}`}>{line.text}</span>
      {line.sources.length ? (
        <span className="mt-1.5 flex flex-wrap gap-3">
          {line.sources.map((url) => (
            <a
              key={url}
              href={url}
              target="_blank"
              rel="noreferrer"
              onClick={(event) => event.stopPropagation()}
              className="text-[11px] text-ink/45 underline decoration-line underline-offset-[3px] hover:text-ink"
            >
              ↗ {sourceLabel(url)}
            </a>
          ))}
        </span>
      ) : null}
    </motion.button>
  )
}

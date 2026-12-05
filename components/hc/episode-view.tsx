"use client"

import React from "react"
import { AnimatePresence, LayoutGroup, animate, motion, useMotionValue, useReducedMotion, useSpring } from "motion/react"
import { useCallback, useEffect, useMemo, useRef, useState } from "react"
import { usePlayer, type Track } from "@/components/hc/audio-dock"
import { EpisodeCover } from "@/components/hc/episode-cover"
import { LensChip } from "@/components/hc/lens-chip"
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
  const player = usePlayer()
  const current = Boolean(player && player.track?.id === episode.id)
  const [previewTime, setPreviewTime] = useState(0)
  const [metaDuration, setMetaDuration] = useState(0)
  const playerRef = useRef<HTMLDivElement | null>(null)

  const time = current && player ? player.time : previewTime
  const duration = (current && player?.duration) || metaDuration || episode.duration
  const playing = Boolean(current && player?.playing)
  const speed = player?.speed ?? 1
  const error = Boolean(current && player?.error)

  // Read the real length up front (takes can report a stale duration).
  useEffect(() => {
    if (!episode.audioUrl || episode.transcriptOnly) return
    const probe = new Audio()
    probe.preload = "metadata"
    const onMeta = () => Number.isFinite(probe.duration) && probe.duration > 0 && setMetaDuration(probe.duration)
    probe.addEventListener("loadedmetadata", onMeta)
    probe.src = episode.audioUrl
    return () => {
      probe.removeEventListener("loadedmetadata", onMeta)
      probe.src = ""
    }
  }, [episode.audioUrl, episode.transcriptOnly])

  const makeTrack = useCallback(
    (): Track | null =>
      episode.audioUrl
        ? {
            id: episode.id,
            title: episode.title,
            src: episode.audioUrl,
            href: window.location.pathname,
            artist: "HypeCast",
            album: episode.kind === "take" ? "HypeCast Take" : episode.kind === "mix" ? "HypeCast Mix" : "HypeCast Daily",
            chapters: episode.chapters.map((chapter) => ({ title: chapter.title, start: chapter.start })),
          }
        : null,
    [episode],
  )

  const toggle = useCallback(() => {
    const track = makeTrack()
    if (!player || !track) return
    if (current) player.toggle()
    else player.load(track, { autoplay: true, at: previewTime || undefined })
  }, [player, current, makeTrack, previewTime])

  const seek = useCallback(
    (seconds: number, andPlay = false) => {
      const track = makeTrack()
      if (!player || !track) return
      const value = Math.max(0, Math.min(duration || seconds, seconds))
      if (current) {
        player.seek(value)
        if (andPlay && !player.playing) player.toggle()
      } else if (andPlay) player.load(track, { autoplay: true, at: value })
      else setPreviewTime(value)
    },
    [player, current, makeTrack, duration],
  )

  // Playback started elsewhere (home, a list row): hand the player this page's chapters.
  useEffect(() => {
    if (!current || !player) return
    const track = makeTrack()
    if (track && !player.track?.chapters?.length && track.chapters?.length) player.load(track)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [current])

  // The mini player stays hidden while this page's own controls are on screen.
  useEffect(() => {
    const node = playerRef.current
    if (!node || !player) return
    const observer = new IntersectionObserver(([entry]) => player.setPinned(entry?.isIntersecting ? episode.id : null), { threshold: 0 })
    observer.observe(node)
    return () => {
      observer.disconnect()
      player.setPinned(null)
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [episode.id, player?.setPinned])

  useEffect(() => {
    const t = Number(new URLSearchParams(window.location.search).get("t"))
    if (t > 0) setPreviewTime(t)
  }, [])

  useEffect(() => {
    if (!episode.audioUrl) return
    const onKey = (event: KeyboardEvent) => {
      const target = event.target as HTMLElement
      if (target.closest("input, textarea, [contenteditable=true]")) return
      if (event.key === "j" || event.key === "J") seek(time - 15)
      else if (event.key === "l" || event.key === "L") seek(time + 30)
      else if (event.key === " " && !current && !target.closest("button, a, [role=slider]")) {
        event.preventDefault()
        toggle()
      }
    }
    window.addEventListener("keydown", onKey)
    return () => window.removeEventListener("keydown", onKey)
  }, [episode.audioUrl, seek, time, toggle, current])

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
    player?.setSpeed(next)
  }

  const hasAudio = Boolean(episode.audioUrl) && !episode.transcriptOnly && !error
  const total = duration || episode.duration

  return (
    <main className="mx-auto w-full max-w-[1180px] px-5 pt-3 pb-[calc(2rem+env(safe-area-inset-bottom))] md:px-10 md:pt-12 md:pb-24">

      <section className="grid items-center gap-5 md:grid-cols-[minmax(280px,0.95fr)_minmax(0,1.05fr)] md:gap-16">
        <TiltCover className="mx-auto w-[min(100%,38dvh)] max-w-[460px] md:w-full">
          <EpisodeCover
            coverImageId={episode.coverImageId}
            title={episode.coverTitle}
            theme={episode.theme}
            art={episode.art}
            label={episode.kind === "take" ? "HYPECAST TAKE" : episode.kind === "mix" ? "HYPECAST MIX" : "HYPECAST DAILY"}
          />
        </TiltCover>

        <div className="min-w-0 text-left">
          <motion.h1
            className="hc-display text-[clamp(28px,4.4vw,56px)] leading-[1.02]"
            initial={{ opacity: 0, y: 14 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.6, ease: [0.22, 1, 0.36, 1] }}
          >
            {splitLast(episode.title)}
          </motion.h1>
          <p className="mt-2 flex flex-wrap items-center gap-2 text-[15px] font-medium text-cobalt md:mt-3 md:text-[14px]">
            <span>{episode.eyebrow}</span>
            {(episode.lenses?.length ? episode.lenses : [episode.lens ?? null]).map((lens, index) => (
              <LensChip key={`${lens ?? "none"}-${index}`} lens={lens} />
            ))}
          </p>
          {episode.dek ? <p className="mx-auto mt-4 hidden max-w-[46ch] text-[16px] leading-relaxed text-ink/70 md:mx-0 md:block">{episode.dek}</p> : null}

          <div ref={playerRef} className="mt-4 md:mt-8" data-audio-src={episode.audioUrl ?? undefined}>
            {hasAudio ? (
              <>
                <Scrubber seed={episode.id} time={time} duration={total} chapters={view.chapters} onSeek={(s) => seek(s)} />
                <div className="mt-1 flex justify-between font-mono text-[13px] tabular-nums text-ink/70">
                  <span>{formatTime(time)}</span>
                  <span>-{formatTime(Math.max(0, total - time))}</span>
                </div>
                <div className="mt-3 grid grid-cols-5 items-center justify-items-center md:mt-5">
                  <motion.button
                    type="button"
                    onClick={cycleSpeed}
                    whileTap={{ scale: 0.9 }}
                    aria-label={`Speed ${speed}×`}
                    className="relative h-9 w-14 overflow-hidden rounded-full bg-ink/[0.06] text-[14px] font-semibold text-ink/80 transition-colors hover:bg-ink/10"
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
                  <PlayButton playing={playing} onClick={toggle} label={episode.title} size="xl" tone="primary" />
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
            <div className="mt-7 hidden flex-wrap gap-2 md:flex">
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
              className="group mt-5 inline-flex max-w-full items-center gap-2 text-[14px] text-ink/65 md:mt-6 transition-colors hover:text-ink"
            >
              <span className="truncate">Thread by @{thread.author}</span>
              <span className="transition-transform duration-200 group-hover:translate-x-0.5 group-hover:-translate-y-0.5">↗</span>
            </a>
          ) : null}
        </div>
      </section>

      <section
        className={`mt-8 grid gap-10 border-t border-line pt-8 md:mt-16 md:gap-12 md:pt-10 ${view.chapters.length ? "md:grid-cols-[minmax(220px,0.7fr)_minmax(0,1.3fr)] md:gap-16" : "mx-auto max-w-[760px]"}`}
      >
        {view.chapters.length ? <Chapters episode={view} active={activeChapter} onSeek={(s) => seek(s, true)} /> : null}
        <Transcript episode={view} active={activeLine} onSeek={(s) => seek(s, true)} canSeek={hasAudio} />
      </section>

      {footer}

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
    // Phones get a flat, uncropped cover: no drift, no re-render loop.
    if (reduce || (typeof window !== "undefined" && window.matchMedia("(max-width: 767px)").matches)) return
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
        className="hc-tilt-back absolute inset-0 rounded-[6px] bg-blue"
        style={{ x: backX, y: backY, rotate: 4 }}
      />
      <motion.div
        className="hc-cover-host hc-tilt-card relative overflow-hidden rounded-[6px] shadow-[0_30px_60px_-24px_rgba(34,34,31,0.45)]"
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

/**
 * Progress scrubber: a seeded waveform (decorative; bars never reflect the audio) over a rail
 * with a thumb. Played vs unplayed is one clip edge, so there is no "head" bar that can look
 * taller than the rest. Chapter starts are small gaps cut into the rail, not dots on the bars.
 */
const BAR_COUNT = 64
const BAR_AREA = 40

function Scrubber({
  seed,
  time,
  duration,
  chapters,
  onSeek,
}: {
  seed: string
  time: number
  duration: number
  chapters: EpisodeData["chapters"]
  onSeek: (seconds: number) => void
}) {
  const track = useRef<HTMLDivElement | null>(null)
  const [hover, setHover] = useState<number | null>(null)
  const [dragging, setDragging] = useState(false)
  const pct = duration ? Math.max(0, Math.min(1, time / duration)) : 0
  const bars = useMemo(() => waveBars(seed, BAR_COUNT), [seed])

  const ratioAt = (clientX: number) => {
    const box = track.current?.getBoundingClientRect()
    if (!box || !box.width) return 0
    return Math.max(0, Math.min(1, (clientX - box.left) / box.width))
  }
  const chapterAt = (seconds: number) => {
    let title = ""
    for (const c of chapters) if (c.start != null && c.start <= seconds) title = c.title
    return title
  }
  const barRow = (color: (index: number) => string) => (
    <div className="absolute inset-x-0 top-0 flex items-center gap-[2px]" style={{ height: BAR_AREA }}>
      {bars.map((height, index) => (
        <span key={index} className="flex-1 rounded-full" style={{ height: Math.round(height * BAR_AREA), background: color(index) }} />
      ))}
    </div>
  )

  return (
    <div
      role="slider"
      tabIndex={0}
      aria-label="Seek"
      aria-valuemin={0}
      aria-valuemax={Math.round(duration)}
      aria-valuenow={Math.round(time)}
      aria-valuetext={`${formatTime(time)} of ${formatTime(duration)}`}
      className="relative h-[68px] cursor-pointer touch-none px-2 select-none"
      onPointerDown={(event) => {
        event.currentTarget.setPointerCapture(event.pointerId)
        setDragging(true)
        onSeek(ratioAt(event.clientX) * duration)
      }}
      onPointerMove={(event) => {
        const ratio = ratioAt(event.clientX)
        if (event.pointerType === "mouse") setHover(ratio)
        if (dragging) onSeek(ratio * duration)
      }}
      onPointerUp={() => setDragging(false)}
      onPointerCancel={() => setDragging(false)}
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
      <div ref={track} className="relative h-full">
        {/* unplayed bars (grey), then the same bars in blue clipped at the playhead */}
        {barRow(() => "#d9d8cf")}
        <div className="absolute inset-0" style={{ clipPath: `inset(0 ${((1 - pct) * 100).toFixed(2)}% 0 0)` }}>
          {barRow(() => "#2557db")}
        </div>

        {/* rail */}
        <div className="absolute inset-x-0 h-[4px] rounded-full bg-ink/15" style={{ top: BAR_AREA + 14 }}>
          <div className="h-full rounded-full bg-cobalt" style={{ width: `${pct * 100}%` }} />
          {chapters.map((chapter) =>
            chapter.start != null && chapter.start > 0 && duration && chapter.start < duration ? (
              <span
                key={chapter.id}
                aria-hidden="true"
                className="absolute top-0 h-full w-[2px] -translate-x-1/2 bg-paper"
                style={{ left: `${(chapter.start / duration) * 100}%` }}
              />
            ) : null,
          )}
        </div>

        {/* thumb */}
        <span
          aria-hidden="true"
          className={`absolute size-[18px] -translate-x-1/2 -translate-y-1/2 rounded-full border-[3px] border-cobalt bg-paper shadow-[0_2px_6px_rgba(34,34,31,0.28)] transition-transform duration-150 ${dragging ? "scale-125" : ""}`}
          style={{ left: `${pct * 100}%`, top: BAR_AREA + 16 }}
        />

        <AnimatePresence>
          {hover != null && duration ? (
            <motion.div
              key="tip"
              initial={{ opacity: 0, y: 4 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: 4 }}
              transition={{ duration: 0.14 }}
              className="pointer-events-none absolute bottom-full mb-2 max-w-[min(300px,86vw)] -translate-x-1/2 truncate rounded-lg bg-ink px-2.5 py-1.5 text-[12px] whitespace-nowrap text-paper shadow-lg"
              style={{ left: `clamp(min(150px,43vw), ${hover * 100}%, calc(100% - min(150px,43vw)))` }}
            >
              <span className="font-mono tabular-nums">{formatTime(hover * duration)}</span>
              {chapterAt(hover * duration) ? <span className="text-paper/70"> · {chapterAt(hover * duration)}</span> : null}
            </motion.div>
          ) : null}
        </AnimatePresence>
      </div>
    </div>
  )
}

/**
 * Seeded, decorative bar heights in 0.3-1. Smoothed, then peak-normalised so the tallest bar is
 * exactly 1, with the first and last few bars eased in so no single edge bar can stand out.
 */
function waveBars(seed: string, count: number): number[] {
  let state = 2166136261
  for (const char of seed) state = Math.imul(state ^ char.charCodeAt(0), 16777619) >>> 0
  const rand = () => {
    state = Math.imul(state ^ (state >>> 15), 2246822507) >>> 0
    state = Math.imul(state ^ (state >>> 13), 3266489909) >>> 0
    return ((state ^= state >>> 16) >>> 0) / 4294967296
  }
  const raw = Array.from({ length: count }, (_, i) => 0.4 + 0.4 * rand() + 0.2 * Math.sin(i / 3.1))
  const smooth = raw.map((value, i) => ((raw[i - 1] ?? value) + value * 2 + (raw[i + 1] ?? value)) / 4)
  const peak = Math.max(...smooth)
  const edge = 4
  return smooth.map((value, i) => {
    const ease = Math.min(1, (Math.min(i, count - 1 - i) + 1) / edge)
    const taper = 0.6 + 0.4 * ease
    return Math.max(0.3, Math.min(1, (value / peak) * taper))
  })
}

function Chapters({ episode, active, onSeek }: { episode: EpisodeData; active: number; onSeek: (s: number) => void }) {
  return (
    <div>
      <h2 className="hc-display text-[26px] md:text-[28px]">Chapters</h2>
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
                  <span className={`font-mono text-[13px] tabular-nums ${isActive ? "text-cobalt" : "text-ink/60"}`}>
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
  // Auto-follow only ever scrolls THIS box (container.scrollTo), never the page, and never uses
  // scrollIntoView. It stands down for a few seconds after the reader touches, wheels or keys in it.
  const lastUserInput = useRef(0)
  const touched = () => (lastUserInput.current = Date.now())

  useEffect(() => {
    if (tab !== "transcript" || active < 0) return
    if (Date.now() - lastUserInput.current < 6000) return
    const container = box.current
    const node = container?.querySelector<HTMLElement>(`[data-line="${active}"]`)
    if (!container || !node) return
    const top = Math.max(0, node.offsetTop - container.clientHeight / 3)
    if (Math.abs(container.scrollTop - top) < 4) return
    container.scrollTo({ top, behavior: "smooth" })
  }, [active, tab])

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
            className={`relative pb-3 font-serif text-[24px] md:text-[28px] tracking-[-0.03em] transition-colors ${tab === id ? "text-ink" : "text-ink/35 hover:text-ink/60"}`}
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
              onWheel={touched}
              onTouchStart={touched}
              onTouchMove={touched}
              onPointerDown={touched}
              onKeyDown={touched}
              className="relative max-h-[min(62dvh,540px)] overflow-y-auto overscroll-contain pt-3 pr-1 pb-10 md:pr-2 [scrollbar-width:thin] [mask-image:linear-gradient(to_bottom,transparent,black_20px,black_calc(100%-48px),transparent)]"
            >
              {episode.lines.map((line, index) => (
                <TranscriptLine key={index} line={line} index={index} active={index === active} onSeek={onSeek} canSeek={canSeek} />
              ))}
            </div>
          </motion.div>
        ) : (
          <motion.ul key="s" initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -8 }} transition={{ duration: 0.2 }}>
            {episode.sources.length ? (
              episode.sources.map((source) => (
                <li key={source.url} className="border-b border-line py-4">
                  {source.chapter ? <span className="block text-[13px] text-ink/60">{source.chapter}</span> : null}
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
      className="group relative block w-full rounded-xl px-3 py-3.5 text-left md:px-4 transition-colors enabled:hover:bg-ink/[0.03] disabled:cursor-default"
    >
      <motion.span
        aria-hidden="true"
        className="absolute top-3.5 bottom-3.5 left-0 w-[2px] origin-top rounded-full bg-cobalt"
        animate={{ scaleY: active ? 1 : 0 }}
        transition={{ type: "spring", stiffness: 400, damping: 30 }}
      />
      <span className="flex items-baseline gap-2 text-[12px] text-ink/60">
        <span className="tracking-[0.08em] uppercase">{line.name}</span>
        {line.start != null ? <span className="font-mono tabular-nums">{formatTime(line.start)}</span> : null}
      </span>
      <span className={`mt-1 block text-[17px] leading-[1.6] transition-colors md:text-[16px] md:leading-[1.65] ${active ? "text-ink" : "text-ink/80"}`}>{line.text}</span>
      {line.sources.length ? (
        <span className="mt-1.5 flex flex-wrap gap-3">
          {line.sources.map((url) => (
            <a
              key={url}
              href={url}
              target="_blank"
              rel="noreferrer"
              onClick={(event) => event.stopPropagation()}
              className="text-[13px] text-ink/60 underline decoration-line underline-offset-[3px] hover:text-ink"
            >
              ↗ {sourceLabel(url)}
            </a>
          ))}
        </span>
      ) : null}
    </motion.button>
  )
}

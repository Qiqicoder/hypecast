"use client"

import React from "react"
import Link from "next/link"
import { AnimatePresence, motion, useReducedMotion } from "motion/react"
import { useEffect, useMemo, useState } from "react"
import { takeToEpisode } from "@/components/hc/build-episode"
import { EpisodeView } from "@/components/hc/episode-view"
import { BreathingShapes, TypingCat } from "@/components/hc/typing-cat"
import { LensChip } from "@/components/hc/lens-chip"
import type { PublicTake } from "@/lib/flash/public-take"

const READY = new Set(["ready", "replied"])
const FAILED = new Set(["failed", "skipped"])

// Copy from specs/07-content-design.md §3.5 and the Dec 4 public-copy canon.
const COPY: Record<string, [string, string]> = {
  queued: ["Your episode is cooking.", "I'll start on this thread in a moment."],
  reading: ["Your episode is cooking.", "Reading the original post and the top replies."],
  writing: ["Your episode is cooking.", "Working through what's new, and why it matters."],
  voicing: ["Your episode is cooking.", "Recording the voices."],
  almost_ready: ["Your episode is cooking.", "Putting your take together."],
}

const REASONS: Record<string, string> = {
  protected: "This thread is from a protected account, so we can't read it.",
  deleted: "We can't find that post. It may have been deleted.",
  non_english: "We can only read English threads for now, so we skipped this one.",
  timeout: "This one took too long, so we stopped.",
}

export function TakeExperience({ id, initial }: { id: string; initial: PublicTake }) {
  const [data, setData] = useState(initial)
  const [waited, setWaited] = useState(0)
  const done = Boolean(data.found && data.status && (READY.has(data.status) || FAILED.has(data.status)))

  useEffect(() => {
    if (done) return
    if (!data.found && waited >= 15_000) return
    const timer = window.setInterval(() => {
      setWaited((value) => value + 2000)
      void fetch(`/api/e/${id}`, { cache: "no-store" })
        .then((response) => response.json())
        .then((payload: PublicTake) => setData(payload))
        .catch(() => undefined)
    }, 2000)
    return () => window.clearInterval(timer)
  }, [id, done, data.found, waited])

  const ready = Boolean(data.found && data.status && READY.has(data.status))
  const episode = useMemo(
    () => (ready ? takeToEpisode(data, data.cover_image_url && data.id ? (data.media_version ? `${data.id}?v=${data.media_version}` : data.id) : null) : null),
    [ready, data],
  )

  return (
    <AnimatePresence mode="wait">
      {episode ? (
        <motion.div
          key="ready"
          initial={{ opacity: 0, y: 12 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.45, ease: [0.2, 0.8, 0.2, 1] }}
        >
          <EpisodeView
            episode={episode}
            thread={data.thread}
            footer={<QuietCta handle={data.handle} />}
          />
        </motion.div>
      ) : (
        <motion.div key="waiting" exit={{ opacity: 0, scale: 0.97 }} transition={{ duration: 0.35 }}>
          <TakeWaiting data={data} waited={waited} />
        </motion.div>
      )}
    </AnimatePresence>
  )
}

/** Fake-but-honest progress: each status has a floor, and the bar creeps toward the next one. */
const PROGRESS: Record<string, [number, number]> = {
  queued: [6, 22],
  reading: [24, 44],
  writing: [46, 70],
  voicing: [72, 90],
  almost_ready: [92, 98],
}

export function TakeWaiting({ data, waited }: { data: PublicTake; waited: number }) {
  const reduce = useReducedMotion()
  const failed = Boolean(data.found && data.status && FAILED.has(data.status))
  const gone = !data.found && waited >= 15_000
  const status = data.status && data.status in PROGRESS ? data.status : "queued"
  const [from, to] = PROGRESS[status]!
  const line = !data.found
    ? gone
      ? "We can't find that take."
      : "Looking up this take…"
    : failed
      ? data.reason && REASONS[data.reason]
        ? REASONS[data.reason]!
        : "We couldn't make this take."
      : COPY[status]![0].replace(/\.$/, "…")

  return (
    <main data-immersive className="relative flex min-h-[100svh] flex-col items-center justify-center overflow-hidden px-5 py-10">
      <Link href="/" className="absolute top-6 left-1/2 -translate-x-1/2 font-serif text-[22px] font-semibold tracking-[-0.06em] text-ink/80 transition-colors hover:text-ink">
        HypeCast <span className="hc-spin hc-asterisk text-orange" aria-hidden="true">{"\u2733\uFE0E"}</span>
      </Link>

      <motion.div
        className="relative aspect-[4/3] w-full max-w-[560px]"
        initial={reduce ? false : { opacity: 0, scale: 0.94 }}
        animate={{ opacity: 1, scale: 1 }}
        transition={{ type: "spring", stiffness: 120, damping: 18 }}
      >
        <BreathingShapes />
        <div className="absolute inset-[6%_2%_0_2%]">
          <TypingCat mood={failed || gone ? "sad" : "working"} />
        </div>
      </motion.div>

      <div className="mt-6 w-full max-w-[420px] text-center">
        <AnimatePresence mode="wait">
          <motion.p
            key={line}
            className="font-serif text-[clamp(24px,3vw,30px)] leading-tight tracking-[-0.02em]"
            initial={reduce ? false : { opacity: 0, y: 8, filter: "blur(4px)" }}
            animate={{ opacity: 1, y: 0, filter: "blur(0px)" }}
            exit={{ opacity: 0, y: -8, filter: "blur(4px)" }}
            transition={{ duration: 0.35 }}
          >
            {line}
          </motion.p>
        </AnimatePresence>

        {failed || gone ? (
          <div className="mt-6 flex flex-col items-center justify-center gap-4 text-[14px]">
            {failed ? <span className="text-muted-foreground">It doesn&apos;t count toward your 3 today.</span> : null}
            <Link href="/" className="rounded-full bg-ink px-5 py-2.5 text-paper transition-colors hover:bg-[#33332e]">
              Back to HypeCast
            </Link>
          </div>
        ) : (
          <>
            <div className="relative mt-6 h-[7px] overflow-hidden rounded-full bg-[#e9e8e1]">
              <motion.div
                key={status}
                className="absolute inset-y-0 left-0 rounded-full bg-[linear-gradient(90deg,#2557db,#668cf5_60%,#f58646)]"
                initial={{ width: `${from}%` }}
                animate={{ width: `${to}%` }}
                transition={{ duration: 45, ease: [0.1, 0.6, 0.3, 1] }}
              />
              {!reduce ? (
                <motion.div
                  className="absolute inset-y-0 w-1/4 bg-[linear-gradient(90deg,transparent,rgba(255,255,255,0.7),transparent)]"
                  animate={{ x: ["-100%", "400%"] }}
                  transition={{ duration: 1.8, repeat: Infinity, ease: "easeInOut" }}
                />
              ) : null}
            </div>
            <p className="mt-3 text-[12px] text-muted-foreground">
              {data.handle ? (
                <span className="text-ink/70">
                  @{data.handle}&apos;s {data.kind === "mix" ? "mix" : "take"} ·{" "}
                </span>
              ) : null}
              {COPY[status]![1]}{" "}
              {data.origin === "web" ? "This page updates by itself, so you can keep it open or bookmark it." : "I'll reply on X when it's ready."}
            </p>
            {data.lens ? (
              <p className="mt-3">
                <LensChip lens={data.lens} />
              </p>
            ) : null}
          </>
        )}
      </div>
    </main>
  )
}

function QuietCta({ handle }: { handle?: string }) {
  return (
    <div className="mt-16 flex flex-wrap items-center justify-center gap-x-4 gap-y-2 border-t border-line pt-8 text-[14px]">
      <p className="font-serif text-[24px] tracking-[-0.03em]">A different thread in mind?</p>
      <Link href="/make" className="border-b border-ink pb-0.5">
        Make a take
      </Link>
      {handle ? <span className="text-[12px] text-muted-foreground">More takes arrive as replies to @{handle} on X.</span> : null}
    </div>
  )
}

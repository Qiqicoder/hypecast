"use client"

import React from "react"
import Link from "next/link"
import { AnimatePresence, motion, useReducedMotion } from "motion/react"
import { useEffect, useMemo, useState } from "react"
import { takeToEpisode } from "@/components/hc/build-episode"
import { EpisodeView } from "@/components/hc/episode-view"
import { FloatingShapes, TypingCat, type CatMood } from "@/components/hc/typing-cat"
import type { PublicTake } from "@/lib/flash/public-take"

const READY = new Set(["ready", "replied"])
const FAILED = new Set(["failed", "skipped"])
const STEPS = ["Queued", "Reading", "Writing", "Recording", "Ready"]
const STEP_INDEX: Record<string, number> = { queued: 0, reading: 1, writing: 2, voicing: 3, almost_ready: 4 }

// Copy from specs/07-content-design.md §3.5.
const COPY: Record<string, [string, string]> = {
  queued: ["In the queue.", "Sisyphus and Fern will start on this thread in a moment."],
  reading: ["Reading the thread.", "Pulling the original post and the top replies."],
  writing: ["Writing the debate.", "Sisyphus is unpacking what's new. Fern is shaping the story."],
  voicing: ["Recording the voices.", "Two cats, two microphones."],
  almost_ready: ["Almost ready.", "Putting your take together."],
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
  const episode = useMemo(() => (ready ? takeToEpisode(data) : null), [ready, data])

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

export function TakeWaiting({ data, waited }: { data: PublicTake; waited: number }) {
  const reduce = useReducedMotion()
  const failed = Boolean(data.found && data.status && FAILED.has(data.status))
  const missing = !data.found
  const status = data.status ?? "queued"
  const step = STEP_INDEX[status] ?? 0
  const mood: CatMood = failed || (missing && waited >= 15_000) ? "sad" : ((status in STEP_INDEX ? status : "queued") as CatMood)
  const [title, body] = missing
    ? waited < 15_000
      ? ["Looking up this take…", "One moment."]
      : ["We can't find that take.", "The link may be wrong, or the take was removed."]
    : failed
      ? [data.reason === "timeout" ? REASONS.timeout! : data.reason && REASONS[data.reason] ? "We skipped this one." : "We couldn't make this take.", data.reason && data.reason !== "timeout" && REASONS[data.reason] ? REASONS[data.reason]! : "It doesn't count toward your 3 today."]
      : COPY[status] ?? COPY.queued!

  return (
    <main className="mx-auto w-full max-w-[1120px] px-5 pt-10 pb-24 md:px-10 md:pt-16">
      <div className="grid items-center gap-x-16 gap-y-6 [grid-template-areas:'head'_'cat'_'body'] md:grid-cols-[1.05fr_1fr] md:[grid-template-areas:'head_cat'_'body_cat']">
        <div className="[grid-area:head] md:self-end">
          <p className="hc-eyebrow">{data.handle ? `Take for @${data.handle}` : "Your take"}</p>
          <h1 className="hc-display mt-5 text-[clamp(48px,6.6vw,92px)]">
            {failed || (missing && waited >= 15_000) ? (
              <>
                A small <em>setback.</em>
              </>
            ) : (
              <>
                Good things are <em>taking shape.</em>
              </>
            )}
          </h1>
        </div>
        <div className="[grid-area:body] md:self-start">
          <AnimatePresence mode="wait">
            <motion.div
              key={title}
              initial={reduce ? false : { opacity: 0, y: 10, filter: "blur(4px)" }}
              animate={{ opacity: 1, y: 0, filter: "blur(0px)" }}
              exit={{ opacity: 0, y: -10, filter: "blur(4px)" }}
              transition={{ duration: 0.35 }}
            >
              <p className="font-serif text-[26px] leading-tight">{title}</p>
              <p className="mt-2 max-w-[42ch] text-[15px] text-muted-foreground">{body}</p>
            </motion.div>
          </AnimatePresence>

          {!failed && !missing ? (
            <>
              <Stepper step={step} />
              <AnimatePresence mode="wait">
                {data.eta_label ? (
                  <motion.p
                    key={data.eta_label}
                    initial={{ opacity: 0 }}
                    animate={{ opacity: 1 }}
                    exit={{ opacity: 0 }}
                    className="mt-4 text-[13px] text-muted-foreground"
                  >
                    {data.eta_label} <span className="text-ink/40">·</span> You can close this page. We&apos;ll reply on X when it&apos;s ready.
                  </motion.p>
                ) : null}
              </AnimatePresence>
            </>
          ) : (
            <div className="mt-8 flex flex-wrap items-center gap-5">
              {failed ? <p className="w-full text-[13px] text-muted-foreground">It doesn&apos;t count toward your 3 today.</p> : null}
              <Link href="/" className="rounded-full bg-ink px-5 py-3 text-[14px] text-paper transition-colors hover:bg-[#33332e]">
                Daily episodes
              </Link>
              <Link href="/make" className="text-[14px] underline decoration-line underline-offset-4 hover:decoration-ink">
                Make a take
              </Link>
            </div>
          )}

          {data.thread ? (
            <motion.a
              href={data.thread.url}
              target="_blank"
              rel="noreferrer"
              initial={{ opacity: 0, y: 12 }}
              animate={{ opacity: 1, y: 0 }}
              className="group mt-8 flex items-center gap-4 rounded-2xl bg-white p-4 ring-1 ring-line transition-shadow hover:shadow-[0_8px_30px_-12px_rgba(34,34,31,0.25)]"
            >
              <span className="grid size-10 shrink-0 place-items-center rounded-full bg-ink text-paper">𝕏</span>
              <span className="min-w-0">
                <span className="hc-eyebrow block text-[10px] text-muted-foreground">Original thread · @{data.thread.author}</span>
                <span className="mt-1 block truncate text-[14px]">{data.thread.text}</span>
              </span>
              <span className="ml-auto text-[18px] transition-transform duration-200 group-hover:translate-x-1 group-hover:-translate-y-1">↗</span>
            </motion.a>
          ) : null}
        </div>

        <div className="relative mx-auto aspect-[36/28] w-full max-w-[520px] [grid-area:cat]">
          <FloatingShapes />
          <motion.div
            className="absolute inset-[8%_4%_0_4%]"
            initial={reduce ? false : { opacity: 0, scale: 0.9, y: 16 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            transition={{ type: "spring", stiffness: 140, damping: 18 }}
          >
            <TypingCat mood={mood} />
          </motion.div>
        </div>
      </div>
    </main>
  )
}

function Stepper({ step }: { step: number }) {
  const pct = (step / (STEPS.length - 1)) * 100
  return (
    <div className="mt-9 max-w-[520px]">
      <div className="relative h-5">
        <div className="absolute top-1/2 right-2 left-2 h-[2px] -translate-y-1/2 bg-line" />
        <motion.div
          className="absolute top-1/2 left-2 h-[2px] -translate-y-1/2 bg-blue"
          initial={false}
          animate={{ width: `calc((100% - 16px) * ${pct / 100})` }}
          transition={{ type: "spring", stiffness: 90, damping: 20 }}
        />
        <div className="absolute inset-0 flex items-center justify-between">
          {STEPS.map((label, index) => {
            const state = index < step ? "done" : index === step ? "current" : "todo"
            return (
              <span key={label} className="relative grid size-4 place-items-center">
                {state === "current" ? (
                  <motion.span
                    className="absolute inset-[-6px] rounded-full bg-orange/25"
                    animate={{ scale: [0.7, 1.25, 0.7], opacity: [0.8, 0, 0.8] }}
                    transition={{ duration: 1.8, repeat: Infinity }}
                  />
                ) : null}
                <motion.span
                  layout
                  className="relative rounded-full"
                  initial={false}
                  animate={{
                    width: state === "current" ? 16 : 12,
                    height: state === "current" ? 16 : 12,
                    backgroundColor: state === "done" ? "#668cf5" : state === "current" ? "#f58646" : "#faf9f5",
                    borderColor: state === "todo" ? "#b9bab2" : "rgba(0,0,0,0)",
                  }}
                  style={{ borderWidth: 1.5, borderStyle: "solid" }}
                  transition={{ type: "spring", stiffness: 400, damping: 26 }}
                />
              </span>
            )
          })}
        </div>
      </div>
      <div className="mt-3 flex justify-between text-[12px]">
        {STEPS.map((label, index) => (
          <span key={label} className={index === step ? "font-semibold text-ink" : index < step ? "text-ink/70" : "text-muted-foreground"}>
            {label}
          </span>
        ))}
      </div>
    </div>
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

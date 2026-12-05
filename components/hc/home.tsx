"use client"

import React from "react"
import Link from "next/link"
import { motion, useReducedMotion } from "motion/react"
import { useState } from "react"
import { DockPlayButton } from "@/components/hc/audio-dock"
import { EpisodeCover } from "@/components/hc/episode-cover"
import type { CoverArtKind, CoverTheme } from "@/components/hc/episode-data"
import { TiltCover } from "@/components/hc/episode-view"

export interface HomeEpisode {
  id: string
  date: string
  dateLabel: string
  title: string
  dek: string
  meta: string
  duration: string
  theme: CoverTheme
  art: CoverArtKind
  coverImageId?: string | null
  audioUrl: string | null
}

export interface HomeExample {
  id: string
  title: string
  kind: string
  duration: string
  theme: CoverTheme
  art: CoverArtKind
  coverImageId?: string | null
}

const ease = [0.22, 1, 0.36, 1] as const

export function Home({ latest, archive, notice, examples = [] }: { latest: HomeEpisode | null; archive: HomeEpisode[]; notice: string | null; examples?: HomeExample[] }) {
  const reduce = useReducedMotion()
  const [count, setCount] = useState(6)

  if (!latest) {
    return (
      <main className="mx-auto w-full max-w-[1240px] px-5 py-24 text-center md:px-10">
        <p className="hc-eyebrow">HypeCast Daily</p>
        <h1 className="hc-display mt-5 text-[clamp(48px,7vw,96px)]">
          No episodes <em>yet.</em>
        </h1>
        <p className="mt-4 text-muted-foreground">The first HypeCast Daily lands at 9 AM PT.</p>
        <Examples examples={examples} />
        <HowItWorks />
        <QuietCta />
      </main>
    )
  }

  const words = latest.title.split(/\s+/)
  return (
    <main className="mx-auto w-full max-w-[1240px] px-5 pt-8 pb-24 md:px-10 md:pt-12">
      <section className="grid items-center gap-10 md:grid-cols-[minmax(260px,0.85fr)_minmax(0,1.15fr)] md:gap-20">
        <Link href={`/d/${latest.date}`} aria-label={`Open ${latest.title}`} className="block">
          <TiltCover>
            <EpisodeCover coverImageId={latest.coverImageId} title={latest.title} theme={latest.theme} art={latest.art} sticker="A DIFFERENT ANGLE" />
          </TiltCover>
        </Link>
        <div className="min-w-0">
          <motion.p className="hc-eyebrow" initial={reduce ? false : { opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.5 }}>
            Latest episode / {latest.dateLabel}
          </motion.p>
          {notice ? (
            <motion.p
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              className="mt-3 inline-flex items-center gap-2 rounded-full bg-acid/70 px-3 py-1 text-[12px]"
            >
              <span className="size-1.5 rounded-full bg-ink" /> {notice}
            </motion.p>
          ) : null}
          <Link href={`/d/${latest.date}`} className="group block">
            <h1 className="hc-display mt-4 text-[clamp(40px,5vw,72px)]">
              {words.map((word, index) => (
                <span key={index} className="inline-block overflow-hidden pb-[0.08em] align-bottom">
                  <motion.span
                    className="inline-block"
                    initial={reduce ? false : { y: "105%" }}
                    animate={{ y: 0 }}
                    transition={{ duration: 0.8, delay: 0.1 + index * 0.07, ease }}
                  >
                    {index === words.length - 1 ? <em>{word}</em> : word}
                    {index === words.length - 1 ? null : " "}
                  </motion.span>
                </span>
              ))}
            </h1>
          </Link>
          {latest.dek ? (
            <motion.p
              className="mt-5 max-w-[44ch] text-[17px] leading-relaxed text-ink/65"
              initial={reduce ? false : { opacity: 0, y: 10 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.6, delay: 0.35, ease }}
            >
              {latest.dek}
            </motion.p>
          ) : null}
          <motion.div
            className="mt-8 flex items-center gap-4"
            initial={reduce ? false : { opacity: 0, y: 10 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.6, delay: 0.45, ease }}
          >
            <DockPlayButton
              track={latest.audioUrl ? { id: latest.id, title: latest.title, src: latest.audioUrl, href: `/d/${latest.date}` } : null}
              size="lg"
              tone="primary"
            />
            <div className="flex flex-col">
              <span className="text-[15px] font-medium">{latest.audioUrl ? "Listen to the conversation" : "Read the conversation"}</span>
              <span className="text-[13px] text-muted-foreground">{[latest.duration, latest.meta].filter(Boolean).join(" · ")}</span>
            </div>
            <Link href={`/d/${latest.date}`} className="ml-auto text-[13px] underline decoration-line underline-offset-4 transition-colors hover:decoration-ink">
              Transcript & sources
            </Link>
          </motion.div>
        </div>
      </section>

      {archive.length ? (
        <section className="mt-20 border-t border-line pt-10">
          <div className="mb-4 flex items-end justify-between">
            <h2 className="hc-display text-[clamp(30px,3.4vw,44px)]">
              Previously, on <em>HypeCast.</em>
            </h2>
            <span className="hc-eyebrow text-[10px]">The archive</span>
          </div>
          <ul>
            {archive.slice(0, count).map((episode, index) => (
              <ArchiveRow key={episode.id} episode={episode} index={index} />
            ))}
          </ul>
          {archive.length > count ? (
            <div className="mt-8 text-center">
              <motion.button
                type="button"
                whileHover={{ y: -2 }}
                whileTap={{ scale: 0.96 }}
                onClick={() => setCount((value) => value + 20)}
                className="rounded-full bg-white px-6 py-3 text-[14px] ring-1 ring-line transition-shadow hover:shadow-[0_8px_24px_-12px_rgba(34,34,31,0.3)]"
              >
                More episodes
              </motion.button>
            </div>
          ) : null}
        </section>
      ) : null}

      <Examples examples={examples} />
      <HowItWorks />
      <QuietCta />
    </main>
  )
}

function Examples({ examples }: { examples: HomeExample[] }) {
  if (!examples.length) return null
  return (
    <section id="examples" aria-labelledby="examples-title" className="mt-20 scroll-mt-20 border-t border-line pt-10">
      <div className="mb-6 flex items-end justify-between">
        <h2 id="examples-title" className="hc-display text-[clamp(30px,3.4vw,44px)]">
          Made by <em>tagging me.</em>
        </h2>
        <span className="hc-eyebrow text-[10px]">Real takes</span>
      </div>
      <ul className="grid gap-8 md:grid-cols-3 md:gap-10">
        {examples.map((example) => (
          <li key={example.id} className="group">
            <Link href={`/e/${example.id}`} className="block">
              <div className="overflow-hidden">
                <div className="transition-transform duration-500 ease-out group-hover:scale-[1.03]">
                  <EpisodeCover coverImageId={example.coverImageId} title={example.title} theme={example.theme} art={example.art} variant="thumb" />
                </div>
              </div>
              <p className="hc-eyebrow mt-4 text-[10px] text-ink/80">{[example.kind, example.duration].filter(Boolean).join(" · ")}</p>
              <h3 className="mt-2 font-serif text-[clamp(21px,2.2vw,28px)] leading-[1.12] tracking-[-0.03em] decoration-1 underline-offset-[6px] group-hover:underline">
                {example.title}
              </h3>
            </Link>
          </li>
        ))}
      </ul>
    </section>
  )
}

function ArchiveRow({ episode, index }: { episode: HomeEpisode; index: number }) {
  const reduce = useReducedMotion()
  return (
    <motion.li
      className="group relative grid grid-cols-[84px_1fr_auto] items-center gap-5 border-t border-line py-6 md:grid-cols-[112px_1fr_80px_auto] md:gap-8"
      initial={reduce ? false : { opacity: 0, y: 18 }}
      whileInView={{ opacity: 1, y: 0 }}
      viewport={{ once: true, margin: "-40px" }}
      transition={{ duration: 0.55, delay: Math.min(index, 5) * 0.06, ease }}
    >
      <Link href={`/d/${episode.date}`} className="block overflow-hidden" tabIndex={-1} aria-hidden="true">
        <div className="transition-transform duration-500 ease-out group-hover:scale-[1.06] group-hover:-rotate-2">
          <EpisodeCover coverImageId={episode.coverImageId} title={episode.title} theme={episode.theme} art={episode.art} variant="thumb" />
        </div>
      </Link>
      <div className="min-w-0">
        <p className="hc-eyebrow text-[10px] text-ink/80">{episode.dateLabel}</p>
        <Link href={`/d/${episode.date}`}>
          <h3 className="mt-2 font-serif text-[clamp(21px,2.2vw,28px)] leading-[1.12] tracking-[-0.03em] decoration-1 underline-offset-[6px] group-hover:underline">
            {episode.title}
          </h3>
        </Link>
        <p className="mt-1.5 text-[13px] text-muted-foreground">
          {episode.meta}
          <span className="md:hidden">{episode.duration ? ` · ${episode.duration}` : ""}</span>
        </p>
      </div>
      <span className="hidden font-mono text-[12px] text-muted-foreground tabular-nums md:block">{episode.duration}</span>
      <DockPlayButton track={episode.audioUrl ? { id: episode.id, title: episode.title, src: episode.audioUrl, href: `/d/${episode.date}` } : null} />
    </motion.li>
  )
}

function HowItWorks() {
  // 07 §3.2 home.how.* (Dec 4 public-copy canon): first-person bot voice, no banned terms.
  const steps = [
    "Tag me under a post you don't have time to read. I'll turn it into a short podcast with links to the sources.",
    "Tell me in your own words to save a post for later, or to mix what you've saved into one episode (that uses one take). Up to 5 saved posts, free.",
    "Add a few words to aim it, like 'for designers' or 'for markets'. I'll label the lens; I won't quote you back.",
    "Just tag me. Free, no sign-up.",
  ]
  return (
    <section id="how" aria-labelledby="how-title" className="mt-20 scroll-mt-20 border-t border-line pt-10">
      <h2 id="how-title" className="hc-eyebrow">
        How it works
      </h2>
      <ol className="mt-6 grid gap-6 md:grid-cols-2 lg:grid-cols-4">
        {steps.map((step, index) => (
          <li key={index} className="flex gap-3">
            <span className="font-mono text-[12px] text-muted-foreground tabular-nums">{String(index + 1).padStart(2, "0")}</span>
            <p className="text-[15px] leading-[1.5]">{step}</p>
          </li>
        ))}
      </ol>
    </section>
  )
}

function QuietCta() {
  return (
    <div className="mt-20 flex flex-wrap items-center justify-center gap-x-4 gap-y-2 border-t border-line pt-8 text-[14px]">
      <p className="font-serif text-[26px] tracking-[-0.03em]">Less scrolling. More listening.</p>
      <Link href="/make" className="group inline-flex items-center gap-1 border-b border-ink pb-0.5">
        Make a take <span className="transition-transform duration-200 group-hover:translate-x-1">→</span>
      </Link>
      <span className="text-[12px] text-muted-foreground">
        or just tag me,{" "}
        <a href="https://x.com/HypeCastAI" className="text-ink underline decoration-line underline-offset-4">
          @HypeCastAI
        </a>
        .
      </span>
    </div>
  )
}

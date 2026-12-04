"use client"

import React, { useRef } from "react"
import { CopyLink } from "@/components/copy-link"
import type { DailyChapter } from "@/lib/daily/types"
import type { Script } from "@/lib/types"
import { hostColor, hostName } from "@/components/hosts"

export function DailyPlayer({
  title,
  subtitle,
  date,
  audioUrl,
  transcriptOnly,
  script,
  chapters,
  shareUrl,
  durationSeconds = 0,
}: {
  title: string
  subtitle: string
  date: string
  audioUrl: string | null
  transcriptOnly: boolean
  script: Script
  chapters: DailyChapter[]
  shareUrl: string
  durationSeconds?: number
}) {
  const audioRef = useRef<HTMLAudioElement>(null)
  const words = script.lines.map((line) => line.text.split(/\s+/).filter(Boolean).length)
  const total = words.reduce((sum, count) => sum + count, 0) || 1

  function jump(lineStart: number) {
    const before = words.slice(0, lineStart).reduce((sum, count) => sum + count, 0)
    const audio = audioRef.current
    const duration = audio && Number.isFinite(audio.duration) && audio.duration > 0 ? audio.duration : durationSeconds
    if (audio && duration) audio.currentTime = Math.min(duration, duration * (before / total))
    document.getElementById(`line-${lineStart}`)?.scrollIntoView({ behavior: "smooth", block: "start" })
  }

  return (
    <div>
      <div className="mt-6 flex flex-wrap gap-2">
        {chapters.map((chapter) => (
          <button
            key={chapter.id}
            type="button"
            className="rounded-full border border-border px-3 py-1.5 text-sm text-muted-foreground hover:text-foreground"
            onClick={() => jump(chapter.lineStart)}
          >
            {chapter.label}
          </button>
        ))}
      </div>
      {transcriptOnly || !audioUrl ? (
        <p className="mt-6 rounded-2xl border border-dashed border-border px-5 py-6 text-sm text-muted-foreground">
          Audio isn&apos;t available for this episode. You can read the debate below.
        </p>
      ) : (
        <>
          <p className="mt-6 text-sm font-medium">Play</p>
          <audio ref={audioRef} className="hypecast-player mt-2" controls preload="metadata" src={audioUrl} />
        </>
      )}
      <div className="mt-8 space-y-8">
        {chapters.map((chapter, index) => {
          const end = chapters[index + 1]?.lineStart ?? script.lines.length
          const lines = script.lines.slice(chapter.lineStart, end)
          return (
            <section key={chapter.id} id={`line-${chapter.lineStart}`}>
              <h2 className="font-heading text-2xl">{chapter.label}</h2>
              <ol className="mt-4 space-y-4">
                {lines.map((line, lineIndex) => (
                  <li key={`${chapter.id}-${lineIndex}`} className="flex min-w-0 gap-3">
                    <span className={`w-20 shrink-0 text-xs font-medium ${hostColor(line.speaker)}`}>
                      {hostName(line.speaker)}
                    </span>
                    <p className="min-w-0 text-sm leading-relaxed break-words">{line.text}</p>
                  </li>
                ))}
              </ol>
              {chapter.sources.length > 0 && (
                <div className="mt-3 flex flex-wrap gap-2">
                  {chapter.sources.map((url) => (
                    <a
                      key={url}
                      className="inline-flex max-w-full rounded-full border border-border px-2 py-0.5 text-xs break-all text-muted-foreground"
                      href={url}
                    >
                      {url.replace(/^https?:\/\//, "")}
                    </a>
                  ))}
                </div>
              )}
            </section>
          )
        })}
      </div>
      <div className="mt-8 flex flex-wrap gap-2">
        <a
          className="rounded-full bg-primary px-3 py-1.5 text-sm font-medium text-primary-foreground"
          href={`https://x.com/intent/post?text=${encodeURIComponent(`${title} — HypeCast Daily, ${date}\n${shareUrl}`)}`}
        >
          Share
        </a>
        <CopyLink url={shareUrl} />
      </div>
      <p className="mt-6 text-sm text-muted-foreground">{subtitle}</p>
    </div>
  )
}

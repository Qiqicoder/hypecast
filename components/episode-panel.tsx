"use client"

import { Badge } from "@/components/ui/badge"
import { Button, buttonVariants } from "@/components/ui/button"
import { Progress, ProgressLabel, ProgressValue } from "@/components/ui/progress"
import { estimateMinutes, type Job, type JobStatus } from "@/lib/types"
import { cn } from "cn"

const steps: Array<{ id: "scripting" | "voicing" | "ready"; label: string }> = [
  { id: "scripting", label: "Scripting" },
  { id: "voicing", label: "Voicing" },
  { id: "ready", label: "Ready" },
]

export function EpisodePanel({
  job,
  onGenerateHere,
}: {
  job: Job | null
  onGenerateHere?: () => void
}) {
  if (!job) {
    return (
      <section className="flex min-h-[28rem] flex-col justify-between rounded-2xl border border-dashed border-border bg-card/40 p-6">
        <div>
          <p className="text-xs tracking-[0.16em] text-muted-foreground uppercase">Episode</p>
          <h2 className="mt-3 font-heading text-3xl leading-tight">The show lands here.</h2>
          <p className="mt-3 max-w-md text-sm leading-relaxed text-muted-foreground">
            Script first, then a voice for each line, then one MP3. Mira opens. Ren does not let the headline off easy.
          </p>
        </div>
        <Waveform active={false} />
      </section>
    )
  }

  const minutes = job.script ? estimateMinutes(job.script) : null

  return (
    <section className="flex flex-col gap-5 rounded-2xl bg-card p-5 ring-1 ring-foreground/10 md:p-6">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <p className="text-xs tracking-[0.16em] text-muted-foreground uppercase">
            {job.language === "zh" ? "中文 episode" : "English episode"}
          </p>
          <h2 className="mt-2 font-heading text-2xl leading-tight md:text-3xl">{job.script?.title || job.title}</h2>
        </div>
        <Badge variant={job.status === "error" ? "destructive" : "secondary"}>
          {statusLabel(job.status)}
        </Badge>
      </div>

      {job.status !== "error" && job.status !== "ready" && (
        <div className="space-y-3">
          <Progress value={job.progress}>
            <ProgressLabel className="text-foreground">{job.stageDetail}</ProgressLabel>
            <ProgressValue />
          </Progress>
        </div>
      )}

      <ol className="grid grid-cols-3 gap-2">
        {steps.map((step, index) => {
          const state = stepState(job.status, index)
          return (
            <li
              key={step.id}
              className={cn(
                "rounded-xl border px-3 py-2 text-xs",
                state === "current" && "border-primary/50 bg-primary/10 text-foreground",
                state === "done" && "border-border bg-secondary/60 text-foreground",
                state === "todo" && "border-border text-muted-foreground",
                job.status === "error" && "border-destructive/30 text-destructive",
              )}
            >
              <span className="block font-medium">{step.label}</span>
              <span className="mt-1 block">{state === "done" ? "Done" : state === "current" ? "Now" : "Waiting"}</span>
            </li>
          )
        })}
      </ol>

      {job.status === "error" && (
        <div className="rounded-xl border border-destructive/40 bg-destructive/10 px-4 py-3 text-sm text-destructive">
          {job.error || "The episode failed."}
        </div>
      )}

      {job.status === "ready" && job.audioUrl && (
        <div className="space-y-3 rounded-xl bg-background/50 p-4 ring-1 ring-border">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <Badge>AI-generated voice</Badge>
            <span className="text-xs text-muted-foreground">
              {job.mock
                ? "Demo tones. Add OPENAI_API_KEY for spoken audio."
                : `${job.provider} · ${minutes ? `script ~${minutes} min` : "spoken audio"}`}
            </span>
          </div>
          <audio className="hypecast-player" controls preload="metadata" src={job.audioUrl}>
            <track kind="captions" />
          </audio>
          <div className="flex flex-wrap items-center gap-2">
            <a
              href={`${job.audioUrl}?download=1`}
              download={`hypecast-${job.id}.mp3`}
              className={cn(buttonVariants({ variant: "outline" }), "h-9 px-3")}
            >
              Download MP3
            </a>
            {minutes ? (
              <span className="text-xs text-muted-foreground">Script length, about {minutes} min spoken.</span>
            ) : null}
          </div>
        </div>
      )}

      {job.script ? (
        <div>
          <div className="mb-3 flex items-baseline justify-between gap-3">
            <h3 className="text-sm font-medium">Transcript</h3>
            <span className="text-xs text-muted-foreground">
              {job.voicedLines}/{job.totalLines || job.script.lines.length} lines voiced
            </span>
          </div>
          <ol className="max-h-[28rem] space-y-3 overflow-auto pr-1">
            {job.script.lines.map((line, index) => {
              const voiced = index < job.voicedLines || job.status === "ready"
              const mira = line.speaker === "mira"
              return (
                <li key={`${line.speaker}-${index}`} className={cn("flex gap-3", !voiced && "opacity-45")}>
                  <span
                    className={cn(
                      "mt-0.5 w-14 shrink-0 text-xs font-medium",
                      mira ? "text-host" : "text-skeptic",
                    )}
                  >
                    {mira ? (job.language === "zh" ? "米拉" : "Mira") : job.language === "zh" ? "任" : "Ren"}
                    <span className="mt-0.5 block font-normal text-muted-foreground">
                      {mira ? "Host" : "Skeptic"}
                    </span>
                  </span>
                  <p className="text-sm leading-relaxed">{line.text}</p>
                </li>
              )
            })}
          </ol>
        </div>
      ) : (
        job.status !== "error" && (
          <div className="space-y-2" aria-hidden="true">
            <div className="h-4 w-2/3 rounded bg-muted" />
            <div className="h-4 w-full rounded bg-muted" />
            <div className="h-4 w-5/6 rounded bg-muted" />
          </div>
        )
      )}

      {!job.script && job.status === "error" && onGenerateHere ? (
        <Button type="button" onClick={onGenerateHere}>
          Try again
        </Button>
      ) : null}

      {(job.status === "scripting" || job.status === "voicing" || job.status === "queued") && <Waveform active />}
    </section>
  )
}

export function MissingLanguage({
  language,
  onGenerate,
  busy,
}: {
  language: "en" | "zh"
  onGenerate: () => void
  busy: boolean
}) {
  return (
    <section className="flex min-h-[24rem] flex-col justify-between rounded-2xl border border-dashed border-border bg-card/40 p-6">
      <div>
        <p className="text-xs tracking-[0.16em] text-muted-foreground uppercase">Generated content</p>
        <h2 className="mt-3 font-heading text-3xl leading-tight">
          {language === "zh" ? "No Chinese episode yet." : "No English episode yet."}
        </h2>
        <p className="mt-3 max-w-md text-sm leading-relaxed text-muted-foreground">
          This language has not been generated yet. The story in the form is unchanged.
        </p>
      </div>
      <Button type="button" className="mt-6 w-fit" onClick={onGenerate} disabled={busy}>
        {language === "zh" ? "Write it in 中文" : "Write it in English"}
      </Button>
    </section>
  )
}

function statusLabel(status: JobStatus): string {
  if (status === "queued" || status === "scripting") return "Scripting"
  if (status === "voicing") return "Voicing"
  if (status === "ready") return "Ready"
  return "Error"
}

function stepState(status: JobStatus, index: number): "done" | "current" | "todo" {
  const cursor = status === "queued" || status === "scripting" ? 0 : status === "voicing" ? 1 : status === "ready" ? 2 : 0
  if (status === "error") return "todo"
  if (index < cursor) return "done"
  if (index === cursor) return status === "ready" ? "done" : "current"
  return "todo"
}

function Waveform({ active }: { active: boolean }) {
  return (
    <div className="mt-8 flex h-12 items-end gap-1" aria-hidden="true">
      {Array.from({ length: 18 }, (_, index) => (
        <span
          key={index}
          className={cn("hypecast-bar w-1.5 rounded-full bg-primary/80", !active && "animation-none opacity-40")}
          style={{
            height: `${10 + ((index * 17) % 28)}px`,
            animationDelay: `${index * 0.06}s`,
            animationPlayState: active ? "running" : "paused",
          }}
        />
      ))}
    </div>
  )
}

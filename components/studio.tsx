"use client"

import { useEffect, useRef, useState } from "react"
import { useSearchParams } from "next/navigation"
import { EpisodePanel } from "@/components/episode-panel"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Textarea } from "@/components/ui/textarea"
import { studioSample } from "@/lib/stories/samples"
import { isTerminal, type Job } from "@/lib/types"

interface PublicConfig {
  mock: boolean
  scriptModel: string
  ttsModel: string
  ttsProvider: string
}

export function Studio() {
  const params = useSearchParams()
  const [title, setTitle] = useState("")
  const [text, setText] = useState("")
  const [url, setUrl] = useState("")
  const [storyId, setStoryId] = useState<string | undefined>()
  const [active, setActive] = useState<Job | null>(null)
  const [formError, setFormError] = useState<string | null>(null)
  const [submitting, setSubmitting] = useState(false)
  const [config, setConfig] = useState<PublicConfig | null>(null)
  const hydrated = useRef(false)

  useEffect(() => {
    if (hydrated.current) return
    hydrated.current = true
    const nextTitle = params.get("title")
    const nextText = params.get("text")
    const nextUrl = params.get("url")
    const nextStory = params.get("storyId")
    if (nextTitle) setTitle(nextTitle)
    if (nextText) setText(nextText)
    if (nextUrl) setUrl(nextUrl)
    if (nextStory) setStoryId(nextStory)
  }, [params])

  useEffect(() => {
    let cancelled = false
    void fetch("/api/config")
      .then((response) => response.json())
      .then((payload: PublicConfig) => {
        if (!cancelled) setConfig(payload)
      })
      .catch(() => undefined)
    return () => {
      cancelled = true
    }
  }, [])

  const pendingId = active && !isTerminal(active.status) ? active.id : null

  useEffect(() => {
    if (!pendingId) return
    let stop = false
    const handle = { id: 0 }
    const tick = async () => {
      const response = await fetch(`/api/jobs/${pendingId}`)
      if (response.ok) {
        const next = (await response.json()) as Job
        if (stop) return
        setActive(next)
      }
      if (!stop) handle.id = window.setTimeout(() => void tick(), 1000)
    }
    handle.id = window.setTimeout(() => void tick(), 250)
    return () => {
      stop = true
      window.clearTimeout(handle.id)
    }
  }, [pendingId])

  const busy = submitting || (active ? !isTerminal(active.status) : false)
  const canSubmit = (text.trim().length >= 40 || url.trim().length > 0) && !busy

  async function start() {
    setFormError(null)
    setSubmitting(true)
    try {
      const response = await fetch("/api/jobs", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          title: title.trim(),
          text: text.trim(),
          url: url.trim(),
          // English only (spec 06). The API schema still requires the field.
          language: "en",
          storyId,
        }),
      })
      const payload = (await response.json()) as Job & { error?: string }
      if (!response.ok) throw new Error(payload.error || "Could not start the episode.")
      setActive(payload)
    } catch (error) {
      setFormError(error instanceof Error ? error.message : "Could not start the episode.")
    } finally {
      setSubmitting(false)
    }
  }

  function useSample() {
    setTitle(studioSample.title)
    setText(studioSample.text)
    setUrl(studioSample.url)
    setStoryId(studioSample.id)
    setFormError(null)
  }

  return (
    <main className="mx-auto grid w-full min-w-0 max-w-6xl gap-8 px-4 py-8 md:px-6 md:py-12 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.05fr)] lg:items-start">
      <div className="min-w-0 space-y-6">
        <div className="max-w-xl">
          <p className="text-xs tracking-[0.18em] text-host uppercase">Two hosts, one story</p>
          <h1 className="mt-3 font-heading text-4xl leading-[1.05] tracking-tight md:text-5xl">
            Turn today&apos;s AI story into a show you can play.
          </h1>
          <p className="mt-4 text-sm leading-relaxed text-muted-foreground md:text-base">
            Paste a headline and the text, or a link. Sisyphus covers what&apos;s actually new. Fern tells the story and asks the clarifying question. You get the transcript, then an MP3.
          </p>
        </div>

        {config?.mock && (
          <p className="rounded-xl border border-primary/30 bg-primary/10 px-4 py-3 text-sm leading-relaxed text-foreground">
            Demo mode. The script is a template and the audio is a pair of tones, so the path runs without a key. Set{" "}
            <span className="font-mono text-xs">OPENAI_API_KEY</span> for a real conversation and spoken voices.
          </p>
        )}

        <form
          className="min-w-0 space-y-4 rounded-2xl bg-card p-5 ring-1 ring-foreground/10"
          onSubmit={(event) => {
            event.preventDefault()
            void start()
          }}
        >
          <label className="block space-y-1.5">
            <span className="text-sm">Title</span>
            <Input
              value={title}
              onChange={(event) => setTitle(event.target.value)}
              placeholder="Gemini 4 Live ships with translation"
              className="h-10 max-w-full"
              maxLength={200}
            />
          </label>

          <label className="block space-y-1.5">
            <span className="text-sm">Link</span>
            <Input
              value={url}
              onChange={(event) => setUrl(event.target.value)}
              placeholder="https://"
              className="h-10 max-w-full"
              inputMode="url"
              maxLength={2000}
            />
          </label>

          <label className="block space-y-1.5">
            <span className="flex items-baseline justify-between gap-3 text-sm">
              Story
              <span className="text-xs text-muted-foreground">{text.trim().length} characters</span>
            </span>
            <Textarea
              value={text}
              onChange={(event) => setText(event.target.value)}
              placeholder="Paste the post, the paper abstract, or the part you want them to argue about."
              className="field-sizing-fixed min-h-40 w-full max-w-full"
              maxLength={20000}
            />
          </label>

          {formError && <p className="text-sm text-destructive">{formError}</p>}

          <div className="flex flex-wrap items-center gap-2">
            <Button type="submit" className="h-10 px-4" disabled={!canSubmit}>
              {busy ? "Making the episode" : "Make the episode"}
            </Button>
            <Button type="button" variant="outline" className="h-10 px-4" onClick={useSample}>
              Use a sample story
            </Button>
          </div>
          <p className="text-xs leading-relaxed text-muted-foreground">
            About four to six minutes when a model writes it. Hosts are Sisyphus and Fern. English only. Voices and scripts are AI-generated.
            {config && !config.mock ? ` Script model ${config.scriptModel}. Voice model ${config.ttsModel}.` : ""}
          </p>
        </form>
      </div>

      <div className="min-w-0 lg:sticky lg:top-20">
        {active ? (
          <EpisodePanel job={active} onGenerateHere={() => void start()} />
        ) : (
          <EpisodePanel job={null} />
        )}
      </div>
    </main>
  )
}

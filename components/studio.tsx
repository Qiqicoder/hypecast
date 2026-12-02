"use client"

import { useEffect, useRef, useState } from "react"
import { useSearchParams } from "next/navigation"
import { EpisodePanel, MissingLanguage } from "@/components/episode-panel"
import { useContentLanguage } from "@/components/content-language"
import { LanguageToggle } from "@/components/language-toggle"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Textarea } from "@/components/ui/textarea"
import { studioSample } from "@/lib/stories/samples"
import { isTerminal, type Job, type Language } from "@/lib/types"

interface PublicConfig {
  mock: boolean
  scriptModel: string
  ttsModel: string
  ttsProvider: string
}

export function Studio() {
  const params = useSearchParams()
  const { language, setLanguage } = useContentLanguage()
  const [title, setTitle] = useState("")
  const [text, setText] = useState("")
  const [url, setUrl] = useState("")
  const [storyId, setStoryId] = useState<string | undefined>()
  const [episodes, setEpisodes] = useState<Partial<Record<Language, Job>>>({})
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
    const nextLang = params.get("lang")
    const nextStory = params.get("storyId")
    if (nextTitle) setTitle(nextTitle)
    if (nextText) setText(nextText)
    if (nextUrl) setUrl(nextUrl)
    if (nextStory) setStoryId(nextStory)
    if (nextLang === "zh" || nextLang === "en") setLanguage(nextLang)
  }, [params, setLanguage])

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

  const pendingKey = Object.values(episodes)
    .filter((job): job is Job => Boolean(job) && !isTerminal(job.status))
    .map((job) => job.id)
    .join(",")

  useEffect(() => {
    if (!pendingKey) return
    let stop = false
    const handle = { id: 0 }
    const tick = async () => {
      const ids = pendingKey.split(",")
      await Promise.all(
        ids.map(async (id) => {
          const response = await fetch(`/api/jobs/${id}`)
          if (!response.ok) return
          const next = (await response.json()) as Job
          if (stop) return
          setEpisodes((current) => ({ ...current, [next.language]: next }))
        }),
      )
      if (!stop) handle.id = window.setTimeout(() => void tick(), 1000)
    }
    handle.id = window.setTimeout(() => void tick(), 250)
    return () => {
      stop = true
      window.clearTimeout(handle.id)
    }
  }, [pendingKey])

  const active = episodes[language] ?? null
  const other = episodes[language === "en" ? "zh" : "en"]
  const busy = submitting || (active ? !isTerminal(active.status) : false)
  const canSubmit = (text.trim().length >= 40 || url.trim().length > 0) && !busy

  async function start(target = language) {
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
          language: target,
          storyId,
        }),
      })
      const payload = (await response.json()) as Job & { error?: string }
      if (!response.ok) throw new Error(payload.error || "Could not start the episode.")
      setEpisodes((current) => ({ ...current, [target]: payload }))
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
            Paste a headline and the text, or a link. Mira hosts. Ren takes the other side. You get the transcript, then an MP3.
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
            void start(language)
          }}
        >
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <p className="text-sm font-medium">Episode language</p>
              <p className="text-xs text-muted-foreground">This toggle changes the generated script and the desk briefs.</p>
            </div>
            <LanguageToggle value={language} onChange={setLanguage} label="Episode language" />
          </div>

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
            About four to six minutes when a model writes it. Hosts are Mira and Ren. The audio is labeled as an AI-generated voice.
            {config && !config.mock ? ` Script model ${config.scriptModel}. Voice model ${config.ttsModel}.` : ""}
          </p>
        </form>
      </div>

      <div className="min-w-0 lg:sticky lg:top-20">
        {active ? (
          <EpisodePanel job={active} onGenerateHere={() => void start(language)} />
        ) : other ? (
          <MissingLanguage language={language} busy={submitting} onGenerate={() => void start(language)} />
        ) : (
          <EpisodePanel job={null} />
        )}
      </div>
    </main>
  )
}

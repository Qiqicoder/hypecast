"use client"

import { Asterisk } from "@/components/hc/brand-mark"
import React from "react"
import { AnimatePresence, motion, useReducedMotion } from "motion/react"
import { useRouter } from "next/navigation"
import { useEffect, useMemo, useRef, useState } from "react"

interface Parsed {
  url: string
  id: string
  author: string
}

const MAX = 3

function parse(raw: string): { links: Parsed[]; invalid: string[]; duplicates: number } {
  const tokens = raw.split(/[\s,]+/).filter(Boolean)
  const links: Parsed[] = []
  const invalid: string[] = []
  let duplicates = 0
  for (const token of tokens) {
    try {
      const url = new URL(token)
      const host = url.hostname.toLowerCase().replace(/^(www|mobile)\./, "")
      const match = url.pathname.match(/^\/(?:([A-Za-z0-9_]{1,15})\/status|i\/web\/status)\/(\d+)/)
      if (url.protocol !== "https:" || !["x.com", "twitter.com"].includes(host) || !match) throw new Error("bad")
      const id = match[2]!
      if (links.some((link) => link.id === id)) {
        duplicates += 1
        continue
      }
      links.push({ id, author: match[1] ?? "", url: `https://x.com/${match[1] ?? "i/web"}/status/${id}` })
    } catch {
      invalid.push(token)
    }
  }
  return { links, invalid, duplicates }
}

export interface StoryHint {
  title: string
  /** An X post about this story, when the Daily has one. Otherwise the chip opens an X search. */
  post: string | null
}

export function Composer({ hints = [] }: { hints?: StoryHint[] }) {
  const reduce = useReducedMotion()
  const [draft, setDraft] = useState("")
  const [focused, setFocused] = useState(false)
  const [submitted, setSubmitted] = useState<Parsed[] | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [copied, setCopied] = useState(false)
  const [sending, setSending] = useState(false)
  const router = useRouter()
  const challenge = useTurnstile()
  const area = useRef<HTMLTextAreaElement | null>(null)
  const parsed = useMemo(() => parse(draft), [draft])

  // Grow with the content, including links added from the suggestion chips.
  useEffect(() => {
    const node = area.current
    if (!node) return
    node.style.height = "auto"
    node.style.height = `${Math.min(320, node.scrollHeight)}px`
  }, [draft])
  const ready = parsed.links.length > 0 && parsed.invalid.length === 0 && parsed.links.length <= MAX

  const submit = async () => {
    if (sending) return
    if (!parsed.links.length) return setError("Paste at least one X post link to get started.")
    if (parsed.invalid.length) return setError("Use full post links like https://x.com/name/status/123. Profiles and other sites aren't supported.")
    if (parsed.links.length > MAX) return setError(`Up to ${MAX} posts at a time.`)
    if (challenge.enabled && !challenge.token) return setError("One moment, checking you're not a bot…")
    setError(null)
    setSending(true)
    try {
      const response = await fetch("/api/takes", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ urls: parsed.links.map((link) => link.url), turnstileToken: challenge.token ?? undefined }),
      })
      const payload = (await response.json().catch(() => ({}))) as { url?: string; error?: string; code?: string }
      if (response.ok && payload.url) {
        router.push(payload.url)
        return
      }
      // Web takes switched off: hand the links to X instead.
      if (payload.code === "disabled" || payload.code === "not_configured") setSubmitted(parsed.links)
      else setError(payload.error ?? "Something went wrong. Try again in a moment.")
      setSending(false)
    } catch {
      setError("Couldn't reach HypeCast. Check your connection and try again.")
      setSending(false)
    } finally {
      challenge.reset()
    }
  }

  const copyBot = async () => {
    try {
      await navigator.clipboard.writeText("@HypeCastAI")
      setCopied(true)
      window.setTimeout(() => setCopied(false), 1600)
    } catch {}
  }

  return (
    <main className="mx-auto w-full max-w-[860px] px-5 pt-14 pb-24 md:px-10 md:pt-20">
      <div className="text-center">
        <motion.p className="hc-eyebrow" initial={reduce ? false : { opacity: 0 }} animate={{ opacity: 1 }}>
          From a thread to a conversation
        </motion.p>
        <motion.h1
          className="hc-display mt-5 text-[clamp(52px,7vw,92px)]"
          initial={reduce ? false : { opacity: 0, y: 24 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.7, ease: [0.22, 1, 0.36, 1] }}
        >
          What&apos;s on your <em>mind?</em>
        </motion.h1>
        <p className="mt-4 text-[16px] text-muted-foreground">Paste a post. I&apos;ll turn it into a short podcast with links to the sources.</p>
      </div>

      <motion.form
        className="mt-10"
        onSubmit={(event) => {
          event.preventDefault()
          void submit()
        }}
        initial={reduce ? false : { opacity: 0, y: 20 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.7, delay: 0.12, ease: [0.22, 1, 0.36, 1] }}
      >
        <motion.div
          className="rounded-[26px] bg-white p-5 ring-1"
          animate={{
            boxShadow: focused
              ? "0 0 0 4px rgba(102,140,245,0.14), 0 18px 50px -24px rgba(34,34,31,0.35)"
              : "0 0 0 0 rgba(102,140,245,0), 0 10px 30px -22px rgba(34,34,31,0.25)",
          }}
          style={{ ["--tw-ring-color" as string]: focused ? "#9eb3ef" : "#deded5" }}
          transition={{ duration: 0.25 }}
        >
          <label htmlFor="links" className="sr-only">
            X post links
          </label>
          <textarea
            id="links"
            ref={area}
            value={draft}
            rows={3}
            spellCheck={false}
            onFocus={() => setFocused(true)}
            onBlur={() => setFocused(false)}
            onChange={(event) => {
              setDraft(event.target.value)
              setError(null)
              setSubmitted(null)
            }}
            onKeyDown={(event) => {
              if (event.key === "Enter" && (event.metaKey || event.ctrlKey)) void submit()
            }}
            placeholder={"Paste an X post link…\nOne link, or a few that belong together."}
            className="block w-full resize-none bg-transparent text-[17px] leading-[1.7] outline-none placeholder:text-[#9a9a90]"
          />

          <AnimatePresence initial={false}>
            {parsed.links.length ? (
              <motion.ul layout className="mt-3 flex flex-wrap gap-2" initial={{ opacity: 0, height: 0 }} animate={{ opacity: 1, height: "auto" }} exit={{ opacity: 0, height: 0 }}>
                <AnimatePresence initial={false}>
                  {parsed.links.map((link, index) => (
                    <motion.li
                      key={link.id}
                      layout
                      initial={{ opacity: 0, scale: 0.8, y: 6 }}
                      animate={{ opacity: 1, scale: 1, y: 0 }}
                      exit={{ opacity: 0, scale: 0.8 }}
                      transition={{ type: "spring", stiffness: 500, damping: 30, delay: index * 0.03 }}
                      className="inline-flex items-center gap-2 rounded-full bg-[#f1f0ea] py-1.5 pr-3 pl-1.5 text-[12px]"
                    >
                      <span className="grid size-6 place-items-center rounded-full bg-ink text-[11px] text-paper">𝕏</span>
                      {link.author ? `@${link.author}` : "post"} · <span className="font-mono text-muted-foreground">…{link.id.slice(-5)}</span>
                    </motion.li>
                  ))}
                </AnimatePresence>
              </motion.ul>
            ) : null}
          </AnimatePresence>

          <div className="mt-4 flex items-center justify-between gap-4">
            <AnimatePresence mode="wait" initial={false}>
              <motion.span
                key={parsed.links.length}
                initial={{ opacity: 0, y: 6 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -6 }}
                className="text-[12px] text-muted-foreground"
              >
                {parsed.links.length
                  ? `${parsed.links.length} ${parsed.links.length === 1 ? "thread" : "threads"} · one conversation${parsed.duplicates ? ` · ${parsed.duplicates} duplicate removed` : ""}`
                  : "One or more X links"}
              </motion.span>
            </AnimatePresence>
            <motion.button
              type="submit"
              aria-label="Make a take"
              whileHover={ready ? { scale: 1.03, y: -1 } : undefined}
              whileTap={ready ? { scale: 0.95 } : undefined}
              animate={{ backgroundColor: ready ? "#22221f" : "#d9d8d0", color: ready ? "#faf9f5" : "#8d8d84" }}
              transition={{ type: "spring", stiffness: 500, damping: 30 }}
              className="inline-flex items-center gap-2.5 rounded-full py-2.5 pr-2.5 pl-5 text-[14px] font-medium"
            >
              {sending ? "Starting…" : "Make a take"}
              <motion.span
                className="grid size-7 place-items-center rounded-full bg-orange text-ink"
                animate={sending ? { rotate: 360 } : { rotate: ready ? 0 : -90 }}
                transition={sending ? { duration: 0.9, repeat: Infinity, ease: "linear" } : { type: "spring", stiffness: 300, damping: 20 }}
              >
                {sending ? <Asterisk size={14} /> : "↑"}
              </motion.span>
            </motion.button>
          </div>
        </motion.div>

        <div className="mt-3 flex items-center justify-between gap-4 px-2 text-[12px] text-muted-foreground">
          <p>No account. No history. Just a link to your take. Up to {MAX} posts.</p>
        </div>
        {challenge.enabled ? <div ref={challenge.ref} className="mt-3 flex justify-center" /> : null}
        {hints.length ? (
          <div className="mt-7">
            <p className="px-2 text-[11px] font-semibold tracking-[0.14em] text-ink/50 uppercase">From today&apos;s Daily</p>
            <ul className="mt-3 flex flex-wrap gap-2">
              {hints.map((hint, index) => {
                const added = Boolean(hint.post && parsed.links.some((link) => hint.post!.includes(link.id)))
                const body = (
                  <>
                    <span className="max-w-[34ch] truncate">{hint.title}</span>
                    <span
                      className={`grid size-5 shrink-0 place-items-center rounded-full text-[11px] transition-colors ${
                        added ? "bg-cobalt text-white" : "bg-ink/5 text-ink/60 group-hover:bg-ink group-hover:text-paper"
                      }`}
                      aria-hidden="true"
                    >
                      {hint.post ? (added ? "✓" : "+") : "↗"}
                    </span>
                  </>
                )
                const cls =
                  "group inline-flex cursor-pointer items-center gap-2 rounded-full bg-white py-2 pr-2 pl-4 text-[13px] ring-1 ring-line transition-[box-shadow,transform,background-color] duration-200 hover:-translate-y-0.5 hover:shadow-[0_10px_24px_-14px_rgba(34,34,31,0.5)] hover:ring-ink/25 active:translate-y-0 active:scale-[0.97]"
                return (
                  <motion.li
                    key={hint.title}
                    initial={reduce ? false : { opacity: 0, y: 8 }}
                    animate={{ opacity: 1, y: 0 }}
                    transition={{ delay: 0.25 + index * 0.05, duration: 0.4 }}
                  >
                    {hint.post ? (
                      <button
                        type="button"
                        className={`${cls} ${added ? "ring-cobalt/40" : ""}`}
                        title="Add this post"
                        onClick={() => {
                          if (added) return
                          setDraft((value) => (value.trim() ? `${value.trim()}\n${hint.post}` : hint.post!))
                          setError(null)
                          setSubmitted(null)
                        }}
                      >
                        {body}
                      </button>
                    ) : (
                      <a
                        className={cls}
                        href={`https://x.com/search?q=${encodeURIComponent(hint.title)}&f=top`}
                        target="_blank"
                        rel="noreferrer"
                        title="Find a thread about this on X, then reply @HypeCastAI there"
                      >
                        {body}
                      </a>
                    )}
                  </motion.li>
                )
              })}
            </ul>
          </div>
        ) : null}
        <AnimatePresence>
          {error ? (
            <motion.p role="alert" initial={{ opacity: 0, x: -6 }} animate={{ opacity: 1, x: [6, -4, 2, 0] }} exit={{ opacity: 0 }} className="mt-3 px-2 text-[13px] text-destructive">
              {error}
            </motion.p>
          ) : null}
        </AnimatePresence>
      </motion.form>

      <AnimatePresence>
        {submitted ? (
          <motion.section
            key="handoff"
            initial={{ opacity: 0, y: 18 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: 10 }}
            transition={{ duration: 0.45, ease: [0.22, 1, 0.36, 1] }}
            className="mt-8 rounded-[26px] bg-acid/45 p-6 ring-1 ring-ink/10"
          >
            <p className="font-serif text-[26px] leading-tight tracking-[-0.03em]">
              Or just tag me <em>on X.</em>
            </p>
            <p className="mt-2 max-w-[56ch] text-[14px] text-ink/75">
              I couldn&apos;t start this on the web just now. Tag me under the post and I&apos;ll send the link back.
            </p>
            <ul className="mt-5 space-y-2">
              {submitted.map((link, index) => (
                <motion.li
                  key={link.id}
                  initial={{ opacity: 0, x: -8 }}
                  animate={{ opacity: 1, x: 0 }}
                  transition={{ delay: 0.1 + index * 0.06 }}
                  className="flex items-center gap-3 rounded-2xl bg-white/80 px-4 py-3"
                >
                  <span className="min-w-0 flex-1 truncate text-[13px]">{link.url}</span>
                  <a
                    href={`https://x.com/intent/post?in_reply_to=${link.id}&text=${encodeURIComponent("@HypeCastAI ")}`}
                    target="_blank"
                    rel="noreferrer"
                    className="group inline-flex shrink-0 items-center gap-1.5 rounded-full bg-ink px-4 py-2 text-[12px] text-paper transition-colors hover:bg-[#33332e]"
                  >
                    Reply with @HypeCastAI
                    <span className="transition-transform duration-200 group-hover:translate-x-0.5 group-hover:-translate-y-0.5">↗</span>
                  </a>
                </motion.li>
              ))}
            </ul>
          </motion.section>
        ) : null}
      </AnimatePresence>

      <div className="mt-12 border-t border-line pt-7 text-center">
        <span className="hc-eyebrow text-[10px] text-muted-foreground">Or, right where you found it</span>
        <p className="mt-3 text-[15px]">
          Just tag me. Reply{" "}
          <button type="button" onClick={copyBot} className="relative border-b border-ink font-medium">
            @HypeCastAI
            <AnimatePresence>
              {copied ? (
                <motion.span
                  initial={{ opacity: 0, y: 6 }}
                  animate={{ opacity: 1, y: -2 }}
                  exit={{ opacity: 0 }}
                  className="absolute -top-8 left-1/2 -translate-x-1/2 rounded-md bg-ink px-2 py-1 text-[11px] whitespace-nowrap text-paper"
                >
                  Copied
                </motion.span>
              ) : null}
            </AnimatePresence>
          </button>{" "}
          under a thread on X.
        </p>
      </div>
    </main>
  )
}

declare global {
  interface Window {
    turnstile?: {
      render: (element: HTMLElement, options: Record<string, unknown>) => string
      reset: (id?: string) => void
      remove: (id?: string) => void
    }
    __hcTurnstileLoading?: Promise<void>
  }
}

/**
 * Cloudflare Turnstile (free). Invisible for most people ("interaction-only"); it only
 * shows a checkbox when Cloudflare is unsure. Tokens are single-use, so it resets after
 * every submit. Off when NEXT_PUBLIC_TURNSTILE_SITE_KEY is not set.
 */
function useTurnstile() {
  const siteKey = process.env.NEXT_PUBLIC_TURNSTILE_SITE_KEY
  const ref = useRef<HTMLDivElement | null>(null)
  const widget = useRef<string | null>(null)
  const [token, setToken] = useState<string | null>(null)

  useEffect(() => {
    if (!siteKey || !ref.current) return
    let cancelled = false
    const load =
      window.__hcTurnstileLoading ??
      (window.__hcTurnstileLoading = new Promise<void>((resolve, reject) => {
        const script = document.createElement("script")
        script.src = "https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit"
        script.async = true
        script.onload = () => resolve()
        script.onerror = () => reject(new Error("turnstile"))
        document.head.appendChild(script)
      }))
    load
      .then(() => {
        if (cancelled || !ref.current || !window.turnstile) return
        widget.current = window.turnstile.render(ref.current, {
          sitekey: siteKey,
          action: "make-take",
          appearance: "interaction-only",
          theme: "light",
          callback: (value: string) => setToken(value),
          "expired-callback": () => setToken(null),
          "error-callback": () => setToken(null),
        })
      })
      .catch(() => undefined)
    return () => {
      cancelled = true
      if (widget.current) window.turnstile?.remove(widget.current)
      widget.current = null
    }
  }, [siteKey])

  return {
    enabled: Boolean(siteKey),
    ref,
    token,
    reset: () => {
      setToken(null)
      if (widget.current) window.turnstile?.reset(widget.current)
    },
  }
}

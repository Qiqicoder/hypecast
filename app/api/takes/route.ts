import { after, NextResponse } from "next/server"
import { z } from "zod"
import {
  clientIp,
  createWebTake,
  MAX_WEB_LINKS,
  parseXPostLinks,
  turnstileConfigured,
  verifyTurnstile,
  webTakesEnabled,
} from "@/lib/flash/web"

export const runtime = "nodejs"
export const dynamic = "force-dynamic"

const body = z.object({
  urls: z.array(z.string().max(500)).min(1).max(10),
  turnstileToken: z.string().max(2048).optional(),
})

const NO_STORE = { "Cache-Control": "no-store" }

function fail(status: number, code: string, message: string, headers: Record<string, string> = {}) {
  return NextResponse.json({ error: message, code }, { status, headers: { ...NO_STORE, ...headers } })
}

/**
 * POST /api/takes { urls: string[], turnstileToken?: string }
 * 201 { id, url, reused: false } | 200 { id, url, reused: true }
 * Errors carry { code } so the page can explain what happened.
 */
export async function POST(request: Request) {
  if (!webTakesEnabled()) return fail(503, "disabled", "Web takes aren't open yet. Reply @HypeCastAI on X instead.")

  // Only this site's own pages may submit (blocks drive-by cross-site posts). Browsers send
  // Origin on every POST, so a missing Origin (scripted clients) or "null" is rejected too.
  // The expected host is the host of the request URL. Forwarded-host headers are not trusted.
  const origin = request.headers.get("origin")
  const self = new URL(request.url)
  let originHost: string | null = null
  try {
    originHost = origin ? new URL(origin).host : null
  } catch {
    originHost = null
  }
  if (!originHost || originHost !== self.host) {
    return fail(403, "origin", "Submit takes from the HypeCast site.")
  }

  let input: z.infer<typeof body>
  try {
    input = body.parse(await request.json())
  } catch {
    return fail(400, "bad_request", "Send { urls: [...] }.")
  }

  const links = parseXPostLinks(input.urls)
  if (links.invalid.length) return fail(400, "invalid_link", "Use full X post links, like https://x.com/name/status/123.")
  if (!links.ids.length) return fail(400, "no_links", "Paste at least one X post link.")
  if (links.ids.length > MAX_WEB_LINKS) return fail(400, "too_many", `Up to ${MAX_WEB_LINKS} posts per take.`)

  const ip = clientIp(request.headers)

  if (turnstileConfigured()) {
    const check = await verifyTurnstile(input.turnstileToken, ip, { expectedHost: self.hostname })
    if (!check.ok) return fail(403, "challenge", "Please complete the check and try again.", { "X-Challenge-Reason": check.reason ?? "failed" })
  } else if (process.env.NODE_ENV === "production" && process.env.VERCEL_ENV === "production") {
    return fail(503, "not_configured", "Web takes need the bot check configured.")
  }

  try {
    const outcome = await createWebTake(links.ids, ip)
    switch (outcome.kind) {
      case "paused":
        return fail(423, "paused", "HypeCast is paused right now.")
      case "capacity":
        return fail(503, "capacity", "HypeCast is at capacity today. Try again tomorrow.", { "Retry-After": "3600" })
      case "limited": {
        const { rule, retryAfterSeconds } = outcome.admission
        const message =
          rule === "burst"
            ? "One take a minute, please."
            : rule === "global"
              ? "Today's web takes are used up. Try again tomorrow, or reply @HypeCastAI on X."
              : "You've used today's web takes. They reset at midnight PT."
        return fail(429, `limit_${rule}`, message, { "Retry-After": String(retryAfterSeconds) })
      }
      case "existing":
        return NextResponse.json({ id: outcome.job.id, url: `/e/${outcome.job.id}`, reused: true }, { status: 200, headers: NO_STORE })
      case "created": {
        try {
          after(() => kickWorker(self.origin))
        } catch {
          // Outside a request scope (tests, scripts): the next cron tick picks it up.
          void kickWorker(self.origin)
        }
        return NextResponse.json({ id: outcome.job.id, url: `/e/${outcome.job.id}`, reused: false }, { status: 201, headers: NO_STORE })
      }
    }
  } catch (error) {
    console.error("web take failed", error)
    return fail(500, "error", "Something went wrong on our side. Try again in a moment.")
  }
}

/** Start the worker now instead of waiting for the next cron tick (same as poll-mentions). */
async function kickWorker(origin: string) {
  const secret = process.env.CRON_SECRET?.trim()
  if (!secret) return
  await fetch(`${origin}/api/cron/flash-worker`, { method: "POST", headers: { Authorization: `Bearer ${secret}` } }).catch((error: unknown) =>
    console.error("flash-worker kick failed", error),
  )
}

import { createHash, createHmac, randomUUID } from "node:crypto"
import { isIP } from "node:net"
import { ESTIMATED_POSTS_PER_STORY, hypecastPaused, intEnv, pacificDay, readCap } from "@/lib/flash/limits"
import { insertFlash, listFlashes, usageFor } from "@/lib/flash/store"
import type { FlashJob } from "@/lib/flash/types"
import { admit, type Admission, type QuotaRule } from "@/lib/flash/web-quota"

/**
 * Anonymous web takes (/make).
 *
 * Defence in layers, all free:
 *  1. Origin check: only this site's pages may POST.
 *  2. Cloudflare Turnstile: a bot challenge, verified server-side (single-use token,
 *     expected action, expected hostname).
 *  3. Content-addressed dedupe: the same links on the same day return the take that
 *     already exists, without spending quota or X reads.
 *  4. Atomic multi-window quota (per IP burst, per IP per day, per network per day,
 *     whole site per day), keyed by HMAC(ip) with a salt that rotates daily, so no raw
 *     IP is stored and buckets cannot be linked across days.
 *  5. Cost admission: refuse before spending if today's X read budget cannot cover it.
 * Web takes never post to X.
 */

export const MAX_WEB_LINKS = 3
const X_POST = /^\/(?:([A-Za-z0-9_]{1,15})\/status|i\/web\/status|i\/status)\/(\d{1,25})\/?$/

export function webTakesEnabled(): boolean {
  return process.env.WEB_TAKES_ENABLED === "true"
}

export function turnstileConfigured(): boolean {
  return Boolean(process.env.TURNSTILE_SECRET_KEY?.trim())
}

export interface ParsedLinks {
  ids: string[]
  invalid: string[]
  duplicates: number
}

/** Accepts x.com / twitter.com post links (with or without www/mobile), dedupes by post id. */
export function parseXPostLinks(urls: string[]): ParsedLinks {
  const ids: string[] = []
  const invalid: string[] = []
  let duplicates = 0
  for (const raw of urls.map((value) => value.trim()).filter(Boolean)) {
    try {
      const url = new URL(raw)
      const host = url.hostname.toLowerCase().replace(/^(www|mobile)\./, "")
      const match = url.pathname.match(X_POST)
      if (url.protocol !== "https:" || !["x.com", "twitter.com"].includes(host) || !match || url.username || url.password) {
        invalid.push(raw)
        continue
      }
      const id = match[2]!
      if (ids.includes(id)) duplicates += 1
      else ids.push(id)
    } catch {
      invalid.push(raw)
    }
  }
  return { ids, invalid, duplicates }
}

/** Order-independent identity of a submission. */
export function webKey(ids: string[]): string {
  return createHash("sha256").update([...ids].sort().join(",")).digest("hex").slice(0, 32)
}

/**
 * Client address as seen by Vercel's edge. `x-vercel-forwarded-for` and `x-real-ip` are
 * set by the platform and cannot be supplied by the client; the first hop of
 * `x-forwarded-for` is only a fallback for other hosts and local runs.
 */
export function clientIp(headers: Headers): string {
  const candidates = [
    headers.get("x-vercel-forwarded-for")?.split(",")[0],
    headers.get("x-real-ip"),
    headers.get("x-forwarded-for")?.split(",")[0],
  ]
  for (const candidate of candidates) {
    const value = candidate?.trim()
    if (value && isIP(value)) return value
  }
  return "0.0.0.0"
}

/** /24 for IPv4, /48 for IPv6: one household or small office, roughly. */
export function networkOf(ip: string): string {
  if (isIP(ip) === 4) return ip.split(".").slice(0, 3).join(".") + ".0/24"
  const groups = expandIpv6(ip)
  return groups.slice(0, 3).join(":") + "::/48"
}

function expandIpv6(ip: string): string[] {
  const [head = "", tail = ""] = ip.split("::")
  const left = head ? head.split(":") : []
  const right = tail ? tail.split(":") : []
  const fill = Array(Math.max(0, 8 - left.length - right.length)).fill("0")
  return [...left, ...fill, ...right].map((group) => group.toLowerCase().padStart(4, "0"))
}

/** HMAC with a salt that changes every Pacific day: counts work within a day, never across days. */
export function anonymise(value: string, day: string): string {
  const secret = process.env.WEB_TAKE_SALT?.trim() || process.env.CRON_SECRET?.trim() || "hypecast-dev-salt"
  return createHmac("sha256", `${secret}|${day}`).update(value).digest("base64url").slice(0, 22)
}

export function quotaRules(ip: string, now: Date): QuotaRule[] {
  const day = pacificDay(now)
  const nextDay = nextPacificMidnight(now)
  const minute = Math.floor(now.getTime() / 60_000)
  const ipKey = anonymise(ip, day)
  const netKey = anonymise(networkOf(ip), day)
  return [
    { name: "burst", bucket: `ip:${ipKey}`, window: `min:${minute}`, limit: intEnv("WEB_TAKES_PER_IP_MINUTE", 1), resetsAt: new Date((minute + 1) * 60_000) },
    { name: "ip", bucket: `ip:${ipKey}`, window: `day:${day}`, limit: intEnv("WEB_TAKES_PER_IP_DAY", 3), resetsAt: nextDay },
    { name: "network", bucket: `net:${netKey}`, window: `day:${day}`, limit: intEnv("WEB_TAKES_PER_NETWORK_DAY", 8), resetsAt: nextDay },
    { name: "global", bucket: "all", window: `day:${day}`, limit: intEnv("WEB_TAKES_DAILY_CAP", 20), resetsAt: nextDay },
  ]
}

/** The next midnight in America/Los_Angeles, as an absolute time. */
export function nextPacificMidnight(now: Date): Date {
  const today = pacificDay(now)
  // Step forward in 15-minute increments until the Pacific day changes (handles DST).
  let probe = new Date(Math.floor(now.getTime() / 900_000) * 900_000)
  while (pacificDay(probe) === today) probe = new Date(probe.getTime() + 900_000)
  return probe
}

export interface TurnstileResult {
  ok: boolean
  reason?: string
}

/** Server-side Turnstile check. Tokens are single-use and expire after 300 s. */
export async function verifyTurnstile(
  token: string | undefined,
  ip: string,
  options: { fetchImpl?: typeof fetch; expectedHost?: string } = {},
): Promise<TurnstileResult> {
  const secret = process.env.TURNSTILE_SECRET_KEY?.trim()
  if (!secret) return { ok: false, reason: "not_configured" }
  if (!token || token.length > 2048) return { ok: false, reason: "missing_token" }
  const fetchImpl = options.fetchImpl ?? fetch
  const body = new URLSearchParams({ secret, response: token, idempotency_key: randomUUID() })
  if (ip !== "0.0.0.0") body.set("remoteip", ip)
  try {
    const response = await fetchImpl("https://challenges.cloudflare.com/turnstile/v0/siteverify", {
      method: "POST",
      body,
      signal: AbortSignal.timeout(8000),
    })
    const result = (await response.json()) as { success?: boolean; action?: string; hostname?: string; "error-codes"?: string[] }
    if (!result.success) return { ok: false, reason: result["error-codes"]?.[0] ?? "failed" }
    // Both fields are present on every successful siteverify response; require them to match
    // instead of skipping the check when they are absent.
    if (result.action !== "make-take") return { ok: false, reason: "wrong_action" }
    // No localhost exception: a widget that lists localhost could otherwise mint tokens for prod.
    if (options.expectedHost && result.hostname !== options.expectedHost) {
      return { ok: false, reason: "wrong_hostname" }
    }
    return { ok: true }
  } catch {
    return { ok: false, reason: "unreachable" }
  }
}

export type WebTakeOutcome =
  | { kind: "created"; job: FlashJob }
  | { kind: "existing"; job: FlashJob }
  | { kind: "limited"; admission: Extract<Admission, { ok: false }> }
  | { kind: "capacity" }
  | { kind: "paused" }

/** Dedupe → admission → cost check → insert. The caller has already validated input and Turnstile. */
export async function createWebTake(ids: string[], ip: string, now = new Date()): Promise<WebTakeOutcome> {
  if (hypecastPaused()) return { kind: "paused" }
  const day = pacificDay(now)
  const key = webKey(ids)

  const existing = (await listFlashes()).find(
    (job) =>
      job.cachedText.origin === "web" &&
      job.cachedText.webKey === key &&
      pacificDay(new Date(job.receivedAt)) === day &&
      job.status !== "failed" &&
      job.status !== "skipped",
  )
  if (existing) return { kind: "existing", job: existing }

  // reads counts posts returned by X. A link costs about ESTIMATED_POSTS_PER_STORY posts
  // (the post, a quoted post, 10 replies and a share of one 10-post related search).
  const usage = await usageFor(day)
  if (usage.reads + ids.length * ESTIMATED_POSTS_PER_STORY > readCap()) return { kind: "capacity" }

  const admission = await admit(quotaRules(ip, now), now)
  if (!admission.ok) return { kind: "limited", admission }

  const id = randomUUID()
  const iso = now.toISOString()
  const job: FlashJob = {
    id,
    mentionId: `web:${id}`,
    xUserId: "web",
    handle: "",
    conversationId: ids[0]!,
    rootPostId: ids[0]!,
    status: "queued",
    template: null,
    ackReplyPostId: null,
    readyReplyPostId: null,
    error: null,
    attempts: 0,
    mentionCreatedAt: iso,
    receivedAt: iso,
    readyAt: null,
    repliedAt: null,
    claimedAt: null,
    updatedAt: iso,
    // No X replies for web takes: the ack is marked as exhausted and the ready reply suppressed.
    cachedText: { origin: "web", webPosts: ids, webKey: key, ackAttempts: 3, suppressReady: true },
  }
  const inserted = await insertFlash(job)
  if (!inserted) throw new Error("Could not save the take.")
  return { kind: "created", job: inserted }
}

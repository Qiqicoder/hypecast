/**
 * Spend estimates and low-balance alerts.
 *
 * Prices (fetched 2026-12-05):
 *   X API pay-per-use, https://docs.x.com/x-api/getting-started/pricing: Posts read $0.005 per post
 *   returned, Post create (summoned reply) $0.010. Post create with URL is listed at $0.200; whether a
 *   summoned reply that carries a link is billed at $0.01 or $0.20 is not stated, so X_REPLY_USD can
 *   raise the estimate. Check the Developer Console usage breakdown.
 *   Gemini API pricing, https://ai.google.dev/gemini-api/docs/pricing: see docs/spend-estimates.md.
 *
 * Everything here is an ESTIMATE from counters we log (posts read, replies, voice runs). The only real
 * balance we can read is X's: GET /2/usage/credits. Gemini has no balance API, so it is estimated.
 */
import { xApiBase } from "@/lib/x/api"
import { pacificDay } from "@/lib/flash/limits"
import { addAlert, usageFor } from "@/lib/flash/store"
import { getSupabase } from "@/lib/supabase"

export const X_READ_USD_PER_POST = 0.005
export const X_REPLY_USD_DEFAULT = 0.01
/** Mid-point of the estimated Gemini cost of one voiced take (about $0.15) and one 3-post mix (about $0.29). */
export const GEMINI_USD_PER_VOICE_RUN_DEFAULT = 0.2

function numEnv(name: string, fallback: number): number {
  const value = Number(process.env[name]?.trim())
  return Number.isFinite(value) && value >= 0 && process.env[name]?.trim() ? value : fallback
}

export function xBalanceAlertUsd(): number {
  return numEnv("X_BALANCE_ALERT_USD", 3)
}
export function dailySpendAlertUsd(): number {
  return numEnv("DAILY_SPEND_ALERT_USD", 2)
}

export interface SpendEstimate {
  xReadUsd: number
  xReplyUsd: number
  geminiUsd: number
  totalUsd: number
}

export function estimateSpend(usage: { reads: number; replies: number; audio: number }): SpendEstimate {
  const xReadUsd = usage.reads * X_READ_USD_PER_POST
  const xReplyUsd = usage.replies * numEnv("X_REPLY_USD", X_REPLY_USD_DEFAULT)
  const geminiUsd = usage.audio * numEnv("GEMINI_USD_PER_VOICE_RUN", GEMINI_USD_PER_VOICE_RUN_DEFAULT)
  return { xReadUsd, xReplyUsd, geminiUsd, totalUsd: xReadUsd + xReplyUsd + geminiUsd }
}

export interface XCredits {
  totalUsd: number
  prepaidUsd: number
}

/** X's own balance. Not billed. Null when the token is missing or the call fails. */
export async function fetchXCredits(fetchImpl: typeof fetch = fetch): Promise<XCredits | null> {
  const token = process.env.X_BEARER_TOKEN?.trim()
  if (!token) return null
  try {
    const response = await fetchImpl(`${xApiBase()}/2/usage/credits`, {
      headers: { Authorization: `Bearer ${token}` },
      signal: AbortSignal.timeout(8_000),
    })
    if (!response.ok) return null
    const payload = (await response.json()) as { data?: { total_balance?: number; prepaid_balance?: number } }
    const total = payload.data?.total_balance
    if (typeof total !== "number") return null
    return { totalUsd: total, prepaidUsd: payload.data?.prepaid_balance ?? total }
  } catch {
    return null
  }
}

export type SpendAlertKind = "x_balance_low" | "x_balance_empty" | "spend_high"

/** Pure decision, so it can be tested: which alerts apply right now. */
export function spendAlerts(input: { balanceUsd: number | null; usage: { reads: number; replies: number; audio: number } }): Array<{ kind: SpendAlertKind; message: string }> {
  const out: Array<{ kind: SpendAlertKind; message: string }> = []
  const { balanceUsd } = input
  if (balanceUsd !== null) {
    if (balanceUsd <= 0.5) out.push({ kind: "x_balance_empty", message: `X API balance is $${balanceUsd.toFixed(2)}. Reads and replies are about to fail. Top up in the X Developer Console.` })
    else if (balanceUsd < xBalanceAlertUsd()) out.push({ kind: "x_balance_low", message: `X API balance is $${balanceUsd.toFixed(2)} (alert below $${xBalanceAlertUsd().toFixed(2)}). Top up soon.` })
  }
  const est = estimateSpend(input.usage)
  if (est.totalUsd >= dailySpendAlertUsd()) {
    out.push({ kind: "spend_high", message: `Estimated spend today is $${est.totalUsd.toFixed(2)} (X reads $${est.xReadUsd.toFixed(2)}, replies $${est.xReplyUsd.toFixed(2)}, Gemini $${est.geminiUsd.toFixed(2)}). Alert level $${dailySpendAlertUsd().toFixed(2)}.` })
  }
  return out
}

let lastCheck = 0
const CHECK_EVERY_MS = 10 * 60 * 1000

/**
 * Called from the worker cron. Reads the X balance (at most every 10 minutes per instance), saves it
 * on today's flash_usage row for the spend_log view, and raises an alert row (once per kind per day).
 * Never throws: monitoring must not break the worker.
 */
export async function checkSpend(now = new Date(), force = false, fetchImpl: typeof fetch = fetch): Promise<SpendAlertKind[]> {
  if (!force && now.getTime() - lastCheck < CHECK_EVERY_MS) return []
  lastCheck = now.getTime()
  const raised: SpendAlertKind[] = []
  try {
    const day = pacificDay(now)
    const credits = await fetchXCredits(fetchImpl)
    if (credits) await saveBalance(day, credits.totalUsd, now)
    const usage = await usageFor(day)
    for (const alert of spendAlerts({ balanceUsd: credits ? credits.totalUsd : null, usage })) {
      const added = await addAlert(day, alert.kind, alert.message)
      if (added) raised.push(alert.kind)
    }
  } catch (error) {
    console.error("Spend check failed", error instanceof Error ? error.message : error)
  }
  return raised
}

async function saveBalance(day: string, balanceUsd: number, now: Date): Promise<void> {
  const db = getSupabase()
  if (!db) return
  // The row may not exist yet today (no mention seen). Create it, then set the snapshot columns.
  await db.from("flash_usage").upsert({ day }, { onConflict: "day", ignoreDuplicates: true })
  const { error } = await db.from("flash_usage").update({ x_balance_usd: balanceUsd, x_balance_at: now.toISOString() }).eq("day", day)
  if (error) console.error("Balance snapshot failed", error.message)
}

import { appUrl } from "@/lib/x/ack"

export type FailReason = "failed" | "protected" | "deleted" | "non_english" | "timeout"

const REASONS: Record<FailReason, string> = {
  failed: "I couldn't make a take on this one.",
  protected: "This thread is from a protected account, so I can't read it.",
  deleted: "I can't find that post. It may have been deleted.",
  non_english: "I can only read English or Chinese threads for now, so I skipped this one.",
  timeout: "This one took too long, so I stopped.",
}

const SIGNATURE = "Automated · built by @ziying_qi"

export function twitterLength(text: string): number {
  const urls = text.match(/https?:\/\/[^\s]+/g) ?? []
  let bare = text
  for (const url of urls) bare = bare.replace(url, "")
  return bare.length + urls.length * 23
}

/** X prepends the replied-to @handle, so drop a leading copy of that handle. */
export function textForXReply(text: string, handle: string): string {
  const escaped = handle.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")
  return text.replace(new RegExp(`^@${escaped}\\s+`, "i"), "")
}

export function takeUrl(id: string, origin = appUrl()): string {
  return `${origin}/e/${id}`
}

/** R1 and R1-text only. The page ignores `r`. A new URL makes X fetch a fresh card. */
export function readyTakeUrl(id: string, origin = appUrl()): string {
  return `${takeUrl(id, origin)}?r=1`
}

export function pageUrl(handle: string, origin = appUrl()): string {
  return `${origin}/u/${handle}`
}

export function howItWorksUrl(origin = appUrl()): string {
  return origin
}

export function templateR0(handle: string, url: string): string {
  return `@${handle} On it. Hype and Hold on are reading this thread. Watch the take come together: ${url}\n${SIGNATURE}`
}

export function templateR1(handle: string, url: string, nth: number): string {
  const base = `@${handle} Ready. Hype vs Hold on, both sides of this thread.\nThe take: ${url}\n${SIGNATURE}`
  const withThird = `${base}\nThat was your 3rd of 3 today.`
  if (nth === 3 && twitterLength(withThird) <= 280) return withThird
  return base
}

export function templateR1Text(handle: string, url: string): string {
  return `@${handle} Ready. The debate is up — text first, audio didn't land.\nThe take: ${url}\n${SIGNATURE}`
}

export function templateT2(handle: string, url: string): string {
  return `@${handle} Almost — reply to or quote a thread with @HypeCastAI. Hype and Hold on will argue both sides, and every point links back.\nHow it works: ${url}\n${SIGNATURE}`
}

export function templateT3(handle: string, url: string): string {
  return `@${handle} That's your 3 takes for today. They reset at midnight PT — come back then and we'll go again.\nYour page: ${url}\n${SIGNATURE}`
}

export function templateT4(handle: string, reason: FailReason, url: string): string {
  return `@${handle} ${REASONS[reason]} It doesn't count toward your 3 today.\n${url}\n${SIGNATURE}`
}

export function templateD1(handle: string, url: string): string {
  return `@${handle} Already done: your take on this thread is here. ${url}\n${SIGNATURE}`
}

export function templateS1(handle: string, url: string): string {
  return `@${handle} Stopped. I won't reply to you again. Your page stays up: ${url}\n${SIGNATURE}`
}

export function reasonText(reason: FailReason): string {
  return REASONS[reason]
}

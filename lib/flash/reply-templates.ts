/**
 * Fixed @HypeCastAI reply templates from specs/07-content-design.md §2 (2026-12-04).
 * Variants are pre-written and picked by hash(mention_id) mod variant count, so a retry
 * sends the same text. Variables: {handle}, {url}, {n}, {min}, {lens} (a label only).
 * The user's angle wording never enters a template.
 */
import type { Lens } from "@/lib/flash/angle"
import { lensReplyLabel } from "@/lib/flash/angle"
import { twitterLength } from "@/lib/flash/templates"

export const SIGNATURE = "Automated · built by @ziying_qi"
const THIRD = "That was your 3rd of 3 today."

export interface ReplyVars {
  handle: string
  url?: string
  n?: number
  min?: number
  lens?: Lens | null
  /** Up to two lens labels (primary first), e.g. designers + engineers. */
  lenses?: Lens[] | null
  /** Append "That was your 3rd of 3 today." when this is the user's 3rd counted take. */
  third?: boolean
}

export type ReplyTemplateId =
  | "r0"
  | "r0_angle"
  | "r0_general"
  | "r0_markets"
  | "saved"
  | "already_saved"
  | "stack_full"
  | "mix_started"
  | "mix_started_angle"
  | "mix_empty"
  | "ready"
  | "ready_mix"
  | "ready_angle"
  | "bare_howto"
  | "drop_removed"
  | "drop_not_in_stack"
  | "limit"
  | "duplicate"
  | "stop"

export const REPLY_TEMPLATES: Record<ReplyTemplateId, string[]> = {
  r0: [
    "@{handle} On it. Your take is cooking: {url}",
    "@{handle} Got it. This thread is becoming a take: {url}",
    "@{handle} On it. I'm reading this now. Follow along live: {url}",
  ],
  r0_angle: [
    "@{handle} Got it — a take on this for {lens}. Live here: {url}",
    "@{handle} On it. A take for {lens} is coming together: {url}",
    "@{handle} On it — a take for {lens} is in the works: {url}",
  ],
  r0_general: [
    "@{handle} We took the general angle on this one. Watch it come together: {url}",
    "@{handle} Couldn't lock a clear lens, so this is a general take. Live here: {url}",
    "@{handle} Took the general angle. Your take is cooking: {url}",
  ],
  r0_markets: [
    "@{handle} Got it — a take on this for markets. Mechanisms, not predictions: {url}",
    "@{handle} On it, for markets. I'll stay on how it works, not what to buy: {url}",
    "@{handle} A markets take is in the works. This is not financial advice. Live: {url}",
  ],
  saved: [
    "@{handle} Saved to your stack ({n}/5). Just tell me when you want them mixed.\nYour page: {url}",
    "@{handle} Saved ({n}/5). It doesn't use a take. Just tell me when you want them mixed into one episode.\nYour page: {url}",
    "@{handle} Added to your stack ({n}/5). Just tell me when you want them mixed.\nYour page: {url}",
  ],
  already_saved: [
    "@{handle} Already in your stack ({n}/5). Just tell me when you want them mixed.\nYour page: {url}",
  ],
  stack_full: [
    "@{handle} Your stack is full (5/5). Mix it first, or wait for an older save to expire (7 days).\nYour page: {url}",
    "@{handle} Stack full (5 of 5). Tell me when you want them mixed, then you can save again.\nYour page: {url}",
    "@{handle} Can't save this one, your stack is full (5/5). Tell me to mix them, or let one expire, then try again.\nYour page: {url}",
  ],
  mix_started: [
    "@{handle} Mixing your {n} saved stories into one episode: {url}",
    "@{handle} On it — compiling {n} saved stories into one mix. Watch it come together: {url}",
    "@{handle} Mixing {n} stories into one episode now. Live here: {url}",
  ],
  mix_started_angle: [
    "@{handle} Mixing your {n} saved stories into one episode, for {lens}: {url}",
  ],
  mix_empty: [
    "@{handle} Nothing to mix yet. Tell me under a post to save it for later (up to 5, free). Then just tell me when you want them mixed.\nHow it works: {url}",
    "@{handle} Your stack is empty. Save a few posts for later first, then tell me when you want them mixed.\nHow it works: {url}",
    "@{handle} Mix needs a stack. Tell me under a thread to save it - it doesn't use a take. Then tell me when you want them mixed.\nHow it works: {url}",
  ],
  ready: [
    "@{handle} Ready. {min} min, every source linked: {url}",
    "@{handle} Done. {min} min, every claim links back: {url}",
    "@{handle} Your take is ready. {min} min, sources on the page: {url}",
  ],
  ready_mix: [
    "@{handle} Ready. {n} stories, {min} min, every source linked: {url}",
    "@{handle} Your mix is ready. {n} stories, {min} min, all sources linked: {url}",
    "@{handle} Ready to play. {n} saved stories, one episode, {min} min: {url}",
  ],
  ready_angle: [
    "@{handle} Ready. A take for {lens}, {min} min, every source linked: {url}",
  ],
  bare_howto: [
    "@{handle} Almost. Reply under a post and just tell me in your own words — get a take now, save it for later, or mix what you've saved. Add a line if you want a particular angle.\nHow it works: {url}",
    "@{handle} Almost — we need a thread. Reply @HypeCastAI under a post and tell me what you want in your own words. A take now, save for later, or mix your stack. You can aim it, like for founders.\nHow it works: {url}",
    "@{handle} Reply under a post and just tell me in your own words. I'll make a take, hold it for later, or mix what you've saved. You can still say save or mix, but you don't have to.\nHow it works: {url}",
  ],
  drop_removed: [
    "@{handle} Removed from your stack ({n}/5).\nYour page: {url}",
  ],
  drop_not_in_stack: [
    "@{handle} That one wasn't in your stack.\nYour page: {url}",
  ],
  limit: [
    "@{handle} That's 3 takes today — that's the limit. Your allowance resets at midnight PT.\nYour page: {url}",
    "@{handle} You're at today's limit of 3 takes. Come back after midnight PT and we can pick it up again.\nYour page: {url}",
  ],
  duplicate: [
    "@{handle} We already made a take on this one for you. Here it is: {url}",
  ],
  stop: [
    "@{handle} Got it, we won't reply to you again. Your page stays up: {url}",
  ],
}

/** FNV-1a 32-bit, stable across runs. */
export function stableHash(value: string): number {
  let hash = 0x811c9dc5
  for (let index = 0; index < value.length; index += 1) {
    hash ^= value.charCodeAt(index)
    hash = Math.imul(hash, 0x01000193) >>> 0
  }
  return hash >>> 0
}

export function pickVariant(mentionId: string, count: number): number {
  return count <= 1 ? 0 : stableHash(mentionId) % count
}

function fill(template: string, vars: ReplyVars): string {
  const list = (vars.lenses ?? []).filter(Boolean)
  const lens = list.length > 1 ? `${lensReplyLabel(list[0]!)} and ${lensReplyLabel(list[1]!)}` : vars.lens ? lensReplyLabel(vars.lens) : list.length ? lensReplyLabel(list[0]!) : ""
  return template
    .replace(/\{handle\}/g, vars.handle.replace(/^@/, ""))
    .replace(/\{url\}/g, vars.url ?? "")
    .replace(/\{n\}/g, String(vars.n ?? 0))
    .replace(/\{min\}/g, String(vars.min ?? 1))
    .replace(/\{lens\}/g, lens)
}

export function renderReply(id: ReplyTemplateId, mentionId: string, vars: ReplyVars): string {
  const variants = REPLY_TEMPLATES[id]
  const body = fill(variants[pickVariant(mentionId, variants.length)]!, vars)
  const base = `${body}\n${SIGNATURE}`
  if (vars.third) {
    // 07 §2.9: after the link, before the disclosure.
    const lines = body.split("\n")
    const withThird = `${lines[0]} ${THIRD}\n${lines.slice(1).join("\n")}${lines.length > 1 ? "\n" : ""}${SIGNATURE}`
    if (twitterLength(withThird) <= 280) return withThird
  }
  return base
}

/** Which R0 a counted instant take gets. */
export function r0ForAngle(angle: { status: "none" | "lens" | "fallback"; lens?: Lens | null }): ReplyTemplateId {
  if (angle.status === "fallback") return "r0_general"
  if (angle.status === "lens" && angle.lens === "markets") return "r0_markets"
  if (angle.status === "lens" && angle.lens) return "r0_angle"
  return "r0"
}

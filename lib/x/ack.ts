export function appUrl(): string {
  return (process.env.APP_URL || process.env.NEXT_PUBLIC_APP_URL || "http://localhost:3000").replace(/\/$/, "")
}

export function addedAck(handle: string, count: number, pageUrl = appUrl()): string {
  const noun = count === 1 ? "thread" : "threads"
  return `Added. ${count} ${noun} in your queue for tomorrow. Your page: ${pageUrl}/u/${handle} · Automated account`
}

export function quotaAck(handle: string, pageUrl = appUrl()): string {
  return `That's the free cap of 3 threads a day. Your page: ${pageUrl}/u/${handle} · Automated account`
}

export function duplicateAck(handle: string, pageUrl = appUrl()): string {
  return `That thread is already in your queue. Your page: ${pageUrl}/u/${handle} · Automated account`
}

export function youngOrFacelessAck(reason: "young" | "avatar"): string {
  if (reason === "young") {
    return "I can take mentions once the account is 30 days old. · Automated account"
  }
  return "I can take mentions once the account has a profile photo. · Automated account"
}

export function stopAck(): string {
  return "Stopped. No new episode until you reply under a thread again. · Automated account"
}

export function wantsStop(text: string): boolean {
  return /\bstop\b/i.test(text)
}

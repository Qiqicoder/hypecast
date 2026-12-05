export function intEnv(name: string, fallback: number): number {
  const raw = process.env[name]?.trim()
  if (!raw) return fallback
  const value = Number(raw)
  return Number.isFinite(value) && value >= 0 ? value : fallback
}

export function flashesPerDay(): number {
  return intEnv("FREE_FLASHES_PER_DAY", 3)
}

export function audioCap(): number {
  return intEnv("FLASH_AUDIO_DAILY_CAP", 8)
}

/** Public daily episodes only. Separate from the per-take audio cap. */
export function dailyAudioCap(): number {
  return intEnv("DAILY_AUDIO_CAP", 2)
}

export function replyCap(): number {
  return intEnv("X_REPLY_DAILY_CAP", 60)
}

/** Ready ping (R1 / R1-text). On unless explicitly disabled. R0 still sends. */
export function readyReplyEnabled(): boolean {
  return process.env.READY_REPLY_ENABLED !== "false"
}

/**
 * Daily cap on X *posts read* (X bills per post returned, not per call).
 * Until 2026-12-05 this counted calls (default 100, about 630 posts at the observed 6.3 posts per
 * call). The default is converted to the new unit so headroom is unchanged; the value is not a policy change.
 */
export const X_READ_DAILY_CAP_DEFAULT = 630
export function readCap(): number {
  return intEnv("X_READ_DAILY_CAP", X_READ_DAILY_CAP_DEFAULT)
}

/** Posts one story may cost: 1 root, ~1 quoted, 10 replies and 10 related (search min page is 10). */
export const ESTIMATED_POSTS_PER_STORY = 22

export function maxUsersPerDay(): number {
  return intEnv("FLASH_MAX_USERS_PER_DAY", 5)
}

export function repliesEnabled(): boolean {
  return process.env.X_REPLIES_ENABLED !== "false"
}

export function hypecastPaused(): boolean {
  return process.env.HYPECAST_PAUSED === "true"
}

export function pacificDay(now: Date): string {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: "America/Los_Angeles",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(now)
}

export function isEnglishText(text: string): boolean {
  return contentLanguage(text) === "en"
}

/** English threads only. Anything else, including Chinese, is skipped as non_english. */
export function contentLanguage(text: string): "en" | null {
  const letters = [...text].filter((char) => /\p{L}/u.test(char))
  if (!letters.length) return "en"
  const latin = letters.filter((char) => /\p{Script=Latin}/u.test(char)).length
  if (latin / letters.length >= 0.7) return "en"
  return null
}

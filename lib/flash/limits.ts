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

export function readCap(): number {
  return intEnv("X_READ_DAILY_CAP", 100)
}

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

/** English and Chinese ship. Anything else is skipped. */
export function contentLanguage(text: string): "en" | "zh" | null {
  const letters = [...text].filter((char) => /\p{L}/u.test(char))
  if (!letters.length) return "en"
  const han = letters.filter((char) => /\p{Script=Han}/u.test(char)).length
  const latin = letters.filter((char) => /\p{Script=Latin}/u.test(char)).length
  if (han / letters.length >= 0.3) return "zh"
  if (latin / letters.length >= 0.7) return "en"
  return null
}

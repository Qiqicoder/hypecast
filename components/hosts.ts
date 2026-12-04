/**
 * Display names for the two hosts (spec 06).
 * Stored speaker ids stay as they are: daily and studio scripts use "mira" / "ren",
 * public takes use "hype" / "hold". Map them here on read and nowhere else.
 */
export type HostId = "fern" | "sisyphus"

const NAMES: Record<HostId, string> = { fern: "Fern", sisyphus: "Sisyphus" }

export function hostId(speaker: string): HostId {
  return speaker === "ren" || speaker === "hold" ? "sisyphus" : "fern"
}

export function hostName(speaker: string): string {
  return NAMES[hostId(speaker)]
}

/** Text color class for a speaker label. Color only identifies the host; the name is always shown too. */
export function hostColor(speaker: string): string {
  return hostId(speaker) === "fern" ? "text-fern" : "text-sisyphus"
}

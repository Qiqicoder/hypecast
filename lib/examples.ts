import { formatTime, type CoverArtKind, type CoverTheme } from "@/components/hc/episode-data"
import type { HomeExample } from "@/components/hc/home"
import { publicSafe } from "@/lib/feed"
import { getFlash } from "@/lib/flash/store"

/**
 * Homepage examples: real, finished takes picked by hand (Dec 5). One single-post take and two
 * mixes, newest pipeline only. Order is display order. Handles are never shown.
 */
export const EXAMPLE_TAKE_IDS = [
  "b0948142-415d-4710-a873-c8abf1d293e8",
  "816cfe64-9673-4de5-9866-d749dca5e4a3",
  "dd2fffdc-7bd9-4bee-9931-ed77bbc7471f",
]

// The stored covers for these three takes are the same stock image, so the cards use the SVG cut-paper
// covers with a different colour and shape each.
const LOOKS: Array<{ theme: CoverTheme; art: CoverArtKind }> = [
  { theme: "orange", art: "orb" },
  { theme: "blue", art: "hands" },
  { theme: "green", art: "chairs" },
]

export async function loadExampleTakes(ids = EXAMPLE_TAKE_IDS): Promise<HomeExample[]> {
  const jobs = await Promise.all(ids.map((id) => getFlash(id).catch(() => null)))
  const out: HomeExample[] = []
  for (const job of jobs) {
    if (!job || (job.status !== "ready" && job.status !== "replied")) continue
    const script = job.cachedText.script
    const title = script ? publicSafe(script.title) : ""
    if (!script || !title || !job.cachedText.audioUrl) continue
    const mix = job.cachedText.kind === "mix"
    const stories = mix ? (job.cachedText.mixStories ?? []).filter((story) => !story.unreadable).length : 0
    const seconds = job.cachedText.durationSeconds
    out.push({
      id: job.id,
      title,
      kind: mix ? `Mix of ${stories || 2} posts` : "Take",
      duration: seconds ? formatTime(seconds) : "",
      theme: LOOKS[out.length % LOOKS.length]!.theme,
      art: LOOKS[out.length % LOOKS.length]!.art,
      coverImageId: null,
    })
  }
  return out
}

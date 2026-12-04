import { cache } from "react"
import { getSupabase, audioBucket } from "@/lib/supabase"

/**
 * Which episodes have a stored v4 cover PNG (`{id}-cover.png`).
 * One storage listing per page render (plus the local data dir), so list pages do not
 * download every cover. Never throws: on any error the caller falls back to the SVG CoverArt.
 */
export const storedCoverIds = cache(async (): Promise<Set<string>> => {
  const ids = new Set<string>()
  const add = (name: string) => {
    const m = /^(.+)-cover\.png$/.exec(name)
    if (m?.[1]) ids.add(m[1])
  }
  try {
    const { readdir } = await import("node:fs/promises")
    const path = await import("node:path")
    const { dataDir } = await import("@/lib/paths")
    for (const name of await readdir(path.join(dataDir(), "covers")).catch(() => [] as string[])) add(name)
  } catch {
    // ignore local dir errors
  }
  // SUPABASE_URL defaults to the HypeCast project when only the key is set.
  if (!process.env.SUPABASE_URL?.trim() && process.env.SUPABASE_SERVICE_ROLE_KEY?.trim()) {
    process.env.SUPABASE_URL = "https://icttpthutfsiothgweua.supabase.co"
  }
  const supabase = getSupabase()
  if (supabase) {
    try {
      const { data, error } = await supabase.storage.from(audioBucket()).list("", { limit: 1000, search: "-cover.png" })
      if (!error && data) for (const item of data) add(item.name)
    } catch {
      // ignore storage errors
    }
  }
  return ids
})

export function storedCoverPath(id: string, format: "cover" | "thumb" = "cover"): string {
  const base = `/api/covers/${encodeURIComponent(id)}`
  return format === "thumb" ? `${base}?format=thumb` : base
}

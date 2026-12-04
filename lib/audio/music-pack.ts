import { readFile } from "node:fs/promises"
import path from "node:path"
import { downloadStorageObject } from "@/lib/supabase"

/**
 * HypeCast audio pack v2 (manifest.json + music/...). Loaded from Supabase Storage.
 * The pack was uploaded nested under "hypecast-audio 2/", so both the bucket root and
 * that folder are tried. Falls back to the committed placeholders in public/audio/.
 */
export const MUSIC_PREFIXES = ["", "hypecast-audio 2/"]

export interface MusicAsset {
  path: string
  durationS: number | null
  voiceInAtS: number | null
  fadeInS: number | null
  fadeOutS: number | null
  family: string | null
}

export interface MusicSelection {
  intro: MusicAsset
  sting: MusicAsset
  outro: MusicAsset
  source: "storage-root" | "storage-nested" | "placeholder"
  prefix: string
}

const db = (value: number) => Math.pow(10, value / 20)

/** README §7 mix table. */
export const PACK_MIX = {
  /** Intro: file is pre-ducked 6 dB after voice_in; take another 5 dB off under the voice. */
  introUnderVoiceGain: db(-5),
  introUnderVoiceRampS: 1.0,
  /** Sting: -3 dB, 0.25 s of space before and after. */
  stingGain: db(-3),
  stingGapS: 0.25,
  /** Outro: starts 3 s before the last line ends, -10 dB under the voice, recovers in 0.5 s. */
  outroLeadS: 3,
  outroUnderVoiceGain: db(-10),
  outroRecoverS: 0.5,
}

const DEFAULT_PATHS = { intro: "music/intro.mp3", sting: "music/sting.mp3", outro: "music/outro.mp3" }
/** intro-01_warm-groove from the README (default Warm family). */
const DEFAULT_VOICE_IN_S = 6.3

function num(value: unknown): number | null {
  return typeof value === "number" && Number.isFinite(value) ? value : null
}

type Json = Record<string, unknown>

function asObject(value: unknown): Json | null {
  return value && typeof value === "object" && !Array.isArray(value) ? (value as Json) : null
}

/** Collect every object in the manifest that names an audio file path. */
function collectEntries(node: unknown, out: Json[] = []): Json[] {
  if (Array.isArray(node)) {
    for (const item of node) collectEntries(item, out)
    return out
  }
  const obj = asObject(node)
  if (!obj) return out
  const file = obj.path ?? obj.file ?? obj.filename
  if (typeof file === "string" && /\.(mp3|wav)$/i.test(file)) out.push(obj)
  for (const value of Object.values(obj)) {
    if (value && typeof value === "object") collectEntries(value, out)
  }
  return out
}

function entryPath(entry: Json): string {
  return String(entry.path ?? entry.file ?? entry.filename ?? "").replace(/^\/+/, "").replace(/^hypecast-audio( 2)?\//, "")
}

function findEntry(entries: Json[], wanted: string): Json | null {
  return entries.find((entry) => entryPath(entry) === wanted) ?? null
}

function asset(pathname: string, entry: Json | null, fallbackVoiceIn: number | null): MusicAsset {
  return {
    path: pathname,
    durationS: entry ? num(entry.duration_s ?? entry.duration) : null,
    voiceInAtS: entry ? (num(entry.voice_in_at_s) ?? fallbackVoiceIn) : fallbackVoiceIn,
    fadeInS: entry ? num(entry.fade_in_s) : null,
    fadeOutS: entry ? num(entry.fade_out_s) : null,
    family: entry && typeof entry.family === "string" ? entry.family : null,
  }
}

/** Default intro/sting/outro from the manifest (the Warm defaults), else README values. */
export function selectDefaults(manifest: unknown): Pick<MusicSelection, "intro" | "sting" | "outro"> {
  const entries = manifest ? collectEntries(manifest) : []
  const root = asObject(manifest)
  const defaults = root ? asObject(root.defaults) : null
  const pick = (kind: "intro" | "sting" | "outro") => {
    const fromDefaults = defaults?.[kind]
    const wanted = typeof fromDefaults === "string" ? fromDefaults.replace(/^hypecast-audio( 2)?\//, "") : DEFAULT_PATHS[kind]
    return { wanted, entry: findEntry(entries, wanted) ?? findEntry(entries, DEFAULT_PATHS[kind]) }
  }
  const intro = pick("intro")
  const sting = pick("sting")
  const outro = pick("outro")
  return {
    intro: asset(DEFAULT_PATHS.intro, intro.entry, DEFAULT_VOICE_IN_S),
    sting: asset(DEFAULT_PATHS.sting, sting.entry, null),
    outro: asset(DEFAULT_PATHS.outro, outro.entry, null),
  }
}

async function fromStorage(objectPath: string): Promise<Buffer | null> {
  return downloadStorageObject(objectPath).catch(() => null)
}

export async function loadMusicPack(): Promise<{ selection: MusicSelection; bytes: { intro: Buffer | null; sting: Buffer | null; outro: Buffer | null } }> {
  for (const prefix of MUSIC_PREFIXES) {
    const manifestBytes = await fromStorage(`${prefix}manifest.json`)
    const intro = await fromStorage(`${prefix}${DEFAULT_PATHS.intro}`)
    if (!intro && !manifestBytes) continue
    let manifest: unknown = null
    if (manifestBytes) {
      try {
        manifest = JSON.parse(manifestBytes.toString("utf8"))
      } catch {
        manifest = null
      }
    }
    const sting = await fromStorage(`${prefix}${DEFAULT_PATHS.sting}`)
    const outro = await fromStorage(`${prefix}${DEFAULT_PATHS.outro}`)
    const defaults = selectDefaults(manifest)
    return {
      selection: { ...defaults, prefix, source: prefix ? "storage-nested" : "storage-root" },
      bytes: { intro, sting, outro },
    }
  }
  const local = async (name: string) => readFile(path.join(process.cwd(), "public", "audio", name)).catch(() => null)
  return {
    selection: {
      intro: asset(DEFAULT_PATHS.intro, null, null),
      sting: asset(DEFAULT_PATHS.sting, null, null),
      outro: asset(DEFAULT_PATHS.outro, null, null),
      prefix: "public/audio/",
      source: "placeholder",
    },
    // Placeholders are 3 s sine beds with no designed voice-in point: keep them sequential.
    bytes: { intro: await local("intro.mp3"), sting: await local("sting.mp3"), outro: await local("outro.mp3") },
  }
}

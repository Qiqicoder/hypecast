import raw from "@/config/podcast-format.json"

export interface HostSide {
  id: "mira" | "ren"
  name: string
  voice: string
  personality: string
}

export interface LengthBand {
  secondsMin?: number
  secondsMax?: number
  minutesMin?: number
  minutesMax?: number
  minWords: number
  maxWords: number
  targetMin: number
  targetMax: number
}

export interface PodcastFormat {
  hosts: { fern: HostSide; sisyphus: HostSide }
  voices: { fern: string; sisyphus: string; why: string }
  lengths: { flash: LengthBand; daily: LengthBand }
  tts: { dailyMaxCalls: number; flashMaxCalls: number; maxAttempts: number; maxChunkChars: number; retryDelaysMs: number[] }
  mix: { introGain: number; stingGain: number; outroGain: number; duck: number; fadeMs: number }
}

function textEnv(names: string[], fallback: string): string {
  for (const name of names) {
    const value = process.env[name]?.trim()
    if (value) return value
  }
  return fallback
}

function numEnv(name: string, fallback: number): number {
  const rawValue = process.env[name]?.trim()
  if (!rawValue) return fallback
  const value = Number(rawValue)
  return Number.isFinite(value) && value >= 0 ? value : fallback
}

function hostRecord(): { fern: { name: string; voice: string; personality: string }; sisyphus: { name: string; voice: string; personality: string } } {
  const legacy = raw as unknown as {
    hosts: Record<string, { name: string; voice: string; personality: string }>
    voices: Record<string, string>
  }
  const fern = legacy.hosts.fern ?? legacy.hosts.pro
  const sisyphus = legacy.hosts.sisyphus ?? legacy.hosts.con
  return {
    fern: {
      name: fern.name,
      voice: legacy.voices.fern ?? legacy.voices.pro ?? fern.voice,
      personality: fern.personality,
    },
    sisyphus: {
      name: sisyphus.name,
      voice: legacy.voices.sisyphus ?? legacy.voices.con ?? sisyphus.voice,
      personality: sisyphus.personality,
    },
  }
}

/** Hosts, length bounds, TTS budget, and mix levels. Env overrides the JSON file. */
export function podcastFormat(): PodcastFormat {
  const defaults = hostRecord()
  const fernVoice = textEnv(["GEMINI_TTS_VOICE_FERN", "GEMINI_TTS_VOICE_HOST"], defaults.fern.voice)
  const sisyphusVoice = textEnv(["GEMINI_TTS_VOICE_SISYPHUS", "GEMINI_TTS_VOICE_SKEPTIC"], defaults.sisyphus.voice)
  return {
    hosts: {
      fern: {
        id: "mira",
        name: textEnv(["DAILY_HOST_FERN", "DAILY_HOST_PRO"], defaults.fern.name),
        voice: fernVoice,
        personality: textEnv(["DAILY_HOST_FERN_PERSONALITY", "DAILY_HOST_PRO_PERSONALITY"], defaults.fern.personality),
      },
      sisyphus: {
        id: "ren",
        name: textEnv(["DAILY_HOST_SISYPHUS", "DAILY_HOST_CON"], defaults.sisyphus.name),
        voice: sisyphusVoice,
        personality: textEnv(["DAILY_HOST_SISYPHUS_PERSONALITY", "DAILY_HOST_CON_PERSONALITY"], defaults.sisyphus.personality),
      },
    },
    voices: { fern: fernVoice, sisyphus: sisyphusVoice, why: raw.voices.why },
    lengths: {
      flash: {
        secondsMin: raw.lengths.flash.secondsMin,
        secondsMax: raw.lengths.flash.secondsMax,
        minWords: numEnv("FLASH_WORDS_MIN", raw.lengths.flash.minWords),
        maxWords: numEnv("FLASH_WORDS_MAX", raw.lengths.flash.maxWords),
        targetMin: numEnv("FLASH_WORDS_TARGET_MIN", raw.lengths.flash.targetMin),
        targetMax: numEnv("FLASH_WORDS_TARGET_MAX", raw.lengths.flash.targetMax),
      },
      daily: {
        minutesMin: raw.lengths.daily.minutesMin,
        minutesMax: raw.lengths.daily.minutesMax,
        minWords: numEnv("DAILY_WORDS_MIN", raw.lengths.daily.minWords),
        maxWords: numEnv("DAILY_WORDS_MAX", raw.lengths.daily.maxWords),
        targetMin: numEnv("DAILY_WORDS_TARGET_MIN", raw.lengths.daily.targetMin),
        targetMax: numEnv("DAILY_WORDS_TARGET_MAX", raw.lengths.daily.targetMax),
      },
    },
    tts: {
      dailyMaxCalls: Math.max(1, numEnv("DAILY_TTS_MAX_CALLS", raw.tts.dailyMaxCalls)),
      flashMaxCalls: Math.max(1, numEnv("FLASH_TTS_MAX_CALLS", raw.tts.flashMaxCalls)),
      maxAttempts: Math.max(1, numEnv("TTS_MAX_ATTEMPTS", raw.tts.maxAttempts)),
      maxChunkChars: Math.max(800, numEnv("TTS_MAX_CHUNK_CHARS", raw.tts.maxChunkChars)),
      retryDelaysMs: raw.tts.retryDelaysMs,
    },
    mix: {
      introGain: numEnv("MIX_INTRO_GAIN", raw.mix.introGain),
      stingGain: numEnv("MIX_STING_GAIN", raw.mix.stingGain),
      outroGain: numEnv("MIX_OUTRO_GAIN", raw.mix.outroGain),
      duck: numEnv("MIX_DUCK", raw.mix.duck),
      fadeMs: numEnv("MIX_FADE_MS", raw.mix.fadeMs),
    },
  }
}

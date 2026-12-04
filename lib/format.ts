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
  hosts: { pro: HostSide; con: HostSide }
  voices: { pro: string; con: string; why: string }
  lengths: { flash: LengthBand; daily: LengthBand }
  tts: { dailyMaxCalls: number; flashMaxCalls: number; maxAttempts: number; maxChunkChars: number; retryDelaysMs: number[] }
  mix: { introGain: number; stingGain: number; outroGain: number; duck: number; fadeMs: number }
}

function textEnv(name: string, fallback: string): string {
  const value = process.env[name]?.trim()
  return value || fallback
}

function numEnv(name: string, fallback: number): number {
  const raw = process.env[name]?.trim()
  if (!raw) return fallback
  const value = Number(raw)
  return Number.isFinite(value) && value >= 0 ? value : fallback
}

/** Hosts, length bounds, TTS budget, and mix levels. Env overrides the JSON file. */
export function podcastFormat(): PodcastFormat {
  const proVoice = textEnv("GEMINI_TTS_VOICE_HOST", raw.voices.pro)
  const conVoice = textEnv("GEMINI_TTS_VOICE_SKEPTIC", raw.voices.con)
  return {
    hosts: {
      pro: {
        id: "mira",
        name: textEnv("DAILY_HOST_PRO", raw.hosts.pro.name),
        voice: proVoice,
        personality: textEnv("DAILY_HOST_PRO_PERSONALITY", raw.hosts.pro.personality),
      },
      con: {
        id: "ren",
        name: textEnv("DAILY_HOST_CON", raw.hosts.con.name),
        voice: conVoice,
        personality: textEnv("DAILY_HOST_CON_PERSONALITY", raw.hosts.con.personality),
      },
    },
    voices: { pro: proVoice, con: conVoice, why: raw.voices.why },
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

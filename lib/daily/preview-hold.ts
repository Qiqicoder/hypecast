import type { DailyEpisode } from "@/lib/daily/types"

/**
 * Preview hold. Production (main) pg_cron calls production /api/cron/daily-publish every
 * 2 minutes against the same Supabase. A pending stage prefixed with "pv-" is invisible
 * to production's cron (it only selects script/tts/upload), so a sample run on a preview
 * deployment is not picked up by old production code. Only used when
 * DAILY_PREVIEW_HOLD=1 (set on Preview env only).
 */
const PREFIX = "pv-"

export function previewHoldEnabled(): boolean {
  return process.env.DAILY_PREVIEW_HOLD === "1"
}

export function holdStage(stage: DailyEpisode["pendingStage"]): DailyEpisode["pendingStage"] {
  if (!stage || stage.startsWith(PREFIX)) return stage
  return `${PREFIX}${stage}` as DailyEpisode["pendingStage"]
}

export function unholdStage(stage: DailyEpisode["pendingStage"]): DailyEpisode["pendingStage"] {
  if (!stage || !stage.startsWith(PREFIX)) return stage
  return stage.slice(PREFIX.length) as DailyEpisode["pendingStage"]
}

export function isHeldStage(stage: DailyEpisode["pendingStage"]): boolean {
  return Boolean(stage && stage.startsWith(PREFIX))
}

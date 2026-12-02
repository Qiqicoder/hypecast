import { shouldMock, ttsProvider } from "@/lib/config"
import { concatMp3 } from "@/lib/audio/concat"
import { fetchArticle } from "@/lib/fetch-article"
import {
  getJob,
  readEpisodeAudio,
  readSegment,
  saveJob,
  touchJobLock,
  withJobLock,
  writeEpisodeAudio,
  writeSegment,
} from "@/lib/jobs/store"
import { generateScript } from "@/lib/script/generate"
import { mirrorJob } from "@/lib/supabase"
import { synthesizeLine } from "@/lib/tts"
import { synthesizeGeminiEpisode } from "@/lib/tts/gemini"
import { loadTone } from "@/lib/tts/tones"
import type { Job, Language } from "@/lib/types"

export interface CreateJobInput {
  title?: string
  text?: string
  url?: string
  language: Language
  storyId?: string
}

export interface AdvanceOptions {
  /** Stop early so one HTTP request stays inside a Vercel time limit. */
  budgetMs?: number
  /**
   * `script` returns once the transcript exists.
   * `voice` records lines (and writes the script first if it is missing).
   * `all` does both until the budget runs out.
   * An Inngest or Trigger.dev function should call this once per step.
   */
  phase?: "script" | "voice" | "all"
}

const DEFAULT_BUDGET_MS = 22_000

export async function createJob(input: CreateJobInput): Promise<Job> {
  const title = input.title?.trim() || ""
  const text = input.text?.trim() || ""
  const sourceUrl = input.url?.trim() || undefined
  if (!sourceUrl && text.length < 40 && title.length < 8) {
    throw new Error("Add the story text, or a URL we can read.")
  }
  if (!sourceUrl && text.length < 40) {
    throw new Error("Add a bit more of the story, or a URL we can read.")
  }
  const mock = shouldMock()
  const now = new Date().toISOString()
  const job: Job = {
    id: crypto.randomUUID(),
    status: "queued",
    language: input.language,
    title: title || "Untitled story",
    sourceUrl,
    sourceText: text,
    storyId: input.storyId,
    progress: 4,
    stageDetail: "In queue",
    voicedLines: 0,
    totalLines: 0,
    provider: mock ? "mock" : ttsProvider(),
    mock,
    createdAt: now,
    updatedAt: now,
  }
  await saveJob(job)
  void mirrorJob(job)
  return job
}

/**
 * Resume a podcast job.
 *
 * The route layer calls this from Next.js `after()` and again on each poll.
 * That keeps a single request short. Replace the caller, not this function,
 * when moving to Inngest or Trigger.dev:
 *
 *   await step.run("script", () => advanceJob(id, { phase: "script", budgetMs: 50_000 }))
 *   while ((await getJob(id))?.status === "voicing") {
 *     await step.run("voice", () => advanceJob(id, { phase: "voice", budgetMs: 20_000 }))
 *   }
 */
export async function advanceJob(id: string, options: AdvanceOptions = {}): Promise<Job> {
  const existing = await getJob(id)
  if (!existing) throw new Error("Unknown episode.")
  const result = await withJobLock(id, () =>
    runLocked(id, options.budgetMs ?? DEFAULT_BUDGET_MS, options.phase ?? "all"),
  )
  return result ?? (await mustGet(id))
}

async function runLocked(id: string, budgetMs: number, phase: NonNullable<AdvanceOptions["phase"]>): Promise<Job> {
  const deadline = Date.now() + budgetMs
  let job = await mustGet(id)
  try {
    if (!job.script && (job.status === "queued" || job.status === "scripting")) {
      job = await writeScript(job)
      await touchJobLock(job.id)
    }
    if (phase === "script" || job.status === "error" || job.status === "ready") return job
    while (job.status === "voicing" && Date.now() < deadline - 1_500) {
      job = await voiceNext(job)
      await touchJobLock(job.id)
      if (job.script && job.voicedLines >= job.script.lines.length) {
        job = await finalize(job)
        break
      }
    }
    return job
  } catch (error) {
    job.status = "error"
    job.error = error instanceof Error ? error.message : "The episode failed."
    job.stageDetail = "Something went wrong"
    job.updatedAt = new Date().toISOString()
    await saveJob(job)
    void mirrorJob(job)
    return job
  }
}

async function writeScript(job: Job): Promise<Job> {
  job.status = "scripting"
  job.stageDetail = job.sourceUrl && job.sourceText.trim().length < 200 ? "Reading the source" : "Writing the conversation"
  job.progress = 12
  job.updatedAt = new Date().toISOString()
  await saveJob(job)

  if (job.sourceUrl && /^https?:\/\//i.test(job.sourceUrl) && job.sourceText.trim().length < 200) {
    const article = await fetchArticle(job.sourceUrl)
    job.sourceText = article.text
    if (!job.title || job.title === "Untitled story") job.title = article.title || job.title
  }

  job.stageDetail = "Writing the conversation"
  job.progress = 18
  await saveJob(job)

  const script = await generateScript({
    title: job.title,
    text: job.sourceText || job.title,
    language: job.language,
    url: job.sourceUrl,
    mock: job.mock,
  })
  job.script = script
  job.title = script.title || job.title
  job.totalLines = script.lines.length
  job.status = "voicing"
  job.progress = 30
  job.stageDetail = `Recording line 1 of ${script.lines.length}`
  job.updatedAt = new Date().toISOString()
  await saveJob(job)
  void mirrorJob(job)
  return job
}

async function voiceNext(job: Job): Promise<Job> {
  if (!job.script) throw new Error("There is no script to record.")
  if (!job.mock && ttsProvider() === "gemini") {
    const existing = await readEpisodeAudio(job.id)
    if (!existing || existing.subarray(0, 4).toString() !== "RIFF") {
      const audio = await synthesizeGeminiEpisode(job.script)
      await writeEpisodeAudio(job.id, audio)
    }
    job.voicedLines = job.script.lines.length
    job.totalLines = job.script.lines.length
    job.progress = 90
    job.stageDetail = "Stitching the episode"
    job.updatedAt = new Date().toISOString()
    await saveJob(job)
    return job
  }
  const index = job.voicedLines
  const line = job.script.lines[index]
  if (!line) throw new Error("The recording walked past the end of the script.")
  let audio = await readSegment(job.id, index)
  if (!audio || audio.length < 32) {
    audio = await synthesizeLine(line.text, line.speaker, job.mock)
    if (audio.length < 32) throw new Error("A spoken line came back empty.")
    await writeSegment(job.id, index, audio)
  }
  job.voicedLines = index + 1
  job.totalLines = job.script.lines.length
  job.progress = 30 + Math.round((job.voicedLines / job.totalLines) * 60)
  job.stageDetail =
    job.voicedLines >= job.totalLines
      ? "Stitching the episode"
      : `Recording line ${job.voicedLines + 1} of ${job.totalLines}`
  job.updatedAt = new Date().toISOString()
  await saveJob(job)
  return job
}

async function finalize(job: Job): Promise<Job> {
  if (!job.script) throw new Error("There is no script to stitch.")
  if (!job.mock && ttsProvider() === "gemini") {
    const existing = await readEpisodeAudio(job.id)
    if (!existing) throw new Error("Gemini audio is missing.")
    job.status = "ready"
    job.progress = 100
    job.audioBytes = existing.length
    job.audioUrl = `/api/jobs/${job.id}/audio`
    job.stageDetail = "Ready to play"
    job.updatedAt = new Date().toISOString()
    await saveJob(job)
    void mirrorJob(job, existing)
    return job
  }
  const parts: Buffer[] = []
  for (let index = 0; index < job.script.lines.length; index += 1) {
    const part = await readSegment(job.id, index)
    if (!part) throw new Error(`Line ${index + 1} is missing its audio.`)
    parts.push(part)
  }
  const pause = await loadTone("pause").catch(() => null)
  const episode = await concatMp3(parts, pause)
  await writeEpisodeAudio(job.id, episode)
  job.status = "ready"
  job.progress = 100
  job.audioBytes = episode.length
  job.audioUrl = `/api/jobs/${job.id}/audio`
  job.stageDetail = "Ready to play"
  job.updatedAt = new Date().toISOString()
  await saveJob(job)
  void mirrorJob(job, episode)
  return job
}

async function mustGet(id: string): Promise<Job> {
  const job = await getJob(id)
  if (!job) throw new Error("Unknown episode.")
  return job
}

import { mkdir, readFile, rename, writeFile, rm, stat, utimes } from "node:fs/promises"
import path from "node:path"
import { audioDir, jobsDir, dataDir } from "@/lib/paths"
import { downloadMirroredAudio } from "@/lib/supabase"
import type { Job } from "@/lib/types"

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i

export function assertJobId(id: string): string {
  if (!UUID_RE.test(id)) throw new Error("Unknown episode.")
  return id
}

export async function saveJob(job: Job): Promise<void> {
  const file = jobPath(job.id)
  await mkdir(path.dirname(file), { recursive: true })
  const tmp = `${file}.${process.pid}.tmp`
  await writeFile(tmp, JSON.stringify(job))
  await rename(tmp, file)
}

export async function getJob(id: string): Promise<Job | null> {
  try {
    const raw = await readFile(jobPath(assertJobId(id)), "utf8")
    return JSON.parse(raw) as Job
  } catch {
    return null
  }
}

export async function writeSegment(id: string, index: number, audio: Buffer): Promise<void> {
  const file = segmentPath(id, index)
  await mkdir(path.dirname(file), { recursive: true })
  await writeFile(file, audio)
}

export async function readSegment(id: string, index: number): Promise<Buffer | null> {
  try {
    return await readFile(segmentPath(id, index))
  } catch {
    return null
  }
}

export async function writeEpisodeAudio(id: string, audio: Buffer): Promise<void> {
  const file = episodePath(id)
  await mkdir(path.dirname(file), { recursive: true })
  await writeFile(file, audio)
}

export async function readEpisodeAudio(id: string): Promise<Buffer | null> {
  try {
    return await readFile(episodePath(assertJobId(id)))
  } catch {
    return downloadMirroredAudio(id)
  }
}

export function safeAudioVersion(version: string): string {
  return version.replace(/[^a-zA-Z0-9_-]/g, "")
}

export async function writeVersionedEpisodeAudio(id: string, version: string, audio: Buffer): Promise<void> {
  const file = path.join(audioDir(), `${assertJobId(id)}-${safeAudioVersion(version)}`)
  await mkdir(path.dirname(file), { recursive: true })
  await writeFile(file, audio)
}

export async function readVersionedEpisodeAudio(id: string, version: string): Promise<Buffer | null> {
  const key = `${assertJobId(id)}-${safeAudioVersion(version)}`
  try {
    return await readFile(path.join(audioDir(), key))
  } catch {
    return downloadMirroredAudio(key)
  }
}

export async function withJobLock<T>(id: string, fn: () => Promise<T>): Promise<T | undefined> {
  const lock = path.join(dataDir(), "locks", assertJobId(id))
  await mkdir(path.dirname(lock), { recursive: true })
  const acquired = await acquire(lock)
  if (!acquired) return undefined
  try {
    return await fn()
  } finally {
    await rm(lock, { recursive: true, force: true })
  }
}

export async function touchJobLock(id: string): Promise<void> {
  const lock = path.join(dataDir(), "locks", id)
  const now = new Date()
  await utimes(lock, now, now).catch(() => undefined)
}

function jobPath(id: string): string {
  return path.join(jobsDir(), `${assertJobId(id)}.json`)
}

function segmentPath(id: string, index: number): string {
  return path.join(audioDir(), assertJobId(id), `line-${index}.mp3`)
}

function episodePath(id: string): string {
  return path.join(audioDir(), `${assertJobId(id)}.mp3`)
}

async function acquire(lock: string): Promise<boolean> {
  try {
    await mkdir(lock)
    return true
  } catch {
    try {
      const info = await stat(lock)
      if (Date.now() - info.mtimeMs < 50_000) return false
      await rm(lock, { recursive: true, force: true })
      await mkdir(lock)
      return true
    } catch {
      return false
    }
  }
}

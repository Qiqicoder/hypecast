import os from "node:os"
import path from "node:path"

export function dataDir(): string {
  return process.env.HYPECAST_DATA_DIR?.trim() || path.join(os.tmpdir(), "hypecast")
}

export function jobsDir(): string {
  return path.join(dataDir(), "jobs")
}

export function audioDir(): string {
  return path.join(dataDir(), "audio")
}

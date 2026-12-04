import { pacificDay } from "@/lib/flash/limits"
import { listFlashes } from "@/lib/flash/store"
import { publicStackItems, stackStore, type PublicStackItem } from "@/lib/flash/stack"
import type { FlashJob } from "@/lib/flash/types"
import { getUserByHandle, listEpisodes, listMentions } from "@/lib/x/store"
import type { MentionRecord, PersonalEpisode, XUserRecord } from "@/lib/x/types"

export interface PersonalPageData {
  user: XUserRecord
  latest: PersonalEpisode | null
  episodes: PersonalEpisode[]
  queue: MentionRecord[]
  takes: FlashJob[]
  stack: PublicStackItem[]
}

export async function getPersonalPage(handle: string): Promise<PersonalPageData | null> {
  const user = await getUserByHandle(handle)
  if (!user) return null
  const episodes = (await listEpisodes())
    .filter((episode) => episode.xUserId === user.xUserId)
    .sort((a, b) => (a.date < b.date ? 1 : -1))
  const queue = (await listMentions())
    .filter((mention) => mention.xUserId === user.xUserId && mention.status === "queued")
    .sort((a, b) => (a.createdAt < b.createdAt ? 1 : -1))
  const takes = (await listFlashes())
    .filter((job) => job.xUserId === user.xUserId && (job.template === "t1" || job.template === null))
    .filter((job) => job.status !== "skipped" && job.status !== "failed")
    .sort((a, b) => (a.receivedAt < b.receivedAt ? 1 : -1))
  const stack = publicStackItems(await stackStore().list(user.xUserId, new Date()).catch(() => []))
  return { user, latest: episodes[0] ?? null, episodes, queue, takes, stack }
}

export function takesToday(takes: FlashJob[], now = new Date()): FlashJob[] {
  const day = pacificDay(now)
  return takes.filter((job) => pacificDay(new Date(job.receivedAt)) === day)
}

export async function getPersonalEpisode(handle: string, date: string): Promise<PersonalPageData | null> {
  const page = await getPersonalPage(handle)
  if (!page) return null
  const episode = page.episodes.find((item) => item.date === date) ?? null
  return { ...page, latest: episode }
}

export function demoHandle(): string {
  return (process.env.HYPECAST_DEMO_HANDLE || "alice").replace(/^@/, "")
}

export function postLink(id: string): string {
  return `https://x.com/i/web/status/${id}`
}

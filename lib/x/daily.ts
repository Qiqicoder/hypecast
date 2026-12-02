import { shouldMock } from "@/lib/config"
import { writeEpisodeAudio } from "@/lib/jobs/store"
import { generateScript, type ScriptSource } from "@/lib/script/generate"
import { synthesizeEpisode } from "@/lib/tts/episode"
import type { Language, Script } from "@/lib/types"
import { uploadEpisodeAudio } from "@/lib/supabase"
import { postUrl } from "@/lib/x/fixture"
import { utcDay } from "@/lib/x/poll"
import { createXClient } from "@/lib/x/client"
import { getUserByHandle, getUserById, listEpisodes, listMentions, saveEpisode, saveMention } from "@/lib/x/store"
import type { MentionRecord, PersonalEpisode, XClient, XPost } from "@/lib/x/types"

export interface DailyResult {
  date: string
  sourceDay: string
  episodes: Array<{ id: string; handle: string; date: string; audioUrl: string }>
}

export async function buildDailyEpisodes(
  options: { client?: XClient; now?: Date; handle?: string; includeToday?: boolean } = {},
): Promise<DailyResult> {
  const now = options.now ?? new Date()
  const client = options.client ?? createXClient(now)
  const date = utcDay(now.toISOString())
  const sourceDay = previousUtcDay(date)
  const mentions = await listMentions()
  let queued = mentions.filter((mention) => mention.status === "queued")
  if (!options.includeToday) queued = queued.filter((mention) => utcDay(mention.createdAt) === sourceDay)
  if (options.handle) {
    const user = await getUserByHandle(options.handle)
    queued = user ? queued.filter((mention) => mention.xUserId === user.xUserId) : []
  }
  const byUser = new Map<string, MentionRecord[]>()
  for (const mention of queued) {
    const list = byUser.get(mention.xUserId) ?? []
    list.push(mention)
    byUser.set(mention.xUserId, list)
  }

  const episodes: DailyResult["episodes"] = []
  for (const [xUserId, items] of byUser) {
    const user = await getUserById(xUserId)
    if (!user || user.unsubscribedAt) continue
    const existing = (await listEpisodes()).find((episode) => episode.xUserId === xUserId && episode.date === date)
    if (existing && !options.includeToday) {
      episodes.push({ id: existing.id, handle: user.handle, date, audioUrl: existing.audioUrl })
      continue
    }
    const built = await buildOne(user.handle, xUserId, items, client, date)
    if (built) episodes.push({ id: built.id, handle: user.handle, date, audioUrl: built.audioUrl })
  }
  return { date, sourceDay, episodes }
}

async function buildOne(
  handle: string,
  xUserId: string,
  mentions: MentionRecord[],
  client: XClient,
  date: string,
): Promise<PersonalEpisode | null> {
  const threads: Array<{ root: XPost; replies: XPost[] }> = []
  const included: MentionRecord[] = []
  for (const mention of mentions) {
    const root = await client.getPost(mention.conversationId)
    if (!root) continue
    const replies = await client.searchConversation(mention.conversationId, 10)
    threads.push({ root, replies })
    included.push(mention)
  }
  if (!threads.length) return null

  const sources = threads.flatMap((thread) =>
    [thread.root, ...thread.replies].map((post) => ({
      id: post.id,
      url: postUrl(post.id),
      author: post.author?.username ?? "unknown",
      text: post.text,
    })),
  )
  const language = episodeLanguage()
  const script = await generateScript({
    title: `@${handle}`,
    text: threadBrief(threads),
    language,
    mock: shouldMock(),
    sources,
  })
  const transcript = citeLines(script, sources)
  const audio = await synthesizeEpisode(transcript, shouldMock())
  const id = crypto.randomUUID()
  await writeEpisodeAudio(id, audio)
  await uploadEpisodeAudio(id, audio)
  const episode: PersonalEpisode = {
    id,
    xUserId,
    date,
    audioUrl: `/api/episodes/${id}/audio`,
    transcriptJson: transcript,
  }
  await saveEpisode(episode)
  for (const mention of included) {
    await saveMention({ ...mention, status: "built" })
  }
  return episode
}

function citeLines(script: Script, sources: ScriptSource[]): Script {
  const urls = new Map(sources.map((source) => [source.id, source.url]))
  return {
    ...script,
    lines: script.lines.map((line) => {
      if (!line.sourcePostId) return line
      return { ...line, sourceUrl: line.sourceUrl ?? urls.get(line.sourcePostId) }
    }),
  }
}

function threadBrief(threads: Array<{ root: XPost; replies: XPost[] }>): string {
  return threads
    .map((thread, index) => {
      const replies = thread.replies
        .map((reply) => `- ${reply.id} @${reply.author?.username ?? "unknown"}: ${reply.text}`)
        .join("\n")
      return [
        `Thread ${index + 1}`,
        `Root ${thread.root.id} @${thread.root.author?.username ?? "unknown"}: ${thread.root.text}`,
        replies,
      ]
        .filter(Boolean)
        .join("\n")
    })
    .join("\n\n")
    .slice(0, 12_000)
}

function episodeLanguage(): Language {
  return process.env.PERSONAL_EPISODE_LANGUAGE === "zh" ? "zh" : "en"
}

function previousUtcDay(day: string): string {
  const [year = 0, month = 1, date = 1] = day.split("-").map(Number)
  const value = new Date(Date.UTC(year, month - 1, date))
  value.setUTCDate(value.getUTCDate() - 1)
  return utcDay(value.toISOString())
}

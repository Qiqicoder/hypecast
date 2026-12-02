import { mkdir, readFile, rename, writeFile } from "node:fs/promises"
import path from "node:path"
import { dataDir } from "@/lib/paths"
import { getSupabase } from "@/lib/supabase"
import type { MentionRecord, PersonalEpisode, XUserRecord } from "@/lib/x/types"

interface XState {
  sinceId: string | null
  users: XUserRecord[]
  mentions: MentionRecord[]
  episodes: PersonalEpisode[]
}

const EMPTY: XState = { sinceId: null, users: [], mentions: [], episodes: [] }

export async function getSinceId(): Promise<string | null> {
  const remote = await remoteSinceId()
  if (remote !== undefined) return remote
  return (await readState()).sinceId
}

export async function setSinceId(sinceId: string): Promise<void> {
  await update((state) => {
    state.sinceId = sinceId
  })
  const supabase = getSupabase()
  if (!supabase) return
  const { error } = await supabase.from("x_bot_state").upsert({ id: "default", mentions_since_id: sinceId })
  if (error) console.error("Supabase since_id mirror failed:", error.message)
}

export async function getUserById(xUserId: string): Promise<XUserRecord | null> {
  const users = await listUsers()
  return users.find((user) => user.xUserId === xUserId) ?? null
}

export async function getUserByHandle(handle: string): Promise<XUserRecord | null> {
  const users = await listUsers()
  const key = handle.replace(/^@/, "").toLowerCase()
  return users.find((user) => user.handle.toLowerCase() === key) ?? null
}

export async function listUsers(): Promise<XUserRecord[]> {
  const remote = await remoteUsers()
  if (remote) return remote
  return (await readState()).users
}

export async function saveUser(user: XUserRecord): Promise<void> {
  await update((state) => {
    const index = state.users.findIndex((item) => item.xUserId === user.xUserId)
    if (index >= 0) state.users[index] = user
    else state.users.push(user)
  })
  const supabase = getSupabase()
  if (!supabase) return
  const { error } = await supabase.from("x_users").upsert({
    x_user_id: user.xUserId,
    handle: user.handle,
    plan: user.plan,
    unsubscribed_at: user.unsubscribedAt ?? null,
    created_at: user.createdAt,
  })
  if (error) console.error("Supabase user mirror failed:", error.message)
}

export async function getMention(postId: string): Promise<MentionRecord | null> {
  const mentions = await listMentions()
  return mentions.find((mention) => mention.postId === postId) ?? null
}

export async function listMentions(): Promise<MentionRecord[]> {
  const remote = await remoteMentions()
  if (remote) return remote
  return (await readState()).mentions
}

export async function saveMention(mention: MentionRecord): Promise<void> {
  await update((state) => {
    const index = state.mentions.findIndex((item) => item.postId === mention.postId)
    if (index >= 0) state.mentions[index] = mention
    else state.mentions.push(mention)
  })
  const supabase = getSupabase()
  if (!supabase) return
  const { error } = await supabase.from("mentions").upsert({
    post_id: mention.postId,
    x_user_id: mention.xUserId,
    conversation_id: mention.conversationId,
    status: mention.status,
    ack_text: mention.ackText ?? null,
    created_at: mention.createdAt,
  })
  if (error) console.error("Supabase mention mirror failed:", error.message)
}

export async function listEpisodes(): Promise<PersonalEpisode[]> {
  const remote = await remoteEpisodes()
  if (remote) return remote
  return (await readState()).episodes
}

export async function saveEpisode(episode: PersonalEpisode): Promise<void> {
  await update((state) => {
    const index = state.episodes.findIndex(
      (item) => item.xUserId === episode.xUserId && item.date === episode.date,
    )
    if (index >= 0) state.episodes[index] = episode
    else state.episodes.push(episode)
  })
  const supabase = getSupabase()
  if (!supabase) return
  const { error } = await supabase.from("episodes").upsert({
    id: episode.id,
    x_user_id: episode.xUserId,
    date: episode.date,
    audio_url: episode.audioUrl,
    transcript_json: episode.transcriptJson,
  })
  if (error) console.error("Supabase episode mirror failed:", error.message)
}

async function remoteSinceId(): Promise<string | null | undefined> {
  const supabase = getSupabase()
  if (!supabase) return undefined
  const { data, error } = await supabase.from("x_bot_state").select("mentions_since_id").eq("id", "default").maybeSingle()
  if (error) {
    console.error("Supabase since_id read failed:", error.message)
    return undefined
  }
  return (data?.mentions_since_id as string | null) ?? null
}

async function remoteUsers(): Promise<XUserRecord[] | null> {
  const supabase = getSupabase()
  if (!supabase) return null
  const { data, error } = await supabase.from("x_users").select("*")
  if (error || !data) return null
  return data.map((row) => ({
    xUserId: String(row.x_user_id),
    handle: String(row.handle),
    plan: "free",
    createdAt: String(row.created_at),
    unsubscribedAt: row.unsubscribed_at ? String(row.unsubscribed_at) : undefined,
  }))
}

async function remoteMentions(): Promise<MentionRecord[] | null> {
  const supabase = getSupabase()
  if (!supabase) return null
  const { data, error } = await supabase.from("mentions").select("*")
  if (error || !data) return null
  return data.map((row) => ({
    postId: String(row.post_id),
    xUserId: String(row.x_user_id),
    conversationId: String(row.conversation_id),
    status: row.status,
    createdAt: String(row.created_at),
    ackText: row.ack_text ? String(row.ack_text) : undefined,
  }))
}

async function remoteEpisodes(): Promise<PersonalEpisode[] | null> {
  const supabase = getSupabase()
  if (!supabase) return null
  const { data, error } = await supabase.from("episodes").select("*")
  if (error || !data) return null
  return data.map((row) => ({
    id: String(row.id),
    xUserId: String(row.x_user_id),
    date: String(row.date).slice(0, 10),
    audioUrl: String(row.audio_url ?? ""),
    transcriptJson: row.transcript_json,
  }))
}

async function readState(): Promise<XState> {
  try {
    const parsed = JSON.parse(await readFile(statePath(), "utf8")) as XState
    return {
      sinceId: parsed.sinceId ?? null,
      users: parsed.users ?? [],
      mentions: parsed.mentions ?? [],
      episodes: parsed.episodes ?? [],
    }
  } catch {
    return { ...EMPTY, users: [], mentions: [], episodes: [] }
  }
}

async function update(change: (state: XState) => void): Promise<void> {
  const state = await readState()
  change(state)
  const file = statePath()
  await mkdir(path.dirname(file), { recursive: true })
  const tmp = `${file}.${process.pid}.tmp`
  await writeFile(tmp, JSON.stringify(state))
  await rename(tmp, file)
}

function statePath(): string {
  return path.join(dataDir(), "x-state.json")
}

export interface BotTokens {
  accessToken: string
  refreshToken: string
  expiresAt: string
}

export async function readBotTokens(): Promise<BotTokens | null> {
  const remote = await remoteBotTokens()
  if (remote) return remote
  try {
    const parsed = JSON.parse(await readFile(tokenPath(), "utf8")) as BotTokens
    if (!parsed.accessToken || !parsed.refreshToken || !parsed.expiresAt) return null
    return parsed
  } catch {
    return null
  }
}

export async function writeBotTokens(tokens: BotTokens): Promise<void> {
  const file = tokenPath()
  await mkdir(path.dirname(file), { recursive: true })
  const tmp = `${file}.${process.pid}.tmp`
  await writeFile(tmp, JSON.stringify(tokens))
  await rename(tmp, file)
  const supabase = getSupabase()
  if (!supabase) return
  const { error } = await supabase.from("x_bot_tokens").upsert({
    id: "default",
    access_token: tokens.accessToken,
    refresh_token: tokens.refreshToken,
    expires_at: tokens.expiresAt,
    updated_at: new Date().toISOString(),
  })
  if (error) console.error("Supabase bot token mirror failed:", error.message)
}

async function remoteBotTokens(): Promise<BotTokens | null> {
  const supabase = getSupabase()
  if (!supabase) return null
  const { data, error } = await supabase.from("x_bot_tokens").select("*").eq("id", "default").maybeSingle()
  if (error || !data?.access_token || !data.refresh_token || !data.expires_at) return null
  return {
    accessToken: String(data.access_token),
    refreshToken: String(data.refresh_token),
    expiresAt: String(data.expires_at),
  }
}

function tokenPath(): string {
  return path.join(dataDir(), "x-bot-tokens.json")
}

import { xApiBase } from "@/lib/x/api"
import { readBotTokens, writeBotTokens, type BotTokens } from "@/lib/x/store"

/** Refresh this long before the access token expires. X user tokens last about two hours. */
const REFRESH_SKEW_MS = 2 * 60 * 1000
const SEEDED_TTL_MS = 2 * 60 * 60 * 1000

export type FetchLike = (input: string, init?: RequestInit) => Promise<Response>

export interface TokenCallOptions {
  fetch?: FetchLike
  now?: Date
}

let refreshInFlight: Promise<BotTokens> | null = null

/**
 * User-context access token for POST /2/tweets.
 * Seeds from X_ACCESS_TOKEN and X_REFRESH_TOKEN the first time, then refreshes
 * before expiry. The refresh token rotates and the new pair is saved.
 */
export async function getUserAccessToken(options: TokenCallOptions = {}): Promise<string> {
  const now = options.now ?? new Date()
  const current = await loadOrSeed(now)
  if (Date.parse(current.expiresAt) - now.getTime() > REFRESH_SKEW_MS) return current.accessToken
  const refreshed = await refreshUserTokens(current, options)
  return refreshed.accessToken
}

/** Always exchange the stored refresh token. Used once after a 401. */
export async function forceRefreshUserToken(options: TokenCallOptions = {}): Promise<string> {
  const now = options.now ?? new Date()
  const current = await loadOrSeed(now)
  const refreshed = await refreshUserTokens(current, options)
  return refreshed.accessToken
}

export interface PostTweetOptions extends TokenCallOptions {
  /** Media ids from uploadUserMedia. Sent as media.media_ids. */
  mediaIds?: string[]
}

export async function postUserTweet(
  text: string,
  options: PostTweetOptions = {},
): Promise<{ id: string; text: string; mediaIds: string[] }> {
  const mediaIds = (options.mediaIds ?? []).filter(Boolean)
  const payload = await postWithUserToken(
    mediaIds.length ? { text, media: { media_ids: mediaIds } } : { text },
    options,
    "post",
  )
  const id = payload.data?.id
  if (!id) throw new Error("X post did not return an id.")
  return { id, text, mediaIds }
}

export type TweetImageType = "image/png" | "image/jpeg" | "image/gif" | "image/webp"

/** Detects a supported tweet image type from magic bytes. */
export function detectImageType(bytes: Buffer): TweetImageType | null {
  if (bytes.length >= 8 && bytes.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))) return "image/png"
  if (bytes.length >= 3 && bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) return "image/jpeg"
  if (bytes.length >= 6 && ["GIF87a", "GIF89a"].includes(bytes.subarray(0, 6).toString("ascii"))) return "image/gif"
  if (bytes.length >= 12 && bytes.subarray(0, 4).toString("ascii") === "RIFF" && bytes.subarray(8, 12).toString("ascii") === "WEBP") return "image/webp"
  return null
}

/** X limit for tweet_image. */
export const MAX_TWEET_IMAGE_BYTES = 5 * 1024 * 1024

/**
 * Uploads one image with the v2 simple upload (POST /2/media/upload, multipart,
 * media_category=tweet_image) and returns its media id. Needs the OAuth 2.0 user
 * token to include the media.write scope. Retries once after a 401 like posts.
 */
export async function uploadUserMedia(
  image: Buffer,
  options: TokenCallOptions & { mediaType?: TweetImageType } = {},
): Promise<{ id: string }> {
  const mediaType = options.mediaType ?? detectImageType(image)
  if (!mediaType) throw new Error("Media must be a PNG, JPEG, GIF or WEBP image.")
  if (image.length > MAX_TWEET_IMAGE_BYTES) throw new Error("Media is larger than the 5 MB tweet image limit.")
  const fetchImpl = options.fetch ?? fetch
  const extension = mediaType.split("/")[1]!.replace("jpeg", "jpg")
  const send = (token: string) => {
    const form = new FormData()
    form.append("media", new Blob([new Uint8Array(image)], { type: mediaType }), `cover.${extension}`)
    form.append("media_category", "tweet_image")
    form.append("media_type", mediaType)
    return fetchImpl(`${xApiBase()}/2/media/upload`, {
      method: "POST",
      headers: { Authorization: `Bearer ${token}` },
      body: form,
      signal: AbortSignal.timeout(30_000),
    })
  }
  let token = await getUserAccessToken(options)
  let response = await send(token)
  if (response.status === 401) {
    token = await forceRefreshUserToken(options)
    response = await send(token)
  }
  if (!response.ok) {
    const detail = (await response.text()).slice(0, 240)
    const scopeHint = response.status === 403 ? " The @HypeCastAI token may be missing the media.write scope." : ""
    throw new Error(`X media upload failed (${response.status}).${scopeHint} ${detail}`)
  }
  const payload = (await response.json()) as { data?: { id?: string | number }; media_id_string?: string }
  const id = payload.data?.id ?? payload.media_id_string
  if (id === undefined || id === null || id === "") throw new Error("X media upload did not return a media id.")
  return { id: String(id) }
}

export async function postUserReply(
  postId: string,
  text: string,
  options: TokenCallOptions = {},
): Promise<{ id: string; inReplyTo: string; text: string }> {
  const payload = await postWithUserToken(
    { text, reply: { in_reply_to_tweet_id: postId } },
    options,
    "reply",
  )
  return { id: payload.data?.id ?? `reply-${postId}`, inReplyTo: postId, text }
}

async function postWithUserToken(
  body: { text: string; reply?: { in_reply_to_tweet_id: string }; media?: { media_ids: string[] } },
  options: TokenCallOptions,
  kind: "post" | "reply",
): Promise<{ data?: { id?: string } }> {
  const fetchImpl = options.fetch ?? fetch
  const send = (token: string) =>
    fetchImpl(`${xApiBase()}/2/tweets`, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${token}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(15_000),
    })

  let token = await getUserAccessToken(options)
  let response = await send(token)
  if (response.status === 401) {
    token = await forceRefreshUserToken(options)
    response = await send(token)
  }
  if (!response.ok) {
    const detail = (await response.text()).slice(0, 240)
    throw new Error(`X ${kind} failed (${response.status}). ${detail}`)
  }
  return (await response.json()) as { data?: { id?: string } }
}

async function loadOrSeed(now: Date): Promise<BotTokens> {
  const stored = await readBotTokens()
  if (stored) return stored
  const accessToken = process.env.X_ACCESS_TOKEN?.trim()
  const refreshToken = process.env.X_REFRESH_TOKEN?.trim()
  if (!accessToken || !refreshToken) {
    throw new Error("X_ACCESS_TOKEN and X_REFRESH_TOKEN are not set, and no stored bot token exists.")
  }
  const seeded: BotTokens = {
    accessToken,
    refreshToken,
    expiresAt: new Date(now.getTime() + SEEDED_TTL_MS).toISOString(),
  }
  await writeBotTokens(seeded)
  return seeded
}

async function refreshUserTokens(current: BotTokens, options: TokenCallOptions): Promise<BotTokens> {
  if (refreshInFlight) return refreshInFlight
  refreshInFlight = exchangeRefreshToken(current, options).finally(() => {
    refreshInFlight = null
  })
  return refreshInFlight
}

async function exchangeRefreshToken(current: BotTokens, options: TokenCallOptions): Promise<BotTokens> {
  const clientId = process.env.X_CLIENT_ID?.trim()
  const clientSecret = process.env.X_CLIENT_SECRET?.trim()
  if (!clientId || !clientSecret) {
    throw new Error("X_CLIENT_ID and X_CLIENT_SECRET are required to refresh the bot token.")
  }
  const fetchImpl = options.fetch ?? fetch
  const now = options.now ?? new Date()
  const body = new URLSearchParams({
    grant_type: "refresh_token",
    refresh_token: current.refreshToken,
  })
  const response = await fetchImpl(`${xApiBase()}/2/oauth2/token`, {
    method: "POST",
    headers: {
      Authorization: basicAuth(clientId, clientSecret),
      "Content-Type": "application/x-www-form-urlencoded",
    },
    body,
  })
  if (!response.ok) {
    const detail = (await response.text()).slice(0, 180)
    throw new Error(`X token refresh failed (${response.status}). ${detail}`)
  }
  const payload = (await response.json()) as {
    access_token?: string
    refresh_token?: string
    expires_in?: number
  }
  if (!payload.access_token || !payload.refresh_token) {
    throw new Error("X token refresh did not return a rotated access token and refresh token.")
  }
  const next: BotTokens = {
    accessToken: payload.access_token,
    refreshToken: payload.refresh_token,
    expiresAt: new Date(now.getTime() + (payload.expires_in ?? 7200) * 1000).toISOString(),
  }
  await writeBotTokens(next)
  return next
}

export function basicAuth(clientId: string, clientSecret: string): string {
  const raw = `${encodeURIComponent(clientId)}:${encodeURIComponent(clientSecret)}`
  return `Basic ${Buffer.from(raw).toString("base64")}`
}

import { NextResponse } from "next/server"
import { detectImageType, MAX_TWEET_IMAGE_BYTES, postUserTweet, uploadUserMedia } from "@/lib/x/oauth"
import { isDuplicatePost, recordPostedText } from "@/lib/x/recent-posts"
import { cronAuthorized } from "@/lib/x/cron"
import { tweetTextIssue, weightedTweetLength } from "@/lib/x/tweet-text"
import { downloadEpisodeCoverPng } from "@/lib/supabase"
import { getDaily, getDailyByDate, getDailyBySlug } from "@/lib/daily/store"

export const runtime = "nodejs"
export const dynamic = "force-dynamic"
export const maxDuration = 60

const HANDLE = "HypeCastAI"

interface XPostBody {
  text?: unknown
  dryRun?: unknown
  /** Daily episode id, YYYY-MM-DD date, or sample slug. Attaches that episode's stored square PNG cover. */
  episodeId?: unknown
  /** Public https URL of a PNG/JPEG/GIF/WEBP image to attach. */
  imageUrl?: unknown
  /** Base64 (or data URL) of a PNG/JPEG/GIF/WEBP image to attach. */
  imageBase64?: unknown
  /** When true, post text only if the image cannot be loaded or uploaded. Default false: fail instead. */
  allowTextOnly?: unknown
}

type ImageResult = { image: Buffer } | { error: string; status: number }

export async function POST(request: Request) {
  if (!authorized(request)) return NextResponse.json({ error: "Unauthorized" }, { status: 401 })
  let body: XPostBody
  try {
    body = (await request.json()) as XPostBody
  } catch {
    return NextResponse.json({ error: "Send a JSON body." }, { status: 400 })
  }
  if (typeof body.text !== "string") {
    return NextResponse.json({ error: "Text is required." }, { status: 400 })
  }
  const text = body.text.trim()
  const issue = tweetTextIssue(text)
  if (issue) return NextResponse.json({ error: issue }, { status: 400 })
  if (await isDuplicatePost(text)) {
    return NextResponse.json(
      { error: "This exact text was already posted in the last 24 hours." },
      { status: 409 },
    )
  }
  const sources = [body.episodeId, body.imageUrl, body.imageBase64].filter((value) => value !== undefined && value !== null && value !== "")
  if (sources.length > 1) {
    return NextResponse.json({ error: "Send only one of episodeId, imageUrl or imageBase64." }, { status: 400 })
  }
  const wantsMedia = sources.length === 1
  const allowTextOnly = body.allowTextOnly === true

  let image: Buffer | null = null
  let mediaError: string | null = null
  if (wantsMedia) {
    const loaded = await loadImage(body)
    if ("error" in loaded) {
      if (!allowTextOnly) {
        return NextResponse.json({ error: loaded.error, media: false }, { status: loaded.status })
      }
      mediaError = loaded.error
    } else {
      image = loaded.image
    }
  }

  if (body.dryRun === true) {
    return NextResponse.json({
      dryRun: true,
      length: weightedTweetLength(text),
      media: Boolean(image),
      ...(image ? { media_type: detectImageType(image), media_bytes: image.length } : {}),
      ...(mediaError ? { media_error: mediaError } : {}),
    })
  }

  let mediaIds: string[] = []
  if (image) {
    try {
      const uploaded = await uploadUserMedia(image)
      mediaIds = [uploaded.id]
    } catch (error) {
      const message = error instanceof Error ? error.message : "X media upload failed."
      if (!allowTextOnly) return NextResponse.json({ error: message, media: false }, { status: 502 })
      mediaError = message
    }
  }

  try {
    const posted = await postUserTweet(text, { mediaIds })
    await recordPostedText(text)
    return NextResponse.json({
      id: posted.id,
      url: `https://x.com/${HANDLE}/status/${posted.id}`,
      media: mediaIds.length > 0,
      ...(mediaIds.length ? { media_ids: mediaIds } : {}),
      ...(mediaError ? { media_error: mediaError } : {}),
    })
  } catch (error) {
    const message = error instanceof Error ? error.message : "X post failed."
    return NextResponse.json({ error: message }, { status: 500 })
  }
}

async function loadImage(body: XPostBody): Promise<ImageResult> {
  let image: Buffer | null = null
  if (typeof body.episodeId === "string" && body.episodeId.trim()) {
    const key = body.episodeId.trim()
    const episode = /^\d{4}-\d{2}-\d{2}$/.test(key)
      ? await getDailyByDate(key).catch(() => null)
      : ((await getDailyBySlug(key).catch(() => null)) ?? (await getDaily(key).catch(() => null)))
    if (!episode) return { error: `No daily episode matches "${key}".`, status: 404 }
    image = await downloadEpisodeCoverPng(episode.id, "square").catch(() => null)
    if (!image) return { error: "That episode has no stored PNG cover yet.", status: 404 }
  } else if (typeof body.imageBase64 === "string" && body.imageBase64.trim()) {
    const raw = body.imageBase64.trim().replace(/^data:[^;,]+;base64,/, "")
    if (!/^[A-Za-z0-9+/=\s]+$/.test(raw)) return { error: "imageBase64 is not valid base64.", status: 400 }
    image = Buffer.from(raw, "base64")
  } else if (typeof body.imageUrl === "string" && body.imageUrl.trim()) {
    const fetched = await fetchImage(body.imageUrl.trim())
    if ("error" in fetched) return fetched
    image = fetched.image
  } else {
    return { error: "episodeId, imageUrl and imageBase64 must be non-empty strings.", status: 400 }
  }
  if (!image.length) return { error: "The image is empty.", status: 400 }
  if (image.length > MAX_TWEET_IMAGE_BYTES) return { error: "The image is larger than the 5 MB tweet image limit.", status: 400 }
  if (!detectImageType(image)) return { error: "The image must be PNG, JPEG, GIF or WEBP.", status: 400 }
  return { image }
}

async function fetchImage(url: string): Promise<ImageResult> {
  let parsed: URL
  try {
    parsed = new URL(url)
  } catch {
    return { error: "imageUrl is not a valid URL.", status: 400 }
  }
  if (parsed.protocol !== "https:") return { error: "imageUrl must use https.", status: 400 }
  if (isPrivateHost(parsed.hostname)) return { error: "imageUrl points at a private host.", status: 400 }
  try {
    const response = await fetch(parsed, { redirect: "follow", signal: AbortSignal.timeout(15_000) })
    if (!response.ok) return { error: `Could not fetch imageUrl (${response.status}).`, status: 400 }
    const length = Number(response.headers.get("content-length") ?? "0")
    if (length > MAX_TWEET_IMAGE_BYTES) return { error: "The image is larger than the 5 MB tweet image limit.", status: 400 }
    return { image: Buffer.from(await response.arrayBuffer()) }
  } catch {
    return { error: "Could not fetch imageUrl.", status: 400 }
  }
}

function isPrivateHost(hostname: string): boolean {
  const host = hostname.toLowerCase().replace(/^\[|\]$/g, "")
  if (host === "localhost" || host.endsWith(".localhost") || host.endsWith(".local") || host.endsWith(".internal")) return true
  if (host === "::1" || host.startsWith("fc") || host.startsWith("fd") || host.startsWith("fe80")) return true
  const v4 = /^(\d+)\.(\d+)\.(\d+)\.(\d+)$/.exec(host)
  if (!v4) return false
  const [a, b] = [Number(v4[1]), Number(v4[2])]
  return a === 10 || a === 127 || a === 0 || (a === 172 && b >= 16 && b <= 31) || (a === 192 && b === 168) || (a === 169 && b === 254)
}

function authorized(request: Request): boolean {
  if (cronAuthorized(request)) return true
  const cookie = request.headers.get("cookie") ?? ""
  const match = /(?:^|;\s*)hypecast_admin=([^;]+)/.exec(cookie)
  if (!match?.[1]) return false
  return cronAuthorized(new Request(request.url, { headers: { "x-cron-secret": decodeURIComponent(match[1]) } }))
}

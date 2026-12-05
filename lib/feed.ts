/**
 * Podcast RSS for the HypeCast dailies. Built for Apple Podcasts and Spotify submission:
 * itunes:image 3000x3000, itunes:category, itunes:explicit, owner, enclosure url/length/type, guid.
 * Public copy rules apply: no host names and no framing words in titles or descriptions.
 */
import { SITE_CTA, SITE_TAGLINE } from "@/lib/site-copy"

export interface FeedEpisode {
  id: string
  date: string
  title: string
  subtitle: string
  storyTitles: string[]
  audioUrl: string
  audioBytes: number
  durationSeconds: number | null
  publishedAt: string
}

export interface FeedOptions {
  siteUrl: string
  ownerEmail?: string | null
  now?: Date
}

export const FEED_TITLE = "HypeCast Daily"
export const FEED_DESCRIPTION = `${SITE_TAGLINE} A short daily briefing on the biggest stories in AI, voiced by HypeCast, an AI podcast bot. Every claim links back to its source on the episode page. ${SITE_CTA} Tag @HypeCastAI under any X post to get a podcast of your own.`

const BANNED = /sysphus|sisyphus|fern\b|two hosts|two cats|both sides|debate|60-second/i

export function clean(text: string): string {
  return text.replace(/\s+/g, " ").trim()
}

/** Drops any sentence or title that contains banned public-copy terms. */
export function publicSafe(text: string): string {
  return clean(text)
    .split(/(?<=[.!?])\s+/)
    .filter((part) => !BANNED.test(part))
    .join(" ")
}

export function xmlEscape(text: string): string {
  return text.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;").replace(/'/g, "&apos;")
}

/** Wrap in CDATA, splitting any "]]>" so the section stays well-formed. */
export function cdata(text: string): string {
  return `<![CDATA[${text.replace(/\]\]>/g, "]]]]><![CDATA[>")}]]>`
}

export function rfc822(date: Date): string {
  return date.toUTCString()
}

export function itunesDuration(seconds: number): string {
  const total = Math.max(0, Math.round(seconds))
  const h = Math.floor(total / 3600)
  const m = Math.floor((total % 3600) / 60)
  const s = total % 60
  const pad = (n: number) => String(n).padStart(2, "0")
  return h > 0 ? `${h}:${pad(m)}:${pad(s)}` : `${pad(m)}:${pad(s)}`
}

export function episodeDescription(episode: FeedEpisode, siteUrl: string): string {
  const stories = episode.storyTitles.map(publicSafe).filter(Boolean)
  const lines = [publicSafe(episode.subtitle)]
  if (stories.length) lines.push(`Today: ${stories.join("; ")}.`)
  lines.push(`Sources and transcript: ${siteUrl}/d/${episode.date}`)
  return lines.filter(Boolean).join("\n\n")
}

export function buildFeed(episodes: FeedEpisode[], options: FeedOptions): string {
  const site = options.siteUrl.replace(/\/$/, "")
  const sorted = [...episodes].sort((a, b) => (a.publishedAt < b.publishedAt ? 1 : -1))
  const now = options.now ?? new Date()
  const latest = sorted[0] ? new Date(sorted[0].publishedAt) : now
  const owner = options.ownerEmail?.trim()
  const items = sorted
    .map((ep) => {
      const title = publicSafe(ep.title) || `HypeCast Daily, ${ep.date}`
      return [
        "    <item>",
        `      <title>${xmlEscape(title)}</title>`,
        `      <description>${cdata(episodeDescription(ep, site))}</description>`,
        `      <link>${xmlEscape(`${site}/d/${ep.date}`)}</link>`,
        `      <guid isPermaLink="false">${xmlEscape(`hypecast-daily-${ep.id}`)}</guid>`,
        `      <pubDate>${rfc822(new Date(ep.publishedAt))}</pubDate>`,
        `      <enclosure url="${xmlEscape(ep.audioUrl)}" length="${ep.audioBytes}" type="audio/mpeg"/>`,
        ep.durationSeconds ? `      <itunes:duration>${itunesDuration(ep.durationSeconds)}</itunes:duration>` : null,
        "      <itunes:episodeType>full</itunes:episodeType>",
        "      <itunes:explicit>false</itunes:explicit>",
        "    </item>",
      ]
        .filter((line): line is string => line !== null)
        .join("\n")
    })
    .join("\n")
  return [
    '<?xml version="1.0" encoding="UTF-8"?>',
    '<rss version="2.0" xmlns:itunes="http://www.itunes.com/dtds/podcast-1.0.dtd" xmlns:atom="http://www.w3.org/2005/Atom" xmlns:content="http://purl.org/rss/1.0/modules/content/">',
    "  <channel>",
    `    <title>${xmlEscape(FEED_TITLE)}</title>`,
    `    <link>${xmlEscape(site)}</link>`,
    `    <atom:link href="${xmlEscape(`${site}/feed.xml`)}" rel="self" type="application/rss+xml"/>`,
    `    <description>${cdata(FEED_DESCRIPTION)}</description>`,
    "    <language>en-us</language>",
    `    <copyright>${xmlEscape(`© ${now.getUTCFullYear()} HypeCast`)}</copyright>`,
    `    <lastBuildDate>${rfc822(latest)}</lastBuildDate>`,
    "    <generator>HypeCast</generator>",
    "    <ttl>60</ttl>",
    "    <image>",
    `      <url>${xmlEscape(`${site}/podcast-cover.png`)}</url>`,
    `      <title>${xmlEscape(FEED_TITLE)}</title>`,
    `      <link>${xmlEscape(site)}</link>`,
    "    </image>",
    "    <itunes:author>HypeCast</itunes:author>",
    `    <itunes:summary>${xmlEscape(FEED_DESCRIPTION)}</itunes:summary>`,
    "    <itunes:owner>",
    "      <itunes:name>HypeCast</itunes:name>",
    owner ? `      <itunes:email>${xmlEscape(owner)}</itunes:email>` : null,
    "    </itunes:owner>",
    `    <itunes:image href="${xmlEscape(`${site}/podcast-cover.png`)}"/>`,
    '    <itunes:category text="Technology"/>',
    '    <itunes:category text="News">',
    '      <itunes:category text="Tech News"/>',
    "    </itunes:category>",
    "    <itunes:explicit>false</itunes:explicit>",
    "    <itunes:type>episodic</itunes:type>",
    items,
    "  </channel>",
    "</rss>",
    "",
  ]
    .filter((line): line is string => line !== null)
    .join("\n")
}

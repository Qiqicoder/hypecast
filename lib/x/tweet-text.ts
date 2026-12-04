/** X weighted-length rules (twitter-text v3): 280 units, URLs count as 23. */

export const MAX_WEIGHTED_TWEET_LENGTH = 280

const SCALE = 100
const DEFAULT_WEIGHT = 200
const TRANSFORMED_URL_LENGTH = 23
const LIGHT_RANGES: Array<{ start: number; end: number }> = [
  { start: 0, end: 4351 },
  { start: 8192, end: 8205 },
  { start: 8208, end: 8223 },
  { start: 8242, end: 8247 },
]

export function weightedTweetLength(text: string): number {
  const urls = urlRanges(text)
  let units = 0
  const segmenter = new Intl.Segmenter("en", { granularity: "grapheme" })
  for (const { index } of segmenter.segment(text)) {
    const url = urls.find((range) => index >= range.start && index < range.end)
    if (url) {
      if (index === url.start) units += TRANSFORMED_URL_LENGTH * SCALE
      continue
    }
    const codePoint = text.codePointAt(index) ?? 0
    units += weightFor(codePoint)
  }
  return Math.floor(units / SCALE)
}

export function tweetTextIssue(text: string): string | null {
  if (!text.trim()) return "Text is required."
  const length = weightedTweetLength(text)
  if (length > MAX_WEIGHTED_TWEET_LENGTH) {
    return `Text is ${length} weighted characters; the limit is ${MAX_WEIGHTED_TWEET_LENGTH}.`
  }
  return null
}

function weightFor(codePoint: number): number {
  for (const range of LIGHT_RANGES) {
    if (codePoint >= range.start && codePoint <= range.end) return 100
  }
  return DEFAULT_WEIGHT
}

function urlRanges(text: string): Array<{ start: number; end: number }> {
  const ranges: Array<{ start: number; end: number }> = []
  const pattern = /https?:\/\/[^\s<>]+/gi
  let match: RegExpExecArray | null
  while ((match = pattern.exec(text))) {
    const start = match.index
    let end = start + match[0].length
    while (end > start && /[.,!?;:]/.test(text.charAt(end - 1))) end -= 1
    while (end > start && text.charAt(end - 1) === ")") {
      const slice = text.slice(start, end)
      const opens = (slice.match(/\(/g) ?? []).length
      const closes = (slice.match(/\)/g) ?? []).length
      if (closes > opens) end -= 1
      else break
    }
    if (end > start) ranges.push({ start, end })
    if (match[0].length === 0) pattern.lastIndex += 1
  }
  return ranges
}

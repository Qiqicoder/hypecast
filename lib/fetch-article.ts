import { lookup } from "node:dns/promises"
import { isIP } from "node:net"
import * as cheerio from "cheerio"

const BLOCKED_HOSTS = new Set(["localhost", "metadata.google.internal"])

export async function assertPublicHttpUrl(raw: string): Promise<URL> {
  let url: URL
  try {
    url = new URL(raw)
  } catch {
    throw new Error("That link is not a valid URL.")
  }
  if (url.protocol !== "http:" && url.protocol !== "https:") {
    throw new Error("Only http and https links can be read.")
  }
  if (url.username || url.password) {
    throw new Error("Links with embedded credentials are not allowed.")
  }
  const host = url.hostname.toLowerCase()
  if (BLOCKED_HOSTS.has(host) || host.endsWith(".local") || host.endsWith(".internal")) {
    throw new Error("That host is not allowed.")
  }
  if (isIP(host)) {
    if (isPrivateIp(host)) throw new Error("That address is not allowed.")
    return url
  }
  const records = await lookup(host, { all: true })
  if (!records.length || records.some((record) => isPrivateIp(record.address))) {
    throw new Error("That host resolves to a private address.")
  }
  return url
}

export async function fetchArticle(rawUrl: string): Promise<{ title: string; text: string; url: string }> {
  const url = await assertPublicHttpUrl(rawUrl)
  const html = await fetchHtml(url, 0)
  const { title, text } = articleTextFromHtml(html)
  if (text.length < 80) {
    throw new Error("Could not read enough text from that page. Paste the story instead.")
  }
  return { title: title.slice(0, 180), text, url: url.toString() }
}

async function fetchHtml(url: URL, redirects: number): Promise<string> {
  const response = await fetch(url, {
    redirect: "manual",
    headers: {
      "user-agent": "HypeCast/0.1",
      accept: "text/html,application/xhtml+xml",
    },
    signal: AbortSignal.timeout(12_000),
  })
  if (response.status >= 300 && response.status < 400) {
    const location = response.headers.get("location")
    if (!location || redirects >= 3) throw new Error("That page redirected too many times.")
    const next = await assertPublicHttpUrl(new URL(location, url).toString())
    return fetchHtml(next, redirects + 1)
  }
  if (!response.ok) throw new Error(`The page returned ${response.status}.`)
  const bytes = await response.arrayBuffer()
  if (bytes.byteLength > 1_500_000) throw new Error("That page is too large to read.")
  return new TextDecoder("utf-8", { fatal: false }).decode(bytes)
}

export function articleTextFromHtml(html: string): { title: string; text: string } {
  const $ = cheerio.load(html)
  const title =
    $('meta[property="og:title"]').attr("content")?.trim() ||
    $("title").first().text().trim() ||
    ""
  $("script, style, noscript, nav, footer, header, svg, form, iframe").remove()
  $("body *").append(" ")
  const root = $("article").text() || $("main").text() || $("body").text()
  const text = root.replace(/\s+/g, " ").trim().slice(0, 12_000)
  return { title: title.slice(0, 180), text }
}

function isPrivateIp(ip: string): boolean {
  const value = ip.toLowerCase()
  if (value.includes(":")) {
    return (
      value === "::1" ||
      value === "::" ||
      value.startsWith("fc") ||
      value.startsWith("fd") ||
      value.startsWith("fe80") ||
      value.startsWith("::ffff:127.") ||
      value.startsWith("::ffff:10.") ||
      value.startsWith("::ffff:192.168.") ||
      value.startsWith("::ffff:169.254.")
    )
  }
  const [a = 0, b = 0] = value.split(".").map(Number)
  if (a === 10 || a === 127 || a === 0) return true
  if (a === 169 && b === 254) return true
  if (a === 192 && b === 168) return true
  if (a === 172 && b >= 16 && b <= 31) return true
  if (a === 100 && b >= 64 && b <= 127) return true
  return false
}

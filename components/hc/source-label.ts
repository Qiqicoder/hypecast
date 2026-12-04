/** "@author · post" for X links, host + path otherwise. */
export function sourceLabel(url: string): string {
  try {
    const parsed = new URL(url)
    const status = parsed.pathname.match(/^\/([^/]+)\/status\/\d+/)
    if (status && /(^|\.)(x|twitter)\.com$/.test(parsed.hostname)) return `@${status[1]} · post`
    const path = parsed.pathname.length > 1 ? parsed.pathname.slice(0, 28) : ""
    return parsed.hostname.replace(/^www\./, "") + path
  } catch {
    return url
  }
}

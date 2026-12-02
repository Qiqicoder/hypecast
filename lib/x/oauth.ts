import { createHmac, randomBytes } from "node:crypto"

export interface OAuthCredentials {
  apiKey: string
  apiSecret: string
  accessToken: string
  accessSecret: string
}

export function rfc3986(value: string): string {
  return encodeURIComponent(value).replace(/[!'()*]/g, (char) => `%${char.charCodeAt(0).toString(16).toUpperCase()}`)
}

/**
 * OAuth 1.0a header for user-context writes (POST /2/tweets).
 * The JSON body is not part of the signature base string.
 */
export function buildOAuthAuthorization(
  method: string,
  url: string,
  credentials: OAuthCredentials,
  extra: { nonce?: string; timestamp?: string } = {},
): string {
  const oauth: Record<string, string> = {
    oauth_consumer_key: credentials.apiKey,
    oauth_nonce: extra.nonce ?? randomBytes(16).toString("hex"),
    oauth_signature_method: "HMAC-SHA1",
    oauth_timestamp: extra.timestamp ?? Math.floor(Date.now() / 1000).toString(),
    oauth_token: credentials.accessToken,
    oauth_version: "1.0",
  }
  const pairs = Object.keys(oauth)
    .sort()
    .map((key) => `${rfc3986(key)}=${rfc3986(oauth[key]!)}`)
  const base = [method.toUpperCase(), rfc3986(url), rfc3986(pairs.join("&"))].join("&")
  const signingKey = `${rfc3986(credentials.apiSecret)}&${rfc3986(credentials.accessSecret)}`
  oauth.oauth_signature = createHmac("sha1", signingKey).update(base).digest("base64")
  const header = Object.keys(oauth)
    .sort()
    .map((key) => `${rfc3986(key)}="${rfc3986(oauth[key]!)}"`)
    .join(", ")
  return `OAuth ${header}`
}

export function userContextCredentials(): OAuthCredentials | null {
  const apiKey = process.env.X_API_KEY?.trim()
  const apiSecret = process.env.X_API_SECRET?.trim()
  const accessToken = process.env.X_ACCESS_TOKEN?.trim()
  const accessSecret = process.env.X_ACCESS_SECRET?.trim()
  if (!apiKey || !apiSecret || !accessToken || !accessSecret) return null
  return { apiKey, apiSecret, accessToken, accessSecret }
}

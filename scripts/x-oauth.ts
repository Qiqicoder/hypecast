import { createHash, randomBytes } from "node:crypto"
import { createServer } from "node:http"
import { xApiBase } from "../lib/x/api"
import { basicAuth } from "../lib/x/oauth"
import { writeBotTokens } from "../lib/x/store"

const SCOPES = "tweet.read tweet.write users.read offline.access"
const PORT = Number(process.env.X_OAUTH_PORT || 8788)
const REDIRECT = `http://127.0.0.1:${PORT}/callback`

const clientId = process.env.X_CLIENT_ID?.trim()
const clientSecret = process.env.X_CLIENT_SECRET?.trim()
if (!clientId || !clientSecret) {
  console.error("Set X_CLIENT_ID and X_CLIENT_SECRET. Add this callback in the X app: " + REDIRECT)
  process.exit(1)
}

const verifier = randomBytes(32).toString("base64url")
const challenge = createHash("sha256").update(verifier).digest("base64url")
const state = randomBytes(16).toString("base64url")
const authorize = new URL("https://x.com/i/oauth2/authorize")
authorize.searchParams.set("response_type", "code")
authorize.searchParams.set("client_id", clientId)
authorize.searchParams.set("redirect_uri", REDIRECT)
authorize.searchParams.set("scope", SCOPES)
authorize.searchParams.set("state", state)
authorize.searchParams.set("code_challenge", challenge)
authorize.searchParams.set("code_challenge_method", "S256")

console.log("Open this URL in a browser while logged in as the @HypeCastAI bot:\n")
console.log(authorize.toString())
console.log(`\nWaiting on ${REDIRECT}`)

const code = await new Promise<string>((resolve, reject) => {
  const server = createServer((request, response) => {
    const url = new URL(request.url ?? "/", REDIRECT)
    if (url.pathname !== "/callback") {
      response.writeHead(404).end()
      return
    }
    const error = url.searchParams.get("error")
    const returned = url.searchParams.get("state")
    const authCode = url.searchParams.get("code")
    if (error || returned !== state || !authCode) {
      response.writeHead(400).end("Authorization did not complete.")
      server.close()
      reject(new Error(error || "The OAuth callback was missing a code or state."))
      return
    }
    response.writeHead(200, { "Content-Type": "text/plain" }).end("HypeCast has the bot tokens. You can close this tab.")
    server.close()
    resolve(authCode)
  })
  server.listen(PORT, "127.0.0.1")
  setTimeout(() => {
    server.close()
    reject(new Error("Timed out waiting for the X callback."))
  }, 5 * 60 * 1000).unref()
})

const body = new URLSearchParams({
  grant_type: "authorization_code",
  code,
  redirect_uri: REDIRECT,
  code_verifier: verifier,
})
const response = await fetch(`${xApiBase()}/2/oauth2/token`, {
  method: "POST",
  headers: {
    Authorization: basicAuth(clientId, clientSecret),
    "Content-Type": "application/x-www-form-urlencoded",
  },
  body,
})
if (!response.ok) {
  console.error(`Token exchange failed (${response.status}).`, (await response.text()).slice(0, 400))
  process.exit(1)
}
const payload = (await response.json()) as {
  access_token?: string
  refresh_token?: string
  expires_in?: number
}
if (!payload.access_token || !payload.refresh_token) {
  console.error("X did not return an access token and a refresh token. Check the app has offline.access.")
  process.exit(1)
}
const expiresAt = new Date(Date.now() + (payload.expires_in ?? 7200) * 1000).toISOString()
await writeBotTokens({
  accessToken: payload.access_token,
  refreshToken: payload.refresh_token,
  expiresAt,
})
console.log("\nSaved the bot tokens locally. Put these in the host env as well. Do not commit them.\n")
console.log(`X_ACCESS_TOKEN=${payload.access_token}`)
console.log(`X_REFRESH_TOKEN=${payload.refresh_token}`)
console.log(`expires ${expiresAt}`)

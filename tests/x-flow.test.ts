import assert from "node:assert/strict"
import { mkdtempSync } from "node:fs"
import { tmpdir } from "node:os"
import path from "node:path"
import { createElement } from "react"
import { renderToStaticMarkup } from "react-dom/server"
import test from "node:test"
import { PersonalPageView } from "../components/personal-page"
import { readEpisodeAudio } from "../lib/jobs/store"
import { buildOAuthAuthorization } from "../lib/x/oauth"
import { buildDailyEpisodes } from "../lib/x/daily"
import { getPersonalEpisode, getPersonalPage } from "../lib/x/page-data"
import { pollMentions } from "../lib/x/poll"
import { MockXClient } from "../lib/x/client"
import { GET as pollRoute } from "../app/api/cron/poll-mentions/route"

process.env.X_MOCK = "1"
process.env.HYPECAST_MOCK = "1"
process.env.CRON_SECRET = "test-secret"
process.env.APP_URL = "http://localhost:3000"
process.env.HYPECAST_DEMO_HANDLE = "alice"
process.env.HYPECAST_DATA_DIR = mkdtempSync(path.join(tmpdir(), "hypecast-x-"))

const NOW = new Date("2026-12-02T15:00:00.000Z")

test("cron route rejects a missing secret", async () => {
  const response = await pollRoute(new Request("http://localhost/api/cron/poll-mentions"))
  assert.equal(response.status, 401)
})

test("oauth header signs a user-context write", () => {
  const header = buildOAuthAuthorization(
    "POST",
    "https://api.x.com/2/tweets",
    { apiKey: "key", apiSecret: "secret", accessToken: "token", accessSecret: "access" },
    { nonce: "nonce", timestamp: "1700000000" },
  )
  assert.match(header, /^OAuth /)
  assert.match(header, /oauth_signature="/)
  assert.match(header, /oauth_consumer_key="key"/)
})

test("mention ack, daily episode, and /u/handle render", async () => {
  const client = new MockXClient(NOW)
  const first = await pollMentions({ client, now: NOW })
  assert.equal(first.queued, 4)
  assert.ok(first.replies >= 8)

  const repliesFor = (id: string) => client.replies.filter((reply) => reply.inReplyTo === id)
  assert.equal(repliesFor("2001").length, 1)
  assert.match(repliesFor("2001")[0]!.text, /@alice Added\. 1 thread in your queue for tomorrow/)
  assert.match(repliesFor("2001")[0]!.text, /http:\/\/localhost:3000\/u\/alice/)
  assert.match(repliesFor("2001")[0]!.text, /Automated account/)
  assert.match(repliesFor("2002")[0]!.text, /2 threads/)
  assert.match(repliesFor("2003")[0]!.text, /3 threads/)
  assert.match(repliesFor("2004")[0]!.text, /free cap of 3/)
  assert.match(repliesFor("2005")[0]!.text, /already in your queue/)
  assert.match(repliesFor("2006")[0]!.text, /30 days old/)
  assert.match(repliesFor("2007")[0]!.text, /profile photo/)
  assert.equal(repliesFor("2008").length, 0)
  assert.match(repliesFor("2009")[0]!.text, /@carol Stopped/)
  assert.match(repliesFor("2010")[0]!.text, /@alice Added\. 1 thread/)

  for (const reply of client.replies) {
    assert.equal(repliesFor(reply.inReplyTo).length, 1)
  }

  const before = client.replies.length
  const second = await pollMentions({ client, now: NOW })
  assert.equal(second.scanned, 0)
  assert.equal(client.replies.length, before)

  const daily = await buildDailyEpisodes({ client, now: NOW })
  assert.equal(daily.date, "2026-12-02")
  assert.equal(daily.sourceDay, "2026-12-01")
  assert.equal(daily.episodes.length, 1)
  assert.equal(daily.episodes[0]?.handle, "alice")

  const page = await getPersonalPage("alice")
  assert.ok(page)
  assert.ok(page.latest)
  assert.equal(page.latest.date, "2026-12-02")
  assert.equal(page.queue.length, 1)
  assert.equal(page.queue[0]?.conversationId, "9005")
  const cited = page.latest.transcriptJson.lines.filter((line) => line.sourceUrl)
  assert.ok(cited.length >= 8)
  assert.match(cited[0]!.sourceUrl ?? "", /https:\/\/x\.com\/i\/web\/status\//)

  const audio = await readEpisodeAudio(page.latest.id)
  assert.ok(audio)
  assert.ok(audio.length > 1000)
  assert.ok(audio[0] === 0xff || audio.subarray(0, 3).toString() === "ID3")

  const html = renderToStaticMarkup(createElement(PersonalPageView, { handle: "alice", data: page }))
  assert.match(html, /@alice/)
  assert.match(html, new RegExp(page.latest.audioUrl.replaceAll("/", "\\/")))
  assert.match(html, /Source post/)
  assert.match(html, /https:\/\/x\.com\/i\/web\/status\//)
  assert.match(html, /Queue for tomorrow/)
  assert.match(html, /Thread 9005/)

  const dated = await getPersonalEpisode("alice", "2026-12-02")
  const dateHtml = renderToStaticMarkup(
    createElement(PersonalPageView, { handle: "alice", data: dated, focusDate: "2026-12-02" }),
  )
  assert.match(dateHtml, /Source post/)
  assert.match(dateHtml, /2026-12-02/)

  const carol = await getPersonalPage("carol")
  assert.ok(carol?.user.unsubscribedAt)
  assert.equal(carol?.latest, null)
})

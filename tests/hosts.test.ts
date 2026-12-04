import assert from "node:assert/strict"
import test from "node:test"
import { hostColor, hostName } from "@/components/hosts"

test("speaker ids map to host names on read", () => {
  assert.equal(hostName("mira"), "Fern")
  assert.equal(hostName("ren"), "Sisyphus")
  assert.equal(hostName("hype"), "Fern")
  assert.equal(hostName("hold"), "Sisyphus")
})

test("each host keeps one color class", () => {
  assert.equal(hostColor("mira"), hostColor("hype"))
  assert.equal(hostColor("ren"), hostColor("hold"))
  assert.notEqual(hostColor("mira"), hostColor("ren"))
})

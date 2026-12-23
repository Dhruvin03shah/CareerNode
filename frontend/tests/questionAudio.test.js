import test from "node:test"
import assert from "node:assert/strict"
import { questionAudioCache } from "../src/lib/questionAudio.js"

test("concurrent and repeated questions share audio, feedback stays private", async () => {
  let requests = 0
  const get = questionAudioCache(async () => ++requests)
  assert.deepEqual(await Promise.all([get("Q", true), get("Q", true)]), [1, 1])
  assert.equal(await get("Q", true), 1)
  assert.equal(await get("Feedback", false), 2)
  assert.equal(await get("Feedback", false), 3)
})

test("failed audio requests can be retried", async () => {
  let requests = 0
  const get = questionAudioCache(async () => ++requests === 1 ? null : "audio")
  assert.equal(await get("Q", true), null)
  assert.equal(await get("Q", true), "audio")
})

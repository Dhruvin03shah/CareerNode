import test from "node:test"
import assert from "node:assert/strict"
import { startCaptions } from "../src/lib/liveCaptions.js"

function segment(transcript, isFinal = false) {
  return Object.assign([{ transcript }], { isFinal })
}

test("partial words are replaced and only final speech is submitted as fallback", () => {
  let rec, preview, starts = 0
  class Speech {
    constructor() { rec = this }
    start() { starts++ }
    stop() { this.onend() }
    abort() {}
  }
  const session = startCaptions(Speech, value => { preview = value }, assert.fail)
  rec.onresult({ results: [segment("I use", true), segment("sequel")] })
  assert.equal(preview, "I use sequel")
  assert.equal(session.transcript(), "I use")
  rec.onresult({ results: [segment("I use", true), segment("SQL", true)] })
  assert.equal(preview, "I use SQL")
  rec.onend()
  rec.onresult({ results: [segment("every day", true)] })
  assert.equal(preview, "I use SQL every day")
  session.stop()
  assert.equal(starts, 2)
  session.close()
  assert.equal(rec.onresult, null)
  assert.equal(session.transcript(), preview)
})

test("missing or denied recognition leaves recording available", () => {
  let errors = 0
  const unavailable = () => { errors++ }
  assert.equal(startCaptions(undefined, assert.fail, unavailable), null)
  class Denied { start() { throw new Error("denied") } }
  const session = startCaptions(Denied, assert.fail, unavailable)
  session.stop()
  session.close()
  assert.equal(session.transcript(), "")
  assert.equal(errors, 2)
})

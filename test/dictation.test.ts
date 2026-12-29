import test from "node:test"
import assert from "node:assert/strict"
import { readFileSync } from "node:fs"
import { setTimeout as sleep } from "node:timers/promises"
import { placed } from "../gui/shared.ts"
import { BYTES_PER_SECOND } from "../src/audio.ts"
import { answer, Dictation } from "../src/dictation.ts"
import type { CaptureEvents } from "../src/recorder.ts"
import { languages } from "../src/settings.ts"

const voiced = (seconds: number) => { const pcm = Buffer.alloc(seconds * BYTES_PER_SECOND); for (let i = 0; i < pcm.length; i += 2) pcm.writeInt16LE(Math.round(Math.sin(i / 7) * 6000), i); return pcm }
function setup(broken = false) {
  let saved: unknown = { model: "p/final", preview: "p/fast" }, events!: CaptureEvents, down = broken
  const recorder = { prepare() {}, start(_options: unknown, value: CaptureEvents) { events = value }, stop() { queueMicrotask(() => events.closed()) }, close() {} }
  const voice = new Dictation({
    storage: { get: async () => saved, set: async (_key, value) => { saved = value } }, models: async () => [], refine: async text => text,
    transcribe: async model => { if (model === "p/fast") return "szybki tekst"; if (down) throw new Error("offline"); return "Dokładny tekst." },
  }, recorder)
  const ask = (action: string, input = {}) => answer(voice, action, input, new AbortController().signal) as Promise<{ state: ReturnType<Dictation["state"]>; settings: Record<string, unknown> }>
  return { voice, ask, say: (seconds: number) => events.audio(voiced(seconds)), repair: () => { down = false }, saved: () => saved as Record<string, unknown> }
}
test("the window sees the preview while speaking, then the accurate text, and takes it once", async t => {
  const { voice, ask, say } = setup(); t.after(() => voice.close())
  await ask("start"); say(1); await sleep(5)
  assert.deepEqual([voice.state().phase, voice.state().text], ["recording", "szybki tekst"])
  await ask("stop"); await sleep(10)
  assert.deepEqual([voice.state().phase, voice.state().outcome, voice.state().text], ["idle", "ready", "Dokładny tekst."])
  assert.deepEqual([(await ask("taken")).state.text, voice.state().outcome], ["", ""])
})
test("a failed text is reported with its reason, and another try brings it", async t => {
  const { voice, ask, say, repair } = setup(true); t.after(() => voice.close())
  await ask("start"); say(1); await sleep(5); await ask("stop"); await sleep(10)
  assert.deepEqual([voice.state().outcome, voice.state().waiting, voice.state().notices.at(-1)?.key, voice.state().notices.at(-1)?.detail], ["failed", 1, "finalFailed", "offline"])
  repair(); await ask("retry"); await sleep(10)
  assert.deepEqual([voice.state().outcome, voice.state().text, voice.state().waiting], ["ready", "Dokładny tekst.", 0])
})
test("the answer to wait comes with the next change", async t => {
  const { voice, ask, say } = setup(); t.after(() => voice.close())
  const { state } = await ask("start"), next = ask("wait", { since: state.revision })
  say(1)
  assert.ok((await next).state.revision > state.revision)
})
test("a manual choice ends automatic setup, other settings do not", async t => {
  const { voice, ask, saved } = setup(); t.after(() => voice.close())
  await ask("settings", { change: { automatic: "on5:p" } }); await ask("settings", { change: { recordingMode: "silence" } })
  assert.equal(saved().automatic, "on5:p")
  await ask("settings", { change: { model: "p/other" } })
  assert.deepEqual([saved().automatic, saved().model, saved().recordingMode], ["", "p/other", "silence"])
})
test("dictated text gets the spaces it needs", () => {
  assert.equal(placed("", 0, 0, "Hej"), "Hej")
  assert.equal(placed("Hej.", 4, 4, "Tak"), " Tak")
  assert.equal(placed("Hej ", 4, 4, "Tak"), "Tak")
  assert.equal(placed("a b", 1, 1, "x"), " x")
  assert.equal(placed("ab", 1, 1, "x"), " x ")
  assert.equal(placed("Hej, stare!", 5, 10, "nowe"), "nowe")
})
test("both languages of the window say the same and name every speech language", () => {
  const words = (language: string) => JSON.parse(readFileSync(new URL(`../gui/locales/${language}.json`, import.meta.url), "utf8")) as Record<string, string>
  const en = words("en"), pl = words("pl")
  assert.deepEqual(Object.keys(en).sort(), Object.keys(pl).sort())
  for (const key of Object.keys(en)) assert.deepEqual(pl[key]!.match(/\{\{\w+\}\}/g)?.sort(), en[key]!.match(/\{\{\w+\}\}/g)?.sort(), key)
  for (const code of languages) assert.ok(en[`language.${code}`], code)
})

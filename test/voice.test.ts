import test from "node:test"
import assert from "node:assert/strict"
import { setTimeout as sleep } from "node:timers/promises"
import { BYTES_PER_SECOND } from "../src/audio.ts"
import type { CaptureEvents } from "../src/recorder.ts"
import { defaults, type Settings } from "../src/settings.ts"
import { message, VoiceController, type VoiceHost } from "../src/voice.ts"

const voiced = (seconds: number) => { const pcm = Buffer.alloc(seconds * BYTES_PER_SECOND); for (let i = 0; i < pcm.length; i += 2) pcm.writeInt16LE(Math.round(Math.sin(i / 7) * 6000), i); return pcm }
function setup(change: Partial<Settings> = {}, host: Partial<VoiceHost> = {}) {
  let events!: CaptureEvents
  const notes: string[] = [], calls: string[] = [], keys: number[] = []
  const recorder = { prepare() {}, start({ key }: { key: number }, value: CaptureEvents) { events = value; keys.push(key) }, stop() { queueMicrotask(() => events.closed()) }, close() {} }
  const engine = { ready: async () => {}, transcribe: async () => "", close() {} }
  const voice = new VoiceController({
    settings: () => ({ ...defaults, model: "p/final", preview: "p/fast", ...change }),
    transcribe: async model => { calls.push(model); return model === "p/fast" ? "szybki tekst" : "Dokładny tekst." }, refine: async text => text.toUpperCase(),
    notify: text => notes.push(text), ...host,
  }, recorder, { final: engine, preview: engine } as never)
  const result = () => [voice.state.text, voice.state.outcome, voice.state.waiting]
  return { voice, notes, calls, keys, result, say: (seconds: number) => events.audio(voiced(seconds)), release: () => events.released(), breakdown: (reason: string) => events.closed(reason), hush: (seconds: number) => events.audio(Buffer.alloc(seconds * BYTES_PER_SECOND)) }
}
/** The final model works or fails as told; the preview always works. */
function moody(change: Partial<Settings> = {}) {
  const mood = { answer: undefined as string | undefined }
  return { mood, ...setup(change, { transcribe: async model => { if (model === "p/fast") return "szybki tekst"; if (mood.answer === undefined) throw new Error("HTTP 429"); return mood.answer } }) }
}
test("a fast preview is shown while speaking and replaced by the accurate text", async () => {
  const { voice, result, say } = setup()
  voice.start(); say(1); await sleep(5)
  assert.deepEqual([voice.state.phase, ...result()], ["recording", "szybki tekst", "", 0])
  voice.stop(); await sleep(10)
  assert.deepEqual([voice.state.phase, ...result()], ["idle", "Dokładny tekst.", "ready", 0])
})
test("AI correction runs last, and its failure keeps the transcript", async () => {
  const good = setup({ refine: "c/chat" }); good.voice.start(); good.say(1); good.voice.stop(); await sleep(10); assert.equal(good.voice.state.text, "DOKŁADNY TEKST.")
  const bad = setup({ refine: "c/chat" }, { refine: async () => { throw new Error("no") } }); bad.voice.start(); bad.say(1); bad.voice.stop(); await sleep(10)
  assert.equal(bad.voice.state.text, "Dokładny tekst."); assert.deepEqual(bad.notes, ["refineFailed"])
})
test("cancelling while speaking leaves nothing behind", async () => {
  const { voice, result, say, calls } = setup(); voice.start(); say(1); await sleep(5); voice.cancel(); await sleep(10)
  assert.deepEqual([voice.state.phase, ...result()], ["idle", "", "", 0]); assert.ok(!calls.includes("p/final"))
})
test("a failed recording is kept with its preview, and another try brings the text", async () => {
  const { mood, voice, result, say, notes } = moody()
  voice.start(); say(2); await sleep(5); voice.stop(); await sleep(10)
  assert.deepEqual(result(), ["szybki tekst", "failed", 2]); assert.deepEqual(notes, ["finalFailed"])
  mood.answer = "Dokładny tekst."; voice.retry(); await sleep(10); assert.deepEqual(result(), ["Dokładny tekst.", "ready", 0])
})
test("without a preview the recording still waits, also after giving up on a slow retry", async () => {
  const answers: ((text: string) => void)[] = []
  const { voice, result, say } = setup({ preview: "off" }, { transcribe: () => answers.length ? new Promise(resolve => answers.push(resolve)) : (answers.push(() => {}), Promise.reject(new Error("offline"))) })
  voice.start(); say(1); voice.stop(); await sleep(10); assert.deepEqual(result(), ["", "failed", 1])
  voice.retry(); await sleep(5); assert.equal(voice.state.phase, "transcribing"); voice.cancel(); assert.equal(voice.state.waiting, 1)
  voice.retry(); await sleep(5); answers.at(-1)!("Tekst."); await sleep(10); assert.deepEqual(result(), ["Tekst.", "ready", 0])
})
test("a new recording does not cost the one that still waits", async () => {
  const { mood, voice, result, say } = moody()
  voice.start(); say(2); voice.stop(); await sleep(10); assert.equal(voice.state.waiting, 2)
  voice.start(); say(1); voice.cancel(); await sleep(5); assert.equal(voice.state.waiting, 2, "after Esc")
  mood.answer = "Nowe."; voice.start(); say(1); voice.stop(); await sleep(10); assert.deepEqual(result(), ["Nowe.", "ready", 2])
  voice.taken(); assert.deepEqual(result(), ["", "", 2])
  mood.answer = "Stare."; voice.retry(); await sleep(10); assert.deepEqual(result(), ["Stare.", "ready", 0])
})
test("every failed recording is kept, and each try takes the oldest", async () => {
  const { mood, voice, say } = moody({ preview: "off" })
  voice.start(); say(3); voice.stop(); await sleep(10); voice.start(); say(1); voice.stop(); await sleep(10); assert.equal(voice.state.waiting, 4)
  voice.retry(); await sleep(10); assert.equal(voice.state.waiting, 4, "after another failure")
  mood.answer = "Krótkie."; voice.retry(); await sleep(10); assert.equal(voice.state.waiting, 3)
  mood.answer = "Długie."; voice.retry(); await sleep(10); assert.equal(voice.state.waiting, 0)
  mood.answer = undefined; voice.start(); say(1); voice.stop(); await sleep(10); voice.discard(); assert.equal(voice.state.waiting, 0)
})
test("Esc while the text is being written keeps the recording", async () => {
  const answers: ((text: string) => void)[] = []
  const { voice, result, say } = setup({}, { transcribe: model => model === "p/fast" ? Promise.resolve("szybki tekst") : new Promise(resolve => answers.push(resolve)) })
  voice.start(); say(2); await sleep(5); voice.stop(); await sleep(5); assert.equal(voice.state.phase, "transcribing"); voice.cancel()
  answers[0]!("Za późno."); await sleep(5); assert.deepEqual(result(), ["", "failed", 2])
  voice.retry(); await sleep(5); answers[1]!("Tekst."); await sleep(10); assert.deepEqual(result(), ["Tekst.", "ready", 0])
})
test("an empty answer keeps the words the preview heard, two silent models mean silence", async () => {
  const deaf = setup({}, { transcribe: async model => model === "p/fast" ? "szybki tekst" : "" })
  deaf.voice.start(); deaf.say(1); await sleep(5); deaf.voice.stop(); await sleep(10); assert.deepEqual(deaf.result(), ["szybki tekst", "failed", 1])
  const { mood, voice, say } = moody({ preview: "off" })
  voice.start(); say(1); voice.stop(); await sleep(10); mood.answer = ""; voice.retry(); await sleep(10); assert.equal(voice.state.waiting, 1)
  const silent = setup({}, { transcribe: async () => "" }); silent.voice.start(); silent.say(1); await sleep(5); silent.voice.stop(); await sleep(10)
  assert.deepEqual(silent.notes, ["noSpeech"]); assert.deepEqual(silent.result(), ["", "", 0])
})
test("a microphone that stops by itself does not cost the words before", async () => {
  const { voice, say, notes, breakdown } = setup()
  voice.start(); say(1); breakdown("Microphone stopped (4)"); await sleep(10)
  assert.equal(voice.state.text, "Dokładny tekst."); assert.deepEqual(notes, ["Microphone stopped (4)"])
})
test("when one part of a long recording fails the others are not sent", async () => {
  let sent = 0
  const { voice, say } = setup({ preview: "off" }, { transcribe: (_model, _wav, _settings, signal) => new Promise((_resolve, reject) => { if (++sent === 1) setTimeout(() => reject(new Error("HTTP 500")), 5); signal.addEventListener("abort", () => reject(signal.reason)) }) })
  voice.start(); for (let minute = 0; minute < 12; minute++) say(60)
  voice.stop(); await sleep(60)
  assert.equal(sent, 4); assert.equal(voice.state.phase, "idle"); assert.equal(voice.state.waiting, 720)
})
test("a slow old preview does not replace a newer one", async () => {
  const waiting: ((text: string) => void)[] = []
  const { voice, say } = setup({}, { transcribe: () => new Promise(resolve => waiting.push(resolve)) })
  voice.start(); say(1); say(1)
  assert.equal(waiting.length, 1, "one preview request at a time")
  waiting[0]!("pierwszy"); await sleep(5); say(1); waiting[1]!("pierwszy drugi"); await sleep(5)
  assert.equal(voice.state.text, "pierwszy drugi"); voice.cancel()
})
test("failing previews stop after two tries, the recording goes on", async () => {
  let tries = 0
  const { voice, say, notes } = setup({}, { transcribe: async model => { if (model === "p/final") return "Tekst."; tries++; throw new Error("HTTP 402") } })
  voice.start(); for (let i = 0; i < 6; i++) { say(1); await sleep(2) }
  assert.equal(tries, 2); assert.deepEqual(notes, ["previewFailed"]); voice.stop(); await sleep(10); assert.equal(voice.state.text, "Tekst.")
})
test("silence mode stops by itself and a silent recording is not uploaded", async () => {
  const auto = setup({ recordingMode: "silence", silenceMs: 1000 })
  auto.voice.start(); auto.say(1); auto.hush(0.8); await sleep(5); assert.equal(auto.voice.state.phase, "recording")
  auto.hush(0.4); await sleep(10); assert.equal(auto.voice.state.phase, "idle"); assert.equal(auto.voice.state.text, "Dokładny tekst.")
  const quiet = setup(); quiet.voice.start(); quiet.voice.stop(); await sleep(10)
  assert.deepEqual(quiet.notes, ["noSpeech"]); assert.equal(quiet.calls.length, 0)
})
test("hold mode ends with the key, and a click starts and stops instead", { skip: process.platform !== "win32" }, async () => {
  const held = setup({ recordingMode: "hold" }); held.voice.start({ key: "alt+v" }); held.say(1); held.release(); await sleep(10)
  assert.deepEqual(held.keys, [86]); assert.equal(held.voice.state.text, "Dokładny tekst.")
  const clicked = setup({ recordingMode: "hold" }); clicked.voice.start(); clicked.say(1); clicked.release(); await sleep(5)
  assert.deepEqual(clicked.keys, [0]); assert.equal(clicked.voice.state.phase, "recording"); clicked.voice.cancel()
})
test("a plain error object from the OpenCode client keeps its message", () => { assert.equal(message({ _tag: "RpcError", message: "HTTP 401" }), "HTTP 401"); assert.equal(message(undefined), "failed") })

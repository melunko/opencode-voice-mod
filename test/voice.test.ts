import test from "node:test"
import assert from "node:assert/strict"
import { setTimeout as sleep } from "node:timers/promises"
import { BYTES_PER_SECOND } from "../src/audio.ts"
import type { CaptureEvents } from "../src/recorder.ts"
import { defaults, type Settings } from "../src/settings.ts"
import { message, VoiceController, type VoiceHost } from "../src/voice.ts"

const voiced = (seconds: number) => { const pcm = Buffer.alloc(seconds * BYTES_PER_SECOND); for (let i = 0; i < pcm.length; i += 2) pcm.writeInt16LE(Math.round(Math.sin(i / 7) * 6000), i); return pcm }
function editor(text = "") {
  return {
    traits: { owner: "opencode", role: "prompt" }, isDestroyed: false, focused: true, plainText: text, cursorOffset: text.length, selection: null as null | { start: number; end: number },
    gotoBufferEnd() { this.cursorOffset = this.plainText.length }, clearSelection() { this.selection = null }, getSelection() { return this.selection }, setSelection(start: number, end: number) { this.selection = { start, end } },
    deleteSelection() { if (this.selection) { this.plainText = this.plainText.slice(0, this.selection.start) + this.plainText.slice(this.selection.end); this.selection = null } return true },
    insertText(value: string) { this.deleteSelection(); this.plainText += value; this.cursorOffset = this.plainText.length },
  }
}
function setup(change: Partial<Settings> = {}, host: Partial<VoiceHost> = {}) {
  const input = editor("Hej")
  let events!: CaptureEvents, route = "session:1"
  const notes: string[] = [], calls: string[] = [], sent: unknown[] = []
  const recorder = { prepare() {}, start(_options: unknown, value: CaptureEvents) { events = value }, stop() { queueMicrotask(() => events.closed()) }, close() {} }
  const engine = { ready: async () => {}, transcribe: async () => "", close() {} }
  const voice = new VoiceController({
    settings: () => ({ ...defaults, model: "p/final", preview: "p/fast", ...change }), target: () => ({ editor: input, route }), route: () => route,
    transcribe: async model => { calls.push(model); return model === "p/fast" ? "szybki tekst" : "Dokładny tekst." }, refine: async (_model, text) => text.toUpperCase(),
    submit: value => sent.push(value), notify: text => notes.push(text), ...host,
  }, recorder, { final: engine, preview: engine } as never)
  return { voice, input, notes, calls, sent, say: (seconds: number) => events.audio(voiced(seconds)), hush: (seconds: number) => events.audio(Buffer.alloc(seconds * BYTES_PER_SECOND)), move: () => { route = "session:2"; voice.routeChanged() } }
}
test("a fast preview is written while speaking and replaced by the accurate text", async () => {
  const { voice, input, say, sent } = setup()
  voice.toggle(); say(1); await sleep(5)
  assert.equal(input.plainText, "Hej szybki tekst"); assert.equal(voice.state.phase, "recording")
  voice.stop(); await sleep(10)
  assert.equal(input.plainText, "Hej Dokładny tekst."); assert.equal(voice.state.phase, "idle"); assert.equal(sent.length, 0)
})
test("sending waits for the final text and only happens when asked", async () => {
  const { voice, input, say, sent } = setup()
  voice.toggle(); say(1); voice.stop(true); assert.equal(sent.length, 0); await sleep(10)
  assert.deepEqual(sent, [input]); assert.equal(input.plainText, "Hej Dokładny tekst.")
})
test("AI correction runs last, and its failure keeps the transcript", async () => {
  const good = setup({ refine: "c/chat" }); good.voice.toggle(); good.say(1); good.voice.stop(); await sleep(10); assert.equal(good.input.plainText, "Hej DOKŁADNY TEKST.")
  const bad = setup({ refine: "c/chat" }, { refine: async () => { throw new Error("no") } }); bad.voice.toggle(); bad.say(1); bad.voice.stop(); await sleep(10)
  assert.equal(bad.input.plainText, "Hej Dokładny tekst."); assert.deepEqual(bad.notes, ["refineFailed"])
})
test("when the final model fails the preview stays and nothing is sent", async () => {
  const { voice, input, say, notes, sent } = setup({}, { transcribe: async model => { if (model === "p/final") throw new Error("HTTP 500"); return "szybki tekst" } })
  voice.toggle(); say(1); await sleep(5); voice.stop(true); await sleep(10)
  assert.equal(input.plainText, "Hej szybki tekst"); assert.deepEqual(notes, ["finalFailedKept"]); assert.equal(sent.length, 0)
})
test("cancelling or leaving the session restores the message", async () => {
  for (const leave of ["cancel", "move"] as const) {
    const run = setup(); run.voice.toggle(); run.say(1); await sleep(5)
    if (leave === "cancel") run.voice.cancel(); else run.move()
    await sleep(10); assert.equal(run.input.plainText, "Hej"); assert.equal(run.voice.state.phase, "idle"); assert.ok(!run.calls.includes("p/final"))
  }
})
test("text typed during the recording is never overwritten", async () => {
  const { voice, input, say } = setup()
  voice.toggle(); say(1); await sleep(5); input.insertText(" moje"); voice.stop(); await sleep(10)
  assert.equal(input.plainText, "Hej szybki tekst moje"); assert.equal(voice.state.recovery, "Dokładny tekst.")
  assert.ok(voice.insertRecovery()); assert.equal(input.plainText, "Hej szybki tekst moje Dokładny tekst.")
})
test("a slow old preview does not replace a newer one", async () => {
  const waiting: ((text: string) => void)[] = []
  const { voice, input, say } = setup({}, { transcribe: () => new Promise(resolve => waiting.push(resolve)) })
  voice.toggle(); say(1); say(1)
  assert.equal(waiting.length, 1, "one preview request at a time")
  waiting[0]!("pierwszy"); await sleep(5); say(1); waiting[1]!("pierwszy drugi"); await sleep(5)
  assert.equal(input.plainText, "Hej pierwszy drugi"); voice.cancel()
})
test("failing previews stop after two tries, the recording goes on", async () => {
  let tries = 0
  const { voice, input, say, notes } = setup({}, { transcribe: async model => { if (model === "p/final") return "Tekst."; tries++; throw new Error("HTTP 402") } })
  voice.toggle(); for (let i = 0; i < 6; i++) { say(1); await sleep(2) }
  assert.equal(tries, 2); assert.deepEqual(notes, ["previewFailed"]); voice.stop(); await sleep(10); assert.equal(input.plainText, "Hej Tekst.")
})
test("silence mode stops by itself and a silent recording is not uploaded", async () => {
  const auto = setup({ recordingMode: "silence", silenceMs: 1000 })
  auto.voice.toggle(); auto.say(1); auto.hush(0.8); await sleep(5); assert.equal(auto.voice.state.phase, "recording")
  auto.hush(0.4); await sleep(10); assert.equal(auto.voice.state.phase, "idle"); assert.equal(auto.input.plainText, "Hej Dokładny tekst.")
  const quiet = setup(); quiet.voice.toggle(); quiet.voice.stop(); await sleep(10)
  assert.deepEqual(quiet.notes, ["noSpeech"]); assert.equal(quiet.calls.length, 0)
})
test("a plain error object from the OpenCode client keeps its message", () => { assert.equal(message({ _tag: "RpcError", message: "HTTP 401" }), "HTTP 401"); assert.equal(message(undefined), "failed") })

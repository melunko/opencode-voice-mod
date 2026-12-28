import test from "node:test"
import assert from "node:assert/strict"
import { defaults, holdKey, localModels, normalizeSettings, parseTerms, previewModel, suggestModel } from "../src/settings.ts"

test("nothing is chosen, uploaded or sent by default", () => { assert.equal(defaults.model, ""); assert.equal(defaults.enter, "insert"); assert.equal(previewModel(defaults, true), undefined) })
test("damaged settings fall back to safe values", () => {
  const value = normalizeSettings({ language: "xx", silenceMs: -5, threshold: NaN, shortcut: "v", recordingMode: "?" as never, terms: "x" as never, style: 4 as never })
  assert.deepEqual([value.language, value.silenceMs, value.threshold, value.shortcut, value.recordingMode, value.terms, value.style], ["auto", 400, 0, "alt+v", "toggle", [], "wave"])
})
test("a plain letter cannot become the shortcut, or typing it would record", () => { assert.equal(holdKey("v"), undefined); assert.equal(holdKey("alt+v"), 86); assert.equal(holdKey("f8"), 119); assert.equal(holdKey("ctrl+space"), undefined) })
test("automatic preview: local on a GPU, otherwise the same provider", () => {
  const settings = { ...defaults, model: "venice/elevenlabs/scribe-v2" }
  assert.equal(previewModel(settings, true), "@local/parakeet-tdt-v3")
  assert.equal(previewModel(settings), "venice/stt-xai-v1")
  assert.equal(previewModel({ ...settings, language: "ja" }, true), "venice/stt-xai-v1", "Parakeet does not know Japanese")
  assert.equal(previewModel({ ...settings, model: "custom/whisper" }), "custom/whisper")
  assert.equal(previewModel({ ...settings, model: "@local/small" }), "@local/small")
  assert.equal(previewModel({ ...settings, preview: "off" }, true), undefined)
})
test("the first suggestion is an accurate speech model, never a chat model", () => {
  assert.equal(suggestModel([{ id: "a/chat", chat: true }, { id: "venice/stt-xai-v1", chat: false }, { id: "openrouter/openai/gpt-transcribe", chat: false }]), "openrouter/openai/gpt-transcribe")
  assert.equal(suggestModel([{ id: "a/chat", chat: true }]), undefined)
})
test("own words are cleaned and limited", () => { assert.deepEqual(parseTerms(" Supabase, Tailwind;Supabase\n<b>x "), ["Supabase", "Tailwind", "b x"]); assert.equal(parseTerms(Array.from({ length: 300 }, (_, i) => `w${i}`).join()).length, 100) })
test("downloads are pinned to a checksum", () => { for (const model of localModels) assert.match(model.sha256, /^[a-f0-9]{64}$/) })

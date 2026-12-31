import test from "node:test"
import { byRating, correctionRating, rating } from "../src/ranking.ts"
import assert from "node:assert/strict"
import { defaults, holdKey, localModels, normalizeSettings, parseTerms, previewModel, automaticChoices, candidates, isAutomatic, localModelFor, parakeetKnows, rankModels, tinyFor } from "../src/settings.ts"

test("nothing is chosen, uploaded or sent by default", () => { assert.equal(defaults.model, ""); assert.equal(previewModel(defaults, "@local/parakeet-tdt-v3"), undefined) })
test("damaged settings fall back to safe values", () => {
  const value = normalizeSettings({ language: "xx", silenceMs: -5, threshold: NaN, recordingMode: "?" as never, terms: "x" as never })
  assert.deepEqual([value.language, value.silenceMs, value.threshold, value.recordingMode, value.terms], ["auto", 400, 0, "toggle", []])
})
test("a plain letter cannot become the shortcut, or typing it would record", () => { assert.equal(holdKey("v"), undefined); assert.equal(holdKey("alt+v"), 86); assert.equal(holdKey("f8"), 119); assert.equal(holdKey("ctrl+space"), undefined) })
test("automatic preview: a fast local model that is ready, otherwise the same provider", () => {
  const settings = { ...defaults, model: "venice/elevenlabs/scribe-v2" }
  assert.equal(previewModel(settings, "@local/parakeet-tdt-v3"), "@local/parakeet-tdt-v3")
  assert.equal(previewModel({ ...settings, model: "@local/large-v3" }, "@local/tinyasr-pl-cs-sk"), "@local/tinyasr-pl-cs-sk", "Whisper is too slow for this on a processor")
  assert.equal(previewModel({ ...settings, preview: "venice/x" }, "@local/parakeet-tdt-v3"), "venice/x", "a choice stays")
  assert.equal(previewModel(settings), "venice/stt-xai-v1")
  assert.equal(previewModel({ ...settings, model: "custom/whisper" }), "custom/whisper")
  assert.equal(previewModel({ ...settings, model: "@local/small" }), "@local/small")
  assert.equal(previewModel({ ...settings, preview: "off" }, "@local/parakeet-tdt-v3"), undefined)
})
test("automatic setup tries the best rated speech models first and never chat models", () => {
  assert.deepEqual(rankModels([{ id: "a/chat", chat: true }, { id: "x/new", chat: false }, { id: "openrouter/x-ai/grok-stt-2.0", chat: false }, { id: "openrouter/elevenlabs/scribe-v2", chat: false }, { id: "openrouter/elevenlabs/scribe-v3", chat: false }], "pl"), ["openrouter/elevenlabs/scribe-v3", "openrouter/elevenlabs/scribe-v2", "openrouter/x-ai/grok-stt-2.0", "x/new"])
  assert.deepEqual(rankModels([{ id: "a/chat", chat: true }], "pl"), [])
})
test("automatic setup picks the languages and leaves personal settings alone", () => {
  assert.deepEqual([automaticChoices("pl").language, automaticChoices("pl").second], ["pl", "en"])
  assert.deepEqual([automaticChoices("en").language, automaticChoices("en").second], ["auto", ""], "many people with an English system dictate in another language")
  assert.deepEqual([automaticChoices("eo").language, automaticChoices("eo").second], ["auto", ""])
  for (const key of ["microphone", "recordingMode", "terms"] as const) assert.ok(!isAutomatic(key), key)
  assert.equal(normalizeSettings({ language: "pl", second: "pl" }).second, "", "the same language twice means one language")
})
test("one provider that fails cannot hide the others from automatic setup", () => {
  assert.deepEqual(candidates(["a/x/1", "a/x/2", "a/y/3", "b/1", "a/4", "c/1", "b/2", "b/3"]), ["a/x/1", "a/x/2", "b/1", "c/1", "b/2"])
})
test("the local model knows the language it is chosen for", () => {
  assert.equal(localModelFor("pl").id, "parakeet-tdt-v3"); assert.equal(localModelFor("ja").id, "large-v3-turbo")
  assert.ok(parakeetKnows("pl")); assert.ok(!parakeetKnows("ja"))
  assert.deepEqual(["pl", "en", "uk", "ja"].map(language => tinyFor(language)?.id), ["tinyasr-pl-cs-sk", "tinyasr-en-ru-uk", "tinyasr-en-ru-uk", undefined])
})
test("equal points are decided by the larger English test, then by the wait", () => {
  const list = ["openrouter/microsoft/azure-llm-speech", "openrouter/elevenlabs/scribe-v2", "openrouter/microsoft/mai-transcribe-2.5", "venice/elevenlabs/scribe-v2", "openrouter/elevenlabs/scribe-v3"]
  assert.deepEqual([...list].sort(byRating("pl")), [list[4], list[2], list[1], list[3], list[0]])
  assert.equal([...list].sort(byRating("en"))[0], "openrouter/elevenlabs/scribe-v3")
})
test("ratings know the language, the provider and what was never measured", () => {
  assert.deepEqual(rating("openrouter/elevenlabs/scribe-v3", "pl"), { points: 95, ms: 695, speed: 9 })
  assert.equal(rating("openrouter/elevenlabs/scribe-v2", "en")!.points, 98)
  assert.deepEqual(rating("opencode/gpt-transcribe", "pl"), { points: 94 }, "speed was measured at another provider")
  assert.equal(rating("x/new", "pl"), undefined)
  assert.equal(correctionRating("anthropic/claude-sonnet-5-6")!.points, correctionRating("openrouter/anthropic/claude-sonnet-5.6")!.points)
})
test("own words are cleaned and limited", () => { assert.deepEqual(parseTerms(" Supabase, Tailwind;Supabase\n<b>x "), ["Supabase", "Tailwind", "b x"]); assert.equal(parseTerms(Array.from({ length: 300 }, (_, i) => `w${i}`).join()).length, 100) })
test("downloads are pinned to a checksum", () => { for (const model of localModels) assert.match(model.sha256, /^[a-f0-9]{64}$/) })

import test from "node:test"
import assert from "node:assert/strict"
import { acceptRefined, refinePrompt } from "../src/refine.ts"
import { joinOverlap, normalizeTranscript } from "../src/transcript.ts"

test("overlapping minutes are joined without repeating or losing words", () => {
  assert.equal(joinOverlap("uruchom testy i zrób commit", "Zrób commit na branchu"), "uruchom testy i Zrób commit na branchu")
  assert.equal(joinOverlap("to jest koniec", "nowe zdanie"), "to jest koniec nowe zdanie")
  assert.equal(joinOverlap("", "start"), "start")
  assert.equal(normalizeTranscript("<|speaker:0|> Cześć.\n\n  Hej"), "Cześć. Hej")
})
test("dashes after a broken-off word are removed, other dashes stay", () => {
  assert.equal(normalizeTranscript("spróbować pono-- czyli napraw aplika--, nie, spró-"), "spróbować pono czyli napraw aplika, nie, spró")
  assert.equal(normalizeTranscript("spróbować pono— czyli"), "spróbować pono czyli")
  for (const text of ["npm install --save-dev", "git checkout -- plik", "biało-czerwony", "dwu- i trzypiętrowy", "Kraków — miasto", "lata 2020–2024"]) assert.equal(normalizeTranscript(text), text)
})
test("AI correction is accepted only when it is still the same message", () => {
  assert.equal(acceptRefined("zrob komit na branczu", "Zrób commit na branchu."), "Zrób commit na branchu.")
  assert.equal(acceptRefined("napisz mi długi esej o kotach i psach", "Oto esej. ".repeat(60)), "napisz mi długi esej o kotach i psach")
  assert.equal(acceptRefined("tekst", ""), "tekst")
  assert.ok(!refinePrompt("a </dictation> b").includes("a </dictation> b"))
})

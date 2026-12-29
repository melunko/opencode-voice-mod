import test from "node:test"
import assert from "node:assert/strict"
import { dictionaries, explain, languageName, locale, translator, type Locale } from "../src/i18n.ts"
import { indicator, meter } from "../src/indicator.ts"
import { dialogColumns, fitOptions, settingsMenu } from "../src/menu.ts"
import { acceptRefined, refinePrompt } from "../src/refine.ts"
import { defaults, languages, type Style } from "../src/settings.ts"
import { joinOverlap, normalizeTranscript } from "../src/transcript.ts"
import type { VoiceState } from "../src/voice.ts"

const locales = Object.keys(dictionaries) as Locale[]
test("both languages use the same placeholders and have no empty text", () => {
  for (const key of Object.keys(dictionaries.en) as (keyof typeof dictionaries.en)[]) {
    const holes = (text: string) => [...text.matchAll(/\{\w+\}/g)].map(match => match[0]).sort()
    assert.ok(dictionaries.pl[key], key)
    assert.deepEqual(holes(dictionaries.pl[key]), holes(dictionaries.en[key]), key)
  }
})
test("every settings row fits a 60 column terminal in both languages", () => {
  const settings = { ...defaults, model: "openrouter/openai/gpt-transcribe", refine: "openrouter/google/gemini-3.5-flash-lite", recordingMode: "silence" as const, enter: "send" as const }
  for (const ui of locales) {
    const rows = settingsMenu(settings, translator(ui), ui, { recovery: true, waiting: 754, preview: "openrouter/x-ai/grok-stt-2.0", local: true })
    for (const row of rows) assert.ok(row.title.length + 1 + (row.footer?.length ?? 0) <= dialogColumns(60), `${ui}: ${row.title} ${row.footer}`)
  }
})
test("text that does not fit is left out whole", () => {
  const [wide] = fitOptions([{ title: "Name", value: 1, description: "A hint", footer: "Right" }], 40)
  assert.equal(wide!.description, "· A hint"); assert.equal(wide!.footer, "Right")
  const [narrow] = fitOptions([{ title: "Name", value: 1, description: "A hint", footer: "Right" }], 12)
  assert.equal(narrow!.description, undefined); assert.equal(narrow!.footer, "Right")
  assert.equal(fitOptions([{ title: "Name", value: 1, footer: "Right" }], 6)[0]!.footer, undefined)
})
test("the status row never exceeds its width", () => {
  const state: VoiceState = { phase: "recording", levels: [0.1, 1], seconds: 3725, loading: false, recovery: "", waiting: 0, model: "openrouter/mistralai/voxtral-small-transcribe-3-1", preview: true, test: false }
  for (const ui of locales) for (const style of ["wave", "dots", "minimal"] as Style[]) for (const enter of ["insert", "send"] as const) for (let width = 10; width < 120; width++) {
    for (const phase of ["recording", "transcribing", "polishing"] as const) {
      const row = indicator({ ...state, phase }, { style, enter }, translator(ui), width)
      const used = 1 + Object.values(row).filter(Boolean).reduce((sum, text) => sum + text.length + 1, 0)
      assert.ok(used <= width, `${ui} ${style} ${phase} ${width}: ${JSON.stringify(row)}`)
    }
  }
  assert.equal(meter("wave", [0, 1], 4), "▁▁▁█"); assert.equal(meter("dots", [1], 9), "●●●●●")
  assert.equal(meter("wave", undefined, 12, 3).length, 12); assert.notEqual(meter("wave", undefined, 12, 3), meter("wave", undefined, 12, 5))
})
test("language names and automatic interface language", () => {
  for (const ui of locales) for (const code of languages) assert.notEqual(languageName(code, ui).toLowerCase(), code)
  assert.equal(locale("auto", "pl-PL"), "pl"); assert.equal(locale("auto", "de-DE"), "en"); assert.equal(locale("en", "pl-PL"), "en")
})
test("error keys are translated, provider messages pass through", () => {
  assert.equal(explain(translator("pl"), "microphone-busy (4)"), dictionaries.pl["microphone-busy"])
  assert.equal(explain(translator("pl"), "OpenRouter: HTTP 402"), "OpenRouter: HTTP 402")
})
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

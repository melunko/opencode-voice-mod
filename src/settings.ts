import { byRating } from "./ranking.ts"

export type RecordingMode = "toggle" | "hold" | "silence"
/** Models are "provider/model", or "@local/model" for one that runs on this computer. */
export interface Settings {
  /** The connected providers that automatic setup last looked at, or empty when the user decides. */
  automatic: string
  /** Writes the final text. Empty until the first setup, so nothing is uploaded without a choice. */
  model: string
  /** Writes the text while speaking: "auto", "off" or a model. */
  preview: string
  /** Chat model that corrects the final text, or empty. */
  refine: string
  language: string
  /** A language whose words slip into the main one, or empty. */
  second: string
  terms: string[]
  microphone: string
  recordingMode: RecordingMode
  acceleration: "auto" | "cpu" | "cuda"
  silenceMs: number
  /** 0 adapts to the background noise. */
  threshold: number
}
export const defaults: Settings = {
  automatic: "", model: "", preview: "auto", refine: "", language: "auto", second: "", terms: [],
  microphone: "", recordingMode: "toggle", acceleration: "auto",
  silenceMs: 1800, threshold: 0,
}
export const languages = ["pl", "en", "de", "fr", "es", "it", "pt", "nl", "cs", "sk", "uk", "ru", "sv", "da", "no", "fi", "hu", "ro", "el", "tr", "ja", "ko", "zh", "ar", "hi"]
export function normalizeSettings(value: Partial<Settings>): Settings {
  const pick = <T extends string>(item: unknown, allowed: readonly T[], fallback: T) => allowed.includes(item as T) ? item as T : fallback
  const text = (item: unknown, fallback: string) => typeof item === "string" ? item : fallback
  const number = (item: unknown, min: number, max: number, fallback: number) => typeof item === "number" && Number.isFinite(item) ? Math.max(min, Math.min(max, item)) : fallback
  return {
    automatic: text(value.automatic, ""),
    model: text(value.model, ""), preview: text(value.preview, "auto") || "auto", refine: text(value.refine, ""),
    language: pick(value.language, ["auto", ...languages], "auto"),
    second: value.second === value.language ? "" : pick(value.second, ["", ...languages], ""),
    terms: Array.isArray(value.terms) ? parseTerms(value.terms.join(",")) : [],
    microphone: text(value.microphone, ""),
    recordingMode: pick(value.recordingMode, ["toggle", "hold", "silence"], "toggle"),
    acceleration: pick(value.acceleration, ["auto", "cpu", "cuda"], "auto"),
    silenceMs: number(value.silenceMs, 400, 10000, 1800),
    threshold: value.threshold === 0 ? 0 : number(value.threshold, 0.001, 0.2, 0),
  }
}
export function parseTerms(text: string): string[] {
  return [...new Set(text.split(/[,;\n]/).map(term => term.replace(/[<>\s]+/g, " ").trim().slice(0, 80)).filter(Boolean))].slice(0, 100)
}
export const isLocal = (model: string) => model.startsWith("@local/")
export const localID = (model: string) => model.slice("@local/".length)

export type LocalFamily = "whisper" | "parakeet" | "tiny"
/** languages: the only ones it knows, where that is a short list. */
export interface LocalModel { id: string; name: string; file: string; bytes: number; sha256: string; family: LocalFamily; languages?: string[] }
export const localModels: LocalModel[] = [
  { id: "parakeet-tdt-v3", name: "Parakeet TDT v3", file: "parakeet-tdt-0.6b-v3.q8_0.gguf", bytes: 713975456, sha256: "e3880d0aaaaf2c308ea2c35016b2b895c423eb3fda924c1b463d1c19b7f4d32e", family: "parakeet" },
  { id: "tinyasr-pl-cs-sk", name: "TinyASR pl, cs, sk", file: "tinyasr-pl-cs-sk.tzf.gz", bytes: 31813763, sha256: "66ecf9a7b787e9dc77e8b1eb56357e38f309101ea8c531825b34961f8da891fd", family: "tiny", languages: ["pl", "cs", "sk"] },
  { id: "tinyasr-en-ru-uk", name: "TinyASR en, ru, uk", file: "tinyasr-en-ru-uk.tzf.gz", bytes: 33400935, sha256: "5215d4e6c90b9c119f1267862d83833ba5b6ea9c28c5df4ebefe4265e26f2f53", family: "tiny", languages: ["en", "ru", "uk"] },
  { id: "base", name: "Whisper base", file: "ggml-base.bin", bytes: 147951465, sha256: "60ed5bc3dd14eea856493d334349b405782ddcaf0028d4b5df4088345fba2efe", family: "whisper" },
  { id: "small", name: "Whisper small", file: "ggml-small.bin", bytes: 487601967, sha256: "1be3a9b2063867b937e64e2ec7483364a79917e157fa98c5d94b5c1fffea987b", family: "whisper" },
  { id: "medium", name: "Whisper medium", file: "ggml-medium.bin", bytes: 1533763059, sha256: "6c14d5adee5f86394037b4e4e8b59f1673b6cee10e3cf0b11bbdbee79c156208", family: "whisper" },
  { id: "large-v3-turbo", name: "Whisper large-v3-turbo", file: "ggml-large-v3-turbo.bin", bytes: 1624555275, sha256: "1fc70f774d38eb169993ac391eea357ef47c88757ef72ee5943879b7e8e2bc69", family: "whisper" },
  { id: "large-v3", name: "Whisper large-v3", file: "ggml-large-v3.bin", bytes: 3095033483, sha256: "64d182b440b98d5203c4f9bd541544d84c605196c4f7b845dfa11fb23594d1e2", family: "whisper" },
]
export function modelLabel(model: string) {
  return isLocal(model) ? localModels.find(item => item.id === localID(model))?.name ?? localID(model) : model.split("/").pop()!
}

/** Previews need a short wait more than the last point of accuracy. Fastest useful model of each provider. */
const fast = ["opencode/grok-voice-transcribe-2.0", "openrouter/microsoft/mai-transcribe-2.5", "groq/whisper-large-v3-turbo", "xai/grok-voice-transcribe-2.0", "venice/stt-xai-v1", "mistral/voxtral-mini-latest", "openai/gpt-transcribe"]
/** Speech models from the best to the worst for this language; chat models are left out. */
export function rankModels(available: readonly { id: string; chat: boolean }[], language: string): string[] {
  return available.filter(model => !model.chat).map(model => model.id).sort(byRating(language))
}
/** The language this computer speaks. */
export const systemLanguage = () => Intl.DateTimeFormat().resolvedOptions().locale.slice(0, 2).toLowerCase()
/** What automatic setup decides. The microphone, the recording mode and the own words stay as the user set them. */
export function automaticChoices(spoken = systemLanguage()) {
  // Naming the language helps most models. An English system says little, though: many of its users speak another language.
  const language = languages.includes(spoken) && spoken !== "en" ? spoken : "auto"
  return { preview: "auto", refine: "", language, second: language === "auto" ? "" : "en", threshold: 0, acceleration: "auto" } satisfies Partial<Settings>
}
export const isAutomatic = (key: keyof Settings) => key === "model" || key in automaticChoices()
const parakeetLanguages = ["auto", "pl", "en", "de", "fr", "es", "it", "pt", "nl", "cs", "sk", "uk", "ru", "sv", "da", "fi", "hu", "ro", "el", "bg", "hr", "et", "lv", "lt", "mt", "sl"]
/** Whether Parakeet knows the language. */
export const parakeetKnows = (language: string) => parakeetLanguages.includes(language)
/** The local model to start with. Parakeet is by far the fastest, but knows European languages only. */
export const localModelFor = (language: string) => localModels.find(model => model.id === (parakeetLanguages.includes(language === "auto" ? systemLanguage() : language) ? "parakeet-tdt-v3" : "large-v3-turbo"))!
/** The two best of each provider, best first: one empty account must not hide another one that works. */
export const candidates = (ranked: readonly string[]) => ranked.filter((model, index) => ranked.slice(0, index).filter(other => other.split("/")[0] === model.split("/")[0]).length < 2)
/** The TinyASR that knows the language. It has to be told which one, so "auto" means the language of this computer. */
export const tinyFor = (language: string) => localModels.find(model => model.family === "tiny" && model.languages!.includes(language === "auto" ? systemLanguage() : language))
/** "auto" prefers `ready`, a downloaded local model that is fast on this computer: it is free and nothing leaves the
 * computer. Otherwise it stays with the provider already chosen, so audio never goes to a second company by surprise. */
export function previewModel(settings: Settings, ready?: string): string | undefined {
  if (settings.preview === "off" || !settings.model) return
  if (settings.preview !== "auto") return settings.preview
  if (ready) return ready
  if (isLocal(settings.model)) return settings.model
  const provider = settings.model.slice(0, settings.model.indexOf("/") + 1)
  return fast.find(id => id.startsWith(provider)) ?? settings.model
}
/** The physical key of a shortcut such as Alt+V or F8, as a Windows virtual-key code. */
export function holdKey(shortcut: string): number | undefined {
  const parts = shortcut.toLowerCase().split("+")
  const key = parts.pop()!
  if (parts.some(part => !["alt", "ctrl", "shift"].includes(part))) return
  if (/^[a-z0-9]$/.test(key)) return parts.length ? key.toUpperCase().charCodeAt(0) : undefined
  const match = /^f([1-9]|1[0-2])$/.exec(key)
  return match ? 111 + Number(match[1]) : undefined
}

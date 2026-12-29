export interface Rating { points: number; ms?: number; speed?: number }
export interface Model { id: string; name: string; provider: string; available: boolean; reason: string; chat: boolean; /** Still to download. */ bytes: number; rating: Rating | null }
export interface Options { models: Model[]; preview: string; languages: string[]; local: string; best: string; hold: boolean; microphones: string[] }
export interface Settings {
  automatic: string; model: string; preview: string; refine: string; language: string; second: string; terms: string[]; microphone: string
  recordingMode: string; acceleration: string; silenceMs: number; threshold: number
}
export interface State {
  revision: number; phase: "idle" | "recording" | "transcribing" | "polishing"; levels: number[]; seconds: number; loading: boolean; preview: boolean; model: string
  text: string; outcome: "" | "ready" | "failed"; waiting: number; notices: { id: number; key: string; variant: string; detail?: string }[]
  download?: { id: string; label: string; received: number; total: number }
}
/** The dictated text with the spaces it needs where it goes: between `start` and `stop` of what is already written. */
export function placed(whole: string, start: number, stop: number, text: string): string {
  const before = whole.slice(0, Math.min(start, stop)), after = whole.slice(Math.max(start, stop))
  return `${before && !/[\s(["„'/@-]$/.test(before) ? " " : ""}${text}${after && !/^[\s.,;:!?)\]"”']/.test(after) ? " " : ""}`
}

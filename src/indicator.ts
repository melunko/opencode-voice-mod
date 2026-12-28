import type { Translate } from "./i18n.ts"
import { durationLabel, modelLabel, type Settings, type Style } from "./settings.ts"
import type { VoiceState } from "./voice.ts"

const bars = "▁▂▃▄▅▆▇█"
export function meter(style: Style, levels: readonly number[], width: number): string {
  if (style === "minimal") return ""
  const recent = levels.slice(-width)
  if (style === "dots") {
    const loud = Math.round(Math.max(0, ...levels.slice(-4)) * 5)
    return "●".repeat(loud) + "○".repeat(5 - loud)
  }
  return bars[0]!.repeat(width - recent.length) + recent.map(level => bars[Math.min(7, Math.floor(level * 8))]).join("")
}
export interface IndicatorText { label: string; meter: string; detail: string; keys: string }
/** Fits the status row into the given width by leaving out whole parts, never by cutting a word. */
export function indicator(state: VoiceState, settings: Pick<Settings, "style" | "enter">, t: Translate, width: number): IndicatorText {
  const label = state.test ? t("testing") : t(state.phase === "transcribing" ? "transcribing" : state.phase === "polishing" ? "polishing" : "listening")
  const time = durationLabel(state.seconds)
  const recording = state.phase === "recording"
  const keys = !recording || state.test ? t("keyCancel") : `${t(settings.enter === "send" ? "keySend" : "keyFinish")} · ${t("keyCancel")}`
  const model = state.test ? "" : state.loading ? t("loading") : modelLabel(state.model)
  const wave = recording ? meter(settings.style, state.levels, 12) : ""
  const detail = [time, model].filter(Boolean).join(" · ")
  const candidates: IndicatorText[] = [
    { label, meter: wave, detail, keys },
    { label, meter: wave, detail: time, keys },
    { label, meter: wave, detail: time, keys: t("keyCancel") },
    { label, meter: wave, detail: time, keys: "" },
    { label, meter: "", detail: time, keys: "" },
    { label: "", meter: "", detail: time, keys: "" },
  ]
  const size = (row: IndicatorText) => 2 + [row.label, row.meter, row.detail, row.keys].filter(Boolean).reduce((sum, text) => sum + text.length + 1, 0)
  return candidates.find(row => size(row) <= width) ?? candidates.at(-1)!
}

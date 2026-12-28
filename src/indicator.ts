import type { Translate } from "./i18n.ts"
import { durationLabel, modelLabel, type Settings, type Style } from "./settings.ts"
import type { VoiceState } from "./voice.ts"

const bars = "▁▂▃▄▅▆▇█"
/** levels are 0 to 1, newest last. Without any, the wave travels to show that work goes on. */
export function meter(style: Style, levels: readonly number[] | undefined, width: number, frame = 0): string {
  if (style === "minimal") return ""
  if (style === "dots") {
    if (!levels) return Array.from({ length: 5 }, (_, index) => index === frame % 5 ? "●" : "○").join("")
    const loud = Math.round(Math.max(0, ...levels.slice(-4)) * 5)
    return "●".repeat(loud) + "○".repeat(5 - loud)
  }
  if (!levels) return Array.from({ length: width }, (_, index) => bars[Math.round((1 + Math.sin((index - frame) / 2)) * 2.5)]).join("")
  const recent = levels.slice(-width)
  return bars[0]!.repeat(width - recent.length) + recent.map(level => bars[Math.min(7, Math.floor(level * 8))]).join("")
}
/** 0 to 1: how loud a drawn bar or dot is, for its colour. */
export function loudness(symbol: string): number {
  const index = bars.indexOf(symbol)
  return index >= 0 ? index / 7 : symbol === "●" ? 0.7 : 0
}
export interface IndicatorText { label: string; meter: string; detail: string; keys: string }
/** Fits the status row into the given width by leaving out whole parts, never by cutting a word. */
export function indicator(state: VoiceState, settings: Pick<Settings, "style" | "enter">, t: Translate, width: number, frame = 0): IndicatorText {
  const label = state.test ? t("testing") : t(state.phase === "transcribing" ? "transcribing" : state.phase === "polishing" ? "polishing" : "listening")
  const time = durationLabel(state.seconds)
  const recording = state.phase === "recording"
  const keys = !recording || state.test ? t("keyCancel") : `${t(settings.enter === "send" ? "keySend" : "keyFinish")} · ${t("keyCancel")}`
  const model = state.test ? "" : state.loading ? t("loading") : modelLabel(state.model)
  const levels = recording ? state.levels : undefined
  const wave = (columns: number) => meter(settings.style, levels, columns, frame)
  const detail = [time, model].filter(Boolean).join(" · ")
  const candidates: IndicatorText[] = [
    { label, meter: wave(36), detail, keys },
    { label, meter: wave(24), detail, keys },
    { label, meter: wave(16), detail: time, keys },
    { label, meter: wave(10), detail: time, keys: t("keyCancel") },
    { label, meter: wave(8), detail: time, keys: "" },
    { label, meter: "", detail: time, keys: "" },
    { label: "", meter: "", detail: time, keys: "" },
  ]
  const size = (row: IndicatorText) => 2 + [row.label, row.meter, row.detail, row.keys].filter(Boolean).reduce((sum, text) => sum + text.length + 1, 0)
  return candidates.find(row => size(row) <= width) ?? candidates.at(-1)!
}

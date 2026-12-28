import type { DialogSelectOption } from "@opencode/plugin/tui/context"
import { languageName, type Locale, type Translate } from "./i18n.ts"
import type { Rating } from "./ranking.ts"
import { durationLabel, modelLabel, shortcutLabel, type Settings } from "./settings.ts"

export type Setting = "automatic" | "model" | "preview" | "refine" | "language" | "second" | "terms" | "microphone" | "mode" | "shortcut" | "enter" | "style" | "ui" | "silence" | "sensitivity" | "acceleration" | "test" | "about" | "insert" | "discard" | "retry"
/** Every row is a short name with its current value on the right, so the menu reads like a summary. */
export function settingsMenu(settings: Settings, t: Translate, language: Locale, state: { recovery: boolean; waiting: number; preview?: string; local: boolean }): DialogSelectOption<Setting>[] {
  const mode = { toggle: t("toggleShort"), hold: t("holdShort"), silence: t("silenceShort") }[settings.recordingMode]
  const sensitivity = settings.threshold === 0 ? t("sensitivityAuto") : settings.threshold <= 0.008 ? t("sensitivityHigh") : settings.threshold < 0.03 ? t("sensitivityMedium") : t("sensitivityLow")
  const preview = settings.preview === "off" ? t("off") : settings.preview === "auto" ? `Auto${state.preview ? `: ${modelLabel(state.preview)}` : ""}` : modelLabel(settings.preview)
  return [
    { title: t("automatic"), value: "automatic", category: t("groupQuick"), footer: settings.automatic ? t("automaticOn") : t("automaticOff") },
    ...(state.recovery ? [{ title: t("insertShort"), value: "insert" as const, category: t("groupPending") }] : []),
    ...(state.waiting ? [{ title: t("retry"), value: "retry" as const, category: t("groupPending"), footer: durationLabel(state.waiting) }] : []),
    ...(state.recovery || state.waiting ? [{ title: t("discard"), value: "discard" as const, category: t("groupPending") }] : []),
    { title: t("model"), value: "model", category: t("groupText"), footer: settings.model ? modelLabel(settings.model) : t("choose") },
    { title: t("preview"), value: "preview", category: t("groupText"), footer: preview },
    { title: t("refine"), value: "refine", category: t("groupText"), footer: settings.refine ? modelLabel(settings.refine) : t("off") },
    { title: t("language"), value: "language", category: t("groupText"), footer: settings.language === "auto" ? t("auto") : languageName(settings.language, language) },
    { title: t("second"), value: "second", category: t("groupText"), footer: settings.second ? languageName(settings.second, language) : t("none") },
    { title: t("terms"), value: "terms", category: t("groupText"), footer: String(settings.terms.length) },
    { title: t("microphone"), value: "microphone", category: t("groupRecording"), footer: settings.microphone || t("systemDefault") },
    { title: t("mode"), value: "mode", category: t("groupRecording"), footer: mode },
    { title: t("shortcut"), value: "shortcut", category: t("groupRecording"), footer: shortcutLabel(settings.shortcut) },
    { title: t("enter"), value: "enter", category: t("groupRecording"), footer: settings.enter === "send" ? t("enterSend") : t("enterInsert") },
    { title: t("sensitivity"), value: "sensitivity", category: t("groupRecording"), footer: sensitivity },
    ...(settings.recordingMode === "silence" ? [{ title: t("silenceTime"), value: "silence" as const, category: t("groupRecording"), footer: `${settings.silenceMs / 1000} s` }] : []),
    { title: t("style"), value: "style", category: t("groupLook"), footer: t(settings.style) },
    { title: t("ui"), value: "ui", category: t("groupLook"), footer: settings.ui === "auto" ? t("auto") : languageName(settings.ui, language) },
    ...(state.local ? [{ title: t("acceleration"), value: "acceleration" as const, category: t("groupMore"), footer: settings.acceleration === "auto" ? t("auto") : settings.acceleration === "cuda" ? "NVIDIA" : t("cpu") }] : []),
    { title: t("test"), value: "test", category: t("groupMore"), footer: "5 s" },
    { title: t("about"), value: "about", category: t("groupMore") },
  ]
}
/** "97 pkt · 0,6 s · 13×", or that nobody measured it. */
export function ratingLabel(value: Rating | undefined, t: Translate, language: Locale): string {
  if (!value) return t("unrated")
  const seconds = value.ms === undefined ? undefined : (value.ms / 1000).toLocaleString(language, { maximumFractionDigits: value.ms < 100 ? 2 : 1 })
  return [`${value.points} ${t("points")}`, ...(seconds ? [`${seconds} s`] : []), ...(value.speed ? [`${value.speed}×`] : [])].join(" · ")
}
/** Text columns inside a large OpenCode dialog, which is 88 wide or as wide as the terminal allows. */
export const dialogColumns = (terminal: number) => Math.min(88, terminal - 2) - 8
/** Leaves out a hint, and then the value on the right, when they do not fit. A half sentence helps nobody. */
export function fitOptions<Value>(options: readonly DialogSelectOption<Value>[], columns: number): DialogSelectOption<Value>[] {
  return options.map(({ description, footer, ...option }) => {
    const right = footer && option.title.length + 1 + footer.length <= columns ? footer : undefined
    const used = option.title.length + (right ? right.length + 1 : 0)
    return { ...option, ...(right ? { footer: right } : {}), ...(description && used + 3 + description.length <= columns ? { description: `· ${description}` } : {}) }
  })
}

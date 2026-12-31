import ui from "@opencode/ui"
import { together } from "./together"
import type { Model, Options, Rating, Settings, State } from "./shared"

interface Host {
  ctx: WindowContext
  t(key: string, args?: Record<string, unknown>): string
  size(bytes: number): string
  ask<T>(action: string, input?: Record<string, unknown>, timeout?: number): Promise<T>
  guard(run: () => unknown): () => void
  run(action: string, input?: Record<string, unknown>): Promise<void>
  changed: ScriptSignal<[]>
  settings(): Settings | undefined
  setSettings(value: Settings): void
  options(): Options | undefined
  loadSettings(): Promise<Settings>
  loadOptions(): Promise<Options>
  state(): State
  follow(): void
}

/** Settings › Voice. */
export function settingsPage(host: Host) {
  const { ctx, t, size, ask, guard, changed } = host
  const { Dialog, Toast, I18n, Models, Theme } = ctx.services
  let asked = false, testing = false

  const save = async (change: Partial<Settings>) => {
    host.setSettings((await ask<{ settings: Settings }>("settings", { change })).settings)
    // These decide which models are offered and what the automatic preview is.
    if ("language" in change || "acceleration" in change || "preview" in change || "model" in change) void host.loadOptions().catch(() => {})
  }
  const languageName = (code: string) => t(`language.${code}`)
  const points = (rating: Rating | null | undefined) => rating ? [`${rating.points} ${t("points")}`, ...rating.ms === undefined ? [] : [`${I18n.Number(Math.round(rating.ms / 100) / 10)} s`]].join(" · ") : t("unrated")
  const named = (id: string) => host.options()?.models.find(model => model.id === id)?.name ?? id.split("/").pop() ?? id

  /** Asks before a download. False when the model cannot be used. */
  async function useModel(role: "model" | "preview", id: string): Promise<boolean> {
    const model = (host.options() ?? await host.loadOptions()).models.find(item => item.id === id)
    if (model?.bytes) {
      if (!await Dialog.ConfirmAsync({ title: t("downloadTitle"), body: t("downloadBody", { name: model.name, size: size(model.bytes) }), confirmLabel: t("download") })) return false
      const work = ask<{ installed: boolean }>("install", { model: id }, 300)
      await task.wait(0.3)
      await host.run("state").catch(() => {})
      if (!(await work).installed) return false
    }
    await save({ [role]: id })
    return true
  }
  async function chooseModel(role: "model" | "preview") {
    const { models } = host.options() ?? await host.loadOptions()
    // Read once: there can be a thousand models, and every reading copies them all.
    const names = new Map(Models.List().map(model => [model.providerId, model.providerName ?? model.providerId]))
    const providerName = (id: string) => names.get(id) ?? id
    const group = (model: Model) => !model.available ? "unavailable" : model.rating ? "ranking" : "newer"
    const order = ["ranking", "newer", "unavailable"]
    // A preview is about the wait, the final text about accuracy.
    const sorted = models.map((model, index) => ({ model, index })).sort((a, b) => order.indexOf(group(a.model)) - order.indexOf(group(b.model)) || (role === "preview" ? (a.model.rating?.ms ?? 9999) - (b.model.rating?.ms ?? 9999) : 0) || a.index - b.index)
    const choice = await Dialog.SelectAsync({ title: t(role), value: host.settings()?.[role], placeholder: t("search"), options: [
      ...role === "preview" ? [{ value: "auto", label: t("auto"), description: t("previewAuto") }, { value: "off", label: t("off") }] : [],
      ...sorted.map(({ model }) => ({ value: model.id, label: model.name, group: t(group(model)), description: [model.provider ? providerName(model.provider) : model.bytes ? `${t("onComputer")}, ${size(model.bytes)}` : t("onComputer"), points(model.rating)].join(" · ") })),
    ] })
    if (!choice) return
    const model = models.find(item => item.id === choice)
    if (model && !model.available) return Dialog.AlertAsync({ title: model.name, body: t(model.reason || "disabled") })
    if (await useModel(role, choice) && role === "preview" && model?.provider) await Dialog.AlertAsync({ title: t("preview"), body: t("previewCost") })
  }
  async function chooseCorrection() {
    const models = Models.List()
    const { ratings } = await ask<{ ratings: Record<string, Rating> }>("corrections", { ids: models.map(model => `${model.providerId}/${model.modelId}`) })
    const rated = models.map(model => ({ id: `${model.providerId}/${model.modelId}`, model })).sort((a, b) => (ratings[b.id]?.points ?? 0) - (ratings[a.id]?.points ?? 0))
    const choice = await Dialog.SelectAsync({ title: t("refine"), value: host.settings()?.refine, placeholder: t("search"), options: [
      { value: "", label: t("refineOff") },
      ...rated.map(({ id, model }) => ({ value: id, label: model.name ?? model.modelId, group: t(ratings[id] ? "correctionRanking" : "newer"), description: [model.providerName ?? model.providerId, points(ratings[id])].join(" · ") })),
    ] })
    if (choice !== null && choice !== undefined) await save({ refine: choice })
  }
  async function automatic(): Promise<boolean> {
    testing = true
    changed.Fire()
    try {
      const { chosen, settings } = await ask<{ chosen: { model: string; preview: string }; settings: Settings }>("automatic")
      host.setSettings(settings)
      Toast.Success(t("automaticDone", { model: chosen.model }), chosen.preview ? t("automaticPreview", { model: chosen.preview }) : undefined)
      void host.loadOptions().catch(() => {})
      return true
    } finally { testing = false; changed.Fire() }
  }
  async function terms() {
    const text = await Dialog.PromptAsync({ title: t("terms"), body: t("termsPrompt"), initial: host.settings()?.terms.join(", ") })
    if (text !== null && text !== undefined) await save({ terms: text.split(",") })
  }

  const open = together(ctx, {
    id: "voice", name: () => t("title"), hint: () => t("pageHint"), icon: "voice:mic", order: 2,
    entries: () => ["automatic", "model", "preview", "refine", "language", "second", "terms", "microphone", "mode", "sensitivity", "test"].map(id => ({ id, title: t(id) })),
    render: view => {
      if (!asked) { asked = true; task.spawn(guard(async () => { await host.loadSettings(); await host.loadOptions() })) }
      const settings = host.settings(), options = host.options(), { phase, download } = host.state()
      return view.Memo("page", `${changed.Version()}:${I18n.Locale().id}:${Theme.Current().id}`, () => {
        if (!settings) return ui.row({ w: "full", pad: 24, center: true }, [ui.loader({ size: 16 })])
        const line = (id: string, description: string | undefined, control: UiNode, title = id) => ui.settingsRow({ id, title: t(title), ...(description ? { description } : {}) }, control)
        const press = (id: string, text: string, run: () => unknown, busy = false) => ui.button({ key: `voice-set-${id}`, text, size: "small", variant: "neutral", loading: busy, maxW: 260, onPress: view.Handler(guard(run)) })
        const pick = (id: string, value: string, items: [string, string][], store: (value: string) => Partial<Settings>) =>
          ui.select({ key: `voice-set-${id}`, value, options: items.map(([value, label]) => ({ value, label })), onChange: view.Handler(event => guard(() => save(store(event.value ?? "")))()) })
        const codes = (options?.languages ?? [settings.language, settings.second].filter(code => code && code !== "auto")).map((code): [string, string] => [code, languageName(code)])
        const preview = settings.preview === "auto" ? options?.preview ? t("autoIs", { model: options.preview }) : t("auto") : settings.preview === "off" ? t("off") : named(settings.preview)
        return ui.col({ w: "full", gap: 24 }, [
          ...download ? [ui.col({ w: "full", gap: 8, pad: 14, radius: 8, fill: "surface-1" }, [
            ui.row({ w: "full", align: "center", justify: "between" }, [ui.text(`${t("downloading")} ${download.label}: ${size(download.received)} / ${size(download.total)}`, { size: 13 }), press("stop", t("cancel"), () => ask("stopInstall"))]),
            ui.progressBar({ value: download.received, max: Math.max(1, download.total), height: 6 }),
          ])] : [],
          ui.settingsList({ title: t("groupText") }, [
            line("automatic", t("automaticHint"), press("automatic", t("set"), automatic, testing)),
            line("model", t("modelHint"), press("model", settings.model ? named(settings.model) : t("set"), () => chooseModel("model"))),
            line("preview", t("previewHint"), press("preview", preview, () => chooseModel("preview"))),
            line("refine", t("refineHint"), press("refine", settings.refine ? named(settings.refine) : t("refineOff"), chooseCorrection)),
          ]),
          ui.settingsList({ title: t("groupWords") }, [
            line("language", undefined, pick("language", settings.language, [["auto", t("detect")], ...codes], language => ({ language }))),
            line("second", t("secondHint"), pick("second", settings.second || "none", [["none", t("none")], ...codes.filter(([code]) => code !== settings.language)], second => ({ second: second === "none" ? "" : second }))),
            line("terms", t("termsCount", { count: settings.terms.length }), press("terms", t("change"), terms)),
          ]),
          ui.settingsList({ title: t("groupRecording") }, [
            line("microphone", undefined, pick("microphone", settings.microphone || "default", [["default", t("systemDefault")], ...(options?.microphones ?? [settings.microphone].filter(Boolean)).map((name): [string, string] => [name, name])], name => ({ microphone: name === "default" ? "" : name }))),
            line("mode", settings.recordingMode === "hold" ? t("modeHint") : undefined, pick("mode", settings.recordingMode, [["toggle", t("toggle")], ...options?.hold === false ? [] : [["hold", t("hold")] as [string, string]], ["silence", t("silence")]], recordingMode => ({ recordingMode }))),
            ...settings.recordingMode === "silence" ? [line("silenceTime", undefined, pick("silenceTime", String(settings.silenceMs), [...new Set([1000, 1800, 3000, 5000, settings.silenceMs])].sort((a, b) => a - b).map((ms): [string, string] => [String(ms), t("seconds", { count: I18n.Number(ms / 1000) })]), ms => ({ silenceMs: Number(ms) })))] : [],
            line("sensitivity", t("sensitivityAutoHint"), pick("sensitivity", String(settings.threshold), [["0", t("sensitivityAuto")], ["0.006", t("sensitivityHigh")], ["0.012", t("sensitivityMedium")], ["0.03", t("sensitivityLow")]], threshold => ({ threshold: Number(threshold) }))),
            ...options?.local ? [line("acceleration", undefined, pick("acceleration", settings.acceleration, [["auto", t("auto")], ["cuda", t("gpu")], ["cpu", t("cpu")]], acceleration => ({ acceleration })))] : [],
            line("test", t("testHint"), press("test", t("start"), () => host.run("test"), phase !== "idle")),
          ]),
          ui.text(t("privacy"), { size: 12, lineHeight: 18, color: "text-weaker", wrap: true }),
        ])
      })
    },
  })
  return { automatic, useModel, open }
}

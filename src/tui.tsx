import { Plugin } from "@opencode/plugin/tui"
import type { DialogSelectOption } from "@opencode/plugin/tui/context"
import { isRenderable } from "@opentui/core"
import { createEffect, createSignal, Show } from "solid-js"
import { createStore } from "solid-js/store"
import manifest from "../package.json" with { type: "json" }
import { pcmWave } from "./audio.ts"
import type { CloudModel } from "./cloud.ts"
import { DownloadCard, StatusRow } from "./components.tsx"
import { ComposerStatus } from "./composer.ts"
import type { Progress } from "./download.ts"
import { explain, languageName, locale, translator, type Key } from "./i18n.ts"
import { indicator } from "./indicator.ts"
import { accelerator, engineInstalled, enginePack, installLocal, localSupported, modelInstalled } from "./local.ts"
import { dialogColumns, fitOptions, ratingLabel, settingsMenu, type Setting } from "./menu.ts"
import { ContextMicDock, micColors } from "./mic-button.ts"
import { isAnswerEditor, isPromptEditor } from "./prompt.ts"
import { listMicrophones, recorderProblem } from "./recorder.ts"
import { byRating, correctionRating, rating } from "./ranking.ts"
import { VoiceRPC } from "./rpc.ts"
import { defaults, holdKey, isLocal, languages, localID, localModels, localModelFor, normalizeSettings, parseTerms, againShortcut, automaticChoices, candidates, isAutomatic, modelLabel, previewModel, rankModels, shortcutLabel, sizeLabel, type Settings } from "./settings.ts"
import { gpuPreviewReady, message, VoiceController } from "./voice.ts"

export default Plugin.define({
  id: "opencode-voice-mod.tui",
  async setup(ctx) {
    const [stored, update] = ctx.storage.store<Settings>("settings", { initial: defaults })
    const settings = () => normalizeSettings(stored)
    const language = () => locale(settings().ui)
    const t = (key: Key, values?: Record<string, string>) => translator(language())(key, values)
    const named = (key: Key, values?: Record<string, string>) => t(key, { key: shortcutLabel(againShortcut(settings().shortcut) ?? "/voice"), ...values })
    const notify = (text: string, variant: "info" | "success" | "warning" | "error" = "info", detail?: string) =>
      ctx.ui.toast.show({ title: t("title"), message: explain(named, text) + (detail ? `\n${explain(named, detail)}` : ""), variant, duration: variant === "error" ? 8000 : 4000 })
    const guard = (run: () => Promise<unknown> | unknown) => () => { void Promise.resolve().then(run).catch(error => notify(message(error), "error")) }
    const location = () => ctx.location ?? ctx.data.location.default()
    const route = () => {
      const current = ctx.ui.router.current()
      return current.type === "session" ? `session:${current.sessionID}` : current.type === "home" ? `home:${ctx.location?.directory ?? ""}` : `plugin:${current.name}`
    }
    const questionOpen = () => { const current = ctx.ui.router.current(); return current.type === "session" && !!ctx.data.session.form.list(current.sessionID, location())?.length }
    let disposed = false

    // Recording
    const rpc = ctx.client.rpc(VoiceRPC)
    const text = async (reply: Promise<unknown>) => (await reply as { text: string }).text
    const voice = new VoiceController({
      settings, route, notify,
      target: () => { const editor = ctx.renderer.currentFocusedEditor; return isPromptEditor(editor) && editor.focused ? { editor, route: route() } : undefined },
      transcribe: (model, wav, { language, second, terms }, signal) => text(rpc.transcribe({ model, audio: wav.toString("base64"), language, second, terms }, { location: location(), signal })),
      refine: (value, { refine, language, second, terms }, signal) => text(rpc.refine({ model: refine, text: value, terms, languages: [language, second].filter(Boolean) }, { location: location(), signal })),
      submit: editor => { (editor as unknown as { submit?(): boolean }).submit?.() },
    })
    const [state, setState] = createStore(voice.state)
    const composer = new ComposerStatus(ctx.renderer)
    /** True while recording into a field without the model row, such as an answer to the agent. */
    const [detached, setDetached] = createSignal(false)
    const [frame, setFrame] = createSignal(0)
    const colors = () => ({ accent: ctx.theme.text.action?.primary?.base ?? ctx.theme.text.base, text: ctx.theme.text.base, muted: ctx.theme.text.muted, recording: micColors(ctx.theme).warning })
    const record = (keyboard = false) => {
      if (state.phase === "idle" && !settings().model) return setup()
      const problem = state.phase === "idle" ? recorderProblem() : undefined
      if (!problem && state.phase === "idle" && !isPromptEditor(ctx.renderer.currentFocusedEditor) && questionOpen()) return notify("answerFirst", "warning")
      if (problem) return notify(problem, "error")
      voice.toggle({ keyboard })
    }
    const mic = new ContextMicDock(ctx.renderer, () => micColors(ctx.theme), () => state.phase, () => settings().style, guard(() => record()))
    const draw = () => {
      if (state.phase === "idle") { composer.close(); mic.sync(); setDetached(false); return }
      const editor = voice.targetEditor ?? ctx.renderer.currentFocusedEditor
      const attached = isPromptEditor(editor) && composer.attach(editor)
      if (attached) composer.update(width => indicator(voice.state, settings(), t, width, frame()), colors(), state.phase === "recording")
      setDetached(!attached)
      mic.sync()
    }
    voice.on("state", value => { setState(value); draw() })
    // While the final text is on its way there is no sound to draw, so the wave moves by itself.
    const ticker = setInterval(() => { if (state.phase === "transcribing" || state.phase === "polishing") { setFrame(value => value + 1); draw() } }, 90)
    mic.start()

    // Settings
    async function set<K extends keyof Settings>(key: K, value: Settings[K]) {
      await update(draft => { Object.assign(draft, normalizeSettings({ ...draft, [key]: value, ...(isAutomatic(key) ? { automatic: "" } : {}) })) })
      if (["model", "preview", "acceleration", "language"].includes(key)) voice.warmup()
    }
    function select<Value>(title: string, options: readonly DialogSelectOption<Value>[], current?: Value) {
      const answer = ctx.ui.dialog.select({ title, options: fitOptions(options, dialogColumns(ctx.renderer.terminalWidth)), current, placeholder: t("search") })
      // Opening a dialog resets its size, so this has to come second.
      ctx.ui.dialog.set({ size: "large", centered: true })
      return answer
    }
    const cloudModels = async () => (await rpc.models({}, { location: location() }) as { models: CloudModel[] }).models
    /** Points are for the language you speak; without a choice, for the language of the interface. */
    const ratedLanguage = () => settings().language === "auto" ? language() : settings().language
    const providerName = (id: string) => ctx.data.location.provider.list(location())?.find(provider => provider.id === id)?.name ?? id

    const [progress, setProgress] = createSignal<Progress>()
    let download: AbortController | undefined
    /** Returns true when the model is on disk, after asking to download it if needed. */
    async function ensureLocal(id: string) {
      const model = localModels.find(item => item.id === id)!
      const target = accelerator(settings().acceleration)
      if (modelInstalled(id) && engineInstalled(id, target)) return true
      const agreed = await ctx.ui.dialog.confirm({ title: t("downloadTitle"), message: t("downloadBody", { name: model.name, size: sizeLabel(model.bytes), engine: sizeLabel(enginePack(id, target).bytes) }), label: { confirm: t("download"), cancel: t("cancel") } })
      if (!agreed) return false
      const controller = download = new AbortController()
      setProgress(undefined)
      ctx.ui.dialog.show(() => <DownloadCard context={ctx} t={t} progress={progress()} cancel={() => controller.abort()} />, () => controller.abort())
      try { await installLocal(id, target, controller.signal, setProgress); return true }
      catch (error) { if (!controller.signal.aborted) notify(message(error), "error"); return false }
      finally { download = undefined; if (!disposed) ctx.ui.dialog.clear() }
    }
    async function chooseModel(role: "model" | "preview") {
      const cloud = await cloudModels().catch(error => { notify(message(error), "error"); return [] as CloudModel[] })
      if (!cloud.length && !localSupported) return void await ctx.ui.dialog.alert({ title: t(role), message: t("noModels") })
      const local = localSupported ? localModels.map(model => ({ id: `@local/${model.id}`, name: model.name, available: true, note: modelInstalled(model.id) ? t("onComputer") : `${t("onComputer")}, ${sizeLabel(model.bytes)}` })) : []
      const models = [...local, ...cloud.map(model => ({ id: model.id, name: model.name, available: model.available, note: model.chat ? `${providerName(model.providerID)}, ${t("chatModel")}` : providerName(model.providerID) }))]
      const spoken = ratedLanguage()
      const measured = (id: string) => rating(id, spoken)
      const group = (model: typeof models[number]) => !model.available ? 2 : measured(model.id) ? 0 : 1
      // A preview is about the wait, the final text about accuracy.
      const order = role === "preview" ? (a: string, b: string) => (measured(a)?.ms ?? 9999) - (measured(b)?.ms ?? 9999) : byRating(spoken)
      const options: DialogSelectOption<string>[] = [
        ...(role === "preview" ? [{ title: t("auto"), value: "auto", description: t("previewAuto") }, { title: t("off"), value: "off" }] : []),
        ...models.sort((a, b) => group(a) - group(b) || order(a.id, b.id)).map(model => ({ title: model.name, value: model.id, description: model.note, category: t(["ranking", "newer", "unavailable"][group(model)] as Key), footer: ratingLabel(measured(model.id), t, language()) })),
      ]
      const choice = await select(t(role), options, settings()[role])
      if (!choice) return
      if (isLocal(choice) && !await ensureLocal(localID(choice))) return
      const model = cloud.find(item => item.id === choice)
      if (model && !model.available) return void await ctx.ui.dialog.alert({ title: model.name, message: t(model.reason as Key) })
      await set(role, choice)
      if (role === "preview" && model) await ctx.ui.dialog.alert({ title: t("preview"), message: t("previewCost") })
    }
    const describe = (model: string) => isLocal(model) ? modelLabel(model) : `${modelLabel(model)} (${providerName(model.split("/")[0]!)})`
    let checking = false
    /** Tries the connected providers with a second of generated sound and takes the most accurate model that answers,
     * so an expired sign-in or an empty account is never chosen. asked: the user is waiting for the result. */
    async function automatic(asked: boolean) {
      if (checking || state.phase !== "idle") return
      checking = true
      try {
        const cloud = (await cloudModels()).filter(model => model.available)
        const connected = cloud.map(model => model.providerID), tried = settings().automatic.startsWith("on5:") ? settings().automatic.slice(4).split(",").filter(Boolean) : []
        // Folders can have different providers: go again for a new one or when the chosen one is gone, not at every change of folder.
        const chosen = settings().model
        if (!asked && settings().automatic.startsWith("on5:") && connected.every(id => tried.includes(id)) && (isLocal(chosen) || connected.includes(chosen.split("/")[0]!))) return
        const providers = `on5:${[...new Set([...tried, ...connected])].sort().join(",")}`
        if (asked) notify("automaticTesting")
        const sound = Buffer.alloc(32000)
        for (let i = 0; i < sound.length; i += 2) sound.writeInt16LE(Math.round(Math.sin(i / 25) * 3000), i)
        const audio = pcmWave(sound).toString("base64")
        const choices = automaticChoices()
        const best = candidates(rankModels(cloud, choices.language === "auto" ? language() : choices.language))
        const answers = await Promise.all(best.map(model => rpc.transcribe({ model, audio, language: "auto", terms: [] }, { location: location(), signal: AbortSignal.timeout(10000) }).then(() => true, () => false)))
        let model = best.find((_model, index) => answers[index])
        // Without a question on screen, a lost connection must not replace settings that worked.
        if (!model && !asked) return
        const local = localModelFor(choices.language)
        if (!model && localSupported && await ensureLocal(local.id)) model = `@local/${local.id}`
        if (!model) { if (!localSupported) await ctx.ui.dialog.alert({ title: t("automatic"), message: t("noModels") }); return }
        if (disposed) return
        await update(draft => { Object.assign(draft, normalizeSettings({ ...draft, ...choices, model, automatic: providers })) })
        voice.warmup()
        const current = settings()
        const preview = previewModel(current, gpuPreviewReady(current))!
        notify(t("automaticDone", { model: describe(model), language: current.language === "auto" ? t("detect") : languageName(current.language, language()), preview: isLocal(preview) ? describe(preview) : t("previewPrice", { model: describe(preview) }), key: shortcutLabel(current.shortcut) }), "success")
      } finally { checking = false }
    }
    /** The first press of the microphone. Nothing is uploaded or downloaded before this choice. */
    async function setup() {
      const suggestion = rankModels((await cloudModels().catch(() => [])).filter(model => model.available), ratedLanguage())[0]
      if (!suggestion && !localSupported) return void await ctx.ui.dialog.alert({ title: t("title"), message: t("noModels") })
      const local = localModelFor(settings().language)
      const choice = await select<"cloud" | "local" | "manual" | "connect">(t("setup"), [
        ...(suggestion ? [{ title: t("setupCloud"), value: "cloud" as const, description: t("automaticHint"), footer: t("recommended") }] : [{ title: t("setupCloud"), value: "connect" as const, description: t("setupConnectHint") }]),
        ...(localSupported ? [{ title: t("setupLocal"), value: "local" as const, description: t("setupLocalHint", { size: sizeLabel(local.bytes) }), footer: modelInstalled(local.id) ? t("downloaded") : undefined }] : []),
        { title: t("setupManual"), value: "manual" as const, description: t("setupManualHint") },
      ])
      if (choice === "connect") return void await ctx.ui.dialog.alert({ title: t("setupCloud"), message: t("noModels") })
      if (choice === "cloud") return automatic(true)
      else if (choice === "local") { if (!await ensureLocal(local.id)) return; await set("model", `@local/${local.id}`) }
      else if (choice === "manual") await chooseModel("model")
      if (settings().model) notify(t("downloadDone", { key: shortcutLabel(settings().shortcut) }), "success")
    }
    async function chooseRefine() {
      await ctx.data.location.model.sync(location())
      const models = (ctx.data.location.model.list(location()) ?? []).filter(model => model.enabled && model.capabilities.output.includes("text"))
        .map(model => ({ id: `${model.providerID}/${model.id}`, name: model.name, provider: providerName(model.providerID), rated: correctionRating(model.id) }))
      const choice = await select(t("refine"), [
        { title: t("refineOff"), value: "" },
        ...models.sort((a, b) => (b.rated?.points ?? 0) - (a.rated?.points ?? 0) || (a.rated?.ms ?? 0) - (b.rated?.ms ?? 0))
          .map(model => ({ title: model.name, value: model.id, description: model.provider, category: t(model.rated ? "correctionRanking" : "newer"), footer: ratingLabel(model.rated, t, language()) })),
      ], settings().refine)
      if (choice !== undefined) await set("refine", choice)
    }
    const option = <Value,>(title: string, value: Value, description?: string) => ({ title, value, description })
    async function change<K extends keyof Settings>(key: K, title: string, options: DialogSelectOption<Settings[K]>[]) {
      const value = await select(title, options, settings()[key])
      if (value !== undefined) await set(key, value)
    }
    const actions: Record<Setting, () => Promise<unknown> | unknown> = {
      automatic: () => automatic(true),
      model: () => chooseModel("model"),
      preview: () => chooseModel("preview"),
      refine: chooseRefine,
      language: () => change("language", t("language"), [option(t("detect"), "auto"), ...languages.map(code => option(languageName(code, language()), code))]),
      second: async () => {
        if (settings().language === "auto") return notify("secondNeedsMain", "warning")
        await change("second", t("second"), [option(t("none"), ""), ...languages.filter(code => code !== settings().language).map(code => option(languageName(code, language()), code, code === "en" ? t("secondHint") : undefined))])
        if (settings().second && !settings().refine && !/^(openai|opencode)\/gpt-transcribe$/.test(settings().model)) notify("secondIdle")
      },
      terms: async () => { const value = await ctx.ui.dialog.prompt({ title: t("terms"), description: t("termsPrompt"), value: settings().terms.join(", ") }); if (value !== undefined) await set("terms", parseTerms(value)) },
      microphone: async () => change("microphone", t("microphone"), [option(t("systemDefault"), ""), ...(await listMicrophones()).map(name => option(name, name))]),
      mode: () => change("recordingMode", t("mode"), [option(t("toggle"), "toggle"), ...(process.platform === "win32" ? [option(t("hold"), "hold" as const)] : []), option(t("silence"), "silence")]),
      shortcut: async () => {
        const value = (await ctx.ui.dialog.prompt({ title: t("shortcut"), description: t("shortcutHint"), value: settings().shortcut }))?.trim().toLowerCase()
        if (value === undefined) return
        if (!holdKey(value)) return notify("shortcutInvalid", "warning")
        const taken = ctx.keymap.commands().find(command => command.id && command.id !== "voice-mod.record" && ctx.keymap.shortcuts(command.id).some(shortcut => shortcut.toLowerCase().replaceAll(" ", "") === value))
        if (taken) return notify(t("shortcutTaken", { name: taken.title ?? taken.id! }), "warning")
        await set("shortcut", value)
      },
      enter: () => change("enter", t("enter"), [option(t("enterInsert"), "insert", t("enterInsertHint")), option(t("enterSend"), "send", t("enterSendHint"))]),
      style: () => change("style", t("style"), [{ ...option(t("wave"), "wave" as const), footer: "▁▃▆█▅▂" }, { ...option(t("dots"), "dots" as const), footer: "●●●○○" }, { ...option(t("minimal"), "minimal" as const), footer: "00:12" }]),
      ui: () => change("ui", t("ui"), [option(t("auto"), "auto"), option("English", "en"), option("Polski", "pl")]),
      silence: async () => { const value = await ctx.ui.dialog.prompt({ title: t("silenceTime"), description: t("silenceHint"), value: String(settings().silenceMs / 1000) }); const seconds = Number(value?.replace(",", ".")); if (value !== undefined && seconds >= 0.4 && seconds <= 10) await set("silenceMs", seconds * 1000) },
      sensitivity: () => change("threshold", t("sensitivity"), [option(t("sensitivityAuto"), 0, t("sensitivityAutoHint")), option(t("sensitivityHigh"), 0.006, t("sensitivityHighHint")), option(t("sensitivityMedium"), 0.012), option(t("sensitivityLow"), 0.03, t("sensitivityLowHint"))]),
      acceleration: () => change("acceleration", t("acceleration"), [option(t("auto"), "auto"), option(t("gpu"), "cuda"), option(t("cpu"), "cpu")]),
      test: () => undefined,
      about: () => ctx.ui.dialog.alert({ title: t("about"), message: t("aboutBody", { version: manifest.version }) }),
      insert: () => undefined,
      retry: () => undefined,
      discard: () => voice.discard(),
    }
    let open = false
    async function menu() {
      if (open || disposed) return
      if (state.phase !== "idle") return notify("busy", "warning")
      open = true
      try {
        let last: Setting | undefined
        while (!disposed) {
          const current = settings()
          const choice: Setting | undefined = await select(t("title"), settingsMenu(current, t, language(), { recovery: !!state.recovery, waiting: state.waiting, preview: previewModel(current, gpuPreviewReady(current)), local: localSupported }), last)
          if (!choice) return
          last = choice
          if (choice === "test" || choice === "insert" || choice === "retry") {
            ctx.ui.dialog.clear()
            // The message field gets its focus back on the next tick.
            await new Promise(resolve => setTimeout(resolve, 0))
            if (choice === "insert") { if (!voice.insertRecovery()) notify("focusInput", "warning") }
            else if (choice === "retry") voice.retry()
            else { const problem = recorderProblem(); if (problem) notify(problem, "error"); else voice.toggle({ test: true }) }
            return
          }
          await actions[choice]()
        }
      } finally { open = false }
    }

    ctx.keymap.layer(() => ({ mode: "global", priority: 10, commands: [
      { id: "voice-mod.settings", title: t("settings"), group: t("title"), palette: true, slash: { name: "voice" }, run: guard(menu) },
      { id: "voice-mod.again", title: t("again"), group: t("title"), palette: true, bind: againShortcut(settings().shortcut), enabled: () => state.phase === "idle" && (!!state.recovery || state.waiting > 0), run: () => { if (!voice.bringBack()) notify("focusInput", "warning") } },
      { id: "voice-mod.record", title: t("record"), group: t("title"), palette: true, bind: settings().shortcut, slash: { name: "voice-record" }, run: (_input, event) => { event?.preventDefault(); event?.stopPropagation(); if (event?.eventType === "repeat" || event?.repeated) return; guard(() => record(!!event))() } },
      { id: "voice-mod.cancel", title: t("cancelRecording"), bind: "escape", enabled: () => state.phase !== "idle", run: () => voice.cancel() },
    ] }))
    // Enter must never send a half-finished preview. The message field has its own Enter, which only a layer bound to
    // that field outranks, and the field is known only once recording has started: hence the read of state.phase here.
    ctx.keymap.layer(() => {
      const editor = state.phase !== "idle" ? voice.targetEditor : undefined
      return {
        mode: "global", priority: 1000, enabled: !!editor, target: () => isRenderable(editor) ? editor : undefined,
        commands: [{ id: "voice-mod.finish", title: t("record"), bind: "return", run: (_input, event) => { event?.preventDefault(); event?.stopPropagation(); voice.stop(settings().enter === "send" && !isAnswerEditor(editor)) } },
          { id: "voice-mod.cancel-here", title: t("cancelRecording"), bind: "escape", run: (_input, event) => { event?.preventDefault(); event?.stopPropagation(); voice.cancel() } }],
      }
    })
    const stopEvents = ctx.data.listen(({ details: event }) => {
      if (settings().automatic && (event.type === "credential.updated" || event.type === "credential.switched")) void automatic(false).catch(() => {})
    })
    const removeStatus = ctx.ui.slot({ append: "session.composer.top", render: () => (
      <Show when={detached() && state.phase !== "idle"}>
        <StatusRow colors={colors()} text={width => indicator(state, settings(), t, width, frame())} recording={state.phase === "recording"} />
      </Show>
    ) })
    const removeSlot = ctx.ui.slot({ append: "app", render: () => {
      createEffect(() => { route(); voice.routeChanged() })
      createEffect(() => { state.phase; settings(); void ctx.theme; draw() })
      return null
    } })
    voice.warmup()
    if (settings().automatic) void automatic(false).catch(() => {})
    return () => { disposed = true; clearInterval(ticker); download?.abort(); stopEvents(); removeStatus(); removeSlot(); mic.close(); voice.close(); composer.close() }
  },
})

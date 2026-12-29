import plugin from "@opencode/plugin"
import ui from "@opencode/ui"
import { placed, type Options, type Settings, type State } from "./shared"
import { settingsPage } from "./settings"

interface Parked { text: string; waiting: boolean }
const idle: State = { revision: 0, phase: "idle", levels: [], seconds: 0, loading: false, preview: false, model: "", text: "", outcome: "", waiting: 0, notices: [] }

export default plugin.defineWindow((ctx) => {
  const { Server, Composer, App, Toast, Store, I18n, Layout, Commands, System, Theme, Dialog } = ctx.services
  const t = (key: string, args?: Record<string, unknown>) => I18n.T(key, args)
  const changed = ctx.CreateSignal<[]>()
  /** A finished text that had no place to go. It is saved, so closing the app does not lose it. */
  const parked = Store.Value<string>("parked", "")
  let state = idle
  const phase = () => state.phase
  let settings: Settings | undefined
  let options: Options | undefined
  /** Where the dictation began: the text must not land in another conversation. */
  let origin = ""
  let polling = false
  let told = 0
  /** Why the last text could not be written. */
  let reason = ""

  const place = () => { const route = App.Route(); return `${route.kind}:${route.sessionId ?? ""}:${route.directory ?? ""}` }
  const explain = (text: string) => I18n.Has(text) ? t(text, { key: Commands.Keybind("voice.again") ?? "" }) : text
  const fail = (error: unknown) => { Toast.Show({ title: t("title"), description: explain(error instanceof Error && error.message ? error.message : "failed"), variant: "error", duration: 8 }) }
  const guard = (run: () => unknown) => () => { task.spawn(async () => { try { await run() } catch (error) { fail(error) } }) }
  async function ask<T>(action: string, input: Record<string, unknown> = {}, timeout = 60): Promise<T> {
    const answer = await Server.RpcAsync("opencode-voice-mod", "voice", { action, ...input }, { timeout, ...(Composer.Directory() ? { directory: Composer.Directory() } : {}) })
    if (!answer.ok) throw new Error(answer.status === 404 ? "noServer" : answer.json?.message ?? answer.error ?? "failed")
    return answer.json.output as T
  }
  function show(next: State) {
    if (next.revision < state.revision && next.revision > 1) return
    state = next
    for (const notice of next.notices) if (notice.id > told) {
      told = notice.id
      if (notice.key === "finalFailed") { reason = notice.detail ?? ""; continue } // on the card, because a toast would cover its buttons
      Toast.Show({ title: explain(notice.key), ...(notice.detail ? { description: explain(notice.detail) } : {}), variant: notice.variant === "error" ? "error" : notice.variant === "success" ? "success" : "default" })
    }
    changed.Fire()
  }
  /** Asks for news while something is going on; the server answers when there is any. */
  function follow() {
    if (polling) return
    polling = true
    task.spawn(async () => {
      let failures = 0
      try {
        while (state.phase !== "idle" || state.download) {
          try { show((await ask<{ state: State }>("wait", { since: state.revision }, 20)).state); failures = 0 }
          catch (error) { if (++failures > 3) { show({ ...idle, revision: 0 }); throw error } await task.wait(0.5) }
        }
        if (state.outcome === "ready") await deliver()
        // The card's buttons are gone and the keyboard would fall on whatever stands next to it, such as "Build it".
        else if (place() === origin) { await task.wait(); if (state.outcome === "failed") Layout.Focus("voice-tryAgain"); else Composer.Focus() }
      } catch (error) { fail(error) } finally { polling = false }
    })
  }
  async function run(action: string, input: Record<string, unknown> = {}) { show((await ask<{ state: State }>(action, input)).state); follow() }

  function insert(text: string) {
    if (!Composer.Active()) return false
    const selection = Composer.Selection(), whole = Composer.Text()
    Composer.InsertText(placed(whole, selection.start, selection.stop, text))
    Composer.Focus()
    return true
  }
  async function deliver() {
    const text = state.text
    if (place() !== origin || !insert(text)) { parked.Set([parked.Get(), text].filter(Boolean).join(" ")); Toast.Info(t("parkedTitle"), t("parkedBody")) }
    show((await ask<{ state: State }>("taken")).state)
  }
  const loadSettings = async () => { settings = (await ask<{ settings: Settings }>("settings")).settings; changed.Fire(); return settings }
  const loadOptions = async () => { options = (await ask<{ options: Options }>("options", { language: I18n.Locale().id })).options; changed.Fire(); return options }

  /** key: pressed with the shortcut, which the mode "hold" then watches. */
  async function record(key = false) {
    if (state.phase === "recording") return finish()
    if (state.phase !== "idle") return
    if (!Server.IsLocal()) return void Toast.Info(t("title"), t("notLocal"))
    if (!Composer.Active()) return void Toast.Info(t("title"), t("focusInput"))
    if (!(settings ?? await loadSettings()).model && !await setup()) return
    origin = place()
    reason = ""
    await run("start", key ? { shortcut: Commands.Keybind("voice.record") ?? "" } : {})
    // Enter in the message always sends it, and a plugin cannot change that. With the keyboard on the card, Enter ends the dictation and Escape cancels it.
    await task.wait()
    if (phase() === "recording") Layout.Focus("voice-done")
  }
  // A second Enter must neither cancel the text nor send the message without it, so the keyboard waits on the card.
  const finish = async () => { await run("stop"); await task.wait(); if (phase() !== "idle") Layout.Focus("voice-busy") }
  const cancel = async () => { await run("cancel"); Composer.Focus() }
  /** The first press of the microphone. Nothing is uploaded or downloaded before this choice. */
  async function setup(): Promise<boolean> {
    const offered = options ?? await loadOptions()
    const local = offered.models.find(model => model.id === offered.local)
    const choice = await Dialog.SelectAsync({ title: t("setup"), options: [
      ...offered.best ? [{ value: "cloud", label: t("setupCloud"), description: t("automaticHint") }] : [],
      ...local ? [{ value: "local", label: t("setupLocal"), description: local.bytes ? t("setupLocalHint", { size: size(local.bytes) }) : t("downloaded") }] : [],
      { value: "manual", label: t("setupManual"), description: offered.best ? t("setupManualHint") : t("noModels") },
    ] })
    if (choice === "cloud") return page.automatic()
    if (choice === "local") return page.useModel("model", local!.id)
    if (choice === "manual") Layout.OpenSettings("main")
    return false
  }
  const size = (bytes: number) => bytes >= 1e9 ? `${I18n.Number(Math.round(bytes / 1e8) / 10)} GB` : `${Math.round(bytes / 1e6)} MB`
  const page = settingsPage({
    ctx, t, size, ask, guard, run, changed,
    settings: () => settings, setSettings: value => { settings = value; changed.Fire() }, options: () => options, loadSettings, loadOptions, state: () => state, follow,
  })

  const clock = (seconds: number) => `${Math.floor(seconds / 60)}:${String(Math.floor(seconds % 60)).padStart(2, "0")}`
  const again = async () => { const text = parked.Get(); if (text) { if (insert(text)) parked.Set("") } else if (state.waiting) { origin = place(); await run("retry") } }

  ctx.AddCommand({ id: "record", title: t("record"), section: "prompt", bind: "alt+v", editable: true, slash: { name: "voice-record" }, run: guard(() => record(true)) })
  ctx.AddCommand({ id: "again", title: t("again"), section: "prompt", bind: "alt+shift+v", editable: true, enabled: () => { changed.Version(); return state.phase === "idle" && (!!parked.Get() || state.waiting > 0) }, run: guard(again) })
  ctx.AddCommand({ id: "settings", title: t("settings"), slash: { name: "voice" }, run: () => Layout.OpenSettings("main") })
  ctx.AddCommand({ id: "cancel", title: t("cancelRecording"), section: "prompt", enabled: () => { changed.Version(); return state.phase !== "idle" }, run: guard(cancel) })

  ctx.AddSlot({ id: "mic", at: "composer.toolbar", render: view => {
    const recording = state.phase === "recording", busy = state.phase !== "idle" && !recording
    return view.Memo("mic", `${changed.Version()}:${state.phase}:${I18n.Locale().id}`, () => ui.iconButton({
      key: "voice-mic", icon: recording ? "voice:stop" : "voice:mic", size: "normal", variant: "ghost-muted", ...(recording ? { color: "status-danger" as const } : {}), disabled: busy,
      label: t(recording ? "finish" : "record"), help: t(recording ? "finish" : "dictate"), keybind: "voice.record", onPress: view.Handler(guard(() => record())),
    }))
  } })

  /** The last few seconds of the voice, newest on the right. */
  function wave(levels: readonly number[]) {
    const bars = 36, step = 4, height = 24
    const shown = [...Array<number>(Math.max(0, bars - levels.length)).fill(0), ...levels.slice(-bars)]
    return ui.canvas({ w: bars * step, h: height, viewBox: [bars * step, height], shapes: shown.map((level, index) => {
      const tall = Math.max(2, Math.min(height, level * height))
      return { kind: "rect" as const, rect: [index * step, (height - tall) / 2, 2, tall], radius: 1, fill: level > 0.004 ? "text-strong" as const : "icon-weaker" as const }
    }) })
  }
  const card = (view: View, children: UiNode[]) => ui.frame({ key: "voice-card", keys: ["Escape"], onKey: view.Handler(guard(() => state.phase === "idle" ? Composer.Focus() : cancel())), w: "full", px: 14, py: 10, mb: 8, gap: 8, radius: 10, fill: "surface-1", border: "border-weak", enter: "fade", role: "status", label: t("title") }, children)
  const row = (children: UiNode[]) => ui.row({ w: "full", gap: 10, align: "center", minH: 28 }, children)
  const button = (view: View, key: string, press: () => unknown, variant: ButtonVariant = "ghost") => ui.button({ key: `voice-${key}`, text: t(key), size: "small", variant, onPress: view.Handler(guard(press)) })

  ctx.AddSlot({ id: "card", at: "composer.before", order: 20, render: view => {
    const text = parked.Get()
    return view.Memo("card", `${changed.Version()}:${parked.Version()}:${I18n.Locale().id}:${Theme.Current().id}`, () => {
      const spacer = ui.box({ grow: 1 })
      if (state.phase === "recording") return card(view, [
        row([
          ui.box({ w: 8, h: 8, radius: 4, fill: "status-danger", loop: "blink:1.4:0.35" }), wave(state.levels),
          ui.text(clock(state.seconds), { size: 12, tabular: true, color: "text-muted" }), ...state.loading ? [ui.text(t("loading"), { size: 12, color: "text-weaker", truncate: true, shrink: true })] : [],
          spacer, button(view, "cancel", cancel), button(view, "done", finish, "contrast"),
        ]),
        ...state.text ? [ui.text(state.text, { key: "voice-heard", size: 14, lineHeight: 21, color: "text-base", wrap: true })] : [],
      ])
      if (state.phase !== "idle") return card(view, [
        ui.row({ key: "voice-busy", focusable: true, w: "full", gap: 10, align: "center", minH: 28 }, [ui.loader({ size: 14 }), ui.text(t(state.phase), { size: 13, color: "text-base", truncate: true, shrink: true }), ui.text(state.model, { size: 12, color: "text-weaker", truncate: true, shrink: true }), spacer, button(view, "cancel", cancel)]),
        ...state.text ? [ui.text(state.text, { size: 14, lineHeight: 21, color: "text-weaker", wrap: true })] : [],
      ])
      if (text) return card(view, [
        ui.text(text, { size: 14, lineHeight: 21, wrap: true, selectable: true, maxLines: 6 }),
        row([ui.text(t("parkedTitle"), { size: 12, color: "text-weaker", truncate: true, shrink: true }), spacer, button(view, "discard", () => parked.Set("")), button(view, "copy", () => { System.CopyText(text); Toast.Success(t("copied")) }), button(view, "insert", again, "contrast")]),
      ])
      if (state.waiting) return card(view, [
        ...state.text ? [ui.text(state.text, { size: 14, lineHeight: 21, color: "text-weak", wrap: true, selectable: true, maxLines: 6 })] : [],
        ...state.outcome === "failed" && reason ? [ui.text(`${t("finalFailed")}: ${explain(reason)}`, { size: 12, lineHeight: 17, color: "text-weaker", wrap: true, maxLines: 3 })] : [],
        row([
          ui.text(t("kept", { time: clock(state.waiting) }), { size: 12, color: "status-warning", truncate: true, shrink: true }), spacer,
          button(view, "discard", async () => { if (await Dialog.ConfirmAsync({ title: t("discardTitle"), body: t("discardBody") })) await run("discard") }),
          ...state.text ? [button(view, "insertPreview", async () => { if (insert(state.text)) await run("discard") })] : [],
          button(view, "tryAgain", again, "contrast"),
        ]),
      ])
      return null
    })
  } })

  I18n.Changed.Connect(() => changed.Fire())
  ctx.Disposing.Connect(() => { if (state.phase !== "idle") void ask("cancel").catch(() => {}) })
})

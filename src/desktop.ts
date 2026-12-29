import { readFile } from "node:fs/promises"
import os from "node:os"
import path from "node:path"
import { pcmWave } from "./audio.ts"
import type { CloudModel } from "./cloud.ts"
import { accelerator, engineInstalled, enginePack, installLocal, localSupported, modelInstalled } from "./local.ts"
import type { Progress } from "./download.ts"
import type { PromptEditor } from "./prompt.ts"
import { byRating, correctionRating, rating } from "./ranking.ts"
import { listMicrophones, recorderProblem } from "./recorder.ts"
import { automaticChoices, candidates, holdKey, isAutomatic, isLocal, languages, localID, localModelFor, localModels, modelLabel, normalizeSettings, previewModel, rankModels, systemLanguage, type Settings } from "./settings.ts"
import { gpuPreviewReady, VoiceController, type VoiceHost } from "./voice.ts"

/** What one open folder offers: its accounts and the settings that all folders share. */
export interface Desk {
  storage: { get(key: string): Promise<unknown>; set(key: string, value: never): Promise<unknown> }
  models(fresh?: boolean): Promise<CloudModel[]>
  transcribe(model: string, wav: Buffer, settings: Pick<Settings, "language" | "second" | "terms">, signal: AbortSignal): Promise<string>
  refine(text: string, settings: Settings, signal: AbortSignal): Promise<string>
}
type Outcome = "" | "ready" | "failed"
export interface DeskState {
  revision: number; phase: VoiceController["state"]["phase"]; levels: number[]; seconds: number; loading: boolean; preview: boolean; model: string
  /** While recording the live preview, afterwards what the window has to put into the message. */
  text: string
  outcome: Outcome
  /** Seconds of kept speech without a text. */
  waiting: number
  notices: { id: number; key: string; variant: string; detail?: string }[]
  download?: Progress & { id: string }
}

/** The message field lives in the window. This stand-in holds only what was dictated, so the terminal's controller works unchanged. */
export class DictatedText implements PromptEditor {
  traits = { owner: "opencode", role: "prompt" }
  isDestroyed = false
  focused = true
  plainText = ""
  cursorOffset = 0
  private selection: { start: number; end: number } | null = null
  gotoBufferEnd() { this.cursorOffset = this.plainText.length; this.selection = null }
  clearSelection() { this.selection = null }
  getSelection() { return this.selection }
  setSelection(start: number, end: number) { this.selection = { start, end } }
  insertText(text: string) {
    const { start, end } = this.selection ?? { start: this.cursorOffset, end: this.cursorOffset }
    this.plainText = this.plainText.slice(0, start) + text + this.plainText.slice(end)
    this.cursorOffset = start + text.length
    this.selection = null
  }
  deleteSelection() { const any = !!this.selection; if (any) this.insertText(""); return any }
}

/** A window that asks for no news for this long is gone, and nobody would see the microphone open. */
const lease = 15_000
/** The terminal keeps its settings in a file of its own; whoever used voice there does not start over. */
const terminalSettings = path.join(process.env.XDG_STATE_HOME || path.join(os.homedir(), ".local", "state"), "opencode", "latest", "tui", "plugin.opencode-voice-mod.tui.settings.json")

/** Dictation for the desktop app. There is one microphone, so all open folders share one of these. */
export class DesktopVoice {
  private settings = normalizeSettings({})
  private desk: Desk
  private editor = new DictatedText()
  private outcome: Outcome = ""
  private notices: DeskState["notices"] = []
  private revision = 1
  private download?: DeskState["download"]
  private installing?: AbortController
  private seen = Date.now()
  private waiters = new Set<() => void>()
  private readonly voice: VoiceController
  private readonly watch: ReturnType<typeof setInterval>

  constructor(desk: Desk, recorder?: ConstructorParameters<typeof VoiceController>[1]) {
    this.desk = desk
    const host: VoiceHost = {
      settings: () => this.settings,
      route: () => "desktop",
      target: () => ({ editor: this.editor, route: "desktop" }),
      transcribe: (...args) => this.desk.transcribe(...args),
      refine: (...args) => this.desk.refine(...args),
      submit: () => {},
      notify: (key, variant = "info", detail) => {
        if (key === "finalFailed" || key === "finalFailedKept" || key === "cancelKept") this.outcome = "failed"
        this.notices = [...this.notices, { id: this.revision + 1, key, variant, ...(detail ? { detail } : {}) }].slice(-5)
        this.changed()
      },
    }
    this.voice = new VoiceController(host, recorder)
    this.voice.on("state", state => {
      if (state.phase === "idle" && !this.outcome && this.editor.plainText) this.outcome = "ready"
      this.changed()
    })
    this.watch = setInterval(() => { if (this.voice.state.phase === "recording" && Date.now() - this.seen > lease) this.voice.stop() }, 1000)
    this.watch.unref?.()
  }
  use(desk: Desk) { this.desk = desk }

  private changed() {
    this.revision++
    const waiters = [...this.waiters]
    this.waiters.clear()
    for (const wake of waiters) wake()
  }
  state(): DeskState {
    const { phase, levels, seconds, loading, preview, model, waiting } = this.voice.state
    return { revision: this.revision, phase, levels: levels.map(level => Math.round(level * 1000) / 1000), seconds, loading, preview, model: model && modelLabel(model), text: this.editor.plainText, outcome: phase === "idle" ? this.outcome : "", waiting, notices: this.notices, ...(this.download ? { download: this.download } : {}) }
  }
  /** Answers as soon as something is new, at most about twelve times a second. */
  async wait(since: number, signal: AbortSignal): Promise<DeskState> {
    this.seen = Date.now()
    if (since === this.revision) await new Promise<void>(resolve => {
      const done = () => { clearTimeout(timer); this.waiters.delete(done); signal.removeEventListener("abort", done); resolve() }
      const timer = setTimeout(done, 5000)
      this.waiters.add(done)
      signal.addEventListener("abort", done)
    })
    await new Promise(resolve => setTimeout(resolve, 80))
    this.seen = Date.now()
    return this.state()
  }
  start(shortcut?: string) {
    const problem = recorderProblem()
    if (problem) throw new Error(problem)
    if (this.voice.state.phase !== "idle") return
    this.seen = Date.now()
    this.fresh()
    // The app has its own list of shortcuts, so the key to watch for "hold" is the one pressed there.
    const key = shortcut?.toLowerCase().replaceAll(" ", "") ?? ""
    if (holdKey(key)) this.settings = { ...this.settings, shortcut: key }
    this.voice.toggle({ keyboard: !!holdKey(key) })
  }
  test() { if (this.voice.state.phase === "idle") { this.seen = Date.now(); this.fresh(); this.voice.toggle({ test: true }) } }
  stop() { this.voice.stop() }
  cancel() {
    this.voice.cancel()
    if (this.outcome === "ready") this.taken() // the preview of a dictation that was thrown away
  }
  retry() { if (this.voice.state.phase === "idle") { this.fresh(); this.voice.retry() } }
  discard() { this.fresh(); this.voice.discard() }
  /** The window has the text now. */
  taken() { this.fresh(); this.changed() }
  private fresh() { this.editor = new DictatedText(); this.outcome = "" }

  async load(): Promise<Settings> {
    let saved = await this.desk.storage.get("desktop")
    if (!saved) {
      saved = await readFile(terminalSettings, "utf8").then(JSON.parse, () => undefined)
      if (saved) await this.desk.storage.set("desktop", normalizeSettings(saved) as never)
    }
    return this.settings = normalizeSettings(saved && typeof saved === "object" ? saved : {})
  }
  async save(change: Partial<Settings>): Promise<Settings> {
    const current = await this.load()
    const manual = Object.keys(change).some(key => isAutomatic(key as keyof Settings)) && !("automatic" in change)
    this.settings = normalizeSettings({ ...current, ...change, ...(manual ? { automatic: "" } : {}) })
    await this.desk.storage.set("desktop", { ...this.settings } as never)
    if (["model", "preview", "acceleration", "language"].some(key => key in change)) this.voice.warmup()
    return this.settings
  }
  /** Loads local models ahead of time. The microphone stays closed. */
  warmup() { if (this.settings.model) this.voice.warmup() }

  /** Everything the settings page shows. Points are for the language you speak. */
  async options(language: string) {
    const { settings } = this
    const spoken = settings.language === "auto" ? language : settings.language
    const cloud = await this.desk.models(true).catch(() => [] as CloudModel[])
    const order = byRating(spoken)
    const models = [
      ...localSupported ? localModels.map(({ id, name, bytes }) => ({ id: `@local/${id}`, name, provider: "", available: true, reason: "", chat: false, bytes: modelInstalled(id) && engineInstalled(id, accelerator(settings.acceleration)) ? 0 : bytes + enginePack(id, accelerator(settings.acceleration)).bytes })) : [],
      ...cloud.map(({ id, name, providerID, available, reason, chat }) => ({ id, name, provider: providerID, available, reason: reason ?? "", chat, bytes: 0 })),
    ].sort((a, b) => order(a.id, b.id)).map(model => ({ ...model, rating: rating(model.id, spoken) ?? null }))
    const preview = previewModel(settings, gpuPreviewReady(settings))
    return {
      models, preview: preview ? modelLabel(preview) : "", languages, local: localSupported ? `@local/${localModelFor(settings.language).id}` : "",
      best: rankModels(cloud.filter(model => model.available), spoken)[0] ?? "", hold: process.platform === "win32",
      microphones: await listMicrophones().catch(() => [] as string[]),
    }
  }
  corrections(ids: string[]) { return Object.fromEntries(ids.flatMap(id => { const found = correctionRating(id.slice(id.indexOf("/") + 1)); return found ? [[id, found]] : [] })) }

  /** Tries the connected providers with a second of generated sound and takes the most accurate model that answers. */
  async automatic(): Promise<{ model: string; preview: string }> {
    const cloud = (await this.desk.models(true)).filter(model => model.available)
    const sound = Buffer.alloc(32000)
    for (let i = 0; i < sound.length; i += 2) sound.writeInt16LE(Math.round(Math.sin(i / 25) * 3000), i)
    const choices = automaticChoices()
    const best = candidates(rankModels(cloud, choices.language === "auto" ? systemLanguage() : choices.language))
    const answers = await Promise.all(best.map(model => this.desk.transcribe(model, pcmWave(sound), { language: "auto", second: "", terms: [] }, AbortSignal.timeout(10000)).then(() => true, () => false)))
    const local = localModelFor(choices.language)
    const model = best.find((_model, index) => answers[index]) ?? (localSupported && modelInstalled(local.id) ? `@local/${local.id}` : undefined)
    if (!model) throw new Error("noModels")
    const settings = await this.save({ ...choices, model, automatic: `on5:${[...new Set(cloud.map(item => item.providerID))].sort().join(",")}` })
    const preview = previewModel(settings, gpuPreviewReady(settings))
    return { model: modelLabel(model), preview: preview ? modelLabel(preview) : "" }
  }
  /** Downloads a local model. Progress is part of the state. */
  async install(model: string) {
    const id = localID(model)
    if (!isLocal(model) || !localModels.some(item => item.id === id)) throw new Error("failed")
    this.installing?.abort()
    const controller = this.installing = new AbortController(), { name, bytes } = localModels.find(item => item.id === id)!
    this.download = { id: model, label: name, received: 0, total: bytes }
    try { await installLocal(id, accelerator(this.settings.acceleration), controller.signal, progress => { this.download = { id: model, ...progress }; this.changed() }) }
    catch (error) { if (!controller.signal.aborted) throw error; return false }
    finally { if (this.installing === controller) { this.installing = undefined; this.download = undefined; this.changed() } }
    return true
  }
  stopInstall() { this.installing?.abort() }
  close() { clearInterval(this.watch); this.installing?.abort(); this.voice.close(); this.changed() }
}

/** Runs one request of the window. */
export async function answer(voice: DesktopVoice, action: string, input: { since?: number; shortcut?: string; model?: string; language?: string; ids?: string[]; change?: Partial<Settings> }, signal: AbortSignal): Promise<Record<string, unknown>> {
  switch (action) {
    case "wait": return { state: await voice.wait(input.since ?? 0, signal) }
    case "start": await voice.load(); voice.start(input.shortcut); break
    case "retry": await voice.load(); voice.retry(); break
    case "test": await voice.load(); voice.test(); break
    case "state": break
    case "stop": voice.stop(); break
    case "cancel": voice.cancel(); break
    case "discard": voice.discard(); break
    case "taken": voice.taken(); break
    case "settings": return { settings: input.change ? await voice.save(input.change) : await voice.load() }
    case "options": await voice.load(); return { options: await voice.options(input.language ?? "en") }
    case "corrections": return { ratings: voice.corrections(input.ids ?? []) }
    case "automatic": return { chosen: await voice.automatic(), settings: await voice.load() }
    case "install": return { installed: await voice.install(input.model ?? "") }
    case "stopInstall": voice.stopInstall(); break
    default: throw new Error("failed")
  }
  return { state: voice.state() }
}

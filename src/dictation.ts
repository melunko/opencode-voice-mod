import { pcmWave } from "./audio.ts"
import type { CloudModel } from "./cloud.ts"
import { accelerator, engineInstalled, enginePack, installLocal, localSupported, modelInstalled } from "./local.ts"
import type { Progress } from "./download.ts"
import { byRating, correctionRating, rating } from "./ranking.ts"
import { listMicrophones, recorderProblem } from "./recorder.ts"
import { automaticChoices, candidates, isAutomatic, isLocal, languages, localID, localModelFor, localModels, modelLabel, normalizeSettings, previewModel, rankModels, systemLanguage, tinyFor, type Settings } from "./settings.ts"
import { readyPreview, VoiceController, type VoiceState } from "./voice.ts"

/** What one open folder offers: its accounts and the settings that all folders share. */
export interface Desk {
  storage: { get(key: string): Promise<unknown>; set(key: string, value: never): Promise<unknown> }
  models(fresh?: boolean): Promise<CloudModel[]>
  transcribe(model: string, wav: Buffer, settings: Pick<Settings, "language" | "second" | "terms">, signal: AbortSignal): Promise<string>
  refine(text: string, settings: Settings, signal: AbortSignal): Promise<string>
}
export interface DeskState extends VoiceState {
  revision: number
  notices: { id: number; key: string; variant: string; detail?: string }[]
  download?: Progress & { id: string }
}

/** A window that asks for no news for this long is gone, and nobody would see the microphone open. */
const lease = 15_000

/** Dictation for the windows of the app. There is one microphone, so all open folders share one of these. */
export class Dictation {
  private settings = normalizeSettings({})
  private desk: Desk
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
    this.voice = new VoiceController({
      settings: () => this.settings,
      transcribe: (...args) => this.desk.transcribe(...args),
      refine: (...args) => this.desk.refine(...args),
      notify: (key, variant = "info", detail) => {
        this.notices = [...this.notices, { id: this.revision + 1, key, variant, ...(detail ? { detail } : {}) }].slice(-5)
        this.changed()
      },
    }, recorder)
    this.voice.on("state", () => this.changed())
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
    const { state } = this.voice
    return { ...state, levels: state.levels.map(level => Math.round(level * 1000) / 1000), model: state.model && modelLabel(state.model), outcome: state.phase === "idle" ? state.outcome : "", revision: this.revision, notices: this.notices, ...(this.download ? { download: this.download } : {}) }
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
  start(options: { test?: boolean; key?: string } = {}) {
    const problem = recorderProblem()
    if (problem) throw new Error(problem)
    this.seen = Date.now()
    this.voice.start({ ...options, key: options.key?.toLowerCase().replaceAll(" ", "") })
  }
  stop() { this.voice.stop() }
  cancel() { this.voice.cancel() }
  retry() { this.seen = Date.now(); this.voice.retry() }
  discard() { this.voice.discard() }
  taken() { this.voice.taken() }

  async load(): Promise<Settings> {
    const saved = await this.desk.storage.get("desktop")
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
      ...localSupported ? localModels.filter(model => model.family !== "tiny" || model === tinyFor(spoken) || isLocal(settings.model) && localID(settings.model) === model.id || localID(settings.preview) === model.id).map(({ id, name, bytes }) => ({ id: `@local/${id}`, name, provider: "", available: true, reason: "", chat: false, bytes: modelInstalled(id) && engineInstalled(id, accelerator(settings.acceleration)) ? 0 : bytes + enginePack(id, accelerator(settings.acceleration)).bytes })) : [],
      ...cloud.map(({ id, name, providerID, available, reason, chat }) => ({ id, name, provider: providerID, available, reason: reason ?? "", chat, bytes: 0 })),
    ].sort((a, b) => order(a.id, b.id)).map(model => ({ ...model, rating: rating(model.id, spoken) ?? null }))
    const preview = previewModel(settings, readyPreview(settings))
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
    const local = [localModelFor(choices.language), tinyFor(choices.language)].find(model => localSupported && model && modelInstalled(model.id))
    const model = best.find((_model, index) => answers[index]) ?? (local && `@local/${local.id}`)
    if (!model) throw new Error("noModels")
    const settings = await this.save({ ...choices, model, automatic: `on5:${[...new Set(cloud.map(item => item.providerID))].sort().join(",")}` })
    const preview = previewModel(settings, readyPreview(settings))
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
export async function answer(voice: Dictation, action: string, input: { since?: number; shortcut?: string; model?: string; language?: string; ids?: string[]; change?: Partial<Settings> }, signal: AbortSignal): Promise<Record<string, unknown>> {
  switch (action) {
    case "wait": return { state: await voice.wait(input.since ?? 0, signal) }
    case "start": await voice.load(); voice.start({ key: input.shortcut }); break
    case "retry": await voice.load(); voice.retry(); break
    case "test": await voice.load(); voice.start({ test: true }); break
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

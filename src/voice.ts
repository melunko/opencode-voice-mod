import { EventEmitter } from "node:events"
import { BYTES_PER_SECOND, SpeechTrack, pcmWave, splitAudio, type Phrase } from "./audio.ts"
import { LocalEngine, accelerator, engineInstalled, localSupported, modelInstalled } from "./local.ts"
import { appendTranscript, PromptDraft, supportsInlinePreview, type PromptEditor } from "./prompt.ts"
import { Recorder, type CaptureEvents } from "./recorder.ts"
import { holdKey, isLocal, localID, normalizeSettings, previewModel, type Settings } from "./settings.ts"
import { joinOverlap, normalizeTranscript } from "./transcript.ts"

export interface VoiceState {
  phase: "idle" | "recording" | "transcribing" | "polishing"
  levels: number[]; seconds: number; loading: boolean; recovery: string
  /** Seconds of speech that no model turned into text. They stay in memory for another try. */
  waiting: number
  /** The model at work now, and whether it writes a preview. */
  model: string; preview: boolean; test: boolean
}
type Variant = "info" | "success" | "warning" | "error"
export interface VoiceHost {
  settings(): Settings
  target(): { editor: PromptEditor; route: string } | undefined
  route(): string
  transcribe(model: string, wav: Buffer, settings: Settings, signal: AbortSignal): Promise<string>
  refine(text: string, settings: Settings, signal: AbortSignal): Promise<string>
  submit(editor: PromptEditor): void
  /** Dictionary keys or plain provider messages. */
  notify(message: string, variant?: Variant, detail?: string): void
}
interface Capture {
  settings: Settings; test: boolean; track: SpeechTrack; target?: { editor: PromptEditor; route: string }; draft?: PromptDraft
  final: AbortController; live: AbortController
  previewModel?: string; phrases: { text: string; order: number }[]; order: number; liveBusy: boolean; liveAt: number; failures: number
  ending: boolean; send: boolean; released: boolean; bar: number; again: boolean
}
const idle = { phase: "idle", levels: [] as number[], seconds: 0, loading: false, model: "", preview: false, test: false } satisfies Partial<VoiceState>
export const gpuPreviewReady = (settings: Settings) => localSupported && accelerator(settings.acceleration) === "cuda" && modelInstalled("parakeet-tdt-v3") && engineInstalled("parakeet-tdt-v3", "cuda")

export class VoiceController extends EventEmitter {
  state: VoiceState = { ...idle, recovery: "", waiting: 0 }
  private capture?: Capture
  /** Recordings that no model turned into text yet, oldest first. */
  private failed: Capture[] = []
  /** The waiting text is only the preview of the kept recording. */
  private rough = false
  private disposed = false
  private readonly lifetime = new AbortController()
  constructor(private readonly host: VoiceHost, private readonly recorder: Pick<Recorder, "prepare" | "start" | "stop" | "close"> = new Recorder(), private readonly engines = { final: new LocalEngine(), preview: new LocalEngine() }) { super() }

  get targetEditor() { return this.capture?.target?.editor }
  private update(value: Partial<VoiceState>) { this.state = { ...this.state, ...value }; if (!this.disposed) this.emit("state", this.state) }

  /** Loads local models ahead of time. The microphone stays closed. */
  warmup() {
    if (this.disposed || this.capture) return
    this.recorder.prepare()
    const settings = normalizeSettings(this.host.settings())
    const preview = previewModel(settings, gpuPreviewReady(settings))
    if (!isLocal(settings.model)) this.engines.final.close()
    if (!preview || !isLocal(preview) || preview === settings.model) this.engines.preview.close()
    for (const model of new Set([settings.model, preview])) if (model && isLocal(model)) void this.ready(model, settings, this.lifetime.signal).catch(() => {})
  }
  private engine(model: string, settings: Settings) { return model === settings.model ? this.engines.final : this.engines.preview }
  private ready(model: string, settings: Settings, signal: AbortSignal) { return this.engine(model, settings).ready(localID(model), accelerator(settings.acceleration), settings.language, signal) }

  toggle(options: { test?: boolean; keyboard?: boolean } = {}) {
    if (this.state.phase === "recording") {
      // The key press that started the recording repeats until it is released.
      if (options.keyboard && (this.capture!.settings.recordingMode === "hold" || !this.capture!.released)) return
      return this.stop()
    }
    if (this.state.phase !== "idle") return
    if (this.state.recovery && !this.rough) return this.host.notify("recoveryFirst", "warning")
    const settings = normalizeSettings(this.host.settings())
    // A click has no key to hold; other systems do not report key releases.
    if (settings.recordingMode === "hold" && (!options.keyboard || process.platform !== "win32")) settings.recordingMode = "toggle"
    const test = !!options.test
    const target = this.host.target()
    if (!test && !target) return this.host.notify("focusInput", "warning")
    const watchesKey = !!options.keyboard && process.platform === "win32"
    const capture: Capture = {
      settings, test, track: new SpeechTrack(settings.threshold), target: test ? undefined : target,
      draft: !test && target && supportsInlinePreview(target.editor) ? new PromptDraft(target.editor) : undefined,
      final: new AbortController(), live: new AbortController(),
      previewModel: test ? undefined : previewModel(settings, gpuPreviewReady(settings)),
      phrases: [], order: 0, liveBusy: false, liveAt: 0, failures: 0, ending: false, send: false, released: !watchesKey, bar: -1, again: false,
    }
    const events: CaptureEvents = {
      audio: chunk => this.audio(capture, chunk),
      released: () => { capture.released = true; if (settings.recordingMode === "hold") this.stop() },
      closed: error => void this.finish(capture, error),
    }
    try { this.recorder.start({ microphone: settings.microphone, key: watchesKey ? holdKey(settings.shortcut) ?? 0 : 0 }, events) }
    catch (error) { return this.host.notify(message(error), "error") }
    this.capture = capture
    this.update({ ...idle, phase: "recording", levels: [], model: capture.previewModel ?? settings.model, preview: !!capture.previewModel, test })
    const local = test ? [] : [...new Set([settings.model, capture.previewModel])].filter((model): model is string => !!model && isLocal(model))
    if (local.length) {
      this.update({ loading: true })
      void Promise.allSettled(local.map(model => this.ready(model, settings, capture.final.signal))).then(() => { if (this.capture === capture) this.update({ loading: false }) })
    }
  }
  /** send: also submits the message, when the user chose that for Enter. */
  stop(send = false) {
    const capture = this.capture
    if (!capture || capture.ending) return
    capture.ending = true
    capture.send = send
    this.recorder.stop()
  }
  cancel(reason?: string) {
    const capture = this.capture
    if (!capture) return
    this.capture = undefined
    capture.final.abort(); capture.live.abort()
    this.update({ ...idle })
    if (capture.again) return this.keep(capture) // gives up waiting, not the recording
    capture.draft?.rollback()
    this.recorder.stop()
    // Finished speaking: Esc stops the wait for the text, and may have been meant for the agent.
    if (capture.ending && !capture.test && capture.track.recording().length >= BYTES_PER_SECOND / 5) {
      capture.draft = undefined
      this.keep(capture)
      this.host.notify("cancelKept")
    }
    if (reason) this.host.notify(reason, "warning")
    this.recorder.prepare()
  }
  private audio(capture: Capture, chunk: Buffer) {
    if (this.capture !== capture) return
    const { track, settings } = capture
    for (const phrase of track.push(chunk)) this.preview(capture, phrase)
    // One bar is a tenth of a second, so the wave shows the last few words and not just the current sound.
    const levels = [...this.state.levels]
    const bar = Math.floor(track.seconds * 10)
    if (bar === capture.bar) levels.push(Math.max(levels.pop() ?? 0, track.level))
    else levels.push(track.level)
    capture.bar = bar
    this.update({ levels: levels.slice(-36), seconds: track.seconds })
    if (capture.ending) return
    if (capture.test ? track.seconds >= 5 : settings.recordingMode === "silence" && (track.spoke ? track.silence * 1000 >= settings.silenceMs : track.seconds >= 15)) return this.stop()
    // The next preview starts as soon as the last one is back, so a faster model means a livelier text.
    const pause = capture.previewModel && isLocal(capture.previewModel) ? 0.2 : 0.5
    if (capture.previewModel && !capture.liveBusy && track.seconds - capture.liveAt >= pause) { const phrase = track.current(); if (phrase) this.preview(capture, phrase) }
  }
  private preview(capture: Capture, phrase: Phrase) {
    const model = capture.previewModel
    if (!model || capture.ending || capture.failures > 1) return
    const order = ++capture.order
    if (!phrase.done) { capture.liveBusy = true; capture.liveAt = capture.track.seconds }
    void this.transcribe(model, phrase.pcm, capture.settings, capture.live.signal).then(text => {
      if (this.capture !== capture || capture.ending) return
      capture.failures = 0
      if ((capture.phrases[phrase.index]?.order ?? 0) > order) return // a newer, longer version is already shown
      capture.phrases[phrase.index] = { text, order }
      if (this.sameInput(capture)) capture.draft?.preview(this.previewText(capture))
    }, error => {
      // Say it once and stop asking: a missing credit or permission will not fix itself within one recording.
      if (this.capture === capture && !capture.live.signal.aborted && ++capture.failures === 2) this.host.notify("previewFailed", "warning", message(error))
    }).finally(() => { if (!phrase.done) capture.liveBusy = false })
  }
  private previewText(capture: Capture) { return Array.from(capture.phrases, phrase => phrase?.text ?? "").filter(Boolean).join(" ") }
  private sameInput(capture: Capture) {
    const current = this.host.target()
    return !!capture.target && current?.editor === capture.target.editor && current.route === capture.target.route
  }
  private async finish(capture: Capture, error?: string) {
    if (this.capture !== capture) return
    capture.ending = true
    capture.live.abort()
    this.recorder.prepare()
    const { settings, track, final: { signal } } = capture
    const stale = () => this.capture !== capture || signal.aborted // given up, and perhaps already tried again
    const pcm = track.recording()
    const heard = !capture.test && pcm.length >= BYTES_PER_SECOND / 5
    let written = false
    try {
      if (error && !heard) throw new Error(error)
      if (capture.test) return this.host.notify(track.spoke ? "testHeard" : "testSilent", track.spoke ? "success" : "warning")
      if (!heard) { capture.draft?.rollback(); return this.host.notify("noSpeech", "warning") }
      if (error) this.host.notify(error, "warning") // the microphone gave up, but what it caught is worth the text
      this.update({ phase: "transcribing", levels: [], model: settings.model, preview: false })
      let text = await this.transcribe(settings.model, pcm, settings, signal)
      if (stale()) return
      if (!text) {
        // Nothing from two models is silence. Nothing from one, after a voice was heard, may be its mistake.
        const agreed = capture.previewModel && capture.failures < 2 && !this.previewText(capture)
        if (capture.again || (track.spoke && !agreed)) throw new Error("emptyAnswer")
        capture.draft?.rollback(); return this.host.notify("noSpeech", "warning")
      }
      if (settings.refine) {
        if (this.sameInput(capture)) capture.draft?.preview(text)
        this.update({ phase: "polishing", model: settings.refine })
        text = await this.host.refine(text, settings, signal)
          .catch(problem => { if (!stale()) this.host.notify("refineFailed", "warning", message(problem)); return text })
        if (stale()) return
      }
      written = this.sameInput(capture) && (capture.draft ? capture.draft.commit(text) : appendTranscript(capture.target!.editor, text))
      if (!written) { capture.draft?.rollback(); this.wait(text, false); this.host.notify("inputChanged", "warning") }
    } catch (problem) {
      if (stale()) return
      // Never lose what was said: the preview stays in the field and the recording in memory.
      const preview = this.previewText(capture)
      const kept = !!preview && this.sameInput(capture) && !!capture.draft?.preview(preview)
      if (!kept) { capture.draft?.rollback(); capture.draft = undefined; if (preview) this.wait(preview, true) }
      if (!heard) return this.host.notify(message(problem), "error")
      this.keep(capture)
      this.host.notify(kept ? "finalFailedKept" : "finalFailed", "error", message(problem))
    } finally {
      if (!stale()) { this.capture = undefined; this.update({ ...idle }) }
      if (written && capture.send) this.host.submit(capture.target!.editor)
    }
  }
  private async transcribe(model: string, pcm: Buffer, settings: Settings, signal: AbortSignal): Promise<string> {
    if (isLocal(model)) await this.ready(model, settings, signal)
    const parts = splitAudio(pcm)
    const texts: string[] = []
    const failed = new AbortController()
    let next = 0
    // Minutes of a long recording are transcribed side by side; a local engine takes one at a time.
    await Promise.all(Array.from({ length: isLocal(model) ? 1 : 4 }, async () => {
      for (let index = next++; index < parts.length; index = next++) {
        const bounded = AbortSignal.any([signal, failed.signal, AbortSignal.timeout(90000)])
        const wav = pcmWave(parts[index]!)
        texts[index] = isLocal(model) ? await this.engine(model, settings).transcribe(wav, settings.language, bounded) : await this.host.transcribe(model, wav, settings, bounded)
      }
    })).catch(error => { failed.abort(); throw error }) // the other parts would be paid for and thrown away
    return texts.map(normalizeTranscript).reduce(joinOverlap, "")
  }
  insertRecovery() {
    const target = this.host.target()
    if (!target || !this.state.recovery || !appendTranscript(target.editor, this.state.recovery)) return false
    this.rough = false
    this.update({ recovery: "" })
    return true
  }
  discard() { this.rough = false; this.failed = []; this.update({ recovery: "", waiting: 0 }) }
  /** Keeps a text that has no place to go. A finished one is never replaced, only added to. */
  private wait(text: string, rough: boolean) {
    const finished = this.rough ? "" : this.state.recovery
    if (rough && finished) return
    this.rough = rough
    this.update({ recovery: finished ? `${finished} ${text}` : text })
  }
  /** One key for whatever waits: a finished text goes in, a recording without one is tried again. */
  bringBack() {
    if (this.state.recovery && !this.rough) return this.insertRecovery()
    this.retry()
    return true
  }
  private keep(capture: Capture) { this.failed.push(capture); this.count() }
  private count() { this.update({ waiting: this.failed.reduce((sum, capture) => sum + capture.track.seconds, 0) }) }
  /** Sends the oldest kept recording again, to the models chosen now. One that fails again goes to the end of the line. */
  retry() {
    if (this.capture) return
    const capture = this.failed.shift()
    if (!capture) return
    this.count()
    if (this.rough) { this.rough = false; this.update({ recovery: "" }) } // its preview, which the better text replaces
    capture.settings = normalizeSettings(this.host.settings())
    capture.final = new AbortController()
    capture.again = true
    capture.send = false // whatever is in the field now was not meant to be sent
    if (!this.sameInput(capture)) { capture.target = this.host.target(); capture.draft = undefined }
    this.capture = capture
    void this.finish(capture)
  }
  /** Leaving the message ends the dictation. The text then waits in /voice instead of landing in another message. */
  routeChanged() {
    const capture = this.capture
    if (!capture?.target || this.host.route() === capture.target.route) return
    capture.draft?.rollback()
    this.stop()
  }
  close() {
    this.disposed = true
    this.lifetime.abort()
    const capture = this.capture; this.capture = undefined; this.failed = []
    capture?.final.abort(); capture?.live.abort(); capture?.draft?.rollback()
    this.recorder.close(); this.engines.final.close(); this.engines.preview.close(); this.removeAllListeners()
  }
}
/** OpenCode's client throws plain objects, so this cannot rely on instanceof Error. */
export function message(error: unknown): string {
  const text = (error as { message?: unknown } | undefined)?.message
  return typeof text === "string" && text ? text : "failed"
}

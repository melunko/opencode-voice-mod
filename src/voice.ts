import { EventEmitter } from "node:events"
import { BYTES_PER_SECOND, SpeechTrack, pcmWave, splitAudio, type Phrase } from "./audio.ts"
import { LocalEngine, accelerator, engineInstalled, localSupported, modelInstalled } from "./local.ts"
import { Recorder, type CaptureEvents } from "./recorder.ts"
import { holdKey, isLocal, localID, normalizeSettings, parakeetKnows, previewModel, tinyFor, type Settings } from "./settings.ts"
import { joinOverlap, normalizeTranscript } from "./transcript.ts"

export interface VoiceState {
  phase: "idle" | "recording" | "transcribing" | "polishing"
  levels: number[]; seconds: number; loading: boolean
  /** The live preview, and after the dictation the text for the message. */
  text: string
  /** "ready": the text wants to go into the message. "failed": only the preview is there, and the recording is kept. */
  outcome: "" | "ready" | "failed"
  /** Seconds of speech that no model turned into text. They stay in memory for another try. */
  waiting: number
  /** The model at work now, and whether it writes a preview. */
  model: string; preview: boolean
}
type Variant = "info" | "success" | "warning" | "error"
export interface VoiceHost {
  settings(): Settings
  transcribe(model: string, wav: Buffer, settings: Settings, signal: AbortSignal): Promise<string>
  refine(text: string, settings: Settings, signal: AbortSignal): Promise<string>
  /** Keys of the window's texts or plain provider messages. */
  notify(message: string, variant?: Variant, detail?: string): void
}
interface Capture {
  settings: Settings; test: boolean; track: SpeechTrack
  final: AbortController; live: AbortController
  previewModel?: string; phrases: { text: string; order: number }[]; order: number; liveBusy: boolean; liveAt: number; failures: number
  ending: boolean; released: boolean; bar: number; again: boolean
}
const idle = { phase: "idle", levels: [] as number[], seconds: 0, loading: false, model: "", preview: false } satisfies Partial<VoiceState>
/** The downloaded model that the automatic preview can use at no cost: Parakeet on a graphics card, TinyASR without one. */
export function readyPreview(settings: Settings): string | undefined {
  if (!localSupported) return
  const acceleration = accelerator(settings.acceleration)
  // With a local final model on the card, that one is loaded already and fast enough for both.
  if (acceleration === "cuda" && isLocal(settings.model)) return
  const id = acceleration === "cuda" ? parakeetKnows(settings.language) ? "parakeet-tdt-v3" : undefined : tinyFor(settings.language)?.id
  return id && modelInstalled(id) && engineInstalled(id, acceleration) ? `@local/${id}` : undefined
}

export class VoiceController extends EventEmitter {
  state: VoiceState = { ...idle, text: "", outcome: "", waiting: 0 }
  private capture?: Capture
  /** Recordings that no model turned into text yet, oldest first. */
  private failed: Capture[] = []
  private disposed = false
  private readonly lifetime = new AbortController()
  constructor(private readonly host: VoiceHost, private readonly recorder: Pick<Recorder, "prepare" | "start" | "stop" | "close"> = new Recorder(), private readonly engines = { final: new LocalEngine(), preview: new LocalEngine() }) { super() }

  private update(value: Partial<VoiceState>) { this.state = { ...this.state, ...value }; if (!this.disposed) this.emit("state", this.state) }

  /** Loads local models ahead of time. The microphone stays closed. */
  warmup() {
    if (this.disposed || this.capture) return
    this.recorder.prepare()
    const settings = normalizeSettings(this.host.settings())
    const preview = previewModel(settings, readyPreview(settings))
    if (!isLocal(settings.model)) this.engines.final.close()
    if (!preview || !isLocal(preview) || preview === settings.model) this.engines.preview.close()
    for (const model of new Set([settings.model, preview])) if (model && isLocal(model)) void this.ready(model, settings, this.lifetime.signal).catch(() => {})
  }
  private engine(model: string, settings: Settings) { return model === settings.model ? this.engines.final : this.engines.preview }
  private ready(model: string, settings: Settings, signal: AbortSignal) { return this.engine(model, settings).ready(localID(model), accelerator(settings.acceleration), settings.language, signal) }

  /** key: the shortcut that was pressed, such as "alt+v", for the mode that records while it is held. */
  start(options: { test?: boolean; key?: string } = {}) {
    if (this.state.phase !== "idle") return
    const settings = normalizeSettings(this.host.settings()), test = !!options.test
    // A click has no key to hold; other systems do not report key releases.
    const key = process.platform === "win32" ? holdKey(options.key ?? "") ?? 0 : 0
    if (settings.recordingMode === "hold" && !key) settings.recordingMode = "toggle"
    const capture: Capture = {
      settings, test, track: new SpeechTrack(settings.threshold),
      final: new AbortController(), live: new AbortController(),
      previewModel: test ? undefined : previewModel(settings, readyPreview(settings)),
      phrases: [], order: 0, liveBusy: false, liveAt: 0, failures: 0, ending: false, released: !key, bar: -1, again: false,
    }
    const events: CaptureEvents = {
      audio: chunk => this.audio(capture, chunk),
      released: () => { capture.released = true; if (settings.recordingMode === "hold") this.stop() },
      closed: error => void this.finish(capture, error),
    }
    try { this.recorder.start({ microphone: settings.microphone, key }, events) }
    catch (error) { return this.host.notify(message(error), "error") }
    this.capture = capture
    this.update({ ...idle, phase: "recording", levels: [], text: "", outcome: "", model: capture.previewModel ?? settings.model, preview: !!capture.previewModel })
    const local = test ? [] : [...new Set([settings.model, capture.previewModel])].filter((model): model is string => !!model && isLocal(model))
    if (local.length) {
      this.update({ loading: true })
      void Promise.allSettled(local.map(model => this.ready(model, settings, capture.final.signal))).then(() => { if (this.capture === capture) this.update({ loading: false }) })
    }
  }
  stop() {
    const capture = this.capture
    if (!capture || capture.ending) return
    capture.ending = true
    this.recorder.stop()
  }
  cancel() {
    const capture = this.capture
    if (!capture) return
    this.capture = undefined
    capture.final.abort(); capture.live.abort()
    if (!capture.again) this.recorder.stop()
    // Finished speaking: Esc stops the wait for the text, not what was said. Giving up another try keeps the recording too.
    const kept = capture.again || capture.ending && !capture.test && capture.track.recording().length >= BYTES_PER_SECOND / 5
    if (kept) this.failed.push(capture)
    this.update({ ...idle, text: "", outcome: kept ? "failed" : "", waiting: this.kept() })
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
      this.update({ text: this.previewText(capture) })
    }, error => {
      // Say it once and stop asking: a missing credit or permission will not fix itself within one recording.
      if (this.capture === capture && !capture.live.signal.aborted && ++capture.failures === 2) this.host.notify("previewFailed", "warning", message(error))
    }).finally(() => { if (!phrase.done) capture.liveBusy = false })
  }
  private previewText(capture: Capture) { return Array.from(capture.phrases, phrase => phrase?.text ?? "").filter(Boolean).join(" ") }
  private async finish(capture: Capture, error?: string) {
    if (this.capture !== capture) return
    capture.ending = true
    capture.live.abort()
    this.recorder.prepare()
    const { settings, track, final: { signal } } = capture
    const stale = () => this.capture !== capture || signal.aborted // given up, and perhaps already tried again
    const pcm = track.recording()
    const heard = !capture.test && pcm.length >= BYTES_PER_SECOND / 5
    try {
      if (error && !heard) throw new Error(error)
      if (capture.test) return this.host.notify(track.spoke ? "testHeard" : "testSilent", track.spoke ? "success" : "warning")
      if (!heard) { this.update({ text: "" }); return this.host.notify("noSpeech", "warning") }
      if (error) this.host.notify(error, "warning") // the microphone gave up, but what it caught is worth the text
      this.update({ phase: "transcribing", levels: [], model: settings.model, preview: false })
      let text = await this.transcribe(settings.model, pcm, settings, signal)
      if (stale()) return
      if (!text) {
        // Nothing from two models is silence. Nothing from one, after a voice was heard, may be its mistake.
        const agreed = capture.previewModel && capture.failures < 2 && !this.previewText(capture)
        if (capture.again || (track.spoke && !agreed)) throw new Error("emptyAnswer")
        this.update({ text: "" })
        return this.host.notify("noSpeech", "warning")
      }
      if (settings.refine) {
        this.update({ phase: "polishing", text, model: settings.refine })
        text = await this.host.refine(text, settings, signal)
          .catch(problem => { if (!stale()) this.host.notify("refineFailed", "warning", message(problem)); return text })
        if (stale()) return
      }
      this.update({ text, outcome: "ready" })
    } catch (problem) {
      if (stale()) return
      if (!heard) return this.host.notify(message(problem), "error")
      // Never lose what was said: the preview stays to read and the recording in memory.
      this.failed.push(capture)
      this.update({ text: this.previewText(capture), outcome: "failed", waiting: this.kept() })
      this.host.notify("finalFailed", "error", message(problem))
    } finally {
      if (!stale()) { this.capture = undefined; this.update({ ...idle }) }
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
  /** The window has the text now. */
  taken() { this.update({ text: "", outcome: "" }) }
  discard() { this.failed = []; this.update({ text: "", outcome: "", waiting: 0 }) }
  private kept() { return this.failed.reduce((sum, capture) => sum + capture.track.seconds, 0) }
  /** Sends the oldest kept recording again, to the models chosen now. One that fails again goes to the end of the line. */
  retry() {
    if (this.capture) return
    const capture = this.failed.shift()
    if (!capture) return
    capture.settings = normalizeSettings(this.host.settings())
    capture.final = new AbortController()
    capture.again = true
    this.update({ text: "", outcome: "", waiting: this.kept() })
    this.capture = capture
    void this.finish(capture)
  }
  close() {
    this.disposed = true
    this.lifetime.abort()
    const capture = this.capture; this.capture = undefined; this.failed = []
    capture?.final.abort(); capture?.live.abort()
    this.recorder.close(); this.engines.final.close(); this.engines.preview.close(); this.removeAllListeners()
  }
}
/** OpenCode's client throws plain objects, so this cannot rely on instanceof Error. */
export function message(error: unknown): string {
  const text = (error as { message?: unknown } | undefined)?.message
  return typeof text === "string" && text ? text : "failed"
}

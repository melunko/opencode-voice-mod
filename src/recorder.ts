import { spawn, type ChildProcess } from "node:child_process"
import { existsSync } from "node:fs"
import path from "node:path"
import { Worker } from "node:worker_threads"
import type { MicEvent, MicRequest } from "./windows-mic.ts"

/** Tests set this to a command that plays a recording instead of opening the microphone: raw 16 kHz mono PCM on stdout. */
const custom = process.env.OPENCODE_VOICE_RECORDER?.split(" ")
const windows = process.platform === "win32" && !custom
/** Raw 16 kHz mono PCM on stdout; the first tool found on PATH is used. */
const unixTools: [string, string[]][] = process.platform === "darwin"
  ? [["sox", ["-q", "-d", "-t", "raw", "-b", "16", "-e", "signed-integer", "-r", "16000", "-c", "1", "-"]], ["ffmpeg", ["-loglevel", "error", "-f", "avfoundation", "-i", ":default", "-f", "s16le", "-ar", "16000", "-ac", "1", "-"]]]
  : [["parec", ["--format=s16le", "--rate=16000", "--channels=1", "--latency-msec=50"]], ["arecord", ["-q", "-t", "raw", "-f", "S16_LE", "-r", "16000", "-c", "1"]], ["ffmpeg", ["-loglevel", "error", "-f", "pulse", "-i", "default", "-f", "s16le", "-ar", "16000", "-ac", "1", "-"]]]
function recordingTool(): [string, string[]] | undefined {
  if (custom) return [custom[0]!, custom.slice(1)]
  const folders = (process.env.PATH ?? "").split(path.delimiter)
  return unixTools.find(([name]) => folders.some(folder => existsSync(path.join(folder, name))))
}
/** A dictionary key when recording is impossible here. */
export function recorderProblem(): "recorderMissing" | undefined {
  return windows || recordingTool() ? undefined : "recorderMissing"
}
export function listMicrophones(): Promise<string[]> {
  if (!windows) return Promise.resolve([])
  const worker = openWorker()
  return new Promise<string[]>((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error("microphone-missing")), 5000)
    worker.on("message", (event: MicEvent) => { if (event.type === "devices") { clearTimeout(timer); resolve(event.names) } })
    worker.on("error", error => { clearTimeout(timer); reject(error) })
    ask(worker, { type: "devices" })
  }).finally(() => ask(worker, { type: "exit" }))
}
export interface CaptureEvents { audio(chunk: Buffer): void; released(): void; closed(error?: string): void }

const openWorker = () => new Worker(new URL("./windows-mic.ts", import.meta.url))
const ask = (worker: Worker, request: MicRequest) => worker.postMessage(request)

/** One recording at a time. On Windows a worker waits ready with the microphone closed, so speech is caught at once. */
export class Recorder {
  private worker?: Worker
  private listeners = new Map<number, CaptureEvents>()
  private last = 0
  private active?: ChildProcess
  private stopped?: ChildProcess
  prepare() {
    if (!windows || this.worker) return
    const worker = openWorker()
    worker.unref()
    const lost = (error?: string) => {
      if (this.worker !== worker) return
      this.worker = undefined
      const waiting = [...this.listeners.values()]
      this.listeners.clear()
      for (const events of waiting) events.closed(error ?? "Microphone stopped")
    }
    worker.on("message", (event: MicEvent) => {
      const events = event.type === "devices" ? undefined : this.listeners.get(event.id)
      if (!events) return
      if (event.type === "audio") events.audio(Buffer.from(event.pcm.buffer, event.pcm.byteOffset, event.pcm.byteLength))
      else if (event.type === "released") events.released()
      else if (event.type === "closed") { this.listeners.delete(event.id); events.closed(event.error) }
    })
    worker.on("error", error => lost(error.message))
    worker.on("exit", () => lost())
    this.worker = worker
  }
  start(options: { microphone: string; key: number }, events: CaptureEvents) {
    if (windows) {
      this.prepare()
      const id = ++this.last
      this.listeners.set(id, events)
      return ask(this.worker!, { type: "start", id, ...options })
    }
    const tool = recordingTool()
    if (!tool) throw new Error("recorderMissing")
    const child = spawn(tool[0], tool[1], { stdio: ["ignore", "pipe", "pipe"], windowsHide: true })
    this.active = child
    let problem = ""
    child.stdout.on("data", (chunk: Buffer) => events.audio(chunk))
    child.stderr.on("data", (data: Buffer) => { for (const line of data.toString("utf8").split(/\r?\n/)) if (line.trim()) problem = line.trim().slice(0, 160) })
    child.once("spawn", () => events.released()) // no key to watch here
    child.once("error", error => { problem = error.message })
    child.once("close", code => {
      if (this.active === child) this.active = undefined
      // Asked to stop, ffmpeg reports 255 and others print a farewell.
      events.closed(code && this.stopped !== child ? problem || `Microphone stopped (${code})` : undefined)
    })
  }
  /** Asks for the last buffered audio; "closed" follows. */
  stop(): void {
    if (windows) { if (this.worker) ask(this.worker, { type: "stop" }); return }
    this.stopped = this.active
    this.active?.kill("SIGINT")
  }
  close() {
    const worker = this.worker
    this.worker = undefined
    this.listeners.clear()
    if (worker) ask(worker, { type: "exit" }) // closes the microphone first
    this.active?.kill()
    this.active = undefined
  }
}

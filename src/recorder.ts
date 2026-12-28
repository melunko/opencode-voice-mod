import { spawn, execFile, type ChildProcess } from "node:child_process"
import { existsSync } from "node:fs"
import path from "node:path"
import { pluginRoot } from "./paths.ts"

/** Tests point this at a program that plays a recording instead of opening the microphone. */
export const helper = process.env.OPENCODE_VOICE_HELPER || path.join(pluginRoot, "native", "VoiceHelper.exe")
/** Raw 16 kHz mono PCM on stdout; the first tool found on PATH is used. */
const unixTools: [string, string[]][] = process.platform === "darwin"
  ? [["sox", ["-q", "-d", "-t", "raw", "-b", "16", "-e", "signed-integer", "-r", "16000", "-c", "1", "-"]], ["ffmpeg", ["-loglevel", "error", "-f", "avfoundation", "-i", ":default", "-f", "s16le", "-ar", "16000", "-ac", "1", "-"]]]
  : [["parec", ["--format=s16le", "--rate=16000", "--channels=1", "--latency-msec=50"]], ["arecord", ["-q", "-t", "raw", "-f", "S16_LE", "-r", "16000", "-c", "1"]], ["ffmpeg", ["-loglevel", "error", "-f", "pulse", "-i", "default", "-f", "s16le", "-ar", "16000", "-ac", "1", "-"]]]
function unixTool() {
  const folders = (process.env.PATH ?? "").split(path.delimiter)
  return unixTools.find(([name]) => folders.some(folder => existsSync(path.join(folder, name))))
}
/** A dictionary key when recording is impossible here. */
export function recorderProblem(): "helperMissing" | "recorderMissing" | undefined {
  if (process.platform === "win32") return existsSync(helper) ? undefined : "helperMissing"
  return unixTool() ? undefined : "recorderMissing"
}
export function listMicrophones(): Promise<string[]> {
  if (process.platform !== "win32") return Promise.resolve([])
  return new Promise((resolve, reject) => execFile(helper, ["devices"], { windowsHide: true, timeout: 5000 }, (error, output) => error ? reject(error) : resolve(output.split(/\r?\n/).filter(Boolean))))
}
export interface CaptureEvents { audio(chunk: Buffer): void; released(): void; closed(error?: string): void }

/** One recording at a time. On Windows a helper waits ready with the microphone closed, so speech is caught at once. */
export class Recorder {
  private standby?: ChildProcess
  private active?: ChildProcess
  private stopped?: ChildProcess
  prepare() {
    if (process.platform !== "win32" || this.standby || !existsSync(helper)) return
    const child = spawn(helper, ["capture"], { windowsHide: true, stdio: "pipe" })
    child.on("error", () => {}); child.stdin.on("error", () => {})
    child.once("close", () => { if (this.standby === child) this.standby = undefined })
    this.standby = child
  }
  start(options: { microphone: string; key: number }, events: CaptureEvents) {
    let child: ChildProcess
    if (process.platform === "win32") {
      this.prepare()
      if (!this.standby) throw new Error("helperMissing")
      child = this.standby
      this.standby = undefined
      child.stdin!.write(`start\t${options.key}\t${options.microphone}\n`)
    } else {
      const tool = unixTool()
      if (!tool) throw new Error("recorderMissing")
      child = spawn(tool[0], tool[1], { stdio: ["ignore", "pipe", "pipe"] })
    }
    this.active = child
    let problem = ""
    child.stdout!.on("data", (chunk: Buffer) => events.audio(chunk))
    child.stderr!.on("data", (data: Buffer) => {
      for (const line of data.toString("utf8").split(/\r?\n/)) {
        if (line === "released") events.released()
        else if (line.startsWith("error\t")) problem = line.slice(6)
        else if (process.platform !== "win32" && line.trim()) problem = line.trim().slice(0, 160)
      }
    })
    child.once("error", error => { problem = error.message })
    child.once("close", code => { if (this.active === child) this.active = undefined; 
      // Asked to stop, ffmpeg reports 255 and others print a farewell; only the Windows helper's code means something then.
      const asked = process.platform !== "win32" && this.stopped === child
      events.closed(code && !asked ? problem || `Microphone stopped (${code})` : undefined)
    })
  }
  /** Asks for the last buffered audio; "closed" follows. */
  stop() {
    const child = this.active
    if (process.platform === "win32") child?.stdin!.write("stop\n")
    else { this.stopped = child; child?.kill("SIGINT") }
  }
  close() { this.standby?.kill(); this.active?.kill(); this.standby = this.active = undefined }
}

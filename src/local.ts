import { spawn, type ChildProcess } from "node:child_process"
import { createServer } from "node:net"
import { existsSync, statSync } from "node:fs"
import { mkdir, readdir, rename, writeFile, rm } from "node:fs/promises"
import path from "node:path"
import { WAVE_HEADER } from "./audio.ts"
import { engineRoot, modelRoot } from "./paths.ts"
import { localModels, systemLanguage, type LocalFamily } from "./settings.ts"
import { TinyEngine } from "./tiny.ts"
import { download, hashFile, type Progress } from "./download.ts"

/** The engines below are Windows builds. Other systems use cloud models. */
export const localSupported = process.platform === "win32" && process.arch === "x64"
export type Accelerator = "cpu" | "cuda"
const nvidia = existsSync(path.join(process.env.SystemRoot || "C:\\Windows", "System32", "nvidia-smi.exe"))
export function accelerator(choice: "auto" | Accelerator): Accelerator { return choice === "auto" ? nvidia ? "cuda" : "cpu" : choice }

const release = "b5454"
export const parakeetRelease = "v0.2.0"
export const engines = {
  cpu: { file: "whisper-bin-x64.zip", bytes: 8928640, sha256: "6ba69e3482d7826214f90a6a9c84ca07782aec1e1d0c6a7c30c994fd5d816ccb" },
  cuda: { file: "whisper-bin-win-cuda-12.4.0-x64.zip", bytes: 684913404, sha256: "afef0b881c500958921c3f5523b50e59ee2ec9b6f5cbd25b324c51ed308a957a" },
}
export const parakeetEngines = {
  cpu: { file: "nemo-speech-0.2.0-windows-x86_64-cpu.zip", bytes: 5528418, sha256: "82c80451086e86194aba9af19f800da77cd66d1c28d993d0efceffd6cdb49bb8" },
  cuda: { file: "nemo-speech-0.2.0-windows-x86_64-cuda.zip", bytes: 102183465, sha256: "9ffe5e842c39a7d3211f3b2c3b3aa1bca8c0b2455d96d961ed5f22ec5108f98d" },
}
// TinyASR runs inside OpenCode, on the processor. Speech is found by Silero VAD.
const tinyCommit = "c2e03f26442ab2e4b9e14c3919a85eede2f86d84", tinyModels = "0b8ad96c026b90e3d47e20fa2b3d7b0c87a68239"
export const tinyEngine = [
  { file: `tinyasr-${tinyCommit.slice(0, 7)}.wasm`, bytes: 935138, sha256: "a129bb4e1eb5beabd3bdf544fc0491c7d3231d2f01aad5d1273eeb960dc4923f", url: `https://raw.githubusercontent.com/dkaraush/tinyasr/${tinyCommit}/web/tinyasr-mt-relaxed.wasm` },
  { file: `silero-vad-${tinyModels.slice(0, 7)}.onnx.gz`, bytes: 1936861, sha256: "4f4fd094f7d05a852d037c5c190c91fd2c0b87047f4f788da63ad7322e7fbc13", url: `https://huggingface.co/TelegramMessenger/TinyASR/resolve/${tinyModels}/models/silero_vad.onnx.gz` },
] as const
export function enginePack(modelID: string, acceleration: Accelerator): { bytes: number } {
  if (localModels.find(model => model.id === modelID)?.family === "tiny") return { bytes: tinyEngine[0].bytes + tinyEngine[1].bytes }
  return localModels.find(model => model.id === modelID)?.family === "parakeet" ? parakeetEngines[acceleration] : engines[acceleration]
}
export function engineArguments(model: string, port: number, acceleration: Accelerator, language: string) {
  const args = ["--host", "127.0.0.1", "--port", String(port), "--model", model, "--language", language, "--threads", "8"]
  // b5454 enables flash attention by default, but repeated CUDA inference can
  // terminate with illegal memory access. Keep CUDA, without that unstable path.
  args.push(acceleration === "cuda" ? "--no-flash-attn" : "--no-gpu")
  return args
}
// Parakeet TDT v3 has no language prompt. Device is selected here; mixed Polish
// and English is detected by the model, not by the Whisper language lock.
export function parakeetArguments(model: string, port: number, acceleration: Accelerator) {
  return ["serve", "--host", "127.0.0.1", "--port", String(port), "--asr-model", model, "--device", acceleration === "cuda" ? "cuda:0" : "cpu", "--no-ui", "--read-timeout", "120", "--write-timeout", "120"]
}
export function modelInstalled(id: string) {
  const model = localModels.find(m => m.id === id)
  if (!model) return false
  try { return statSync(path.join(modelRoot, model.file)).size === model.bytes && existsSync(path.join(modelRoot, model.file + ".verified")) } catch { return false }
}
export function engineInstalled(id: string, acceleration: Accelerator) {
  const family = localModels.find(model => model.id === id)?.family
  // A download gets its name only after its checksum was right.
  if (family === "tiny") return tinyEngine.every(({ file, bytes }) => statSync(path.join(engineRoot, file), { throwIfNoEntry: false })?.size === bytes)
  return existsSync(path.join(engineRoot, `${family === "parakeet" ? parakeetRelease : release}-${acceleration}`, ".verified"))
}
/** A file untouched since its checksum was verified needs no new one, which saves most of the start-up time. */
function unchanged(file: string) {
  try { return statSync(file).mtimeMs <= statSync(file + ".verified").mtimeMs } catch { return false }
}
async function findExecutable(directory: string, names: string[]): Promise<string | undefined> {
  for (const entry of await readdir(directory, { withFileTypes: true })) {
    const file = path.join(directory, entry.name)
    if (entry.isFile() && names.includes(entry.name)) return file
    if (entry.isDirectory()) { const found = await findExecutable(file, names); if (found) return found }
  }
}
async function installEngine(input: { release: string; acceleration: Accelerator; engine: { file: string; bytes: number; sha256: string }; url: string; label: string; executables: string[]; missing: string; extractError: string; signal: AbortSignal; progress: (value: Progress) => void }) {
  const directory = path.join(engineRoot, `${input.release}-${input.acceleration}`)
  if (existsSync(path.join(directory, ".verified"))) return
  const archive = path.join(engineRoot, `${input.release}-${input.engine.file}`)
  await download({ ...input.engine, url: input.url, file: archive, label: input.label, signal: input.signal, progress: input.progress })
  const staged = directory + `.${process.pid}.staging`
  await mkdir(staged, { recursive: true })
  try {
    await new Promise<void>((resolve, reject) => {
      // Windows' own tar reads zip archives, many times faster than Expand-Archive.
      const child = spawn(path.join(process.env.SystemRoot || "C:\\Windows", "System32", "tar.exe"), ["-xf", archive, "-C", staged], { windowsHide: true, stdio: "ignore", signal: input.signal })
      child.on("error", reject); child.on("exit", code => code === 0 ? resolve() : reject(new Error(input.extractError)))
    })
    if (!await findExecutable(staged, input.executables)) throw new Error(input.missing)
    await writeFile(path.join(staged, ".verified"), input.engine.sha256)
    if (existsSync(path.join(directory, ".verified"))) await rm(staged, { recursive: true, force: true }) // another server was faster and may be using it
    else {
      await rm(directory, { recursive: true, force: true }) // without its marker it is what a crash left
      await rename(staged, directory)
    }
    await rm(archive, { force: true })
  } catch (error) { await rm(staged, { recursive: true, force: true }); throw error }
}
export async function installLocal(id: string, acceleration: Accelerator, signal: AbortSignal, progress: (value: Progress) => void) {
  const model = localModels.find(m => m.id === id)
  if (!model) throw new Error("Unknown local model")
  if (model.family === "tiny") {
    for (const part of tinyEngine) await download({ ...part, file: path.join(engineRoot, part.file), label: model.name, signal, progress })
  } else if (model.family === "parakeet") {
    const engine = parakeetEngines[acceleration]
    await installEngine({ release: parakeetRelease, acceleration, engine, url: `https://github.com/NVIDIA/NeMo-Speech.cpp/releases/download/${parakeetRelease}/${engine.file}`, label: "Parakeet engine", executables: ["nemo-speech.exe"], missing: "The downloaded package does not contain nemo-speech.exe", extractError: "Could not extract the Parakeet engine", signal, progress })
  } else {
    const engine = engines[acceleration]
    await installEngine({ release, acceleration, engine, url: `https://github.com/ggml-org/whisper.cpp/releases/download/${release}/${engine.file}`, label: "Whisper engine", executables: ["whisper-server.exe", "server.exe"], missing: "The downloaded package does not contain whisper-server.exe", extractError: "Could not extract the Whisper engine", signal, progress })
  }
  // Fixed commits: a file replaced later would only fail its checksum.
  const url = model.family === "tiny"
    ? `https://huggingface.co/TelegramMessenger/TinyASR/resolve/${tinyModels}/models/${model.file.slice("tinyasr-".length)}`
    : model.family === "parakeet"
    ? `https://huggingface.co/nvidia/parakeet-tdt-0.6b-v3/resolve/541d1f99c6b0c3cd0b11a95167540bb8edefd82b/${model.file}`
    : `https://huggingface.co/ggerganov/whisper.cpp/resolve/5359861c739e955e79d9a303bcbc70fb988958b1/${model.file}`
  await download({ url, file: path.join(modelRoot, model.file), sha256: model.sha256, bytes: model.bytes, label: model.name, signal, progress })
  signal.throwIfAborted()
  await writeFile(path.join(modelRoot, model.file + ".verified"), model.sha256)
}
async function freePort() {
  return new Promise<number>((resolve, reject) => {
    const server = createServer(); server.on("error", reject)
    server.listen(0, "127.0.0.1", () => { const port = (server.address() as { port: number }).port; server.close(() => resolve(port)) })
  })
}
function engineName(family: LocalFamily) { return family === "parakeet" ? "Parakeet" : "Whisper" }
export class LocalEngine {
  private child?: ChildProcess
  private tiny?: TinyEngine
  private signature = ""
  private baseURL = ""
  private startup?: Promise<void>
  private controller?: AbortController
  private family: LocalFamily = "whisper"
  async ready(id: string, acceleration: Accelerator, language: string, signal: AbortSignal) {
    const family = localModels.find(model => model.id === id)?.family ?? "whisper"
    // Language does not change the Parakeet process. Avoid reloading it on a Whisper-only setting.
    const signature = family === "tiny" ? id : family === "parakeet" ? `${id}/${acceleration}` : `${id}/${acceleration}/${language}`
    signal.throwIfAborted()
    if (this.signature !== signature || !this.startup) {
      this.close()
      this.signature = signature
      this.controller = new AbortController()
      const startup = this.start(id, acceleration, language, this.controller.signal)
      this.startup = startup
      // Publish the promise before hashing/launching, so preload and Alt+V share it.
      void startup.catch(() => { if (this.startup === startup) this.close() })
    }
    let abort: () => void = () => {}
    try {
      await Promise.race([this.startup, new Promise<never>((_resolve, reject) => {
        abort = () => reject(signal.reason)
        signal.addEventListener("abort", abort, { once: true })
      })])
      signal.throwIfAborted()
    } finally { signal.removeEventListener("abort", abort) }
  }
  private async verify(file: string, sha256: string, signal: AbortSignal) {
    if (unchanged(file)) return
    if (await hashFile(file, signal) !== sha256) {
      for (const damaged of [file, file + ".verified"]) await rm(damaged, { force: true })
      throw new Error("localCorrupted")
    }
    await writeFile(file + ".verified", sha256)
  }
  private async start(id: string, acceleration: Accelerator, language: string, signal: AbortSignal) {
    const model = localModels.find(m => m.id === id)
    this.family = model?.family ?? "whisper"
    if (!model || !modelInstalled(id)) throw new Error("localMissing")
    const file = path.join(modelRoot, model.file)
    if (this.family === "tiny") {
      if (!engineInstalled(id, acceleration)) throw new Error("localMissing")
      await this.verify(file, model.sha256, signal)
      signal.throwIfAborted()
      const tiny = this.tiny = new TinyEngine({ engine: path.join(engineRoot, tinyEngine[0].file), vad: path.join(engineRoot, tinyEngine[1].file), model: file }, () => { if (this.tiny === tiny) this.close() })
      await tiny.started
      return
    }
    const releaseName = this.family === "parakeet" ? parakeetRelease : release
    const executable = await findExecutable(path.join(engineRoot, `${releaseName}-${acceleration}`), this.family === "parakeet" ? ["nemo-speech.exe"] : ["whisper-server.exe", "server.exe"]).catch(() => undefined)
    if (!executable) throw new Error("localMissing")
    await this.verify(file, model.sha256, signal)
    const port = await freePort()
    signal.throwIfAborted()
    this.baseURL = `http://127.0.0.1:${port}`
    const args = this.family === "parakeet"
      ? parakeetArguments(path.join(modelRoot, model.file), port, acceleration)
      : engineArguments(path.join(modelRoot, model.file), port, acceleration, language)
    const stderr: Buffer[] = []
    const child = spawn(executable, args, { cwd: path.dirname(executable), windowsHide: true, stdio: ["ignore", "ignore", "pipe"] })
    child.stderr?.on("data", (chunk: Buffer) => {
      stderr.push(Buffer.from(chunk))
      let total = stderr.reduce((sum, part) => sum + part.length, 0)
      while (total > 4096 && stderr.length > 1) total -= stderr.shift()!.length
    })
    this.child = child
    let exitError: Error | undefined
    const stopped = (code: number | null) => {
      const detail = Buffer.concat(stderr).toString("utf8").trim().split(/\r?\n/).filter(Boolean).slice(-3).join(" ")
      return new Error(`The ${engineName(this.family)} engine stopped (${code}).${detail ? ` ${detail}` : ""} Try the other choice in Settings › Voice › Local models run on.`)
    }
    child.on("error", error => { exitError = error })
    child.on("exit", code => { exitError = stopped(code); if (this.child === child) this.close() })
    const deadline = Date.now() + (this.family === "parakeet" ? 120000 : 90000)
    while (Date.now() < deadline) {
      if (exitError) throw exitError
      try { signal.throwIfAborted() } catch (error) { if (exitError) throw exitError; throw error }
      const response = await fetch(this.baseURL + (this.family === "parakeet" ? "/ready" : "/"), { signal: AbortSignal.any([signal, AbortSignal.timeout(1000)]) }).catch(() => undefined)
      if (exitError) throw exitError
      if (this.family === "parakeet") {
        if (response?.ok) {
          const body = await response.json().catch(() => undefined) as { ready?: boolean; status?: string } | undefined
          if (body?.ready === true || body?.status === "ok") return
        }
      } else if (response?.ok && (await response.text()).includes("Whisper.cpp Server")) return
      await new Promise(resolve => setTimeout(resolve, 100))
    }
    throw new Error(this.family === "parakeet" ? "Parakeet did not start within 120 seconds" : "Whisper did not start within 90 seconds")
  }
  async transcribe(bytes: Buffer, language: string, signal: AbortSignal): Promise<string> {
    if (this.tiny) {
      const spoken = language === "auto" ? systemLanguage() : language
      if (!localModels.find(model => model.id === this.signature)?.languages?.includes(spoken)) throw new Error("localLanguage")
      let abort: () => void = () => {}
      const given = new Promise<never>((_resolve, reject) => { abort = () => reject(signal.reason); signal.addEventListener("abort", abort, { once: true }) })
      try { return await Promise.race([this.tiny.transcribe(bytes.subarray(WAVE_HEADER), spoken), given]) } finally { signal.removeEventListener("abort", abort) }
    }
    if (!this.child) throw new Error("The local engine is not running")
    const form = new FormData()
    if (this.family === "parakeet") {
      // Do not send a language lock. Parakeet TDT v3 auto-detects Polish and English in one utterance.
      form.append("model", "default"); form.append("response_format", "json")
      form.append("file", new Blob([new Uint8Array(bytes)]), "dictation.wav")
      const response = await fetch(this.baseURL + "/v1/audio/transcriptions", { method: "POST", body: form, signal })
      if (!response.ok) throw new Error(`Local transcription: HTTP ${response.status} ${(await response.text().catch(() => "")).slice(0, 180)}`.trim())
      const result = await response.json() as { text?: string }
      return result.text ?? ""
    }
    form.append("response_format", "json"); form.append("language", language)
    form.append("file", new Blob([new Uint8Array(bytes)]), "dictation.wav")
    const response = await fetch(this.baseURL + "/inference", { method: "POST", body: form, signal })
    if (!response.ok) throw new Error(`Local transcription: HTTP ${response.status}`)
    const result = await response.json() as { text?: string; transcription?: { text: string }[] }
    return (result.text ?? result.transcription?.map(p => p.text).join(" ") ?? "").replace(/\[.*?\]/g, "").trim()
  }
  close() { this.controller?.abort(); this.controller = undefined; this.tiny?.close(); this.tiny = undefined; const child = this.child; this.child = undefined; child?.kill(); this.signature = ""; this.startup = undefined; this.baseURL = ""; this.family = "whisper" }
}

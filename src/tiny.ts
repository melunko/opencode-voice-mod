import { availableParallelism } from "node:os"
import { Worker } from "node:worker_threads"
import type { TinyAnswer, TinyFiles, TinyRequest } from "./tiny-worker.ts"

/** One TinyASR model in memory. A decode that has begun cannot be stopped, so a cancelled one is only no longer waited for. */
export class TinyEngine {
  private readonly worker: Worker
  private readonly waiting = new Map<number, { resolve(text: string): void; reject(error: Error): void }>()
  private last = 0
  readonly started: Promise<unknown>
  constructor(files: Omit<TinyFiles, "threads">, stopped: () => void) {
    // Four threads keep up with speech; more would only take them from the rest of the computer.
    this.worker = new Worker(new URL("./tiny-worker.ts", import.meta.url), { workerData: { files: { ...files, threads: Math.max(1, Math.min(4, availableParallelism() >> 1)) } } })
    this.started = new Promise<string>((resolve, reject) => this.waiting.set(0, { resolve, reject }))
    const end = (error: Error) => { for (const { reject } of this.waiting.values()) reject(error); this.waiting.clear(); stopped() }
    this.worker.on("message", ({ id, text, error }: TinyAnswer) => {
      const request = this.waiting.get(id)
      this.waiting.delete(id)
      if (error) request?.reject(new Error(error)); else request?.resolve(text ?? "")
    })
    this.worker.on("error", error => end(error instanceof Error ? error : new Error(String(error))))
    this.worker.on("exit", () => end(new Error("TinyASR stopped")))
    this.worker.unref()
  }
  transcribe(pcm: Uint8Array, language: string): Promise<string> {
    const id = ++this.last
    return new Promise((resolve, reject) => { this.waiting.set(id, { resolve, reject }); this.worker.postMessage({ id, pcm, language } satisfies TinyRequest) })
  }
  close() { void this.worker.terminate() }
}

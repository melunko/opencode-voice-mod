// TinyASR by Telegram, as WebAssembly inside OpenCode: no program to start and none for an antivirus to take away.
// Runs as a worker, because a decode takes a moment. It starts helpers from this same file, which share its memory.
import { readFileSync } from "node:fs"
import { parentPort, Worker, workerData } from "node:worker_threads"
import { gunzipSync } from "node:zlib"

export interface TinyFiles { engine: string; vad: string; model: string; threads: number }
export type TinyRequest = { id: number; pcm: Uint8Array; language: string }
export type TinyAnswer = { id: number; text?: string; error?: string }
interface Helper { module: WebAssembly.Module; memory: WebAssembly.Memory; steps: Int32Array; stack: number; tls: number }
type Engine = Record<string, (...args: number[]) => number> & { __stack_pointer: WebAssembly.Global; __tls_size: WebAssembly.Global }

const now = () => performance.now() / 1000
/** What `steps` holds: which step it is, its number of tasks, the next task, helpers that are done, and what to call. */
const STEP = 0, COUNT = 1, NEXT = 2, DONE = 3, TASK = 4, CONTEXT = 5
const SPIN = 2000 // looks before sleeping, because the next step usually comes within microseconds
const STACK = 1 << 20, MESSAGE = 512

const start = (module: WebAssembly.Module, memory: WebAssembly.Memory, parallel: (count: number, task: number, context: number) => void) =>
  new WebAssembly.Instance(module, { env: { memory, now, parallel_for: parallel } }).exports as unknown as Engine
function share(engine: Engine, steps: Int32Array) {
  const count = steps[COUNT]!, task = steps[TASK]!, context = steps[CONTEXT]!
  for (let index; (index = Atomics.add(steps, NEXT, 1)) < count;) engine.tinyasr_web_task!(task, context, index)
}

function help({ module, memory, steps, stack, tls }: Helper) {
  const engine = start(module, memory, () => { throw new Error("nested step") })
  engine.__stack_pointer.value = stack
  engine.__wasm_init_tls!(tls)
  parentPort!.postMessage("up")
  for (let seen = 0; ;) {
    for (let look = 0; Atomics.load(steps, STEP) === seen; look++) if (look > SPIN) Atomics.wait(steps, STEP, seen)
    seen = Atomics.load(steps, STEP)
    share(engine, steps)
    Atomics.add(steps, DONE, 1)
    Atomics.notify(steps, DONE)
  }
}

async function serve(files: TinyFiles) {
  const module = new WebAssembly.Module(readFileSync(files.engine))
  const memory = new WebAssembly.Memory({ initial: 1024, maximum: 16384, shared: true })
  const steps = new Int32Array(new SharedArrayBuffer(64)), helpers = files.threads - 1
  const engine = start(module, memory, (count, task, context) => {
    steps[COUNT] = count; steps[TASK] = task; steps[CONTEXT] = context
    Atomics.store(steps, NEXT, 0); Atomics.store(steps, DONE, 0)
    Atomics.add(steps, STEP, 1); Atomics.notify(steps, STEP)
    share(engine, steps)
    for (let look = 0, done; (done = Atomics.load(steps, DONE)) < helpers; look++) if (look > SPIN) Atomics.wait(steps, DONE, done, 1)
  })
  const bytes = () => new Uint8Array(memory.buffer)
  const put = (data: Uint8Array) => { const at = engine.tinyasr_alloc!(data.length); bytes().set(data, at); return at }
  const read = (at: number) => { const all = bytes(); return Buffer.from(all.slice(at, all.indexOf(0, at))).toString("utf8") }
  await Promise.all(Array.from({ length: helpers }, () => new Promise<void>((resolve, reject) => {
    const data: Helper = { module, memory, steps, stack: engine.tinyasr_alloc!(STACK) + STACK, tls: engine.tinyasr_alloc!(engine.__tls_size.value as number) }
    const worker = new Worker(new URL(import.meta.url), { workerData: { helper: data } })
    worker.once("message", () => resolve()); worker.once("error", reject)
  })))
  const problem = engine.tinyasr_alloc!(MESSAGE)
  const fail = () => { throw new Error(read(problem) || "TinyASR could not start") }
  const [model, vad] = [files.model, files.vad].map(file => gunzipSync(readFileSync(file))) as [Buffer, Buffer]
  bytes()[problem] = 0
  const modelAt = put(model), vadAt = put(vad)
  const models = engine.tinyasr_load!(modelAt, model.length, vadAt, vad.length, problem, MESSAGE) || fail()
  engine.tinyasr_dealloc!(modelAt, model.length); engine.tinyasr_dealloc!(vadAt, vad.length)
  engine.tinyasr_set_parallel_for!(models, engine.tinyasr_web_parallel_for!(), 0, files.threads)

  function transcribe(pcm: Uint8Array, language: string): string {
    const samples = new DataView(pcm.buffer, pcm.byteOffset, pcm.byteLength), count = pcm.byteLength >> 1
    const code = Buffer.from(`${language}\0`), codeAt = put(code)
    bytes()[problem] = 0
    const file = engine.tinyasr_file_new!(models, codeAt, 4, problem, MESSAGE)
    engine.tinyasr_dealloc!(codeAt, code.length)
    if (!file) fail()
    const at = engine.tinyasr_alloc!(count * 4), sound = new Float32Array(memory.buffer, at, count)
    for (let index = 0; index < count; index++) sound[index] = samples.getInt16(index * 2, true) / 32768
    engine.tinyasr_file_push!(file, at, count)
    engine.tinyasr_dealloc!(at, count * 4)
    engine.tinyasr_file_finish!(file)
    const words: string[] = []
    for (let next; (next = engine.tinyasr_file_next!(file));) words.push(...(JSON.parse(read(next)) as { text: string }[]).map(word => word.text))
    engine.tinyasr_file_free!(file)
    return words.join(" ")
  }
  parentPort!.on("message", ({ id, pcm, language }: TinyRequest) => {
    let answer: TinyAnswer
    try { answer = { id, text: transcribe(pcm, language) } } catch (error) { answer = { id, error: error instanceof Error ? error.message : String(error) } }
    parentPort!.postMessage(answer)
  })
  parentPort!.postMessage({ id: 0 } satisfies TinyAnswer)
}

if (workerData.helper) help(workerData.helper as Helper)
else await serve(workerData.files as TinyFiles)

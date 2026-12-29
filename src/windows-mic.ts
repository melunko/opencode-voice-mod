// The microphone on Windows, read through the system's own winmm.dll. It keeps nothing and writes no files.
// Runs as a worker: opening a slow device, such as a Bluetooth headset, must not freeze the terminal.
import { parentPort } from "node:worker_threads"
import { dlopen, JSCallback, ptr, toArrayBuffer } from "bun:ffi"

export type MicRequest = { type: "devices" } | { type: "start"; id: number; microphone: string; key: number } | { type: "stop" } | { type: "exit" }
export type MicEvent = { type: "devices"; names: string[] } | { type: "audio"; id: number; pcm: Uint8Array } | { type: "released"; id: number } | { type: "closed"; id: number; error?: string }

const system = `${process.env.SystemRoot || "C:\\Windows"}\\System32\\`
const winmm = dlopen(`${system}winmm.dll`, {
  waveInGetNumDevs: { args: [], returns: "u32" }, waveInGetDevCapsW: { args: ["u64", "ptr", "u32"], returns: "u32" },
  waveInOpen: { args: ["ptr", "u32", "ptr", "u64", "u64", "u32"], returns: "u32" },
  waveInPrepareHeader: { args: ["u64", "ptr", "u32"], returns: "u32" }, waveInUnprepareHeader: { args: ["u64", "ptr", "u32"], returns: "u32" },
  waveInAddBuffer: { args: ["u64", "ptr", "u32"], returns: "u32" }, waveInStart: { args: ["u64"], returns: "u32" },
  waveInReset: { args: ["u64"], returns: "u32" }, waveInClose: { args: ["u64"], returns: "u32" },
}).symbols as Record<string, (...args: (number | bigint | null)[]) => number>
const user32 = dlopen(`${system}user32.dll`, { GetAsyncKeyState: { args: ["i32"], returns: "i16" } }).symbols
const send = (event: MicEvent) => parentPort!.postMessage(event)

const CAPS = 80, NAME = 8 // WAVEINCAPSW, and where its 32-character name starts
const HEADER = 48, RECORDED = 12, FLAGS = 24, DONE = 1 // WAVEHDR on 64-bit Windows
const BUFFERS = 20, BYTES = 1600 // 50 ms each

/** winmm cuts names at 31 characters; DirectSound knows the full ones. */
function devices(): string[] {
  const full: string[] = []
  try {
    const found = new JSCallback((_id, description) => {
      let name = ""
      for (let at = 0, code; (code = new Uint16Array(toArrayBuffer(description!, at, 2))[0]); at += 2) name += String.fromCharCode(code)
      full.push(name)
      return 1
    }, { args: ["ptr", "ptr", "ptr", "ptr"], returns: "i32" })
    dlopen(`${system}dsound.dll`, { DirectSoundCaptureEnumerateW: { args: ["ptr", "ptr"], returns: "i32" } }).symbols.DirectSoundCaptureEnumerateW!(found.ptr, null)
    found.close()
  } catch { /* the short names still work */ }
  return Array.from({ length: winmm.waveInGetNumDevs!() }, (_, index) => {
    const caps = Buffer.alloc(CAPS)
    winmm.waveInGetDevCapsW!(index, ptr(caps), CAPS)
    const short = caps.toString("utf16le", NAME, NAME + 64).split("\0")[0]!
    return full.find(name => short && name.startsWith(short)) ?? short
  })
}

let stop: (() => void) | undefined
function start(id: number, microphone: string, key: number) {
  const device = microphone ? devices().indexOf(microphone) : 0xffffffff // WAVE_MAPPER: the Windows default
  if (device < 0) throw new Error("microphone-missing")
  const format = Buffer.alloc(18) // WAVEFORMATEX: 16 kHz, 16-bit, mono PCM
  format.writeUInt16LE(1, 0); format.writeUInt16LE(1, 2); format.writeUInt32LE(16000, 4); format.writeUInt32LE(32000, 8); format.writeUInt16LE(2, 12); format.writeUInt16LE(16, 14)
  const opened = new BigUint64Array(1)
  const check = (result: number) => { if (result) throw new Error(`microphone-busy (${result})`) }
  check(winmm.waveInOpen!(ptr(opened), device, ptr(format), 0, 0, 0))
  const handle = opened[0]!
  // Windows writes here while recording, so the memory must stay in one place: headers first, then their audio.
  const memory = Buffer.from(new ArrayBuffer(BUFFERS * (HEADER + BYTES))), base = ptr(memory)
  const header = (index: number) => index * HEADER, data = (index: number) => BUFFERS * HEADER + index * BYTES
  for (let index = 0; index < BUFFERS; index++) {
    memory.writeBigUInt64LE(BigInt(base + data(index)), header(index)); memory.writeUInt32LE(BYTES, header(index) + 8)
    winmm.waveInPrepareHeader!(handle, base + header(index), HEADER); winmm.waveInAddBuffer!(handle, base + header(index), HEADER)
  }
  let next = 0, released = !key
  const drain = (again: boolean) => {
    for (let count = 0; count < BUFFERS; count++) {
      const at = header(next), flags = memory.readUInt32LE(at + FLAGS)
      if (!(flags & DONE)) break
      const recorded = memory.readUInt32LE(at + RECORDED)
      if (recorded) send({ type: "audio", id, pcm: Uint8Array.from(memory.subarray(data(next), data(next) + recorded)) })
      memory.writeUInt32LE(flags & ~DONE, at + FLAGS)
      if (again) winmm.waveInAddBuffer!(handle, base + at, HEADER)
      next = (next + 1) % BUFFERS
    }
  }
  const timer = setInterval(() => {
    drain(true)
    if (!released && !(user32.GetAsyncKeyState!(key) & 0x8000)) { released = true; send({ type: "released", id }) }
  }, 20)
  stop = () => {
    stop = undefined
    clearInterval(timer)
    winmm.waveInReset!(handle) // hands back the partly filled buffer, so the last word is not lost
    drain(false)
    for (let index = 0; index < BUFFERS; index++) winmm.waveInUnprepareHeader!(handle, base + header(index), HEADER)
    winmm.waveInClose!(handle)
    send({ type: "closed", id })
  }
  const started = winmm.waveInStart!(handle)
  if (started) {
    clearInterval(timer); stop = undefined
    winmm.waveInReset!(handle); winmm.waveInClose!(handle)
    check(started)
  }
}

parentPort!.on("message", (request: MicRequest) => {
  if (request.type === "devices") send({ type: "devices", names: devices() })
  else if (request.type === "start") {
    try { stop?.(); start(request.id, request.microphone, request.key) }
    catch (error) { send({ type: "closed", id: request.id, error: error instanceof Error ? error.message : String(error) }) }
  } else {
    stop?.()
    if (request.type === "exit") process.exit() // ends this worker only
  }
})

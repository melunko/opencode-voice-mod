import { createHash } from "node:crypto"
import { createReadStream, existsSync } from "node:fs"
import { mkdir, open, readdir, rename, rm, stat } from "node:fs/promises"
import path from "node:path"

export interface Progress { label: string; received: number; total: number }
export async function hashFile(file: string, signal?: AbortSignal): Promise<string> {
  const hash = createHash("sha256")
  for await (const chunk of createReadStream(file)) { signal?.throwIfAborted(); hash.update(chunk) }
  return hash.digest("hex")
}
const running = (pid: number) => { try { process.kill(pid, 0); return true } catch (error) { return (error as NodeJS.ErrnoException).code === "EPERM" } }
/** Closing the terminal cuts a download off and leaves up to three gigabytes behind. */
async function removeLeftovers(folder: string) {
  for (const name of await readdir(folder)) {
    const owner = /\.(\d+)(?:\.\d+)?\.(?:partial|staging)$/.exec(name)?.[1]
    if (owner && !running(Number(owner))) await rm(path.join(folder, name), { recursive: true, force: true }).catch(() => {})
  }
}
export async function download(input: { url: string; file: string; sha256: string; bytes: number; signal: AbortSignal; label: string; progress: (value: Progress) => void }) {
  input.signal.throwIfAborted()
  if (existsSync(input.file)) {
    if ((await stat(input.file)).size === input.bytes && await hashFile(input.file, input.signal) === input.sha256) { input.signal.throwIfAborted(); return }
    await rm(input.file)
  }
  await mkdir(path.dirname(input.file), { recursive: true })
  await removeLeftovers(path.dirname(input.file))
  const temporary = input.file + `.${process.pid}.${Date.now()}.partial`
  const handle = await open(temporary, "wx")
  try {
    const response = await fetch(input.url, { signal: input.signal })
    if (!response.ok || !response.body) throw new Error(`Download failed (HTTP ${response.status})`)
    const reader = response.body.getReader()
    const hash = createHash("sha256")
    let received = 0, reported = 0
    while (true) {
      const { value, done } = await reader.read()
      if (done) break
      received += value.byteLength
      if (received > input.bytes) { await reader.cancel(); throw new Error("The downloaded file is larger than expected") }
      hash.update(value)
      let offset = 0
      while (offset < value.byteLength) {
        const written = await handle.write(value, offset, value.byteLength - offset)
        if (!written.bytesWritten) throw new Error("Could not save the downloaded file")
        offset += written.bytesWritten
      }
      if (Date.now() - reported > 200) { reported = Date.now(); input.progress({ label: input.label, received, total: input.bytes }) }
    }
    if (received !== input.bytes || hash.digest("hex") !== input.sha256) throw new Error("The downloaded file failed SHA-256 verification")
    input.signal.throwIfAborted()
    await handle.close()
    await rename(temporary, input.file)
    input.progress({ label: input.label, received, total: input.bytes })
  } catch (error) { await handle.close().catch(() => {}); await rm(temporary, { force: true }); throw error }
}

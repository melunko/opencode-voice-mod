import test from "node:test"
import assert from "node:assert/strict"
import { createHash } from "node:crypto"
import { mkdtemp, readdir, readFile, rm, writeFile } from "node:fs/promises"
import { tmpdir } from "node:os"
import path from "node:path"
import { download } from "../src/download.ts"

const data = Buffer.from("model"), sha256 = createHash("sha256").update(data).digest("hex")
test("a damaged file is replaced and leftovers of dead downloads disappear", async context => {
  const folder = await mkdtemp(path.join(tmpdir(), "voice-mod-")), file = path.join(folder, "model.bin")
  context.after(() => rm(folder, { recursive: true, force: true }))
  context.mock.method(globalThis, "fetch", async () => new Response(data))
  await writeFile(file, "broken")
  for (const name of [`model.bin.${2 ** 30}.1.partial`, `engine.${2 ** 30}.staging`, `model.bin.${process.pid}.1.partial`, "notes.partial"]) await writeFile(path.join(folder, name), "x")
  await download({ url: "https://example.com/model.bin", file, sha256, bytes: data.length, signal: new AbortController().signal, label: "Model", progress() {} })
  assert.deepEqual(await readFile(file), data)
  assert.deepEqual((await readdir(folder)).sort(), ["model.bin", `model.bin.${process.pid}.1.partial`, "notes.partial"].sort())
})
test("a download with the wrong contents is refused and leaves nothing behind", async context => {
  const folder = await mkdtemp(path.join(tmpdir(), "voice-mod-")), file = path.join(folder, "model.bin")
  context.after(() => rm(folder, { recursive: true, force: true }))
  context.mock.method(globalThis, "fetch", async () => new Response("m0del"))
  await assert.rejects(download({ url: "https://example.com/model.bin", file, sha256, bytes: data.length, signal: new AbortController().signal, label: "Model", progress() {} }), /SHA-256/)
  assert.deepEqual(await readdir(folder), [])
})

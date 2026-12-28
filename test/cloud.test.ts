import test from "node:test"
import assert from "node:assert/strict"
import { modelsForProvider, transcribeCloud, type CloudModel } from "../src/cloud.ts"

const speech = (modelID: string) => ({ id: modelID, modelID, name: modelID, type: "transcription", enabled: true, capabilities: { input: ["audio"], output: ["text"] } })
const chat = (modelID: string, input: string[]) => ({ ...speech(modelID), type: "chat", capabilities: { input, output: ["text"] } })
test("OpenRouter is called directly, other catalog models go through OpenCode", () => {
  assert.equal(modelsForProvider({ id: "openrouter", name: "OpenRouter" }, [speech("openai/gpt-transcribe")], "key")[0]!.adapter, "json")
  assert.equal(modelsForProvider({ id: "google", name: "Google" }, [speech("gemini-3.5-transcribe")], "oauth")[0]!.adapter, "native")
})
test("only chat models that hear audio are offered", () => {
  const models = modelsForProvider({ id: "anthropic", name: "Anthropic" }, [chat("claude", ["text", "image"])], "oauth")
  assert.equal(models.length, 0)
  assert.ok(modelsForProvider({ id: "venice", name: "Venice" }, [chat("gemini", ["text", "audio"])], "key").some(model => model.chat && model.modelID === "gemini"))
})
test("missing keys and disabled providers are explained", () => {
  assert.equal(modelsForProvider({ id: "groq", name: "Groq" }, [], "oauth")[0]!.reason, "subscriptionNoAudio")
  assert.equal(modelsForProvider({ id: "groq", name: "Groq" }, [], undefined)[0]!.reason, "noKey")
  assert.equal(modelsForProvider({ id: "groq", name: "Groq", activation: "disabled" }, [], "key")[0]!.reason, "disabled")
})
async function request(provider: string, modelID: string, replies: Response[], terms: string[] = []) {
  const calls: { url: string; init: RequestInit }[] = []
  const original = globalThis.fetch
  globalThis.fetch = (async (url: string, init: RequestInit) => { calls.push({ url, init }); return replies.shift()! }) as typeof fetch
  const ctx = { integration: { connection: { active: async () => ({}), resolve: async () => ({ type: "key", key: "TEST" }) } }, provider: { get: async () => ({ data: { id: provider, name: provider } }) } }
  const model = modelsForProvider({ id: provider, name: provider }, [speech(modelID)], "key").find(item => item.modelID === modelID) as CloudModel
  try { return { calls, text: await transcribeCloud(ctx as never, model, { model: model.id, audio: "UklGRg==", language: "pl", second: "en", terms }, new AbortController().signal).catch(error => String(error)) } }
  finally { globalThis.fetch = original }
}
const ok = () => Response.json({ text: " cześć " })
test("each provider gets the request format it documents", async () => {
  const router = await request("openrouter", "openai/gpt-transcribe", [ok()], ["Supabase"])
  assert.equal(router.text, "cześć"); assert.equal(router.calls[0]!.url, "https://openrouter.ai/api/v1/audio/transcriptions")
  assert.deepEqual(JSON.parse(router.calls[0]!.init.body as string), { model: "openai/gpt-transcribe", input_audio: { data: "UklGRg==", format: "wav" }, language: "pl", keyterms: ["Supabase"] })
  const venice = await request("venice", "stt-xai-v1", [ok()]); assert.equal(venice.calls[0]!.url, "https://api.venice.ai/api/v1/audio/transcriptions")
  const zen = await request("opencode", "gpt-transcribe", [ok()], ["Supabase"]); assert.equal(zen.calls[0]!.url, "https://opencode.ai/inference/openai/v1/audio/transcriptions"); assert.equal((zen.calls[0]!.init.body as FormData).get("keywords[]"), "Supabase")
  const openai = await request("openai", "gpt-transcribe", [ok()]); assert.deepEqual((openai.calls[0]!.init.body as FormData).getAll("languages[]"), ["pl", "en"])
  const xai = await request("xai", "grok-voice-transcribe-2.0", [ok()]); assert.equal(xai.calls[0]!.url, "https://api.x.ai/v1/stt"); assert.equal([...(xai.calls[0]!.init.body as FormData).keys()].at(-1), "file")
})
test("a refused vocabulary is retried once without it, other errors are shown without secrets", async () => {
  const retried = await request("openrouter", "openai/gpt-transcribe", [new Response("{}", { status: 400 }), ok()], ["x"])
  assert.equal(retried.calls.length, 2); assert.equal(retried.text, "cześć"); assert.ok(!(retried.calls[1]!.init.body as string).includes("language"))
  const failed = await request("openrouter", "openai/gpt-transcribe", [Response.json({ error: { message: "Insufficient credits" } }, { status: 402 })])
  assert.equal(failed.calls.length, 1); assert.match(failed.text, /HTTP 402 · Insufficient credits/); assert.ok(!failed.text.includes("TEST"))
})

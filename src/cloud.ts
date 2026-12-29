import type { Plugin } from "@opencode/plugin"

/** json/form/xai are called directly; native goes through OpenCode's own transcription API. */
export type Adapter = "json" | "form" | "xai" | "native"
export interface CloudModel {
  id: string; providerID: string; integrationID: string; modelID: string; name: string
  adapter: Adapter; available: boolean; chat: boolean
  /** Why the model cannot be used: a key of the UI dictionary, so the reason is shown in the user's language. */
  reason: "" | "subscriptionNoAudio" | "noKey" | "disabled"
}
export interface TranscribeInput { model: string; audio: string; language: string; second?: string; terms?: string[] }

type Auth = "key" | "oauth" | undefined
type ModelLike = { id: string; modelID: string; name: string; type?: string; package?: string; enabled: boolean; capabilities: { input: readonly string[]; output: readonly string[] } }
type ProviderLike = { id: string; name: string; canonical?: string; integrationID?: string; activation?: string }

/** Speech models these providers serve but OpenCode's catalog does not list. */
const known: Record<string, { adapter: Adapter; oauth?: boolean; baseURL: string; models: string[] }> = {
  // The catalog lists these models. Only one of them can stream, which OpenCode's own transcription API asks for.
  opencode: { adapter: "form", oauth: true, baseURL: "https://opencode.ai/inference/openai/v1", models: [] },
  openai: { adapter: "form", oauth: true, baseURL: "https://api.openai.com/v1", models: ["gpt-transcribe"] },
  xai: { adapter: "xai", oauth: true, baseURL: "https://api.x.ai/v1", models: ["grok-voice-transcribe-2.0"] },
  groq: { adapter: "form", baseURL: "https://api.groq.com/openai/v1", models: ["whisper-large-v3-turbo", "whisper-large-v3"] },
  mistral: { adapter: "form", baseURL: "https://api.mistral.ai/v1", models: ["voxtral-mini-latest"] },
  venice: { adapter: "form", baseURL: "https://api.venice.ai/api/v1", models: ["nvidia/parakeet-tdt-0.6b-v3", "stt-xai-v1", "openai/whisper-large-v3", "elevenlabs/scribe-v2"] },
}
const openrouterURL = "https://openrouter.ai/api/v1"

export function modelsForProvider(provider: ProviderLike, models: readonly ModelLike[], auth: Auth): CloudModel[] {
  const family = provider.canonical || provider.id
  const integrationID = provider.integrationID || provider.id
  const direct = known[family]
  const reason = (adapter: Adapter): CloudModel["reason"] => provider.activation === "disabled" ? "disabled"
    : auth === "key" || adapter === "native" || (auth === "oauth" && direct?.oauth) ? "" : auth === "oauth" ? "subscriptionNoAudio" : "noKey"
  const make = (modelID: string, name: string, adapter: Adapter, chat = false): CloudModel => ({ id: `${provider.id}/${modelID}`, providerID: provider.id, integrationID, modelID, name, adapter, chat, reason: reason(adapter), available: !reason(adapter) })
  const result = (direct?.models ?? []).map(id => make(id, id.split("/").pop()!, direct!.adapter))
  for (const model of models) {
    if (!model.enabled || result.some(item => item.modelID === model.modelID)) continue
    if (model.type === "transcription") {
      // OpenCode 2.6 asks for a stream here and fails on OpenRouter's reply, so that gateway is called directly.
      result.push(make(model.modelID, model.name, family === "openrouter" ? "json" : direct?.adapter ?? "native"))
    } else if (model.capabilities.input.includes("audio") && model.capabilities.output.includes("text")) {
      result.push({ ...make(model.id, model.name, "native", true) })
    }
  }
  return result
}

export async function listCloudModels(ctx: Plugin.Context): Promise<CloudModel[]> {
  const [providers, speech, chat] = await Promise.all([ctx.provider.list(), ctx.model.list({ types: ["transcription"] }), ctx.model.list()])
  const models = [...speech.data, ...chat.data] as unknown as (ModelLike & { providerID: string })[]
  const lists = await Promise.all((providers.data as readonly ProviderLike[]).map(async provider => {
    const connection = await ctx.integration.connection.active(provider.integrationID || provider.id).catch(() => undefined)
    if (!connection) return []
    const method = connection.type === "env" ? "env" : connection.method
    return modelsForProvider(provider, models.filter(model => model.providerID === provider.id), method === "key" || method === "env" ? "key" : method === "oauth" ? "oauth" : undefined)
  }))
  return lists.flat()
}

function endpoint(fallback: string, custom?: unknown) {
  const url = new URL(typeof custom === "string" && custom ? custom : fallback)
  if (url.username || url.password) throw new Error("Audio endpoints with credentials in the URL are not supported")
  if (url.protocol !== "https:" && !["127.0.0.1", "localhost", "[::1]"].includes(url.hostname)) throw new Error("Audio endpoints must use HTTPS, except for local APIs")
  url.search = ""; url.hash = ""
  return url.href.replace(/\/$/, "")
}
/** OpenRouter rejects keyterms for models without vocabulary support. */
const keyterms = /^(elevenlabs|x-ai|deepgram|inworld|assemblyai|google\/gemini|openai\/(gpt|whisper-1$)|mistralai\/voxtral-\w+-transcribe|nvidia\/nemotron-3\.5-transcribe)/

export async function transcribeCloud(ctx: Plugin.Context, model: CloudModel, input: TranscribeInput, signal: AbortSignal): Promise<string> {
  if (!model.available) throw new Error(`${model.name}: ${model.reason}`)
  const language = input.language === "auto" ? undefined : input.language
  const second = language && input.second !== language ? input.second : undefined
  const terms = (input.terms ?? []).slice(0, 100)
  if (model.adapter === "native") {
    const result = await ctx.experimental.generate.transcription({
      model: { providerID: model.providerID, id: model.modelID }, language,
      audio: { data: input.audio, mime: "audio/wav", name: "dictation.wav" },
      ...(terms.length ? { prompt: terms.join(", ") } : {}),
    }, { signal })
    return result.text.trim()
  }
  const connection = await ctx.integration.connection.active(model.integrationID)
  const credential = connection && await ctx.integration.connection.resolve(connection)
  const token = credential?.type === "key" ? credential.key : credential?.type === "oauth" ? credential.access : undefined
  if (!token) throw new Error("The selected account has no usable credential. Check Settings › Providers.")
  const { data: provider } = await ctx.provider.get({ providerID: model.providerID })
  const family = provider.canonical || provider.id
  const baseURL = endpoint(known[family]?.baseURL ?? openrouterURL, provider.settings?.baseURL)
  const send = async (withTerms: boolean, language?: string) => {
    const headers: Record<string, string> = { ...provider.headers, Authorization: `Bearer ${token}` }
    let body: FormData | string
    let url = `${baseURL}/audio/transcriptions`
    if (model.adapter === "json") {
      headers["Content-Type"] = "application/json"
      body = JSON.stringify({ model: model.modelID, input_audio: { data: input.audio, format: "wav" }, language, ...(withTerms ? keyterms.test(model.modelID) ? { keyterms: terms } : { prompt: terms.join(", ") } : {}) })
    } else {
      body = new FormData()
      body.append("model", model.modelID)
      // Only this model takes several languages; the others follow the main one and keep foreign words by themselves.
      if (model.modelID === "gpt-transcribe") { for (const code of [language, language && second]) if (code) body.append("languages[]", code) }
      else if (language) body.append("language", language)
      if (model.adapter === "xai") { url = `${baseURL}/stt`; if (withTerms) for (const term of terms) body.append("keyterm", term.slice(0, 50)) }
      else {
        body.append("response_format", "json")
        if (withTerms && family === "opencode") for (const term of terms) body.append("keywords[]", term)
        else if (withTerms && family !== "venice") body.append("prompt", terms.join(", "))
      }
      // xAI reads the fields only when the file is last.
      body.append("file", new Blob([Buffer.from(input.audio, "base64")], { type: "audio/wav" }), "dictation.wav")
    }
    return fetch(url, { method: "POST", headers, body, signal, redirect: "error" })
  }
  let response = await send(terms.length > 0, language)
  // A refused vocabulary or language must not lose the dictation; a 400 is not billed.
  if (response.status === 400 && (terms.length || language)) response = await send(false)
  if (!response.ok) throw new Error(`${provider.name || model.providerID}: HTTP ${response.status}${await detail(response)}`)
  const { text } = await response.json() as { text?: unknown }
  if (typeof text !== "string") throw new Error("emptyAnswer")
  return text.trim()
}
async function detail(response: Response) {
  const body = await response.json().catch(() => undefined) as { error?: string | { message?: string }; message?: string } | undefined
  const text = typeof body?.error === "string" ? body.error : body?.error?.message ?? body?.message
  return text ? ` · ${text.replace(/\s+/g, " ").slice(0, 160)}` : ""
}

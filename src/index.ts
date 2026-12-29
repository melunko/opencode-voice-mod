import { Plugin } from "@opencode/plugin"
import { VoiceRPC } from "./rpc.ts"
import { listCloudModels, transcribeCloud, type CloudModel, type TranscribeInput } from "./cloud.ts"
import { answer, DesktopVoice, type Desk } from "./desktop.ts"
import { acceptRefined, refinePrompt } from "./refine.ts"

const message = (error: unknown) => error instanceof Error && error.message ? error.message : "Transcription failed"
/** One microphone, however many folders are open. It starts with the first request of the desktop app and ends with the last folder. */
let voice: DesktopVoice | undefined
let folders = 0
export default Plugin.define({
  id: "opencode-voice-mod",
  async setup(ctx) {
    // Previews arrive about once a second; do not rebuild the catalog for each one.
    let cached: { at: number; models: Promise<CloudModel[]> } | undefined
    const models = (fresh = false) => {
      if (fresh || !cached || Date.now() - cached.at > 60000) {
        const entry = { at: Date.now(), models: listCloudModels(ctx) }
        entry.models.catch(() => { if (cached === entry) cached = undefined })
        cached = entry
      }
      return cached.models
    }
    const find = async (id: string) => {
      const model = (await models()).find(item => item.id === id)
      if (!model) throw new Error(`${id} is no longer available. Choose another model in the voice settings.`)
      return model
    }
    const correct = async (model: string, text: string, terms: string[] | undefined, languages: string[] | undefined, signal: AbortSignal) => {
      const slash = model.indexOf("/")
      const result = await ctx.experimental.generate.text({ model: { providerID: model.slice(0, slash), id: model.slice(slash + 1) }, prompt: refinePrompt(text, terms, languages) }, { signal: AbortSignal.any([signal, AbortSignal.timeout(15000)]) })
      return acceptRefined(text, result.text)
    }
    const desk: Desk = {
      storage: ctx.storage, models,
      transcribe: async (model, wav, { language, second, terms }, signal) => transcribeCloud(ctx, await find(model), { model, audio: wav.toString("base64"), language, second, terms }, signal),
      refine: (text, { refine, language, second, terms }, signal) => correct(refine, text, terms, [language, second].filter(Boolean), signal),
    }
    folders++
    await ctx.rpc.register(VoiceRPC, {
      models: async (_input, request) => {
        try { return { models: await models(true) } }
        catch (error) { return request.error("operation_failed", message(error), {}) }
      },
      transcribe: async (value, request) => {
        const input = value as TranscribeInput
        try {
          if (!/^(auto|[a-z]{2})$/.test(input.language) || !/^([a-z]{2})?$/.test(input.second ?? "")) return request.error("operation_failed", "Unknown speech language", {})
          const model = (await models()).find(item => item.id === input.model)
          if (!model) return request.error("operation_failed", `${input.model} is no longer available. Choose another model in /voice.`, {})
          return { text: await transcribeCloud(ctx, model, input, AbortSignal.any([request.signal, AbortSignal.timeout(90000)])) }
        } catch (error) { return request.error("operation_failed", message(error), {}) }
      },
      refine: async (value, request) => {
        const input = value as { model: string; text: string; languages?: string[]; terms?: string[] }
        try { return { text: await correct(input.model, input.text, input.terms, input.languages, request.signal) } }
        catch (error) { return request.error("operation_failed", message(error), {}) }
      },
      desktop: async (value, request) => {
        const { action, ...input } = value as { action: string }
        try {
          voice ??= new DesktopVoice(desk)
          if (action !== "wait") voice.use(desk) // the accounts of the folder the user works in
          return await answer(voice, action, input, request.signal)
        } catch (error) { return request.error("operation_failed", message(error), {}) }
      },
    })
    return () => { if (--folders === 0) { voice?.close(); voice = undefined } }
  },
})

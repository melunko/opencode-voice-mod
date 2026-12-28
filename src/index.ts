import { Plugin } from "@opencode/plugin"
import { VoiceRPC } from "./rpc.ts"
import { listCloudModels, transcribeCloud, type CloudModel, type TranscribeInput } from "./cloud.ts"
import { acceptRefined, refinePrompt } from "./refine.ts"

const message = (error: unknown) => error instanceof Error && error.message ? error.message : "Transcription failed"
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
        const slash = input.model.indexOf("/")
        try {
          const result = await ctx.experimental.generate.text({ model: { providerID: input.model.slice(0, slash), id: input.model.slice(slash + 1) }, prompt: refinePrompt(input.text, input.terms, input.languages) }, { signal: AbortSignal.any([request.signal, AbortSignal.timeout(15000)]) })
          return { text: acceptRefined(input.text, result.text) }
        } catch (error) { return request.error("operation_failed", message(error), {}) }
      },
    })
  },
})

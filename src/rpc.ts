import { Rpc } from "@opencode/plugin/rpc"
const failed = { operation_failed: { type: "object" } } as const
const text = { type: "object", properties: { text: { type: "string" } }, required: ["text"], additionalProperties: false } as const
export const VoiceRPC = Rpc.define({
  id: "opencode-voice-mod",
  methods: {
    models: {
      input: { type: "object", additionalProperties: false },
      output: { type: "object", properties: { models: { type: "array", items: { type: "object" } } }, required: ["models"], additionalProperties: false },
      errors: failed,
    },
    transcribe: {
      input: {
        type: "object", additionalProperties: false, required: ["model", "audio", "language"],
        properties: {
          model: { type: "string", maxLength: 256 },
          audio: { type: "string", maxLength: 5400000 },
          language: { type: "string", maxLength: 4 },
          second: { type: "string", maxLength: 4 },
          terms: { type: "array", maxItems: 100, items: { type: "string", maxLength: 80 } },
        },
      },
      output: text, errors: failed,
    },
    refine: {
      input: {
        type: "object", additionalProperties: false, required: ["model", "text"],
        properties: {
          model: { type: "string", maxLength: 256 },
          text: { type: "string", maxLength: 100000 },
          languages: { type: "array", maxItems: 2, items: { type: "string", maxLength: 4 } },
          terms: { type: "array", maxItems: 100, items: { type: "string", maxLength: 80 } },
        },
      },
      output: text, errors: failed,
    },
    /** The desktop app: its window shows the dictation, this computer's server records and writes it down. */
    desktop: {
      input: {
        type: "object", additionalProperties: false, required: ["action"],
        properties: {
          action: { type: "string", maxLength: 20 }, since: { type: "number" }, shortcut: { type: "string", maxLength: 40 },
          model: { type: "string", maxLength: 256 }, language: { type: "string", maxLength: 8 },
          ids: { type: "array", maxItems: 2000, items: { type: "string", maxLength: 256 } }, change: { type: "object" },
        },
      },
      output: { type: "object" }, errors: failed,
    },
  },
  events: {},
})

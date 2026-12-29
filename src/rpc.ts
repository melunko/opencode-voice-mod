import { Rpc } from "@opencode/plugin/rpc"
const failed = { operation_failed: { type: "object" } } as const
export const VoiceRPC = Rpc.define({
  id: "opencode-voice-mod",
  methods: {
    /** The window shows the dictation, this server records it and writes it down. */
    voice: {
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

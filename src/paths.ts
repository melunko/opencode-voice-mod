import path from "node:path"
import os from "node:os"
export const dataRoot = process.env.OPENCODE_VOICE_DATA_DIR || path.join(process.env.LOCALAPPDATA || path.join(os.homedir(), ".local", "share"), "OpenCodeVoice")
export const modelRoot = path.join(dataRoot, "models")
export const engineRoot = path.join(dataRoot, "engines")

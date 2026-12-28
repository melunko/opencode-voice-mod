/** Speech models measured on 28 December 2026 from Poland, on the same 108 Polish recordings, best first.
 * words: words right in all of them, in percent. 80 people say everyday sentences into their own microphones (Common
 * Voice), four people read aloud (Multilingual LibriSpeech) and twelve computer-spoken sentences mix in English terms.
 * terms: how many of the 37 English terms were kept, in percent.
 * ms: time until the text of a four second recording is back. speed: recording length divided by processing time.
 * en: words right in English, 100 minus AA-WER v2.2 by Artificial Analysis. Local models ran on an RTX 4080 SUPER.
 * With 1,200 words a difference of about one point is chance, so points are whole numbers and models can share them. */
type Row = [id: string, words: number, terms: number, ms: number, speed: number, en: number | null]
const rows: Row[] = [
  ["openrouter/elevenlabs/scribe-v3", 94.8, 86, 695, 9, 98.13],
  ["openrouter/microsoft/mai-transcribe-2.5", 94.6, 89, 405, 20, 98.12],
  ["openrouter/microsoft/mai-transcribe-2", 94.7, 86, 403, 17, 98.03],
  ["openrouter/elevenlabs/scribe-v2", 94.8, 95, 666, 13, 97.89],
  ["venice/elevenlabs/scribe-v2", 94.8, 95, 934, 7, 97.89],
  ["openrouter/microsoft/azure-llm-speech", 94.8, 89, 420, 13, null],
  ["openrouter/openai/gpt-transcribe", 93.5, 89, 655, 15, 96.75],
  ["@local/parakeet-tdt-v3", 93.6, 68, 41, 119, 95.52],
  ["openrouter/nvidia/parakeet-tdt-0.6b-v3", 93.8, 68, 473, 18, 95.52],
  ["venice/nvidia/parakeet-tdt-0.6b-v3", 93.8, 68, 970, 9, 95.52],
  ["openrouter/moondream/parakeet-ultra", 94.3, 68, 560, 14, null],
  ["openrouter/cohere/transcribe-2", 93.9, 76, 614, 15, null],
  ["openrouter/mistralai/voxtral-small-transcribe-3-1", 93, 89, 613, 14, 98.04],
  ["openrouter/mistralai/voxtral-small-transcribe-3-0", 93.1, 89, 673, 8, null],
  ["openrouter/openai/gpt-4o-transcribe", 92.5, 92, 758, 9, null],
  ["openrouter/mistralai/voxtral-mini-transcribe-3-1", 92.1, 84, 486, 17, 98.02],
  ["openrouter/google/gemini-3.5-transcribe", 91.6, 92, 670, 14, 97.46],
  ["openrouter/deepgram/nova-3", 91.6, 54, 294, 20, 96.69],
  ["openrouter/mistralai/voxtral-mini-transcribe-3-0", 92.2, 81, 472, 14, null],
  ["openrouter/fish-audio/transcribe-2-pro:free", 91.6, 92, 767, 8, null],
  ["openrouter/nvidia/nemotron-3.5-transcribe", 91, 78, 563, 16, 97.24],
  ["openrouter/openai/gpt-4o-mini-transcribe", 91.1, 84, 464, 14, null],
  ["openrouter/cohere/transcribe-2-nano", 91.1, 70, 622, 14, null],
  ["venice/stt-xai-v1", 90.7, 86, 683, 11, null],
  ["openrouter/x-ai/grok-stt-2.0", 90.1, 86, 460, 17, 97.77],
  ["openrouter/openai/whisper-1", 89.8, 73, 1396, 7, null],
  ["openrouter/qwen/qwen-audio-3.1-asr-flash", 90.4, 76, 2092, 5, null],
  ["@local/large-v3-turbo", 89.3, 76, 489, 15, 95.52],
  ["openrouter/openai/whisper-large-v3", 87, 70, 1058, 10, 96.07],
  ["venice/openai/whisper-large-v3", 87, 70, 1398, 7, 96.07],
  ["openrouter/openai/whisper-large-v3-turbo", 85.7, 76, 711, 13, 95.52],
  ["openrouter/mistralai/voxtral-small-24b-2507-stt", 85.9, 89, 1395, 5, null],
  ["openrouter/inworld/inworld-stt-1.5", 85.2, 57, 780, 14, null],
  ["openrouter/meta/muse-voice-transcribe-1.0", 83.7, 57, 2684, 2, null],
  ["openrouter/google/gemini-3.5-flash-lite", 81.9, 81, 875, 11, null],
  ["openrouter/qwen/qwen3-asr-1.7b", 80.2, 49, 571, 12, null],
  ["openrouter/fish-audio/transcribe-1-pro", 78.9, 95, 270, 24, null],
  ["openrouter/mistralai/voxtral-mini-3b-2507", 79.3, 81, 600, 11, null],
  ["openrouter/nvidia/nemotron-3.5-asr-streaming-multilingual-0.6b", 73.6, 38, 1157, 12, null],
  ["openrouter/qwen/qwen3-asr-0.6b", 70, 43, 407, 15, null],
  ["openrouter/mistralai/voxtral-mini-transcribe", 38.8, 68, 630, 15, 96.31],
]
export interface Rating { points: number; ms?: number; speed?: number }
/** The same model at another provider: its accuracy is known, its speed there is not. */
const elsewhere: Record<string, string> = {
  "opencode/gpt-transcribe": "openrouter/openai/gpt-transcribe", "openai/gpt-transcribe": "openrouter/openai/gpt-transcribe",
  "opencode/grok-voice-transcribe-2.0": "openrouter/x-ai/grok-stt-2.0", "xai/grok-voice-transcribe-2.0": "openrouter/x-ai/grok-stt-2.0",
  "opencode/voxtral-mini-transcribe-3": "openrouter/mistralai/voxtral-mini-transcribe-3-0", "opencode/voxtral-small-transcribe-3": "openrouter/mistralai/voxtral-small-transcribe-3-0",
  "opencode/whisper-large-v3": "openrouter/openai/whisper-large-v3", "groq/whisper-large-v3": "openrouter/openai/whisper-large-v3", "@local/large-v3": "openrouter/openai/whisper-large-v3",
  "opencode/whisper-large-v3-turbo": "openrouter/openai/whisper-large-v3-turbo", "groq/whisper-large-v3-turbo": "openrouter/openai/whisper-large-v3-turbo",
}
const find = (model: string) => rows.find(([id]) => id === (elsewhere[model] ?? model))
/** Points out of 100: for Polish from these recordings, for other languages from the English index. */
export function rating(model: string, language: string): Rating | undefined {
  const row = find(model)
  if (!row) return
  const [id, words, , ms, speed, en] = row
  const right = language === "pl" ? words : en
  return right === null ? undefined : { points: Math.round(right), ...(id === model ? { ms, speed } : {}) }
}
/** Better first. Equal points are decided by the English index, a much larger independent test, and then by the wait.
 * Models without a measurement keep their order at the end. */
export function byRating(language: string) {
  const keys = (model: string) => { const value = rating(model, language); return value && [value.points, find(model)![5] ?? 0, -(value.ms ?? 9999)] }
  return (a: string, b: string) => {
    const left = keys(a), right = keys(b)
    if (!left || !right) return Number(!left) - Number(!right)
    const index = left.findIndex((value, at) => value !== right[at])
    return index < 0 ? 0 : right[index]! - left[index]!
  }
}
/** Chat models correcting eight dictated Polish texts that were 91.8% right: percent right afterwards, and the wait.
 * Measured the same day through OpenRouter. Models that needed more than 15 seconds are not listed. */
const correction: Record<string, [points: number, ms: number]> = {
  "claude-sonnet-5-6": [98, 2366], "gpt-6-2-sol": [98, 1609], "gemini-4-hydrogen": [98, 5839], "glm-5-3-flashx": [97, 6199],
  "claude-haiku-5-5": [96, 2526], "gemini-3-5-flash-lite": [95, 1304], "gpt-6-luna": [95, 3328], "mistral-small-2603": [91, 1276], "gpt-5-4-nano": [88, 1151],
}
export function correctionRating(model: string): Rating | undefined {
  // Providers write the same version as 5.6 or 5-6.
  const row = correction[model.split("/").pop()!.replaceAll(".", "-")]
  return row && { points: row[0], ms: row[1] }
}

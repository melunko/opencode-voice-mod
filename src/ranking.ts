/** Speech models measured on 28 December 2026 from Poland, best first.
 * pl: words right in 109 s of Polish read by four people (Multilingual LibriSpeech), in percent.
 * mixed: English terms kept in four Polish sentences, in percent.
 * ms: time until the text of a four second recording is back. speed: recording length divided by processing time.
 * en: words right in English, 100 minus AA-WER v2.2 by Artificial Analysis. Local models ran on an RTX 4080 SUPER.
 * One small test on one day: a difference of a point or two means nothing. */
type Row = [id: string, pl: number, mixed: number, ms: number, speed: number, en: number | null]
const rows: Row[] = [
  ["openrouter/elevenlabs/scribe-v2", 97.6, 100, 612, 13, 97.9],
  ["venice/elevenlabs/scribe-v2", 97.6, 100, 934, 7, 97.9],
  ["openrouter/microsoft/mai-transcribe-2.5", 96, 100, 440, 20, 98.1],
  ["openrouter/elevenlabs/scribe-v3", 98, 94, 717, 9, 98.1],
  ["openrouter/microsoft/azure-llm-speech", 96, 94, 433, 13, null],
  ["openrouter/mistralai/voxtral-mini-transcribe-3-1", 94.8, 94, 486, 17, 98],
  ["openrouter/openai/gpt-transcribe", 95.2, 94, 655, 15, 96.7],
  ["venice/stt-xai-v1", 93.7, 100, 683, 11, null],
  ["openrouter/x-ai/grok-stt-2.0", 94.4, 94, 387, 17, 97.8],
  ["openrouter/mistralai/voxtral-small-transcribe-3-1", 94.4, 94, 613, 14, 98],
  ["openrouter/google/gemini-3.5-transcribe", 94, 94, 670, 14, 97.4],
  ["openrouter/mistralai/voxtral-small-transcribe-3-0", 94.4, 94, 673, 8, null],
  ["openrouter/fish-audio/transcribe-2-pro:free", 94.4, 94, 767, 8, null],
  ["openrouter/google/chirp-3", 93.7, 94, 1830, 3, null],
  ["openrouter/openai/gpt-4o-mini-transcribe", 94, 88, 464, 14, null],
  ["openrouter/mistralai/voxtral-mini-transcribe-3-0", 94.4, 88, 472, 14, null],
  ["openrouter/openai/gpt-4o-transcribe", 95.2, 88, 758, 9, null],
  ["openrouter/nvidia/nemotron-3.5-transcribe", 92.1, 88, 563, 16, 97.2],
  ["openrouter/cohere/transcribe-2", 94.8, 75, 614, 15, null],
  ["openrouter/openai/whisper-large-v3-turbo", 94.4, 75, 711, 13, 95.5],
  ["openrouter/cohere/transcribe-2-nano", 93.7, 75, 622, 14, null],
  ["@local/large-v3-turbo", 92.9, 75, 489, 15, 95.5],
  ["@local/parakeet-tdt-v3", 93.3, 69, 41, 119, 95.5],
  ["openrouter/fish-audio/transcribe-1-pro", 84.9, 94, 270, 24, null],
  ["openrouter/nvidia/parakeet-tdt-0.6b-v3", 92.9, 69, 473, 18, 95.5],
  ["openrouter/moondream/parakeet-ultra", 93.3, 69, 560, 14, null],
  ["openrouter/google/gemini-3.5-flash-lite", 88.9, 81, 875, 11, null],
  ["venice/nvidia/parakeet-tdt-0.6b-v3", 93.3, 69, 970, 9, 95.5],
  ["openrouter/openai/whisper-large-v3", 94.8, 63, 1058, 10, 96],
  ["openrouter/openai/whisper-1", 92.5, 69, 1396, 7, null],
  ["venice/openai/whisper-large-v3", 94.8, 63, 1398, 7, 96],
  ["openrouter/qwen/qwen-audio-3.1-asr-flash", 91.3, 75, 2092, 5, null],
  ["openrouter/deepgram/nova-3", 95.6, 56, 294, 20, 96.6],
  ["openrouter/inworld/inworld-stt-1.5", 92.1, 69, 780, 14, null],
  ["openrouter/mistralai/voxtral-small-24b-2507-stt", 81, 94, 1395, 5, null],
  ["openrouter/meta/muse-voice-transcribe-1.0", 92.9, 56, 2684, 2, null],
  ["openrouter/qwen/qwen3-asr-1.7b", 84.5, 75, 571, 12, null],
  ["openrouter/mistralai/voxtral-mini-3b-2507", 76.6, 75, 600, 11, null],
  ["openrouter/nvidia/nemotron-3.5-asr-streaming-multilingual-0.6b", 86.5, 31, 1157, 12, null],
  ["openrouter/mistralai/voxtral-mini-transcribe", 73.4, 69, 630, 15, 96.3],
  ["openrouter/qwen/qwen3-asr-0.6b", 70.6, 44, 407, 15, null],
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
/** Points out of 100. Polish weighs clean speech and English words 3 to 1; other languages use the English index. */
export function rating(model: string, language: string): Rating | undefined {
  const row = rows.find(([id]) => id === (elsewhere[model] ?? model))
  if (!row) return
  const [id, pl, mixed, ms, speed, en] = row
  const points = language === "pl" ? Math.round(0.75 * pl + 0.25 * mixed) : en === null ? null : Math.round(en)
  return points === null ? undefined : { points, ...(id === model ? { ms, speed } : {}) }
}
/** Better first, then faster. Models without a measurement keep their order at the end. */
export function byRating(language: string) {
  return (a: string, b: string) => {
    const left = rating(a, language), right = rating(b, language)
    if (!left || !right) return Number(!left) - Number(!right)
    return right.points - left.points || (left.ms ?? 9999) - (right.ms ?? 9999)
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

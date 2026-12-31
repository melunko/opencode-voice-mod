export const BYTES_PER_SECOND = 32000 // 16 kHz, 16-bit, mono
const FRAME = 1600 // 50 ms
const seconds = (value: number) => Math.round(value * BYTES_PER_SECOND / FRAME) * FRAME

export const WAVE_HEADER = 44
export function pcmWave(pcm: Uint8Array): Buffer {
  const header = Buffer.alloc(WAVE_HEADER)
  header.write("RIFF", 0); header.writeUInt32LE(36 + pcm.length, 4); header.write("WAVEfmt ", 8)
  header.writeUInt32LE(16, 16); header.writeUInt16LE(1, 20); header.writeUInt16LE(1, 22)
  header.writeUInt32LE(BYTES_PER_SECOND / 2, 24); header.writeUInt32LE(BYTES_PER_SECOND, 28)
  header.writeUInt16LE(2, 32); header.writeUInt16LE(16, 34)
  header.write("data", 36); header.writeUInt32LE(pcm.length, 40)
  return Buffer.concat([header, pcm])
}
/** Providers limit one request, so long dictation is sent as overlapping minutes. */
export function splitAudio(pcm: Buffer, length = 60, overlap = 1): Buffer[] {
  const parts: Buffer[] = []
  for (let start = 0; start < pcm.length; start += seconds(length - overlap)) {
    parts.push(pcm.subarray(start, start + seconds(length)))
    if (start + seconds(length) >= pcm.length) break
  }
  return parts
}

export interface Phrase { index: number; pcm: Buffer; done: boolean }
/** Holds one recording in memory and finds speech in it. Time is counted in audio, so results do not depend on the clock.
 * shortcut: the whole recording stays in RAM (about 115 MB an hour), stream to disk if people dictate for hours. */
export class SpeechTrack {
  private data = Buffer.alloc(BYTES_PER_SECOND * 30)
  private length = 0
  private scanned = 0
  private recent: number[] = []
  private peak = 0
  private voiced = 0
  private phraseIndex = 0
  private phraseStart = 0
  private phraseEnd = 0
  private firstSpeech = -1
  private lastSpeech = -1
  level = 0
  /** threshold 0 follows the background noise. */
  constructor(private readonly threshold: number) {}

  get seconds() { return this.length / BYTES_PER_SECOND }
  get spoke() { return this.firstSpeech >= 0 }
  get silence() { return this.spoke ? (this.scanned - this.lastSpeech) / BYTES_PER_SECOND : 0 }

  /** Returns the phrases that a pause has just closed. */
  push(chunk: Buffer): Phrase[] {
    if (this.length + chunk.length > this.data.length) this.data = Buffer.concat([this.data.subarray(0, this.length)], Math.max(this.data.length * 2, this.length + chunk.length))
    chunk.copy(this.data, this.length)
    this.length += chunk.length
    const closed: Phrase[] = []
    for (; this.scanned + FRAME <= this.length; this.scanned += FRAME) {
      const phrase = this.scan(this.scanned)
      if (phrase) closed.push(phrase)
    }
    return closed
  }
  private scan(at: number): Phrase | undefined {
    let energy = 0
    for (let i = at; i < at + FRAME; i += 2) { const sample = this.data.readInt16LE(i) / 32768; energy += sample * sample }
    const rms = Math.sqrt(energy / (FRAME / 2))
    this.peak = Math.max(this.peak, rms)
    this.level = Math.min(1, Math.sqrt(rms / 0.2))
    this.recent.push(rms)
    if (this.recent.length > 100) this.recent.shift()
    const end = at + FRAME
    if (rms >= this.limit()) {
      if (!this.voiced) this.phraseStart = Math.max(this.phraseEnd, at - seconds(0.3))
      this.voiced++
      if (this.voiced >= 3) { if (this.firstSpeech < 0) this.firstSpeech = this.phraseStart; this.lastSpeech = end }
    } else if (this.voiced < 3) this.voiced = 0 // a click, not speech
    if (this.voiced < 3) return
    const pause = end - this.lastSpeech >= seconds(0.6)
    if (!pause && end - this.phraseStart < seconds(12)) return
    this.phraseEnd = pause ? this.lastSpeech + seconds(0.3) : end
    this.voiced = 0
    return { index: this.phraseIndex++, pcm: Buffer.from(this.data.subarray(this.phraseStart, this.phraseEnd)), done: true }
  }
  private limit() {
    if (this.threshold > 0) return this.threshold
    const quiet = [...this.recent].sort((a, b) => a - b)[Math.floor(this.recent.length / 10)]!
    // Speech from the very first moment must not be mistaken for background noise.
    const floor = this.recent.length < 40 ? Math.min(quiet, 0.004) : quiet
    return Math.max(0.006, Math.min(0.04, floor * 2.5))
  }
  /** The phrase being spoken now. */
  current(): Phrase | undefined {
    if (this.voiced < 3) return
    return { index: this.phraseIndex, pcm: Buffer.from(this.data.subarray(this.phraseStart, this.length)), done: false }
  }
  /** The recording without the silence around it: less to upload and fewer invented words. */
  recording(): Buffer {
    if (this.spoke) return this.data.subarray(this.firstSpeech, Math.min(this.length, this.lastSpeech + seconds(0.5)))
    // Very quiet speech can stay under the limit; only a truly silent microphone counts as nothing.
    return this.peak >= 0.003 ? this.data.subarray(0, this.length) : Buffer.alloc(0)
  }
}

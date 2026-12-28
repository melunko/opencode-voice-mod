import test from "node:test"
import assert from "node:assert/strict"
import { BYTES_PER_SECOND, SpeechTrack, pcmWave, splitAudio, type Phrase } from "../src/audio.ts"

const sound = (seconds: number, volume: number) => { const pcm = Buffer.alloc(seconds * BYTES_PER_SECOND); for (let i = 0; i < pcm.length; i += 2) pcm.writeInt16LE(Math.round(Math.sin(i / 7) * volume * 32767), i); return pcm }
const feed = (track: SpeechTrack, ...parts: Buffer[]) => { const phrases: Phrase[] = []; const all = Buffer.concat(parts); for (let i = 0; i < all.length; i += 1700) phrases.push(...track.push(all.subarray(i, i + 1700))); return phrases }

test("a pause closes a phrase and the next one starts fresh", () => {
  const track = new SpeechTrack(0)
  const phrases = feed(track, sound(1, 0.0005), sound(2, 0.2), sound(1, 0.0005), sound(1.5, 0.2))
  assert.equal(phrases.length, 1)
  assert.equal(phrases[0]!.index, 0)
  assert.ok(Math.abs(phrases[0]!.pcm.length / BYTES_PER_SECOND - 2.6) < 0.2, "speech with a little air around it")
  assert.equal(track.current()!.index, 1)
})
test("speech from the first moment and over background noise is noticed, noise alone is not", () => {
  const first = new SpeechTrack(0); feed(first, sound(1, 0.1)); assert.ok(first.spoke)
  const noisy = new SpeechTrack(0); feed(noisy, sound(3, 0.004)); assert.ok(!noisy.spoke)
  feed(noisy, sound(1, 0.15)); assert.ok(noisy.spoke)
})
test("endless speech is cut into phrases so previews stay small", () => {
  const phrases = feed(new SpeechTrack(0.01), sound(30, 0.2))
  assert.equal(phrases.length, 2)
  assert.ok(phrases.every(phrase => phrase.pcm.length <= 12.1 * BYTES_PER_SECOND))
})
test("the final recording loses only the silence around it", () => {
  const track = new SpeechTrack(0); feed(track, sound(5, 0), sound(1, 0.2), sound(2, 0), sound(1, 0.2), sound(5, 0))
  assert.ok(Math.abs(track.recording().length / BYTES_PER_SECOND - 4.8) < 0.2)
})
test("whispering is kept, a dead microphone is not", () => {
  const quiet = new SpeechTrack(0.05); feed(quiet, sound(2, 0.01)); assert.equal(quiet.recording().length, 2 * BYTES_PER_SECOND)
  const dead = new SpeechTrack(0); feed(dead, sound(2, 0)); assert.equal(dead.recording().length, 0)
})
test("long recordings are split with an overlap and nothing is lost", () => {
  const parts = splitAudio(sound(150, 0.1))
  assert.deepEqual(parts.map(part => part.length / BYTES_PER_SECOND), [60, 60, 32])
  assert.equal(splitAudio(sound(60, 0.1)).length, 1)
  assert.equal(pcmWave(parts[2]!).readUInt32LE(40), parts[2]!.length)
})

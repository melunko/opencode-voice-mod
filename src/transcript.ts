const words = (text: string) => text.split(/\s+/).filter(Boolean)
const plain = (word: string) => word.normalize("NFKC").toLocaleLowerCase().replace(/[\p{P}\p{S}]/gu, "")

/** Joins two transcripts of overlapping audio without repeating the shared words. */
export function joinOverlap(previous: string, incoming: string): string {
  const left = words(normalizeTranscript(previous)), right = words(normalizeTranscript(incoming))
  if (!left.length || !right.length) return [...left, ...right].join(" ")
  const a = left.map(plain), b = right.map(plain)
  // Prefer a long overlap. Allow a few revised words at either end of the shared second.
  let best = { length: 0, cut: left.length, skip: 0 }
  for (let start = Math.max(0, left.length - 12); start < left.length; start++) for (let skip = 0; skip < Math.min(4, right.length); skip++) {
    let length = 0
    while (start + length < a.length && skip + length < b.length && a[start + length] && a[start + length] === b[skip + length]) length++
    if (length > best.length && start + length >= a.length - 2 && (length >= 2 || (start === a.length - 1 && skip === 0))) best = { length, cut: start, skip }
  }
  return [...left.slice(0, best.cut), ...right.slice(best.skip)].join(" ")
}
/** One paragraph with single spaces, without control tokens and the dashes that mark a word broken off ("pono-- so", "pono-" at the end). */
export function normalizeTranscript(text: string): string {
  return text.replace(/<\|[^|>]*\|>/g, " ").replace(/(?<=[\p{L}\p{N}])(?:(?:-{2,}|[—–])(?=[\s,.?!…]|$)|-(?=\s*$))/gu, "").replace(/\s+/gu, " ").trim()
}

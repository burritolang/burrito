// Burrito reports positions as Python code-point offsets (0-based, start only). CodeMirror positions are UTF-16 code units.
// They differ after any character outside the Basic Multilingual Plane (every emoji). These conversions are explicit and tested.

/** Code-point offset -> UTF-16 offset in `text`. Returns null when the offset is not inside the text (never guess a position). */
export function codePointToUtf16(text: string, codePoint: number): number | null {
  if (!Number.isInteger(codePoint) || codePoint < 0) return null
  let units = 0, seen = 0
  for (const ch of text) {
    if (seen === codePoint) return units
    units += ch.length
    seen++
  }
  return seen === codePoint ? units : null
}

/** UTF-16 offset -> code-point offset (used for the "Col" shown in the status bar, which matches Burrito's own columns). */
export function utf16ToCodePoint(text: string, utf16: number): number {
  let count = 0
  for (let i = 0; i < utf16 && i < text.length;) {
    i += text.codePointAt(i)! > 0xffff ? 2 : 1
    count++
  }
  return count
}

/**
 * The range to underline for a diagnostic that starts at `from`. Burrito supplies a start only, so the end is a presentation choice:
 * the identifier or number that starts there, otherwise the single character at that position.
 */
export function diagnosticRange(text: string, from: number): {from: number; to: number} {
  if (from >= text.length) return {from: Math.max(0, text.length - 1), to: text.length}   // e.g. "missing newline" at the very end
  const rest = text.slice(from)
  const word = /^[\p{L}\p{N}_]+/u.exec(rest)
  if (word) return {from, to: from + word[0].length}
  const first = rest.codePointAt(0)
  return {from, to: Math.min(text.length, from + (first === undefined ? 0 : first > 0xffff ? 2 : 1))}
}

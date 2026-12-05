import {indentService, foldService} from "@codemirror/language"
import {stripComment} from "./burrito-shared.js"

// Indentation: a Burrito block starts after a line ending in ':' (lexer.py: INDENT/DEDENT from leading whitespace).
// pos is either the start of an existing line (re-indent) or the cursor when Enter is pressed (CodeMirror simulates a break).
export const burritoIndent = indentService.of((cx, pos) => {
  const doc = cx.state.doc, dl = doc.lineAt(pos), cur = cx.lineAt(pos, 1)
  let prevFrom, prevText, n
  if (cur.from > dl.from) { prevFrom = dl.from; prevText = doc.sliceString(dl.from, cur.from); n = dl.number }   // Enter pressed
  else { n = dl.number - 1; if (n >= 1) { prevFrom = doc.line(n).from; prevText = doc.line(n).text } }               // re-indent
  while (n >= 1 && !stripComment(prevText ?? "").trim()) { n--; if (n >= 1) { prevFrom = doc.line(n).from; prevText = doc.line(n).text } }
  if (n < 1) return 0
  const base = cx.lineIndent(prevFrom)
  if (/^\s*else\s*:/.test(cur.text)) {                                     // dedent 'else:' to its matching 'if'
    for (let k = dl.number - (cur.from > dl.from ? 0 : 1); k >= 1; k--) {
      const l = doc.line(k)
      if (/^\s*if\b/.test(l.text) && cx.lineIndent(l.from) <= base) return cx.lineIndent(l.from)
    }
  }
  return /:\s*$/.test(stripComment(prevText).trimEnd()) ? base + cx.unit : base
})

// Folding by indentation: a line ending in ':' folds the more-indented block below it.
export const burritoFold = foldService.of((state, from, to) => {
  const doc = state.doc, line = doc.lineAt(from)
  if (!/:\s*$/.test(stripComment(line.text).trimEnd())) return null
  const indent = /^\s*/.exec(line.text)[0].length
  let end = null
  for (let n = line.number + 1; n <= doc.lines; n++) {
    const l = doc.line(n)
    if (!l.text.trim()) continue
    if (/^\s*/.exec(l.text)[0].length <= indent) break
    end = l.to
  }
  return end == null ? null : {from: line.to, to: end}
})

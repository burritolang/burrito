// Burrito language support for CodeMirror: a StreamLanguage tokenizer that mirrors lexer.py (validated against the real lexer by
// tests/conformance.ts), plus indentation and folding. Keywords, atoms and builtins come from the generated metadata.
import {StreamLanguage, LanguageSupport, indentService, foldService, indentUnit} from "@codemirror/language"
import type {StringStream} from "@codemirror/language"
import {ATOMS, BUILTINS, KEYWORDS, stripComment} from "./metadata.ts"

const keywords = new Set(KEYWORDS), atoms = new Set(ATOMS), builtins = new Set(BUILTINS)

// lexer.py: '//' comments, '..' / ".." strings without escapes, Unicode identifiers (str.isalpha/isalnum), Unicode digits,
// two-character operators first, single-character operators, delimiters, comma, colon.
export const streamParser = {
  name: "burrito",
  token(stream: StringStream): string | null {
    if (stream.eatSpace()) return null
    if (stream.match("//")) { stream.skipToEnd(); return "comment" }
    const ch = stream.peek()
    if (ch === '"' || ch === "'") {
      stream.next()
      while (!stream.eol()) if (stream.next() === ch) return "string"
      return "string"                       // unterminated: lexer.py raises; the editor shows a string to the end of the line
    }
    const word = stream.match(/^[\p{L}_][\p{L}\p{N}_]*/u) as RegExpMatchArray | null
    if (word) {
      const w = word[0]
      if (keywords.has(w)) return "keyword"
      if (atoms.has(w)) return "bool"
      if (stream.match(/^\s*\(/, false)) return builtins.has(w) ? "variableName.function standard" : "variableName.function"
      return builtins.has(w) ? "standard" : "variableName"
    }
    if (stream.match(/^\p{Nd}+/u)) return "number"
    if (stream.match(/^(==|!=|<=|>=)/)) return "operator"
    if (stream.match(/^[+\-*\/=<>]/)) return "operator"
    if (stream.match(/^[()\[\]{}]/)) return "bracket"
    if (stream.match(/^[,:]/)) return "punctuation"
    stream.match(/^./su)
    return "invalid"                         // lexer.py: UnexpectedCharacterError (a lone '!', '%', ';', '$', an emoji, ...)
  },
  languageData: {
    commentTokens: {line: "//"},
    indentOnInput: /^\s*else\s*:$/,
    closeBrackets: {brackets: ["(", "[", "{", "'", '"']},
  },
}

export const burritoLanguage = StreamLanguage.define(streamParser)

// Indentation: a block starts after a line ending in ':' (lexer.py derives INDENT/DEDENT from leading whitespace).
// `pos` is either the start of an existing line (re-indent) or the cursor when Enter is pressed (CodeMirror simulates the break).
const burritoIndent = indentService.of((cx, pos) => {
  const doc = cx.state.doc, dl = doc.lineAt(pos), cur = cx.lineAt(pos, 1)
  let prevFrom = 0, prevText = "", n: number
  if (cur.from > dl.from) { prevFrom = dl.from; prevText = doc.sliceString(dl.from, cur.from); n = dl.number }   // Enter pressed
  else { n = dl.number - 1; if (n >= 1) { prevFrom = doc.line(n).from; prevText = doc.line(n).text } }              // re-indent
  while (n >= 1 && !stripComment(prevText).trim()) { n--; if (n >= 1) { prevFrom = doc.line(n).from; prevText = doc.line(n).text } }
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
const burritoFold = foldService.of((state, from) => {
  const doc = state.doc, line = doc.lineAt(from)
  if (!/:\s*$/.test(stripComment(line.text).trimEnd())) return null
  const indent = /^\s*/.exec(line.text)![0].length
  let end: number | null = null
  for (let n = line.number + 1; n <= doc.lines; n++) {
    const l = doc.line(n)
    if (!l.text.trim()) continue
    if (/^\s*/.exec(l.text)![0].length <= indent) break
    end = l.to
  }
  return end == null ? null : {from: line.to, to: end}
})

export function burrito(): LanguageSupport {
  return new LanguageSupport(burritoLanguage, [burritoIndent, burritoFold, indentUnit.of("    ")])
}

import {StreamLanguage, LanguageSupport, indentUnit} from "@codemirror/language"
import {burritoIndent, burritoFold} from "./burrito-indent.js"
import {completeFromList} from "@codemirror/autocomplete"
import {KEYWORDS, ATOMS, BUILTINS} from "./burrito-shared.js"

const kw = new Set(KEYWORDS), atoms = new Set(ATOMS), builtins = new Set(BUILTINS)

// Mirrors lexer.py: '//' comments, '..' / ".." strings w/o escapes, Unicode identifiers (str.isalpha/isalnum),
// Unicode digits, 2-char operators first, single-char operators, delimiters, comma, colon.
const streamParser = {
  name: "burrito",
  token(stream) {
    if (stream.eatSpace()) return null
    if (stream.match("//")) { stream.skipToEnd(); return "comment" }
    const ch = stream.peek()
    if (ch == '"' || ch == "'") {
      stream.next()
      while (!stream.eol()) if (stream.next() == ch) return "string"
      return "string"                       // unterminated: lexer.py raises, editor shows string-to-EOL
    }
    let m
    if ((m = stream.match(/^[\p{L}_][\p{L}\p{N}_]*/u))) {
      const w = m[0]
      if (kw.has(w)) return "keyword"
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
    return "invalid"                         // lexer.py: UnexpectedCharacterError (e.g. lone '!', '%', ';', '$')
  },
  languageData: {
    commentTokens: {line: "//"},
    indentOnInput: /^\s*else\s*:$/,
    closeBrackets: {brackets: ["(", "[", "{", "'", '"']},
  },
}

export const burritoStreamLanguage = StreamLanguage.define(streamParser)

export function burritoStream() {
  const completion = burritoStreamLanguage.data.of({
    autocomplete: completeFromList([
      ...KEYWORDS.map(label => ({label, type: "keyword"})),
      ...ATOMS.map(label => ({label, type: "constant"})),
      ...BUILTINS.map(label => ({label, type: "function"})),
    ])
  })
  return new LanguageSupport(burritoStreamLanguage, [completion, burritoIndent, burritoFold, indentUnit.of("    ")])
}

import {LRLanguage, LanguageSupport, indentService, foldService, indentUnit} from "@codemirror/language"
import {styleTags, tags as t} from "@lezer/highlight"
import {completeFromList} from "@codemirror/autocomplete"
import {parser} from "./parser.js"
import {KEYWORDS, ATOMS, BUILTINS} from "./burrito-shared.js"
import {burritoIndent, burritoFold} from "./burrito-indent.js"

export const burritoLezerLanguage = LRLanguage.define({
  name: "burrito",
  parser: parser.configure({props: [styleTags({
    Comment: t.lineComment, String: t.string, Number: t.integer, Keyword: t.keyword, Bool: t.bool,
    CallName: t.function(t.variableName), Identifier: t.variableName, Operator: t.operator,
    Bracket: t.bracket, Punct: t.separator,
  })]}),
  languageData: {commentTokens: {line: "//"}, closeBrackets: {brackets: ["(", "[", "{", "'", '"']}}
})
export function burritoLezer() {
  const completion = burritoLezerLanguage.data.of({autocomplete: completeFromList([
    ...KEYWORDS.map(label => ({label, type: "keyword"})), ...ATOMS.map(label => ({label, type: "constant"})),
    ...BUILTINS.map(label => ({label, type: "function"}))])})
  // reuse the (grammar-independent) indent + fold services from the stream variant
  return new LanguageSupport(burritoLezerLanguage, [completion, burritoIndent, burritoFold, indentUnit.of("    ")])
}

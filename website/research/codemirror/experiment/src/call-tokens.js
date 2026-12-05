import {ExternalTokenizer} from "@lezer/lr"
import {CallName} from "./parser.terms.js"
const KW = new Set(["if","else","while","for","in","lambda","return","true","false"])
const punct = new Set(" \t\r\n\f\"'+-*/=<>!(){}[],:;%#$&@\\^`|~?.".split("").map(c => c.charCodeAt(0)))
// Emits CallName for `identifier` immediately followed (after optional spaces) by '(' — same rule as the TextMate grammar.
export const callTokens = new ExternalTokenizer((input) => {
  let n = 0, word = ""
  for (;;) { const c = input.peek(n); if (c < 0 || punct.has(c)) break; word += String.fromCharCode(c); n++ }
  if (!n || KW.has(word) || /^\d+$/.test(word)) return
  let m = n
  for (;;) { const c = input.peek(m); if (c == 32 || c == 9) m++; else break }
  if (input.peek(m) == 40) input.acceptToken(CallName, n)
})

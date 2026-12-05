import {readFileSync, writeFileSync, mkdtempSync} from "node:fs"
import {execFileSync} from "node:child_process"
import {StringStream} from "@codemirror/language"
import {tmpdir} from "node:os"
import {join} from "node:path"
import {burritoStreamLanguage} from "../src/burrito-stream.js"
import {burritoLezerLanguage} from "../src/burrito-lezer.js"

if (!process.env.BURRITO_ROOT) throw new Error("Set BURRITO_ROOT to the Burrito project directory")
const python = process.env.BURRITO_PYTHON || "python3"
const dir = mkdtempSync(join(tmpdir(), "brt-"))
const cases = {
  "main.brt": readFileSync("corpus/main.brt", "utf8"),
  "source.brt": readFileSync("corpus/source.brt", "utf8"),
  "unicode.brt": readFileSync("corpus/unicode.brt", "utf8"),
  "delims-multiline": "x = (1 +\n     2)\ny = [1,\n  2, 3,]\n",
  "ops": "z = a==b != c <= d >= e < f > g\nq = 1+2*3/4-5\n",
  "tab-indent": "if x>=1:\n\tprintln(\"tab\")\n",
  "keywords": "lambda return while true false in for else if\n",
  "call-spacing": "f ( 1 )\nprintln  (x)\nfoo\n",
  "unterminated-str": "u = \"abc\n",
  "string-with-slashes": "s = \"a // b\" // real comment\nt = 'it\\'s'\n",
  "bang": "if !x:\n    pass\n",
  "percent": "w = 5 % 2\n",
  "semicolon": "a = 1; b = 2\n",
  "emoji-ident": "🌯 = 1\n",
  "unicode-ident": "名前 = 1\ncafé2 = é\n",
  "digit-ident": "12abc = 3\n",
  "superscript-digit": "x = 2²\n",
  "dollar": "price = $5\n",
}
const cp = (s, i) => [...s.slice(0, i)].length            // UTF-16 offset -> code-point offset

const cat = {keyword:"keyword", bool:"bool", Keyword:"keyword", Bool:"bool", string:"string", String:"string",
  number:"number", Number:"number", operator:"operator", Operator:"operator", bracket:"bracket", Bracket:"bracket",
  punctuation:"punct", Punct:"punct", invalid:"invalid", comment:null, Comment:null}
const idLike = new Set(["variableName","variableName.function","variableName.function standard","standard","Identifier","CallName"])
const norm = n => cat[n] !== undefined ? cat[n] : (idLike.has(n) ? "ident" : "?" + n)

function streamTokens(text) {
  const out = []; let offset = 0
  const p = burritoStreamLanguage.streamParser
  for (const line of text.split("\n")) {
    const s = new StringStream(line, 4, 4)
    const state = p.startState ? p.startState(4) : null
    while (!s.eol()) { s.start = s.pos; const t = p.token(s, state); if (t) { const c = norm(t); if (c) out.push([c, offset + s.start, t]) }; if (s.pos == s.start) s.next() }
    offset += line.length + 1
  }
  return out
}
function lezerTokens(text) {
  const out = [], tree = burritoLezerLanguage.parser.parse(text)
  tree.iterate({enter(n) {
    if (n.name == "Program") return
    if (n.name == "⚠") { out.push(["invalid", n.from, "⚠"]); return }
    const c = norm(n.name); if (c) out.push([c, n.from, n.name])
  }})
  return out
}
const expect = {IDENTIFIER:"ident", INTEGER:"number", STRING:"string", TRUE:"bool", FALSE:"bool", COMMA:"punct", COLON:"punct",
  IF:"keyword", ELSE:"keyword", WHILE:"keyword", FOR:"keyword", IN:"keyword", LAMBDA:"keyword", RETURN:"keyword",
  LPAREN:"bracket", RPAREN:"bracket", LBRACKET:"bracket", RBRACKET:"bracket", LBRACE:"bracket", RBRACE:"bracket"}
const opTypes = new Set(["ADD","SUBTRACT","MULTIPLY","DIVIDE","ASSIGN","LESS","GREATER","EQUAL","NOT_EQUAL","LESS_EQUAL","GREATER_EQUAL"])

const totalDiff = {stream: 0, lezer: 0}
for (const [name, text] of Object.entries(cases)) {
  const f = join(dir, "case.brt"); writeFileSync(f, text)
  const ref = JSON.parse(execFileSync(python, ["-B", "tools/pylex.py", f], {env: {...process.env, PYTHONDONTWRITEBYTECODE: "1"}}).toString())
  const errCp = ref.ok ? Infinity : (ref.pos ?? Infinity)
  const want = (ref.tokens ?? []).map(([t, pos]) => [opTypes.has(t) ? "operator" : expect[t], pos])
  console.log(`\n### ${name}  ${ref.ok ? "lexer: OK" : "lexer: " + ref.error + " @cp" + ref.pos}`)
  if (!ref.ok && ref.pos == null) { console.log("  (lexer raises position-less ValueError; nothing to compare, cm still highlights tolerant token stream)"); continue }
  for (const [label, fn] of [["stream", streamTokens], ["lezer", lezerTokens]]) {
    const all = fn(text).map(([c, from]) => [c, cp(text, from)])
    const got = all.filter(([, p]) => p < errCp)
    const wantF = want.filter(([, p]) => p < errCp)
    const diffs = []
    const wm = new Map(wantF.map(([c, p]) => [p, c])), gm = new Map(got.filter(([c]) => c != "invalid").map(([c, p]) => [p, c]))
    for (const [p, c] of wm) if (gm.get(p) !== c) diffs.push(`@${p} lexer=${c} cm=${gm.get(p) ?? "-"}`)
    for (const [p, c] of gm) if (!wm.has(p)) diffs.push(`@${p} lexer=- cm=${c}`)
    const invalid = all.filter(([c]) => c == "invalid").map(([, p]) => p)
    const errCheck = ref.ok ? "" : ` | cm marks invalid at cp [${invalid.slice(0, 4)}]`
    console.log(`  ${label}: ${diffs.length ? "DIFF " + diffs.slice(0, 6).join("; ") : "match"} (${wantF.length} tokens)${errCheck}`)
    totalDiff[label] += diffs.length
  }
}
console.log("\nTOTAL mismatches:", totalDiff)

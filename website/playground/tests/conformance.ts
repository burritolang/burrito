// Lexer conformance: the editor's tokenizer (src/editor/language.ts) against the REAL lexer.py, token by token.
// Retained from the CodeMirror investigation. A lexer-valid input must give identical token starts and categories; for inputs the
// real lexer rejects, the editor must mark the offending character. A failure means lexical drift between Burrito and the editor.
//   node tests/conformance.ts          (BURRITO_ROOT defaults to the repository root, three levels above this file; BURRITO_PYTHON to <root>/.venv/bin/python or python3)
import {execFileSync} from "node:child_process"
import {existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync} from "node:fs"
import {tmpdir} from "node:os"
import {dirname, join, resolve} from "node:path"
import {fileURLToPath} from "node:url"
import {StringStream} from "@codemirror/language"
import {streamParser} from "../src/editor/language.ts"
import {examples} from "../src/app/examples.ts"

const here = dirname(fileURLToPath(import.meta.url))
const root = resolve(process.env.BURRITO_ROOT ?? join(here, "..", "..", ".."))
const python = process.env.BURRITO_PYTHON ?? (existsSync(join(root, ".venv/bin/python")) ? join(root, ".venv/bin/python") : "python3")
const work = mkdtempSync(join(tmpdir(), "burrito-conformance-"))

const cases: Record<string, string> = {
  "project main.brt": readFileSync(join(root, "main.brt"), "utf8"),
  "project source.brt": readFileSync(join(root, "source.brt"), "utf8"),
  "delims-multiline": "x = (1 +\n     2)\ny = [1,\n  2, 3,]\n",
  "operators": "z = a==b != c <= d >= e < f > g\nq = 1+2*3/4-5\n",
  "tab-indent": 'if x>=1:\n\tprintln("tab")\n',
  "keywords": "lambda return while true false in for else if\n",
  "call-spacing": "f ( 1 )\nprintln  (x)\nfoo\n",
  "strings-and-comments": "s = \"a // b\" // real comment\nt = 'it\\'\n",
  "unicode-identifiers": "名前 = 1\ncafé2 = é\n",
  "unicode-in-strings": 's = "🌯 👨‍👩‍👧‍👦 é"\nprintln(s)\n',
  // inputs the real lexer rejects with a position: the editor must flag the same character
  "unterminated-string": 'u = "abc\n',
  "bang": "if !x:\n    pass\n",
  "percent": "w = 5 % 2\n",
  "semicolon": "a = 1; b = 2\n",
  "emoji-identifier": "🌯 = 1\n",
  "dollar": "price = $5\n",
  "emoji-before-error": 'greeting = "🌯" + $5\n',
}
for (const example of examples) cases[`example: ${example.id}`] = example.source

const category: Record<string, string | null> = {keyword: "keyword", bool: "bool", string: "string", number: "number", operator: "operator", bracket: "bracket", punctuation: "punct", invalid: "invalid", comment: null}
const identifierLike = new Set(["variableName", "variableName.function", "variableName.function standard", "standard"])
const normalise = (name: string): string | null => (name in category ? category[name]! : identifierLike.has(name) ? "ident" : `?${name}`)
const expected: Record<string, string> = {IDENTIFIER: "ident", INTEGER: "number", STRING: "string", TRUE: "bool", FALSE: "bool", COMMA: "punct", COLON: "punct",
  IF: "keyword", ELSE: "keyword", WHILE: "keyword", FOR: "keyword", IN: "keyword", LAMBDA: "keyword", RETURN: "keyword",
  LPAREN: "bracket", RPAREN: "bracket", LBRACKET: "bracket", RBRACKET: "bracket", LBRACE: "bracket", RBRACE: "bracket"}
const operatorTypes = new Set(["ADD", "SUBTRACT", "MULTIPLY", "DIVIDE", "ASSIGN", "LESS", "GREATER", "EQUAL", "NOT_EQUAL", "LESS_EQUAL", "GREATER_EQUAL"])

const codePointsBefore = (text: string, utf16: number) => [...text.slice(0, utf16)].length

function editorTokens(text: string): Array<[string, number]> {
  const tokens: Array<[string, number]> = []
  let offset = 0
  for (const line of text.split("\n")) {
    const stream = new StringStream(line, 4, 4)
    while (!stream.eol()) {
      stream.start = stream.pos
      const name = streamParser.token(stream)
      if (name) { const c = normalise(name); if (c) tokens.push([c, codePointsBefore(text, offset + stream.start)]) }
      if (stream.pos === stream.start) stream.next()
    }
    offset += line.length + 1
  }
  return tokens
}

let mismatches = 0, checked = 0
for (const [name, text] of Object.entries(cases)) {
  const file = join(work, "case.brt")
  writeFileSync(file, text)
  const ref = JSON.parse(execFileSync(python, ["-B", join(here, "pylex.py"), file], {env: {...process.env, BURRITO_ROOT: root, PYTHONDONTWRITEBYTECODE: "1"}}).toString()) as
    {ok: boolean; tokens?: Array<[string, number, string]>; error?: string; pos?: number | null}
  if (!ref.ok && ref.pos == null) { console.log(`skip   ${name}: the lexer raises a position-less error (${ref.error})`); continue }
  const stopAt = ref.ok ? Infinity : ref.pos!
  const want = new Map((ref.tokens ?? []).filter(([, p]) => p < stopAt).map(([t, p]) => [p, operatorTypes.has(t) ? "operator" : expected[t]!]))
  const all = editorTokens(text)
  const got = new Map(all.filter(([c, p]) => p < stopAt && c !== "invalid").map(([c, p]) => [p, c]))
  const diffs: string[] = []
  for (const [p, c] of want) if (got.get(p) !== c) diffs.push(`@${p} lexer=${c} editor=${got.get(p) ?? "-"}`)
  for (const [p, c] of got) if (!want.has(p)) diffs.push(`@${p} lexer=- editor=${c}`)
  if (!ref.ok && !all.some(([c, p]) => c === "invalid" && p === stopAt)) diffs.push(`editor does not mark the rejected character at code point ${stopAt} (${ref.error})`)
  checked++
  if (diffs.length) { mismatches++; console.log(`FAIL   ${name}: ${diffs.slice(0, 5).join("; ")}`) }
  else console.log(`ok     ${name} (${want.size} tokens${ref.ok ? "" : `; lexer rejects at code point ${stopAt}, editor flags it`})`)
}
rmSync(work, {recursive: true, force: true})
console.log(`\nconformance: ${checked - mismatches}/${checked} inputs match the real lexer${mismatches ? " — LEXICAL DRIFT, update src/editor/language.ts" : ""}`)
process.exit(mismatches ? 1 : 0)

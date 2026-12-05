// Compatibility sweep: run every corpus program in Pyodide (Node) and compare with generated/results/native.json
// (the unmodified main.py under Burrito's own interpreter; produced by tools/native_reference.py).
//   node tools/node_compat.mjs [pass-count] [--record <file>]
// Exit status 1 if any program differs from native output WITHOUT being listed in corpus/known-differences.json.
// --record writes a compact, committable measurement record (environment, cold-start phases, per-program verdicts and timings).
import {readFileSync, readdirSync, writeFileSync, existsSync} from "node:fs"
import {fileURLToPath} from "node:url"
import {dirname, join} from "node:path"
import {mkdirSync} from "node:fs"
import os from "node:os"

const root = join(dirname(fileURLToPath(import.meta.url)), "..")
const t0 = performance.now()
const {loadPyodide} = await import(join(root, "public/pyodide/pyodide.mjs"))
const tImport = performance.now()
const phases = {importJsMs: tImport - t0}

let t = performance.now()
const pyodide = await loadPyodide({indexURL: join(root, "public/pyodide/") })
phases.loadPyodideMs = performance.now() - t
t = performance.now()
await pyodide.loadPackage("regex")
phases.loadRegexMs = performance.now() - t
t = performance.now()
const zip = readFileSync(join(root, "public/burrito-src.zip"))
pyodide.unpackArchive(new Uint8Array(zip), "zip", {extractDir: "/burrito"})
pyodide.FS.writeFile("/burrito/burrito_runner.py", readFileSync(join(root, "src/burrito_runner.py"), "utf8"))
phases.unpackMs = performance.now() - t
t = performance.now()
pyodide.runPython('import sys; sys.path.insert(0, "/burrito")')
const runner = pyodide.pyimport("burrito_runner")             // imports lexer, parser, evaluator, registry, regex
phases.importBurritoMs = performance.now() - t
phases.coldTotalMs = performance.now() - t0
phases.pythonVersion = pyodide.runPython("import sys; sys.version.split()[0]")
phases.regexVersion = pyodide.runPython("import regex; regex.__version__")
phases.heapMB = +(pyodide._module.HEAP8.length / 1048576).toFixed(0)

function execute(name, source, stdinText) {
  const lines = stdinText === null ? [] : stdinText.split("\n").slice(0, stdinText.endsWith("\n") ? -1 : undefined)
  let i = 0
  pyodide.setStdin({stdin: () => (i < lines.length ? lines[i++] : null), isatty: false})
  const decoder = new TextDecoder(); let out = ""
  pyodide.setStdout({write: (buf) => { out += decoder.decode(buf, {stream: true}); return buf.length }})
  pyodide.setStderr({write: (buf) => buf.length})
  const a = performance.now()
  const result = JSON.parse(runner.run(source, "<playground>"))
  const ms = performance.now() - a
  return {out, result, ms}
}

const dirs = [join(root, "corpus"), join(root, "generated/corpus")].filter(existsSync)
const where = {}
for (const dir of dirs) for (const f of readdirSync(dir)) if (f.endsWith(".brt")) where[f.slice(0, -4)] = join(dir, f.slice(0, -4))
const names = Object.keys(where).sort().filter(n => !n.startsWith("hang_"))
const nativePath = join(root, "generated/results/native.json")
if (!existsSync(nativePath)) { console.error("generated/results/native.json missing: run tools/native_reference.py first"); process.exit(2) }
const native = JSON.parse(readFileSync(nativePath, "utf8"))
const known = existsSync(join(root, "corpus/known-differences.json")) ? JSON.parse(readFileSync(join(root, "corpus/known-differences.json"), "utf8")) : {}
const ansi = /\x1b\[[0-9;]*m/g
const args = process.argv.slice(2)
const recordAt = args.includes("--record") ? args[args.indexOf("--record") + 1] : null
const passes = +(args.find(a => /^\d+$/.test(a)) || 2)
const rows = []
for (let pass = 0; pass < passes; pass++) {
  for (const name of names) {
    const source = readFileSync(where[name] + ".brt", "utf8")
    const sp = where[name] + ".stdin"
    const r = execute(name, source, existsSync(sp) ? readFileSync(sp, "utf8") : null)
    const n = native[name]
    // normalise the native transcript: strip ANSI, replace the scratch path with the playground label
    const nativeOut = n.stdout.replace(ansi, "").replace(/File "[^"]*source\.brt"/, 'File "<playground>"')
    let mine = r.out
    let exitCode = 0
    if (!r.result.ok) {
      if (r.result.kind === "burrito") { mine += r.result.text + "\n"; exitCode = r.result.exitCode }
      else { exitCode = 1 }
    }
    const nativeErrLine = (n.stderr.trim().split("\n").pop() || "")
    const sameOut = nativeOut === mine
    const sameErr = r.result.kind === "python" ? nativeErrLine === r.result.text
      : r.result.kind === "burrito-unformattable" ? n.stderr.includes("TypeError")   // formatter crash in native too
      : true
    const sameExit = r.result.kind === "burrito-unformattable" ? n.code === 1 : n.code === exitCode
    rows.push({pass, name, ms: +r.ms.toFixed(1), same: sameOut && sameErr && sameExit, sameOut, sameErr, sameExit, kind: r.result.ok ? "ok" : r.result.kind, code: r.result.code ?? null,
               nativeMs: n.ms, outBytes: r.out.length, detail: sameOut && sameErr && sameExit ? "" : {mine: mine.slice(0, 300), native: nativeOut.slice(0, 300), mineErr: r.result.text ?? "", nativeErr: nativeErrLine}})
  }
}
mkdirSync(join(root, "generated/results"), {recursive: true})
writeFileSync(join(root, "generated/results/pyodide-node.json"), JSON.stringify({phases, rows}, null, 1))
console.log("PHASES", JSON.stringify(Object.fromEntries(Object.entries(phases).map(([k, v]) => [k, typeof v === "number" ? +v.toFixed(1) : v]))))
const last = rows.filter(r => r.pass === passes - 1)
const unexpected = last.filter(r => !r.same && !(r.name in known))
const expectedDiffs = last.filter(r => !r.same && r.name in known)
const vanished = Object.keys(known).filter(n => last.some(r => r.name === n && r.same))
console.log(`\nCOMPAT: ${last.filter(r => r.same).length}/${last.length} programs identical to native (stdout transcript, diagnostics text, exit status)`)
console.log(`        ${expectedDiffs.length} known difference(s) (corpus/known-differences.json), ${unexpected.length} unexpected`)
for (const r of last) console.log(`${r.same ? "OK  " : r.name in known ? "KNWN" : "DIFF"} ${r.name.padEnd(38)} ${r.kind.padEnd(22)} ${String(r.code ?? "").padEnd(6)} run ${String(r.ms).padStart(7)} ms  (native process ${r.nativeMs} ms)`)
for (const r of last.filter(r => !r.same)) console.log("\nDIFF DETAIL", r.name, r.name in known ? "(known: " + known[r.name].slice(0, 80) + "...)" : "(UNEXPECTED)", JSON.stringify(r.detail, null, 1))
for (const n of vanished) console.log(`\nnote: known difference '${n}' did not reproduce here (the native environment's Unicode/regex versions may match Pyodide's)`)
const first = rows.filter(r => r.pass === 0), repeatable = first.every((r, i) => r.same === last[i].same && r.kind === last[i].kind)
console.log("\nrepeatable across passes (same verdict/kind in every program):", repeatable)
if (recordAt) {
  const rec = {
    note: "Measurement record written by tools/node_compat.mjs --record. Times are milliseconds on the machine below (Node, one process, Pyodide in-process).",
    recordedOn: new Date().toISOString().slice(0, 10),
    environment: {node: process.version, platform: `${os.platform()} ${os.arch()}`, cpus: os.cpus().length, pyodidePython: phases.pythonVersion, pyodideRegex: phases.regexVersion},
    coldStartMs: Object.fromEntries(Object.entries(phases).filter(([, v]) => typeof v === "number").map(([k, v]) => [k, +v.toFixed(1)])),
    summary: {programs: last.length, identical: last.filter(r => r.same).length, knownDifferences: expectedDiffs.map(r => r.name), unexpectedDifferences: unexpected.map(r => r.name), repeatable},
    programs: last.map(r => ({name: r.name, verdict: r.same ? "identical" : r.name in known ? "known-difference" : "DIFFERENT", kind: r.kind, code: r.code, pyodideMs: r.ms, nativeProcessMs: r.nativeMs, outputChars: r.outBytes}))}
  writeFileSync(recordAt, JSON.stringify(rec, null, 1) + "\n")
  console.log("record written:", recordAt)
}
setTimeout(() => process.exit(unexpected.length ? 1 : 0), 200)

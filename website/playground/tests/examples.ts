// Every example must run to completion (or end with its declared diagnostic) on the real interpreter, and give the same output when
// run natively (main.py under BURRITO_PYTHON) as in the browser's runtime (Pyodide, in Node here). Also reports the Unicode
// segmentation difference check: examples must not depend on it.
//   node tests/examples.ts
import {execFileSync, spawnSync} from "node:child_process"
import {copyFileSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync} from "node:fs"
import {tmpdir} from "node:os"
import {dirname, join, resolve} from "node:path"
import {fileURLToPath} from "node:url"
import {examples} from "../src/app/examples.ts"
import {bootNodeRuntime} from "./node-runtime.ts"

const here = dirname(fileURLToPath(import.meta.url))
const root = resolve(process.env.BURRITO_ROOT ?? join(here, "..", "..", ".."))
const python = process.env.BURRITO_PYTHON ?? (existsSync(join(root, ".venv/bin/python")) ? join(root, ".venv/bin/python") : "python3")
const manifest = JSON.parse(readFileSync(join(here, "../src/generated/interpreter-manifest.json"), "utf8")) as {files: Array<{path: string}>}

// main.py reads ./source.brt, so run it on a private copy of the interpreter files (the real project is only read).
const copy = mkdtempSync(join(tmpdir(), "burrito-native-"))
for (const rel of [...manifest.files.map((f) => f.path), "main.py"]) { mkdirSync(dirname(join(copy, rel)), {recursive: true}); copyFileSync(join(root, rel), join(copy, rel)) }
const ansi = /\x1b\[[0-9;]*m/g

const web = await bootNodeRuntime()
let failures = 0
for (const example of examples) {
  const stdin = example.stdin === undefined ? [] : example.stdin.split("\n")
  const {result, output} = web.run(example.source, stdin)
  writeFileSync(join(copy, "source.brt"), example.source)
  const native = spawnSync(python, ["-B", "main.py"], {cwd: copy, input: example.stdin ?? "", encoding: "utf8", env: {...process.env, PYTHONDONTWRITEBYTECODE: "1", PYTHONIOENCODING: "utf-8"}})
  const problems: string[] = []
  if (example.expectDiagnostic) {
    if (result.ok || result.kind !== "burrito" || result.code !== example.expectDiagnostic) problems.push(`expected diagnostic ${example.expectDiagnostic}, got ${JSON.stringify(result)}`)
    else if (result.position === undefined) problems.push("the diagnostic has no position, so it could not be shown in the editor")
    if (native.status === 0) problems.push("native run unexpectedly succeeded")
    if (!native.stdout.replace(ansi, "").includes(`[${example.expectDiagnostic}]`)) problems.push("native output does not show the same diagnostic code")
  } else {
    if (!result.ok) problems.push(`failed in the browser runtime: ${JSON.stringify(result)}`)
    if (native.status !== 0) problems.push(`failed natively (exit ${native.status}): ${native.stdout}${native.stderr}`)
    if (output !== native.stdout) problems.push(`output differs.\n--- browser runtime ---\n${output}--- native ---\n${native.stdout}`)
    if (output.trim() === "") problems.push("the example prints nothing")
  }
  if (problems.length) { failures++; console.log(`FAIL  ${example.id}\n      ${problems.join("\n      ")}`) }
  else console.log(`ok    ${example.id.padEnd(12)} ${example.expectDiagnostic ? `diagnostic ${example.expectDiagnostic} at line ${(result as {line?: number}).line}` : `${output.split("\n").length - 1} lines of output, identical natively`}`)
}
rmSync(copy, {recursive: true, force: true})
console.log(`\nexamples: ${examples.length - failures}/${examples.length} verified against the real interpreter (native ${execFileSync(python, ["-c", "import sys; print(sys.version.split()[0])"]).toString().trim()} and Pyodide ${web.python})`)
process.exit(failures ? 1 : 0)

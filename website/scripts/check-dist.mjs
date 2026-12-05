// Post-build check of what would be deployed (dist/): the production site must contain the app, the runtime and the interpreter
// package, and nothing else from the project (no research, virtual environment, dependencies, caches, sources of Burrito, maps).
import {spawnSync} from "node:child_process"
import {existsSync, readFileSync, readdirSync, statSync} from "node:fs"
import {dirname, join, relative, resolve} from "node:path"
import {fileURLToPath} from "node:url"
import {noticeProblems} from "./third-party-notices.mjs"


const site = resolve(dirname(fileURLToPath(import.meta.url)), "..")
const dist = join(site, "dist")
const info = JSON.parse(readFileSync(join(site, "src/generated/build-info.json"), "utf8"))
const manifest = JSON.parse(readFileSync(join(site, "src/generated/interpreter-manifest.json"), "utf8"))
const problems = []
const files = []
const walk = (dir) => { for (const name of readdirSync(dir)) { const p = join(dir, name); statSync(p).isDirectory() ? walk(p) : files.push(relative(dist, p)) } }
if (!existsSync(dist)) { console.error("dist/ does not exist: run vite build first"); process.exit(1) }
walk(dist)

for (const required of ["index.html", info.runtime.interpreterZip, `${info.runtime.pyodideDir}pyodide.mjs`, `${info.runtime.pyodideDir}pyodide.asm.wasm`, `${info.runtime.pyodideDir}python_stdlib.zip`, `${info.runtime.pyodideDir}pyodide-lock.json`])
  if (!files.includes(required)) problems.push(`missing from dist: ${required}`)
if (!files.some((f) => /^runtime\/pyodide-[\d.]+\/regex-.*\.whl$/.test(f))) problems.push("the regex wheel is missing from dist")
if (!files.some((f) => /^assets\/worker-.*\.js$/.test(f))) problems.push("the worker bundle is missing from dist")

const forbidden = [/(^|\/)research(\/|$)/, /(^|\/)\.venv(\/|$)/, /(^|\/)node_modules(\/|$)/, /__pycache__/, /\.pyc$/, /\.map$/, /\.DS_Store$/, /(^|\/)\.[^/]+/, /^src\//, /^scripts\//, /^tests\//, /^python\//]
for (const f of files) {
  if (forbidden.some((re) => re.test(f))) problems.push(`must not be deployed: ${f}`)
  if (f.endsWith(".py") || f.endsWith(".brt")) problems.push(`unexpected source file in dist: ${f}`)
}

// the interpreter package contains exactly the manifest's files, only Python sources, and nothing from the website
const zip = readFileSync(join(dist, info.runtime.interpreterZip))
const names = []
for (let i = 0; i + 46 <= zip.length; i++) {            // walk the zip central directory
  if (zip.readUInt32LE(i) === 0x02014b50) {
    const nameLength = zip.readUInt16LE(i + 28), extra = zip.readUInt16LE(i + 30), comment = zip.readUInt16LE(i + 32)
    names.push(zip.toString("utf8", i + 46, i + 46 + nameLength)); i += 45 + nameLength + extra + comment
  }
}
const expected = manifest.files.map((f) => f.path).sort()
if (JSON.stringify(names.sort()) !== JSON.stringify(expected)) problems.push(`interpreter package contents differ from the manifest: ${names.length} vs ${expected.length} files`)
if (!names.every((n) => n.endsWith(".py") && !n.startsWith("website/"))) problems.push("interpreter package contains non-Python or website files")
if (!info.runtime.interpreterZip.includes(manifest.sourceHash.slice(0, 12))) problems.push("interpreter package file name does not carry its source hash")

for (const f of files.filter((f) => /\.(html|js|css|json|txt)$/.test(f) && !f.includes("pyodide-lock"))) {
  const text = readFileSync(join(dist, f), "utf8")
  if (/\/Users\/|\/private\/tmp\//.test(text)) problems.push(`machine-specific path inside ${f}`)
}

// The memory ceiling (src/runtime/worker.ts) is only sufficient while no shipped WebAssembly code can grow memory by itself.
// Scan every binary that would be deployed; the scanner fails closed (growth instruction, undecodable code, nothing found).
const binaries = files.filter((f) => /\.(wasm|whl|so)$/.test(f)).map((f) => join(dist, f))
if (!binaries.some((f) => f.endsWith("pyodide.asm.wasm"))) problems.push("memory-growth scan: pyodide.asm.wasm not found in dist")
else {
  const scan = spawnSync(process.env.SCAN_PYTHON || "python3", ["-I", join(site, "scripts/scan_wasm_memory_grow.py"), "-q", ...binaries], {encoding: "utf8"})
  if (scan.error) problems.push(`memory-growth scan could not run: ${scan.error.message}`)
  else if (scan.status !== 0) problems.push(`memory-growth scan failed (the memory ceiling's assumption no longer holds; see README "What the memory ceiling is"):\n    ${(scan.stdout + scan.stderr).trim().split("\n").join("\n    ")}`)
}

// Third-party notices must ship with the site, be complete for what is shipped (every bundled npm package, Pyodide and the software
// built into it, the regex wheel) and be current for the shipped runtime versions. See scripts/third-party-notices.mjs.
if (!files.includes("THIRD-PARTY-NOTICES.txt")) problems.push("THIRD-PARTY-NOTICES.txt is missing from dist (run npm run assets)")
else problems.push(...noticeProblems(readFileSync(join(dist, "THIRD-PARTY-NOTICES.txt"), "utf8"), {runtimeDir: join(dist, info.runtime.pyodideDir)}).map((p) => `third-party notices: ${p}`))

if (problems.length) { console.error("dist check FAILED:\n  " + problems.join("\n  ")); process.exit(1) }
console.log(`dist check passed: ${files.length} files; interpreter package ${names.length} Python files (${manifest.sourceHash.slice(0, 12)}); no research, environment, dependency or cache files; ${binaries.length} WebAssembly binaries have no memory.grow; third-party notices complete`)

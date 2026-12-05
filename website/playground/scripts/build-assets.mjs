// Generates everything the playground needs from Burrito itself. Runs before `vite` (see package.json), and is safe to re-run.
//
//   1. src/generated/language-metadata.json   keywords, atoms and builtins read from Burrito (lexer.KEYWORDS, lexer.BOOLEANS,
//                                              stdlib.registry.get_functions()) by scripts/export_language_metadata.py
//   2. public/runtime/burrito-<hash>.zip       the interpreter sources, selected by scripts/pack_burrito.py (reachability from the
//                                              playground runner python/burrito_runner.py; nothing is copied by hand)
//   3. public/runtime/pyodide-<version>/       Pyodide runtime files from node_modules, plus the `regex` wheel Burrito needs,
//                                              downloaded once and verified against the sha256 in Pyodide's own lock file
//   4. src/generated/build-info.json           what the status bar shows (Burrito source hash, file count, Pyodide/Python versions)
//
// Modes:
//   (default)     everything above: used by dev, build and test.
//   --metadata    only what type checking and the editor need (1 and 4, plus the interpreter manifest). Nothing is copied into
//                 public/ and nothing is downloaded, so it is quick and works without network access. Run by `npm run typecheck`.
//
// Environment:
//   BURRITO_ROOT    the Burrito project (default: two directories above this one, i.e. the repository root)
//   BURRITO_PYTHON  interpreter that can import Burrito, i.e. with the `regex` package (default: <root>/.venv/bin/python if it
//                   exists, otherwise `python3`). Only the metadata export imports Burrito; packing needs plain Python.
//   PYODIDE_WHEEL_BASE  override the download location of the regex wheel (must end with /)
import {execFileSync} from "node:child_process"
import {createHash} from "node:crypto"
import {copyFileSync, existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync} from "node:fs"
import {tmpdir} from "node:os"
import {dirname, join, resolve} from "node:path"
import {fileURLToPath} from "node:url"

const site = resolve(dirname(fileURLToPath(import.meta.url)), "..")
const root = resolve(process.env.BURRITO_ROOT ?? join(site, "..", ".."))      // website/playground/ -> the repository root
const venvPython = join(root, ".venv/bin/python")
const python = process.env.BURRITO_PYTHON ?? (existsSync(venvPython) ? venvPython : "python3")
const metadataOnly = process.argv.includes("--metadata")
const generated = join(site, "src/generated")
const runtime = join(site, "public/runtime")
mkdirSync(generated, {recursive: true})
if (!metadataOnly) mkdirSync(runtime, {recursive: true})

const sha256 = (buffer) => createHash("sha256").update(buffer).digest("hex")
const py = (args, interpreter = python) => execFileSync(interpreter, ["-B", ...args], {encoding: "utf8", env: {...process.env, PYTHONDONTWRITEBYTECODE: "1"}}).trim()
const step = (message) => console.log(`[assets] ${message}`)

if (!existsSync(join(root, "lexer.py")) || !existsSync(join(root, "stdlib"))) {
  console.error(`[assets] ${root} does not look like the Burrito project (set BURRITO_ROOT)`)
  process.exit(1)
}

// 1. language metadata -------------------------------------------------------------------------------------------------
try {
  step(py([join(site, "scripts/export_language_metadata.py"), root, join(generated, "language-metadata.json")]))
} catch (error) {
  console.error(`[assets] metadata export failed with ${python}. It must be able to import Burrito (needs the 'regex' package); set BURRITO_PYTHON.\n${error.stderr ?? error.message}`)
  process.exit(1)
}

// 2. interpreter package -----------------------------------------------------------------------------------------------
const scratch = metadataOnly ? mkdtempSync(join(tmpdir(), "burrito-pack-")) : runtime
const tmpZip = join(scratch, ".burrito-pack.tmp.zip"), manifestPath = join(generated, "interpreter-manifest.json")
step(py([join(site, "scripts/pack_burrito.py"), root, tmpZip, manifestPath, "--runner", join(site, "python/burrito_runner.py")], "python3"))
const manifest = JSON.parse(readFileSync(manifestPath, "utf8"))
const zipName = `burrito-${manifest.sourceHash.slice(0, 12)}.zip`
if (metadataOnly) rmSync(scratch, {recursive: true})
else {
  for (const old of readdirSync(runtime)) if (/^burrito-[0-9a-f]+\.zip$/.test(old) && old !== zipName) rmSync(join(runtime, old))
  copyFileSync(tmpZip, join(runtime, zipName))
  rmSync(tmpZip)
}

// 3. Pyodide runtime + regex wheel --------------------------------------------------------------------------------------
const pyodideSource = join(site, "node_modules/pyodide")
if (!existsSync(join(pyodideSource, "pyodide.asm.wasm"))) {
  console.error("[assets] node_modules/pyodide is missing: run `npm ci` first")
  process.exit(1)
}
const pyodideVersion = JSON.parse(readFileSync(join(pyodideSource, "package.json"), "utf8")).version
const pyodideDirName = `pyodide-${pyodideVersion}`
const pyodideTarget = join(runtime, pyodideDirName)
if (!metadataOnly) {
  mkdirSync(pyodideTarget, {recursive: true})
  for (const old of readdirSync(runtime)) if (/^pyodide-/.test(old) && old !== pyodideDirName) rmSync(join(runtime, old), {recursive: true})
  for (const file of ["pyodide.mjs", "pyodide.asm.mjs", "pyodide.asm.wasm", "python_stdlib.zip", "pyodide-lock.json"]) copyFileSync(join(pyodideSource, file), join(pyodideTarget, file))
}
const lock = JSON.parse(readFileSync(join(metadataOnly ? pyodideSource : pyodideTarget, "pyodide-lock.json"), "utf8"))
const wheel = lock.packages.regex
if (!wheel) { console.error("[assets] regex is not in pyodide-lock.json"); process.exit(1) }
const wheelPath = join(pyodideTarget, wheel.file_name)
if (metadataOnly) {
  // nothing to fetch: the wheel's name and version come from Pyodide's lock file
} else if (existsSync(wheelPath) && sha256(readFileSync(wheelPath)) === wheel.sha256) {
  step(`${wheel.file_name}: present, sha256 verified`)
} else {
  const base = process.env.PYODIDE_WHEEL_BASE ?? `https://cdn.jsdelivr.net/pyodide/v${pyodideVersion}/full/`
  step(`downloading ${base}${wheel.file_name}`)
  const response = await fetch(base + wheel.file_name)
  if (!response.ok) { console.error(`[assets] download failed: HTTP ${response.status}`); process.exit(1) }
  const bytes = Buffer.from(await response.arrayBuffer())
  if (sha256(bytes) !== wheel.sha256) { console.error(`[assets] sha256 mismatch for ${wheel.file_name}`); process.exit(1) }
  writeFileSync(wheelPath, bytes)
  step(`${wheel.file_name}: ${bytes.length} bytes, sha256 verified`)
}

// 4. build info --------------------------------------------------------------------------------------------------------
const info = {
  burrito: {sourceHash: manifest.sourceHash, shortHash: manifest.sourceHash.slice(0, 7), fileCount: manifest.fileCount, totalBytes: manifest.totalBytes, entryModules: manifest.entryModules},
  runtime: {pyodideVersion, python: lock.info.python, regexVersion: wheel.version, pyodideDir: `runtime/${pyodideDirName}/`, interpreterZip: `runtime/${zipName}`},
}
writeFileSync(join(generated, "build-info.json"), JSON.stringify(info, null, 2) + "\n")
step(`${metadataOnly ? "(metadata only) " : ""}Burrito sources ${info.burrito.shortHash} (${info.burrito.fileCount} files), Pyodide ${pyodideVersion} / Python ${lock.info.python} / regex ${wheel.version}`)

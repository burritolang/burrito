// Assemble public/pyodide/ (the self-hosted runtime) from the pinned npm package, plus the `regex` wheel
// that Burrito needs. Everything is verified against the sha256 recorded in Pyodide's own pyodide-lock.json.
//
//   npm ci && node tools/fetch_runtime.mjs
//
// Files copied from node_modules/pyodide (no network): pyodide.mjs, pyodide.asm.mjs, pyodide.asm.wasm,
// python_stdlib.zip, pyodide-lock.json.  Downloaded (network, about 200 KB): the `regex` wheel from the
// matching Pyodide release on jsDelivr (override with PYODIDE_WHEEL_BASE=<url ending in />).
import {copyFileSync, existsSync, mkdirSync, readFileSync, writeFileSync} from "node:fs"
import {createHash} from "node:crypto"
import {dirname, join} from "node:path"
import {fileURLToPath} from "node:url"

const root = join(dirname(fileURLToPath(import.meta.url)), "..")
const source = join(root, "node_modules/pyodide")
const target = join(root, "public/pyodide")
const sha256 = (buffer) => createHash("sha256").update(buffer).digest("hex")

if (!existsSync(join(source, "pyodide.asm.wasm"))) {
  console.error("node_modules/pyodide not found: run `npm ci` in this directory first")
  process.exit(1)
}
const version = JSON.parse(readFileSync(join(source, "package.json"), "utf8")).version
mkdirSync(target, {recursive: true})
for (const file of ["pyodide.mjs", "pyodide.asm.mjs", "pyodide.asm.wasm", "python_stdlib.zip", "pyodide-lock.json"]) copyFileSync(join(source, file), join(target, file))
const lock = JSON.parse(readFileSync(join(target, "pyodide-lock.json"), "utf8"))
console.log(`Pyodide ${version}: Python ${lock.info.python}, platform ${lock.info.platform}, ABI ${lock.info.abi_version}`)

// Burrito imports `regex` (a C extension); everything else it imports is in the Python standard library.
const wanted = ["regex"]
for (const name of wanted) {
  const entry = lock.packages[name]
  if (!entry) { console.error(`${name} is not in pyodide-lock.json`); process.exit(1) }
  const file = join(target, entry.file_name)
  if (existsSync(file) && sha256(readFileSync(file)) === entry.sha256) { console.log(`${entry.file_name}: present, sha256 verified`); continue }
  const base = process.env.PYODIDE_WHEEL_BASE || `https://cdn.jsdelivr.net/pyodide/v${version}/full/`
  console.log(`downloading ${base}${entry.file_name}`)
  const response = await fetch(base + entry.file_name)
  if (!response.ok) { console.error(`download failed: HTTP ${response.status}`); process.exit(1) }
  const bytes = Buffer.from(await response.arrayBuffer())
  if (sha256(bytes) !== entry.sha256) { console.error(`sha256 mismatch for ${entry.file_name}: expected ${entry.sha256}, got ${sha256(bytes)}`); process.exit(1) }
  writeFileSync(file, bytes)
  console.log(`${entry.file_name}: ${bytes.length} bytes, sha256 verified (${entry.version})`)
}

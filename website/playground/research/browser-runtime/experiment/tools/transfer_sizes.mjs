// What a first-time visitor downloads, raw / gzip-9 / brotli-11 (computed locally; a real host's compression level will differ).
//   node tools/transfer_sizes.mjs [--json out.json]     (needs public/ from fetch_runtime.mjs and pack_burrito.py)
import {readFileSync, readdirSync, writeFileSync} from "node:fs"
import zlib from "node:zlib"
const dir = new URL("../public/", import.meta.url).pathname
const src = new URL("../src/", import.meta.url).pathname
const wheel = readdirSync(dir + "pyodide").find(f => f.endsWith(".whl"))
const files = [[dir + "pyodide/pyodide.mjs"], [dir + "pyodide/pyodide.asm.mjs"], [dir + "pyodide/pyodide.asm.wasm"], [dir + "pyodide/python_stdlib.zip"],
  [dir + "pyodide/pyodide-lock.json"], [dir + "pyodide/" + wheel], [dir + "burrito-src.zip"], [src + "burrito_runner.py"], [src + "worker.js"], [src + "client.js"]]
const rows = []
console.log("file".padEnd(62), "raw KB".padStart(9), "gzip-9 KB".padStart(10), "brotli-11 KB".padStart(13))
for (const [f] of files) {
  const b = readFileSync(f), g = zlib.gzipSync(b, {level: 9}).length, br = zlib.brotliCompressSync(b, {params: {[zlib.constants.BROTLI_PARAM_QUALITY]: 11, [zlib.constants.BROTLI_PARAM_SIZE_HINT]: b.length}}).length
  rows.push({file: f.replace(/^.*\/(public|src)\//, ""), rawBytes: b.length, gzipBytes: g, brotliBytes: br})
  console.log(rows.at(-1).file.padEnd(62), (b.length / 1024).toFixed(0).padStart(9), (g / 1024).toFixed(0).padStart(10), (br / 1024).toFixed(0).padStart(13))
}
const tot = rows.reduce((a, r) => [a[0] + r.rawBytes, a[1] + r.gzipBytes, a[2] + r.brotliBytes], [0, 0, 0])
console.log("TOTAL".padEnd(62), (tot[0] / 1024).toFixed(0).padStart(9), (tot[1] / 1024).toFixed(0).padStart(10), (tot[2] / 1024).toFixed(0).padStart(13))
console.log("total MB: raw", (tot[0] / 1048576).toFixed(1), " gzip", (tot[1] / 1048576).toFixed(1), " brotli", (tot[2] / 1048576).toFixed(1))
const out = process.argv.includes("--json") ? process.argv[process.argv.indexOf("--json") + 1] : null
if (out) writeFileSync(out, JSON.stringify({files: rows, totalBytes: {raw: tot[0], gzip: tot[1], brotli: tot[2]}}, null, 1) + "\n")

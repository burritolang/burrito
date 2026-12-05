// Raw / gzip / brotli sizes of everything in dist/, grouped by what the page needs when.
// Usage: node scripts/measure-dist.mjs   (after `npm run build`)
import {readdirSync, readFileSync, statSync} from "node:fs"
import {join, relative} from "node:path"
import {gzipSync, brotliCompressSync, constants} from "node:zlib"

const dist = new URL("../dist/", import.meta.url).pathname
const walk = (dir) => readdirSync(dir).flatMap((name) => {
  const path = join(dir, name)
  return statSync(path).isDirectory() ? walk(path) : [path]
})
const kb = (n) => (n / 1024).toFixed(1).padStart(9) + " KB"
const rows = walk(dist).map((path) => {
  const data = readFileSync(path)
  const rel = relative(dist, path)
  const group = rel.startsWith("runtime/") ? "runtime" : "page"
  return {rel, group, raw: data.length, gzip: gzipSync(data, {level: 9}).length, brotli: brotliCompressSync(data, {params: {[constants.BROTLI_PARAM_QUALITY]: 11}}).length}
}).sort((a, b) => a.group.localeCompare(b.group) || b.raw - a.raw)

for (const group of ["page", "runtime"]) {
  const subset = rows.filter((r) => r.group === group)
  console.log(`\n${group === "page" ? "Page (loaded before the editor is usable)" : "Runtime (loaded in the background by the worker)"}`)
  console.log("  " + "file".padEnd(58) + "      raw       gzip     brotli")
  for (const r of subset) console.log("  " + r.rel.padEnd(52) + kb(r.raw) + kb(r.gzip) + kb(r.brotli))
  const sum = (key) => subset.reduce((n, r) => n + r[key], 0)
  console.log("  " + "TOTAL".padEnd(52) + kb(sum("raw")) + kb(sum("gzip")) + kb(sum("brotli")))
}

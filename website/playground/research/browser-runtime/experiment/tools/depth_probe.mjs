import {readFileSync} from "node:fs"
import {fileURLToPath} from "node:url"
import {dirname, join} from "node:path"
const root = join(dirname(fileURLToPath(import.meta.url)), "..")
const {loadPyodide} = await import(join(root, "public/pyodide/pyodide.mjs"))
const py = await loadPyodide({indexURL: join(root, "public/pyodide/")}); await py.loadPackage("regex")
py.unpackArchive(new Uint8Array(readFileSync(join(root, "public/burrito-src.zip"))), "zip", {extractDir: "/burrito"})
py.FS.writeFile("/burrito/burrito_runner.py", readFileSync(join(root, "src/burrito_runner.py"), "utf8"))
py.runPython('import sys; sys.path.insert(0, "/burrito")'); const runner = py.pyimport("burrito_runner")
py.setStdout({write: b => b.length}); py.setStderr({write: b => b.length})
for (const depth of [100, 400, 1000, 3000]) {
  const src = "x = " + "(".repeat(depth) + "1" + ")".repeat(depth) + "\nprintln(x)\n"
  let line; try { const r = JSON.parse(runner.run(src)); line = `${r.kind ?? "ok"} ${r.name ?? ""} ${(r.text ?? "").slice(0, 60)}` } catch (e) { line = "HOST EXCEPTION " + String(e).slice(0, 100) }
  console.log(depth, line)
}
console.log("recursion limit in Pyodide:", py.runPython("import sys; sys.getrecursionlimit()"))
setTimeout(() => process.exit(0), 300)

// Test helper: the SAME packaged interpreter and adapter the browser worker uses, hosted by Pyodide in Node.
// (The worker itself is browser code and is exercised in a real browser; this runs the same Python on the same Pyodide build.)
import {readFileSync} from "node:fs"
import {dirname, join} from "node:path"
import {fileURLToPath} from "node:url"
import type {AdapterResult} from "../src/runtime/protocol.ts"

const site = join(dirname(fileURLToPath(import.meta.url)), "..")
const info = JSON.parse(readFileSync(join(site, "src/generated/build-info.json"), "utf8"))

export interface NodeRuntime {
  python: string
  /** Run a program; returns the structured result and everything written to standard output. */
  run(source: string, stdin?: string[]): {result: AdapterResult; output: string}
  heapMB(): number
}

export async function bootNodeRuntime(): Promise<NodeRuntime> {
  const base = join(site, "public", info.runtime.pyodideDir)
  const {loadPyodide} = await import(join(base, "pyodide.mjs"))
  const pyodide = await loadPyodide({indexURL: base + "/", stdout: () => {}, stderr: () => {}})
  await pyodide.loadPackage("regex")
  pyodide.unpackArchive(new Uint8Array(readFileSync(join(site, "public", info.runtime.interpreterZip))), "zip", {extractDir: "/burrito"})
  pyodide.FS.writeFile("/burrito/burrito_runner.py", readFileSync(join(site, "python/burrito_runner.py"), "utf8"))
  pyodide.runPython('import sys\nsys.path.insert(0, "/burrito")')
  const runner = pyodide.pyimport("burrito_runner")
  return {
    python: String(pyodide.runPython("import sys; sys.version.split()[0]")),
    heapMB: () => Math.round(pyodide._module.HEAP8.length / 1048576),
    run(source, stdin = []) {
      let next = 0
      pyodide.setStdin({stdin: () => (next < stdin.length ? stdin[next++] : null), isatty: false})
      const decoder = new TextDecoder()
      let output = ""
      pyodide.setStdout({write: (bytes: Uint8Array) => { output += decoder.decode(bytes, {stream: true}); return bytes.length }})
      pyodide.setStderr({write: (bytes: Uint8Array) => bytes.length})
      const result = JSON.parse(runner.run(source, "<playground>")) as AdapterResult
      return {result, output: output + decoder.decode()}
    },
  }
}

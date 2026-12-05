// Module Web Worker hosting Pyodide and the packaged Burrito interpreter. It knows nothing about the editor or the page.
// Pyodide 314 requires a module worker (no importScripts).
import type {AdapterResult, FromWorker, InitMessage, RunMessage, ToWorker} from "./protocol.ts"

interface Runner { run(source: string, path: string): string }
interface PyodideLike {
  loadPackage(name: string): Promise<unknown>
  unpackArchive(data: ArrayBuffer | Uint8Array, format: string, options?: {extractDir?: string}): void
  FS: {writeFile(path: string, data: string): void}
  runPython(code: string): unknown
  pyimport(name: string): Runner
  setStdin(options: {stdin: () => string | null; isatty?: boolean}): void
  setStdout(options: {write: (bytes: Uint8Array) => number}): void
  setStderr(options: {write: (bytes: Uint8Array) => number}): void
  _module: {HEAP8: {length: number}}
}

// `self` is typed for the DOM here; the worker uses only these two members.
const scope = self as unknown as {postMessage(message: FromWorker): void; onmessage: ((event: MessageEvent<ToWorker>) => void) | null}
const send = (message: FromWorker): void => scope.postMessage(message)
const heapMB = (p: PyodideLike): number => Math.round(p._module.HEAP8.length / 1048576)

let pyodide: PyodideLike | null = null
let runner: Runner | null = null

scope.onmessage = async (event) => {
  const message = event.data
  try {
    if (message.type === "init") await init(message)
    else if (message.type === "run") run(message)
  } catch (error) {
    send({type: "fatal", runId: message.type === "run" ? message.runId : undefined, error: String((error as Error)?.stack ?? error)})
  }
}

/**
 * Refuse WebAssembly.Memory.grow beyond a ceiling. Emscripten (which Pyodide is built with) grows its heap only through
 * wasmMemory.grow() and treats a thrown error as "out of memory": malloc returns NULL and Python raises MemoryError, even
 * for one huge allocation. This must run before Pyodide is instantiated, and it limits only WebAssembly linear memory.
 * It is sufficient here only because the Pyodide and `regex` binaries contain no memory.grow instruction; a module that
 * grew memory with that instruction would bypass it. Not a security boundary.
 */
function capWasmMemory(maxMB: number): void {
  const proto = WebAssembly.Memory.prototype
  const grow = proto.grow
  proto.grow = function (this: WebAssembly.Memory, pages: number): number {
    if (this.buffer.byteLength + pages * 65536 > maxMB * 1048576) throw new RangeError(`WebAssembly memory limit of ${maxMB} MiB reached`)
    return grow.call(this, pages)
  }
}

/**
 * Pyodide does not reject when one of its files cannot be fetched (a missing or blocked pyodide.asm.wasm leaves loadPyodide()
 * pending forever; verified in Chromium), so the page would only notice after the start-up timeout. While initialising,
 * wrap fetch so a failed or non-2xx response is reported at once, naming the file. Returns the function that undoes it.
 */
function reportFetchFailures(): () => void {
  const nativeFetch = self.fetch.bind(self)
  self.fetch = async (input: RequestInfo | URL, init?: RequestInit): Promise<Response> => {
    const url = typeof input === "string" ? input : input instanceof URL ? input.href : input.url
    try {
      const response = await nativeFetch(input, init)
      if (!response.ok) throw new Error(`HTTP ${response.status}`)
      return response
    } catch (error) {
      send({type: "fatal", error: `could not load ${url.split("/").pop()?.split("?")[0] ?? url} (${error instanceof Error ? error.message : String(error)})`})
      throw error
    }
  }
  return () => { self.fetch = nativeFetch }
}

async function init(message: InitMessage): Promise<void> {
  const restoreFetch = reportFetchFailures()
  try { await load(message) } finally { restoreFetch() }
}

async function load({pyodideBase, interpreterZip, runnerSource, maxMemoryMB}: InitMessage): Promise<void> {
  const started = performance.now()
  capWasmMemory(maxMemoryMB)
  const {loadPyodide} = (await import(/* @vite-ignore */ pyodideBase + "pyodide.mjs")) as {loadPyodide(options: object): Promise<PyodideLike>}
  const quiet = () => {}                                           // keep Pyodide's loading chatter out of the console
  const instance = await loadPyodide({indexURL: pyodideBase, stdout: quiet, stderr: quiet})
  const loadPyodideMs = performance.now() - started

  let t = performance.now()
  await instance.loadPackage("regex")                              // Burrito's only non-standard-library dependency
  const loadRegexMs = performance.now() - t

  t = performance.now()
  const response = await fetch(interpreterZip)
  if (!response.ok) throw new Error(`could not fetch the Burrito package (${response.status})`)
  instance.unpackArchive(await response.arrayBuffer(), "zip", {extractDir: "/burrito"})
  instance.FS.writeFile("/burrito/burrito_runner.py", runnerSource)
  instance.runPython('import sys\nsys.path.insert(0, "/burrito")')
  runner = instance.pyimport("burrito_runner")                     // imports lexer, parser, evaluator, registry, regex
  const loadInterpreterMs = performance.now() - t

  pyodide = instance
  const python = String(instance.runPython("import sys; sys.version.split()[0]"))
  send({type: "ready", python, timings: {loadPyodideMs, loadRegexMs, loadInterpreterMs, totalMs: performance.now() - started, heapMB: heapMB(instance)}})
}

function run({runId, source, stdin}: RunMessage): void {
  if (!pyodide || !runner) throw new Error("the runtime is not initialised")
  let next = 0
  pyodide.setStdin({stdin: () => (next < stdin.length ? stdin[next++]! : null), isatty: false})   // null = end of input
  const decoder = new TextDecoder()
  let buffer = ""
  let lastFlush = performance.now()
  const flush = () => { if (buffer) { send({type: "stdout", runId, text: buffer}); buffer = "" } lastFlush = performance.now() }
  // Batched: at most about one message per 30 ms or 8 KB, so a print-heavy program cannot flood the page, yet output is incremental.
  pyodide.setStdout({write: (bytes) => { buffer += decoder.decode(bytes, {stream: true}); if (buffer.length > 8192 || performance.now() - lastFlush > 30) flush(); return bytes.length }})
  pyodide.setStderr({write: (bytes) => bytes.length})
  const started = performance.now()
  const result = JSON.parse(runner.run(source, "<playground>")) as AdapterResult
  buffer += decoder.decode()
  flush()
  send({type: "done", runId, result, ms: performance.now() - started, heapMB: heapMB(pyodide)})
}

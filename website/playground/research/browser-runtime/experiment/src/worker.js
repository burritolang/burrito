// Web Worker hosting Pyodide + the packaged Burrito interpreter. MODULE worker (Pyodide 314 rejects classic workers).
//   main -> worker: {type:"init", base, zip, runner, interruptBuffer?}  {type:"run", id, source, stdin[], path?}
//   worker -> main: {type:"ready", timings}  {type:"stdout", id, text}  {type:"done", id, result, ms, heapMB}  {type:"fatal", error}
let pyodide = null, runner = null

self.onmessage = async (event) => {
  const m = event.data
  try {
    if (m.type === "init") await init(m)
    else if (m.type === "run") run(m)
  } catch (error) {
    postMessage({type: "fatal", id: m.id, error: String(error && error.stack || error)})
  }
}

async function init({base, zip, runner: runnerUrl, interruptBuffer}) {
  const t0 = performance.now(), timings = {}
  const {loadPyodide} = await import(base + "pyodide.mjs")
  pyodide = await loadPyodide({indexURL: base})
  timings.loadPyodideMs = performance.now() - t0
  let t = performance.now()
  await pyodide.loadPackage("regex")
  timings.loadRegexMs = performance.now() - t
  t = performance.now()
  const [zipBuf, runnerSrc] = await Promise.all([fetch(zip).then(r => r.arrayBuffer()), fetch(runnerUrl).then(r => r.text())])
  pyodide.unpackArchive(zipBuf, "zip", {extractDir: "/burrito"})
  pyodide.FS.writeFile("/burrito/burrito_runner.py", runnerSrc)
  timings.fetchAndUnpackMs = performance.now() - t
  t = performance.now()
  pyodide.runPython('import sys; sys.path.insert(0, "/burrito")')
  runner = pyodide.pyimport("burrito_runner")
  timings.importBurritoMs = performance.now() - t
  if (interruptBuffer) pyodide.setInterruptBuffer(interruptBuffer)
  timings.totalMs = performance.now() - t0
  timings.heapMB = +(pyodide._module.HEAP8.length / 1048576).toFixed(0)
  postMessage({type: "ready", timings})
}

function run({id, source, stdin = [], path = "<playground>"}) {
  let i = 0
  pyodide.setStdin({stdin: () => (i < stdin.length ? stdin[i++] : null), isatty: false})
  const decoder = new TextDecoder()
  let buffer = "", last = performance.now()
  const flush = () => { if (buffer) { postMessage({type: "stdout", id, text: buffer}); buffer = "" } last = performance.now() }
  // batched: at most one message per ~30 ms or 8 KB, so a print-heavy program cannot flood the main thread
  pyodide.setStdout({write: (bytes) => { buffer += decoder.decode(bytes, {stream: true}); if (buffer.length > 8192 || performance.now() - last > 30) flush(); return bytes.length }})
  pyodide.setStderr({write: (bytes) => bytes.length})
  const t = performance.now()
  const result = JSON.parse(runner.run(source, path))
  flush()
  postMessage({type: "done", id, result, ms: performance.now() - t, heapMB: +(pyodide._module.HEAP8.length / 1048576).toFixed(0)})
}

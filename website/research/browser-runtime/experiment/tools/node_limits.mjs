// Resource-limit probes in Node (isolated from the browser): memory high-water mark, out-of-memory behaviour, runaway growth rate.
// usage: node tools/node_limits.mjs <probe>   where probe = highwater | oom | growth
import {readFileSync} from "node:fs"
import {fileURLToPath} from "node:url"
import {dirname, join} from "node:path"
import {Worker, isMainThread, workerData, parentPort} from "node:worker_threads"

const root = join(dirname(fileURLToPath(import.meta.url)), "..")

async function boot() {
  const {loadPyodide} = await import(join(root, "public/pyodide/pyodide.mjs"))
  const pyodide = await loadPyodide({indexURL: join(root, "public/pyodide/"), stdout: () => {}, stderr: () => {}})
  await pyodide.loadPackage("regex")
  pyodide.unpackArchive(new Uint8Array(readFileSync(join(root, "public/burrito-src.zip"))), "zip", {extractDir: "/burrito"})
  pyodide.FS.writeFile("/burrito/burrito_runner.py", readFileSync(join(root, "src/burrito_runner.py"), "utf8"))
  pyodide.runPython('import sys; sys.path.insert(0, "/burrito")')
  const runner = pyodide.pyimport("burrito_runner")
  pyodide.setStdin({stdin: () => null, isatty: false}); pyodide.setStdout({write: (b) => b.length}); pyodide.setStderr({write: (b) => b.length})
  const heap = () => +(pyodide._module.HEAP8.length / 1048576).toFixed(0)
  const run = (src) => { const t = performance.now(); let r; try { r = JSON.parse(runner.run(src, "<playground>")) } catch (e) { r = {ok: false, kind: "host-exception", text: String(e).slice(0, 200)} } return {ms: Math.round(performance.now() - t), heapMB: heap(), ...r} }
  return {run, heap}
}

if (!isMainThread) {                      // worker thread: run a runaway program until the parent terminates us
  const {run} = await boot()
  parentPort.postMessage({ready: true})
  run(workerData.program)
  parentPort.postMessage({finished: true})
} else {
  const probe = process.argv[2]
  const mb = (b) => Math.round(b / 1048576)
  if (probe === "highwater") {
    const {run, heap} = await boot()
    console.log("start heap", heap(), "MB; rss", mb(process.memoryUsage().rss), "MB")
    console.log("alloc 1.2 GB list :", JSON.stringify(run("big = [0] * 150000000\nprintln(length(big))\n")))
    console.log("rss after         :", mb(process.memoryUsage().rss), "MB")
    console.log("next small program:", JSON.stringify(run("println(1 + 1)\n")))
    console.log("heap never shrinks? heap now", heap(), "MB, rss", mb(process.memoryUsage().rss), "MB")
  } else if (probe === "oom") {
    const {run, heap} = await boot()
    console.log("alloc 4.8 GB list :", JSON.stringify(run("big = [0] * 600000000\nprintln(length(big))\n")))
    console.log("next small program:", JSON.stringify(run("println(1 + 1)\n")))
  } else if (probe === "growth") {
    const worker = new Worker(fileURLToPath(import.meta.url), {workerData: {program: readFileSync(join(root, "corpus/hang_growing_loop.brt"), "utf8")}})
    await new Promise((res) => worker.once("message", res))
    const base = process.memoryUsage().rss, t0 = performance.now(), samples = []
    for (let i = 0; i < 12; i++) { await new Promise((r) => setTimeout(r, 1000)); samples.push([Math.round((performance.now() - t0) / 1000), mb(process.memoryUsage().rss - base)]) }
    console.log("runaway loop, rss growth over base (s, MB):", JSON.stringify(samples))
    const t1 = performance.now(); await worker.terminate(); console.log("worker.terminate() took", Math.round(performance.now() - t1), "ms")
  }
  setTimeout(() => process.exit(0), 200)
}

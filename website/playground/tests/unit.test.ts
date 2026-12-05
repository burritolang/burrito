// Unit tests for the pure parts of the playground and for the runtime controller's lifecycle logic (with a scripted fake worker).
//   node --test tests/unit.test.ts
import assert from "node:assert/strict"
import {test} from "node:test"
import {codePointToUtf16, diagnosticRange, utf16ToCodePoint} from "../src/editor/offsets.ts"
import {downloadName, isModified, sanitizeDocument} from "../src/app/document.ts"
import {defaultPrefs, sanitizePrefs} from "../src/app/prefs.ts"
import {examples, findExample, startingExample} from "../src/app/examples.ts"
import {BurritoRuntime} from "../src/runtime/client.ts"
import type {FromWorker, Outcome, ToWorker} from "../src/runtime/protocol.ts"

// --- offsets: Python code points <-> CodeMirror UTF-16 ----------------------------------------------------------------------
test("code-point offsets convert to UTF-16 offsets after astral characters", () => {
  const text = 'greeting = "🌯" + $5'                        // the 🌯 is one code point, two UTF-16 units (the report's example)
  assert.equal(codePointToUtf16(text, 17), 18)
  assert.equal(text[18], "$")
  assert.equal(codePointToUtf16("abc", 3), 3)               // end of text is a valid position
  assert.equal(codePointToUtf16("abc", 4), null)            // outside the text: never guess
  assert.equal(codePointToUtf16("abc", -1), null)
  assert.equal(codePointToUtf16("abc", 1.5), null)
  assert.equal(codePointToUtf16("👨‍👩‍👧‍👦x", 7), 11)        // a ZWJ family is 7 code points, 11 UTF-16 units
})
test("UTF-16 offsets convert back to code points (status-bar column)", () => {
  assert.equal(utf16ToCodePoint('a🌯b', 3), 2)
  assert.equal(utf16ToCodePoint("abc", 99), 3)
  assert.equal(utf16ToCodePoint("", 0), 0)
})
test("diagnostic range covers the word or character that starts at the reported position", () => {
  assert.deepEqual(diagnosticRange("println(missing + 1)", 8), {from: 8, to: 15})
  assert.deepEqual(diagnosticRange("x = 10 / 0", 7), {from: 7, to: 8})
  assert.deepEqual(diagnosticRange("a = $5", 4), {from: 4, to: 5})
  assert.deepEqual(diagnosticRange("a = 🌯", 4), {from: 4, to: 6})
  assert.deepEqual(diagnosticRange("abc", 3), {from: 2, to: 3})
})

// --- documents and preferences ----------------------------------------------------------------------------------------------
const lim = {maxSourceChars: 100, maxStdinChars: 50}
test("document helpers", () => {
  assert.equal(isModified({source: "a", baseline: "a"}), false)
  assert.equal(isModified({source: "ab", baseline: "a"}), true)
  assert.equal(downloadName("hello.brt"), "hello.brt")
  assert.equal(downloadName("My file"), "My file.brt")
  assert.ok(!downloadName("../../etc/passwd").includes("/"))
  assert.equal(downloadName("  "), "untitled.brt")
  assert.equal(downloadName("a:b*c?.BRT"), "a_b_c_.brt")
})
test("stored documents are validated before they are restored", () => {
  assert.equal(sanitizeDocument(null, lim), null)
  assert.equal(sanitizeDocument({source: 5}, lim), null)
  assert.equal(sanitizeDocument({source: "x".repeat(101)}, lim), null)
  assert.deepEqual(sanitizeDocument({source: "a", name: "n.brt", baseline: "b", stdin: "i"}, lim), {name: "n.brt", source: "a", baseline: "b", stdin: "i", exampleId: null})
  assert.deepEqual(sanitizeDocument({source: "a"}, lim), {name: "untitled.brt", source: "a", baseline: "a", stdin: "", exampleId: null})
  assert.equal(sanitizeDocument({source: "a", stdin: "x".repeat(51)}, lim)?.stdin, "")
})
test("a stored document remembers which example it came from, and only a plausible id", () => {
  assert.equal(sanitizeDocument({source: "a", exampleId: "hello"}, lim)?.exampleId, "hello")
  for (const bad of [5, null, "", "x".repeat(65), {}, ["hello"]]) assert.equal(sanitizeDocument({source: "a", exampleId: bad}, lim)?.exampleId, null)
})
test("examples are found by id; unknown ids and null find nothing", () => {
  assert.equal(findExample("hello")?.title, "Hello, Burrito")
  assert.equal(findExample("grocery"), startingExample)
  for (const none of ["", "gone", null, undefined]) assert.equal(findExample(none), undefined)
  assert.equal(new Set(examples.map((e) => e.id)).size, examples.length, "example ids are unique")
  assert.ok(examples.every((e) => e.title.length > 0 && e.title.length <= 40), "titles fit the menu")
})
test("preferences fall back to defaults and are clamped", () => {
  assert.deepEqual(sanitizePrefs(null), defaultPrefs)
  assert.deepEqual(sanitizePrefs({theme: "purple", fontSize: "big", wrap: 1, split: 9}), {...defaultPrefs, split: 0.8})
  assert.equal(sanitizePrefs({fontSize: 100}).fontSize, 24)
  assert.equal(sanitizePrefs({theme: "dark"}).theme, "dark")
})

test("Standard Input: open by default; old stored values are ignored; an explicit choice is kept", () => {
  assert.equal(sanitizePrefs(null).stdinOpen, null)
  assert.equal(sanitizePrefs({theme: "dark", stdinOpen: false}).stdinOpen, null)       // written by the earlier build: not a real choice
  assert.equal(sanitizePrefs({v: 2, stdinOpen: false}).stdinOpen, false)
  assert.equal(sanitizePrefs({v: 2, stdinOpen: true}).stdinOpen, true)
  assert.equal(sanitizePrefs({v: 2, stdinOpen: "no"}).stdinOpen, null)
})

// --- runtime controller with a scripted fake worker ---------------------------------------------------------------------------
class FakeWorker {
  static all: FakeWorker[] = []
  onmessage: ((event: {data: FromWorker}) => void) | null = null
  onerror: ((event: {message: string}) => void) | null = null
  onmessageerror: (() => void) | null = null
  terminated = false
  received: ToWorker[] = []
  onPost: (worker: FakeWorker, message: ToWorker) => void = () => {}
  constructor() { FakeWorker.all.push(this) }
  postMessage(message: ToWorker) { this.received.push(message); queueMicrotask(() => { if (!this.terminated) this.onPost(this, message) }) }
  terminate() { this.terminated = true }
  emit(data: FromWorker) { if (!this.terminated) this.onmessage?.({data}) }
}
const ready = (w: FakeWorker) => w.emit({type: "ready", python: "3.14.2", timings: {loadPyodideMs: 1, loadRegexMs: 1, loadInterpreterMs: 1, totalMs: 3, heapMB: 36}})
type Script = (worker: FakeWorker, message: ToWorker) => void
function setup(script: Script, overrides: Partial<{executionTimeoutMs: number; maxOutputChars: number; recycleWorkerAtHeapMB: number; maxWasmMemoryMB: number; initTimeoutMs: number}> = {}) {
  FakeWorker.all = []
  const runtime = new BurritoRuntime({
    pyodideBase: "http://x/", interpreterZip: "http://x/a.zip", runnerSource: "",
    createWorker: () => { const w = new FakeWorker(); w.onPost = (worker, m) => { if (m.type === "init") ready(worker); else script(worker, m) }; return w as unknown as Worker },
  }, {executionTimeoutMs: 80, maxOutputChars: 20, maxWasmMemoryMB: 64, recycleWorkerAtHeapMB: 256, initTimeoutMs: 500, ...overrides})
  return runtime
}
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms))
const finish = (w: FakeWorker, m: ToWorker, heapMB = 40) => w.emit({type: "done", runId: (m as {runId: number}).runId, result: {ok: true}, ms: 1, heapMB})
const out = (w: FakeWorker, m: ToWorker, text: string) => w.emit({type: "stdout", runId: (m as {runId: number}).runId, text})

test("a run streams output in order, then finishes; the runtime goes ready -> running -> ready", async () => {
  const runtime = setup((w, m) => { out(w, m, "a"); out(w, m, "b"); finish(w, m) })
  const phases: string[] = []
  runtime.onChange((s) => phases.push(s.phase))
  runtime.start()
  const chunks: string[] = []
  const outcome = await runtime.run("src", [], {onOutput: (t) => chunks.push(t)})
  assert.deepEqual(chunks, ["a", "b"])
  assert.equal(outcome.status, "finished")
  assert.ok(phases.includes("running") && phases.at(-1) === "ready", phases.join(","))
  assert.equal(FakeWorker.all.length, 1, "only one worker is created")
})
test("a run requested while loading waits for the runtime", async () => {
  FakeWorker.all = []
  const runtime = new BurritoRuntime({pyodideBase: "", interpreterZip: "", runnerSource: "", createWorker: () => { const w = new FakeWorker(); w.onPost = (worker, m) => { if (m.type === "run") finish(worker, m) }; return w as unknown as Worker }},
    {executionTimeoutMs: 80, maxOutputChars: 20, maxWasmMemoryMB: 64, recycleWorkerAtHeapMB: 256, initTimeoutMs: 500})
  const pending = runtime.run("src", [], {onOutput() {}})
  assert.equal(runtime.status.phase, "loading")
  await sleep(10)
  assert.equal(FakeWorker.all[0]!.received.filter((m) => m.type === "run").length, 0, "nothing is posted before the runtime is ready")
  ready(FakeWorker.all[0]!)
  assert.equal((await pending).status, "finished")
})
test("Stop while waiting cancels the wait and keeps the loading worker (no second worker)", async () => {
  FakeWorker.all = []
  const runtime = new BurritoRuntime({pyodideBase: "", interpreterZip: "", runnerSource: "", createWorker: () => new FakeWorker() as unknown as Worker},
    {executionTimeoutMs: 80, maxOutputChars: 20, maxWasmMemoryMB: 64, recycleWorkerAtHeapMB: 256, initTimeoutMs: 500})
  const pending = runtime.run("src", [], {onOutput() {}})
  runtime.stop()
  const outcome = await pending
  assert.equal(outcome.status, "stopped")
  assert.equal(FakeWorker.all.length, 1)
  assert.equal(FakeWorker.all[0]!.terminated, false)
})
test("Stop terminates the worker, starts a new one, and the next run works with no leftover output", async () => {
  let first = true
  const runtime = setup((w, m) => { if (first) { first = false; out(w, m, "from-first-run"); return } out(w, m, "second"); finish(w, m) })
  runtime.start()
  const chunks1: string[] = []
  const p1 = runtime.run("loop", [], {onOutput: (t) => chunks1.push(t)})
  await sleep(10)
  const old = FakeWorker.all[0]!
  runtime.stop()
  const o1 = await p1
  assert.equal(o1.status, "stopped")
  assert.equal(old.terminated, true)
  assert.equal(FakeWorker.all.length, 2)
  old.emit({type: "stdout", runId: 1, text: "LATE"})        // a terminated worker cannot deliver, but the controller must also ignore stale ids
  old.emit({type: "done", runId: 1, result: {ok: true}, ms: 1, heapMB: 1})
  const chunks2: string[] = []
  const o2 = await runtime.run("next", [], {onOutput: (t) => chunks2.push(t)})
  assert.equal(o2.status, "finished")
  assert.deepEqual(chunks1, ["from-first-run"])
  assert.deepEqual(chunks2, ["second"])
})
test("stale messages from an earlier run id are dropped", async () => {
  const runtime = setup((w, m) => { w.emit({type: "stdout", runId: 999, text: "STALE"}); out(w, m, "ok"); finish(w, m) })
  const chunks: string[] = []
  await runtime.run("src", [], {onOutput: (t) => chunks.push(t)})
  assert.deepEqual(chunks, ["ok"])
})
test("the time limit stops a program that never finishes, and the runtime recovers", async () => {
  let hang = true
  const runtime = setup((w, m) => { if (hang) return; finish(w, m) })
  runtime.start()
  const started = Date.now()
  const outcome = await runtime.run("loop", [], {onOutput() {}})
  assert.equal(outcome.status, "stopped")
  assert.equal((outcome as Extract<Outcome, {status: "stopped"}>).reason, "timeout")
  assert.ok(Date.now() - started < 400)
  hang = false
  assert.equal((await runtime.run("again", [], {onOutput() {}})).status, "finished")
})
test("the output limit is enforced while the program runs; nothing beyond it is delivered", async () => {
  const runtime = setup((w, m) => { out(w, m, "x".repeat(15)); out(w, m, "y".repeat(15)); out(w, m, "z".repeat(15)) })
  const chunks: string[] = []
  const outcome = await runtime.run("flood", [], {onOutput: (t) => chunks.push(t)})
  assert.equal((outcome as Extract<Outcome, {status: "stopped"}>).reason, "output-limit")
  assert.equal(chunks.join("").length, 20)
  assert.equal(chunks.join(""), "x".repeat(15) + "y".repeat(5))
})
test("a worker whose heap grew past the threshold is replaced after the run", async () => {
  const runtime = setup((w, m) => finish(w, m, 300))
  await runtime.run("big", [], {onOutput() {}})
  assert.equal(FakeWorker.all.length, 2)
  assert.equal(FakeWorker.all[0]!.terminated, true)
})
test("a MemoryError result also replaces the worker", async () => {
  const runtime = setup((w, m) => w.emit({type: "done", runId: (m as {runId: number}).runId, result: {ok: false, kind: "python", name: "MemoryError", text: "MemoryError"}, ms: 1, heapMB: 10}))
  const outcome = await runtime.run("big", [], {onOutput() {}})
  assert.equal(outcome.status, "stopped")
  assert.equal((outcome as Extract<Outcome, {status: "stopped"}>).reason, "memory-limit")
  assert.match((outcome as Extract<Outcome, {status: "stopped"}>).message, /64 MiB/)
  assert.equal(FakeWorker.all.length, 2)
})
test("the memory ceiling is passed to the worker at initialisation", async () => {
  const runtime = setup(finish)
  await runtime.run("x", [], {onOutput() {}})
  const init = FakeWorker.all[0]!.received.find((m) => m.type === "init") as {maxMemoryMB?: number} | undefined
  assert.equal(init?.maxMemoryMB, 64)
})
test("a worker crash mid-run is an environment failure, and the runtime recovers", async () => {
  let crash = true
  const runtime = setup((w, m) => { if (crash) { w.onerror?.({message: "boom"}); return } finish(w, m) })
  const o1 = await runtime.run("x", [], {onOutput() {}})
  assert.equal(o1.status, "environment-failure")
  crash = false
  assert.equal((await runtime.run("y", [], {onOutput() {}})).status, "finished")
})
test("initialisation failure is reported, and the next run retries with a new worker", async () => {
  FakeWorker.all = []
  let failing = true
  const runtime = new BurritoRuntime({pyodideBase: "", interpreterZip: "", runnerSource: "", createWorker: () => {
    const w = new FakeWorker(); const attempt = failing
    w.onPost = (worker, m) => { if (m.type === "init") { if (attempt) worker.emit({type: "fatal", error: "no wasm"}); else ready(worker) } else finish(worker, m) }
    return w as unknown as Worker }}, {executionTimeoutMs: 80, maxOutputChars: 20, maxWasmMemoryMB: 64, recycleWorkerAtHeapMB: 256, initTimeoutMs: 500})
  const o1 = await runtime.run("x", [], {onOutput() {}})
  assert.equal(o1.status, "environment-failure")
  assert.equal(runtime.status.phase, "failed")
  failing = false
  assert.equal((await runtime.run("y", [], {onOutput() {}})).status, "finished")
  assert.equal(runtime.status.phase, "ready")
})
test("a browser that cannot create the worker fails cleanly", async () => {
  const runtime = new BurritoRuntime({pyodideBase: "", interpreterZip: "", runnerSource: "", createWorker: () => { throw new Error("no module workers") }},
    {executionTimeoutMs: 80, maxOutputChars: 20, maxWasmMemoryMB: 64, recycleWorkerAtHeapMB: 256, initTimeoutMs: 500})
  const outcome = await runtime.run("x", [], {onOutput() {}})
  assert.equal(outcome.status, "environment-failure")
  assert.match((outcome as Extract<Outcome, {status: "environment-failure"}>).message, /no module workers/)
})
test("Burrito diagnostics keep their position; Python exceptions have none", async () => {
  let kind: "burrito" | "python" = "burrito"
  const runtime = setup((w, m) => w.emit({type: "done", runId: (m as {runId: number}).runId, ms: 1, heapMB: 1,
    result: kind === "burrito" ? {ok: false, kind: "burrito", name: "UndefinedIdentifierError", code: "E3001", exitCode: 3, position: 45, line: 3, column: 9, text: "t"} : {ok: false, kind: "python", name: "TypeError", text: "TypeError: x"}}))
  const a = await runtime.run("x", [], {onOutput() {}})
  assert.deepEqual(a.status === "diagnostic" && [a.diagnostic.code, a.diagnostic.position, a.diagnostic.line, a.diagnostic.column], ["E3001", 45, 3, 9])
  kind = "python"
  const b = await runtime.run("x", [], {onOutput() {}})
  assert.equal(b.status === "diagnostic" && b.diagnostic.position, undefined)
})

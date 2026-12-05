// Page-side controller for the execution worker. One worker at a time; cancellation = terminate and create a new one.
// Independent of the editor and of the DOM except for Worker itself.
import type {AdapterResult, Diagnostic, FromWorker, Outcome, RuntimeStatus, StopReason, ToWorker} from "./protocol.ts"

export interface RuntimeAssets {
  /** Absolute URL of the Pyodide directory (ends with "/"). */
  pyodideBase: string
  /** Absolute URL of the packaged interpreter zip. */
  interpreterZip: string
  /** Python source of the website's execution adapter. */
  runnerSource: string
  createWorker: () => Worker
}
export interface RuntimeLimits {
  executionTimeoutMs: number
  maxOutputChars: number
  /** Ceiling for the worker's WebAssembly linear memory. Enforced inside the worker; see worker.ts. */
  maxWasmMemoryMB: number
  recycleWorkerAtHeapMB: number
  initTimeoutMs: number
}
export interface RunHandlers {
  /** Called with output text, in order, while the program runs. Never called with text from another run. */
  onOutput(text: string): void
  /** Called when the program actually starts (after any wait for the runtime to finish loading). */
  onStart?(): void
}

interface Slot {
  worker: Worker | null
  ready: boolean
  failed: string | null
  waiters: Array<() => void>
  initTimer: ReturnType<typeof setTimeout>
}
interface ActiveRun {
  id: number
  handlers: RunHandlers
  resolve(outcome: Outcome): void
  started: boolean
  outputChars: number
  timer: ReturnType<typeof setTimeout> | null
}

export class BurritoRuntime {
  private slot: Slot | null = null
  private current: ActiveRun | null = null
  private counter = 0
  private listeners = new Set<(status: RuntimeStatus) => void>()
  private python: string | undefined
  private initMs: number | undefined
  /** WebAssembly heap of the current worker in MiB, as last reported after a run (for diagnostics and tests). */
  lastHeapMB: number | undefined
  private _status: RuntimeStatus = {phase: "idle", detail: "Runtime not started"}

  private readonly assets: RuntimeAssets
  private readonly limits: RuntimeLimits

  constructor(assets: RuntimeAssets, limits: RuntimeLimits) {
    this.assets = assets
    this.limits = limits
  }

  get status(): RuntimeStatus { return this._status }
  get running(): boolean { return this.current !== null }

  onChange(listener: (status: RuntimeStatus) => void): () => void {
    this.listeners.add(listener)
    return () => this.listeners.delete(listener)
  }

  /** Begin loading in the background. Does nothing if a worker already exists. */
  start(reason: "start" | "restart" = "start"): void {
    if (this.slot && !this.slot.failed) return
    this.spawn(reason)
  }

  /**
   * Run a program. If the runtime is still loading, the run waits for it (and Stop cancels the wait); if loading failed, loading is retried.
   * Never rejects: every way of ending is an Outcome.
   */
  run(source: string, stdin: string[], handlers: RunHandlers): Promise<Outcome> {
    if (this.current) return Promise.resolve({status: "environment-failure", message: "A program is already running."})
    const run: ActiveRun = {id: ++this.counter, handlers, resolve: () => {}, started: false, outputChars: 0, timer: null}
    const finished = new Promise<Outcome>((resolve) => { run.resolve = resolve })
    this.current = run
    if (!this.slot || this.slot.failed) this.spawn("start")           // may fail immediately, which resolves `finished`
    const slot = this.slot!
    const begin = () => {
      if (this.current !== run || this.slot !== slot || !slot.ready) return   // stopped while waiting, or the runtime failed to load
      run.started = true
      handlers.onStart?.()
      run.timer = setTimeout(() => this.terminate(run, "timeout", `The program ran for more than ${this.limits.executionTimeoutMs / 1000} seconds and was stopped.`), this.limits.executionTimeoutMs)
      this.post(slot.worker!, {type: "run", runId: run.id, source, stdin})
      this.publish()
    }
    if (slot.ready) begin()
    else if (!slot.failed) slot.waiters.push(begin)
    this.publish()
    return finished
  }

  /** User Stop. During a run it terminates the worker (works for any program) and starts a fresh one; while waiting it just cancels the wait. */
  stop(): void {
    const run = this.current
    if (!run) return
    if (!run.started) {                                              // still waiting for the runtime: keep the loading worker
      this.current = null
      run.resolve({status: "stopped", reason: "user", message: "Stopped before the program started."})
      this.publish()
      return
    }
    this.terminate(run, "user", "Stopped.")
  }

  dispose(): void {
    if (this.slot) { clearTimeout(this.slot.initTimer); this.slot.worker?.terminate(); this.slot = null }
    this.current = null
  }

  // --- internals -----------------------------------------------------------------------------------------------------

  private post(worker: Worker, message: ToWorker): void { worker.postMessage(message) }

  private spawn(reason: "start" | "restart"): void {
    if (this.slot) { clearTimeout(this.slot.initTimer); this.slot.worker?.terminate() }
    let worker: Worker
    try {
      worker = this.assets.createWorker()
    } catch (error) {                                                // no module-worker support, blocked by policy, ...
      const slot: Slot = {worker: null, ready: false, failed: String(error), waiters: [], initTimer: setTimeout(() => {}, 0)}
      this.slot = slot
      this.initFailed(slot, `This browser could not create the execution worker (${error instanceof Error ? error.message : String(error)}).`)
      return
    }
    const slot: Slot = {worker, ready: false, failed: null, waiters: [], initTimer: setTimeout(() => this.initFailed(slot, "The runtime did not start in time."), this.limits.initTimeoutMs)}
    this.slot = slot
    this._status = {phase: reason === "restart" ? "restarting" : "loading", detail: reason === "restart" ? "Restarting runtime…" : "Loading runtime…", python: this.python}
    worker.onmessage = (event: MessageEvent<FromWorker>) => this.receive(slot, event.data)
    worker.onerror = (event) => this.crashed(slot, event.message || "The runtime stopped unexpectedly.")
    worker.onmessageerror = () => this.crashed(slot, "The runtime sent a message that could not be read.")
    this.post(worker, {type: "init", pyodideBase: this.assets.pyodideBase, interpreterZip: this.assets.interpreterZip, runnerSource: this.assets.runnerSource, maxMemoryMB: this.limits.maxWasmMemoryMB})
    this.publish()
  }

  private receive(slot: Slot, message: FromWorker): void {
    if (slot !== this.slot) return                                   // a terminated worker can never reach here, but be explicit
    if (message.type === "ready") {
      clearTimeout(slot.initTimer)
      slot.ready = true
      this.python = message.python
      this.initMs = message.timings.totalMs
      for (const wake of slot.waiters.splice(0)) wake()
      this.publish()
      return
    }
    const run = this.current
    if (message.type === "fatal") {
      if (!slot.ready) this.initFailed(slot, message.error)
      else this.crashed(slot, message.error)
      return
    }
    if (message.type === "done" && run) this.lastHeapMB = message.heapMB
    if (!run || message.runId !== run.id) return                     // stale message from an earlier run: drop it
    if (message.type === "stdout") {
      const room = this.limits.maxOutputChars - run.outputChars
      if (message.text.length > room) {
        if (room > 0) run.handlers.onOutput(message.text.slice(0, room))
        run.outputChars = this.limits.maxOutputChars
        this.terminate(run, "output-limit", `Output exceeded ${this.limits.maxOutputChars.toLocaleString("en-US")} characters; the program was stopped.`)
        return
      }
      run.outputChars += message.text.length
      run.handlers.onOutput(message.text)
      return
    }
    // done
    if (run.timer) clearTimeout(run.timer)
    this.current = null
    run.resolve(toOutcome(message.result, message.ms, this.limits.maxWasmMemoryMB))
    if (message.heapMB > this.limits.recycleWorkerAtHeapMB || isOutOfMemory(message.result)) this.spawn("restart")
    else this.publish()
  }

  private terminate(run: ActiveRun, reason: StopReason, message: string): void {
    if (this.current !== run) return
    if (run.timer) clearTimeout(run.timer)
    this.current = null
    run.resolve({status: "stopped", reason, message})
    this.spawn("restart")                                            // fresh worker so the next run starts clean (also frees its memory)
  }

  private crashed(slot: Slot, error: string): void {
    if (slot !== this.slot) return
    const run = this.current
    this.current = null
    if (run?.timer) clearTimeout(run.timer)
    run?.resolve({status: "environment-failure", message: `The runtime stopped unexpectedly${run.started ? " while running the program" : ""} (it may have run out of memory). ${error}`.trim()})
    if (slot.ready) this.spawn("restart")
    else this.initFailed(slot, error)
  }

  private initFailed(slot: Slot, error: string): void {
    if (slot !== this.slot) return
    clearTimeout(slot.initTimer)
    slot.failed = error
    slot.worker?.terminate()
    this._status = {phase: "failed", detail: "Runtime failed to load. Run again to retry.", python: this.python}
    const run = this.current
    this.current = null
    run?.resolve({status: "environment-failure", message: `The runtime could not start: ${firstLine(error)}`})
    for (const wake of slot.waiters.splice(0)) wake()
    this.publish()
  }

  private publish(): void {
    const slot = this.slot
    if (this.current?.started) this._status = {phase: "running", detail: "Running…", python: this.python, initMs: this.initMs}
    else if (slot?.failed) this._status = {phase: "failed", detail: "Runtime failed to load. Run again to retry.", python: this.python}
    else if (slot && !slot.ready) this._status = {phase: this._status.phase === "restarting" ? "restarting" : "loading", detail: this.current ? "Waiting for the runtime to load…" : this._status.phase === "restarting" ? "Restarting runtime…" : "Loading runtime…", python: this.python}
    else if (slot?.ready) this._status = {phase: "ready", detail: "Runtime ready", python: this.python, initMs: this.initMs}
    for (const listener of this.listeners) listener(this._status)
  }
}

const firstLine = (text: string): string => text.split("\n", 1)[0] ?? text

function isOutOfMemory(result: AdapterResult): boolean {
  return !result.ok && result.kind === "python" && result.name === "MemoryError"
}

function toOutcome(result: AdapterResult, ms: number, maxMemoryMB: number): Outcome {
  if (result.ok) return {status: "finished", ms}
  if (isOutOfMemory(result)) return {status: "stopped", reason: "memory-limit", message: `The program needed more memory than the playground allows (${maxMemoryMB} MiB for the interpreter) and was stopped.`}
  if (result.kind === "interrupted") return {status: "stopped", reason: "user", message: "The program was interrupted."}
  const diagnostic: Diagnostic = result.kind === "python"
    ? {kind: "python", name: result.name, text: result.text}
    : {kind: result.kind, name: result.name, code: result.code, text: result.text, position: result.position, line: result.line, column: result.column}
  return {status: "diagnostic", ms, diagnostic}
}

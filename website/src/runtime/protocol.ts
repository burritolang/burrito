// Messages between the page and the execution worker, and the result shapes. No editor or UI types are used here.

/** What the Python adapter (python/burrito_runner.py) returns for one run, parsed from its JSON. */
export type AdapterResult =
  | {ok: true}
  | {ok: false; kind: "burrito" | "burrito-unformattable"; name: string; code: string; exitCode: number; position?: number; line?: number; column?: number; text: string}
  | {ok: false; kind: "python"; name?: string; text: string}
  | {ok: false; kind: "interrupted"; text: string}

export interface InitMessage {
  type: "init"
  /** Absolute URL of the Pyodide directory, ending in "/". */
  pyodideBase: string
  /** Absolute URL of the packaged Burrito sources (zip). */
  interpreterZip: string
  /** Source of python/burrito_runner.py, bundled with the page. */
  runnerSource: string
  /** Ceiling for the WebAssembly linear memory of this worker, in MiB (see capWasmMemory in worker.ts). */
  maxMemoryMB: number
}
export interface RunMessage {
  type: "run"
  runId: number
  source: string
  /** One entry per line that input() may read; after the last one input() sees end of input. */
  stdin: string[]
}
export type ToWorker = InitMessage | RunMessage

export interface InitTimings {
  loadPyodideMs: number
  loadRegexMs: number
  loadInterpreterMs: number
  totalMs: number
  heapMB: number
}
export type FromWorker =
  | {type: "ready"; timings: InitTimings; python: string}
  | {type: "stdout"; runId: number; text: string}
  | {type: "done"; runId: number; result: AdapterResult; ms: number; heapMB: number}
  | {type: "fatal"; runId?: number; error: string}

/** How a run ended, from the page's point of view. The three non-"ok" groups are shown differently in the output panel. */
export type Outcome =
  /** The program finished. */
  | {status: "finished"; ms: number}
  /** The language reported a problem with the program (Burrito diagnostic, or a Python exception raised inside the interpreter). */
  | {status: "diagnostic"; ms: number; diagnostic: Diagnostic}
  /** The run was stopped by the page: user, time limit, or output limit. */
  | {status: "stopped"; reason: StopReason; message: string}
  /** The execution environment failed (worker crashed, runtime did not start). Not a problem with the program. */
  | {status: "environment-failure"; message: string}

export type StopReason = "user" | "timeout" | "output-limit" | "memory-limit"

export interface Diagnostic {
  /** "burrito": a Burrito Error. "python": an exception without a Burrito position (stdlib TypeError, lexer ValueError, ...). */
  kind: "burrito" | "burrito-unformattable" | "python"
  name?: string
  code?: string
  /** Text as the interpreter's own formatter produced it (ANSI stripped), or "Name: message" for Python exceptions. */
  text: string
  /** Python code-point offset of the start of the problem, only when Burrito supplied one. */
  position?: number
  line?: number
  column?: number
}

export type RuntimePhase = "idle" | "loading" | "ready" | "running" | "restarting" | "failed"
export interface RuntimeStatus {
  phase: RuntimePhase
  /** Short human text for the status bar and tooltips. */
  detail: string
  /** Python version of the loaded runtime, once known. */
  python?: string
  initMs?: number
}

// Execution limits for a public playground. All values are overridable at build time with the VITE_* variables in
// vite-env.d.ts (for example `VITE_EXECUTION_TIMEOUT_MS=5000 npm run build`).
//
// What these are, honestly:
//  * executionTimeoutMs / maxOutputChars / maxSourceChars / maxStdinChars are enforced limits. The first two stop a running
//    program by terminating its worker, so they also work against a program blocked inside one long native call.
//  * maxWasmMemoryMB is a ceiling on the interpreter's WebAssembly linear memory only (not on the browser process, the page, or
//    the JavaScript heap). It is installed inside the worker before Pyodide loads, by refusing WebAssembly.Memory.grow beyond
//    the ceiling. That covers Pyodide because its WebAssembly binary contains no memory.grow instruction (all growth goes
//    through that JavaScript call; checked by scanning the binary), and it was verified against the real runtime. A refused
//    growth surfaces as a Python MemoryError. It is a practical guard, not a security boundary.
//  * recycleWorkerAtHeapMB is housekeeping, not a limit. A worker's heap grows but never shrinks, so a worker that a program
//    has made large is replaced after the run, and the next program starts from a small heap.
function number(raw: string | undefined, fallback: number): number {
  const value = Number(raw)
  return raw !== undefined && Number.isFinite(value) && value > 0 ? value : fallback
}

export const limits = {
  /** Wall-clock time one program may run. Long enough for any honest example, short enough to recover a runaway loop quickly. */
  executionTimeoutMs: number(import.meta.env.VITE_EXECUTION_TIMEOUT_MS, 10_000),
  /** Characters of program output accepted per run (about 200 KB). Larger output makes the page, not Burrito, the bottleneck. */
  maxOutputChars: number(import.meta.env.VITE_MAX_OUTPUT_CHARS, 200_000),
  /** Source size accepted for a run, an open file, or an edit (about 100 KB; the project's own samples are under 1 KB). */
  maxSourceChars: number(import.meta.env.VITE_MAX_SOURCE_CHARS, 100_000),
  /** Standard-input size accepted per run. */
  maxStdinChars: number(import.meta.env.VITE_MAX_STDIN_CHARS, 100_000),
  /** Ceiling for the interpreter's WebAssembly linear memory. A fresh worker uses about 36 MiB and the project's samples add
   *  well under 1 MiB, so 256 MiB leaves a large margin for honest programs while keeping a runaway allocation small. */
  maxWasmMemoryMB: number(import.meta.env.VITE_MAX_WASM_MEMORY_MB, 256),
  /** Replace a worker whose WebAssembly heap is above this after a run (a fresh worker starts at about 36 MiB). */
  recycleWorkerAtHeapMB: number(import.meta.env.VITE_RECYCLE_HEAP_MB, 128),
  /** Give up on runtime start-up after this long and offer a retry. Start-up normally takes 1-2 s with a warm cache. */
  initTimeoutMs: 60_000,
} as const

/** Optional repository link. Only a syntactically valid http(s) URL is ever shown; nothing is invented. */
export function githubUrl(): string | null {
  const raw = import.meta.env.VITE_GITHUB_URL
  if (!raw) return null
  try {
    const url = new URL(raw)
    return url.protocol === "https:" || url.protocol === "http:" ? url.href : null
  } catch {
    return null
  }
}

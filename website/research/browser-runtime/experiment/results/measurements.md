# Measurement summary

Reproduction run of 2026-12-04 from a fresh directory (see `../../README.md`), on one macOS arm64 machine with 10 cores. Node 26.14.0; Chromium 156.0.8078.100 (the Claude desktop app's browser pane); local servers, so **no real network time is included**. Pyodide 314.0.8 = CPython 3.14.2, `regex` 2026.3.32, Unicode 16.0. Burrito's own environment: Python 3.15.2, `regex` 2026.11.7, Unicode 17.0.

**Measured** = a number below comes from a file in this folder. **Estimated** is marked as such. Times vary a few percent from run to run; one run is recorded, so treat the last digit as noise.

## Compatibility (`node-compat.json`)

38 corpus programs, Pyodide in Node vs the real `main.py` on Burrito's own Python; compared: whole stdout transcript, diagnostic text, exit status. **37 identical, 1 known difference (`unicode_length`), 0 unexpected;** same verdicts on both passes. The known difference is the Unicode segmentation discrepancy (`grapheme-probe.txt`).

## Download (`transfer-sizes.json`, computed locally, files as a first visit fetches them)

| | raw | gzip-9 | brotli-11 |
|---|---:|---:|---:|
| Everything (runtime, wheel, packed Burrito, runner, worker, client) | 13.1 MB | 6.3 MB | **5.4 MB** |
| of which `pyodide.asm.wasm` | 9.2 MB | 3.4 MB | 2.6 MB |
| of which `python_stdlib.zip` (already compressed) | 2.4 MB | 2.4 MB | 2.4 MB |
| of which packed Burrito sources (24 files) | 25 KB | 24 KB | 23 KB |
| of which `regex` wheel | 199 KB | 198 KB | 199 KB |

Estimated transfer time of the brotli total (ignores latency, TLS and compression-level differences of a real host): about 4.3 s at 10 Mbps, 0.9 s at 50 Mbps, 0.4 s at 100 Mbps.

## Start-up and execution

| | Node (`node-compat.json`) | Browser, worker (`browser-chromium.json`) |
|---|---:|---:|
| Cold initialisation (HTTP cache warm, local server) | 1.33 s | 1.29–1.34 s (3 runs) |
| of which Pyodide / `regex` / unpack / import Burrito | 1160 / 86 / 4 / 76 ms | 1125–1158 / 84 / 4–5 / 76–80 ms |
| WebAssembly heap after start | 36 MB | 36 MB |
| Typical program (`main.brt`), worker time / round trip | 0.7 ms | 0.8 ms / 1.0 ms median (3.2 ms max, 20 runs) |
| CPU-bound loop, 90,000 iterations (`perf_loops`) | 524 ms | 531 ms |
| 20,000 `println` lines, 1.1 MB (`flood_output`) | 578 ms | 626 ms (136 output messages) |

Native in-process (`native-inproc.json`, Python 3.15.2): `perf_loops` 328 ms, `flood_output` 295 ms, `main.brt` 0.4 ms. So Pyodide is about **1.6× slower** on the CPU-bound loop and about **2× slower** on output-heavy work. Launching the real `main.py` as a new native process costs about 58–98 ms per program before any work (`node-compat.json`, `nativeProcessMs`).

## Lifecycle (`browser-chromium.json`, Chromium only)

- **Responsiveness:** during a 2.64 s program the longest gap between animation frames was 17.7 ms (166 frames, about 63 fps; 16.7 ms is a normal frame). The control, a 400 ms busy loop on the main thread, registered a 414 ms gap, so the method can see a freeze.
- **Incremental output:** a program printing every ~365 ms delivered six chunks at 369, 734, 1099, 1466, 1832 and 2196 ms, while it was still running.
- **Cancellation (default mechanism, terminate and recreate):** `worker.terminate()` returned in 0.2 ms and stopped both a runaway loop and a program blocked inside one native call (`factorial(3000000)`). The replacement worker was ready after 1.14–1.15 s; its first run took 1.1–1.3 ms.
- **Page-enforced limits:** a 2000 ms wall-clock limit stopped an infinite loop at 2005 ms; a 200,000-character output cap stopped a 1.1 MB flood after 185 ms (200,000 characters received).
- **Separate runs share no Burrito state:** a name defined by one run is `UndefinedIdentifierError` (E3001) in the next.
- **Diagnostics:** `E1001` at offset 31 = line 2, column 14, returned as data (positions are code-point offsets).
- **Evaluated, not adopted initially:** a pre-warmed standby worker made the run after Stop take 3.8 ms; a SharedArrayBuffer interrupt (needs a cross-origin-isolated page) stopped the native-blocked program in 0.7 ms and the same worker ran the next program in 1.25 ms.

## Memory and recursion (`limits.txt`, `depth-probe.txt`; Node, one worker)

- **Impossible allocation (4.8 GB list):** clean `MemoryError` in 1 ms, heap stayed at 36 MB, the next program ran.
- **Valid large allocation (1.2 GB list, 150 million elements):** it succeeded, took **48.6 s**, and left the WebAssembly heap at **2311 MB (resident 2429 MB)**. The heap does not shrink: after the next small program it was still 2311 MB. There is no per-program memory limit in this setup.
- **Runaway loop whose list grows every iteration:** resident memory grew only 2 MB in 12 s here, but the growth is unbounded in principle. `worker.terminate()` returned in 8 ms. **A time limit bounds how long a runaway program runs; it is not a memory limit.**
- **Nesting depth:** 100 nested parentheses run; 400 and deeper raise `RecursionError` (limit 1000) in both Pyodide and native Python, with the same message.

## Unicode segmentation (`grapheme-probe.txt`)

| text | Pyodide (Unicode 16.0, regex 2026.3.32) | native (Unicode 17.0, regex 2026.11.7) |
|---|---|---|
| `क्षि` | 1 grapheme | 2 |
| `क्ष` | 1 | 2 |
| `ก็` | 1 | 1 |
| `👍🏽` | 1 | 1 |

The environments differ in Python, `regex` and Unicode versions at once; which of them causes the difference was not isolated.

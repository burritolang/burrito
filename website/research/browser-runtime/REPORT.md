# Browser Execution Investigation for the Burrito Playground

Date: 2026-12-04 · Status: **closed**; runtime and architecture approved · Scope: executing the unmodified Burrito interpreter in a browser (runtime, integration, I/O, lifecycle, compatibility, performance). Not covered: website layout, hosting/deployment, framework choice.

**Evidence labels:** **[Measured]** a recorded number, in `experiment/results/` · **[Doc]** official documentation · **[Est]** estimate · **[Not verified]** not tested.
Test environment: Chromium 156 (Claude desktop browser pane, 10 cores) and Node 26.14, one macOS machine; local server, no network throttling. Numbers were reproduced from a fresh directory on the day the investigation closed; `experiment/results/measurements.md` is the one-page summary and is authoritative if it differs from a number quoted here.

## 0. Bottom line and approved decisions

**Use Pyodide 314.0.8 (CPython 3.14.2 compiled to WebAssembly) in a module Web Worker.** It runs Burrito unmodified: **37 of 38** test programs produced identical output, diagnostics text and exit status to the real `main.py` under native Python; the 38th is the Unicode segmentation discrepancy (§5) [Measured].

Approved architectural decisions:

1. Execute the actual Burrito interpreter without modifying or duplicating its implementation.
2. Package the interpreter automatically from the current language source (§2).
3. Keep the execution environment independent of CodeMirror and of the website's presentation layer. `worker.js` and `burrito_runner.py` reference neither an editor nor the DOM; `client.js` needs only `Worker` and `document.baseURI`.
4. Use a **module** Web Worker (Pyodide 314 does not support classic workers).
5. Support predefined standard input, incremental output and structured execution results.
6. **Cancellation = terminate the worker and create a new one.** A pre-warmed standby worker and `SharedArrayBuffer`-based interruption were measured as alternatives but are **not adopted initially**.
7. The editor must become interactive independently of runtime initialisation: start loading the worker at page load, keep Run disabled with a "loading runtime" state until `ready`, never block typing on it.
8. Static hosting only; no dedicated backend.
9. The Unicode segmentation discrepancy is documented, not worked around (§5).
10. **Memory protection remains a production implementation concern** (§7). A time limit is not a memory limit and nothing here is a comprehensive security boundary.

Cost [Measured]: about **5.4 MB over the wire with brotli (6.3 MB gzip)**, 13.1 MB uncompressed; about **1.3 s cold initialisation** (worker, HTTP cache warm); a typical program then takes about 1 ms. The UI stays responsive (longest frame gap 17.7 ms during a 2.6 s program), output arrives incrementally, and Stop worked on every runaway program tried, including one blocked inside a single native call.

## 1. Runtime selection

| Option | Fit for Burrito | Verdict |
|---|---|---|
| **Pyodide** [Doc, Measured] | Full CPython 3.14; has a `regex` wheel; Burrito imports only the standard library (`inspect`, `pkgutil`, `importlib`, `copy`, `unicodedata`, `math`, `timeit`) plus `regex`. Static-file hosting. Actively maintained (Python-version-aligned releases since 314.0). | **Adopted** |
| CPython on WASI [Not tested] | Real CPython, but the `regex` C extension would need building for WASI and a browser WASI shim; no ready package ecosystem. | More integration work for no gain |
| RustPython (WASM) [Not tested] | Not CPython; C extensions such as `regex` are not available, and Burrito's `\X` grapheme logic depends on it. Replacing it would mean changing Burrito. | Rejected (would need language changes) |
| MicroPython (WASM) [Not tested] | Much smaller, but lacks CPython stdlib parity (`inspect.signature`, `pkgutil`, `importlib`, `unicodedata`, `regex`) that Burrito's registry and text functions use. | Rejected |
| Brython / Skulpt / PyScript | Not CPython-compatible, or a wrapper around Pyodide that adds size. | Not needed |
| Server-side execution | Out of scope: needs infrastructure and runs untrusted code on a server. | Rejected for this brief |

Licences: Pyodide MPL-2.0; CPython PSF; `regex` Apache-2.0 AND CNRI-Python [Doc, wheel metadata]. Any static host works if it serves `.wasm` as `application/wasm` [Doc]. The release is pinned (Python 3.14.2, Emscripten ABI `2026_0`); a 315 line exists only as alpha. **Pyodide 314 requires a module worker; a classic worker fails** [Measured]. Burrito needs Python 3.12 or newer (`diagnostics/errors.py` uses a PEP 701 f-string), so 3.14 is comfortably in range.

Browser compatibility: only Chromium 156 was tested. Module workers and WebAssembly are broadly available in current Chrome, Firefox and Safari, but I did not verify those browsers [Not verified].

## 2. Interpreter integration (no changes to Burrito)

`main.py` does three things: `tokenize(source)`, `parse(tokens, source)`, `evaluate_program(tree, source, path)`, and catches `diagnostics.errors.Error`. It reads a fixed `source.brt`, writes via `sys.stdout`, reads via `sys.stdin`. The interpreter keeps no mutable global state of its own except the builtin registry, built once at import; each `evaluate_program` call creates a fresh `Environment`.

Three small pieces, all website-owned (nothing is added to or changed in Burrito):

- **Packer** (`tools/pack_burrito.py`, build time, read-only on Burrito). The set of files is decided by **reachability**, not by listing names and not by "everything in the folder": it starts from the modules the website runner imports (`lexer`, `parser`, `evaluator`, `diagnostics`), follows `import` statements found in packed files (read with `ast`, nothing executed), and takes a package as a whole (including sub-packages), because Burrito discovers `stdlib` modules at run time with `pkgutil`. A new module, stdlib file or package used by the interpreter is picked up automatically. Today: **24 files, 104,161 bytes, 25,999 bytes zipped**; `main.py` is not included because nothing imports it. The zip is deterministic, with a sha256 manifest.
  - **Safety:** website research, frontend dependencies, virtual environments, caches and unrelated project files are never *reached*, so they cannot be packed. As defence in depth the build refuses (fails, rather than skipping) hidden, cache, dependency, environment and website directories, symlinks, paths outside the project, non-`.py` files, and totals over 2 MiB. `tools/test_pack.py` verifies this on a synthetic project full of decoys (a `.venv`, `node_modules`, a package-shaped `website/`, `editor/`, `tests/`, stray scripts, caches, a symlink) and on the real project, and checks that a program runs from **only** the extracted packed files and that Burrito's tree is untouched [Measured: all pass].
  - **Limitation:** an import of a *top-level* module built from a string at run time would not be seen by the analysis; the compatibility sweep or the self-containment test would report it as an `ImportError`.
- **Runner** (`src/burrito_runner.py`, about 50 lines): imports the unmodified Burrito modules, runs the same three calls as `main.py`, and returns JSON. It contains no language semantics. Burrito `Error`s come back structured: class name, code (`E3001`), line, column, code-point offset, and the formatted text with ANSI colours stripped. Other exceptions come back as `{kind: "python", text}`. If `main.py` ever changes its pipeline, the runner must follow; the compatibility sweep is the detector.
- **Worker** (`src/worker.js`) hosts Pyodide: loads the runtime and `regex`, unpacks the zip into the in-memory file system, imports the runner.

## 3. Input, output and diagnostics [Measured]

| Capability | Result |
|---|---|
| Submit source from JS | `runner.run(source)`; round trip about 1 ms for a typical program |
| Predefined stdin | `pyodide.setStdin` with a line array; `input()` single and multi-line forms identical to native; after the lines run out `input()` behaves as at EOF, same as native |
| Capture stdout | `setStdout({write})` receives raw bytes, decoded with a streaming `TextDecoder` (multi-byte emoji split across chunks stay intact). Programs that print without a trailing newline match native output |
| Incremental output | Needs no extra machinery. A program with steps of ~365 ms delivered its six chunks while running, at 369, 734, 1099, 1466, 1832, 2196 ms. Cost: about 15 lines in the worker to batch writes to at most one message per 30 ms or 8 KB (the 20,000-line, 1.1 MB program produced 136 messages) |
| Diagnostics | Returned as data. Positions are code-point offsets, so they need the code-point to UTF-16 conversion found in the CodeMirror investigation before display in the editor |
| Return to JS | One JSON string per run, plus streamed output chunks |

## 4. Lifecycle and isolation [Measured, Chromium]

| Requirement | Result |
|---|---|
| UI not frozen | Longest gap between animation frames **17.7 ms** over a 2.64 s run (166 frames, about 63 fps). Control: a 400 ms busy loop on the main thread registered a 414 ms gap, so the method can see a freeze |
| Stop long-running programs | **`worker.terminate()`**: 0.2 ms, stopped a runaway loop and a program blocked in one native call (`factorial(3000000)`) |
| Run again after Stop | Replacement worker ready after **1.14–1.15 s** (HTTP cache warm); its first run took 1.1–1.3 ms |
| Separate runs share no Burrito state | A name defined by one run is `UndefinedIdentifierError` (E3001) in the next. Stdin is reset per run. Python-level state (loaded modules, the registry) is shared by runs in the same worker |
| Hard isolation | A fresh worker per run guarantees it at the 1.1–1.3 s start cost. Recycle after a cancel, a timeout, a Python-kind error, or when the reported heap is high (§7) |
| Evaluated alternative: standby worker | The run after Stop took 3.8 ms because a pre-warmed spare took over. **Not adopted initially**: it doubles idle memory (36 MB wasm heap each; total browser memory not measured [Not verified]) for a saving that matters only right after Stop |
| Evaluated alternative: interrupt buffer | `KeyboardInterrupt` raised inside Python 0.7 ms after the request, even inside the native call, and the same worker ran the next program in 1.25 ms. **Not adopted initially**: it needs `SharedArrayBuffer`, which needs cross-origin-isolation headers (`COOP`/`COEP`) that many static hosts cannot send. Revisit if the host can send them |

## 5. Compatibility findings

**Corpus:** 38 programs run in Pyodide (Node) and compared with the real `main.py` under Burrito's own interpreter (Python 3.15.2) on a private copy of the interpreter files: the project's own `main.brt` and `source.brt`; Unicode (graphemes, ZWJ/flag/skin-tone emoji, combining marks, Indic and Thai clusters, `find`, `slice`, `items`, `enumerate`); collections; quantified comparisons; control flow; math; text; stdin; 15 diagnostics cases. Compared: complete stdout transcript, diagnostic text, exit status; two passes, same verdicts.

**Result: 37/38 identical.** The one difference:

| Input | Pyodide | Native |
|---|---|---|
| `length("क्षि")` (Devanagari conjunct) | 1 | 2 |
| `length("क्ष")` | 1 | 2 |

`ก็` and `👍🏽` agree (1 and 1) [Measured, `results/grapheme-probe.txt`].

**Why, as far as known:** Burrito's grapheme-aware `length`, `at`, `slice`, `items` use `regex`'s `\X`, so results follow the installed `regex` and Unicode data. The two environments differ in all of them: Pyodide 314.0.8 provides Python 3.14.2, `regex` 2026.3.32, Unicode 16.0; Burrito's own virtual environment has Python 3.15.2, `regex` 2026.11.7, Unicode 17.0. I did not isolate which of these causes the difference [Not verified].

**Decision (approved): document it; add no website-specific workaround.** Implications: the website's behaviour for such scripts is defined by the pinned Pyodide release, not by a developer's local environment. Re-run the sweep whenever either side changes (`corpus/known-differences.json` records the expectation and makes any *new* difference fail the run). The CodeMirror editor segments clusters with its own algorithm, a third source of potential differences.

**Behaviours of Burrito itself, not browser issues (identical natively and in the browser):**
- Several registered text builtins (`upper`, `lower`, `trim`, `replace`, `join`, `normalize`, `compare`, `words`, `sentences`, `startswith`, `endswith` and others) are stubs returning `None`.
- `at()` and `items()` on strings fail with a Python `TypeError`, because `text.py` redefines `enumerate`, shadowing the builtin its own functions use. (`slice` and `enumerate` work.)
- A trailing comma such as `println(1,)` raises `MissingArgumentError`, whose constructor is called with arguments in the wrong order; the diagnostic formatter then crashes with a `TypeError`. The runner returns this as `burrito-unformattable` instead of crashing.
- Lexer/parser errors such as an unterminated string, mismatched delimiters or a missing `:` are bare `ValueError`s **without a position**, as are `TypeError`s raised by stdlib functions, so the playground can show their message but cannot underline them.
- 100 nested parentheses run; 400 and deeper raise `RecursionError` (limit 1000) in both environments [Measured].

## 6. Performance [Measured unless noted]

**Download (what a first-time visitor fetches), per file (`results/transfer-sizes.json`):**

| File | Raw KB | Brotli KB | Gzip KB |
|---|---:|---:|---:|
| `pyodide.asm.wasm` (CPython + runtime) | 9,373 | 2,675 | 3,446 |
| `python_stdlib.zip` (already compressed) | 2,486 | 2,429 | 2,444 |
| `pyodide.asm.mjs` | 1,221 | 202 | 254 |
| `regex` wheel | 199 | 199 | 198 |
| `pyodide-lock.json` | 116 | 21 | 26 |
| `pyodide.mjs` | 17 | 6 | 7 |
| Packed Burrito sources | 25 | 23 | 24 |
| Runner, worker, client | 9 | 3 | 3 |
| **Total** | **13,446 (13.1 MB)** | **5,559 (5.4 MB)** | **6,402 (6.3 MB)** |

Compressed sizes were computed locally; a real host's compression level will differ. Files are immutable per release and cacheable, so this is a one-time cost per runtime version. Transfer time of the brotli total at 10 / 50 / 100 Mbps is about 4.3 / 0.9 / 0.4 s [Est, ignores latency], on top of initialisation. The Python standard library zip (2.4 MB) was not trimmed (not tried).

**Cold initialisation:** browser worker 1.29–1.34 s (Pyodide 1.13–1.16 s, `regex` 84 ms, unpack 4–5 ms, import of Burrito and registry build 76–80 ms); Node 1.33 s. HTTP cache warm, local server; **real-network first visits are not measured** [Not verified]. WebAssembly heap after start: 36 MB.

**Execution:**

| Case | Pyodide (Node / browser) | Native CPython 3.15 in-process |
|---|---|---|
| Typical sample program (`main.brt`) | 0.7 ms / 0.8 ms (1.0 ms round trip) | 0.4 ms |
| 90,000-iteration nested loop | 524 ms / 531 ms | 328 ms (**1.6× slower**) |
| 1.1 MB of output (20,000 `println` lines) | 578 ms / 626 ms | 295 ms (**about 2× slower**) |

Launching the real `main.py` as a new native process costs about 58–98 ms before any work, so a warm worker beats starting Burrito natively for typical programs.

**Cancellation and recovery:** terminate 0.2 ms; replacement worker 1.14 s; with standby 3.8 ms to first result (not adopted).

## 7. Resource protection and limits

**Nothing in this section is a security boundary, and a time limit must not be described as a memory limit.** Memory protection remains a production implementation concern.

| Mechanism | Evidence [Measured] | Limits |
|---|---|---|
| **Wall-clock limit** (main-thread timer, then terminate) | A 2,000 ms limit stopped an infinite program at 2,005 ms | Bounds *duration* only. Verified for Python-level loops and a blocking native call |
| **Output cap** | A 200,000-character cap stopped a 1.1 MB flood after 185 ms; batching sends about one message per 30 ms/8 KB | The cap and its message belong in the UI layer |
| **Memory** | An impossible 4.8 GB allocation returned a clean `MemoryError` and the worker kept working. A **valid** 1.2 GB list took **48.6 s** and left the WebAssembly heap at **2.3 GB (resident 2.4 GB), which never shrinks** within a worker. A loop that grows a list on every iteration grew resident memory only 2 MB in 12 s but is unbounded in principle | **There is no per-program memory limit.** Candidate mitigations (to be designed and tested in production work, none verified here): recycle the worker when the reported heap exceeds a threshold; cap work through the time limit and watch heap growth during a run; a smaller maximum heap if the runtime allows it. Browser-level out-of-memory behaviour, tab crashes and mobile devices were not tested [Not verified] |
| **Input size** | Stdin is supplied by the page, so the page can cap it | Not tested |
| **Stack depth** | Same `RecursionError` as native | |
| **Sandboxing** | The worker has no DOM, and Burrito's current builtins contain no file, network or OS functions (by inspection of `stdlib/`) | **Not verified as a security boundary.** Anyone able to run Burrito code could probe for interpreter bugs; the worker shares the site's origin. Keep no secrets on the site origin; consider a separate origin or sandboxed iframe if programs from untrusted links will be run automatically |

## 8. Architecture

```
build:   pack_burrito.py  ->  burrito-src.<hash>.zip   (+ manifest)     [reads Burrito, read-only]
         copy Pyodide 314.0.8 files + regex wheel (sha256 from pyodide-lock.json)  [self-hosted, pinned]
page:    BurritoRunner (main thread)  --postMessage-->  worker.js (module worker)
           run(source, {stdin, onOutput, timeoutMs, maxOutputChars})        loads Pyodide + regex + zip
           cancel() = terminate + create a new worker                       burrito_runner.run(source) -> JSON
           result: {ok} | {kind:"burrito", code, line, column, position, text}
                        | {kind:"python", text} | {kind:"cancelled", text}
```

The editor is independent of this: it can be fully interactive while `ready()` is pending. No framework, server or database is needed. The experiment's `client.js` also contains the standby and interrupt-buffer options that were measured; they are off by default and not part of the approved design.

## 9. Estimated production integration effort [Est]

| Task | Effort |
|---|---|
| Worker plus client API (prototype exists, about 120 lines) | 0.5–1 day |
| Build step: pack Burrito, fetch and verify Pyodide and wheel, cache-busted file names | 0.5 day |
| Runner result to editor diagnostics (offset conversion, token-length ranges) | 0.5 day |
| Run/Stop, stdin box, output panel, runtime-loading state | belongs to layout work, about 1 day |
| Memory-protection design and tests (§7) | 1 day or more, depending on what the runtime allows |
| CI compatibility sweep (this investigation's harness against native `main.py`) | 0.5 day |
| Hosting configuration: `.wasm` MIME type, compression, long-cache headers | 0.25 day |
| **Total** | **≈ 4–5 days** |

## 10. Known limitations and open questions

1. Only Chromium was tested; Firefox and Safari behaviour, mobile devices and real-network cold-load times are unverified.
2. Pyodide's pinned Python, `regex` and Unicode versions can differ from the developer's Burrito environment (one discrepancy found, §5). Decide whether to state the versions in the UI.
3. No per-program memory limit (§7). A memory-hungry valid program can pin about 2 GB until the worker is recycled; total browser memory with a worker was not measured.
4. Position-less errors (`ValueError`, stdlib `TypeError`) and the formatter crash on trailing commas are Burrito behaviours; improving them is a language-side decision.
5. The interrupt-buffer path needs `COOP`/`COEP` headers; whether the eventual host can send them is a hosting decision.
6. Several registered builtins are stubs, which also means the CodeMirror builtin list (generated from the registry) contains them.
7. Pyodide releases move quickly; pin the version and plan how often to update (and re-run the sweep).

## 11. Preserved artifacts

See `README.md` for the layout and the reproduction steps. Preserved: the worker, client, runner and measurement script; the packer and its tests; the runtime-assembly script (`fetch_runtime.mjs`, sha256-verified wheel); the corpus generator; the native-reference, compatibility, timing, memory, depth, grapheme and size tools; the hand-written corpus; the lockfile pinning Pyodide 314.0.8; and concise measurement records in `experiment/results/`. Not preserved because they are rebuilt: `node_modules/`, the Pyodide runtime and wheel, the packed Burrito zip, the generated corpus, native reference copies and raw results, and large logs.

## 12. What was and was not changed

Burrito's language files are unchanged and no `__pycache__` was created in the project; the CodeMirror investigation folder is unchanged. Experiments ran in a scratch workspace, and the preserved experiment was verified from a fresh directory using its README. The Pyodide runtime and `regex` wheel were downloaded with approval (runtime assembly is repeated by `npm ci` and `fetch_runtime.mjs`). No Git, publishing or accounts.

## References

- Pyodide docs: [Streams](https://pyodide.org/en/stable/usage/streams.html) · [Web workers](https://pyodide.org/en/stable/usage/webworker.html) · [Interrupting execution](https://pyodide.org/en/stable/usage/keyboard-interrupts.html) · [Downloading and deploying](https://pyodide.org/en/stable/usage/downloading-and-deploying.html) · [Loading packages](https://pyodide.org/en/stable/usage/loading-packages.html)
- [pyodide on npm](https://www.npmjs.com/package/pyodide) · [pyodide-lock.json (314.0.8)](https://cdn.jsdelivr.net/npm/pyodide@314.0.8/pyodide-lock.json)

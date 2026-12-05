# Browser execution investigation for the Burrito playground (closed)

Preserved artifacts of the 2026-12-04 investigation into running the **actual, unmodified Burrito interpreter** in a browser. `REPORT.md` has the findings and the approved decisions; `experiment/` holds the disposable experiment sources and the measurement records. This is research material, **not** the production website. Burrito itself is only ever read, never modified.

Location: `website/playground/research/browser-runtime/` inside the Burrito project (sibling of `website/playground/research/codemirror/`, which this directory does not touch or depend on).

## Layout

```
REPORT.md                       report, approved decisions, limitations, measurement summary
experiment/
  package.json, package-lock.json     pins pyodide 314.0.8 exactly (use `npm ci`)
  index.html                          browser lab page (window.measure, window.BurritoRunner)
  src/worker.js                       module Web Worker hosting Pyodide + the packaged interpreter
  src/client.js                       main-thread API: run / cancel (terminate + recreate) / dispose
  src/burrito_runner.py               website-owned runner: the same 3 calls as main.py, JSON result
  src/measure.js                      browser measurements used by the report (window.measure)
  tools/pack_burrito.py               packs the interpreter sources by reachability (+ safety checks)
  tools/test_pack.py                  tests: nothing unrelated can be packed; packed copy runs on its own
  tools/fetch_runtime.mjs             assembles public/pyodide/ from the npm package; downloads + verifies regex wheel
  tools/generate_corpus.py            writes the generated/derived programs into generated/corpus/
  tools/native_reference.py           reference results from the real main.py (on a private copy)
  tools/node_compat.mjs               compatibility sweep: every corpus program, Pyodide vs native
  tools/native_inproc.py              native in-process timings
  tools/node_limits.mjs               memory probes (oom, runaway growth, high-water mark)
  tools/depth_probe.{py,mjs}          nesting-depth / RecursionError probe
  tools/grapheme_probe.{py,mjs}       how each environment segments a few Unicode clusters
  tools/transfer_sizes.mjs            raw / gzip / brotli sizes of everything a first visit downloads
  tools/serve.py                      tiny static server (wasm MIME type; --coi adds COOP/COEP)
  corpus/                             hand-written .brt programs (+ .stdin), known-differences.json
  results/                            concise measurement records (see below)
```

## Prerequisites

- Node.js 22 or newer (developed on 26.14) and npm; network access for `npm ci` and the one wheel download.
- A Burrito checkout and a Python that can import it (3.12+, with the `regex` package installed). `python3` (any 3.9+) is enough for the packer and the corpus generator, which do not import Burrito.
- Two environment variables, so no machine-specific path is stored here:

```bash
export BURRITO_ROOT=/path/to/Burrito          # the Burrito project directory (only read)
export BURRITO_PYTHON=/path/to/python         # interpreter that can import Burrito (e.g. its .venv/bin/python)
```

Inside the project, `export BURRITO_ROOT=../../../../..` works when run from `experiment/` (the root is five levels up: `browser-runtime`, `research`, `playground`, `website`, then the root). Everything uses `python -B`, so nothing is written into Burrito.

## Reproduce

Run from `experiment/`:

```bash
cd experiment
npm ci                                  # pyodide 314.0.8 (about 13 MB unpacked)
node tools/fetch_runtime.mjs            # copies 5 runtime files, downloads regex wheel (~200 KB), verifies sha256
```

**1. Package the interpreter** (read-only on Burrito; deterministic output):

```bash
python3 -B tools/pack_burrito.py "$BURRITO_ROOT" public/burrito-src.zip public/burrito-src.manifest.json
BURRITO_ROOT="$BURRITO_ROOT" BURRITO_PYTHON="$BURRITO_PYTHON" python3 -B tools/test_pack.py --real     # expect: ALL PASSED
```

The packer starts from the modules `src/burrito_runner.py` imports and follows imports; a package is taken whole. See the header of `tools/pack_burrito.py` for the rule and the safety checks. Expected today: 24 files, about 104 KB (26 KB zipped); `main.py` is not included.

**2. Generate the programs that are not stored**, then **the native reference** and **the compatibility sweep**:

```bash
python3 -B tools/generate_corpus.py                                  # generated/corpus/
"$BURRITO_PYTHON" -B tools/native_reference.py                       # generated/results/native.json (real main.py)
node tools/node_compat.mjs                                           # expect: 37/38 identical, 1 known, 0 unexpected
```

Reading the result: `KNWN` rows are listed in `corpus/known-differences.json` and do not fail the run; a `DIFF` row is unexpected and makes the command exit with status 1. The known difference is the Unicode segmentation discrepancy described in `REPORT.md` §5; if your native environment has the same Unicode/regex versions as Pyodide, the sweep prints a note that it did not reproduce (that is fine).

**3. Measurements** (any of these can be skipped):

```bash
node tools/node_compat.mjs --record results/node-compat.json         # compact record: environment, cold start, per-program verdicts
"$BURRITO_PYTHON" -B tools/native_inproc.py --json results/native-inproc.json
node tools/transfer_sizes.mjs --json results/transfer-sizes.json
node tools/depth_probe.mjs;  "$BURRITO_PYTHON" -B tools/depth_probe.py
node tools/grapheme_probe.mjs;  "$BURRITO_PYTHON" -B tools/grapheme_probe.py
node tools/node_limits.mjs oom           # alloc of an impossible size: clean MemoryError, worker still usable
node tools/node_limits.mjs growth        # runaway loop: memory growth sampled for 12 s, then terminate
node tools/node_limits.mjs highwater     # valid 1.2 GB list: slow, and the wasm heap never shrinks (needs ~2 GB free, takes about a minute)
```

**4. Browser lab** (worker, streaming, cancellation, limits, responsiveness). Keep the browser pane visible while measuring; hidden tabs throttle animation frames.

```bash
python3 tools/serve.py 8741 &            # plain static server;  use "serve.py 8742 --coi" for the interrupt-buffer comparison
# open http://127.0.0.1:8741/index.html, then in the console:
#   await window.measure.all()           // or one part: coldStart, typicalRun, heavyRun, responsiveness, streaming,
#                                        //   cancellation, limits, isolation, diagnostics, standby, interruptBuffer
```

`window.BurritoRunner` and `window.cfg` are also exposed for manual experiments:

```js
const r = new BurritoRunner(cfg); await r.ready()
await r.run('println("hello")\n', {stdin: [], onOutput: (t) => console.log(t), timeoutMs: 5000, maxOutputChars: 200000})
r.cancel("stop")                          // terminate the worker and create a new one
```

## Records kept in `results/`

| File | Produced by | Substantiates |
|---|---|---|
| `node-compat.json` | `node_compat.mjs --record` | 37/38 identical to native; cold-start phases; per-program times |
| `native-inproc.json` | `native_inproc.py --json` | native in-process timings for the speed comparison |
| `transfer-sizes.json` | `transfer_sizes.mjs --json` | download sizes (raw / gzip / brotli) |
| `grapheme-probe.txt` | both grapheme probes | the Unicode segmentation discrepancy |
| `depth-probe.txt` | both depth probes | RecursionError behaviour |
| `limits.txt` | `node_limits.mjs` | memory probes |
| `browser-chromium.json` | `window.measure.all()` | lifecycle, cancellation, responsiveness, streaming, limits (Chromium only) |
| `measurements.md` | written from the files above | one-page summary with provenance and environment |

## Generated or installed, deliberately not preserved

`node_modules/`, `public/` (the Pyodide runtime, regex wheel, packed Burrito zip and manifest), `generated/` (generated corpus, native reference copy and raw results). All are rebuilt by the steps above. Raw logs, the scratch copy of Burrito and per-run result dumps were not kept.

## Tested with

Node 26.14.0, npm 11.21.3, Pyodide 314.0.8 (CPython 3.14.2, `regex` 2026.3.32, Unicode 16.0), Burrito's own environment Python 3.15.2 (`regex` 2026.11.7, Unicode 17.0). Browser measurements were taken in Chromium 156 only.

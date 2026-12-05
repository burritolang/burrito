# Burrito Playground

A single-page playground that runs the **actual Burrito interpreter** in the browser. The editor is CodeMirror 6; the
interpreter runs in Pyodide inside a module Web Worker. No backend: the built site is static files.

This directory is part of the Burrito repository (see the [root README](../README.md) for the language itself) and is
released under the same [MIT License](../LICENSE); the third-party software it redistributes keeps its own licenses. It reads the
Burrito sources from its parent directory at build time and never writes to them. `research/` holds the two completed
investigations (CodeMirror, browser runtime) and is not part of the site.

**Native and browser environments differ.** The playground runs Python 3.14.2 and `regex` 2026.3.32 inside Pyodide 314.0.8,
pinned by `package-lock.json`. The native interpreter is pinned separately by the root `requirements.txt` (`regex` 2026.11.7,
tested on Python 3.15.2). Their Unicode data differs; see the first item under [Known limitations](#known-limitations).

## Setup from a fresh checkout

Requirements: Node >= 22.18 (developed on 26), and a Python that can import Burrito, which means one with the `regex`
package. The simplest way is to create the repository's native environment first, from the repository root:

```bash
python3 -m venv .venv
.venv/bin/pip install -r requirements.txt
```

The build finds `.venv/bin/python` in the repository root by itself. To use another interpreter, set `BURRITO_PYTHON`
(see the table below); without either, the build stops with "No module named regex".

```bash
cd website
npm ci               # installs the pinned dependencies from package-lock.json
npm run dev          # generates the assets, then starts Vite
```

```bash
npm run typecheck      # type checking; first generates only the language metadata it needs (quick, no network)
npm test               # generates all assets first, then unit, packaging, conformance and example checks
npm run build          # assets, typecheck, production build, dist check (including the notices and the memory-growth scan)
npm run preview        # serve dist/ at http://localhost:4173
npm run test:browsers  # real-browser checks (Playwright Firefox/WebKit + Chrome); needs `npx playwright install firefox webkit`
npm run measure        # raw / gzip / brotli sizes of dist/
```

The first run that needs the runtime (`dev`, `test`, `build`) downloads the Pyodide build of `regex` (about 200 KB, from the
Pyodide release on jsDelivr, SHA-256 verified; `PYODIDE_WHEEL_BASE` points it elsewhere). Everything else comes from `npm ci`.

### Generated files (not tracked by Git)

| Path | Made by | Contents |
|---|---|---|
| `src/generated/` | `npm run assets` (`typecheck` makes the metadata and manifest only) | language metadata, interpreter manifest, build info |
| `public/runtime/` | `npm run assets` | `burrito-<hash>.zip`, the Pyodide files, the `regex` wheel |
| `public/THIRD-PARTY-NOTICES.txt` | `npm run assets` | the third-party notices (copied into `dist/`) |
| `dist/`, `dist-e2e/` | `npm run build`, `npm run build:e2e` | the production site; the browser-test build (which alone has a test hook) |
| `.cache/`, `node_modules/` | Playwright, `npm ci` | downloaded browsers and dependencies |

All of them are listed in the root `.gitignore`. A fresh checkout of the tracked files was verified to reproduce `dist/` byte for
byte after `npm ci` and `npm test`/`npm run build`.

Build-time environment variables:

| Variable | Meaning | Default |
|---|---|---|
| `BURRITO_ROOT` | Directory holding Burrito's sources | `..` |
| `BURRITO_PYTHON` | Python used to export metadata and run tests | `<root>/.venv/bin/python` if present, else `python3` |
| `VITE_GITHUB_URL` | Shows a GitHub link in the header (http/https only). No link is shown when unset. | unset |
| `VITE_EXECUTION_TIMEOUT_MS` | Time one run may take | 10000 |
| `VITE_MAX_OUTPUT_CHARS` | Output accepted per run | 200000 |
| `VITE_MAX_SOURCE_CHARS` | Source size accepted | 100000 |
| `VITE_MAX_STDIN_CHARS` | Standard-input size accepted | 100000 |
| `VITE_MAX_WASM_MEMORY_MB` | Ceiling for the interpreter's WebAssembly memory | 256 |
| `VITE_RECYCLE_HEAP_MB` | Replace the worker when its heap is above this after a run | 128 |

## How it works

```
index.html, src/main.ts            page wiring, document/preferences state, run flow
src/editor/                        CodeMirror setup, Burrito tokenizer, code-point <-> UTF-16 offsets, theme
src/runtime/client.ts              BurritoRuntime: one worker at a time, run/stop/restart, limits, stale-output guard
src/runtime/worker.ts              module worker: loads Pyodide, `regex`, the Burrito package, runs programs
python/burrito_runner.py           thin adapter: tokenize -> parse -> evaluate; returns a JSON result
scripts/build-assets.mjs           generates everything below at build time (`--metadata`: only the metadata, for type checking)
scripts/third-party-notices.mjs    builds THIRD-PARTY-NOTICES.txt from licenses/ and node_modules; also used by check-dist
licenses/                          upstream license texts for the software built into Pyodide (+ SOURCES.json, tracked)
src/generated/                     language metadata, build info, interpreter manifest (generated, not edited)
public/runtime/                    burrito-<hash>.zip, Pyodide 314.0.8 files, `regex` wheel (generated, not tracked)
```

* **Language metadata.** `scripts/export_language_metadata.py` reads Burrito's own `lexer.KEYWORDS`, `lexer.BOOLEANS` and
  the stdlib registry. There is no hand-written builtin list. `tests/conformance.ts` checks the editor tokenizer against the
  real `lexer.py` on a corpus, including every example.
* **Interpreter package.** `scripts/pack_burrito.py` starts from the modules the adapter imports and follows imports, so
  only reachable `.py` files are shipped (24 files, about 100 KB). It refuses hidden files, caches, virtual
  environments, symlinks and anything outside the Burrito tree. The zip name carries a content hash.
* **Runtime.** The page starts the worker after it is interactive. The editor never waits for it. Run before the
  runtime is ready waits for it; Stop cancels the wait.
* **Stop** terminates the worker and starts a fresh one, so it works for any program. Every run is independent: each run
  tokenizes, parses and evaluates from scratch, so variables do not carry over (checked in the browser: a name defined in
  one run is undefined in the next), and a stopped worker is discarded.
* **Positions.** Burrito reports Python code-point offsets. `src/editor/offsets.ts` converts explicitly to UTF-16
  for the editor. Diagnostics without a position (lexer and parser `ValueError`s today) are shown without a jump link.
* **Documents.** One active document, kept in `localStorage` with the preferences. New, Open and examples ask before
  replacing unsaved changes. Download counts as saving.
  The Examples menu shows the name of the example the document came from (kept while it is edited, stored with the document,
  restored after a refresh) and goes back to "Examples…" after New or Open. Choosing the shown example again reloads it,
  behind the same unsaved-changes prompt; cancelling any replacement leaves the menu as it was. The closed menu's label is
  the select's first (hidden) option, so the example itself stays pickable.

## Limits

| Limit | What it is |
|---|---|
| Execution time (10 s) | Enforced from the page by terminating the worker. Works against a program stuck in one long native call. |
| Output (200,000 characters) | Enforced while the program runs; the worker is terminated when exceeded. |
| Source and stdin (100,000 characters each) | Checked before a run, on Open and on edit. |
| WebAssembly memory (256 MiB, `VITE_MAX_WASM_MEMORY_MB`) | A ceiling on the interpreter's WebAssembly linear memory only. Installed in the worker before Pyodide loads by refusing `WebAssembly.Memory.grow` beyond it; the refusal reaches Python as `MemoryError` and the run ends with "Memory limit reached". |
| Worker recycling (heap above 128 MiB, or `MemoryError`) | Housekeeping: a heap never shrinks, so a worker a program made large is replaced after the run. |

**What the memory ceiling is, and is not.** It covers WebAssembly linear memory, which is where Python and the interpreter
allocate. It does not cover the JavaScript heap, the page, or total browser-process memory (the worker's output buffers,
the page's output view and the browser's own overhead are separate). It relies on a property that was checked, not
assumed: Emscripten grows memory only through the JavaScript `grow` call, and the Pyodide binary (16,959 functions) and
the `regex` extension (433 functions) contain no `memory.grow` instruction, so nothing grows memory around the cap. That
scan runs on every `npm run build` (`scripts/check-dist.mjs` scans each `.wasm`, `.whl` and `.so` that would be deployed),
and the build fails if a binary contains `memory.grow`, cannot be decoded, or is missing, so a Pyodide or `regex` upgrade
cannot silently invalidate the assumption. It can also be run by hand: `python3 -I scripts/scan_wasm_memory_grow.py <file>`. It was verified end to end against the real runtime (list and string doubling to the ceiling,
a single huge allocation, recovery and rerun) in Chromium, Playwright WebKit, Safari and iOS Safari. It is a practical
guard, not a security boundary, and a time limit is still not a memory limit.

## Hosting notes

* Static files only: serve `dist/`. `base` is relative (`./`), so any path works.
* `.wasm` must be served as `application/wasm`.
* Runtime files are versioned by path (`pyodide-314.0.8/`, `burrito-<hash>.zip`) and can be cached as immutable.
  `index.html` should not be. Enable brotli or gzip; the bundle sizes below are measured with them.
* No cookies, analytics or third-party requests. Everything, including Pyodide and the `regex` wheel, is self-hosted.
* `scripts/check-dist.mjs` fails the build if `dist/` contains research files, virtual environments, caches, source maps
  or sources, if the packaged interpreter does not match its manifest, if the memory-growth scan fails (above), or if
  `THIRD-PARTY-NOTICES.txt` is missing, incomplete or out of date for the shipped runtime.
* `THIRD-PARTY-NOTICES.txt` is served from the site root and carries the licenses of the bundled JavaScript, Pyodide and the
  software built into it, and `regex` (see [`../THIRD_PARTY_NOTICES.md`](../THIRD_PARTY_NOTICES.md)). Upgrading Pyodide makes
  the build fail until `licenses/SOURCES.json` has been reviewed.

## Known limitations

* **Unicode segmentation.** Pyodide 314.0.8 (Python 3.14.2, `regex` 2026.3.32, Unicode 16) counts some Devanagari
  conjuncts (for example `क्षि`) as one grapheme where the local Python 3.15.2 / `regex` 2026.11.7 (Unicode 17) counts two.
  The cause is not isolated and there is no workaround. The examples avoid it (emoji sequences, flags and skin tones
  agree). This will be revisited when Pyodide updates.
* **Interpreter behaviour is shown as it is.** Several text builtins are currently stubs that return nothing, some
  list/string helpers behave oddly (`at`/`items` on strings, `pop`), `while` is lexed but not parsed, and lexer/parser
  errors carry no position. The playground does not hide or work around any of this.
* **Browser coverage.** Verified in Chromium and in Playwright's WebKit build (full automated suite), and in Safari 27.3
  on macOS and Safari on an iOS Simulator (in-page checks plus manual touch). Firefox is unverified, not known to be
  incompatible: it was not run, because it could not be launched in the development environment. Real-device iOS/Android and a real-network cold start were not measured.
  Playwright WebKit is not Safari. Module workers are required (Chromium 80+, Firefox 114+, Safari 15+ in principle).

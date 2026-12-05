# CodeMirror 6 investigation for the Burrito playground (closed)

Preserved artifacts of the 2026-12-04 investigation. `REPORT.md` has the findings and recommendations; `experiment/` holds the disposable experiment sources. This is research material, **not** the production website. Burrito itself is only ever read, never modified.

Location: `website/playground/research/codemirror/` inside the Burrito project (future playground investigations also live under `website/playground/research/`).

## Layout

```
REPORT.md                  investigation report (incl. §11, registry-derived metadata)
experiment/
  package.json, package-lock.json   exact dependency versions (use `npm ci`)
  index.html, src/lab.js            browser test page and its helpers
  src/burrito-stream.js             StreamLanguage tokenizer (the recommended approach)
  src/burrito-indent.js             indentation and fold services
  src/burrito.grammar, call-tokens.js, burrito-lezer.js   Lezer alternative
  src/burrito-shared.js, pro-setup.js   shared metadata import, editor setup
  entries/                          bundle-size entry points
  tools/export_language_metadata.py metadata exporter (Burrito registry + lexer -> JSON)
  tools/conformance.mjs, pylex.py   CodeMirror tokenizers vs the real lexer.py
  tools/sizes.py                    gzip/brotli size table
  corpus/                           sample .brt programs, TextMate grammar snapshot
```

## Prerequisites

- Node.js 22 or newer (developed on 26.14; JSON import attributes are used) and npm.
- A Burrito checkout, and a Python interpreter that can import it (Python 3.12+; the `regex` package must be installed for the exporter, as Burrito's `stdlib` imports it).
- Two environment variables, so no machine-specific path is stored in this directory:

```bash
export BURRITO_ROOT=/path/to/Burrito          # the Burrito project directory
export BURRITO_PYTHON=/path/to/python         # interpreter that can import Burrito (conformance only needs plain Python)
```

Because this directory now lives inside the Burrito project, the root is five levels above `experiment/` (`codemirror`, `research`, `playground`, `website`, then the root), so from there `export BURRITO_ROOT=../../../../..` also works. Nothing here is imported by Burrito: its `stdlib` registry scans only the `stdlib` package.

Everything runs read-only against Burrito (`python -B`, no bytecode written into it).

## Reproduce

Run from `experiment/`:

```bash
cd experiment
npm ci                                        # installs the locked versions (about 20 MB)
```

**1. Generate the language metadata** (this is the step production builds will automate). The output is not preserved, because it is regenerated from Burrito:

```bash
"$BURRITO_PYTHON" -B tools/export_language_metadata.py "$BURRITO_ROOT" src/burrito-metadata.json
```

Reads `stdlib.registry.get_functions()` (ordinary and overloaded builtins), `lexer.KEYWORDS` and `lexer.BOOLEANS`.

**2. Generate the Lezer parser** (only needed for the Lezer variant and its bundles):

```bash
npx lezer-generator src/burrito.grammar -o src/parser.js
```

**3. Lexer conformance test.** Runs each case through the real `lexer.py` and through both CodeMirror tokenizers, then compares token starts and categories:

```bash
node tools/conformance.mjs
```

Reading the result: every case labelled `lexer: OK` must report `match` for `stream`. The one known exception is the Lezer variant on `superscript-digit` (`2²`): Lezer has no Unicode property classes, so it accepts `²` as an identifier character (see REPORT.md §4). Cases where the lexer raises an error have no reference token list, so the final `TOTAL mismatches` line is not zero by design. The recorded baseline is `{ stream: 9, lezer: 10 }`. A change in that figure, or any new `DIFF` under a `lexer: OK` case, signals lexical drift that may need a tokenizer update:

```bash
node tools/conformance.mjs | grep -A2 "lexer: OK" | grep "stream: DIFF"    # should print nothing
```

**4. Bundle sizes** (steps 1 and 2 first):

```bash
mkdir -p dist
for f in entries/*.js; do n=$(basename "$f" .js); npx esbuild "$f" --bundle --minify --format=iife --target=es2020 --legal-comments=none --outfile="dist/$n.js" --log-level=error; done
python3 tools/sizes.py
```

`--legal-comments=none` is for measurement only. A production build must keep the MIT notices.

**5. Browser lab** (timing, indentation, emoji and diagnostics experiments from the report):

```bash
npx esbuild src/lab.js --bundle --format=iife --target=es2020 --outfile=dist/lab.js
python3 -m http.server 8731 --bind 127.0.0.1
# open http://127.0.0.1:8731/index.html and use window.lab in the console
```

## Generated or installed, deliberately not preserved

`node_modules/`, `dist/`, `src/burrito-metadata.json`, `src/parser.js`, `src/parser.terms.js`. All are rebuilt by the steps above.

## Tested with

Node 26.14.0, npm 11.21, esbuild 0.28.2, `@codemirror/view` 6.44.2, Burrito on Python 3.15.2. Browser measurements were taken in Chromium 156 only.

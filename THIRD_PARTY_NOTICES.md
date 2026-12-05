# Third-party notices

This file records which third-party software Burrito's repository and its browser playground depend on or redistribute, under
which licenses, and how the notices for the deployed site are produced and checked. It is an engineering record, not legal
advice. Burrito's own source code is released under the MIT License (see [`LICENSE`](LICENSE)). This file covers third-party
software only, and none of it is relicensed under MIT: each component stays under the license listed for it.

## What the repository itself contains

The source tree contains no vendored third-party code. It declares dependencies only:

| Where | Dependency | License | Redistributed by the repository? |
|---|---|---|---|
| `requirements.txt` | `regex` 2026.11.7 (installed by `pip`) | Apache-2.0 AND CNRI-Python | No (installed by the user) |
| `website/package.json`, `package-lock.json` | CodeMirror 6 packages, Lezer, Pyodide (production); TypeScript, Vite, Playwright, `@types/node` (development) | see below | No (installed by `npm ci`) |
| `website/research/*/experiment/package-lock.json` | Lockfiles of two finished experiments: CodeMirror packages, esbuild, Shiki, Replit CodeMirror plugins (MIT; one ISC package), Pyodide (MPL-2.0), `ws` (MIT) | MIT, ISC, MPL-2.0 | No (lockfiles only) |

Development-only dependencies of the website are never served: TypeScript (Apache-2.0), Vite and its bundler (MIT), lightningcss
(MPL-2.0, a build tool), `@types/node` (MIT), Playwright (Apache-2.0) and the browser binaries it downloads into
`website/.cache` (not tracked, not redistributed).

## What the production website redistributes

`npm run build` produces `website/dist/`. Three groups of third-party software are served from it. Their notices are produced by
[`website/scripts/third-party-notices.mjs`](website/scripts/third-party-notices.mjs) into `THIRD-PARTY-NOTICES.txt` at the root of
`dist/` (about 130 KB), and `scripts/check-dist.mjs` fails the build if that file is missing, incomplete or out of date.

| Group | Components | License | Where the text comes from |
|---|---|---|---|
| **A. JavaScript bundled into the page** (15 npm packages) | `@codemirror/autocomplete`, `commands`, `language`, `lint`, `search`, `state`, `streamparser`, `view`; `@lezer/common`, `highlight`, `lr`; `@marijn/find-cluster-break`; `crelt`; `style-mod`; `w3c-keyname` | MIT | Each package's own `LICENSE` in `node_modules`, selected from the production closure of `package-lock.json` |
| **B. Pyodide 314.0.8 and what is built into it** | Pyodide itself (JavaScript, WebAssembly, Python glue) and hiwire | MPL-2.0 | `website/licenses/pyodide-LICENSE.txt` |
| | CPython 3.14.2 and the standard library (`python_stdlib.zip`) | PSF-2.0 | `cpython-LICENSE.txt` |
| | Software incorporated into CPython (expat, libmpdec, hash code and others) | various | `cpython-license.rst` (the "Licenses and Acknowledgements for Incorporated Software" part) and `expat-COPYING.txt` |
| | libffi (commit `f08493d`), zlib 1.3.1, bzip2 1.0.6, XZ Utils liblzma 5.2.2, Zstandard 1.5.7, SQLite 3.39.0 | MIT, Zlib, BSD-style, public domain, BSD-3-Clause, public domain | one file each in `website/licenses/` |
| | Emscripten 5.0.3 runtime and musl libc | MIT and NCSA; MIT | `emscripten-LICENSE.txt`, `musl-COPYRIGHT.txt` |
| **C. `regex` 2026.3.32 (WebAssembly build)** | The package Burrito imports for grapheme segmentation | Apache-2.0 AND CNRI-Python | The `LICENSE.txt` inside the shipped wheel, read at build time |

The upstream texts in `website/licenses/` are byte-for-byte copies; `SOURCES.json` records for each file its source URL, the
pinned version and a SHA-256. They were fetched on 2026-12-04.

### How the statically linked components were established

Pyodide publishes no bill of materials for `pyodide.asm.wasm`. The list in group B comes from Pyodide's own build files at the
release tag (`cpython/Setup.local` and `cpython/Makefile` at tag `314.0.8`, and `Makefile.envs`), which name the libraries linked
statically into the interpreter and their pinned versions, and from Emscripten 5.0.3's port definitions for zlib and bzip2. The
Python and Emscripten versions match the platform tag in the shipped `pyodide-lock.json` (`python 3.14.2`, `emscripten_5_0_3`). The
presence of Zstandard, lzma, bz2, sqlite, expat, libmpdec, HACL\*, libffi and hiwire code in the binary was cross-checked against
symbol and string evidence in `pyodide.asm.wasm`.

### Build verification

- `npm run assets` generates `website/public/THIRD-PARTY-NOTICES.txt` (Vite copies it into `dist/`).
- `scripts/check-dist.mjs` requires the file in `dist/` and checks that every bundled npm package, every group B component and
  the shipped `regex` wheel have their own entry containing the license text, and that the file names the shipped Pyodide version.
- The notices are pinned to the reviewed combination (Pyodide 314.0.8, Python 3.14.2, Emscripten 5.0.3, regex 2026.3.32). If a
  Pyodide upgrade changes any of them, the generator and the build fail until `website/licenses/SOURCES.json` has been reviewed and
  refreshed. This is the same idea as the memory-growth scan, which also stops an upgrade from passing unnoticed.
- Tests: `website/tests/notices.test.mjs`.

## Open points

These could not be settled with confidence and are reported rather than assumed.

1. **The statically linked set is inferred, not published.** It rests on Pyodide's build configuration and binary symbols, not on
   a link map or a Pyodide-supplied notice list. Software that those sources do not reveal could be present.
2. **Emscripten-supplied runtime pieces other than musl.** Emscripten normally links libc++, libc++abi and compiler-rt (Apache-2.0
   with the LLVM exception, which waives the attribution conditions for code embedded in object form) and a malloc
   implementation (public domain or MIT). Their presence in this particular binary was not confirmed and no text is included.
3. **JavaScript inside `pyodide.mjs` and `pyodide.asm.mjs`.** No third-party license banners were found in either file, but they
   are minified bundles and were not decomposed.
4. **CPython's incorporated-software text is included in full**, including entries (for example OpenSSL) that Pyodide's build
   disables, rather than guessing which entries apply.
5. **Notices are served as a file at the site root, not inside each bundle, and are not linked from the page** (no interface
   changes were in scope). Whether that satisfies the MIT notice condition, and whether a visible link is wanted, is a decision for
   the author.
6. **Zstandard and XZ Utils** are available under more than one license; the BSD-3-Clause terms and the public-domain status of
   liblzma are the ones reproduced.
7. **MPL-2.0 source availability.** The Pyodide files are served unmodified and the notices point to the upstream source at the
   release tag.
8. **No legal review** has been carried out.

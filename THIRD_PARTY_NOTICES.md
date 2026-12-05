# Third-party notices

This file records which third-party software Burrito's repository and its browser playground depend on or redistribute, under
which licenses, and how the notices for the deployed site are produced and checked. It is an engineering record, not legal
advice. Burrito's own source code is released under the MIT License (see [`LICENSE`](LICENSE)). This file covers third-party
software only, and none of it is relicensed under MIT: each component stays under the license listed for it.

## What the repository itself contains

The source tree contains no vendored third-party code. It declares dependencies only (the homepage in `website/landing/` has none: plain HTML,
CSS and one small script, system fonts, no packages, no images and no external requests):

| Where | Dependency | License | Redistributed by the repository? |
|---|---|---|---|
| `requirements.txt` | `regex` 2026.11.7 (installed by `pip`) | Apache-2.0 AND CNRI-Python | No (installed by the user) |
| `website/playground/package.json`, `package-lock.json` | CodeMirror 6 packages, Lezer, Pyodide (production); TypeScript, Vite, Playwright, `@types/node` (development) | see below | No (installed by `npm ci`) |
| `website/playground/research/*/experiment/package-lock.json` | Lockfiles of two finished experiments: CodeMirror packages, esbuild, Shiki, Replit CodeMirror plugins (MIT; one ISC package), Pyodide (MPL-2.0), `ws` (MIT) | MIT, ISC, MPL-2.0 | No (lockfiles only) |

Development-only dependencies of the website are not served: TypeScript (Apache-2.0), lightningcss (MPL-2.0, a build tool),
`@types/node` (MIT), Playwright (Apache-2.0) and the browser binaries it downloads into `website/playground/.cache` (not tracked, not
redistributed). The exception is a short `modulepreload` polyfill that Vite adds to every build (Vite 8 emits it through
Rolldown); it is part of the served page script, so the MIT notices of Vite and Rolldown ship in group A.

## What the production website redistributes

`npm run build` produces `website/playground/dist/`. Three groups of third-party software are served from it. Their notices are produced by
[`website/playground/scripts/third-party-notices.mjs`](website/playground/scripts/third-party-notices.mjs) into `THIRD-PARTY-NOTICES.txt` at the root of
`dist/` (about 200 KB), and `scripts/check-dist.mjs` fails the build if that file is missing, incomplete or out of date.

| Group | Components | License | Where the text comes from |
|---|---|---|---|
| **A. JavaScript bundled into the page** (17 npm packages) | `@codemirror/autocomplete`, `commands`, `language`, `lint`, `search`, `state`, `streamparser`, `view`; `@lezer/common`, `highlight`, `lr`; `@marijn/find-cluster-break`; `crelt`; `style-mod`; `w3c-keyname`; and the build tools `vite` and `rolldown` (see below) | MIT | Each package's own `LICENSE` in `node_modules`, selected from the production closure of `package-lock.json` (for `vite`, only its own license section, not the list of what its dist bundles) |
| **B. Pyodide 314.0.8 and what is built into it** | Pyodide itself (JavaScript, WebAssembly, Python glue) and hiwire | MPL-2.0 | `website/playground/licenses/pyodide-LICENSE.txt` |
| | CPython 3.14.2 and the standard library (`python_stdlib.zip`) | PSF-2.0 | `cpython-LICENSE.txt` |
| | Software incorporated into CPython (expat, libmpdec, hash code and others) | various | `cpython-license.rst` (the "Licenses and Acknowledgements for Incorporated Software" part) and `expat-COPYING.txt` |
| | libffi (commit `f08493d`), zlib 1.3.1, bzip2 1.0.6, XZ Utils liblzma 5.2.2, Zstandard 1.5.7, SQLite 3.39.0 | MIT, Zlib, BSD-style, public domain, BSD-3-Clause, public domain | one file each in `website/playground/licenses/` |
| | Emscripten 5.0.3 runtime and musl libc | MIT and NCSA; MIT | `emscripten-LICENSE.txt`, `musl-COPYRIGHT.txt` |
| | libc++, libc++abi, libunwind and compiler-rt (LLVM runtime libraries bundled with Emscripten 5.0.3) | Apache-2.0 with LLVM exceptions (legacy MIT and UIUC/NCSA terms also stated) | `llvm-libcxx-LICENSE.txt`, `llvm-libcxxabi-LICENSE.txt`, `llvm-libunwind-LICENSE.txt`, `llvm-compiler-rt-LICENSE.txt` |
| | `stackframe` and `error-stack-parser` (ports vendored into `pyodide.mjs`) | MIT | `pyodide-stackframe-LICENSE.txt` |
| **C. `regex` 2026.3.32 (WebAssembly build)** | The package Burrito imports for grapheme segmentation | Apache-2.0 AND CNRI-Python | The `LICENSE.txt` inside the shipped wheel, read at build time |

The upstream texts in `website/playground/licenses/` are byte-for-byte copies; `SOURCES.json` records for each file its source URL, the
pinned version and a SHA-256. They were fetched on 2026-12-04, except the LLVM runtime libraries and the `stackframe` port, which
were added on 2026-12-05 (their entries carry their own `retrieved` date).

### How the statically linked components were established

Pyodide publishes no bill of materials for `pyodide.asm.wasm`. The list in group B comes from Pyodide's own build files at the
release tag (`cpython/Setup.local` and `cpython/Makefile` at tag `314.0.8`, and `Makefile.envs`), which name the libraries linked
statically into the interpreter and their pinned versions, and from Emscripten 5.0.3's port definitions for zlib and bzip2. The
Python and Emscripten versions match the platform tag in the shipped `pyodide-lock.json` (`python 3.14.2`, `emscripten_5_0_3`). The
presence of Zstandard, lzma, bz2, sqlite, expat, libmpdec, HACL\*, libffi and hiwire code in the binary was cross-checked against
symbol and string evidence in `pyodide.asm.wasm`.

The 2026-12-05 review added evidence for three more things:

- **LLVM runtime libraries.** `pyodide.asm.wasm` contains libc++ code (symbols in `std::__2` carrying libc++'s ABI tag
  `ne210108`, including `std::filesystem`), libc++abi (`__cxa_throw`, `__cxa_demangle`, `__cxxabiv1` type information), the
  `_Unwind_*` exception interface and compiler-rt builtins (`__addtf3`, `__divti3`, `__ashlti3` and others). Their license texts come from
  the Emscripten 5.0.3 tag (`system/lib/{libcxx,libcxxabi,libunwind,compiler-rt}/LICENSE.TXT`). The LLVM exception waives the
  attribution conditions for portions embedded in object form, so the texts are included as a courtesy, not because the binary
  requires them.
- **`malloc`.** The binary exports `malloc` and `emscripten_builtin_malloc` and calls `sbrk`; its symbol names are stripped, so
  whether the allocator is dlmalloc (Emscripten's default, dedicated to the public domain by its author, with the CC0 reference in
  the file header at tag 5.0.3) or emmalloc (Emscripten's own, covered by the included Emscripten license text) was not determined.
  Neither needs a separate notice. mimalloc, which CPython bundles, is already in CPython's incorporated-software text.
- **JavaScript.** The source map shipped in the `pyodide` npm package lists exactly ten sources for `pyodide.mjs`; the only
  third-party ones are the vendored `stackframe` and `error-stack-parser` ports (MIT, Eric Wendelin and contributors), whose
  license is in Pyodide's repository at `src/js/vendor/stackframe/LICENSE`. `pyodide.asm.mjs` is Emscripten-generated glue
  (Emscripten license).

### Build verification

- `npm run assets` generates `website/playground/public/THIRD-PARTY-NOTICES.txt` (Vite copies it into `dist/`).
- `scripts/check-dist.mjs` requires the file in `dist/` and checks that every bundled npm package, every group B component and
  the shipped `regex` wheel have their own entry containing the license text, and that the file names the shipped Pyodide version.
- The notices are pinned to the reviewed combination (Pyodide 314.0.8, Python 3.14.2, Emscripten 5.0.3, regex 2026.3.32). If a
  Pyodide upgrade changes any of them, the generator and the build fail until `website/playground/licenses/SOURCES.json` has been reviewed and
  refreshed. This is the same idea as the memory-growth scan, which also stops an upgrade from passing unnoticed.
- Tests: `website/playground/tests/notices.test.mjs`.

## Open points

These could not be settled with confidence and are reported rather than assumed. Items resolved on 2026-12-05 are described above and
no longer listed as open.

1. **The statically linked set is inferred, not published.** It rests on Pyodide's build configuration and binary symbols, not on
   a link map or a Pyodide-supplied notice list. Software that those sources do not reveal could be present. The 2026-12-05 review
   found and added the LLVM runtime libraries and the `stackframe` port; it found nothing else.
2. **Which `malloc` is linked** (dlmalloc or emmalloc) was not determined; both are covered, see above.
3. **`pyodide.asm.mjs`** (Emscripten glue, about 1.2 MB, minified) was not decomposed. It carries no third-party license banners and
   has no source map; it is treated as Emscripten output.
4. **CPython's incorporated-software text is included in full**, including entries (for example OpenSSL) that Pyodide's build
   disables, rather than guessing which entries apply.
5. **Where the notices are.** `THIRD-PARTY-NOTICES.txt` is served from the site root, not inside each bundle, and is now linked from the
   playground's Settings menu ("Third-party licenses"). Whether that satisfies the MIT notice condition for the bundled
   JavaScript is a decision for the author or counsel.
6. **Zstandard and XZ Utils** are available under more than one license; the BSD-3-Clause terms and the public-domain status of
   liblzma are the ones reproduced.
7. **MPL-2.0 source availability (Pyodide).** The Pyodide files are served unmodified from the `pyodide` npm package 314.0.8
   (integrity pinned in `website/playground/package-lock.json`). The notices file and `SOURCES.json` point to the corresponding source at
   <https://github.com/pyodide/pyodide/tree/314.0.8>; that tag exists (checked 2026-12-05). Whether the npm artifacts were built
   byte-for-byte from that tag was not checked, and whether minified JavaScript counts as "Executable Form" under the MPL was not
   decided; the source pointer is given either way. This repository does not modify Pyodide.
8. **Vite and Rolldown.** The polyfill's exact origin (Vite or Rolldown, which took it over) was not traced, so both MIT notices
   are included. Other dependencies of those build tools are not in the output.
9. **No legal review** has been carried out. Nothing here is a claim of complete license compliance.

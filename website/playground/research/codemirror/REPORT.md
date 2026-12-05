# CodeMirror 6 Investigation for the Burrito Playground

Date: 2026-12-04 · Scope: CodeMirror only (no runtime, hosting, layout or framework decisions).

**Evidence labels:** **[Doc]** stated in official documentation · **[Measured]** I measured it in this investigation · **[Est]** my estimate · **[Not verified]** not tested here.

## 0. Bottom line

1. CodeMirror 6 provides essentially the whole editing experience out of the box. The only Burrito-specific work is a tokenizer, an indentation rule, a fold rule, a keyword/builtin list, and a small diagnostics adapter. About 150 lines of JS were needed in the prototype.
2. **Recommended highlighting approach: a `StreamLanguage` tokenizer** that mirrors `lexer.py`. It was token-for-token identical to the real Python lexer on every lexer-valid test program. It costs about **+3.6 KB gzip** over a plain editor. Do not use TextMate/Shiki. Defer Lezer until a structural need appears.
3. No frontend framework and no external service is required. Vanilla JS plus one bundler step (esbuild/Rollup/Vite) is enough. The full editor with Burrito support is about **128 KB gzip / 109 KB brotli** [Measured]. Everything is MIT.
4. **Two Burrito-side facts affect the editor design**, and neither needs a language change right now:
   - Diagnostic positions are Python **code-point** offsets, while CodeMirror uses **UTF-16** offsets. They diverge after any emoji. This is a required 5-line conversion (§8).
   - Keywords and builtins must come from one generated source, not a hand-copied list (§3, §4).

## 1. CodeMirror architecture, as it affects us

| Concept | What matters |
|---|---|
| **Modular packages** [Doc] | `@codemirror/state` (document, selection, transactions, facets), `view` (DOM, input, gutters, tooltips, decorations), `commands` (editing commands and keymaps), `language` (parsing, highlighting, indentation, folding, bracket matching), `autocomplete`, `search`, `lint`. The `codemirror` meta-package only re-exports `basicSetup`/`minimalSetup`. |
| **State vs view** [Doc] | Immutable `EditorState` plus a DOM `EditorView`. All changes are transactions (`view.dispatch`), so programmatic edits, undo and diagnostics all use one path. |
| **Extensions** [Doc] | Everything is an extension in an array. Features such as history and search are opt-in, which is what makes tree-shaking and a small bundle possible. |
| **Dynamic configuration** [Doc, Measured] | `Compartment` plus `reconfigure` effect. Measured: theme, font size, line wrapping and read-only all switch live without recreating the editor. |
| **Language support** [Doc] | A `Language` (parser plus metadata) is wrapped in a `LanguageSupport`. Highlighting, indentation, folding, bracket behaviour and completion attach to it through facets (`languageData`, `indentService`, `foldService`). Parser options: Lezer grammar, CM5-style stream parser, or a custom parser. |
| **Commands/keymaps** [Doc] | Commands are plain functions `(view) => boolean`. Keymaps are arrays of `{key, run}`. All defaults are replaceable. |

**Necessary for the playground:** `state`, `view`, `commands` (history, indent, default keymap), `language` (highlighting, indentation, folding, brackets), `@lezer/highlight` (tags for the theme).
**Optional, each cheap:** `search`, `autocomplete`, `lint`, and the community indentation-guides package.
**Not needed:** `collab`, `merge`, any `lang-*`, `legacy-modes`, `@lezer/generator`, `theme-one-dark`.

## 2. Capability matrix

Effort scale: **S** < 1 h · **M** 1–4 h · **L** 0.5–2 days [Est]. "Cost" is minified KB where measured.

| Capability | Status | Package | Burrito-specific work | Effort | Cost / notes |
|---|---|---|---|---|---|
| Line numbers | Official | `view` `lineNumbers()` | none | S | in view |
| Syntax highlighting | Official engine | `language`, `@lezer/highlight` | tokenizer + style (§4) | M | stream tokenizer ≈ +10 KB min / +3.6 KB gz [Measured] |
| Auto indentation | Official engine | `commands` `insertNewlineAndIndent`, `language` `indentOnInput` | `indentService` rule: indent after a trailing `:`, dedent `else:` | M | prototype ≈ 25 lines; verified incl. nesting, comment after `:`, `:` inside strings [Measured] |
| Indentation guides | **Community** | `@replit/codemirror-indentation-markers` 6.5.3 (MIT, published 2026-11-04) | none | S | +1.4 KB gz [Measured]; visual rendering not inspected |
| Bracket matching | Official | `language` `bracketMatching()` | none | S | |
| Auto-close brackets/quotes | Official | `autocomplete` `closeBrackets()` | `languageData.closeBrackets` | S | `(`, `[`, `"` paired; `it'` and `// don'` not paired; Backspace removes the pair [Measured] |
| Undo/redo | Official | `commands` `history()` | none | S | verified [Measured] |
| Multiple cursors/selections | Official | `state` (allowMultipleSelections), `view` (`drawSelection`, `rectangularSelection`), `search` (`selectNextOccurrence`) | none | S | 3 ranges via select-next-occurrence [Measured] |
| Find/replace | Official | `search` | none | S | ≈ 20 KB min; built-in panel; panel UI not exercised interactively [Not verified] |
| Code folding | Official engine | `language` `foldGutter`, `foldService` | indentation-based `foldService` | M | prototype ≈ 15 lines; fold and placeholder verified [Measured] |
| Active-line highlight | Official | `view` | none | S | |
| Selection-match highlight | Official | `search` `highlightSelectionMatches()` | none | S | |
| Line wrapping | Official | `EditorView.lineWrapping` | none | S | toggled live [Measured] |
| Font size | Theme/CSS | `EditorView.theme` + Compartment | UI control is the app's | S | 14→20 px live [Measured] |
| Keyboard shortcuts | Official | `view` `keymap`, `commands` keymaps | none | S | fully replaceable |
| Context menus | **None in CM6** | — | native browser menu stays; a custom menu is custom UI | L (defer) | |
| Autocompletion | Official | `autocomplete` `completeFromList` | keyword/builtin list | M | popup not exercised interactively [Not verified]; API wiring built and bundled |
| Diagnostics / error markers | Official | `lint` `setDiagnostics`, `lintGutter` | offset adapter (§8) | M | underlines, gutter markers, hover text verified [Measured] |
| Hover tooltips | Official | `view` `hoverTooltip` | builtin docs content | S–M | verified on `println` [Measured] |
| Minimap | **Community** | `@replit/codemirror-minimap` 0.5.2 (pre-1.0, MIT) | none | S–M | +4.9 KB gz [Measured]; visual result not inspected; low value for short programs |
| Read-only | Official | `EditorState.readOnly` + `EditorView.editable` | none | S | verified live toggle [Measured] |
| Mobile editing | Official, claimed | `view` | none | — | **[Not verified]** on a real touch device or IME. Chromium here exposes `EditContext`, and the changelog shows recurring mobile/EditContext fixes [Doc] |
| Accessibility | Official | `view` | document the Tab policy | S | `role=textbox`, `aria-multiline`, spellcheck/autocorrect off, gutters `aria-hidden` [Measured]. Tab is deliberately unbound to avoid a keyboard trap; Esc then Tab escapes [Doc]. **Screen-reader behaviour not tested** |
| Grapheme-aware editing | Official | `state` | none | S | see §8 |
| Light/dark themes, syntax colours | Official | `view` `EditorView.theme`, `language` `HighlightStyle` | palette | M | reused the colours in `.vscode/settings.json` unchanged [Measured] |

**What the application must supply:** toolbar, output/input panels, Run/Stop, example picker, theme/font-size/wrap controls, persistence, status bar (line/column), and layout (the editor fills its container, so set the container's height with CSS). **What CodeMirror supplies itself:** gutters, search panel, completion popup, tooltips, lint panel (Mod-Shift-m), selection and cursor drawing.

## 3. Findings from inspecting Burrito (read-only)

| Topic | Finding |
|---|---|
| Extension | `.brt` |
| Existing grammars | `editor/vscode/syntaxes/burrito.tmLanguage.json` (comments, strings with escapes, ints, `if`, calls, operators) and a **separate older copy** in `editor/burrito.tmbundle` (no comments, no escapes). Two copies already diverge. |
| Existing editor config | `editor/vscode/language-configuration.json` (`//` comments, 3 bracket pairs, auto-close incl. quotes, indent after a line ending in `:`); `.vscode/settings.json` holds the colour palettes (Dark/Light 2026) and `[burrito]` 4-space indentation. |
| Comments | `//` to end of line only. No block comments. |
| Strings | `'…'` or `"…"`. **No escape sequences** in `lexer.py`; a backslash is an ordinary character, so `'it\'s'` ends at `\'`. Newline inside a string is an error. The TextMate grammar highlights `\.` as an escape, which disagrees with the lexer [Measured]. |
| Numbers | Integers only (`str.isdigit()`, so Unicode digits count). No floats. |
| Identifiers | `str.isalpha()`/`isalnum()` plus `_`, so **Unicode letters are valid** (`名前`, `café`). An emoji outside a string or comment is an error [Measured against the real lexer]. |
| Keywords | `if else while for in lambda return`; booleans `true false`. The parser currently only handles `if/else/for/in`; `while`, `lambda`, `return` are reserved but unparsed. The TextMate grammar only knows `if`. |
| Operators | `+ - * / = < > == != <= >=`. `% ; ! $ .` etc. are `UnexpectedCharacterError`, but the TextMate grammar colours `%` and `;` as valid. |
| Delimiters | `() [] {}`, `,`, `:`. Indentation tokens are suppressed inside open brackets. |
| Indentation | Leading whitespace produces INDENT/DEDENT. Space = 1 column, **tab = to next multiple of 8**, any consistent width allowed. Blocks open after `:` plus newline. |
| Builtins | Registered implicitly: `stdlib/registry.py` registers every public function defined in each `stdlib` module. There is no explicit list, so any new public helper becomes a "builtin" automatically. |
| Unicode semantics | `length`, `at`, `slice`, `items` operate on **grapheme clusters** (`regex` `\X`). |
| Diagnostics | `Error(details, source, position)`: one **0-based Python code-point offset** (start only, no end). Codes like `E1001`; `error_formatter` derives line and column from it. Only some errors carry positions. The lexer and parser raise **plain `ValueError` with no position** for unterminated strings, bracket mismatches, "Expected ':'" and similar. |
| Observation for the language side | `parser.py` calls `MissingArgumentError(",", source, str(name), int(position))` but the class signature is `(details, source, position, function)`. The arguments appear swapped, so `error_formatter` would receive a string as `position`. I did not touch it. |

## 4. Highlighting approach comparison

| | **StreamLanguage (recommended)** | Lezer grammar | TextMate via Shiki |
|---|---|---|---|
| Reuse of existing definitions | Mirrors `lexer.py` directly; keyword/builtin lists can be generated from it | Same; grammar file is a third copy | Reuses the existing `.tmLanguage.json`, **but it is incomplete and out of sync** (§3) |
| Accuracy (measured) | 100% match with the real lexer on all lexer-valid cases (18 cases incl. Unicode, tabs, multi-line brackets) | 100% on the same cases. Approximations: no Unicode property classes, so emoji and `2²` are accepted as identifiers instead of errors | Not built; inherits the grammar's known divergences |
| Effort | S–M; ≈ 55 lines | M; ≈ 30-line grammar plus a 12-line external tokenizer for call detection plus a generator build step. Indentation structure would need an external tokenizer (the usual approach for Python-like grammars) | S for wiring, but needs a community binding (`codemirror-shiki` 0.3.0, single maintainer, pre-1.0) |
| Marginal load (min / gzip) | **+10 KB / +3.6 KB** | +30 KB / +10.3 KB (adds `@lezer/lr` 26 KB) | Shiki core + JS regex engine + grammar alone: 166 KB / 54 KB, before the binding. The Oniguruma WASM engine would add more [Est] |
| Runtime speed (measured) | Full parse of 100k lines in 119 ms | 372 ms | Not measured. CM maintainer notes Shiki duplicates parsing when a language package is already parsing [Doc, forum] |
| Gives structure/indent/fold | No tree (indent and fold done as separate services) | Yes, real syntax tree | **Highlighting only** |
| Maintenance as Burrito evolves | Update the tokenizer when `lexer.py` changes; guard with the conformance test | Update grammar; a regeneration step | Update a regex grammar |
| Verdict | **Use now** | Upgrade later if semantic features are wanted; swapping is a one-line change because both are `Language` objects | Not recommended |

**Avoiding duplicated definitions:** generate the keyword and builtin lists from `lexer.KEYWORDS`, `lexer.BOOLEANS` and the stdlib registry with a small build-time script, rather than copying them by hand. In my prototype the hand-copied builtin list wrongly included `get_functions`, `match`, `overload` and `resolve`, which are not language builtins (they live in `registry.py`/`dispatch.py`, which the registry skips). See §11 for the registry-derived replacement. Keep the conformance test (§6) in the playground repo so lexer drift is caught automatically. This investigation did not modify any Burrito file.

## 5. Recommended packages

**Runtime (all MIT):** `@codemirror/state`, `view`, `commands`, `language`, `search`, `autocomplete`, `lint`, `@lezer/highlight`. Transitive: `@lezer/common`, `@lezer/lr`, `@codemirror/streamparser`, `style-mod`, `crelt`, `w3c-keyname`, `@marijn/find-cluster-break`.
**Convenience:** `codemirror` (for `basicSetup`). Measured: `basicSetup` is 123.1 KB gz versus 124.1 KB for a hand-assembled equivalent, so there is no size reason to avoid it. Start with it, and switch to an explicit list only to remove a feature.
**Optional community:** `@replit/codemirror-indentation-markers` (maintained, +1.4 KB gz).
**Build only:** one bundler (esbuild was used here). No `@lezer/generator` unless Lezer is adopted.
**Not needed:** `legacy-modes`, `lang-python` (tempting for similarity but its grammar does not match Burrito), `theme-one-dark` (own palette is reused).

## 6. Results of feasibility experiments

All in an isolated scratch directory (§10). Built-in Chromium 156 pane on macOS, Node 26, esbuild 0.28.2, `@codemirror/view` 6.44.2 / `state` 6.7.6 / `language` 6.13.1. Single machine, no throttling.

| Experiment | Result |
|---|---|
| Minimal editor initialises | Yes. Cold first init 42 ms; warm median **2.9 ms** (30 runs, 23 KB document) |
| Existing palette reuse | The Dark 2026 colours from `.vscode/settings.json` render correctly for comments, strings, ints, calls and `if` |
| Conformance vs the real `lexer.py` | 18 cases run through the actual lexer (read-only, bytecode writing disabled). Stream and Lezer match 100% of token starts and categories on every lexer-valid input. Where the lexer raises `UnexpectedCharacterError` (`!`, `%`, `;`, `$`, emoji), both flag the same character, except Lezer accepts the emoji as an identifier. |
| Indentation | Enter after `if x:` indents 4; `else:` dedents when `:` is typed; nested blocks; trailing `// comment` after `:`; `:` inside a string does not indent; inside brackets no extra indent [Measured]. My first version failed because it misread the cursor position during Enter; fixed, and worth covering with tests. |
| Auto-close | Pairs insert and delete as listed in §2 |
| Unicode/emoji editing | `👨‍👩‍👧‍👦` (11 UTF-16 units, 7 code points, 1 grapheme): one arrow-key move, one Backspace or Delete removes the whole cluster; flag emoji likewise. This matches Burrito's `length("👨‍👩‍👧‍👦") = 1` semantics |
| Diagnostics | Underlines, gutter markers and hover message work. For `greeting = "🌯" + $5` the real lexer reports offset 17 and CodeMirror needs 18; using 17 directly would underline a space. |
| Hover tooltip, undo/redo, multi-cursor, fold, read-only, live theme/font/wrap | All pass (§2) |
| Large documents | See below |

**Bundle sizes** (minified; legal comments stripped, see §9) [Measured]:

| Bundle | min KB | gzip KB | brotli KB |
|---|---:|---:|---:|
| `EditorView` only | 199.0 | 64.3 | 56.3 |
| `minimalSetup` | 279.9 | 91.3 | 79.5 |
| `basicSetup` | 380.5 | 123.1 | 105.4 |
| hand-assembled "pro" setup (no language) | 383.2 | 124.1 | 106.3 |
| **pro + Burrito stream language** | **393.3** | **127.7** | **109.3** |
| pro + Burrito Lezer language | 413.6 | 134.4 | 115.0 |
| + indentation markers | 397.6 | 129.1 | 110.4 |
| + minimap | 409.3 | 132.6 | 113.4 |
| + one-dark theme (for reference) | 395.6 | 128.5 | 109.8 |

The official guide quotes ~75 KB gzip for `minimalSetup` [Doc]; today's measurement is 91 KB, so treat the docs figure as dated. By package, `@codemirror/view` is 193 KB of the 393 KB, `state` 46, `autocomplete` 30, `language` 30, `commands` 23, `search` 20, `lint` 14. Lazy-loading `search`/`lint`/`autocomplete` would defer roughly 64 KB min [Est]; I did not measure a split build, and given the total it is probably not worth it. The installed size (~25 MB with esbuild and caches) is irrelevant to visitor download.

**Runtime** (stream / Lezer) [Measured]:

| Document | Create | Full parse | Edit mid-document (sync) | Edit to next paint |
|---|---|---|---|---|
| 1,000 lines (23 KB) | 8 / 7 ms | 2 / 6 ms | 1.1 / 1.2 ms | 16.7 ms (vsync) |
| 10,000 lines (237 KB) | 5 / 4 ms | 14 / 36 ms | 1.2 / 1.3 ms | 16.5 ms |
| 100,000 lines (2.4 MB) | 9 / 9 ms | 119 / 372 ms | 2.8 / 2.8 ms | 16.7 ms |

Typing latency is frame-bound at every size. Parsing is incremental, and the editor only renders the viewport. Heap growth for the 2.4 MB document was in the low tens of MB, but the reading is noisy because I could not force garbage collection, so treat memory as order-of-magnitude only. Playground programs will be a few KB, so none of this is a constraint.

## 7. Estimated effort (editor layer only) [Est]

| Task | Effort |
|---|---|
| Baseline editor (`basicSetup`, container, sizing) | S |
| Productionise Burrito stream language and style from the prototype | M (2–4 h) |
| Indent, dedent and fold services plus tests | M (2–3 h) |
| Light/dark theme, font size, wrap, read-only wiring | M (3–4 h) |
| Diagnostics adapter (offset conversion, end-of-token range) | M (2–3 h), plus language-side work to give errors positions (out of scope) |
| Autocomplete and hover docs for builtins | M (2–4 h) plus doc text |
| Generated keyword/builtin list and conformance test in the repo | M (3 h) |
| **Total** | **≈ 2–3 working days including polish** |

## 8. Limitations and unresolved questions

1. **Single source of truth** for keywords, builtins and lexical rules is not decided. Recommended: a small generator script run against `lexer.py` and the registry (read-only). Needs your decision on where it lives.
2. **Burrito is still evolving.** `while`/`lambda`/`return`, floats, escapes and `%` may arrive. The stream tokenizer must follow `lexer.py`; the conformance test catches drift.
3. **Code points versus UTF-16.** Burrito reports positions in Python code points; CodeMirror uses UTF-16. Convert with a 5-line helper (`cpToUtf16`, in the prototype). Columns shown to users should state which unit they use.
4. **Grapheme parity.** CodeMirror segments clusters with its own algorithm and Python uses `regex` `\X`. They agreed on family and flag emoji, but Unicode-version differences are possible in edge cases [Not verified].
5. **Diagnostic quality is bounded by the language.** Start-only positions, several position-less `ValueError`s and the argument-order issue in §3 mean many errors cannot be underlined precisely until the interpreter reports positions. This belongs with the execution investigation.
6. **Not verified:** real mobile devices and virtual keyboards (including IME composition), screen readers, Safari/Firefox (everything was run in Chromium 156; the docs I fetched give no browser matrix), the search panel and completion popup interactively, minimap and indentation-marker visuals, and container-resize behaviour.
7. **Tab key policy.** CodeMirror deliberately does not bind Tab, for accessibility. If you bind `indentWithTab`, the docs ask you to mention the Esc-then-Tab escape somewhere in the UI [Doc].
8. **Tabs versus spaces.** The lexer treats a tab as 8 columns, so mixed tab/space files can be ambiguous. Recommend spaces (4) as in the existing VS Code settings.
9. **Licensing.** All recommended packages are MIT. MIT requires the copyright notice to ship with the bundle. My measurements used `--legal-comments=none`, so the production build must keep the notices or ship a licenses file.
10. **Upstream hosting.** The official repositories have moved from GitHub to `code.haverbeke.berlin/codemirror`. Pin exact versions in the lockfile.

## 9. Recommended configuration

**Essential:** `basicSetup` baseline (line numbers, history, bracket matching, auto-close, active line, multi-cursor, special-character display), Burrito language support with indentation, theme and highlight style from the existing palette, `lintGutter` plus push-style `setDiagnostics`, Compartments for theme, font size, wrapping and read-only (set read-only while a program runs), `indentWithTab` with a documented Esc-Tab escape.
**Advanced at minimal cost:** search panel and selection-match highlighting (already in `basicSetup`), fold gutter with the fold service, completion from the generated keyword/builtin list, hover documentation for builtins, indentation guides (+1.4 KB gz).
**Defer:** minimap, custom context menu, Lezer grammar, TextMate/Shiki, any LSP or collaborative features, lazy-loaded sub-bundles, mobile-specific custom UI.

```js
import {EditorView, basicSetup} from "codemirror"
import {keymap} from "@codemirror/view"
import {Compartment} from "@codemirror/state"
import {indentWithTab} from "@codemirror/commands"
import {lintGutter, setDiagnostics} from "@codemirror/lint"
import {burrito} from "./burrito-language.js"   // stream tokenizer + indent + fold + completion (prototype ≈ 150 lines)
import {burritoTheme} from "./burrito-theme.js" // EditorView.theme + HighlightStyle from the existing palette

const theme = new Compartment, readOnly = new Compartment
const view = new EditorView({
  parent: document.getElementById("editor"),
  doc: initialSource,
  extensions: [
    basicSetup, burrito(), lintGutter(),
    keymap.of([indentWithTab]),
    theme.of(burritoTheme("dark")),
    readOnly.of([]),
  ],
})
// toggle theme:  view.dispatch({effects: theme.reconfigure(burritoTheme("light"))})
// lock while running: view.dispatch({effects: readOnly.reconfigure([EditorView.editable.of(false)])})
// show an error: view.dispatch(setDiagnostics(view.state, [{from, to, severity: "error", message}]))   // from/to in UTF-16!
```

Integration needs: no framework (vanilla JS or TypeScript are both fine); a bundler is required because the packages use bare ESM imports. The official bundling example uses Rollup [Doc], and esbuild worked here. Output is one static JS file, so any static host works, and there are no external services at runtime.

## 10. Where the experiments are and what was changed

- Preserved in the Burrito project at `website/playground/research/codemirror/experiment/` (sources only; see `README.md` to reproduce). Key files: `src/burrito-stream.js`, `src/burrito-indent.js`, `src/burrito.grammar`, `tools/conformance.mjs`, `tools/export_language_metadata.py`, `src/lab.js`.
- The Burrito project was **not modified**: it holds no new files and no `__pycache__`. The real lexer and registry were imported read-only with bytecode writing disabled. No Git, nothing published, no accounts.

## References

- Docs: [Guide](https://codemirror.net/docs/guide/) · [Reference](https://codemirror.net/docs/ref/) · [Changelog](https://codemirror.net/docs/changelog/) · [Language package example](https://codemirror.net/examples/lang-package/) · [Bundling](https://codemirror.net/examples/bundle/) · [Linter](https://codemirror.net/examples/lint/) · [Tab handling / a11y](https://codemirror.net/examples/tab/)
- Repositories: [codemirror/view](https://code.haverbeke.berlin/codemirror/view) · [lezer](https://lezer.codemirror.net/) · [replit/codemirror-indentation-markers](https://github.com/replit/codemirror-indentation-markers) · [replit/codemirror-minimap](https://github.com/replit/codemirror-minimap)
- Community discussion: [Shiki integration thread](https://discuss.codemirror.net/t/shiki-integration-for-codemirror/9538) · [Minimal-setup bundle size thread](https://discuss.codemirror.net/t/minimal-setup-because-by-default-v6-is-50kb-compared-to-v5/4514)

## 11. Addendum: builtin metadata from Burrito's registry (single source of truth)

**Mechanism (read-only inspection).** `stdlib/registry.py` fills two dicts at import time by scanning every module in `stdlib/` (except `registry` and `dispatch`) for public functions defined in that module: `builtins` (ordinary) and `overloads` (functions tagged by `@overload`). `get_functions()` returns copies of both, and `evaluator.evaluate_program` defines every key of both in the global environment. The union of the two key sets is therefore exactly the set of identifiers a program can call without defining them. Name conflicts raise `ValueError` at import, so a build that reads the registry fails loudly on them.

**Simplest approach (no Burrito changes): a build-step script that calls `get_functions()`.** Prototype: `experiment/tools/export_language_metadata.py`, about 25 lines, no function names in it.

```
"$BURRITO_PYTHON" -B tools/export_language_metadata.py "$BURRITO_ROOT" src/burrito-metadata.json
```

It writes a 488-byte JSON file: `{keywords, atoms, builtins}`. `keywords` and `atoms` come from `lexer.KEYWORDS`/`lexer.BOOLEANS`, so they follow Burrito automatically as well. The website's language module imports the JSON; esbuild and Vite both bundle JSON natively. Measured with the real registry: 7 keywords, 2 atoms, **46 builtins**; runs in 0.1 s; the total bundle moved from 127.7 to 127.8 KB gzip. Conformance against the real lexer is unchanged (all lexer-valid cases still match 100%).

**Single-source check [Measured].** On a scratch copy of Burrito (the real project untouched), I renamed `trim` to `strip_ws`, added `shout`, and removed `print`, then reran the script unchanged. The output changed to match: added `strip_ws`, `shout`; removed `trim`, `print`. No website file was edited.

**Alternatives rejected:**
- *Reading `evaluate_program`'s environment:* the function builds the environment locally and returns `None`, so it cannot be reached without modifying Burrito.
- *Scanning `stdlib/*.py` with regex or AST:* it would reimplement the registry's rules (`__module__` filter, underscore rule, overload split), which is the duplication you want to avoid.
- *Hand-maintained list:* already proven wrong in this investigation (four false entries).

**Things to know:**
1. **Python at build time.** The export must run on Burrito's interpreter. Importing `stdlib` pulls in `regex` (installed only in Burrito's `.venv`), and `diagnostics/errors.py` needs Python 3.12+ syntax. The website build therefore depends on a working Burrito environment, either that `.venv` or one with `regex` installed. It does not touch the browser runtime, which is a separate investigation.
2. **No side effects on Burrito.** Run with `-B` (and `sys.dont_write_bytecode` is set in the script) so no `__pycache__` appears in the Burrito tree. Importing the registry prints nothing and writes nothing [Measured].
3. **Any public function in a stdlib module is a builtin.** On the scratch copy, an accidental `public_helper_oops()` showed up in the output while `_private_helper()` did not. The export is faithful to the registry, so highlighting will list exactly what the interpreter accepts, including any public helper. Prefixing a helper with `_` on the Burrito side is the existing convention that hides it; that stays a Burrito decision.
4. **Freshness.** Regenerate on every website build (as a `prebuild` step) and keep the JSON out of version control, so it cannot go stale.
5. **Free extras if wanted later.** The same registry gives each function's `inspect.signature` and `__doc__` (only `input` has a docstring today), which could feed autocomplete detail and hover text without any manual list. Not built, since you asked for names only.

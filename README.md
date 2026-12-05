# Burrito

Burrito is an independently developed, early-stage programming language with an interpreter written in Python. It has
indentation-based blocks, a small set of value types, and a standard library that is dispatched by argument type. A browser
playground in this repository runs the real interpreter, unmodified, in your browser.

**Status: early development.** The language and the interpreter change without notice. There are no releases or version
numbers yet, the language has no formal specification, and several parts of the standard library are placeholders (see
[Known limitations](#known-limitations)). Nothing here should be relied on for real work yet.

## Official project identity

| | |
|---|---|
| Project | Burrito |
| Organization | Burrito (`burritolang`) |
| Official homepage | <https://burritolang.org> |
| Interactive playground | <https://play.burritolang.org> |
| GitHub organization | <https://github.com/burritolang> |
| Repository | <https://github.com/burritolang/burrito> |
| General contact | contact@burritolang.org |
| Security contact | security@burritolang.org |
| Source file extension | `.brt` |
| License | [MIT](LICENSE) |

The GitHub repository is public, and the playground (built from [`website/playground/`](website/playground)) is live at
<https://play.burritolang.org>. The homepage ([`website/landing/`](website/landing)) is prepared but not deployed yet, so
`burritolang.org` may not serve it until it is.

## Current design direction

What the implementation shows today (this describes the code, not a roadmap):

- **Quantified comparisons:** `any(prices) > 10` and `all(prices) <= 15` compare a whole list at once.
- **Copy on assignment:** assigning a list copies it, so changing one variable does not change another.
- **Text in user-perceived characters:** `length`, `count`, `find` and `split` work on grapheme clusters, so a flag emoji counts as one character.
- **Diagnostics with a location:** errors carry a code, the source line and a caret.

## A first look

### Quantified comparisons

```burrito
prices = [12, 5, 3, 9, 6]

if any(prices) > 10:
    println("Some item costs more than $10.")

if all(prices) <= 15:
    println("Every item costs $15 or less.")

if all(prices) > 10:
    println("Never printed.")
else:
    println("Not every item costs more than $10.")
```

```text
Some item costs more than $10.
Every item costs $15 or less.
Not every item costs more than $10.
```

### Values are copied on assignment

```burrito
a = [1, 2]
b = a
push(b, 3)
println(a)
println(b)
```

```text
[1, 2]
[1, 2, 3]
```

### Text is counted in what you see

```burrito
flags = "🇯🇵🇫🇷🇯🇵"
println(length(flags))
println(count(flags, "🇯🇵"))
println(find(flags, "🇯🇵"))
```

```text
3
2
[0, 2]
```

### Standard input

```burrito
name = input()
println("Hello, " + name + "!")
```

With `Ada` on standard input:

```text
Hello, Ada!
```

### Diagnostics

```burrito
budget = 30
println(total)
```

```text
  File "source.brt", line 2, column 9
    println(total)
            ^
[E3001] UndefinedIdentifierError: Identifier 'total' is not defined
```

(The interpreter prints the full path of the file and colours the message red.)

## What exists today

- **Values:** integers, strings (single or double quotes, no escape sequences), booleans (`true`, `false`) and lists.
  Division produces a number with a fraction. There are no float literals.
- **Statements:** assignment, `if` / `else`, and `for name in list:`. Blocks are indentation based, comments start with `//`.
- **Operators:** `+ - * /` (also `+` and `*` on text and lists), `== != < <= > >=`, and quantified comparisons.
- **Standard library** (functions that work today):
  - output and input: `print`, `println`, `input`
  - lists: `length`, `isempty`, `contains`, `push`, `shallowcopy`, `enumerate`
  - text: `length`, `count`, `find`, `split`, `enumerate`
  - numbers: `abs`, `power`, `root`, `min`, `max`, `clamp`, `sum`, `round`, `floor`, `ceiling`, `truncate`, `sign`, `mod`,
    `gcd`, `lcm`, `factorial`
  - quantifiers: `any`, `all`
- **Overloads:** several names (`length`, `contains`, `enumerate`) pick an implementation from the argument types.
- **Diagnostics:** coded errors for unexpected characters (`E1001`), a missing newline (`E2001`), undefined names (`E3001`),
  division by zero (`E3002`), calling a non-function (`E3004`), wrong argument counts (`E3005`) and failed overload
  resolution (`E3006`).

## Requirements and environments

Burrito runs in two separate environments that are pinned independently:

| | Native interpreter | Browser playground |
|---|---|---|
| Python | 3.15.2 (tested) | 3.14.2, inside Pyodide 314.0.8 |
| `regex` | 2026.11.7, pinned in [`requirements.txt`](requirements.txt) | 2026.3.32, the build Pyodide provides, pinned by Pyodide's lock file |
| Unicode version of `regex` | 17 | 16 |

- **Python 3.12 or newer** is the minimum inferred from the syntax: `diagnostics/errors.py` puts double quotes inside an
  f-string expression, which only Python 3.12 and later accept. Python 3.10.11 and 3.11.18 were checked and fail to compile
  that file. **Python 3.12 and 3.13 have not been run.** The versions actually tested are 3.15.2 natively and 3.14.2 in the browser.
- **[`regex`](https://pypi.org/project/regex/)** is the only third-party Python dependency. Burrito uses it to split text into
  grapheme clusters.
- **Known discrepancy.** The two environments differ in Python, `regex` and Unicode versions, and some Devanagari conjuncts (for
  example `क्षि`) are counted as one grapheme in the browser and as two natively. Emoji sequences, flags and skin tones agree. The cause
  has not been isolated and there is no workaround yet; it is expected to be revisited when Pyodide updates.

## Run the interpreter

```bash
python3 -m venv .venv
source .venv/bin/activate
pip install -r requirements.txt
```

The entry point, `main.py`, currently runs one fixed file: `source.brt`, in the same directory as `main.py`. It does not
take a path argument. To run your own program, put it in `source.brt` (the file that ships there is a small conditions
test; [`main.brt`](main.brt) is a longer sample program):

```bash
python main.py
```

Use `python -B main.py` to keep Python from writing `__pycache__` folders into the source tree. The exit code is 0 on
success and 1 to 4 for the error families below.

## Interpreter architecture

```
source text -> lexer.tokenize -> parser.parse -> evaluator.evaluate_program -> output / diagnostic
```

| Path | Role |
|---|---|
| `main.py` | Entry point: reads `source.brt`, runs the three stages, prints a formatted diagnostic on an `Error` |
| `lexer.py` | Hand-written tokenizer, with indentation tracking (`INDENT` / `DEDENT`) |
| `parser.py` | Recursive-descent parser that produces a tree of tuples |
| `evaluator.py` | Tree-walking evaluator |
| `runtime/` | Environment, native-function and overload wrappers, quantified values, value-copy rules, execution context |
| `stdlib/` | Built-in functions, found automatically by `stdlib/registry.py`. Overloads are declared with `@overload`. |
| `diagnostics/` | Error classes with codes and exit codes, source-line formatting |

Error codes are grouped by stage: `E1xxx` lexical, `E2xxx` parser, `E3xxx` runtime, `E4xxx` type.

## Editor integration

Syntax highlighting for `.brt` files, a comment toggle, bracket pairs and automatic indentation after a line ending in `:`.
There is no language server and no autocompletion.

- [`editor/vscode`](editor/vscode): a Visual Studio Code extension (*Burrito Language*, identifier `burritolang.burrito-language`,
  version 0.0.1). It is not published, and the `burritolang` publisher has not been registered with the Visual Studio Marketplace
  yet. To try it, open that folder in VS Code and run the *Run Burrito Extension* launch configuration.
- [`editor/burrito.tmbundle`](editor/burrito.tmbundle): the same TextMate grammar as a TextMate bundle.
- [`.vscode/settings.json`](.vscode/settings.json): token colours for the Burrito scopes in two VS Code themes, and
  four-space indentation for `.brt` files.

## Browser playground

[`website/playground/`](website/playground) is a single-page playground: a CodeMirror 6 editor with the real interpreter running in Pyodide
inside a Web Worker. There is no server; the built site is static files. Runs stop after 10 seconds, output is limited to
200,000 characters, and the interpreter's memory is capped at 256 MiB (a practical guard, not a security boundary). The production build links to this repository from the header and to the
third-party license notices from the Settings menu.

```bash
cd website/playground
npm ci
npm run dev          # development server
npm run typecheck    # type checking (generates only the language metadata it needs)
npm test             # unit, packaging, conformance and example checks
npm run build        # production build into website/playground/dist
npm run preview      # serve website/playground/dist locally
```

Node.js 22.18 or newer is required. The playground build imports Burrito itself, so it needs a Python that can import it
(that is, one with `regex` installed): it uses `.venv/bin/python` in this directory when that exists, so create the virtual
environment above first, or set `BURRITO_PYTHON` to another interpreter. The first `npm run dev`, `npm test` or `npm run build`
also downloads the Pyodide build of `regex` (about 200 KB) and checks its SHA-256. The build reads Burrito's sources and never
modifies them. Generated files (`dist/`, `public/runtime/`, `src/generated/`, the notices file) are not tracked; see
[`website/playground/README.md`](website/playground/README.md) for the details, the limits and the hosting notes.

## Known limitations

These describe the interpreter as it is. None of it is hidden or worked around in the playground.

- **Reserved, not implemented:** `while`, `lambda` and `return` are keywords but are not parsed, and `{` `}` are tokenized
  but there is no dictionary or set syntax. There are no functions you can define, no `elif`, no `and` / `or` / `not`, no
  negative literals (write `0 - 5`) and no float literals.
- **Placeholders:** these functions exist but currently do nothing (they return `None`): `contains` on text, `startswith`,
  `endswith`, `upper`, `lower`, `trim`, `replace`, `join`, `normalize`, `compare`, `words`, `sentences` and `insert`.
- **Known defects:** `at` and `items` fail on text; `for` over a text iterates code points rather than characters; ordering
  comparisons (`<`) on non-numbers raise a Python `TypeError`; booleans print as `True` / `False`.
- **Error reporting is partial:** lexer and parser `ValueError`s and library `TypeError`s reach the user as a Python
  traceback rather than a Burrito diagnostic, and a call with a missing argument (`E2002`) currently fails while formatting
  its own message.
- **Entry point:** it runs only `source.brt`, as described above.

## Repository organization

| Path | Contents |
|---|---|
| `lexer.py`, `parser.py`, `evaluator.py`, `main.py` | Language front end and entry point |
| `runtime/`, `stdlib/`, `diagnostics/` | Evaluator support, standard library, error reporting |
| `source.brt`, `main.brt` | Sample programs |
| `LICENSE` | Burrito's license (MIT) |
| `requirements.txt` | Native Python dependency |
| `editor/` | TextMate bundle and VS Code extension |
| `website/` | Everything that is published on the web, one directory per site, each deployed on its own |
| `website/landing/` | Homepage for `burritolang.org`: plain HTML and CSS, no build step, no dependencies |
| `website/playground/` | Browser playground for `play.burritolang.org` (Vite, TypeScript, CodeMirror 6, Pyodide) with its tests and build scripts |
| `website/playground/licenses/` | Upstream license texts for the software the playground redistributes |
| `website/playground/research/` | Two closed investigations that led to the playground's design (`codemirror/`, `browser-runtime/`), kept with their reproduction steps |

## License and third-party notices

Burrito is released under the MIT License. If you build a project or programming language based on Burrito's implementation, acknowledgement of the original project is appreciated.

The full license text is in [`LICENSE`](LICENSE). The acknowledgement request above is voluntary: it is not an additional
condition of the license, and the MIT License alone governs the use of Burrito's own source code.

The playground redistributes third-party software (CodeMirror, Pyodide with CPython, `regex` and others), and the repository
depends on more. That software stays under its own licenses and is not relicensed under MIT. Those licenses and the open items
are in [`THIRD_PARTY_NOTICES.md`](THIRD_PARTY_NOTICES.md); every production build includes the full texts as
`THIRD-PARTY-NOTICES.txt`.

## Contributing

Contributions are welcome through GitHub Issues and Pull Requests. The official project is maintained by its owner, who decides
what is merged. Report security problems privately to security@burritolang.org rather than in a public issue.

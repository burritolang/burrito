"""Website-side runner: the same three calls as Burrito's main.py (tokenize -> parse -> evaluate_program),
but with the source passed in and failures returned as data. It contains no language semantics.

Imports the unmodified Burrito modules (lexer, parser, evaluator, diagnostics) from the packaged sources.
Standard input/output are handled by the host (Pyodide setStdin/setStdout), exactly as sys.stdin/sys.stdout
would be for main.py on a terminal.
"""
import json
import re
import sys

from lexer import tokenize
from parser import parse
from evaluator import evaluate_program
from diagnostics.errors import Error, error_formatter

_ANSI = re.compile(r"\x1b\[[0-9;]*m")


def _location(error: Error) -> dict:
    # Same arithmetic as diagnostics.errors.error_formatter (line/column from the code-point offset).
    source, position = error.source, error.position
    line = source.count("\n", 0, position) + 1
    column = position - (source.rfind("\n", 0, position) + 1) + 1
    return {"position": position, "line": line, "column": column}


def run(source: str, path: str = "<playground>") -> str:
    """Execute Burrito source; return a JSON string describing the outcome (stdout is streamed separately)."""
    result = {"ok": True}
    try:
        tokens = tokenize(source)
        tree = parse(tokens, source)
        evaluate_program(tree, source, path)
    except Error as error:                       # Burrito diagnostics (E1xxx-E4xxx), with a source position
        result = {"ok": False, "kind": "burrito", "name": type(error).__name__,
                  "code": f"E{error.exit_code}{error.error_number:03d}", "exitCode": error.exit_code}
        try:
            result.update(_location(error))
            result["text"] = _ANSI.sub("", error_formatter(error, file_path=path))
        except BaseException as inner:           # the formatter itself failed (see report: MissingArgumentError)
            result["kind"] = "burrito-unformattable"
            result["text"] = f"{type(error).__name__} raised, but formatting it failed: {type(inner).__name__}: {inner}"
    except KeyboardInterrupt:
        result = {"ok": False, "kind": "interrupted", "text": "KeyboardInterrupt"}
    except RecursionError as error:
        result = {"ok": False, "kind": "python", "name": "RecursionError", "text": f"RecursionError: {error}"}
    except MemoryError:
        result = {"ok": False, "kind": "python", "name": "MemoryError", "text": "MemoryError"}
    except Exception as error:                   # ValueError/TypeError/IndexError raised without a Burrito position
        result = {"ok": False, "kind": "python", "name": type(error).__name__,
                  "text": f"{type(error).__name__}: {error}"}
    finally:
        try:
            sys.stdout.flush()
        except Exception:
            pass
    return json.dumps(result, ensure_ascii=False)

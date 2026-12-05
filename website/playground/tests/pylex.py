"""Reference tokenization by the REAL lexer.py (read-only import, no bytecode): used by tests/conformance.ts.

    BURRITO_ROOT=... python -B tests/pylex.py <file.brt>      prints JSON

For input the lexer rejects with a position, the tokens BEFORE that position are included (obtained by lexing the prefix),
so the editor can be compared on everything the lexer accepted and must flag the rejected character itself.
"""
import json
import os
import sys

root = os.environ.get("BURRITO_ROOT")
if not root:
    sys.exit("Set BURRITO_ROOT to the Burrito project directory")
sys.path.insert(0, root)
sys.dont_write_bytecode = True
from lexer import tokenize  # noqa: E402

SKIP = ("INDENT", "DEDENT", "NEWLINE")


def tokens_of(text):
    return [(t["type"], t["position"], t["value"]) for t in tokenize(text) if t["type"] not in SKIP]


with open(sys.argv[1], encoding="utf-8") as handle:
    source = handle.read()
try:
    out = {"ok": True, "tokens": tokens_of(source)}
except BaseException as error:
    position = getattr(error, "position", None)
    out = {"ok": False, "error": type(error).__name__ + ": " + str(error), "pos": position}
    if position is not None:
        try:
            out["tokens"] = tokens_of(source[:position])
        except BaseException:
            pass
print(json.dumps(out))

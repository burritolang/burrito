import os, sys, json
root = os.environ.get("BURRITO_ROOT")
if not root:
    sys.exit("Set BURRITO_ROOT to the Burrito project directory")
sys.path.insert(0, root)   # read-only import of the real lexer
sys.dont_write_bytecode = True
from lexer import tokenize
src = open(sys.argv[1], encoding="utf-8").read()
try:
    toks = tokenize(src)
    out = {"ok": True, "tokens": [(t["type"], t["position"], t["value"]) for t in toks if t["type"] not in ("INDENT","DEDENT","NEWLINE")]}
except BaseException as e:
    out = {"ok": False, "error": type(e).__name__ + ": " + str(e), "pos": getattr(e, "position", None)}
print(json.dumps(out))

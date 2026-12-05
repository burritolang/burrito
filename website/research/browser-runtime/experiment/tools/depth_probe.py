import os, sys, json
sys.dont_write_bytecode = True
sys.path.insert(0, os.environ["BURRITO_ROOT"]); sys.path.insert(0, os.path.join(os.path.dirname(__file__), "..", "src"))
import burrito_runner
for depth in [100, 400, 1000, 3000]:
    src = "x = " + "(" * depth + "1" + ")" * depth + "\nprintln(x)\n"
    r = json.loads(burrito_runner.run(src)); print(depth, r.get("kind", "ok"), r.get("name", ""), (r.get("text") or "")[:60])

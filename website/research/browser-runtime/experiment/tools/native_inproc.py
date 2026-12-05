"""In-process native timings of the website runner under BURRITO_PYTHON (no process start-up, no Pyodide).
    BURRITO_ROOT=... python3 -B tools/native_inproc.py [--json out.json]
Burrito is imported read-only from BURRITO_ROOT (no bytecode is written). Median of 5 runs per program."""
import json, os, sys, time
sys.dont_write_bytecode = True
base = os.path.join(os.path.dirname(os.path.abspath(__file__)), "..")
sys.path.insert(0, os.environ["BURRITO_ROOT"]); sys.path.insert(1, os.path.join(base, "src"))
import burrito_runner
devnull = open(os.devnull, "w")
rows = {}
for name in ["perf_loops", "flood_output", "perf_small", "project_main"]:
    path = next(p for p in (os.path.join(base, d, name + ".brt") for d in ("corpus", "generated/corpus")) if os.path.exists(p))
    src = open(path, encoding="utf-8").read()
    times = []
    for _ in range(5):
        old = sys.stdout; sys.stdout = devnull
        t = time.perf_counter(); burrito_runner.run(src); times.append((time.perf_counter() - t) * 1000)
        sys.stdout = old
    times.sort(); rows[name] = round(times[2], 1)
    print(f"{name:14} native in-process median {times[2]:8.1f} ms")
if "--json" in sys.argv:
    json.dump({"python": sys.version.split()[0], "medianMs": rows}, open(sys.argv[sys.argv.index("--json") + 1], "w"), indent=1)

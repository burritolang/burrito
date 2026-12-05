"""Reference results: run every corpus program through the REAL main.py under BURRITO_PYTHON.

    BURRITO_ROOT=/path/to/Burrito BURRITO_PYTHON=/path/to/python python3 -B tools/native_reference.py [out.json]

main.py reads ./source.brt, so each program has to be written to a file named source.brt. To leave the real
project untouched, the interpreter files (exactly the set the packer selects, plus main.py) are copied into
generated/native-copy/ and main.py runs there. Burrito itself is only read. Reads corpus/ and generated/corpus/.
"""
import json, os, shutil, subprocess, sys, time

HERE = os.path.dirname(os.path.abspath(__file__))
sys.dont_write_bytecode = True
sys.path.insert(0, HERE)
import pack_burrito as pk

root, python = os.environ["BURRITO_ROOT"], os.environ["BURRITO_PYTHON"]
base = os.path.join(HERE, "..")
out = sys.argv[1] if len(sys.argv) > 1 else os.path.join(base, "generated", "results", "native.json")
copy = os.path.join(base, "generated", "native-copy")
shutil.rmtree(copy, ignore_errors=True)
for rel in pk.collect(root, pk.runner_entries(root, os.path.join(base, "src", "burrito_runner.py"))) + ["main.py"]:
    os.makedirs(os.path.dirname(os.path.join(copy, rel)), exist_ok=True)
    shutil.copy(os.path.join(root, rel), os.path.join(copy, rel))

programs = {}
for directory in (os.path.join(base, "corpus"), os.path.join(base, "generated", "corpus")):
    if os.path.isdir(directory):
        for f in os.listdir(directory):
            if f.endswith(".brt"):
                programs[f[:-4]] = os.path.join(directory, f[:-4])
results = {}
for name in sorted(programs):
    if name.startswith("hang_"):                       # never terminates natively; covered by the cancellation tests
        results[name] = {"skipped": True}
        continue
    with open(programs[name] + ".brt", encoding="utf-8") as handle:
        source = handle.read()
    with open(os.path.join(copy, "source.brt"), "w", encoding="utf-8", newline="\n") as handle:
        handle.write(source)
    stdin = open(programs[name] + ".stdin", encoding="utf-8").read() if os.path.exists(programs[name] + ".stdin") else ""
    started = time.perf_counter()
    try:
        done = subprocess.run([python, "-B", "main.py"], cwd=copy, input=stdin, capture_output=True, text=True, timeout=60,
                              env={**os.environ, "PYTHONDONTWRITEBYTECODE": "1", "PYTHONIOENCODING": "utf-8"})
        results[name] = {"stdout": done.stdout, "stderr": done.stderr, "code": done.returncode, "ms": round((time.perf_counter() - started) * 1000)}
    except subprocess.TimeoutExpired:
        results[name] = {"timeout": True}
os.makedirs(os.path.dirname(out), exist_ok=True)
with open(out, "w", encoding="utf-8") as handle:
    json.dump(results, handle, ensure_ascii=False, indent=1)
version = subprocess.run([python, "-c", "import sys, regex, unicodedata; print(sys.version.split()[0], regex.__version__, unicodedata.unidata_version)"], capture_output=True, text=True).stdout.strip()
print(f"{sum(1 for r in results.values() if 'stdout' in r)} programs run natively ({version}: python regex unicode) -> {out}")

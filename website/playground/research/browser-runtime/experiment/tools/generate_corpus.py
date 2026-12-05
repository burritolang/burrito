"""Write the programs that are generated or derived rather than stored, into generated/corpus/.

    BURRITO_ROOT=/path/to/Burrito python3 -B tools/generate_corpus.py

  perf_loops     90,000-iteration nested loop (CPU-bound timing program)
  flood_output   20,000 println lines (about 1.1 MB of output; output-volume and cap tests)
  project_main   the project's own main.brt   (copied from BURRITO_ROOT, read-only)
  project_source the project's own source.brt (copied from BURRITO_ROOT, read-only)

The small hand-written programs live in corpus/ and are not generated. Harnesses read both directories.
"""
import os
import sys

root = os.environ.get("BURRITO_ROOT")
if not root:
    sys.exit("set BURRITO_ROOT to the Burrito project directory")
out = os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "generated", "corpus")
os.makedirs(out, exist_ok=True)


def write(name: str, text: str) -> None:
    with open(os.path.join(out, name + ".brt"), "w", encoding="utf-8", newline="\n") as handle:
        handle.write(text)
    print(f"{name:15} {len(text.encode('utf-8')):7} bytes")


def numbers(n: int) -> str:
    return "[" + ", ".join(str(i) for i in range(n)) + "]"


write("perf_loops", f"total = 0\nouter = {numbers(300)}\ninner = {numbers(300)}\nfor a in outer:\n    for b in inner:\n        total = total + a * b - 1\nprintln(total)\n")
write("flood_output", f"for i in {numbers(20000)}:\n    println(\"line\", i, \"xxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxx\")\n")
for name, source in (("project_main", "main.brt"), ("project_source", "source.brt")):
    with open(os.path.join(root, source), encoding="utf-8") as handle:
        write(name, handle.read())

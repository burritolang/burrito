"""Tests for the interpreter packer (scripts/pack_burrito.py).  No third-party packages needed.

    python3 -B tests/test_pack.py                  # synthetic project with decoys + determinism
    python3 -B tests/test_pack.py --real      (BURRITO_ROOT defaults to the directory above website/; BURRITO_PYTHON to <root>/.venv/bin/python)
        # additionally: pack the real Burrito project, check the file list, check that Burrito was not
        # touched, and run a program from ONLY the extracted packed files (self-containment check)
"""
import json
import os
import subprocess
import sys
import tempfile
import zipfile

HERE = os.path.dirname(os.path.abspath(__file__))
sys.dont_write_bytecode = True
sys.path.insert(0, os.path.join(HERE, "..", "scripts"))
import pack_burrito as pk  # noqa: E402

failures = []


def check(name: str, condition: bool, detail: str = "") -> None:
    print(("PASS  " if condition else "FAIL  ") + name + (f"  [{detail}]" if detail and not condition else ""))
    if not condition:
        failures.append(name)


def write(root: str, rel: str, text: str = "") -> None:
    path = os.path.join(root, rel)
    os.makedirs(os.path.dirname(path), exist_ok=True)
    with open(path, "w", encoding="utf-8") as handle:
        handle.write(text)


def synthetic_project(root: str) -> None:
    # the interpreter (what must be packed)
    write(root, "lexer.py", "import regex\nfrom helper import h\n")
    write(root, "helper.py", "x = 1\n")                               # top-level module imported by the lexer: reachable
    write(root, "parser.py", "from lexer import h\nfrom runtime.values import V\n")
    write(root, "evaluator.py", "import stdlib\nfrom diagnostics import errors\n")
    write(root, "runtime/__init__.py")
    write(root, "runtime/values.py", "from . import context\n")
    write(root, "runtime/context.py")
    write(root, "stdlib/__init__.py")
    write(root, "stdlib/registry.py")
    write(root, "stdlib/text.py", "import math\nimport unicodedata\n")  # stdlib names must not resolve to Burrito files
    write(root, "stdlib/sub/__init__.py")                               # sub-package, found only by directory walk
    write(root, "stdlib/sub/more.py")
    write(root, "stdlib/data.txt", "not python")
    write(root, "stdlib/__pycache__/text.cpython-314.pyc", "cache")
    write(root, "diagnostics/__init__.py")
    write(root, "diagnostics/errors.py")
    # decoys (must never be packed)
    write(root, "main.py", "import lexer\n")                            # CLI: imported by nothing
    write(root, "build_metadata.py", "print('unrelated script')\n")
    write(root, "conftest.py")
    write(root, ".venv/lib/python3.15/site-packages/regex/__init__.py")
    write(root, ".venv/pyvenv.cfg", "home = x\n")
    write(root, "venv/pyvenv.cfg", "home = x\n")
    write(root, "venv/lib/site-packages/dep/__init__.py")
    write(root, "node_modules/pkg/tool.py")
    write(root, "website/__init__.py")                                   # even a package-shaped website is not reached
    write(root, "website/research/codemirror/experiment/tools/export_language_metadata.py")
    write(root, "website/research/browser-runtime/experiment/src/burrito_runner.py")
    write(root, "editor/__init__.py")
    write(root, "editor/vscode/grammar.py")
    write(root, "tests/__init__.py")
    write(root, "tests/test_all.py")
    write(root, "docs/conf.py")
    write(root, "__pycache__/lexer.cpython-314.pyc", "cache")
    write(root, "main.brt", "println(1)\n")
    write(root, "README.md", "x")
    write(root, "package.json", "{}")


EXPECTED = ["diagnostics/__init__.py", "diagnostics/errors.py", "evaluator.py", "helper.py", "lexer.py", "parser.py",
            "runtime/__init__.py", "runtime/context.py", "runtime/values.py", "stdlib/__init__.py", "stdlib/registry.py",
            "stdlib/sub/__init__.py", "stdlib/sub/more.py", "stdlib/text.py"]
RUNNER = "from lexer import tokenize\nfrom parser import parse\nfrom evaluator import evaluate_program\nfrom diagnostics.errors import Error\nimport json, re, sys\n"


def expect_error(name: str, root: str, entries={"lexer", "parser", "evaluator", "diagnostics"}, **kwargs) -> None:
    with tempfile.TemporaryDirectory() as out:
        try:
            pk.build(root, os.path.join(out, "a.zip"), os.path.join(out, "a.json"), entries, **kwargs)
            check(name, False, "expected PackError, build succeeded")
        except pk.PackError as error:
            check(name, True, str(error))


def synthetic_tests() -> None:
    with tempfile.TemporaryDirectory() as tmp:
        root = os.path.join(tmp, "project")
        os.makedirs(root)
        synthetic_project(root)
        runner = os.path.join(tmp, "runner.py")
        write(tmp, "runner.py", RUNNER)
        entries = pk.runner_entries(root, runner)
        check("runner entry modules come from the runner's own imports", entries == {"lexer", "parser", "evaluator", "diagnostics"}, str(sorted(entries)))
        manifest = pk.build(root, os.path.join(tmp, "a.zip"), os.path.join(tmp, "a.json"), entries)
        got = sorted(f["path"] for f in manifest["files"])
        check("exactly the interpreter is packed; every decoy is absent", got == EXPECTED, f"extra={sorted(set(got) - set(EXPECTED))} missing={sorted(set(EXPECTED) - set(got))}")
        with zipfile.ZipFile(os.path.join(tmp, "a.zip")) as archive:
            check("zip contents equal the manifest", sorted(archive.namelist()) == got)
        pk.build(root, os.path.join(tmp, "b.zip"), os.path.join(tmp, "b.json"), entries)
        check("packing is deterministic (identical bytes)", open(os.path.join(tmp, "a.zip"), "rb").read() == open(os.path.join(tmp, "b.zip"), "rb").read())
        write(root, "evaluator.py", "import stdlib\nfrom diagnostics import errors\nimport newhelper\n")
        write(root, "newhelper.py")
        write(root, "stdlib/brand_new_builtin.py")
        again = sorted(f["path"] for f in pk.build(root, os.path.join(tmp, "c.zip"), os.path.join(tmp, "c.json"), entries)["files"])
        check("a new imported module and a new stdlib file are picked up automatically", "newhelper.py" in again and "stdlib/brand_new_builtin.py" in again)
        os.remove(os.path.join(root, "stdlib/brand_new_builtin.py"))

        # refusals inside a REACHABLE package: (name, file to create, what to delete afterwards)
        import shutil
        for name, rel, cleanup in [("hidden directory inside a package", "stdlib/.cache/x.py", "stdlib/.cache"),
                                   ("node_modules inside a package", "stdlib/node_modules/x.py", "stdlib/node_modules"),
                                   ("virtual environment inside a package", "stdlib/myenv/lib/x.py", "stdlib/myenv"),
                                   ("hidden file inside a package", "stdlib/.secret.py", "stdlib/.secret.py")]:
            write(root, rel)
            if "virtual" in name:
                write(root, "stdlib/myenv/pyvenv.cfg", "home = x\n")
            expect_error("refuses: " + name, root)
            target = os.path.join(root, cleanup)
            shutil.rmtree(target) if os.path.isdir(target) else os.remove(target)
        outside = os.path.join(tmp, "outside.py")
        write(tmp, "outside.py", "secret = 1\n")
        os.symlink(outside, os.path.join(root, "stdlib", "link.py"))
        expect_error("refuses: symbolic link inside a package", root)
        os.remove(os.path.join(root, "stdlib", "link.py"))
        expect_error("refuses: total size over the limit", root, max_bytes=10)
        try:
            pk.build(root, os.path.join(tmp, "d.zip"), os.path.join(tmp, "d.json"), set())
            check("refuses: no entry modules", False)
        except pk.PackError:
            check("refuses: no entry modules", True)
        final = sorted(f["path"] for f in pk.build(root, os.path.join(tmp, "e.zip"), os.path.join(tmp, "e.json"), entries)["files"])
        check("after removing the offending files the build succeeds again", len(final) == len(EXPECTED) + 1, str(final))


def tree_state(root: str) -> list:
    state = []
    for dirpath, dirnames, filenames in os.walk(root):
        dirnames[:] = [d for d in dirnames if d not in (".venv", ".idea", ".vscode") and not (dirpath == root and d == "website")]
        for filename in filenames:
            path = os.path.join(dirpath, filename)
            stat = os.stat(path)
            state.append((os.path.relpath(path, root), stat.st_size, stat.st_mtime_ns))
        state.extend((os.path.relpath(os.path.join(dirpath, d), root), -1, 0) for d in dirnames)
    return sorted(state)


def real_tests() -> None:
    root = os.path.abspath(os.environ.get("BURRITO_ROOT") or os.path.join(HERE, "..", ".."))
    venv = os.path.join(root, ".venv", "bin", "python")
    python = os.environ.get("BURRITO_PYTHON") or (venv if os.path.exists(venv) else sys.executable)
    runner = os.path.join(HERE, "..", "python", "burrito_runner.py")
    before = tree_state(root)
    with tempfile.TemporaryDirectory() as tmp:
        zip_path, manifest_path = os.path.join(tmp, "b.zip"), os.path.join(tmp, "b.json")
        manifest = pk.build(root, zip_path, manifest_path, pk.runner_entries(root, runner))
        files = [f["path"] for f in manifest["files"]]
        bad = [f for f in files if any(part.startswith(".") or part in pk.FORBIDDEN_PARTS for part in f.split("/")[:-1])]
        check("real project: no hidden, cache, dependency, environment or website path was packed", not bad, str(bad))
        check("real project: only .py files, all inside the interpreter packages/modules", all(f.endswith(".py") for f in files))
        check("real project: the CLI entry point main.py is not packed", "main.py" not in files)
        check("real project: no research or frontend file reached", not any(f.startswith(("website", "node_modules", "editor")) for f in files))
        extract = os.path.join(tmp, "extract")
        with zipfile.ZipFile(zip_path) as archive:
            archive.extractall(extract)
        driver = ("import json, sys; sys.dont_write_bytecode = True; sys.path.insert(0, sys.argv[1]); sys.path.insert(1, sys.argv[2]);"
                  "import burrito_runner; print(burrito_runner.run(sys.argv[3]))")
        completed = subprocess.run([python, "-I", "-B", "-c", driver, extract, os.path.dirname(os.path.abspath(runner)), 'println("self-contained", length("abc"))\n'],
                                   capture_output=True, text=True, cwd=tmp, timeout=60)
        ok = completed.returncode == 0 and "self-contained 3" in completed.stdout and '"ok": true' in completed.stdout
        check("real project: a program runs from ONLY the extracted packed files (self-contained)", ok, (completed.stdout + completed.stderr)[-300:])
    check("real project: Burrito tree untouched by packing and by running the packed copy", tree_state(root) == before)


if __name__ == "__main__":
    synthetic_tests()
    if "--real" in sys.argv:
        real_tests()
    print(f"\n{'ALL PASSED' if not failures else 'FAILED: ' + ', '.join(failures)}")
    sys.exit(1 if failures else 0)

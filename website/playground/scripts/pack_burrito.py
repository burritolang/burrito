"""Build-time packaging of the Burrito interpreter sources for the browser (read-only on Burrito).

    python3 pack_burrito.py <burrito-root> <out.zip> <out-manifest.json> [--runner python/burrito_runner.py] [--max-bytes N]

What is packed is decided by REACHABILITY, not by a list of names and not by "everything in the folder":

  1. Entry modules = the top-level modules imported by the website runner (--runner), i.e. the modules the
     playground actually calls (lexer, parser, evaluator, diagnostics ...).
  2. Every `import` / `from ... import` found in a packed file (read with `ast`, nothing is executed) that
     names a module or package living in the Burrito root pulls that module/package in.
  3. A package (directory with __init__.py) is packed as a whole, including its sub-packages, because
     Burrito discovers stdlib modules at run time (pkgutil), so static imports cannot see them.

Consequences: a new module, stdlib file or package used by the interpreter is picked up automatically, while
main.py (the CLI, imported by nothing), helper scripts, the website and its research, editor integrations,
virtual environments, node_modules, documentation and caches are never reached, so they cannot be packed.

Defence in depth (the build fails loudly instead of silently packing something suspicious):
  * only *.py files are packed; symlinks are refused; every file must resolve inside the Burrito root;
  * a packed path containing a hidden, cache, dependency or environment directory is refused
    (see FORBIDDEN_PARTS, plus any directory holding pyvenv.cfg);
  * the total size is capped (default 2 MiB; the interpreter is about 100 KB) to catch accidental bulk.

Limitation: imports built from strings at run time (importlib.import_module("x")) of TOP-LEVEL modules are not
visible to the analysis. The compatibility sweep and `tools/test_pack.py --self-contained` would catch such a
module as an ImportError.

The zip is deterministic (sorted names, fixed timestamps). The manifest lists a sha256 per file and an overall
hash, usable for cache-busting and staleness checks.
"""
import argparse
import ast
import hashlib
import json
import os
import sys
import zipfile

FIXED_TIME = (1980, 1, 1, 0, 0, 0)
DEFAULT_MAX_BYTES = 2 * 1024 * 1024
FORBIDDEN_PARTS = {"__pycache__", "node_modules", "site-packages", "dist-packages", "venv", "env", "website", "editor",
                   "docs", "tests", "test", "build", "dist"}


class PackError(Exception):
    pass


def _is_package(path: str) -> bool:
    return os.path.isfile(os.path.join(path, "__init__.py"))


def _imports(source: str, module: str, is_package: bool) -> set[str]:
    """Absolute dotted module names imported by `source` (relative imports resolved against `module`)."""
    found = set()
    base = module.split(".") if is_package else module.split(".")[:-1]
    for node in ast.walk(ast.parse(source)):
        if isinstance(node, ast.Import):
            found.update(alias.name for alias in node.names)
        elif isinstance(node, ast.ImportFrom):
            if node.level:
                anchor = base[: len(base) - (node.level - 1)] if node.level > 1 else base
                name = ".".join(anchor + ([node.module] if node.module else []))
            else:
                name = node.module or ""
            if name:
                found.add(name)
    return found


def _module_of(rel: str) -> tuple[str, bool]:
    parts = rel[:-3].split("/")
    if parts[-1] == "__init__":
        return ".".join(parts[:-1]), True
    return ".".join(parts), False


def _check(root: str, rel: str) -> None:
    full = os.path.join(root, rel)
    parts = rel.split("/")
    if not rel.endswith(".py"):
        raise PackError(f"refusing to pack non-Python file: {rel}")
    if os.path.islink(full) or any(os.path.islink(os.path.join(root, *parts[: i + 1])) for i in range(len(parts))):
        raise PackError(f"refusing to pack a symbolic link: {rel}")
    if not os.path.realpath(full).startswith(os.path.realpath(root) + os.sep):
        raise PackError(f"refusing to pack a file outside the project root: {rel}")
    for i, part in enumerate(parts[:-1]):
        if part.startswith(".") or part in FORBIDDEN_PARTS or os.path.isfile(os.path.join(root, *parts[: i + 1], "pyvenv.cfg")):
            raise PackError(f"refusing to pack {rel}: directory '{part}' is a hidden, cache, dependency, environment or website directory")
    if parts[-1].startswith("."):
        raise PackError(f"refusing to pack hidden file: {rel}")


def _package_files(root: str, package_rel: str) -> list[str]:
    found = []
    for dirpath, dirnames, filenames in os.walk(os.path.join(root, package_rel), followlinks=False):
        dirnames[:] = sorted(d for d in dirnames if d != "__pycache__")
        for filename in sorted(filenames):
            if filename.endswith(".py"):
                found.append(os.path.relpath(os.path.join(dirpath, filename), root).replace(os.sep, "/"))
            # other files (e.g. .pyc, data files) are deliberately ignored: only Python sources are packed
    return found


def collect(root: str, entries: set[str]) -> list[str]:
    """Return the sorted list of root-relative file paths to pack, starting from the entry module names."""
    root = os.path.abspath(root)
    packed: dict[str, None] = {}
    queue = sorted(entries)
    seen_names: set[str] = set()
    while queue:
        name = queue.pop()
        top = name.split(".")[0]
        if top in seen_names:
            continue
        seen_names.add(top)
        module_file, package_dir = os.path.join(root, top + ".py"), os.path.join(root, top)
        if os.path.isfile(module_file):
            new = [top + ".py"]
        elif _is_package(package_dir):
            new = _package_files(root, top)
        else:
            continue                                   # standard library or third-party (e.g. regex): not Burrito's
        for rel in new:
            if rel in packed:
                continue
            _check(root, rel)
            packed[rel] = None
            module, is_package = _module_of(rel)
            with open(os.path.join(root, rel), encoding="utf-8") as handle:
                queue.extend(_imports(handle.read(), module, is_package))
    return sorted(packed)


def runner_entries(root: str, runner_path: str) -> set[str]:
    """Top-level names imported by the website runner that live in the Burrito root."""
    with open(runner_path, encoding="utf-8") as handle:
        names = {n.split(".")[0] for n in _imports(handle.read(), "burrito_runner", False)}
    return {n for n in names if os.path.isfile(os.path.join(root, n + ".py")) or _is_package(os.path.join(root, n))}


def build(root: str, out_zip: str, out_manifest: str, entries: set[str], max_bytes: int = DEFAULT_MAX_BYTES) -> dict:
    root = os.path.abspath(root)
    if not entries:
        raise PackError("no entry modules found: the runner imports nothing that lives in the Burrito root")
    files = collect(root, entries)
    total = sum(os.path.getsize(os.path.join(root, rel)) for rel in files)
    if total > max_bytes:
        raise PackError(f"packed sources total {total} bytes, over the {max_bytes} byte limit; something unrelated may have been included")
    entries_out, overall = [], hashlib.sha256()
    with zipfile.ZipFile(out_zip, "w", zipfile.ZIP_DEFLATED, compresslevel=9) as archive:
        for rel in files:
            with open(os.path.join(root, rel), "rb") as handle:
                data = handle.read()
            digest = hashlib.sha256(data).hexdigest()
            overall.update(rel.encode() + b"\0" + digest.encode() + b"\n")
            info = zipfile.ZipInfo(rel, FIXED_TIME)
            info.compress_type = zipfile.ZIP_DEFLATED
            info.external_attr = 0o644 << 16
            archive.writestr(info, data)
            entries_out.append({"path": rel, "bytes": len(data), "sha256": digest})
    manifest = {"sourceHash": overall.hexdigest(), "entryModules": sorted(entries), "fileCount": len(entries_out),
                "totalBytes": total, "files": entries_out}
    with open(out_manifest, "w", encoding="utf-8") as handle:
        json.dump(manifest, handle, indent=1)
        handle.write("\n")
    return manifest


def main(argv: list[str]) -> int:
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    parser.add_argument("root")
    parser.add_argument("out_zip")
    parser.add_argument("out_manifest")
    parser.add_argument("--runner", default=os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "python", "burrito_runner.py"))
    parser.add_argument("--max-bytes", type=int, default=DEFAULT_MAX_BYTES)
    args = parser.parse_args(argv)
    try:
        manifest = build(args.root, args.out_zip, args.out_manifest, runner_entries(os.path.abspath(args.root), args.runner), args.max_bytes)
    except PackError as error:
        print(f"pack_burrito: {error}", file=sys.stderr)
        return 1
    print(f"packed {manifest['fileCount']} files, {manifest['totalBytes']} bytes -> {args.out_zip} "
          f"({os.path.getsize(args.out_zip)} bytes zipped), entries {manifest['entryModules']}, hash {manifest['sourceHash'][:12]}")
    return 0


if __name__ == "__main__":
    sys.exit(main(sys.argv[1:]))

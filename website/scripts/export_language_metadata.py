"""Build-time export of Burrito language metadata for the website's CodeMirror language.

Read-only with respect to Burrito: imports the interpreter's own modules and asks them what they define.
No names are listed here; everything comes from Burrito.

    "$BURRITO_PYTHON" -B export_language_metadata.py <burrito-root> <out.json>

BURRITO_PYTHON must be an interpreter that can import Burrito (e.g. one with the `regex` package installed).

Sources of truth:
  * builtins : stdlib.registry.get_functions() -> (ordinary, overloaded)   (same call evaluator.evaluate_program makes)
  * keywords : lexer.KEYWORDS
  * atoms    : lexer.BOOLEANS
"""
import json
import sys

sys.dont_write_bytecode = True               # never write __pycache__ into the Burrito tree


def main(root: str, out_path: str) -> None:
    sys.path.insert(0, root)
    from stdlib.registry import get_functions   # populates the registry as an import side effect
    import lexer

    ordinary, overloaded = get_functions()
    # evaluator.evaluate_program defines every key of both dicts in the global environment, so the union is exactly
    # the set of identifiers a program can call without defining them itself.
    builtins = sorted(set(ordinary) | set(overloaded))

    metadata = {
        "keywords": sorted(lexer.KEYWORDS),
        "atoms": sorted(lexer.BOOLEANS),
        "builtins": builtins,
    }
    with open(out_path, "w", encoding="utf-8") as handle:
        json.dump(metadata, handle, indent=2, ensure_ascii=False)
        handle.write("\n")
    print(f"wrote {out_path}: {len(metadata['keywords'])} keywords, {len(metadata['atoms'])} atoms, {len(builtins)} builtins")


if __name__ == "__main__":
    if len(sys.argv) != 3:
        sys.exit(__doc__)
    main(sys.argv[1], sys.argv[2])

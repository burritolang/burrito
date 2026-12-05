"""Native counterpart of tools/grapheme_probe.mjs: how this Python's `regex` segments a few clusters.
    BURRITO_PYTHON=... $BURRITO_PYTHON -B tools/grapheme_probe.py
Burrito's length()/slice()/at()/items() segment with regex \\X, so the answers follow the installed Unicode
data and `regex` version. Compare with the Pyodide line from grapheme_probe.mjs."""
import regex, sys, unicodedata
print(sys.version.split()[0], "regex", regex.__version__, "unicodedata", unicodedata.unidata_version)
for s in ["क्षि", "क्ष", "ก็", "👍🏽"]:
    clusters = regex.findall(r"\X", s)
    print(repr(s), [len(x) for x in clusters], len(clusters))

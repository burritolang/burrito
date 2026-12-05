import {loadPyodide} from "../public/pyodide/pyodide.mjs"   // Pyodide side of the segmentation comparison; native side: grapheme_probe.py
import {join, dirname} from "node:path"
import {fileURLToPath} from "node:url"
const root = join(dirname(fileURLToPath(import.meta.url)), "..")
const py = await loadPyodide({indexURL: join(root, "public/pyodide/")})
await py.loadPackage("regex")
const text = py.runPython(`
import regex, unicodedata, sys
out = [sys.version.split()[0] + ' regex ' + regex.__version__ + ' unicodedata ' + unicodedata.unidata_version]
for s in ['क्षि', 'क्ष', 'ก็', '👍🏽']:
    out.append(repr(s) + ' ' + str([len(x) for x in regex.findall(r'\\X', s)]) + ' ' + str(len(regex.findall(r'\\X', s))))
'\\n'.join(out)
`)
console.log(text)
setTimeout(() => process.exit(0), 300)

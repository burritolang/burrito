// The third-party notices (scripts/third-party-notices.mjs): complete for what is shipped, and the checks that stop an upgrade or a
// damaged notices file from passing unnoticed. Needs the generated runtime (npm run assets), like the other tests.
//   node --test tests/notices.test.mjs
import assert from "node:assert/strict"
import {cpSync, mkdtempSync, readFileSync, readdirSync, symlinkSync, writeFileSync} from "node:fs"
import {tmpdir} from "node:os"
import {dirname, join} from "node:path"
import {test} from "node:test"
import {fileURLToPath} from "node:url"
import {buildNotices, bundledPackages, noticeProblems, runtimeComponents} from "../scripts/third-party-notices.mjs"

const site = join(dirname(fileURLToPath(import.meta.url)), "..")
const runtimeDir = join(site, "public/runtime", readdirSync(join(site, "public/runtime")).find((n) => /^pyodide-[\d.]+$/.test(n)))
const good = buildNotices()
const problems = (text, root = site) => noticeProblems(text, {root, runtimeDir})

/** A copy of the inputs the script reads (manifest, lock file, licenses), with node_modules linked, to damage safely. */
function scratchRoot() {
  const root = mkdtempSync(join(tmpdir(), "notices-"))
  for (const f of ["package.json", "package-lock.json"]) cpSync(join(site, f), join(root, f))
  cpSync(join(site, "licenses"), join(root, "licenses"), {recursive: true})
  symlinkSync(join(site, "node_modules"), join(root, "node_modules"))
  return root
}

test("the bundled packages are the production dependencies without Pyodide, plus the two build tools that put code into the bundle, and no other development tool", () => {
  const names = bundledPackages().map((p) => p.name)
  for (const expected of ["@codemirror/view", "@codemirror/state", "@lezer/common", "crelt", "style-mod", "w3c-keyname", "vite", "rolldown"]) assert.ok(names.includes(expected), expected)
  for (const unexpected of ["pyodide", "ws", "@types/emscripten", "typescript", "playwright", "lightningcss"]) assert.ok(!names.includes(unexpected), unexpected)
})

test("a freshly generated notices file is complete", () => {
  assert.deepEqual(problems(good), [])
  for (const marker of ["Mozilla Public License Version 2.0", "PYTHON SOFTWARE FOUNDATION LICENSE VERSION 2", "Apache License", "libffi", "zlib", "bzip2", "XZ Utils", "Zstandard", "SQLite", "Emscripten", "musl", "LLVM Exceptions to the Apache 2.0 License", "Eric Wendelin", "https://github.com/pyodide/pyodide/tree/314.0.8"])
    assert.ok(good.includes(marker), marker)
})

test("a missing or altered license text is reported", () => {
  const view = bundledPackages().find((p) => p.name === "@codemirror/view")
  assert.match(problems(good.replace(`=== [npm] @codemirror/view@${view.version} ===`, "=== [npm] removed ==="))[0], /no notice for bundled package @codemirror\/view/)
  // several packages carry identical text, so alter the text inside one entry only: it must still be reported for that entry
  const altered = good.replace(/(=== \[npm\] @codemirror\/view@[^\n]*\n[\s\S]*?)Permission is hereby granted/, "$1Permission is not granted")
  assert.notEqual(altered, good)
  assert.deepEqual(problems(altered), [`the license text of @codemirror/view@${view.version} is missing or altered`])
  assert.match(problems(good.replace("Mozilla Public License Version 2.0", "something else")).join(), /license text of pyodide/)
  assert.match(problems(good.replace("=== [regex] regex", "=== [removed] regex")).join(), /no notice for regex/)
  assert.match(problems("").join(), /no notice/)
})

test("a runtime other than the reviewed one is reported", () => {
  const root = scratchRoot()
  const sources = JSON.parse(readFileSync(join(root, "licenses/SOURCES.json"), "utf8"))
  sources.pinnedFor.pyodide = "0.0.0"
  writeFileSync(join(root, "licenses/SOURCES.json"), JSON.stringify(sources))
  assert.match(problems(good, root).join(), /reviewed 0\.0\.0, shipped/)
  assert.throws(() => buildNotices({root, runtimeDir}), /not the one whose licenses were reviewed/)
})

test("a stored license file that differs from the recorded text is rejected", () => {
  const root = scratchRoot()
  writeFileSync(join(root, "licenses/zlib-LICENSE.txt"), "changed")
  assert.throws(() => runtimeComponents(root), /differs from the text recorded/)
})

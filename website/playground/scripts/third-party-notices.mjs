// Third-party notices for the production site.
//
//   node scripts/third-party-notices.mjs                 writes public/THIRD-PARTY-NOTICES.txt (copied into dist/ by Vite)
//   node scripts/third-party-notices.mjs --out <file>    writes somewhere else
//   node scripts/third-party-notices.mjs --check <file>  verifies a notices file against what would be shipped
//
// What the site redistributes, and where its notice text comes from:
//   A. JavaScript bundled into the page: the production npm dependencies in package-lock.json other than Pyodide (and Pyodide's
//      own npm dependencies, which are not shipped). Their LICENSE files are read from node_modules.
//   B. Pyodide and what is built into it (CPython, libffi, zlib, ...): upstream license texts stored verbatim in licenses/ and
//      described by licenses/SOURCES.json. They are pinned to a Pyodide / Python / Emscripten / regex combination; if the
//      shipped runtime differs, this script and scripts/check-dist.mjs fail until the list has been reviewed.
//   C. The `regex` wheel: its own LICENSE.txt is read from the wheel that is shipped.
// This is a build aid, not legal advice: THIRD_PARTY_NOTICES.md in the repository root records how each entry was established.
import {createHash} from "node:crypto"
import {existsSync, mkdirSync, readFileSync, readdirSync, writeFileSync} from "node:fs"
import {dirname, join, resolve} from "node:path"
import {fileURLToPath, pathToFileURL} from "node:url"
import {inflateRawSync} from "node:zlib"

const site = resolve(dirname(fileURLToPath(import.meta.url)), "..")
const normalise = (text) => text.replace(/\s+/g, " ").trim()
const sha256 = (buffer) => createHash("sha256").update(buffer).digest("hex")
const INCORPORATED_HEADING = "Licenses and Acknowledgements for Incorporated Software"

// --- inputs ---------------------------------------------------------------------------------------------------------------

/** The npm packages whose code is bundled into the page: everything below `dependencies` except Pyodide, plus the build tools listed
 *  in BUILD_TOOL_CODE_IN_BUNDLE. */
export function bundledPackages(root = site) {
  const lock = JSON.parse(readFileSync(join(root, "package-lock.json"), "utf8")).packages
  const direct = Object.keys(JSON.parse(readFileSync(join(root, "package.json"), "utf8")).dependencies ?? {}).filter((name) => name !== "pyodide")
  const seen = new Map()
  const visit = (name) => {
    if (seen.has(name)) return
    const entry = lock[`node_modules/${name}`]
    if (!entry) throw new Error(`${name} is not in package-lock.json (run npm ci)`)
    seen.set(name, entry)
    for (const dep of Object.keys(entry.dependencies ?? {})) visit(dep)
  }
  direct.forEach(visit)
  for (const name of BUILD_TOOL_CODE_IN_BUNDLE) if (lock[`node_modules/${name}`]) seen.set(name, lock[`node_modules/${name}`]); else throw new Error(`${name} is not in package-lock.json (run npm ci)`)
  return [...seen].sort(([a], [b]) => a.localeCompare(b)).map(([name, entry]) => {
    const dir = join(root, "node_modules", name)
    const file = existsSync(dir) ? readdirSync(dir).find((f) => /^(licen[cs]e|copying)(\.|$)/i.test(f)) : undefined
    if (!file) throw new Error(`no license file found for ${name} in node_modules (run npm ci)`)
    let text = readFileSync(join(dir, file), "utf8")
    const cut = text.indexOf(LICENSE_LISTING_BUNDLED_DEPENDENCIES)   // vite: keep its own license, not the list of what its dist bundles
    if (name === "vite" && cut > 0) text = text.slice(0, cut)
    return {name, version: entry.version, license: entry.license ?? "unknown", text}
  })
}

/** Build tools that put a little code of their own into the page bundle: the `modulepreload` polyfill that Vite adds to every
 *  build (a development dependency; Vite 8 emits it through Rolldown). Their MIT notices are therefore shipped as well. */
const BUILD_TOOL_CODE_IN_BUNDLE = ["vite", "rolldown"]
const LICENSE_LISTING_BUNDLED_DEPENDENCIES = "# Licenses of bundled dependencies"

/** Read one file out of a zip (stored or deflated) by name pattern. */
function readFromZip(path, pattern) {
  const zip = readFileSync(path)
  let end = zip.length - 22
  while (end >= 0 && zip.readUInt32LE(end) !== 0x06054b50) end--
  if (end < 0) throw new Error(`${path} is not a zip file`)
  let at = zip.readUInt32LE(end + 16)
  for (let i = 0, n = zip.readUInt16LE(end + 10); i < n; i++) {
    const nameLength = zip.readUInt16LE(at + 28), extra = zip.readUInt16LE(at + 30), comment = zip.readUInt16LE(at + 32)
    const name = zip.toString("utf8", at + 46, at + 46 + nameLength)
    if (pattern.test(name)) {
      const method = zip.readUInt16LE(at + 10), size = zip.readUInt32LE(at + 20), local = zip.readUInt32LE(at + 42)
      const start = local + 30 + zip.readUInt16LE(local + 26) + zip.readUInt16LE(local + 28)
      const raw = zip.subarray(start, start + size)
      return {name, text: (method === 0 ? raw : inflateRawSync(raw)).toString("utf8")}
    }
    at += 46 + nameLength + extra + comment
  }
  throw new Error(`no file matching ${pattern} in ${path}`)
}

/** The shipped Pyodide directory (…/pyodide-<version>/): versions, the regex wheel and its license. */
function runtimeFacts(runtimeDir) {
  const lock = JSON.parse(readFileSync(join(runtimeDir, "pyodide-lock.json"), "utf8"))
  const wheel = lock.packages.regex
  const pyodide = /pyodide-([\d.]+)\/?$/.exec(runtimeDir)?.[1]
  const license = readFromZip(join(runtimeDir, wheel.file_name), /\.dist-info\/licenses\/LICENSE[^/]*$/)
  return {
    pyodide, python: lock.info.python, emscripten: String(lock.info.platform).replace(/^emscripten_/, "").replaceAll("_", "."),
    regex: wheel.version, regexLicense: license.text,
  }
}

/** The reviewed components (licenses/SOURCES.json), with their text, after checking that the files are the ones recorded. */
export function runtimeComponents(root = site) {
  const dir = join(root, "licenses")
  const sources = JSON.parse(readFileSync(join(dir, "SOURCES.json"), "utf8"))
  const components = sources.components.map((c) => {
    const bytes = readFileSync(join(dir, c.file))
    if (sha256(bytes) !== c.sha256) throw new Error(`licenses/${c.file} differs from the text recorded in licenses/SOURCES.json`)
    let text = bytes.toString("utf8")
    if (c.id === "cpython-incorporated") {
      const at = text.indexOf(INCORPORATED_HEADING)
      if (at < 0) throw new Error(`licenses/${c.file}: heading "${INCORPORATED_HEADING}" not found`)
      text = text.slice(text.lastIndexOf("\n", at) + 1)
    }
    return {...c, text}
  })
  return {pinnedFor: sources.pinnedFor, components}
}

function checkPinned(pinned, facts) {
  const differences = Object.keys(pinned).filter((k) => pinned[k] !== facts[k]).map((k) => `${k}: reviewed ${pinned[k]}, shipped ${facts[k]}`)
  if (differences.length) {
    throw new Error(`the shipped runtime is not the one whose licenses were reviewed (${differences.join("; ")}). ` +
      "Review the components in licenses/SOURCES.json against the new Pyodide release, refresh the texts, and update pinnedFor.")
  }
}

// --- generation -----------------------------------------------------------------------------------------------------------

// Each entry is "=== [tag] title ===", some detail lines, a blank line and the verbatim text; it ends at the next entry or section
// heading ("### ..."). Both delimiters start a line and are checked not to occur inside the stored texts.
const entryStart = (tag, title) => `=== [${tag}] ${title} ===`
const entry = (tag, title, lines, text) => [entryStart(tag, title), ...lines.filter(Boolean), "", text.trim(), "", ""].join("\n")
const section = (title) => `### ${title}`

/** The text of one entry (between its heading line and the next entry or section heading), or null if there is none. */
function entryBody(notices, tag, title) {
  const start = `\n${entryStart(tag, title)}\n`
  const at = notices.indexOf(start)
  if (at < 0) return null
  const from = at + start.length
  const next = [notices.indexOf("\n=== [", from), notices.indexOf("\n### ", from)].filter((i) => i >= 0)
  return notices.slice(from, next.length ? Math.min(...next) : undefined)
}

export function buildNotices({root = site, runtimeDir} = {}) {
  runtimeDir ??= join(root, "public/runtime", readdirSync(join(root, "public/runtime")).find((n) => /^pyodide-[\d.]+$/.test(n)) ?? "missing")
  const facts = runtimeFacts(runtimeDir)
  const {pinnedFor, components} = runtimeComponents(root)
  checkPinned(pinnedFor, facts)
  const packages = bundledPackages(root)
  const parts = [
    "THIRD-PARTY NOTICES",
    "Burrito Playground (the static website built from the website/playground/ directory of the Burrito repository)",
    "",
    "This site redistributes third-party software. The licenses and notices that apply to it follow, in three groups:",
    "  A. JavaScript libraries bundled into the page.",
    `  B. Pyodide ${facts.pyodide} and the software built into it (Python ${facts.python}, Emscripten ${facts.emscripten}, and the libraries linked into it).`,
    `  C. The Python \`regex\` package ${facts.regex}, loaded into the runtime.`,
    "Development tools used to build the site (TypeScript, Playwright and others) are not part of what is served and are not listed, except that",
    "Vite and Rolldown put a small polyfill of their own into the page script, so their notices are included in group A.",
    "Burrito's own source code is released under the MIT License (the LICENSE file in the Burrito repository). This file covers third-party software only; none of it is relicensed under MIT.",
    "",
    "Generated by scripts/third-party-notices.mjs; edit licenses/ or the script, not this file.",
    "",
    "",
    section("A. JAVASCRIPT BUNDLED INTO THE PAGE"),
    "",
    ...packages.map((p) => entry("npm", `${p.name}@${p.version}`, [`License: ${p.license}`], p.text)),
    section("B. PYODIDE AND THE SOFTWARE BUILT INTO IT"),
    "",
    "Served unmodified from the pyodide npm package. The Pyodide binary links the components below statically (established from",
    "Pyodide's own build configuration at the release tag; see THIRD_PARTY_NOTICES.md in the repository). The corresponding",
    "source code of Pyodide (Mozilla Public License 2.0) is available at https://github.com/pyodide/pyodide/tree/" + facts.pyodide + " (tag " + facts.pyodide + ").",
    "",
    ...components.map((c) => entry("runtime", `${c.name}`, [`Version: ${c.version}`, `License: ${c.license}`, `Text fetched from: ${c.source}`, c.note && `Note: ${c.note}`, `Reference: ${c.id}`], c.text)),
    section("C. THE PYTHON REGEX PACKAGE"),
    "",
    entry("regex", `regex ${facts.regex} (WebAssembly build served with Pyodide)`, ["License: Apache-2.0 AND CNRI-Python", "Source: https://github.com/mrabarnett/mrab-regex", "Text: the LICENSE.txt shipped inside the wheel"], facts.regexLicense),
  ]
  const notices = "\n" + parts.join("\n").replace(/\n{4,}/g, "\n\n\n") + "\n"
  for (const stored of [...packages.map((p) => p.text), ...components.map((c) => c.text), facts.regexLicense]) {
    if (/\n(=== \[|### )/.test("\n" + stored)) throw new Error("a license text contains a line that the notices file uses as a delimiter")
  }
  return notices.slice(1)
}

/** Problems with a notices file, judged against what would be shipped. Empty when it is complete and current. */
export function noticeProblems(text, {root = site, runtimeDir} = {}) {
  const problems = []
  let facts, components, packages
  try {
    facts = runtimeFacts(runtimeDir)
    ;({components} = runtimeComponents(root))
    checkPinned(runtimeComponents(root).pinnedFor, facts)
    packages = bundledPackages(root)
  } catch (error) { return [error.message] }
  const notices = "\n" + text
  const body = (tag, title) => { const b = entryBody(notices, tag, title); return b === null ? null : normalise(b) }
  for (const p of packages) {
    const b = body("npm", `${p.name}@${p.version}`)
    if (b === null) problems.push(`no notice for bundled package ${p.name}@${p.version}`)
    else if (!b.includes(normalise(p.text))) problems.push(`the license text of ${p.name}@${p.version} is missing or altered`)
  }
  for (const c of components) {
    const b = body("runtime", c.name)
    if (b === null || !b.includes(`Version: ${c.version}`)) problems.push(`no notice for ${c.id} ${c.version}`)
    else if (!b.includes(normalise(c.text))) problems.push(`the license text of ${c.id} is missing or altered`)
  }
  const regexBody = body("regex", `regex ${facts.regex} (WebAssembly build served with Pyodide)`)
  if (regexBody === null) problems.push(`no notice for regex ${facts.regex}`)
  else if (!regexBody.includes(normalise(facts.regexLicense))) problems.push(`the license text of regex ${facts.regex} is missing or altered`)
  if (!normalise(text).includes(`Pyodide ${facts.pyodide}`)) problems.push(`the notices do not name the shipped Pyodide ${facts.pyodide}`)
  return problems
}

// --- command line ---------------------------------------------------------------------------------------------------------

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const args = process.argv.slice(2)
  const value = (flag) => (args.includes(flag) ? args[args.indexOf(flag) + 1] : undefined)
  try {
    const check = value("--check")
    if (check) {
      const runtimeDir = join(site, "public/runtime", readdirSync(join(site, "public/runtime")).find((n) => /^pyodide-[\d.]+$/.test(n)))
      const problems = noticeProblems(readFileSync(check, "utf8"), {runtimeDir})
      if (problems.length) { console.error("third-party notices FAILED:\n  " + problems.join("\n  ")); process.exit(1) }
      console.log("third-party notices complete")
    } else {
      const out = resolve(value("--out") ?? join(site, "public/THIRD-PARTY-NOTICES.txt"))
      mkdirSync(dirname(out), {recursive: true})
      const text = buildNotices()
      writeFileSync(out, text)
      console.log(`[notices] ${out}: ${text.length} characters, ${bundledPackages().length} bundled npm packages, ${runtimeComponents().components.length} runtime components`)
    }
  } catch (error) {
    console.error(`[notices] ${error.message}`)
    process.exit(1)
  }
}

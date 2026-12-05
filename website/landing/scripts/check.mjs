// Checks the landing page without any dependency (Node 22+ only):
//   node website/landing/scripts/check.mjs
// 1. public/ holds exactly the expected files, nothing else (no configuration, notes or development files),
// 2. the page references no resource outside itself, loads no interpreter, WebAssembly or editor code,
// 3. the displayed Burrito example is byte-for-byte examples/showcase.brt, and running it with the real interpreter prints
//    exactly the displayed output (the interpreter is copied to a temporary directory; the repository is not touched),
// 4. metadata, heading outline, the official links and the cache policy are as intended.
import {readFileSync, readdirSync, statSync, mkdtempSync, cpSync, rmSync, existsSync} from "node:fs"
import {join, dirname, relative, resolve} from "node:path"
import {fileURLToPath} from "node:url"
import {tmpdir} from "node:os"
import {spawnSync} from "node:child_process"

const here = dirname(fileURLToPath(import.meta.url))
const landing = resolve(here, "..")
const repo = resolve(landing, "..", "..")      // website/landing/ -> the repository root
const pub = join(landing, "public")
const failures = []
const check = (ok, message) => { if (!ok) failures.push(message) }

// 1. files ----------------------------------------------------------------------------------------------------------------------
const EXPECTED = ["_headers", "index.html", "robots.txt", "script.js", "styles.css"]
function walk(dir) {
  return readdirSync(dir, {withFileTypes: true}).flatMap((e) => e.isDirectory() ? walk(join(dir, e.name)) : [join(dir, e.name)])
}
const files = walk(pub).map((f) => relative(pub, f)).sort()
check(JSON.stringify(files) === JSON.stringify(EXPECTED), `public/ must contain exactly ${EXPECTED.join(", ")}; found ${files.join(", ")}`)
const served = files.filter((f) => f !== "_headers")   // Cloudflare reads _headers as configuration and does not serve it
const bytes = files.reduce((n, f) => n + statSync(join(pub, f)).size, 0)

const read = (f) => readFileSync(join(pub, f), "utf8")
const html = read("index.html"), css = read("styles.css"), js = read("script.js"), headers = read("_headers"), robots = read("robots.txt")

// 2. no external resources, no heavy code ---------------------------------------------------------------------------------------
const OFFICIAL = new Set([
  "https://play.burritolang.org",
  "https://github.com/burritolang/burrito",
  "https://github.com/burritolang/burrito/blob/main/LICENSE",
  "mailto:contact@burritolang.org",
])
const attrs = [...html.matchAll(/\s(href|src)="([^"]*)"/g)].map((m) => [m[1], m[2]])
for (const [attr, value] of attrs) {
  if (/^(https?:|mailto:)/.test(value)) {
    if (attr === "src") check(false, `external src: ${value}`)
    else if (value !== "https://burritolang.org/") check(OFFICIAL.has(value), `unexpected link target: ${value}`)
  } else check(value.startsWith("./") || value.startsWith("data:,") , `unexpected local reference: ${attr}=${value}`)
}
const links = attrs.filter(([a, v]) => a === "href" && /^(https?:|mailto:)/.test(v)).map(([, v]) => v)
for (const url of OFFICIAL) check(links.includes(url), `missing official link: ${url}`)
check(!/@import|url\(/i.test(css), "styles.css must not import or reference other resources")
check(!/\b(fetch|XMLHttpRequest|WebSocket|sendBeacon|import\s*\(|importScripts|Worker|WebAssembly|localStorage|sessionStorage|document\.cookie)\b/.test(js), "script.js must not use the network, workers, WebAssembly or storage")
check(!/pyodide|codemirror|\.wasm|burrito-[0-9a-f]{12}\.zip/i.test(html + css + js), "the page must not reference Pyodide, CodeMirror, WebAssembly or the interpreter")
check(!/<script(?![^>]*\bsrc=)[^>]*>/i.test(html), "no inline scripts (the Content-Security-Policy forbids them)")
check(!/\sstyle=|<style/i.test(html), "no inline styles (the Content-Security-Policy forbids them)")
check(!/analytics|gtag|googletagmanager|plausible|matomo|pixel|cookie/i.test(html + js), "no analytics, tracking or cookies")
check(!/[\w.+-]+@(?!burritolang\.org)[\w-]+\.[a-z]{2,}/i.test(html + js + css + headers + robots), "only @burritolang.org addresses may appear")
check(!/security@/i.test(html + js), "the security address is not part of the landing page")

// 3. the example ----------------------------------------------------------------------------------------------------------------
const decode = (s) => s.replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&amp;/g, "&")
const block = (id) => {
  const m = html.match(new RegExp(`<code id="${id}">([\\s\\S]*?)</code>`))
  return m ? decode(m[1].replace(/<[^>]+>/g, "")) : null
}
const shownCode = block("showcase-code"), shownOutput = block("showcase-output")
const source = readFileSync(join(landing, "examples/showcase.brt"), "utf8")
const expected = readFileSync(join(landing, "examples/showcase.expected.txt"), "utf8")
check(shownCode !== null && shownCode === source.replace(/\n$/, ""), "the displayed code differs from examples/showcase.brt")
check(shownOutput !== null && shownOutput === expected.replace(/\n$/, ""), "the displayed output differs from examples/showcase.expected.txt")

const python = process.env.BURRITO_PYTHON || [join(repo, ".venv/bin/python"), join(repo, ".venv/Scripts/python.exe")].find(existsSync) || "python3"
const scratch = mkdtempSync(join(tmpdir(), "burrito-landing-"))
let interpreter = "not run"
try {
  for (const name of ["lexer.py", "parser.py", "evaluator.py", "main.py", "runtime", "stdlib", "diagnostics"]) cpSync(join(repo, name), join(scratch, name), {recursive: true})
  cpSync(join(landing, "examples/showcase.brt"), join(scratch, "source.brt"))
  const run = spawnSync(python, ["-B", "main.py"], {cwd: scratch, encoding: "utf8"})
  interpreter = run.status === 0 ? "ran" : `exit ${run.status}`
  check(run.status === 0, `the example exited with ${run.status}: ${run.stderr || run.stdout}`)
  check(run.stdout === expected, `the example printed ${JSON.stringify(run.stdout)}, expected ${JSON.stringify(expected)}`)
} finally {
  rmSync(scratch, {recursive: true, force: true})
}

// 4. metadata, outline, cache policy --------------------------------------------------------------------------------------------
const meta = (re, label) => check(re.test(html), `missing ${label}`)
meta(/<html lang="en">/, "html lang")
meta(/<title>[^<]+<\/title>/, "title")
meta(/<meta name="description" content="[^"]{40,200}">/, "meta description (40-200 characters)")
meta(/<link rel="canonical" href="https:\/\/burritolang\.org\/">/, "canonical URL")
meta(/<meta property="og:title" content="[^"]+">/, "og:title")
meta(/<meta property="og:description" content="[^"]+">/, "og:description")
meta(/<meta property="og:url" content="https:\/\/burritolang\.org\/">/, "og:url")
meta(/<meta name="theme-color" content="#f3f4f6" media="\(prefers-color-scheme: light\)">/, "light theme-color")
meta(/<meta name="theme-color" content="#17181b" media="\(prefers-color-scheme: dark\)">/, "dark theme-color")
meta(/<meta name="viewport" content="width=device-width, initial-scale=1">/, "viewport")
check(!/noindex|nofollow/i.test(html + headers), "the page must be indexable")
check(/Allow: \//.test(robots) && !/Disallow: \//.test(robots), "robots.txt must allow crawling")

const headings = [...html.matchAll(/<h([1-6])[\s>]/g)].map((m) => Number(m[1]))
check(headings.filter((h) => h === 1).length === 1, "exactly one h1")
check(headings.every((h, i) => i === 0 || h <= headings[i - 1] + 1), `heading levels skip: ${headings.join(",")}`)
check(/Copyright © 2026 Zhongxin Li/.test(html), "copyright line")
check(/Burrito is under active development/.test(html), "development status line")
check(!/production-ready|stable|feature-complete|fastest|blazing|faster than/i.test(html), "no unsubstantiated claims")

const rules = headers.split("\n").filter((l) => !l.trim().startsWith("#")).join("\n")
check(!/immutable/i.test(rules), "nothing in this directory has a content-hashed name, so nothing may be cached as immutable")
check(!/max-age=\d{3,}/.test(rules), "no long max-age for unversioned files")
check(/Content-Security-Policy:/.test(rules), "Content-Security-Policy header")

if (failures.length) {
  console.error("landing check FAILED:\n- " + failures.join("\n- "))
  process.exit(1)
}
console.log(`landing check passed: ${files.length} files in public/ (${served.length} served + _headers), ${bytes} bytes; example ${interpreter} against the interpreter and matched; ${links.length} external links, all official`)

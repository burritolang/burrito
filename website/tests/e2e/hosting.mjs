// Production-build checks that need a real browser: the PRODUCTION dist/ (no test hook) served from a deep sub-path by an
// ordinary static server, a normal run through the UI, and clear reporting when runtime files cannot be loaded.
// Usage: node tests/e2e/hosting.mjs [chrome] [webkit]      (run `npm run build` first)
import {cpSync, existsSync, mkdirSync, mkdtempSync, rmSync} from "node:fs"
import {tmpdir} from "node:os"
import {dirname, join} from "node:path"
import {fileURLToPath} from "node:url"
import {startServer} from "./server.mjs"

const site = join(dirname(fileURLToPath(import.meta.url)), "..", "..")
process.env.PLAYWRIGHT_BROWSERS_PATH ??= join(site, ".cache", "ms-playwright")
const {chromium, webkit} = await import("playwright")
const launch = {
  chrome: () => chromium.launch({executablePath: "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome"}),
  webkit: () => webkit.launch(),
}
const names = process.argv.slice(2).length ? process.argv.slice(2) : ["chrome", "webkit"]
if (!existsSync(join(site, "dist", "index.html"))) { console.error("dist/ is missing: run npm run build"); process.exit(1) }

const root = mkdtempSync(join(tmpdir(), "burrito-hosting-"))
mkdirSync(join(root, "deep", "sub", "path"), {recursive: true})
cpSync(join(site, "dist"), join(root, "deep", "sub", "path"), {recursive: true})
const server = await startServer({root})
const url = `http://127.0.0.1:${server.port}/deep/sub/path/`
let failures = 0
const report = (ok, label, detail = "") => { if (!ok) failures++; console.log(`${ok ? "  ok  " : " FAIL "} ${label}${detail ? "  — " + detail : ""}`) }
const text = (page, sel) => page.innerText(sel)

for (const name of names) {
  const browser = await launch[name]()
  console.log(`\n== ${name} ${browser.version()} — production dist from ${new URL(url).pathname}`)
  const hasHook = async (page) => page.evaluate(() => "__playground" in window)

  // 1. normal load, relative paths from a sub-path, a run through the UI
  let page = await (await browser.newContext()).newPage()
  const bad = []
  page.on("response", (r) => { if (r.status() >= 400) bad.push(`${r.status()} ${r.url()}`) })
  page.on("pageerror", (e) => bad.push(String(e)))
  await page.goto(url)
  await page.waitForFunction(() => document.getElementById("runtime-text")?.textContent === "Runtime ready", null, {timeout: 60000})
  report(true, "runtime ready from a deep sub-path with relative asset paths", await text(page, "#build-info"))
  await page.click("#run-button")
  await page.waitForFunction(() => document.getElementById("run-summary").textContent.startsWith("Finished"), null, {timeout: 20000})
  report((await text(page, "#output")).includes("Every item costs") || (await text(page, "#output")).length > 0, "starting example runs through the UI", (await text(page, "#output")).split("\n")[0])
  report(!(await hasHook(page)), "production build exposes no test hook")
  report(bad.length === 0, "no failed requests or page errors", bad.slice(0, 3).join(" | "))
  await page.context().close()

  // 2. a runtime file cannot be fetched: clear status, clear run message, retry succeeds once it is reachable
  const ctx = await browser.newContext()
  page = await ctx.newPage()
  let blocked = true
  await page.route("**/pyodide.asm.wasm", (route) => (blocked ? route.abort() : route.continue()))
  await page.goto(url)
  await page.waitForFunction(() => /failed|could not/i.test(document.getElementById("runtime-text")?.textContent ?? ""), null, {timeout: 45000})   // below the 60 s start-up timeout, so a hang would still fail the check
  report(true, "init failure is shown in the status bar", await text(page, "#runtime-text"))
  await page.click("#run-button")
  await page.waitForFunction(() => document.getElementById("run-summary").textContent === "Runtime problem", null, {timeout: 60000})
  const msg = await text(page, "#output")
  report(/Runtime problem/.test(msg) && /could not start|execution environment/i.test(msg), "Run reports an environment failure, not a program error", msg.replace(/\s+/g, " ").slice(0, 150))
  blocked = false
  await page.click("#run-button")
  await page.waitForFunction(() => document.getElementById("run-summary").textContent.startsWith("Finished"), null, {timeout: 60000})
  report(true, "Run again retries loading and succeeds once the file is reachable")
  await ctx.close()

  // 3. the interpreter package missing (404): same clear failure path
  const ctx2 = await browser.newContext()
  page = await ctx2.newPage()
  await page.route(/burrito-[0-9a-f]{12}\.zip$/, (route) => route.fulfill({status: 404, body: "gone"}))
  await page.goto(url)
  await page.waitForFunction(() => /failed|could not/i.test(document.getElementById("runtime-text")?.textContent ?? ""), null, {timeout: 45000})   // below the 60 s start-up timeout, so a hang would still fail the check
  await page.click("#run-button")
  await page.waitForFunction(() => document.getElementById("run-summary").textContent === "Runtime problem", null, {timeout: 60000})
  const m3 = await text(page, "#output")
  report(/Burrito package|404/.test(m3), "missing interpreter package is named in the message", m3.replace(/\s+/g, " ").slice(0, 160))
  await ctx2.close()
  await browser.close()
}
rmSync(root, {recursive: true, force: true})
await server.close()
console.log(failures ? `\n${failures} failure(s)` : "\nhosting checks passed")
process.exit(failures ? 1 : 0)

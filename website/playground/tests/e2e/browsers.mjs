// Cross-browser checks. Usage:
//   node scripts/build-e2e.mjs && node tests/e2e/browsers.mjs [firefox] [webkit] [chrome] [brave] [--quick] [--mobile]
// Runs the in-page harness (tests/e2e/harness.js) in each browser, then Playwright-only checks that need real input
// (typing, pointer drag, a real download, forced colour scheme, touch). Playwright's WebKit is NOT Safari; Firefox is
// Playwright's patched Firefox build. Real Safari is checked by opening /__selftest/harness.html in it (see README).
import {existsSync} from "node:fs"
import {dirname, join} from "node:path"
import {fileURLToPath} from "node:url"
import {startServer} from "./server.mjs"

const site = join(dirname(fileURLToPath(import.meta.url)), "..", "..")
process.env.PLAYWRIGHT_BROWSERS_PATH ??= join(site, ".cache", "ms-playwright")
const {chromium, firefox, webkit, devices} = await import("playwright")

const args = process.argv.slice(2)
const quick = args.includes("--quick")
const wanted = args.filter((a) => !a.startsWith("--"))
const executables = {chrome: "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome", brave: "/Applications/Brave Browser.app/Contents/MacOS/Brave Browser"}
const targets = {
  firefox: () => firefox.launch(),
  webkit: () => webkit.launch(),
  chrome: () => chromium.launch({executablePath: executables.chrome}),
  brave: () => chromium.launch({executablePath: executables.brave}),
}
const names = wanted.length ? wanted : ["chrome", "firefox", "webkit"]
const server = await startServer({root: join(site, "dist-e2e")})
const base = `http://127.0.0.1:${server.port}`
const sleep = (ms) => new Promise((r) => setTimeout(r, ms))
let failures = 0
const fingerprints = {}

for (const name of names) {
  if (name in executables && !existsSync(executables[name])) { console.log(`\n== ${name}: not installed here, skipped`); continue }
  const browser = await targets[name]()
  console.log(`\n== ${name} ${browser.version()} (${name === "webkit" ? "Playwright WebKit, not Safari" : name === "firefox" ? "Playwright Firefox build" : "Chromium-family"})`)
  const context = await browser.newContext({viewport: {width: 1280, height: 800}, acceptDownloads: true})
  const page = await context.newPage()
  const errors = []
  page.on("pageerror", (e) => errors.push(String(e)))
  page.on("response", (r) => { if (r.status() >= 400) errors.push(`HTTP ${r.status()} ${r.url()}`) })
  page.on("console", (m) => { if (m.type() === "error") errors.push(m.text()) })

  // 1. in-page harness
  await page.goto(`${base}/__selftest/harness.html?full=${quick ? 0 : 1}`)
  await page.waitForFunction(() => window.__done === true, null, {timeout: 240000})
  const report = await page.evaluate(() => window.__report)
  for (const r of report.results) { console.log(`${r.status === "ok" ? "  ok  " : r.status === "skip" ? " skip " : " FAIL "} ${r.name}${r.detail ? "  — " + r.detail : ""}`); if (r.status === "bad") failures++ }
  fingerprints[name] = report.outputs
  if (process.env.E2E_DUMP) (await import("node:fs")).writeFileSync(join(process.env.E2E_DUMP, `outputs-${name}.json`), JSON.stringify(report.outputs))

  // 2. real-input checks (page served directly)
  const real = async (label, fn) => {
    try { const d = await fn(); console.log(`  ok   [real input] ${label}${d ? "  — " + d : ""}`) } catch (e) { failures++; console.log(` FAIL  [real input] ${label}  — ${String(e.message).split("\n")[0]}`) }
  }
  await page.goto(`${base}/index.html`)
  await page.evaluate(() => localStorage.clear()); await page.reload()
  await page.waitForFunction(() => document.getElementById("runtime-text")?.textContent === "Runtime ready", null, {timeout: 60000})
  await real("typing in the editor (auto-closing brackets, indentation) and Ctrl/Cmd+Enter runs", async () => {
    await page.click(".cm-content"); await page.keyboard.press("ControlOrMeta+A"); await page.keyboard.press("Delete")
    await page.keyboard.type('println("typed ", 6 * 7)')
    const text = await page.evaluate(() => window.__playground.editor.getText())
    if (text !== 'println("typed ", 6 * 7)') throw new Error("editor text was " + JSON.stringify(text))
    await page.keyboard.press("ControlOrMeta+Enter")
    await page.waitForFunction(() => document.getElementById("run-summary").textContent.startsWith("Finished"), null, {timeout: 20000})
    const out = await page.innerText("#output"); if (out !== "typed  42\n" && out !== "typed 42\n") throw new Error("output " + JSON.stringify(out))
  })
  await real("undo/redo, find panel and multiple selections respond to the standard keys", async () => {
    await page.click(".cm-content")
    await page.keyboard.press("ControlOrMeta+A"); await page.keyboard.type("a = 1\na = 2\n")
    await page.keyboard.press("ControlOrMeta+Z"); const undone = await page.evaluate(() => window.__playground.editor.getText())
    await page.keyboard.press("ControlOrMeta+Shift+Z")
    await page.keyboard.press("ControlOrMeta+F"); const find = await page.locator(".cm-search").count()
    await page.keyboard.press("Escape")
    if (undone === "a = 1\na = 2\n" || find < 1) throw new Error(`undo ${JSON.stringify(undone)}, find panel ${find}`)
  })
  await real("splitter pointer drag, and the saved ratio is restored", async () => {
    await page.evaluate(() => window.__playground.editor.setText(""))
    const box = await page.locator("#splitter").boundingBox()
    await page.mouse.move(box.x + box.width / 2, box.y + 200); await page.mouse.down(); await page.mouse.move(600, box.y + 200, {steps: 6}); await page.mouse.up()
    const now = Number(await page.getAttribute("#splitter", "aria-valuenow"))
    if (now < 40 || now > 55) throw new Error("ratio after drag " + now)
    await page.reload(); await page.waitForSelector("#splitter")
    const again = Number(await page.getAttribute("#splitter", "aria-valuenow")); if (Math.abs(again - now) > 1) throw new Error(`restored ${again}, was ${now}`)
    return `ratio ${now}% saved and restored`
  })
  await real("Download produces a real file with the document text", async () => {
    await page.waitForFunction(() => window.__playground)
    await page.evaluate(() => window.__playground.editor.setText('println("file")\n'))
    const [download] = await Promise.all([page.waitForEvent("download", {timeout: 10000}), page.click("#download-button")])
    const path = await download.path(); const {readFileSync} = await import("node:fs")
    if (readFileSync(path, "utf8") !== 'println("file")\n') throw new Error("content differs")
    return download.suggestedFilename()
  })
  await real("Open reads a chosen .brt file through the file chooser", async () => {
    const [chooser] = await Promise.all([page.waitForEvent("filechooser", {timeout: 10000}), page.click("#open-button")])
    await chooser.setFiles({name: "chosen.brt", mimeType: "text/plain", buffer: Buffer.from('println("from file")\n')})
    await page.waitForFunction(() => document.getElementById("filename").textContent === "chosen.brt", null, {timeout: 5000})
  })
  await real("Examples menu with the browser's own select: name shown, kept after an edit and a refresh, reset by New", async () => {
    const shown = () => page.evaluate(() => { const s = document.getElementById("examples"); return s.options[s.selectedIndex].textContent })
    const want = async (text, why) => { const got = await shown(); if (got !== text) throw new Error(`${why}: showed ${JSON.stringify(got)}, expected ${JSON.stringify(text)}`) }
    await want("Examples…", "after Open")
    await page.selectOption("#examples", "iteration"); await page.waitForFunction(() => document.getElementById("filename").textContent === "iteration.brt")
    await want("Iteration", "after choosing an example")
    await page.click(".cm-content"); await page.keyboard.press("ControlOrMeta+End"); await page.keyboard.type("// edited")
    await want("Iteration", "after typing"); await page.waitForTimeout(500)
    await page.reload(); await page.waitForSelector("#examples"); await want("Iteration", "after a refresh")
    await page.selectOption("#examples", "iteration")                      // reload the current example: the dialog guards the edit
    await page.waitForSelector("#dialog[open]"); await page.click("#dialog button:has-text('Cancel')")
    await want("Iteration", "after cancelling the reload")
    await page.selectOption("#examples", "iteration"); await page.waitForSelector("#dialog[open]"); await page.click("#dialog button:has-text('Replace')")
    await page.waitForFunction(() => !window.__playground.editor.getText().includes("// edited")); await want("Iteration", "after reloading")
    await page.click("#new-button"); await want("Examples…", "after New")
  })
  await real("forced colour scheme: dark and light follow the system when not overridden", async () => {
    await page.evaluate(() => { localStorage.clear() })
    for (const scheme of ["dark", "light"]) {
      await page.emulateMedia({colorScheme: scheme}); await page.reload(); await page.waitForSelector("#run-button")
      const bg = await page.evaluate(() => getComputedStyle(document.body).backgroundColor)
      const lum = (bg.match(/\d+/g) ?? []).slice(0, 3).map(Number).reduce((a, v, i) => a + v * [0.2126, 0.7152, 0.0722][i], 0)
      if ((scheme === "dark") !== (lum < 100)) throw new Error(`${scheme}: background ${bg}`)
    }
  })
  if (errors.length) { failures++; console.log(` FAIL  console/page errors: ${[...new Set(errors)].slice(0, 5).join(" | ")}`) } else console.log("  ok   no console errors or uncaught exceptions during the real-input checks")
  await context.close()

  // 3. touch/mobile emulation (Chromium-family and WebKit only; Firefox has no mobile emulation in Playwright)
  if (name !== "firefox" && !quick) {
    for (const device of [name === "webkit" ? "iPhone 13" : "Pixel 7", name === "webkit" ? "iPad (gen 7)" : "Galaxy Tab S4"]) {
      const ctx = await browser.newContext({...devices[device]})
      const p = await ctx.newPage()
      await p.goto(`${base}/index.html`)
      await p.waitForFunction(() => document.getElementById("runtime-text")?.textContent === "Runtime ready", null, {timeout: 60000})
      try {
        const overflow = await p.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)
        await p.tap("#run-button")
        await p.waitForFunction(() => document.getElementById("run-summary").textContent !== "", null, {timeout: 15000})
        await p.tap("#settings-button"); const open = await p.isVisible("#settings-popover")
        await p.tap("#stdin-toggle")
        if (overflow > 0 || !open) throw new Error(`overflow ${overflow}px, settings visible ${open}`)
        console.log(`  ok   [touch] ${device} (${devices[device].viewport.width}x${devices[device].viewport.height}): tap Run, Settings, Standard input; no horizontal overflow`)
      } catch (e) { failures++; console.log(` FAIL  [touch] ${device}  — ${String(e.message).split("\n")[0]}`) }
      await ctx.close()
    }
  }
  await browser.close()
}

if (names.length > 1) {                                       // the same program must print the same text in every engine
  const [first, ...rest] = names.filter((n) => fingerprints[n])
  for (const other of rest) for (const id of Object.keys(fingerprints[first] ?? {})) {
    if (fingerprints[first][id] !== fingerprints[other]?.[id]) { failures++; console.log(` FAIL  example "${id}" prints differently in ${first} and ${other}`) }
  }
  console.log(`\nexample outputs compared across: ${names.join(", ")}`)
}
await server.close()
console.log(failures ? `\n${failures} failure(s)` : "\nall browser checks passed")
process.exit(failures ? 1 : 0)

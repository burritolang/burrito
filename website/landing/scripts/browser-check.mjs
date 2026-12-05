// Real-browser checks for the landing page, using the Playwright that website/playground/ already installs (nothing is added to landing/):
//   node website/landing/scripts/browser-check.mjs [chrome] [webkit] [--url=http://127.0.0.1:8787] [--shots=<directory>]
// Serves nothing itself: start the page first (`npx wrangler@4.171.0 dev` in landing/, or any static server on public/).
// For each browser, viewport (1280, 768, 375 px wide) and colour scheme (light, dark) it checks: no console errors or failed
// requests, only same-origin requests, no horizontal page overflow, nothing clipped outside the viewport, a visible keyboard
// focus indicator on every focusable element, the heading outline, and (optionally) writes a full-page screenshot.
import {mkdirSync} from "node:fs"
import {dirname, join, resolve} from "node:path"
import {fileURLToPath} from "node:url"
import {pathToFileURL} from "node:url"

const landing = resolve(dirname(fileURLToPath(import.meta.url)), "..")
const site = join(landing, "..", "playground")      // the Playwright installed by website/playground/ (npm ci there first)
process.env.PLAYWRIGHT_BROWSERS_PATH ??= join(site, ".cache", "ms-playwright")
const {chromium, webkit} = await import(pathToFileURL(join(site, "node_modules/playwright/index.mjs")).href)

const args = process.argv.slice(2)
const opt = (name, fallback) => (args.find((a) => a.startsWith(`--${name}=`)) ?? `--${name}=${fallback}`).split("=").slice(1).join("=")
const base = opt("url", "http://127.0.0.1:8787")
const shots = opt("shots", "")
if (shots) mkdirSync(shots, {recursive: true})
const wanted = args.filter((a) => !a.startsWith("--"))
const chrome = "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome"
const launchers = {chrome: () => chromium.launch({executablePath: chrome}), webkit: () => webkit.launch()}
const viewports = [{name: "desktop", width: 1280, height: 800}, {name: "tablet", width: 768, height: 1024}, {name: "mobile", width: 375, height: 812}]

// macOS WebKit moves focus to links only with Option+Tab (its default for "Press Tab to highlight each item")
const tabKey = (n) => (n === "webkit" ? "Alt+Tab" : "Tab")
let failed = 0
const fail = (where, message) => { failed++; console.log(`FAIL ${where}: ${message}`) }
const ok = (where, message) => console.log(`ok   ${where}: ${message}`)

for (const name of wanted.length ? wanted : ["chrome", "webkit"]) {
  const browser = await launchers[name]()
  console.log(`# ${name} ${browser.version()}`)
  for (const scheme of ["light", "dark"]) for (const vp of viewports) {
    const where = `${name}/${scheme}/${vp.name}`
    const context = await browser.newContext({viewport: {width: vp.width, height: vp.height}, colorScheme: scheme, deviceScaleFactor: vp.name === "desktop" ? 1 : 2, permissions: name === "chrome" ? ["clipboard-read", "clipboard-write"] : []})
    const page = await context.newPage()
    const problems = [], requests = []
    let listening = true
    page.on("console", (m) => { if (!listening) return; if (m.type() === "error" || m.type() === "warning") problems.push(`console ${m.type()}: ${m.text()}`) })
    page.on("pageerror", (e) => problems.push(`page error: ${e.message}`))
    page.on("requestfailed", (r) => problems.push(`request failed: ${r.url()}`))
    page.on("request", (r) => requests.push(r.url()))
    const response = await page.goto(base + "/", {waitUntil: "load"})
    await page.evaluate(() => document.fonts.ready)
    if (response.status() !== 200) problems.push(`status ${response.status()}`)

    const external = requests.filter((u) => !u.startsWith(base) && !u.startsWith("data:"))
    if (external.length) problems.push(`external requests: ${external.join(", ")}`)
    const resources = requests.map((u) => u.replace(base, ""))

    const layout = await page.evaluate(() => {
      const root = document.documentElement, vw = root.clientWidth
      const clipped = []
      for (const el of document.querySelectorAll("body *")) {
        if (el.closest("pre")) continue
        const r = el.getBoundingClientRect()
        if (r.width && (r.right > vw + 0.5 || r.left < -0.5)) clipped.push(`${el.tagName.toLowerCase()}.${el.className} ${Math.round(r.left)}..${Math.round(r.right)}`)
      }
      const pre = document.querySelector("#showcase pre")
      return {
        overflow: root.scrollWidth - root.clientWidth, bodyOverflow: document.body.scrollWidth - root.clientWidth, clipped,
        preScrolls: pre.scrollWidth > pre.clientWidth, preFocusable: pre.tabIndex === 0,
        headings: [...document.querySelectorAll("h1,h2,h3")].map((h) => h.tagName + ":" + h.textContent.trim()),
        scheme: getComputedStyle(document.body).backgroundColor,
      }
    })
    if (layout.overflow > 0 || layout.bodyOverflow > 0) problems.push(`horizontal overflow ${layout.overflow}px`)
    if (layout.clipped.length) problems.push(`elements outside the viewport: ${layout.clipped.join("; ")}`)

    // keyboard: every focusable element gets a visible focus indicator, and Tab reaches all of them in reading order
    const focusables = await page.evaluate(() => [...document.querySelectorAll("a[href], button, pre[tabindex]")].map((e) => (e.getAttribute("aria-label") || e.textContent).trim().slice(0, 30)))
    const reached = []
    await page.evaluate(() => { document.activeElement && document.activeElement.blur() })
    for (let i = 0; i < focusables.length; i++) {
      await page.keyboard.press(tabKey(name))
      const info = await page.evaluate(() => {
        const e = document.activeElement, s = getComputedStyle(e)
        return {label: (e.getAttribute("aria-label") || e.textContent).trim().slice(0, 30), outline: s.outlineStyle !== "none" && parseFloat(s.outlineWidth) >= 2, focusVisible: e.matches(":focus-visible")}
      })
      reached.push(info.label)
      if (!info.outline || !info.focusVisible) problems.push(`no visible focus on "${info.label}"`)
    }
    if (JSON.stringify(reached) !== JSON.stringify(focusables)) problems.push(`tab order ${JSON.stringify(reached)} != document order ${JSON.stringify(focusables)}`)

    listening = false                       // WebKit logs a CSP error for the stylesheet Playwright injects while taking a screenshot
    await page.evaluate(() => document.activeElement && document.activeElement.blur())
    if (shots) await page.screenshot({path: join(shots, `landing-${name}-${scheme}-${vp.name}.png`), fullPage: true})
    listening = true
    // the copy button exists once scripts run, and copies exactly the displayed code (clipboard only readable in Chrome here)
    const copy = page.locator("button.copy")
    if (await copy.count() !== 1) problems.push("copy button missing")
    else if (name === "chrome") {
      await copy.click()
      const copied = await page.evaluate(() => navigator.clipboard.readText())
      const shown = await page.evaluate(() => document.getElementById("showcase-code").textContent)
      if (copied !== shown) problems.push("copied text differs from the displayed code")
      if ((await copy.textContent()) !== "Copied") problems.push(`copy button label after click: ${await copy.textContent()}`)
      if (!/copied/i.test(await page.locator("[role=status]").textContent())) problems.push("copy status not announced")
    }

    if (problems.length) fail(where, problems.join(" | "))
    else ok(where, `no overflow, ${focusables.length} focusable elements with visible focus, ${resources.length} requests (${resources.join(" ")}), code ${layout.preScrolls ? "scrolls inside its box" : "fits"}`)
    if (scheme === "light" && vp.name === "desktop") console.log("     outline:", layout.headings.join(" > "))
    await context.close()
  }
  await browser.close()
}
// Design characteristics: from 1000 px up, the descriptions in a row must have the same number of lines; in the narrower two-column
// range (721-999 px) they may differ by one line (a width-dependent wrap that is reported, not forced away). Grid rows always align.
for (const name of wanted.length ? wanted : ["chrome", "webkit"]) {
  const browser = await launchers[name]()
  for (const width of [721, 768, 900, 1024, 1280, 1440, 1920]) {
    const context = await browser.newContext({viewport: {width, height: 900}})
    const page = await context.newPage()
    await page.goto(base + "/", {waitUntil: "load"})
    const rows = await page.evaluate(() => {
      const items = [...document.querySelectorAll(".trait-list li")]
      const lines = items.map((li) => { const p = li.querySelector("p"), lh = parseFloat(getComputedStyle(p).lineHeight); return Math.round(p.getBoundingClientRect().height / lh) })
      const tops = items.map((li) => Math.round(li.getBoundingClientRect().top))
      return {lines, columns: new Set(tops).size === 2 ? 2 : "other", heights: items.map((li) => Math.round(li.getBoundingClientRect().height))}
    })
    const [a, b, c, d] = rows.lines
    const tolerance = width >= 1000 ? 0 : 1
    const balanced = Math.abs(a - b) <= tolerance && Math.abs(c - d) <= tolerance && rows.heights[0] === rows.heights[1] && rows.heights[2] === rows.heights[3]
    if (rows.columns !== 2 || !balanced) fail(`${name}/traits/${width}px`, `description lines ${rows.lines.join(",")}, item heights ${rows.heights.join(",")}`)
    else ok(`${name}/traits/${width}px`, `two columns, description lines ${rows.lines.join("/")}${a === b && c === d ? "" : " (one-line wrap difference, rows aligned)"}, item heights ${rows.heights.join("/")} px`)
    await context.close()
  }
  await browser.close()
}
console.log(failed ? `${failed} FAILED` : "all browser checks passed")
process.exit(failed ? 1 : 0)

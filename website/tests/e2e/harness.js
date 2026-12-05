// Browser-side checks for the Burrito Playground. Drives the real page (in an iframe of the same origin) through its DOM and the
// VITE_E2E inspection hook, so it runs unchanged in any browser, including ones nobody can script (open the page, read the report).
// Results are shown on the page, kept in window.__report and POSTed to /__report. Real keyboard, mouse and touch input are
// covered separately (tests/e2e/browsers.mjs, Playwright browsers only).
const params = new URLSearchParams(location.search)
const FULL = params.get("full") !== "0"                       // full = include the 10 s timeout and the memory-cap runs
const sleep = (ms) => new Promise((r) => setTimeout(r, ms))
async function waitFor(fn, what, ms = 15000) {
  const t = performance.now()
  for (;;) {
    let v; try { v = fn() } catch { v = null }
    if (v) return v
    if (performance.now() - t > ms) throw new Error(`timed out waiting for ${what}`)
    await sleep(40)
  }
}
const results = [], outputs = {}
const rows = document.getElementById("rows")
function show(r) {
  const tr = document.createElement("tr")
  tr.innerHTML = `<td class="${r.status}">${r.status.toUpperCase()}</td><td>${r.name}</td><td>${r.detail ?? ""}</td><td>${r.ms} ms</td>`
  rows.append(tr)
}
async function check(name, fn) {
  const t = performance.now()
  let r
  try { const detail = await fn(); r = {name, status: "ok", detail: detail === undefined ? "" : String(detail)} }
  catch (e) { r = {name, status: e?.skip ? "skip" : "bad", detail: String(e?.message ?? e)} }
  r.ms = Math.round(performance.now() - t)
  results.push(r); show(r)
}
const skip = (why) => { throw Object.assign(new Error(why), {skip: true}) }
function assert(cond, message) { if (!cond) throw new Error(message) }
const same = (a, b, what) => assert(a === b, `${what}: expected ${JSON.stringify(b)}, got ${JSON.stringify(a)}`)

let current = null
async function open({width = 1280, height = 800, keep = false} = {}) {
  if (current) current.remove()
  if (!keep) localStorage.clear()
  const frame = document.createElement("iframe")
  frame.style.width = width + "px"; frame.style.height = height + "px"
  frame.src = "/index.html"
  document.body.append(frame)
  current = frame
  await waitFor(() => frame.contentDocument?.getElementById("run-button") && frame.contentWindow.__playground, "the page", 20000)
  return page(frame)
}
function page(frame) {
  const w = frame.contentWindow
  const $ = (id) => frame.contentDocument.getElementById(id)
  const P = {
    w, get d() { return frame.contentDocument }, $, frame,
    hook: () => w.__playground,
    text: () => w.__playground.editor.getText(),
    setText: (s) => w.__playground.editor.setText(s),
    out: () => $("output").innerText,
    summary: () => $("run-summary").textContent,
    status: () => $("runtime-text").textContent,
    ready: (ms = 60000) => waitFor(() => $("runtime-text").textContent === "Runtime ready", "Runtime ready", ms),
    async run(src, {stdin, wait = 20000} = {}) {
      if (src !== undefined) P.setText(src)
      if (stdin !== undefined) { $("stdin-input").value = stdin; $("stdin-input").dispatchEvent(new w.Event("input", {bubbles: true})) }
      $("clear-output").click()
      $("run-button").click()
      await waitFor(() => $("run-summary").textContent !== "" && !w.__playground.runtime.running, "the run to end", wait)
      return {out: P.out(), summary: P.summary()}
    },
    async pick(id) {
      const s = $("examples"); s.value = id; s.dispatchEvent(new w.Event("change", {bubbles: true}))
      await sleep(250)
      const dlg = $("dialog"); if (dlg.open) { [...dlg.querySelectorAll("button")].at(-1).click(); await sleep(250) }
    },
  }
  return P
}

const EXAMPLE_IDS = ["hello", "quantified", "grocery", "collections", "conditions", "iteration", "graphemes", "input", "diagnostics"]
const LOOP = "a = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10]\n" + "a = a + a\n".repeat(9) + "n = 0\nfor i in a:\n    for j in a:\n        for k in a:\n            n = n + 1\nprintln(n)\n"
const CAP_MIB = 256

async function main() {
  let p
  await check("page, editor and runtime initialise", async () => {
    const t = performance.now()
    p = await open()
    await waitFor(() => p.d.querySelector(".cm-content"), "the editor", 5000)
    const editorMs = Math.round(performance.now() - t)
    await p.ready()
    const rt = p.hook().runtime.status
    same(p.$("build-info").textContent.startsWith("Burrito "), true, "build info shown")
    return `editor ${editorMs} ms, runtime ready after ${Math.round(performance.now() - t)} ms (worker init ${Math.round(rt.initMs)} ms), Python ${rt.python}`
  })

  await check("syntax highlighting produces distinct token colours", async () => {
    p.setText('if true:\n    println("x") // c\ntotal = 12\n')
    await sleep(300)
    const colours = new Set([...p.d.querySelectorAll(".cm-line span")].map((s) => p.w.getComputedStyle(s).color))
    assert(colours.size >= 4, `only ${colours.size} distinct colours`)
    return `${colours.size} distinct colours`
  })

  await check("run: output, summary, repeated runs", async () => {
    for (let i = 1; i <= 3; i++) { const r = await p.run(`println("run ${i}", ${i} * 7)\n`); same(r.out, `run ${i} ${i * 7}\n`, "output"); assert(/^Finished/.test(r.summary), r.summary) }
  })

  await check("standard input (example) + examples dropdown", async () => {
    await p.pick("input")
    same(p.$("stdin-input").value.split("\n")[0], "Ada", "stdin preloaded by the example")
    const r = await p.run()
    same(r.out, "What is your name?\nHello, Ada!\n2 more lines: ['first extra line', 'second extra line']\n", "output")
    const r2 = await p.run('x = input()\nprintln("got:", x)\n', {stdin: "typed line"})
    same(r2.out, "got: typed line\n", "typed stdin")
  })

  await check("all 9 examples run as expected (output fingerprint recorded)", async () => {
    for (const id of EXAMPLE_IDS) {
      await p.pick(id)
      const r = await p.run()
      outputs[id] = r.out.replace(/\n{2,}/g, "\n")           // innerText puts a blank line around block elements in Chromium only
      if (id === "diagnostics") assert(/E3001/.test(r.summary), `diagnostics: ${r.summary}`)
      else assert(/^Finished/.test(r.summary) && r.out.length > 0, `${id}: ${r.summary}`)
    }
    return EXAMPLE_IDS.length + " examples"
  })

  await check("diagnostic: structure, underline, jump to location", async () => {
    await p.pick("diagnostics")
    const r = await p.run()
    assert(/E3001/.test(r.out) && /line 7, column 9/.test(r.out), "diagnostic text")
    assert(p.d.querySelectorAll(".cm-lintRange").length >= 1, "no underline in the editor")
    const jump = p.$("output").querySelector("button"); assert(jump, "no jump control")
    jump.click(); await sleep(200)
    same(p.$("cursor-position").textContent, "Ln 7, Col 9", "cursor after jump")
  })

  await check("position-less interpreter error is reported as such (no jump)", async () => {
    const r = await p.run('x = "unterminated\n')              // the lexer raises a ValueError without a position today
    assert(/interpreter error/i.test(r.out + r.summary), r.out.slice(0, 80))
    assert(!p.$("output").querySelector("button"), "unexpected jump control")
  })

  await check("isolation between successive runs", async () => {
    await p.run("secret = 41\nprintln(secret)\n")
    const r = await p.run("println(secret)\n")
    assert(/E3001/.test(r.summary), "a name from the previous run leaked: " + r.summary)
  })

  await check("cancel: Stop works mid-run, runtime recovers, next run is clean (no stale output)", async () => {
    p.setText(LOOP); p.$("clear-output").click(); p.$("run-button").click()
    await waitFor(() => p.status() === "Running…", "running", 8000)
    same(p.$("stop-button").disabled, false, "Stop enabled while running")
    p.$("stop-button").click()
    await waitFor(() => /Stopped/.test(p.summary()), "stopped summary", 3000)
    const fresh = await p.run('println("fresh")\n')            // waits for the restarted worker
    same(fresh.out, "fresh\n", "output of the next run")
    await sleep(1200)
    same(p.out(), "fresh\n", "output stays clean")
    return `worker restarted; status ${p.status()}`
  })

  await check("output limit is enforced while the program runs", async () => {
    const r = await p.run('a = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10]\n' + "a = a + a\n".repeat(9) + 'for i in a:\n    println("' + "x".repeat(100) + '")\n', {wait: 30000})
    assert(/output limit/i.test(r.summary), r.summary)
    assert(p.out().length < 200000 + 400, "output too long: " + p.out().length)
    const again = await p.run('println("after")\n')
    same(again.out, "after\n", "recovered")
    return `${p.out().length} characters`
  })

  await check("memory ceiling: runaway string growth stops with a clear message, heap <= ceiling, runtime recovers", async () => {
    const r = await p.run('s = "abcdefgh"\n' + "s = s + s\n".repeat(40) + "println(length(s))\n", {wait: 30000})
    assert(/memory limit/i.test(r.summary), r.summary + " | " + r.out.slice(0, 120))
    assert(/Memory limit reached/.test(r.out), "message missing")
    const heap = p.hook().runtime.lastHeapMB
    assert(heap <= CAP_MIB, `heap ${heap} MiB exceeds the ceiling`)
    const again = await p.run('println("after memory limit")\n')
    same(again.out, "after memory limit\n", "recovered")
    return `heap after the failed run ${heap} MiB (ceiling ${CAP_MIB} MiB)`
  })

  await check("memory ceiling: list doubling (a single large native operation) never exceeds the ceiling", async () => {
    if (!FULL) skip("full=0")
    const r = await p.run("a = [1, 2, 3, 4, 5, 6, 7, 8]\n" + "a = a + a\n".repeat(30) + "println(length(a))\n", {wait: 30000})
    const heap = p.hook().runtime.lastHeapMB
    assert(/memory limit|time limit/i.test(r.summary), r.summary)
    if (heap !== undefined) assert(heap <= CAP_MIB, `heap ${heap} MiB exceeds the ceiling`)
    const again = await p.run('println("alive")\n', {wait: 30000})
    same(again.out, "alive\n", "recovered")
    return `${r.summary}; reported heap ${heap} MiB`
  })

  await check("size limits: oversized source and standard input are refused with a clear message", async () => {
    const big = "x".repeat(100001)
    let r = await p.run("// " + big + "\n", {wait: 5000}).catch(() => null)
    assert(/Source too large/.test(p.out()), "no source-size message: " + p.out().slice(0, 80))
    p.$("stdin-input").value = big; p.$("stdin-input").dispatchEvent(new p.w.Event("input", {bubbles: true}))
    p.setText('println("x")\n'); p.$("clear-output").click(); p.$("run-button").click(); await sleep(400)
    assert(/Input too large/.test(p.out()), "no input-size message: " + p.out().slice(0, 80))
    p.$("stdin-input").value = ""; p.$("stdin-input").dispatchEvent(new p.w.Event("input", {bubbles: true}))
    same((await p.run('println("fine")\n')).out, "fine\n", "normal runs still work")
  })

  await check("a worker that a program made large is replaced after the run (heap above the recycle threshold)", async () => {
    const r = await p.run('s = "abcdefgh"\n' + "s = s + s\n".repeat(23) + 'println("done")\n', {wait: 30000})   // not length(s): it counts graphemes and would take minutes
    assert(/Finished/.test(r.summary), r.summary)
    const heap = p.hook().runtime.lastHeapMB
    assert(heap > 128, `heap only ${heap} MiB; the program did not grow it past the threshold`)
    await waitFor(() => p.status() === "Restarting runtime…" || p.status() === "Runtime ready", "restart", 3000)
    await p.ready()
    same((await p.run('println("fresh worker")\n')).out, "fresh worker\n", "next run")
    return `heap was ${heap} MiB, worker replaced`
  })

  await check("time limit (10 s) stops a long program; runtime recovers", async () => {
    if (!FULL) skip("full=0")
    const t = performance.now()
    const r = await p.run(LOOP, {wait: 20000})
    const secs = (performance.now() - t) / 1000
    assert(/time limit/i.test(r.summary), r.summary)
    assert(secs > 9.5 && secs < 13, `stopped after ${secs.toFixed(1)} s`)
    same((await p.run('println("ok")\n', {wait: 30000})).out, "ok\n", "recovered")
    return `stopped after ${secs.toFixed(1)} s`
  })

  await check("document persistence: text, name and stdin survive a reload", async () => {
    p = await open()
    await p.ready()
    p.setText('println("keep me 🇯🇵")\n'); p.$("stdin-input").value = "line one"; p.$("stdin-input").dispatchEvent(new p.w.Event("input", {bubbles: true}))
    await sleep(1300)
    p.w.location.reload()
    await sleep(500)
    p = page(p.frame)
    await waitFor(() => p.w.__playground && p.$("run-button"), "reloaded page", 20000)
    same(p.text(), 'println("keep me 🇯🇵")\n', "text after reload")
    same(p.$("stdin-input").value, "line one", "stdin after reload")
    same(p.$("doc-state").textContent, "Modified", "state label")
  })

  await check("Standard Input: open on a fresh visit; old stored value ignored; explicit choice kept", async () => {
    localStorage.clear(); p = await open(); await p.ready(5000).catch(() => {})
    same(p.$("stdin-toggle").getAttribute("aria-expanded"), "true", "fresh visit")
    localStorage.clear()
    localStorage.setItem("burrito.playground.prefs", JSON.stringify({theme: "system", fontSize: 14, wrap: false, split: 0.65, stdinOpen: false}))
    p = await open({keep: true})
    same(p.$("stdin-toggle").getAttribute("aria-expanded"), "true", "legacy stored false")
    p.$("stdin-toggle").click(); await sleep(150)
    same(p.$("stdin-toggle").getAttribute("aria-expanded"), "false", "collapsed")
    p = await open({keep: true})
    same(p.$("stdin-toggle").getAttribute("aria-expanded"), "false", "collapsed choice kept after reload")
    p.$("stdin-toggle").click(); await sleep(150)
    same(p.$("stdin-toggle").getAttribute("aria-expanded"), "true", "expanded again")
  })

  await check("New / Open / Download and the replace guard", async () => {
    p = await open(); await p.ready()
    p.setText("x = 1\n"); await sleep(100)
    p.$("new-button").click(); await sleep(250)
    assert(p.$("dialog").open, "no confirmation for a modified document")
    ;[...p.$("dialog").querySelectorAll("button")].find((b) => /^cancel$/i.test(b.textContent)).click(); await sleep(200)
    same(p.text(), "x = 1\n", "Cancel keeps the text")
    // Download (stub the anchor: the browser's own save UI is not scriptable here)
    let captured = null, name = null
    const create = p.w.URL.createObjectURL; p.w.URL.createObjectURL = (b) => { captured = b; return create.call(p.w.URL, b) }
    const click = p.w.HTMLAnchorElement.prototype.click; p.w.HTMLAnchorElement.prototype.click = function () { name = this.download }
    p.$("download-button").click(); await sleep(250)
    p.w.HTMLAnchorElement.prototype.click = click; p.w.URL.createObjectURL = create
    same(name, "grocery.brt", "download name (the starting document)"); same(await captured.text(), "x = 1\n", "download content")
    // Open (unmodified after download counts as saved)
    const dt = new p.w.DataTransfer(); dt.items.add(new p.w.File(['println("opened")\r\n'], "mine.brt", {type: "text/plain"}))
    p.$("file-input").files = dt.files; p.$("file-input").dispatchEvent(new p.w.Event("change", {bubbles: true})); await sleep(400)
    same(p.text(), 'println("opened")\n', "opened text (CRLF normalised)"); same(p.$("filename").textContent, "mine.brt", "file name")
    p.setText("changed\n"); p.$("new-button").click(); await sleep(250)
    ;[...p.$("dialog").querySelectorAll("button")].at(-1).click(); await sleep(250)
    same(p.text(), "", "New after Replace"); same(p.$("filename").textContent, "untitled.brt", "New name")
  })

  await check("Examples menu: shows the loaded example, keeps it while editing, resets on New/Open, restores after refresh, reload and cancel", async () => {
    const label = () => { const s = p.$("examples"); return s.options[s.selectedIndex].textContent }
    const choose = async (id, button) => {                         // pick an example and answer the replace dialog, if one appears
      const s = p.$("examples"); s.value = id; s.dispatchEvent(new p.w.Event("change", {bubbles: true})); await sleep(250)
      const dlg = p.$("dialog"), asked = dlg.open
      if (asked) { [...dlg.querySelectorAll("button")].find((b) => button.test(b.textContent)).click(); await sleep(250) }
      return asked
    }
    const reload = async () => { await sleep(1300); p = await open({keep: true}) }
    p = await open(); await p.ready()
    same(label(), "Grocery assistant", "starting document is an example")
    await choose("hello", /^replace$/i); same(label(), "Hello, Burrito", "after loading an example")
    same(p.$("examples").value, "", "the select itself stays on its label option")
    assert(p.$("examples").options[0].hidden, "the label option is hidden from the list while an example is shown")
    assert([...p.$("examples").options].some((o) => o.value === "hello" && !o.hidden), "the current example is still pickable")
    p.setText('println("edited")\n'); await sleep(100)
    same(label(), "Hello, Burrito", "after editing the source"); same(p.$("doc-state").textContent, "Modified", "modified")
    await reload()
    same(label(), "Hello, Burrito", "after a refresh"); same(p.text(), 'println("edited")\n', "edited text restored with it")
    // cancelling a replacement keeps the previous selection and the document
    same(await choose("collections", /^cancel$/i), true, "a modified document asks before replacing"); same(label(), "Hello, Burrito", "after cancelling another example"); same(p.text(), 'println("edited")\n', "text kept")
    // reloading the selected example respects the protection, and Replace restores the original
    same(await choose("hello", /^cancel$/i), true, "reloading a modified example asks"); same(p.text(), 'println("edited")\n', "cancel keeps the edit")
    await choose("hello", /^replace$/i); assert(p.text().startsWith("//") || p.text().includes("Burrito"), "example source restored"); same(p.$("doc-state").textContent, "", "no longer modified"); same(label(), "Hello, Burrito", "still selected")
    same(await choose("hello", /^replace$/i), false, "reloading an unmodified example needs no confirmation"); same(label(), "Hello, Burrito", "unchanged")
    // another example replaces it
    await choose("quantified", /^replace$/i); same(label(), "Quantified comparisons", "a different example")
    // cancelling New or Open keeps the selection; completing them resets it
    p.setText("x = 1\n"); await sleep(100)
    p.$("new-button").click(); await sleep(250); [...p.$("dialog").querySelectorAll("button")].find((b) => /^cancel$/i.test(b.textContent)).click(); await sleep(200)
    same(label(), "Quantified comparisons", "after cancelling New")
    const openFile = async (name, text) => { const dt = new p.w.DataTransfer(); dt.items.add(new p.w.File([text], name, {type: "text/plain"})); p.$("file-input").files = dt.files; p.$("file-input").dispatchEvent(new p.w.Event("change", {bubbles: true})); await sleep(400) }
    await openFile("mine.brt", "println(1)\n"); await sleep(100)
    ;[...p.$("dialog").querySelectorAll("button")].find((b) => /^cancel$/i.test(b.textContent)).click(); await sleep(200)
    same(label(), "Quantified comparisons", "after cancelling Open"); same(p.$("filename").textContent, "quantified.brt", "document unchanged")
    await choose("hello", /^replace$/i)
    await openFile("mine.brt", "println(1)\n"); same(label(), "Examples…", "after a successful Open (unmodified example)")
    same(p.$("examples").options[0].hidden, false, "placeholder is listed again")
    await choose("hello", /^replace$/i); p.setText("y\n"); await sleep(100)
    await openFile("again.brt", "println(2)\n"); [...p.$("dialog").querySelectorAll("button")].at(-1).click(); await sleep(250)
    same(label(), "Examples…", "after Open that replaced a modified example"); same(p.text(), "println(2)\n", "opened text")
    await reload(); same(label(), "Examples…", "an opened file stays unlabelled after a refresh")
    await choose("iteration", /^replace$/i); p.$("new-button").click(); await sleep(250)
    if (p.$("dialog").open) { [...p.$("dialog").querySelectorAll("button")].at(-1).click(); await sleep(250) }
    same(label(), "Examples…", "after New"); await reload(); same(label(), "Examples…", "New stays unlabelled after a refresh")
    // stored documents from before this feature, or naming an example that no longer exists, show no name
    localStorage.setItem("burrito.playground.document", JSON.stringify({name: "old.brt", source: "a\n", baseline: "a\n", stdin: ""}))
    p = await open({keep: true}); same(label(), "Examples…", "a stored document without an example")
    localStorage.setItem("burrito.playground.document", JSON.stringify({name: "old.brt", source: "a\n", baseline: "a\n", stdin: "", exampleId: "gone"}))
    p = await open({keep: true}); same(label(), "Examples…", "a stored document naming an unknown example")
  })

  await check("dialogs: an answer is never taken from another dialog's close event (dialogs opened back to back)", async () => {
    // <dialog> delivers its close event in a later task. A dialog opened in the same task as the previous one's close used to be
    // answered by that stale event ("cancel") and the previous dialog's own answer was lost. No pauses here: everything below that
    // matters happens synchronously, and the waits are for observable states or for the event itself.
    p = await open(); await p.ready()
    const dlg = p.$("dialog")
    const button = (re) => [...dlg.querySelectorAll("button")].find((b) => re.test(b.textContent))
    const pick = (id) => { const s = p.$("examples"); s.value = id; s.dispatchEvent(new p.w.Event("change", {bubbles: true})) }
    const nextClose = () => new Promise((resolve) => dlg.addEventListener("close", resolve, {once: true}))
    const edit = async (text) => { p.setText(text); await waitFor(() => p.$("doc-state").textContent === "Modified", "the edit to be noticed") }

    // 1. Cancel, then open the next dialog before the first one's close event has been delivered; the second must still be asking.
    await edit('println("edited")\n')
    pick("hello"); assert(dlg.open, "the first dialog did not open")
    button(/^cancel$/i).click()
    const staleClose = nextClose()
    pick("hello"); assert(dlg.open, "the second dialog did not open")
    await staleClose
    assert(dlg.open, "the second dialog was closed by the first one's close event")
    button(/^replace$/i).click()
    await waitFor(() => !p.text().includes("edited"), "the second dialog's own answer (Replace) to take effect")
    same(p.$("filename").textContent, "hello.brt", "the example the second dialog asked about was loaded")

    // 2. Answer Replace, then open another dialog in the same task: the first answer must not be lost (it used to turn into "cancel").
    await edit('println("edited again")\n')
    pick("collections"); assert(dlg.open, "the third dialog did not open")
    button(/^replace$/i).click()
    const secondStale = nextClose()
    p.$("new-button").click(); assert(dlg.open, "the fourth dialog (New) did not open")
    await secondStale
    await waitFor(() => p.$("filename").textContent === "collections.brt", "the third dialog's answer (Replace) to take effect")
    assert(dlg.open, "the New dialog was closed by an earlier close event")
    button(/^cancel$/i).click()
    await waitFor(() => !dlg.open, "the New dialog to close")
    same(p.$("filename").textContent, "collections.brt", "cancelling New left the loaded example alone")
    // 3. Escape still means cancel, and a plain dialog still answers.
    await edit('println("edited a third time")\n')
    pick("hello"); assert(dlg.open, "the dialog did not open for Escape")
    dlg.dispatchEvent(new p.w.Event("cancel", {cancelable: true})); dlg.close()
    await waitFor(() => !dlg.open, "the dialog to close")
    await sleep(0)
    assert(p.text().includes("third time"), "closing without an answer must keep the document")
  })

  await check("appearance: light, dark and the system preference apply", async () => {
    p = await open(); await p.ready()
    const bg = () => p.w.getComputedStyle(p.d.body).backgroundColor
    const lum = (c) => { const [r, g, b] = c.match(/\d+/g).map(Number); return 0.2126 * r + 0.7152 * g + 0.0722 * b }
    p.$("settings-button").click(); await sleep(150)
    assert(!p.$("settings-popover").hidden, "settings popover did not open")
    const set = async (v) => { p.d.querySelector(`input[name=theme][value=${v}]`).click(); await sleep(200) }
    await set("dark"); const dark = lum(bg()); same(p.d.documentElement.dataset.theme, "dark", "data-theme")
    await set("light"); const light = lum(bg()); same(p.d.documentElement.dataset.theme, "light", "data-theme")
    assert(dark < 80 && light > 180, `background luminance dark ${dark.toFixed(0)}, light ${light.toFixed(0)}`)
    await set("system"); assert(!p.d.documentElement.dataset.theme, "system leaves no explicit theme")
    p.$("font-larger").click(); p.$("font-larger").click(); await sleep(100)
    same(p.w.getComputedStyle(p.d.querySelector(".cm-content")).fontSize, "16px", "editor font size")
    p.$("wrap-lines").click(); await sleep(100)
    assert(p.d.querySelector(".cm-content").classList.contains("cm-lineWrapping"), "wrapping")
    return `system scheme currently ${p.w.matchMedia("(prefers-color-scheme: dark)").matches ? "dark" : "light"}`
  })

  await check("panel resizing: keyboard, bounds and reset", async () => {
    p = await open(); await p.ready()
    const sp = p.$("splitter"), val = () => Number(sp.getAttribute("aria-valuenow"))
    same(val(), 65, "initial"); sp.focus()
    const key = (k) => { sp.dispatchEvent(new p.w.KeyboardEvent("keydown", {key: k, bubbles: true})) }
    key("ArrowLeft"); key("ArrowLeft"); same(val(), 61, "after two ArrowLeft")
    key("Home"); same(val(), 25, "Home"); key("End"); same(val(), 80, "End")
    sp.dispatchEvent(new p.w.MouseEvent("dblclick", {bubbles: true})); same(val(), 65, "double-click reset")
    const e = p.$("editor-panel").getBoundingClientRect(), x = p.$("exec-panel").getBoundingClientRect()
    return `editor ${Math.round(100 * e.width / (e.width + x.width))}% of the workspace`
  })

  for (const [label, w, h] of [["phone 375x667", 375, 667], ["phone 320x568", 320, 568], ["tablet 768x1024", 768, 1024], ["phone landscape 667x375", 667, 375]]) {
    await check(`responsive layout ${label}`, async () => {
      p = await open({width: w, height: h}); await p.ready()
      const de = p.d.documentElement
      assert(de.scrollWidth <= w, `horizontal overflow: scrollWidth ${de.scrollWidth} > ${w}`)
      const vis = (id) => { const r = p.$(id).getBoundingClientRect(); return r.width > 0 && r.height > 0 && r.left >= -0.5 && r.right <= w + 0.5 && r.top >= -0.5 && r.bottom <= h + 0.5 }
      for (const id of ["run-button", "stop-button", "examples", "new-button", "open-button", "download-button", "settings-button", "clear-output", "stdin-toggle", "splitter"]) assert(vis(id), `${id} not fully visible`)
      const small = ["run-button", "stop-button", "new-button", "open-button", "download-button", "settings-button", "stdin-toggle"].filter((id) => { const r = p.$(id).getBoundingClientRect(); return r.height < 28 })
      assert(small.length === 0, "controls under 28px tall: " + small)
      const ed = p.$("editor").getBoundingClientRect(), ex = p.$("output").getBoundingClientRect()
      assert(ed.height >= 100, `editor only ${Math.round(ed.height)}px tall`)
      assert(ex.height >= 60, `output only ${Math.round(ex.height)}px tall`)
      const r = await p.run('println("hello from a small screen")\n')
      assert(/small screen/.test(r.out), "run on a small viewport")
      p.$("settings-button").click(); await sleep(150)
      const pop = p.$("settings-popover").getBoundingClientRect()
      assert(pop.left >= -0.5 && pop.right <= w + 0.5 && pop.bottom <= h + 0.5, `settings popover out of view (${Math.round(pop.left)}..${Math.round(pop.right)}, bottom ${Math.round(pop.bottom)})`)
      p.$("settings-button").click()
      return `editor ${Math.round(ed.height)}px, output ${Math.round(ex.height)}px tall; stacked=${p.$("splitter").getAttribute("aria-orientation") === "horizontal"}`
    })
  }

  if (current) current.remove()
  localStorage.clear()
}

try { await main() } catch (e) { results.push({name: "harness", status: "bad", detail: String(e), ms: 0}) }
const bad = results.filter((r) => r.status === "bad").length
document.getElementById("head").textContent = `Burrito Playground checks: ${results.filter((r) => r.status === "ok").length} passed, ${bad} failed, ${results.filter((r) => r.status === "skip").length} skipped`
window.__report = {userAgent: navigator.userAgent, results, outputs, finishedAt: new Date().toISOString()}
window.__done = true
try { await fetch("/__report", {method: "POST", body: JSON.stringify(window.__report)}) } catch {}

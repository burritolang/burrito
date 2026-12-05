import "./styles/theme.css"
import "./styles/app.css"
import runnerSource from "../python/burrito_runner.py?raw"
import buildInfo from "./generated/build-info.json" with {type: "json"}
import {githubUrl, limits} from "./config.ts"
import {BurritoRuntime} from "./runtime/client.ts"
import type {Diagnostic, RuntimeStatus} from "./runtime/protocol.ts"
import {createEditor} from "./editor/editor.ts"
import {codePointToUtf16} from "./editor/offsets.ts"
import {DEFAULT_NAME, downloadName, isModified, loadDocument, saveDocument} from "./app/document.ts"
import type {StoredDocument} from "./app/document.ts"
import {examples, findExample, startingExample} from "./app/examples.ts"
import {loadPrefs, savePrefs} from "./app/prefs.ts"
import {OutputView, summaryFor} from "./ui/output.ts"
import {setupSplitter} from "./ui/layout.ts"
import {setupSettings} from "./ui/settings.ts"
import {confirmReplace, notify} from "./ui/dialogs.ts"

const $ = <T extends HTMLElement>(id: string): T => document.getElementById(id) as T
const isMac = /Mac|iPhone|iPad/.test(navigator.platform)
const mod = isMac ? "⌘" : "Ctrl+"

// --- state -----------------------------------------------------------------------------------------------------------------
let prefs = loadPrefs()
let doc: StoredDocument = loadDocument(limits) ?? {name: startingExample.file, source: startingExample.source, baseline: startingExample.source, stdin: "", exampleId: startingExample.id}
if (doc.exampleId && !findExample(doc.exampleId)) doc.exampleId = null     // an example that no longer exists
let running = false
let storageFailed = false
const systemDark = window.matchMedia("(prefers-color-scheme: dark)")

// --- appearance --------------------------------------------------------------------------------------------------------------
const wantsDark = () => prefs.theme === "dark" || (prefs.theme === "system" && systemDark.matches)
function applyTheme(): void {
  if (prefs.theme === "system") delete document.documentElement.dataset.theme
  else document.documentElement.dataset.theme = prefs.theme
  editor?.setDark(wantsDark())
}

// --- elements ----------------------------------------------------------------------------------------------------------------
const runButton = $<HTMLButtonElement>("run-button"), stopButton = $<HTMLButtonElement>("stop-button")
const newButton = $<HTMLButtonElement>("new-button"), openButton = $<HTMLButtonElement>("open-button"), downloadButton = $<HTMLButtonElement>("download-button")
const examplesSelect = $<HTMLSelectElement>("examples"), fileInput = $<HTMLInputElement>("file-input")
const stdinInput = $<HTMLTextAreaElement>("stdin-input"), stdinToggle = $<HTMLButtonElement>("stdin-toggle"), stdinBody = $<HTMLElement>("stdin-body")

runButton.title = `Run the program (${mod}${isMac ? "↵" : "Enter"})`
runButton.setAttribute("aria-label", "Run")
stopButton.setAttribute("aria-label", "Stop")
stopButton.title = `Stop the running program (${mod}.)`
openButton.title = `Open a local .brt file (${mod}O)`
downloadButton.title = `Download the current source (${mod}S)`

// --- output ------------------------------------------------------------------------------------------------------------------
let lastRun: {source: string} | null = null
const output = new OutputView($("output"), {
  onJump(diagnostic: Diagnostic): boolean {
    if (!lastRun || lastRun.source !== editor.getText() || diagnostic.position === undefined) return false
    const offset = codePointToUtf16(lastRun.source, diagnostic.position)
    if (offset === null) return false
    editor.reveal(offset)
    return true
  },
})
const setSummary = (text: string) => { $("run-summary").textContent = text }

// --- document header and persistence -----------------------------------------------------------------------------------------
function renderDocState(): void {
  $("filename").textContent = doc.name
  const state = $("doc-state")
  const tags: string[] = []
  if (running) tags.push('<span class="tag locked">Running (editor locked)</span>')
  else if (isModified(doc)) tags.push('<span class="tag modified">Modified</span>')
  if (storageFailed) tags.push('<span class="tag">Not saved locally</span>')
  state.innerHTML = tags.join(" ")
}
let saveTimer: ReturnType<typeof setTimeout> | undefined
function persistNow(): void {
  clearTimeout(saveTimer)
  const fits = doc.source.length <= limits.maxSourceChars && doc.stdin.length <= limits.maxStdinChars
  storageFailed = !fits || !saveDocument(doc)
  renderDocState()
}
const persistSoon = () => { clearTimeout(saveTimer); saveTimer = setTimeout(persistNow, 300) }
addEventListener("pagehide", persistNow)
document.addEventListener("visibilitychange", () => { if (document.visibilityState === "hidden") persistNow() })

// --- editor ------------------------------------------------------------------------------------------------------------------
const editor = createEditor({
  parent: $("editor"),
  doc: doc.source,
  fontSize: prefs.fontSize,
  wrap: prefs.wrap,
  dark: wantsDark(),
  onChange(text) { doc.source = text; editor?.clearDiagnostics(); renderDocState(); persistSoon() },
  onCursor(line, column) { $("cursor-position").textContent = `Ln ${line}, Col ${column}` },
  onRun: () => void run(),
  onStop: () => runtime.stop(),
})
applyTheme()
systemDark.addEventListener("change", () => { if (prefs.theme === "system") editor.setDark(wantsDark()) })
stdinInput.value = doc.stdin
stdinInput.addEventListener("input", () => { doc.stdin = stdinInput.value; persistSoon() })

// --- runtime -----------------------------------------------------------------------------------------------------------------
const runtime = new BurritoRuntime({
  pyodideBase: new URL(buildInfo.runtime.pyodideDir, document.baseURI).href,
  interpreterZip: new URL(buildInfo.runtime.interpreterZip, document.baseURI).href,
  runnerSource,
  createWorker: () => new Worker(new URL("./runtime/worker.ts", import.meta.url), {type: "module"}),
}, limits)

function renderStatus(status: RuntimeStatus): void {
  $("runtime-dot").dataset.phase = status.phase
  $("runtime-text").textContent = status.detail
  const details = status.python ? `Pyodide ${buildInfo.runtime.pyodideVersion} · Python ${status.python} · regex ${buildInfo.runtime.regexVersion}${status.initMs ? ` · started in ${(status.initMs / 1000).toFixed(1)} s` : ""}` : ""
  $("runtime-status").title = details
  renderButtons()
}
runtime.onChange(renderStatus)
renderStatus(runtime.status)
$("build-info").textContent = `Burrito ${buildInfo.burrito.shortHash}`
$("build-info").title = `Burrito development build: ${buildInfo.burrito.fileCount} interpreter source files, source hash ${buildInfo.burrito.sourceHash.slice(0, 16)}…`

function renderButtons(): void {
  runButton.disabled = running
  stopButton.disabled = !running
  for (const control of [newButton, openButton, examplesSelect]) control.disabled = running
}

// --- running -----------------------------------------------------------------------------------------------------------------
const stdinLines = (text: string): string[] => (text === "" ? [] : text.replace(/\r\n?/g, "\n").replace(/\n$/, "").split("\n"))

async function run(): Promise<void> {
  if (running) return
  const source = editor.getText()
  output.clear()
  editor.clearDiagnostics()
  setSummary("")
  if (source.length > limits.maxSourceChars) { output.showNotice("Source too large", `The source has ${source.length.toLocaleString("en-US")} characters; the limit is ${limits.maxSourceChars.toLocaleString("en-US")}.`); return }
  if (stdinInput.value.length > limits.maxStdinChars) { output.showNotice("Input too large", `Standard input has ${stdinInput.value.length.toLocaleString("en-US")} characters; the limit is ${limits.maxStdinChars.toLocaleString("en-US")}.`); return }
  running = true
  lastRun = {source}
  editor.setReadOnly(true)
  renderDocState()
  renderButtons()
  setSummary(runtime.status.phase === "ready" ? "Running…" : "Waiting for the runtime…")
  const outcome = await runtime.run(source, stdinLines(stdinInput.value), {onStart: () => setSummary("Running…"), onOutput: (text) => output.appendStdout(text)})
  running = false
  editor.setReadOnly(false)
  output.showOutcome(outcome)
  setSummary(summaryFor(outcome))
  if (outcome.status === "diagnostic" && outcome.diagnostic.position !== undefined) {
    const offset = codePointToUtf16(source, outcome.diagnostic.position)
    if (offset !== null) editor.showDiagnostic(offset, outcome.diagnostic.text.split("\n").at(-1) ?? outcome.diagnostic.name ?? "Error")
  }
  renderDocState()
  renderButtons()
}

runButton.addEventListener("click", () => void run())
stopButton.addEventListener("click", () => runtime.stop())
$("clear-output").addEventListener("click", () => { output.clear(); editor.clearDiagnostics(); setSummary("") })

// --- documents: new, open, download, examples --------------------------------------------------------------------------------
function download(): void {
  const blob = new Blob([doc.source], {type: "text/plain;charset=utf-8"})
  const url = URL.createObjectURL(blob)
  const link = document.createElement("a")
  link.href = url
  link.download = downloadName(doc.name)
  document.body.append(link)
  link.click()
  link.remove()
  setTimeout(() => URL.revokeObjectURL(url), 1000)
  doc.baseline = doc.source                            // what was just downloaded is the new saved state
  persistNow()
}

/** Returns true when it is fine to replace the current document (unmodified, or the user agreed). */
async function mayReplace(what: string): Promise<boolean> {
  if (!isModified(doc)) return true
  const choice = await confirmReplace(what)
  if (choice === "download") download()
  return choice !== "cancel"
}

function loadInto(next: StoredDocument): void {
  doc = next
  output.clear()
  setSummary("")
  stdinInput.value = doc.stdin
  if (doc.stdin) showStdin(true)
  editor.setText(doc.source)                           // resets undo history and diagnostics; also calls onChange
  renderExamples()
  persistNow()
  editor.focus()
}

newButton.addEventListener("click", async () => {
  if (await mayReplace("A new document")) loadInto({name: DEFAULT_NAME, source: "", baseline: "", stdin: "", exampleId: null})
})
// The menu's first option is the closed-state label and never changes the document: "Examples…" when the document is not from an
// example, otherwise the current example's name (hidden from the list, so the example itself stays pickable, which reloads it).
// The select's value is always that first option; picking an example never leaves it selected, so a cancelled replacement,
// New and Open all need no special handling beyond renderExamples().
examplesSelect.innerHTML = '<option value="">Examples…</option>' + examples.map((e) => `<option value="${e.id}">${e.title}</option>`).join("")
function renderExamples(): void {
  const label = examplesSelect.options[0]!, current = findExample(doc.exampleId)
  label.textContent = current ? current.title : "Examples…"
  label.hidden = current !== undefined
  examplesSelect.value = ""
}
renderExamples()
examplesSelect.addEventListener("change", async () => {
  const example = findExample(examplesSelect.value)
  renderExamples()
  if (example && await mayReplace(`The example “${example.title}”`)) loadInto({name: example.file, source: example.source, baseline: example.source, stdin: example.stdin ?? "", exampleId: example.id})
})
openButton.addEventListener("click", () => fileInput.click())
fileInput.addEventListener("change", async () => {
  const file = fileInput.files?.[0]
  fileInput.value = ""
  if (!file) return
  if (file.size > limits.maxSourceChars * 4) { await notify("File too large", `“${file.name}” is ${Math.round(file.size / 1024)} KB. The playground opens source files up to about ${Math.round(limits.maxSourceChars / 1000)} thousand characters.`); return }
  let text: string
  try { text = await file.text() } catch { await notify("Could not read the file", `“${file.name}” could not be read.`); return }
  if (text.length > limits.maxSourceChars) { await notify("File too large", `“${file.name}” has ${text.length.toLocaleString("en-US")} characters; the limit is ${limits.maxSourceChars.toLocaleString("en-US")}.`); return }
  if (text.includes("\u0000")) { await notify("Not a text file", `“${file.name}” looks like a binary file, not Burrito source.`); return }
  if (await mayReplace(`The file “${file.name}”`)) loadInto({name: file.name, source: text.replace(/\r\n?/g, "\n"), baseline: text.replace(/\r\n?/g, "\n"), stdin: "", exampleId: null})
})
downloadButton.addEventListener("click", download)

// --- standard input box, settings, layout, keyboard ---------------------------------------------------------------------------
function showStdin(open: boolean): void {
  stdinToggle.setAttribute("aria-expanded", String(open))
  stdinBody.hidden = !open
}
stdinToggle.addEventListener("click", () => {                       // only a click is a choice worth remembering
  const open = Boolean(stdinBody.hidden)
  showStdin(open)
  prefs = {...prefs, stdinOpen: open}
  savePrefs(prefs)
  if (open) stdinInput.focus()
})
showStdin(prefs.stdinOpen ?? true)                                  // never chosen: open by default

setupSettings({prefs, onChange(next) {
  prefs = next
  applyTheme()
  editor.setFontSize(prefs.fontSize)
  editor.setWrap(prefs.wrap)
  savePrefs(prefs)
}})
setupSplitter({workspace: $("workspace"), splitter: $("splitter"), editorPanel: $("editor-panel"), ratio: prefs.split, defaultRatio: 0.65,
  onChange(ratio) { prefs = {...prefs, split: ratio}; savePrefs(prefs) }})

document.addEventListener("keydown", (event) => {
  if (event.defaultPrevented || !(event.metaKey || event.ctrlKey) || event.altKey || event.shiftKey) return
  if (event.key === "Enter") { event.preventDefault(); void run() }
  else if (event.key === ".") { event.preventDefault(); runtime.stop() }
  else if (event.key.toLowerCase() === "s") { event.preventDefault(); download() }
  else if (event.key.toLowerCase() === "o" && !running) { event.preventDefault(); fileInput.click() }
})

const link = githubUrl()
if (link) { const a = $<HTMLAnchorElement>("github-link"); a.href = link; a.hidden = false }

renderDocState()
renderButtons()
persistNow()

// --- start the runtime in the background, after the interface is usable ------------------------------------------------------
const startRuntime = () => runtime.start()
const whenIdle = () => ("requestIdleCallback" in window ? window.requestIdleCallback(startRuntime, {timeout: 2000}) : setTimeout(startRuntime, 200))
if (document.readyState === "complete") whenIdle()
else addEventListener("load", whenIdle, {once: true})

// Test hook for the cross-browser checks. Present only in builds made with VITE_E2E=1 (see scripts/build-e2e.mjs); the production build has none.
if (import.meta.env.VITE_E2E) (window as unknown as {__playground: object}).__playground = {runtime, editor, get doc() { return doc }, get prefs() { return prefs }}

import {EditorView, EditorState, Compartment, proSetup} from "./pro-setup.js"
import {syntaxHighlighting, HighlightStyle, syntaxTree, ensureSyntaxTree, foldAll, foldable} from "@codemirror/language"
import {tags as t} from "@lezer/highlight"
import {setDiagnostics, forEachDiagnostic} from "@codemirror/lint"
import {hoverTooltip, keymap} from "@codemirror/view"
import {closeBracketsKeymap} from "@codemirror/autocomplete"
import {cursorCharRight, cursorCharLeft, deleteCharBackward, deleteCharForward, insertNewlineAndIndent, undo, redo} from "@codemirror/commands"
import {selectNextOccurrence} from "@codemirror/search"
import {burritoStream} from "./burrito-stream.js"
import {burritoLezer} from "./burrito-lezer.js"
import {indentationMarkers} from "@replit/codemirror-indentation-markers"
import {showMinimap} from "@replit/codemirror-minimap"
import {BUILTINS} from "./burrito-shared.js"

// Palette copied from the project's existing .vscode/settings.json ("Dark 2026" / "Light 2026") — reuse, not redesign.
const palettes = {
  dark:  {kw:"#FC5FA3", str:"#FC6A5D", num:"#D0A8FF", fn:"#A9B7FF", com:"#8B949E", op:"#D6D6D6", bg:"#1e1f22", fg:"#d6d6d6", gut:"#6b7078", sel:"#264f78", line:"#ffffff0d"},
  light: {kw:"#AD2E75", str:"#C33B2B", num:"#713DAA", fn:"#354DB0", com:"#687078", op:"#444444", bg:"#ffffff", fg:"#222222", gut:"#9aa0a6", sel:"#cfe2ff", line:"#00000008"},
}
const highlight = p => syntaxHighlighting(HighlightStyle.define([
  {tag: [t.keyword], color: p.kw}, {tag: [t.bool, t.atom], color: p.kw},
  {tag: [t.string], color: p.str}, {tag: [t.number, t.integer], color: p.num},
  {tag: t.function(t.variableName), color: p.fn}, {tag: t.standard(t.variableName), color: p.fn, fontWeight: "600"},
  {tag: [t.lineComment, t.comment], color: p.com, fontStyle: "italic"},
  {tag: [t.operator, t.separator, t.punctuation, t.bracket], color: p.op},
  {tag: t.invalid, color: "#ff5555", textDecoration: "underline wavy #ff5555"},
]))
const theme = (name) => {
  const p = palettes[name]
  return [EditorView.theme({
    "&": {color: p.fg, backgroundColor: p.bg, height: "100%", fontSize: "14px"},
    ".cm-content": {fontFamily: "ui-monospace, SFMono-Regular, Menlo, Consolas, monospace", caretColor: p.fg},
    ".cm-gutters": {backgroundColor: p.bg, color: p.gut, border: "none"},
    ".cm-activeLine, .cm-activeLineGutter": {backgroundColor: p.line},
    "&.cm-focused .cm-selectionBackground, .cm-selectionBackground, ::selection": {backgroundColor: p.sel + " !important"},
    ".cm-cursor": {borderLeftColor: p.fg},
  }, {dark: name == "dark"}), highlight(p)]
}

const themeC = new Compartment, fontC = new Compartment, wrapC = new Compartment, langC = new Compartment, roC = new Compartment
const builtinDocs = new Map(BUILTINS.map(n => [n, `Burrito built-in function: ${n}()`]))
const hover = hoverTooltip((view, pos) => {
  const {from, to, text} = view.state.doc.lineAt(pos)
  let s = pos, e = pos
  while (s > from && /[\p{L}\p{N}_]/u.test(text[s - from - 1])) s--
  while (e < to && /[\p{L}\p{N}_]/u.test(text[e - from])) e++
  const word = text.slice(s - from, e - from)
  if (!builtinDocs.has(word)) return null
  return {pos: s, end: e, above: true, create: () => { const d = document.createElement("div"); d.className = "tip"; d.textContent = builtinDocs.get(word); return {dom: d} }}
})

function make(parent, doc, {lang = "stream", extra = []} = {}) {
  return new EditorView({parent, doc, extensions: [
    proSetup, langC.of(lang == "lezer" ? burritoLezer() : burritoStream()), themeC.of(theme("dark")),
    fontC.of(EditorView.theme({".cm-content": {fontSize: "14px"}})), wrapC.of([]), roC.of([]), hover, ...extra]})
}
// position helpers: Burrito diagnostics are Python code-point offsets; CodeMirror uses UTF-16 offsets.
const cpToUtf16 = (text, cp) => { let i = 0, n = 0; for (const ch of text) { if (n == cp) break; i += ch.length; n++ } return i }

window.lab = {deleteCharForward, closeBracketsKeymap, EditorView, EditorState, Compartment, make, theme, themeC, fontC, wrapC, langC, roC, syntaxTree, ensureSyntaxTree, foldAll, foldable,
  setDiagnostics, forEachDiagnostic, cursorCharRight, cursorCharLeft, deleteCharBackward, deleteCharForward, insertNewlineAndIndent, undo, redo, selectNextOccurrence,
  indentationMarkers, showMinimap, burritoStream, burritoLezer, cpToUtf16, keymap}

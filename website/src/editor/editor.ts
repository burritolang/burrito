// Production editor: CodeMirror 6 configured for Burrito. Independent of the runtime and of the page layout.
import {EditorView, keymap, lineNumbers, highlightActiveLineGutter, highlightSpecialChars, drawSelection, dropCursor, rectangularSelection, crosshairCursor, highlightActiveLine} from "@codemirror/view"
import {Compartment, EditorState, Prec} from "@codemirror/state"
import {defaultKeymap, history, historyKeymap, indentWithTab} from "@codemirror/commands"
import {bracketMatching, foldGutter, foldKeymap, indentOnInput} from "@codemirror/language"
import {closeBrackets, closeBracketsKeymap} from "@codemirror/autocomplete"
import {highlightSelectionMatches, searchKeymap} from "@codemirror/search"
import {lintGutter, lintKeymap, setDiagnostics} from "@codemirror/lint"
import {burrito} from "./language.ts"
import {burritoHighlight, editorTheme} from "./theme.ts"
import {diagnosticRange, utf16ToCodePoint} from "./offsets.ts"

export interface EditorOptions {
  parent: HTMLElement
  doc: string
  fontSize: number
  wrap: boolean
  dark: boolean
  onChange(text: string): void
  /** 1-based line and 1-based column counted in code points (the unit Burrito's own diagnostics use). */
  onCursor(line: number, column: number): void
  onRun(): void
  onStop(): void
}

export interface Editor {
  view: EditorView
  getText(): string
  /** Replace the whole document and reset undo history (used for New, Open and Examples). */
  setText(text: string): void
  setDark(dark: boolean): void
  setFontSize(px: number): void
  setWrap(wrap: boolean): void
  setReadOnly(readOnly: boolean): void
  /** Underline [from, to) (UTF-16 offsets) with a message. */
  showDiagnostic(from: number, message: string): void
  clearDiagnostics(): void
  /** Move the cursor to a UTF-16 offset, scroll it into view and focus the editor. */
  reveal(offset: number): void
  focus(): void
}

export function createEditor(options: EditorOptions): Editor {
  const darkC = new Compartment(), fontC = new Compartment(), wrapC = new Compartment(), readOnlyC = new Compartment()
  let dark = options.dark, fontSize = options.fontSize, wrap = options.wrap, readOnly = false
  let hasDiagnostics = false

  const fontTheme = (px: number) => EditorView.theme({".cm-content, .cm-gutters": {fontSize: `max(${px}px, var(--editor-min-font, 0px))`}})   // touch screens raise the floor: see app.css
  const lockTheme = (locked: boolean) => [EditorState.readOnly.of(locked), EditorView.editable.of(!locked)]

  const makeState = (doc: string): EditorState => EditorState.create({doc, extensions: [
    lineNumbers(), highlightActiveLineGutter(), highlightSpecialChars(), history(), foldGutter(), drawSelection(), dropCursor(),
    EditorState.allowMultipleSelections.of(true), indentOnInput(), burritoHighlight, bracketMatching(), closeBrackets(),
    rectangularSelection(), crosshairCursor(), highlightActiveLine(), highlightSelectionMatches(), lintGutter(),
    burrito(), editorTheme,
    darkC.of(EditorView.darkTheme.of(dark)), fontC.of(fontTheme(fontSize)), wrapC.of(wrap ? EditorView.lineWrapping : []), readOnlyC.of(lockTheme(readOnly)),
    EditorView.contentAttributes.of({"aria-label": "Burrito source code", spellcheck: "false", autocapitalize: "off", autocorrect: "off"}),
    // Run / Stop must win over the default keymap, which binds Mod-Enter to "insert blank line".
    Prec.highest(keymap.of([
      {key: "Mod-Enter", run: () => { options.onRun(); return true }},
      {key: "Mod-.", run: () => { options.onStop(); return true }},
    ])),
    keymap.of([...closeBracketsKeymap, ...defaultKeymap, ...searchKeymap, ...historyKeymap, ...foldKeymap, ...lintKeymap, indentWithTab]),
    EditorView.updateListener.of((update) => {
      if (update.docChanged) options.onChange(update.state.doc.toString())
      if (update.docChanged || update.selectionSet) {
        const head = update.state.selection.main.head, line = update.state.doc.lineAt(head)
        options.onCursor(line.number, utf16ToCodePoint(line.text, head - line.from) + 1)
      }
    }),
  ]})

  const view = new EditorView({parent: options.parent, state: makeState(options.doc)})
  const initial = view.state.doc.lineAt(view.state.selection.main.head)
  options.onCursor(initial.number, 1)

  return {
    view,
    getText: () => view.state.doc.toString(),
    setText(text) { hasDiagnostics = false; view.setState(makeState(text)); options.onChange(text); options.onCursor(1, 1) },
    setDark(next) { dark = next; view.dispatch({effects: darkC.reconfigure(EditorView.darkTheme.of(dark))}) },
    setFontSize(px) { fontSize = px; view.dispatch({effects: fontC.reconfigure(fontTheme(px))}) },
    setWrap(next) { wrap = next; view.dispatch({effects: wrapC.reconfigure(wrap ? EditorView.lineWrapping : [])}) },
    setReadOnly(next) { readOnly = next; view.dispatch({effects: readOnlyC.reconfigure(lockTheme(readOnly))}) },
    showDiagnostic(from, message) {
      const range = diagnosticRange(view.state.doc.toString(), from)
      hasDiagnostics = true
      view.dispatch(setDiagnostics(view.state, [{from: range.from, to: range.to, severity: "error", message}]))
    },
    clearDiagnostics() { if (hasDiagnostics) { hasDiagnostics = false; view.dispatch(setDiagnostics(view.state, [])) } },
    reveal(offset) {
      const at = Math.max(0, Math.min(offset, view.state.doc.length))
      view.dispatch({selection: {anchor: at}, effects: EditorView.scrollIntoView(at, {y: "center"})})
      view.focus()
    },
    focus: () => view.focus(),
  }
}

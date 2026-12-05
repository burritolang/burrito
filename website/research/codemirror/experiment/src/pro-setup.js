// "Playground" setup assembled from individual packages (no basicSetup), roughly what a professional editor needs.
import {EditorView, keymap, lineNumbers, highlightActiveLineGutter, drawSelection, highlightActiveLine, highlightSpecialChars, rectangularSelection, crosshairCursor, dropCursor} from "@codemirror/view"
import {EditorState, Compartment} from "@codemirror/state"
import {history, defaultKeymap, historyKeymap, indentWithTab} from "@codemirror/commands"
import {indentOnInput, bracketMatching, foldGutter, foldKeymap, syntaxHighlighting, defaultHighlightStyle, indentUnit} from "@codemirror/language"
import {closeBrackets, closeBracketsKeymap, autocompletion, completionKeymap} from "@codemirror/autocomplete"
import {highlightSelectionMatches, searchKeymap} from "@codemirror/search"
import {lintKeymap, lintGutter} from "@codemirror/lint"
export const proSetup = [
  lineNumbers(), highlightActiveLineGutter(), highlightSpecialChars(), history(), foldGutter(), drawSelection(), dropCursor(),
  EditorState.allowMultipleSelections.of(true), indentOnInput(), syntaxHighlighting(defaultHighlightStyle, {fallback: true}),
  bracketMatching(), closeBrackets(), autocompletion(), rectangularSelection(), crosshairCursor(), highlightActiveLine(),
  highlightSelectionMatches(), EditorView.lineWrapping, lintGutter(),
  keymap.of([...closeBracketsKeymap, ...defaultKeymap, ...searchKeymap, ...historyKeymap, ...foldKeymap, ...completionKeymap, ...lintKeymap, indentWithTab]),
]
export {EditorView, EditorState, Compartment}

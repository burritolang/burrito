// Editor theme driven by CSS variables (src/styles/theme.css), so light/dark switching is a CSS change. Syntax colours reuse the
// palette already defined for Burrito in .vscode/settings.json ("Dark 2026" / "Light 2026").
import {EditorView} from "@codemirror/view"
import {HighlightStyle, syntaxHighlighting} from "@codemirror/language"
import {tags as t} from "@lezer/highlight"

export const burritoHighlight = syntaxHighlighting(HighlightStyle.define([
  {tag: [t.keyword, t.bool, t.atom], color: "var(--syn-keyword)"},
  {tag: t.string, color: "var(--syn-string)"},
  {tag: [t.number, t.integer], color: "var(--syn-number)"},
  {tag: t.function(t.variableName), color: "var(--syn-function)"},
  {tag: t.standard(t.variableName), color: "var(--syn-function)", fontWeight: "600"},
  {tag: [t.lineComment, t.comment], color: "var(--syn-comment)", fontStyle: "italic"},
  {tag: [t.operator, t.separator, t.punctuation, t.bracket], color: "var(--syn-operator)"},
  {tag: t.invalid, color: "var(--danger)", textDecoration: "underline wavy var(--danger)"},
]))

export const editorTheme = EditorView.theme({
  "&": {height: "100%", color: "var(--text)", backgroundColor: "var(--editor-bg)"},
  "&.cm-focused": {outline: "none"},
  ".cm-scroller": {fontFamily: "var(--font-mono)", lineHeight: "1.55", overflow: "auto"},
  ".cm-content": {caretColor: "var(--text)", padding: "10px 0"},
  ".cm-line": {padding: "0 12px 0 6px"},
  ".cm-gutters": {backgroundColor: "var(--editor-bg)", color: "var(--gutter-text)", border: "none"},
  ".cm-lineNumbers .cm-gutterElement": {padding: "0 8px 0 12px", minWidth: "2.2em"},
  ".cm-activeLine": {backgroundColor: "var(--active-line)"},
  ".cm-activeLineGutter": {backgroundColor: "var(--active-line)", color: "var(--text)"},
  ".cm-cursor, .cm-dropCursor": {borderLeftColor: "var(--text)", borderLeftWidth: "2px"},
  "&.cm-focused > .cm-scroller > .cm-selectionLayer .cm-selectionBackground, .cm-selectionBackground, .cm-content ::selection": {backgroundColor: "var(--selection)"},
  ".cm-selectionMatch": {backgroundColor: "var(--selection-match)"},
  ".cm-matchingBracket, &.cm-focused .cm-matchingBracket": {backgroundColor: "var(--bracket-match)", outline: "1px solid var(--bracket-match-outline)"},
  ".cm-nonmatchingBracket, &.cm-focused .cm-nonmatchingBracket": {color: "var(--danger)"},
  ".cm-foldPlaceholder": {backgroundColor: "var(--surface-2)", border: "1px solid var(--border)", color: "var(--text-muted)", padding: "0 6px", borderRadius: "3px"},
  ".cm-panels": {backgroundColor: "var(--surface)", color: "var(--text)", fontFamily: "var(--font-ui)"},
  ".cm-panels.cm-panels-top": {borderBottom: "1px solid var(--border)"},
  ".cm-panels input, .cm-panels button, .cm-panels label": {fontFamily: "var(--font-ui)", fontSize: "12px"},
  ".cm-panels input[type=text]": {backgroundColor: "var(--editor-bg)", color: "var(--text)", border: "1px solid var(--border-strong)", borderRadius: "4px", padding: "3px 6px"},
  ".cm-panels button": {backgroundColor: "var(--surface-2)", color: "var(--text)", border: "1px solid var(--border-strong)", borderRadius: "4px", padding: "2px 8px", backgroundImage: "none"},
  ".cm-panels button:hover": {backgroundColor: "var(--hover)"},
  ".cm-panels .cm-textfield:focus, .cm-panels button:focus-visible": {outline: "2px solid var(--focus)", outlineOffset: "1px"},
  ".cm-searchMatch": {backgroundColor: "var(--search-match)"},
  ".cm-searchMatch.cm-searchMatch-selected": {backgroundColor: "var(--search-match-selected)"},
  ".cm-tooltip": {backgroundColor: "var(--surface)", color: "var(--text)", border: "1px solid var(--border-strong)", borderRadius: "4px"},
  ".cm-diagnostic": {fontFamily: "var(--font-ui)", fontSize: "12px"},
  ".cm-lintRange-error": {backgroundImage: "none", textDecoration: "underline wavy var(--danger)", textUnderlineOffset: "3px"},
  ".cm-gutter-lint .cm-gutterElement": {padding: "0 2px"},
  ".cm-gutter-lint .cm-lint-marker-error": {content: "none"},
})

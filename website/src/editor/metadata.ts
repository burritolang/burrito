// Language metadata generated at build time from Burrito itself (scripts/export_language_metadata.py via scripts/build-assets.mjs):
// lexer.KEYWORDS, lexer.BOOLEANS and stdlib.registry.get_functions(). Nothing is listed by hand in the website.
import metadata from "../generated/language-metadata.json" with {type: "json"}

export const KEYWORDS: readonly string[] = metadata.keywords
export const ATOMS: readonly string[] = metadata.atoms
export const BUILTINS: readonly string[] = metadata.builtins

/** Strip a trailing // comment while respecting string literals (Burrito strings have no escapes). */
export const stripComment = (line: string): string =>
  line.replace(/^((?:[^'"\/]|"[^"]*"|'[^']*'|\/(?!\/))*)\/\/.*$/, "$1")

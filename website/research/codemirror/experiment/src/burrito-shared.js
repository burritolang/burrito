// Generated at build time by tools/export_language_metadata.py from Burrito itself
// (stdlib.registry.get_functions(), lexer.KEYWORDS, lexer.BOOLEANS). Nothing is listed by hand.
import metadata from "./burrito-metadata.json" with {type: "json"}
export const KEYWORDS = metadata.keywords
export const ATOMS = metadata.atoms
export const BUILTINS = metadata.builtins

// Strip a trailing // comment while respecting string literals (Burrito strings have no escapes).
export const stripComment = line =>
  line.replace(/^((?:[^'"\/]|"[^"]*"|'[^']*'|\/(?!\/))*)\/\/.*$/, "$1")

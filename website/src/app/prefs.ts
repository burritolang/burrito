// Appearance and editor preferences, stored locally. Values read back are validated; anything odd falls back to the default.
import {readJson, writeJson} from "./storage.ts"

export type ThemeChoice = "system" | "light" | "dark"
export interface Prefs {
  theme: ThemeChoice
  fontSize: number
  wrap: boolean
  /** Share of the workspace given to the editor, 0.25..0.8. */
  split: number
  /** The user's own choice for the Standard Input panel; null = never chosen, so the panel follows its default (open). */
  stdinOpen: boolean | null
}
/** Stored preferences written before this version recorded `stdinOpen` only when the user chose it, so their value is
 *  indistinguishable from the old default and is ignored. */
const STORED_VERSION = 2
export const PREFS_KEY = "burrito.playground.prefs"
export const FONT_MIN = 11, FONT_MAX = 24
export const SPLIT_MIN = 0.25, SPLIT_MAX = 0.8
export const defaultPrefs: Prefs = {theme: "system", fontSize: 14, wrap: false, split: 0.65, stdinOpen: null}

const clamp = (value: number, min: number, max: number) => Math.min(max, Math.max(min, value))

export function sanitizePrefs(raw: unknown): Prefs {
  const r = (typeof raw === "object" && raw !== null ? raw : {}) as Record<string, unknown>
  return {
    theme: r.theme === "light" || r.theme === "dark" || r.theme === "system" ? r.theme : defaultPrefs.theme,
    fontSize: typeof r.fontSize === "number" && Number.isFinite(r.fontSize) ? clamp(Math.round(r.fontSize), FONT_MIN, FONT_MAX) : defaultPrefs.fontSize,
    wrap: typeof r.wrap === "boolean" ? r.wrap : defaultPrefs.wrap,
    split: typeof r.split === "number" && Number.isFinite(r.split) ? clamp(r.split, SPLIT_MIN, SPLIT_MAX) : defaultPrefs.split,
    stdinOpen: r.v === STORED_VERSION && typeof r.stdinOpen === "boolean" ? r.stdinOpen : null,
  }
}

export const loadPrefs = (): Prefs => sanitizePrefs(readJson(PREFS_KEY))
export const savePrefs = (prefs: Prefs): boolean => writeJson(PREFS_KEY, {...prefs, v: STORED_VERSION})
export {clamp}

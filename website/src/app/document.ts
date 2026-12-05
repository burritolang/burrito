// The single active document: source, file name, standard input, and the baseline used to tell whether it has unsaved changes.
// Persisted locally so a refresh restores the most recent work.
import {readJson, writeJson} from "./storage.ts"

export interface StoredDocument {
  name: string
  source: string
  /** The text this document had when it was created, opened, loaded from an example, or last downloaded. */
  baseline: string
  stdin: string
  /** The example this document came from, kept while it is edited, so the Examples menu can keep showing its name. null for new and opened documents. */
  exampleId: string | null
}
export const DOCUMENT_KEY = "burrito.playground.document"
export const DEFAULT_NAME = "untitled.brt"

export const isModified = (doc: Pick<StoredDocument, "source" | "baseline">): boolean => doc.source !== doc.baseline

/** A file name that is safe to offer for download and always ends in .brt. */
export function downloadName(name: string): string {
  const cleaned = name.replace(/[\\/:*?"<>|\u0000-\u001f]+/g, "_").trim().replace(/^\.+/, "")
  const base = cleaned.replace(/\.brt$/i, "")
  return `${base || "untitled"}.brt`
}

/** Validate a stored document. Returns null if it is unusable (wrong shape, or larger than the allowed source/stdin size). */
export function sanitizeDocument(raw: unknown, limits: {maxSourceChars: number; maxStdinChars: number}): StoredDocument | null {
  if (typeof raw !== "object" || raw === null) return null
  const r = raw as Record<string, unknown>
  if (typeof r.source !== "string" || r.source.length > limits.maxSourceChars) return null
  const stdin = typeof r.stdin === "string" && r.stdin.length <= limits.maxStdinChars ? r.stdin : ""
  const name = typeof r.name === "string" && r.name.trim() && r.name.length <= 200 ? r.name : DEFAULT_NAME
  const baseline = typeof r.baseline === "string" && r.baseline.length <= limits.maxSourceChars ? r.baseline : r.source
  const exampleId = typeof r.exampleId === "string" && r.exampleId.length > 0 && r.exampleId.length <= 64 ? r.exampleId : null
  return {name, source: r.source, baseline, stdin, exampleId}
}

export const loadDocument = (limits: {maxSourceChars: number; maxStdinChars: number}): StoredDocument | null => sanitizeDocument(readJson(DOCUMENT_KEY), limits)
export const saveDocument = (doc: StoredDocument): boolean => writeJson(DOCUMENT_KEY, doc)

// localStorage access that never throws: private browsing, disabled storage and quota errors all degrade to "not saved".
const available = (): Storage | null => { try { return globalThis.localStorage ?? null } catch { return null } }

export function readJson(key: string): unknown {
  try { const raw = available()?.getItem(key); return raw == null ? null : JSON.parse(raw) } catch { return null }
}

/** Returns false when the value could not be stored. */
export function writeJson(key: string, value: unknown): boolean {
  try { const store = available(); if (!store) return false; store.setItem(key, JSON.stringify(value)); return true } catch { return false }
}

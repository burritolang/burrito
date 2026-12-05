/// <reference types="vite/client" />
interface ImportMetaEnv {
  /** Repository URL for the header link. Left unset on purpose until a real repository exists. */
  readonly VITE_GITHUB_URL?: string
  readonly VITE_EXECUTION_TIMEOUT_MS?: string
  readonly VITE_MAX_OUTPUT_CHARS?: string
  readonly VITE_MAX_SOURCE_CHARS?: string
  readonly VITE_MAX_STDIN_CHARS?: string
  readonly VITE_E2E?: string
  readonly VITE_MAX_WASM_MEMORY_MB?: string
  readonly VITE_RECYCLE_HEAP_MB?: string
}

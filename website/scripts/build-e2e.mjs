// Builds a copy of the site with the inspection hook (window.__playground) for the browser tests: dist-e2e/ (not shipped).
// Everything else is identical to `npm run build`. Usage: node scripts/build-e2e.mjs
import {spawnSync} from "node:child_process"
const result = spawnSync("npx", ["vite", "build", "--outDir", "dist-e2e", "--emptyOutDir"], {stdio: "inherit", env: {...process.env, VITE_E2E: "1"}})
process.exit(result.status ?? 1)

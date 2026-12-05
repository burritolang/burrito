import {defineConfig} from "vite"

// Relative base: the built site works from any path on a static host (domain still undecided).
export default defineConfig({
  base: "./",
  build: {target: "es2022", sourcemap: false, chunkSizeWarningLimit: 600},
  worker: {format: "es"},
  server: {watch: {ignored: ["**/research/**", "**/public/runtime/**", "**/.cache/**", "**/dist-e2e/**"]}},
})

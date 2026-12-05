// Tiny static server for the browser checks: serves a built site directory plus the harness under /__selftest/, and collects
// the harness report at POST /__report (so a browser nobody can script, such as Safari, can still deliver results).
import {createServer} from "node:http"
import {readFile, stat} from "node:fs/promises"
import {dirname, extname, join, normalize} from "node:path"
import {fileURLToPath} from "node:url"

const here = dirname(fileURLToPath(import.meta.url))
const types = {".html": "text/html; charset=utf-8", ".js": "text/javascript; charset=utf-8", ".mjs": "text/javascript; charset=utf-8", ".css": "text/css; charset=utf-8",
  ".json": "application/json", ".wasm": "application/wasm", ".zip": "application/zip", ".whl": "application/zip", ".svg": "image/svg+xml"}

export function startServer({root, port = 0}) {
  let latest = null
  const server = createServer(async (req, res) => {
    try {
      const url = new URL(req.url, "http://x")
      if (req.method === "POST" && url.pathname === "/__report") {
        let body = ""
        for await (const chunk of req) body += chunk
        latest = JSON.parse(body)
        res.writeHead(204).end()
        return
      }
      if (url.pathname === "/__results") { res.writeHead(200, {"content-type": "application/json"}).end(JSON.stringify(latest)); return }
      const base = url.pathname.startsWith("/__selftest/") ? here : root
      const rel = url.pathname.startsWith("/__selftest/") ? url.pathname.slice("/__selftest/".length) : url.pathname
      let file = normalize(join(base, decodeURIComponent(rel)))
      if (!file.startsWith(base)) { res.writeHead(403).end(); return }
      if ((await stat(file).catch(() => null))?.isDirectory()) file = join(file, "index.html")
      const data = await readFile(file)
      res.writeHead(200, {"content-type": types[extname(file)] ?? "application/octet-stream", "cache-control": "no-store"}).end(data)
    } catch {
      if (process.env.E2E_LOG) console.log("404", req.url)
      res.writeHead(404).end("not found")
    }
  })
  return new Promise((resolve) => server.listen(port, "127.0.0.1", () => resolve({
    port: server.address().port, results: () => latest, clear: () => { latest = null }, close: () => new Promise((r) => server.close(r)),
  })))
}

if (import.meta.url === `file://${process.argv[1]}`) {      // node tests/e2e/server.mjs <dir> <port>
  const s = await startServer({root: join(process.cwd(), process.argv[2] ?? "dist-e2e"), port: Number(process.argv[3] ?? 4180)})
  console.log(`serving on http://127.0.0.1:${s.port}/  (harness: /__selftest/harness.html)`)
}

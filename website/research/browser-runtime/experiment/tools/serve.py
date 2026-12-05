"""Static test server: python3 serve.py <port> [--coi]
--coi adds COOP/COEP so SharedArrayBuffer is available (needed only for the interrupt-buffer comparison)."""
import http.server, sys, functools, os

port = int(sys.argv[1]); coi = "--coi" in sys.argv
class Handler(http.server.SimpleHTTPRequestHandler):
    extensions_map = {**http.server.SimpleHTTPRequestHandler.extensions_map, ".wasm": "application/wasm", ".mjs": "text/javascript", ".js": "text/javascript"}
    def end_headers(self):
        self.send_header("Cache-Control", "public, max-age=3600")
        if coi:
            self.send_header("Cross-Origin-Opener-Policy", "same-origin")
            self.send_header("Cross-Origin-Embedder-Policy", "require-corp")
        super().end_headers()
    def log_message(self, *a): pass
os.chdir(os.path.join(os.path.dirname(os.path.abspath(__file__)), ".."))
http.server.ThreadingHTTPServer(("127.0.0.1", port), Handler).serve_forever()

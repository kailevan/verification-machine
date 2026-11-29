# Local server that never lets the browser keep old copies of the files.
# Run from this folder:  python3 _serve.py   then open http://localhost:8123
import http.server, socketserver

class NoCache(http.server.SimpleHTTPRequestHandler):
    def end_headers(self):
        self.send_header("Cache-Control", "no-store")
        super().end_headers()

socketserver.TCPServer.allow_reuse_address = True
with socketserver.TCPServer(("", 8123), NoCache) as httpd:
    print("serving on http://localhost:8123")
    httpd.serve_forever()

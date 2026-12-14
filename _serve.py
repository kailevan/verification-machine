# Local server for the machine. Run from this folder:  python3 _serve.py   then open http://localhost:8123
# 1. serves the site and never lets the browser keep old copies of the files
# 2. POST /print  -> turns the receipt into ESC/POS printer commands and sends them raw to the
#    thermal printer (macOS's own driver for it is wrong, so normal printing can't be used).
#    Every receipt is also saved as prints/last.bin, so it can be tested without the printer.
import base64, http.server, json, os, socketserver, subprocess, unicodedata

PRINTER = os.environ.get("VM_PRINTER", "STMicroelectronics_POS80_Printer_USB")
HERE = os.path.dirname(os.path.abspath(__file__))
ESC, GS = b"\x1b", b"\x1d"

def ascii_only(s):
    # the printer only knows plain ASCII: é -> e, quotes and dashes straightened, the rest dropped
    s = s.replace("…", "...").replace("‘", "'").replace("’", "'").replace("“", '"').replace("”", '"').replace("–", "-").replace("—", "-")
    return unicodedata.normalize("NFKD", s).encode("ascii", "ignore")

def escpos(blocks):
    out = bytearray(ESC + b"@")                                  # reset
    for b in blocks:
        if "img" in b:                                          # 1-bit raster, already dithered by the page
            w, h = int(b["img"]["w"]), int(b["img"]["h"])
            bits = base64.b64decode(b["img"]["bits"])
            out += ESC + b"a\x01"                               # centre
            rb = w // 8
            for y in range(0, h, 24):                           # in thin strips (24 rows): the printer garbled the first big strip (8 Dec)
                n = min(24, h - y)
                out += GS + b"v0\x00" + bytes([rb & 255, rb >> 8, n & 255, n >> 8]) + bits[y * rb:(y + n) * rb]
            out += b"\n" + ESC + b"a\x00"
        else:
            out += ESC + b"a" + (b"\x01" if b.get("c") else b"\x00")
            if b.get("b"): out += ESC + b"E\x01"
            out += ascii_only(b.get("t", "")) + b"\n"
            if b.get("b"): out += ESC + b"E\x00"
    out += ESC + b"a\x00" + ESC + b"d\x08" + GS + b"V\x01"     # feed past the blade, cut
    return bytes(out)

def printer_ready():
    r = subprocess.run(["lpstat", "-p", PRINTER], capture_output=True, text=True)
    return r.returncode == 0

class Handler(http.server.SimpleHTTPRequestHandler):
    def end_headers(self):
        self.send_header("Cache-Control", "no-store")
        super().end_headers()

    def reply(self, code, msg):
        body = json.dumps(msg).encode()
        self.send_response(code)
        self.send_header("Content-Type", "application/json")
        self.send_header("Content-Length", str(len(body)))
        self.end_headers()
        self.wfile.write(body)

    def do_POST(self):
        if self.path != "/print":
            return self.reply(404, {"ok": False})
        try:
            data = json.loads(self.rfile.read(int(self.headers.get("Content-Length", 0))))
            raw = escpos(data["blocks"])
        except Exception as e:
            return self.reply(400, {"ok": False, "error": str(e)})
        os.makedirs(os.path.join(HERE, "prints"), exist_ok=True)
        path = os.path.join(HERE, "prints", "last.bin")
        with open(path, "wb") as f: f.write(raw)
        if not printer_ready():
            print(f"print: printer '{PRINTER}' not found, receipt saved to prints/last.bin")
            return self.reply(503, {"ok": False, "error": "printer not found", "saved": path})
        r = subprocess.run(["lp", "-d", PRINTER, "-o", "raw", path], capture_output=True, text=True)
        print("print:", (r.stdout or r.stderr).strip())
        self.reply(200 if r.returncode == 0 else 500, {"ok": r.returncode == 0, "lp": (r.stdout or r.stderr).strip()})

    def log_message(self, fmt, *args):
        pass                                                    # keep the terminal quiet

class Server(socketserver.ThreadingMixIn, socketserver.TCPServer):
    allow_reuse_address = True
    daemon_threads = True

PORT = int(os.environ.get("VM_PORT", "8123"))
with Server(("", PORT), Handler) as httpd:
    print(f"serving on http://localhost:{PORT}  (printer:", PRINTER + ("" if printer_ready() else " - NOT CONNECTED") + ")")
    httpd.serve_forever()

#!/usr/bin/env python3
"""
Paycheck Planner - local server.

Runs entirely on your computer:
  * serves the dashboard at http://127.0.0.1:8765
  * stores your data in ./data/budget.json (with a backup of the previous save)
  * talks to a local AI model through Ollama (http://localhost:11434), if installed

Only the Python standard library is used, so there is nothing to pip install.
Usage:  python3 server.py [--port 8765] [--no-browser] [--lan]

--lan  also lets your phone (on the same Wi-Fi) open the app. Other devices must enter a
       6-character access code, shown in the terminal and saved in ./data/access_code.txt.
"""
import argparse
import hmac
import secrets
import socket
import time
from http.cookies import SimpleCookie
import json
import os
import shutil
import sys
import threading
import urllib.error
import urllib.request
import webbrowser
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer

ROOT = os.path.dirname(os.path.abspath(__file__))
STATIC = os.path.join(ROOT, "static")
DATA_DIR = os.path.join(ROOT, "data")
DATA_FILE = os.path.join(DATA_DIR, "budget.json")
MAX_BODY = 5 * 1024 * 1024
CODE_FILE = os.path.join(DATA_DIR, "access_code.txt")
ACCESS_CODE = None          # set in --lan mode
FAILED = {}                 # ip -> (count, first_failure_time)

LOGIN_PAGE = """<!DOCTYPE html><html lang="en"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1"><title>Paycheck Planner</title>
<meta name="apple-mobile-web-app-capable" content="yes"><link rel="apple-touch-icon" href="/icon-180.png">
<style>body{font:16px system-ui,-apple-system,sans-serif;display:grid;place-items:center;min-height:90vh;margin:0;background:#f6f6f4;color:#191919}
@media(prefers-color-scheme:dark){body{background:#121212;color:#efefef}input{background:#191919;color:#efefef}}
form{display:flex;flex-direction:column;gap:12px;width:min(320px,85vw)}h1{font-size:20px;margin:0}
input{font:inherit;font-size:22px;letter-spacing:.2em;text-transform:uppercase;padding:10px;border:1px solid #bbb;border-radius:10px;text-align:center}
button{font:inherit;padding:12px;border:0;border-radius:10px;background:#1b64be;color:#fff}p{color:#888;font-size:14px;margin:0}</style></head>
<body><form method="post" action="/login"><h1>Paycheck Planner</h1><p>Enter the access code shown on your computer.</p>
<input name="code" autocomplete="one-time-code" autocapitalize="characters" maxlength="12" autofocus required>
<button>Open</button><p>__MSG__</p></form></body></html>"""


def load_or_create_code():
    os.makedirs(DATA_DIR, exist_ok=True)
    if os.path.exists(CODE_FILE):
        code = open(CODE_FILE, encoding="utf-8").read().strip()
        if code:
            return code
    alphabet = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789"  # no 0/O/1/I
    code = "".join(secrets.choice(alphabet) for _ in range(6))
    with open(CODE_FILE, "w", encoding="utf-8") as f:
        f.write(code)
    return code


def lan_ip():
    try:
        with socket.socket(socket.AF_INET, socket.SOCK_DGRAM) as s:
            s.connect(("10.255.255.255", 1))  # no packet is sent; just picks the outgoing interface
            return s.getsockname()[0]
    except OSError:
        return "your-computer-ip"

SYSTEM_PROMPT = """You are a careful personal-finance assistant running locally on the user's computer.
You are given the user's budget plan: income, bills, savings/investing goals, and an optimized
allocation per pay period computed by a deterministic planner. Rules:
- Use ONLY the numbers in the plan. Do not invent amounts. If something is not in the plan, say so.
- Do arithmetic step by step and double-check it.
- Be concise and practical: short paragraphs or bullet points, with concrete dollar amounts and dates.
- Explain trade-offs (e.g. saving more vs. spending money per week) rather than lecturing.
- You are not a licensed financial advisor; for investment product choices, give general guidance only."""


def ollama_request(base, path, payload=None, timeout=600):
    url = base.rstrip("/") + path
    data = json.dumps(payload).encode() if payload is not None else None
    req = urllib.request.Request(url, data=data, headers={"Content-Type": "application/json"},
                                 method="POST" if data else "GET")
    with urllib.request.urlopen(req, timeout=timeout) as r:
        return json.loads(r.read().decode())


class Handler(SimpleHTTPRequestHandler):
    def __init__(self, *a, **kw):
        super().__init__(*a, directory=STATIC, **kw)

    def log_message(self, fmt, *args):  # keep the console quiet except for errors
        if args and str(args[1]).startswith(("4", "5")):
            super().log_message(fmt, *args)

    def end_headers(self):
        self.send_header("Cache-Control", "no-store")
        super().end_headers()

    # ---- helpers ----
    def send_json(self, obj, status=200):
        body = json.dumps(obj).encode()
        self.send_response(status)
        self.send_header("Content-Type", "application/json")
        self.send_header("Content-Length", str(len(body)))
        self.end_headers()
        self.wfile.write(body)

    def read_json(self):
        n = int(self.headers.get("Content-Length") or 0)
        if n > MAX_BODY:
            raise ValueError("Request too large")
        return json.loads(self.rfile.read(n).decode() or "{}")

    def same_origin(self):
        # Block other websites open in your browser from writing to this server.
        origin = self.headers.get("Origin")
        host = self.headers.get("Host", "")
        return origin is None or origin in (f"http://{host}",)

    # ---- access control for --lan mode ----
    def authorized(self):
        if ACCESS_CODE is None or self.client_address[0] in ("127.0.0.1", "::1"):
            return True
        c = SimpleCookie(self.headers.get("Cookie", ""))
        return "pp_key" in c and hmac.compare_digest(c["pp_key"].value, ACCESS_CODE)

    def send_login(self, msg="", status=200):
        body = LOGIN_PAGE.replace("__MSG__", msg).encode()
        self.send_response(status)
        self.send_header("Content-Type", "text/html; charset=utf-8")
        self.send_header("Content-Length", str(len(body)))
        self.end_headers()
        self.wfile.write(body)

    def handle_login(self):
        ip = self.client_address[0]
        n, t0 = FAILED.get(ip, (0, time.time()))
        if time.time() - t0 > 900:
            n, t0 = 0, time.time()
        if n >= 10:
            return self.send_login("Too many wrong codes. Try again in 15 minutes.", 429)
        from urllib.parse import parse_qs
        length = min(int(self.headers.get("Content-Length") or 0), 1000)
        code = parse_qs(self.rfile.read(length).decode()).get("code", [""])[0].strip().upper()
        if hmac.compare_digest(code, ACCESS_CODE):
            FAILED.pop(ip, None)
            self.send_response(303)
            self.send_header("Set-Cookie", f"pp_key={ACCESS_CODE}; Max-Age=31536000; Path=/; HttpOnly; SameSite=Strict")
            self.send_header("Location", "/")
            self.end_headers()
            return
        FAILED[ip] = (n + 1, t0)
        time.sleep(1)
        return self.send_login("Wrong code, try again.", 401)

    # ---- routes ----
    def do_GET(self):
        if not self.authorized():
            if self.path.startswith(("/icon-", "/manifest")):
                return super().do_GET()
            if self.path.startswith("/api/"):
                return self.send_json({"error": "Not signed in"}, 401)
            return self.send_login()
        if self.path == "/api/info":
            local = self.client_address[0] in ("127.0.0.1", "::1")
            info = {"lan": ACCESS_CODE is not None}
            if ACCESS_CODE is not None and local:
                info.update(url=f"http://{lan_ip()}:{self.server.server_address[1]}", code=ACCESS_CODE)
            return self.send_json(info)
        if self.path == "/api/data":
            if os.path.exists(DATA_FILE):
                with open(DATA_FILE, encoding="utf-8") as f:
                    return self.send_json({"data": json.load(f)})
            return self.send_json({"data": None})
        if self.path.startswith("/api/ai/status"):
            from urllib.parse import parse_qs, urlparse
            base = parse_qs(urlparse(self.path).query).get("url", ["http://localhost:11434"])[0]
            try:
                tags = ollama_request(base, "/api/tags", timeout=4)
                return self.send_json({"ok": True, "models": [m["name"] for m in tags.get("models", [])]})
            except Exception as e:  # noqa: BLE001
                return self.send_json({"ok": False, "error": str(e)})
        return super().do_GET()

    def do_POST(self):
        if ACCESS_CODE is not None and self.path == "/login":
            return self.handle_login()
        if not self.authorized():
            return self.send_json({"error": "Not signed in"}, 401)
        if not self.same_origin():
            return self.send_json({"error": "Cross-origin request refused"}, 403)
        try:
            body = self.read_json()
        except Exception as e:  # noqa: BLE001
            return self.send_json({"error": f"Bad request: {e}"}, 400)

        if self.path == "/api/data":
            os.makedirs(DATA_DIR, exist_ok=True)
            if os.path.exists(DATA_FILE):
                shutil.copyfile(DATA_FILE, DATA_FILE + ".bak")
            tmp = DATA_FILE + ".tmp"
            with open(tmp, "w", encoding="utf-8") as f:
                json.dump(body.get("data"), f, indent=2)
            os.replace(tmp, DATA_FILE)
            return self.send_json({"ok": True})

        if self.path == "/api/ai":
            base = body.get("url") or "http://localhost:11434"
            model = body.get("model") or "llama3.2"
            messages = [{"role": "system", "content": SYSTEM_PROMPT},
                        {"role": "system", "content": "CURRENT PLAN:\n" + str(body.get("context", ""))[:60000]}]
            for m in body.get("history", [])[-10:]:
                if m.get("role") in ("user", "assistant"):
                    messages.append({"role": m["role"], "content": str(m.get("content", ""))})
            messages.append({"role": "user", "content": str(body.get("question", ""))})
            try:
                res = ollama_request(base, "/api/chat", {
                    "model": model, "messages": messages, "stream": False,
                    "options": {"temperature": 0.2, "num_ctx": 8192},
                })
                return self.send_json({"answer": res.get("message", {}).get("content", "")})
            except urllib.error.HTTPError as e:
                detail = e.read().decode(errors="replace")
                hint = f" Try: ollama pull {model}" if e.code == 404 else ""
                return self.send_json({"error": f"Ollama error {e.code}: {detail}.{hint}"}, 502)
            except Exception as e:  # noqa: BLE001
                return self.send_json({"error": f"Could not reach Ollama at {base} ({e}). "
                                                "Is Ollama installed and running?"}, 502)

        return self.send_json({"error": "Not found"}, 404)


def main():
    ap = argparse.ArgumentParser(description="Paycheck Planner local server")
    ap.add_argument("--port", type=int, default=8765)
    ap.add_argument("--no-browser", action="store_true")
    ap.add_argument("--lan", action="store_true", help="allow your phone on the same Wi-Fi to connect (access code required)")
    args = ap.parse_args()
    global ACCESS_CODE
    host = "127.0.0.1"
    if args.lan:
        ACCESS_CODE = load_or_create_code()
        host = "0.0.0.0"
    srv = ThreadingHTTPServer((host, args.port), Handler)
    url = f"http://127.0.0.1:{args.port}"
    print(f"Paycheck Planner running at {url}  (Ctrl+C to stop)")
    if args.lan:
        print()
        print("  PHONE ACCESS (same Wi-Fi):")
        print(f"    1. On your iPhone open Safari and go to:  http://{lan_ip()}:{args.port}")
        print(f"    2. Enter access code:                      {ACCESS_CODE}")
        print("    3. Share button -> 'Add to Home Screen' for an app icon.")
        print("  (If it does not load, allow Python through your computer's firewall on private networks.)")
        print()
    print(f"Your data is saved in {DATA_FILE}")
    if not args.no_browser:
        threading.Timer(0.8, lambda: webbrowser.open(url)).start()
    try:
        srv.serve_forever()
    except KeyboardInterrupt:
        print("\nStopped.")
        sys.exit(0)


if __name__ == "__main__":
    main()

#!/usr/bin/env python3
"""
J.A.R.V.I.S. // Affise Sentinel - локальный сервер.

Отдает index.html и проксирует запросы /api/... в Affise API,
потому что браузер напрямую в Affise не пустит (CORS).
Только стандартная библиотека Python, ничего ставить не нужно.

Запуск:  python3 jarvis.py          (порт 8777)
         JARVIS_PORT=9000 python3 jarvis.py
"""
import http.server
import json
import os
import socketserver
import ssl
import subprocess
import sys
import threading
import time
import urllib.error
import urllib.request
import webbrowser
from urllib.parse import urlsplit

PORT = int(os.environ.get("JARVIS_PORT", "8777"))
HERE = os.path.dirname(os.path.abspath(__file__))
DEFAULT_BASE = os.environ.get("AFFISE_BASE", "")


def make_ssl_context():
    try:
        import certifi  # type: ignore
        return ssl.create_default_context(cafile=certifi.where())
    except Exception:
        return ssl.create_default_context()


CTX = make_ssl_context()
USE_CURL = False  # включается сам, если у Python на маке нет сертификатов


def fetch_urllib(url, key):
    req = urllib.request.Request(url, headers={
        "API-Key": key,
        "Accept": "application/json",
        "User-Agent": "JARVIS-Affise-Sentinel/1.0",
    })
    try:
        with urllib.request.urlopen(req, timeout=30, context=CTX) as r:
            return r.status, r.read()
    except urllib.error.HTTPError as e:
        return e.code, e.read()


def fetch_curl(url, key):
    # curl на macOS берет сертификаты из системной связки ключей
    cmd = ["curl", "-sS", "-m", "30", "-H", "API-Key: " + key,
           "-H", "Accept: application/json", "-w", "\n%{http_code}", url]
    out = subprocess.run(cmd, capture_output=True)
    if out.returncode != 0:
        raise RuntimeError(out.stderr.decode(errors="replace").strip() or "curl error")
    body, _, code = out.stdout.rpartition(b"\n")
    return int(code or 502), body


def fetch(url, key):
    global USE_CURL
    if USE_CURL:
        return fetch_curl(url, key)
    try:
        return fetch_urllib(url, key)
    except urllib.error.URLError as e:
        if "CERTIFICATE" in str(e).upper() or isinstance(getattr(e, "reason", None), ssl.SSLError):
            print("[jarvis] SSL-сертификаты Python не найдены, переключаюсь на curl")
            USE_CURL = True
            return fetch_curl(url, key)
        raise


class Handler(http.server.SimpleHTTPRequestHandler):
    def __init__(self, *a, **kw):
        super().__init__(*a, directory=HERE, **kw)

    def log_message(self, fmt, *args):
        pass

    def end_headers(self):
        self.send_header("Cache-Control", "no-store")
        super().end_headers()

    def do_GET(self):
        if self.path.startswith("/api/"):
            return self.proxy()
        if self.path in ("/", "/index.html"):
            self.path = "/index.html"
        return super().do_GET()

    def send_json(self, code, obj):
        data = json.dumps(obj, ensure_ascii=False).encode()
        self.send_response(code)
        self.send_header("Content-Type", "application/json; charset=utf-8")
        self.send_header("Content-Length", str(len(data)))
        self.end_headers()
        self.wfile.write(data)

    def proxy(self):
        key = (self.headers.get("X-Affise-Key") or "").strip()
        base = (self.headers.get("X-Affise-Base") or DEFAULT_BASE).strip().rstrip("/")
        if base.endswith("/3.0"):
            base = base[:-4]
        p = urlsplit(base)
        if not base:
            return self.send_json(400, {"status": 2, "error": "Укажи API URL Affise в настройках"})
        if p.scheme != "https" or not p.hostname:
            return self.send_json(400, {"status": 2, "error": "API URL должен начинаться с https://"})
        if not key:
            return self.send_json(401, {"status": 2, "error": "Не указан API-ключ"})
        url = base + self.path[len("/api"):]
        t0 = time.time()
        try:
            code, body = fetch(url, key)
        except Exception as e:
            return self.send_json(502, {"status": 2, "error": "Нет связи с Affise: %s" % e})
        self.send_response(code)
        self.send_header("Content-Type", "application/json; charset=utf-8")
        self.send_header("Content-Length", str(len(body)))
        self.send_header("X-Upstream-Ms", str(int((time.time() - t0) * 1000)))
        self.end_headers()
        self.wfile.write(body)


class Server(socketserver.ThreadingMixIn, http.server.HTTPServer):
    daemon_threads = True
    allow_reuse_address = True


def main():
    try:
        srv = Server(("127.0.0.1", PORT), Handler)
    except OSError:
        url = "http://127.0.0.1:%d/" % PORT
        print("[jarvis] Порт %d уже занят - похоже, JARVIS уже запущен. Открываю %s" % (PORT, url))
        webbrowser.open(url)
        return
    url = "http://127.0.0.1:%d/" % PORT
    print("")
    print("  J.A.R.V.I.S. // AFFISE SENTINEL")
    print("  -------------------------------")
    print("  Открой в браузере: " + url)
    print("  Остановить: Ctrl+C (или закрой это окно)")
    print("")
    threading.Timer(0.8, lambda: webbrowser.open(url)).start()
    try:
        srv.serve_forever()
    except KeyboardInterrupt:
        print("\n[jarvis] Отключаюсь. Хорошего дня, сэр.")
        srv.server_close()
        sys.exit(0)


if __name__ == "__main__":
    main()

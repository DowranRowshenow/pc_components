#!/usr/bin/env python3
"""
PC Components Ranker — Python Server & Relay (Windows / Linux / Android Pydroid 3)
Zero external dependencies (Python 3 standard library only).
"""

import json
import mimetypes
import os
import shutil
import ssl
import subprocess
import sys
import threading
import time
import urllib.error
import urllib.parse
import urllib.request
import webbrowser
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path

ROOT = Path(__file__).resolve().parent
PORT = int(os.environ.get("PORT") or 8787)

MIME_MAP = {
    ".html": "text/html; charset=utf-8",
    ".js": "application/javascript; charset=utf-8",
    ".css": "text/css; charset=utf-8",
    ".json": "application/json; charset=utf-8",
    ".svg": "image/svg+xml",
    ".png": "image/png",
    ".jpg": "image/jpeg",
    ".ico": "image/x-icon",
}


def is_android():
    return (
        "ANDROID_ROOT" in os.environ
        or "ANDROID_DATA" in os.environ
        or "PYDROID" in os.environ
        or Path("/system/build.prop").exists()
    )


def open_android_intent(url: str) -> bool:
    """
    Attempt to open the local app URL on Android (Pydroid 3 / Termux)
    using an Android VIEW / WebView intent, falling back cleanly.
    """
    # 1. Try pyjnius (often available in Pydroid 3) -> native Android Intent
    try:
        from jnius import autoclass  # type: ignore

        Intent = autoclass("android.content.Intent")
        Uri = autoclass("android.net.Uri")
        PythonActivity = autoclass("org.kivy.android.PythonActivity")
        intent = Intent(Intent.ACTION_VIEW, Uri.parse(url))
        intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
        PythonActivity.mActivity.startActivity(intent)
        return True
    except Exception:
        pass

    # 2. Try Android Activity Manager CLI (`am start`)
    am_bin = shutil.which("am") or ("/system/bin/am" if Path("/system/bin/am").exists() else None)
    if am_bin:
        for extra in (
            ["--user", "0"],
            [],
        ):
            try:
                res = subprocess.run(
                    [am_bin, "start", *extra, "-a", "android.intent.action.VIEW", "-d", url],
                    stdout=subprocess.DEVNULL,
                    stderr=subprocess.DEVNULL,
                    timeout=4,
                )
                if res.returncode == 0:
                    return True
            except Exception:
                pass

    # 3. Try termux-open-url if running under Termux
    if shutil.which("termux-open-url"):
        try:
            subprocess.Popen(["termux-open-url", url], stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
            return True
        except Exception:
            pass

    return False


def open_client(url: str):
    time.sleep(0.5)
    if is_android():
        if open_android_intent(url):
            return
    try:
        webbrowser.open(url)
    except Exception:
        print(f"Open manually in browser/WebView: {url}")


class RelayHandler(BaseHTTPRequestHandler):
    protocol_version = "HTTP/1.1"

    def log_message(self, fmt, *args):
        print(f"[http] {self.address_string()} - {fmt % args}")

    def _send(self, status: int, body: bytes, content_type: str = "text/plain; charset=utf-8"):
        self.send_response(status)
        self.send_header("Content-Type", content_type)
        self.send_header("Content-Length", str(len(body)))
        self.send_header("Access-Control-Allow-Origin", "*")
        self.send_header("Access-Control-Allow-Methods", "GET, POST, HEAD, OPTIONS")
        self.send_header("Access-Control-Allow-Headers", "Content-Type, X-Requested-With, Next-Action, Accept")
        self.send_header("Cache-Control", "no-store")
        self.end_headers()
        if self.command != "HEAD":
            self.wfile.write(body)

    def _send_json(self, status: int, payload: dict):
        self._send(status, json.dumps(payload).encode("utf-8"), MIME_MAP[".json"])

    def do_OPTIONS(self):
        self._send(204, b"")

    def do_HEAD(self):
        self.do_GET()

    def _handle_proxy(self, parsed, method="GET", body=None):
        qs = urllib.parse.parse_qs(parsed.query)
        target = (qs.get("url") or [""])[0]
        if not target or not target.lower().startswith(("http://", "https://")):
            return self._send_json(400, {"error": "Missing or invalid ?url="})

        req_headers = {
            "User-Agent": (
                "Mozilla/5.0 (Linux; Android 14) AppleWebKit/537.36 "
                "(KHTML, like Gecko) Chrome/130.0.0.0 Mobile Safari/537.36"
                if is_android()
                else "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/130.0.0.0 Safari/537.36"
            ),
            "Accept": self.headers.get("Accept") or "text/html,application/xhtml+xml,application/json;q=0.9,*/*;q=0.8",
            "Accept-Language": "ru-RU,ru;q=0.9,en-US;q=0.8,en;q=0.7",
        }
        next_action = self.headers.get("Next-Action")
        if next_action:
            req_headers["Next-Action"] = next_action
        if body is not None:
            req_headers["Content-Type"] = self.headers.get("Content-Type") or "text/plain;charset=UTF-8"

        req = urllib.request.Request(target, data=body, headers=req_headers, method=method)
        try:
            ctx = ssl.create_default_context()
            try:
                resp = urllib.request.urlopen(req, timeout=25, context=ctx)
            except ssl.SSLError:
                # Fallback for Android Pydroid environments with outdated CA bundles
                unverified = ssl._create_unverified_context()
                resp = urllib.request.urlopen(req, timeout=25, context=unverified)
            with resp:
                data = resp.read()
                ct = resp.headers.get("Content-Type") or "text/html; charset=utf-8"
                return self._send(resp.status, data, ct)
        except urllib.error.HTTPError as e:
            return self._send(e.code, e.read() or str(e).encode("utf-8"))
        except Exception as e:
            return self._send_json(502, {"error": str(e)})

    def do_POST(self):
        parsed = urllib.parse.urlparse(self.path)
        if parsed.path != "/api/proxy":
            return self._send(404, b"Not found")
        length = int(self.headers.get("Content-Length") or 0)
        if length > 1024 * 1024:
            return self._send_json(413, {"error": "Payload too large"})
        body = self.rfile.read(length) if length > 0 else b""
        return self._handle_proxy(parsed, method="POST", body=body)

    def do_GET(self):
        parsed = urllib.parse.urlparse(self.path)
        pathname = parsed.path

        if pathname == "/api/health":
            return self._send_json(200, {"ok": True, "port": PORT, "runtime": "python"})

        if pathname == "/__shutdown__":
            self._send_json(200, {"bye": True})
            threading.Thread(target=self.server.shutdown, daemon=True).start()
            return

        if pathname == "/api/config":
            return self._send_json(200, {"relayPort": PORT})

        if pathname == "/api/proxy":
            return self._handle_proxy(parsed, method="GET")

        # Static file serving (safe path check)
        rel = pathname.lstrip("/") or "index.html"
        file_path = (ROOT / rel).resolve()
        if ROOT not in file_path.parents and file_path != ROOT:
            return self._send(403, b"Forbidden")
        if not file_path.is_file():
            return self._send(404, b"Not found")

        ext = file_path.suffix.lower()
        ct = MIME_MAP.get(ext) or mimetypes.guess_type(str(file_path))[0] or "application/octet-stream"
        self._send(200, file_path.read_bytes(), ct)


def main():
    no_open = "--no-open" in sys.argv
    ThreadingHTTPServer.allow_reuse_address = True
    server = ThreadingHTTPServer(("127.0.0.1", PORT), RelayHandler)
    app_url = f"http://127.0.0.1:{PORT}"

    print(f"\nPC Components Ranker (Python) running at {app_url}")
    print("Press Ctrl+C to stop.\n")

    if not no_open:
        threading.Thread(target=open_client, args=(app_url,), daemon=True).start()

    try:
        server.serve_forever()
    except KeyboardInterrupt:
        print("\nShutting down...")
    finally:
        server.server_close()


if __name__ == "__main__":
    main()

"""Open the existing Open Chess build in a local browser window."""
import argparse
import ctypes
from functools import partial
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
import logging
import os
from pathlib import Path
import subprocess
from threading import Thread

from native_uci import NativeUci, ROUTE

ROOT = Path(__file__).resolve().parent
PORT = 48761


class AppFiles(SimpleHTTPRequestHandler):
    def check_host(self):
        return self.headers.get("Host") == f"127.0.0.1:{PORT}"

    def do_GET(self):
        route = ROUTE.fullmatch(self.path)
        if not self.check_host():
            self.send_error(403)
        elif route:
            self.server.uci.stream(self, route[1])
        else:
            super().do_GET()

    def do_POST(self):
        route = ROUTE.fullmatch(self.path)
        if not self.check_host() or self.headers.get("Origin") != f"http://127.0.0.1:{PORT}":
            self.send_error(403)
        elif not route:
            self.send_error(404)
        else:
            self.server.uci.command(self, route[1])

    def log_message(self, _format, *_args):
        pass

    def end_headers(self):
        # Stockfish's threaded WASM build requires an isolated browser context.
        self.send_header("Cross-Origin-Opener-Policy", "same-origin")
        self.send_header("Cross-Origin-Embedder-Policy", "require-corp")
        self.send_header("X-Content-Type-Options", "nosniff")
        if self.path == "/" or self.path.startswith("/sw"):
            self.send_header("Cache-Control", "no-cache")
        super().end_headers()


def open_browser(url, profile, debug):
    roots = (Path(os.environ[name]) for name in ("ProgramFiles(x86)", "ProgramFiles", "LOCALAPPDATA") if name in os.environ)
    binaries = ("Microsoft/Edge/Application/msedge.exe", "Google/Chrome/Application/chrome.exe")
    browser = next((root / binary for root in roots for binary in binaries if (root / binary).is_file()), None)
    if browser is None:
        raise FileNotFoundError("Microsoft Edge or Google Chrome is required")
    command = [
        str(browser), f"--app={url}", f"--user-data-dir={profile}",
        "--lang=zh-CN", "--no-first-run", "--no-default-browser-check", "--disable-background-mode",
    ]
    if debug:
        command += ["--remote-debugging-port=49227", "--remote-debugging-address=127.0.0.1"]
    return subprocess.Popen(command)


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--serve-only", action="store_true")
    parser.add_argument("--debug", action="store_true")
    parser.add_argument("--engine", type=Path, default=ROOT / "engine/stockfish.exe")
    parser.add_argument("--profile", type=Path, default=ROOT / "profile")
    args = parser.parse_args()
    handler = partial(AppFiles, directory=ROOT / "web")
    with ThreadingHTTPServer(("127.0.0.1", PORT), handler) as server:
        server.uci = NativeUci(args.engine.resolve())
        if args.serve_only:
            server.serve_forever()
            return
        worker = Thread(target=server.serve_forever, daemon=True)
        worker.start()
        try:
            open_browser(f"http://127.0.0.1:{PORT}/#/play?bot=stockfish", args.profile, args.debug).wait()
        finally:
            server.shutdown()
            server.uci.close()
            worker.join()


if __name__ == "__main__":
    try:
        main()
    except OSError as error:
        if error.errno in (48, 98, 10048):
            # A second shortcut click does not start another server on this port.
            raise SystemExit(0) from None
        raise
    except Exception:
        logging.basicConfig(filename=ROOT / "launch.log", encoding="utf-8")
        logging.exception("Open Chess launch failed")
        if os.name == "nt":
            ctypes.windll.user32.MessageBoxW(None, "Open Chess 启动失败。", "Open Chess", 16)
        raise

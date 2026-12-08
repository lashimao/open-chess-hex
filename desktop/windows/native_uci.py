"""Local UCI transport for Open Chess's existing worker client."""
from http import HTTPStatus
import os
from queue import Empty, SimpleQueue
import re
import subprocess
from threading import Lock, Thread

ROUTE = re.compile(r"/native-uci/([0-9a-f-]{36})")
OPTION = re.compile(r"setoption name (Threads|Hash|MultiPV|UCI_Elo|Skill Level|UCI_LimitStrength) value (\d{1,4}|true|false)")
SESSION_LIMIT = 5


def allowed_command(command):
    if command in {"uci", "isready", "ucinewgame", "stop", "ponderhit"}:
        return True
    if command.startswith(("position ", "go ")):
        return True
    return bool(OPTION.fullmatch(command))


class EngineProcess:
    def __init__(self, executable):
        self.child = subprocess.Popen(
            [str(executable)], cwd=executable.parent,
            stdin=subprocess.PIPE, stdout=subprocess.PIPE, stderr=subprocess.DEVNULL,
            text=True, encoding="utf-8", errors="replace", bufsize=1,
            **({"creationflags": subprocess.CREATE_NO_WINDOW} if os.name == "nt" else {}),
        )
        self.lines = SimpleQueue()
        self.lock = Lock()
        Thread(target=self.read, daemon=True).start()

    def read(self):
        for line in self.child.stdout:
            self.lines.put(line.rstrip())
        self.lines.put(None)

    def write(self, command):
        with self.lock:
            self.child.stdin.write(command + "\n")
            self.child.stdin.flush()

    def close(self):
        if self.child.poll() is None:
            self.child.kill()
        self.child.wait()


class NativeUci:
    def __init__(self, executable):
        self.executable = executable
        self.sessions = {}
        self.lock = Lock()

    def close(self):
        with self.lock:
            active = list(self.sessions.values())
        for engine in active:
            engine.close()

    def stream(self, handler, uid):
        with self.lock:
            if uid in self.sessions or len(self.sessions) >= SESSION_LIMIT:
                handler.send_error(HTTPStatus.TOO_MANY_REQUESTS)
                return
            try:
                engine = EngineProcess(self.executable)
            except OSError:
                handler.send_error(HTTPStatus.SERVICE_UNAVAILABLE)
                return
            self.sessions[uid] = engine
        try:
            handler.send_response(HTTPStatus.OK)
            handler.send_header("Content-Type", "text/event-stream")
            handler.send_header("Cache-Control", "no-store")
            handler.end_headers()
            handler.wfile.write(b": connected\n\n")
            handler.wfile.flush()
            while True:
                try:
                    line = engine.lines.get(timeout=3)
                except Empty:
                    payload = ": ping\n\n"
                else:
                    if line is None:
                        break
                    payload = "data: " + line + "\n\n"
                handler.wfile.write(payload.encode("utf-8"))
                handler.wfile.flush()
        except (BrokenPipeError, ConnectionResetError):
            pass
        finally:
            with self.lock:
                self.sessions.pop(uid, None)
            engine.close()

    def command(self, handler, uid):
        try:
            size = int(handler.headers.get("Content-Length", "0"))
            if not 0 < size <= 16384:
                handler.send_error(HTTPStatus.BAD_REQUEST)
                return
            command = handler.rfile.read(size).decode("ascii")
        except (ValueError, UnicodeError):
            handler.send_error(HTTPStatus.BAD_REQUEST)
            return
        if command == "setoption name Threads value max":
            cpu_count = os.cpu_count() or 1
            command = f"setoption name Threads value {min(1024, cpu_count)}"
        if any(c in command for c in "\r\n\0") or not allowed_command(command):
            handler.send_error(HTTPStatus.BAD_REQUEST)
            return
        with self.lock:
            engine = self.sessions.get(uid)
        if engine is None:
            handler.send_error(HTTPStatus.NOT_FOUND)
            return
        try:
            engine.write(command)
        except OSError:
            handler.send_error(HTTPStatus.SERVICE_UNAVAILABLE)
            return
        handler.send_response(HTTPStatus.NO_CONTENT)
        handler.end_headers()
